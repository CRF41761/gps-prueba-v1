/* =========================================================
   SERVICIO OSRM
   Capa independiente para consultar el Worker de rutas.
   No se invoca automáticamente al cargar la aplicación.
========================================================= */

(function () {

    const configGlobal =
        (typeof window !== "undefined" && window.CONFIG)
            ? window.CONFIG
            : (
                typeof globalThis !== "undefined" &&
                globalThis.CONFIG
                    ? globalThis.CONFIG
                    : {}
            );

    const SERVICIO_OSRM = {
        baseUrl:
            (configGlobal.osrm && configGlobal.osrm.baseUrl)
                || "https://crf-rutas.crf-granja-saler.workers.dev",
        rutaEndpoint:
            (configGlobal.osrm && configGlobal.osrm.rutaEndpoint)
                || "/api/ruta"
    };


    /* --------------------------------------------------------
       POLÍTICA DE RED
       --------------------------------------------------------
       timeoutMs          tiempo máximo de cada intento.
       reintentos         intentos adicionales (solo transitorios).
       esperaReintentoMs  pausa breve entre intentos.
       maxDetalle         máximo de diagnóstico en los mensajes.
    -------------------------------------------------------- */

    const OPCIONES_OSRM_PREDETERMINADAS = {
        timeoutMs: 12000,
        reintentos: 1,
        esperaReintentoMs: 450,
        maxDetalle: 200
    };


    /*
     * Códigos estables: permiten distinguir un timeout de una
     * cancelación externa o de un rechazo definitivo sin depender
     * del texto del mensaje.
     */
    const CODIGOS_ERROR_OSRM = {
        TIMEOUT: "OSRM_TIMEOUT",
        CANCELADO: "OSRM_CANCELADO",
        RED: "OSRM_RED",
        HTTP: "OSRM_HTTP",
        RESPUESTA: "OSRM_RESPUESTA",
        DATOS: "OSRM_DATOS"
    };


    /* Solo estos estados HTTP se consideran transitorios. */
    const ESTADOS_HTTP_TRANSITORIOS = [
        408,
        429,
        500,
        502,
        503,
        504
    ];


    function crearErrorOSRM(
        codigo,
        mensaje,
        detalles
    ) {

        const error =
            new Error(
                mensaje
            );

        error.codigo =
            codigo;

        error.transitorio =
            false;


        if (
            detalles &&
            typeof detalles === "object"
        ) {

            Object.keys(
                detalles
            ).forEach(
                function(clave) {

                    error[clave] =
                        detalles[clave];

                }
            );
        }


        return error;
    }


    function truncarDetalleOSRM(texto) {

        const limpio =
            String(
                texto === undefined || texto === null
                    ? ""
                    : texto
            )
                .replace(
                    /\s+/g,
                    " "
                )
                .trim();


        if (
            limpio.length <=
            OPCIONES_OSRM_PREDETERMINADAS.maxDetalle
        ) {

            return limpio;
        }


        return (
            limpio.slice(
                0,
                OPCIONES_OSRM_PREDETERMINADAS.maxDetalle
            ) + "…"
        );
    }


    function normalizarOpcionesOSRM(opciones) {

        const recibidas =
            opciones &&
            typeof opciones === "object"
                ? opciones
                : {};

        const timeoutRecibido =
            Number(
                recibidas.timeoutMs
            );

        const reintentosRecibidos =
            Number(
                recibidas.reintentos
            );


        return {
            timeoutMs:
                Number.isFinite(timeoutRecibido) &&
                timeoutRecibido > 0
                    ? timeoutRecibido
                    : OPCIONES_OSRM_PREDETERMINADAS.timeoutMs,
            reintentos:
                Number.isInteger(reintentosRecibidos) &&
                reintentosRecibidos >= 0 &&
                reintentosRecibidos <= 2
                    ? reintentosRecibidos
                    : OPCIONES_OSRM_PREDETERMINADAS.reintentos,
            esperaReintentoMs:
                OPCIONES_OSRM_PREDETERMINADAS.esperaReintentoMs,
            signal:
                recibidas.signal &&
                typeof recibidas.signal === "object"
                    ? recibidas.signal
                    : null
        };
    }


    /*
     * Combina la cancelación externa (si existe) con un
     * AbortController propio, que es el que usa el timeout.
     * Liberar siempre al terminar la petición.
     */
    function crearControlPeticionOSRM(opciones) {

        const controlador =
            typeof AbortController === "function"
                ? new AbortController()
                : null;

        const externo =
            opciones.signal;

        let cancelacionExterna =
            false;

        let alCancelarExterno =
            null;


        if (
            controlador &&
            externo
        ) {

            if (externo.aborted === true) {

                cancelacionExterna =
                    true;

                controlador.abort();

            } else if (
                typeof externo.addEventListener === "function"
            ) {

                alCancelarExterno =
                    function() {

                        cancelacionExterna =
                            true;

                        controlador.abort();

                    };


                externo.addEventListener(
                    "abort",
                    alCancelarExterno
                );

            }
        }


        return {
            controlador:
                controlador,
            signal:
                controlador
                    ? controlador.signal
                    : (
                        externo
                            ? externo
                            : undefined
                    ),
            fueCancelacionExterna:
                function() {

                    return cancelacionExterna === true;

                },
            liberar:
                function() {

                    if (
                        externo &&
                        alCancelarExterno &&
                        typeof externo.removeEventListener === "function"
                    ) {

                        externo.removeEventListener(
                            "abort",
                            alCancelarExterno
                        );

                    }

                }
        };
    }


    async function leerDetalleRespuestaOSRM(respuesta) {

        try {

            return truncarDetalleOSRM(
                await respuesta.text()
            );

        } catch (error) {

            return "";
        }
    }


    /*
     * Un intento: timeout propio, cancelación externa y
     * clasificación del error. Nunca deja el temporizador vivo.
     */
    async function ejecutarPeticionOSRM(
        url,
        opciones
    ) {

        const control =
            crearControlPeticionOSRM(
                opciones
            );

        let temporizador =
            null;

        let vencido =
            false;


        if (control.controlador) {

            temporizador =
                setTimeout(
                    function() {

                        vencido =
                            true;

                        control.controlador.abort();

                    },
                    opciones.timeoutMs
                );

        }


        function errorCancelado() {

            return crearErrorOSRM(
                CODIGOS_ERROR_OSRM.CANCELADO,
                "Consulta OSRM cancelada.",
                {
                    cancelado: true,
                    transitorio: false
                }
            );
        }


        function errorTimeout() {

            return crearErrorOSRM(
                CODIGOS_ERROR_OSRM.TIMEOUT,
                "El motor de rutas no respondió a tiempo (" +
                opciones.timeoutMs +
                " ms).",
                {
                    timeout: true,
                    transitorio: false,
                    timeoutMs: opciones.timeoutMs
                }
            );
        }


        try {

            let respuesta =
                null;


            try {

                respuesta =
                    await fetch(
                        url,
                        {
                            method: "GET",
                            headers: {
                                Accept: "application/json"
                            },
                            signal: control.signal
                        }
                    );

            } catch (error) {

                if (control.fueCancelacionExterna()) {

                    throw errorCancelado();

                }


                if (vencido) {

                    throw errorTimeout();

                }


                if (
                    error &&
                    error.name === "AbortError"
                ) {

                    throw errorCancelado();

                }


                throw crearErrorOSRM(
                    CODIGOS_ERROR_OSRM.RED,
                    "Error de red al consultar OSRM.",
                    {
                        transitorio: true
                    }
                );
            }


            if (!respuesta.ok) {

                const detalle =
                    await leerDetalleRespuestaOSRM(
                        respuesta
                    );

                const status =
                    Number(
                        respuesta.status
                    );


                throw crearErrorOSRM(
                    CODIGOS_ERROR_OSRM.HTTP,
                    "Error HTTP " +
                    status +
                    (detalle ? ": " + detalle : ""),
                    {
                        httpStatus: status,
                        transitorio:
                            ESTADOS_HTTP_TRANSITORIOS.indexOf(
                                status
                            ) !== -1
                    }
                );
            }


            let datos =
                null;


            try {

                datos =
                    await respuesta.json();

            } catch (error) {

                if (control.fueCancelacionExterna()) {

                    throw errorCancelado();

                }


                if (vencido) {

                    throw errorTimeout();

                }


                throw crearErrorOSRM(
                    CODIGOS_ERROR_OSRM.RESPUESTA,
                    "La respuesta de OSRM no es un JSON válido.",
                    {
                        transitorio: true
                    }
                );
            }


            return datos;

        } finally {

            if (temporizador !== null) {

                clearTimeout(
                    temporizador
                );

            }


            control.liberar();

        }
    }


    /*
     * Espera breve entre intentos. Respeta la cancelación
     * externa para que el reintento no demore el abandono.
     */
    function esperarReintentoOSRM(
        ms,
        signal
    ) {

        return new Promise(
            function(resolve, reject) {

                let temporizador =
                    null;

                let alCancelar =
                    null;


                function terminar() {

                    if (temporizador !== null) {

                        clearTimeout(
                            temporizador
                        );

                    }


                    if (
                        signal &&
                        alCancelar &&
                        typeof signal.removeEventListener === "function"
                    ) {

                        signal.removeEventListener(
                            "abort",
                            alCancelar
                        );

                    }

                }


                temporizador =
                    setTimeout(
                        function() {

                            terminar();

                            resolve();

                        },
                        ms
                    );


                if (
                    signal &&
                    typeof signal.addEventListener === "function"
                ) {

                    alCancelar =
                        function() {

                            terminar();

                            reject(
                                crearErrorOSRM(
                                    CODIGOS_ERROR_OSRM.CANCELADO,
                                    "Consulta OSRM cancelada.",
                                    {
                                        cancelado: true,
                                        transitorio: false
                                    }
                                )
                            );

                        };


                    signal.addEventListener(
                        "abort",
                        alCancelar
                    );

                }
            }
        );
    }


    /*
     * Reintenta solo errores transitorios y nunca una
     * cancelación externa. El timeout no se reintenta para no
     * multiplicar la espera total (timeout + 1 reintento).
     */
    async function solicitarOSRMConReintentos(
        url,
        opciones
    ) {

        const configuracion =
            normalizarOpcionesOSRM(
                opciones
            );

        let ultimoError =
            null;


        for (
            let intento = 0;
            intento <= configuracion.reintentos;
            intento++
        ) {

            try {

                return await ejecutarPeticionOSRM(
                    url,
                    configuracion
                );

            } catch (error) {

                ultimoError =
                    error;


                if (
                    !error ||
                    error.transitorio !== true ||
                    error.cancelado === true ||
                    intento >= configuracion.reintentos
                ) {

                    throw error;

                }


                await esperarReintentoOSRM(
                    configuracion.esperaReintentoMs,
                    configuracion.signal
                );
            }
        }


        throw ultimoError;
    }


    function validarRutasRespuestaOSRM(datos) {

        if (!datos || datos.code !== "Ok") {

            const detalle =
                datos &&
                datos.message
                    ? truncarDetalleOSRM(
                        datos.message
                    )
                    : "Respuesta no válida";


            throw crearErrorOSRM(
                CODIGOS_ERROR_OSRM.RESPUESTA,
                "Respuesta OSRM no válida: " + detalle,
                {
                    transitorio: false
                }
            );
        }


        const rutas =
            Array.isArray(datos.routes)
                ? datos.routes
                : [];


        if (!rutas.length) {

            throw crearErrorOSRM(
                CODIGOS_ERROR_OSRM.RESPUESTA,
                "La respuesta de OSRM no incluye rutas.",
                {
                    transitorio: false
                }
            );
        }


        return rutas;
    }


    function validarCoordenada(punto, nombre) {

        if (
            !punto ||
            typeof punto !== "object"
        ) {
            throw crearErrorOSRM(
                CODIGOS_ERROR_OSRM.DATOS,
                nombre + " no es válido.",
                {
                    transitorio: false
                }
            );
        }

        const lat = Number(punto.lat);
        const lng = Number(punto.lng);

        if (
            !Number.isFinite(lat) ||
            !Number.isFinite(lng)
        ) {
            throw crearErrorOSRM(
                CODIGOS_ERROR_OSRM.DATOS,
                nombre + " requiere lat y lng numéricos.",
                {
                    transitorio: false
                }
            );
        }

        if (
            lat < -90 ||
            lat > 90
        ) {
            throw crearErrorOSRM(
                CODIGOS_ERROR_OSRM.DATOS,
                nombre + ".lat está fuera de rango.",
                {
                    transitorio: false
                }
            );
        }

        if (
            lng < -180 ||
            lng > 180
        ) {
            throw crearErrorOSRM(
                CODIGOS_ERROR_OSRM.DATOS,
                nombre + ".lng está fuera de rango.",
                {
                    transitorio: false
                }
            );
        }

        return {
            lat,
            lng
        };
    }

    function construirUrlRuta(origen, destino) {

        const origenValido = validarCoordenada(
            origen,
            "origen"
        );

        const destinoValido = validarCoordenada(
            destino,
            "destino"
        );

        const url = new URL(
            SERVICIO_OSRM.rutaEndpoint,
            SERVICIO_OSRM.baseUrl
        );

        url.searchParams.set(
            "origen",
            `${origenValido.lng},${origenValido.lat}`
        );

        url.searchParams.set(
            "destino",
            `${destinoValido.lng},${destinoValido.lat}`
        );

        return url.toString();
    }


    /*
     * Firma actual conservada: (origen, destino).
     * opciones es opcional: { timeoutMs, reintentos, signal }.
     */
    function numeroRutaOSRM(ruta, clave) {

        if (
            !ruta ||
            typeof ruta !== "object"
        ) {

            return NaN;
        }


        const bruto =
            ruta[clave];


        if (
            bruto === null ||
            bruto === undefined ||
            bruto === ""
        ) {

            return NaN;
        }


        const numero =
            Number(bruto);


        return Number.isFinite(numero)
            ? numero
            : NaN;
    }

    async function obtenerRutaOSRM(
        origen,
        destino,
        opciones
    ) {

        const url = construirUrlRuta(
            origen,
            destino
        );

        const datos = await solicitarOSRMConReintentos(
            url,
            opciones
        );

        const rutas = validarRutasRespuestaOSRM(
            datos
        );

        const ruta = rutas[0];

        const distanciaMetros = numeroRutaOSRM(
            ruta,
            "distance"
        );

        const duracionSegundos = numeroRutaOSRM(
            ruta,
            "duration"
        );

        if (
            !Number.isFinite(distanciaMetros) ||
            !Number.isFinite(duracionSegundos)
        ) {
            throw crearErrorOSRM(
                CODIGOS_ERROR_OSRM.DATOS,
                "La ruta no incluye distance o duration válidos.",
                {
                    transitorio: false
                }
            );
        }

        return {
            distanciaMetros,
            duracionSegundos,
            ruta
        };
    }

    function construirUrlRutaCompleta(
        origen,
        paradas,
        destino,
        alternativas
    ) {

        const origenValido = validarCoordenada(
            origen,
            "origen"
        );

        const destinoValido = validarCoordenada(
            destino,
            "destino"
        );

        const paradasRecibidas =
            paradas === undefined
                ? []
                : paradas;

        if (!Array.isArray(paradasRecibidas)) {
            throw crearErrorOSRM(
                CODIGOS_ERROR_OSRM.DATOS,
                "paradas debe ser un array.",
                {
                    transitorio: false
                }
            );
        }

        const paradasValidas =
            paradasRecibidas.map(
                (parada, indice) =>
                    validarCoordenada(
                        parada,
                        "paradas[" + indice + "]"
                    )
            );

        const url = new URL(
            SERVICIO_OSRM.rutaEndpoint,
            SERVICIO_OSRM.baseUrl
        );

        url.searchParams.set(
            "origen",
            `${origenValido.lng},${origenValido.lat}`
        );

        paradasValidas.forEach(
            parada => {
                url.searchParams.append(
                    "parada",
                    `${parada.lng},${parada.lat}`
                );
            }
        );

        url.searchParams.set(
            "destino",
            `${destinoValido.lng},${destinoValido.lat}`
        );

        if (
            alternativas !== undefined &&
            alternativas !== null
        ) {
            url.searchParams.set(
                "alternativas",
                String(alternativas)
            );
        }

        return url.toString();
    }


    /*
     * Firma actual conservada: (url).
     * opciones es opcional: { timeoutMs, reintentos, signal }.
     */
    async function consultarRutasOSRM(
        url,
        opciones
    ) {

        const datos = await solicitarOSRMConReintentos(
            url,
            opciones
        );

        return validarRutasRespuestaOSRM(
            datos
        );
    }

    /*
     * Obtiene hasta 3 alternativas para una ruta completa.
     * Devuelve un array de:
     * { distanciaMetros, duracionSegundos, geometria, ruta }
     *
     * No guarda ni selecciona ninguna alternativa.
     */
    async function obtenerRutasOSRM(
        origen,
        paradas,
        destino,
        opciones
    ) {

        const configuracion =
            opciones &&
            typeof opciones === "object"
                ? opciones
                : {};

        const alternativas =
            configuracion.alternativas === undefined
                ? 3
                : Number(configuracion.alternativas);

        if (
            !Number.isInteger(alternativas) ||
            alternativas < 1 ||
            alternativas > 3
        ) {
            throw crearErrorOSRM(
                CODIGOS_ERROR_OSRM.DATOS,
                "alternativas debe ser un entero entre 1 y 3.",
                {
                    transitorio: false
                }
            );
        }

        const paradasRecibidas =
            paradas === undefined
                ? []
                : paradas;

        if (!Array.isArray(paradasRecibidas)) {
            throw crearErrorOSRM(
                CODIGOS_ERROR_OSRM.DATOS,
                "paradas debe ser un array.",
                {
                    transitorio: false
                }
            );
        }

        const url = construirUrlRutaCompleta(
            origen,
            paradasRecibidas,
            destino,
            alternativas
        );

        const rutas = await consultarRutasOSRM(
            url,
            configuracion
        );

        return rutas.map(
            (ruta, indice) => {

                const distanciaMetros =
                    numeroRutaOSRM(
                        ruta,
                        "distance"
                    );

                const duracionSegundos =
                    numeroRutaOSRM(
                        ruta,
                        "duration"
                    );

                if (
                    !Number.isFinite(distanciaMetros) ||
                    !Number.isFinite(duracionSegundos)
                ) {
                    throw crearErrorOSRM(
                        CODIGOS_ERROR_OSRM.DATOS,
                        "La alternativa " +
                        (indice + 1) +
                        " no incluye distance o duration válidos.",
                        {
                            transitorio: false
                        }
                    );
                }

                return {
                    distanciaMetros,
                    duracionSegundos,
                    geometria:
                        ruta.geometry
                            ? ruta.geometry
                            : null,
                    ruta
                };
            }
        );
    }

    async function probarObtenerRutaOSRM() {

        const configGlobal =
            (typeof window !== "undefined" && window.CONFIG)
                ? window.CONFIG
                : (
                    typeof globalThis !== "undefined" &&
                    globalThis.CONFIG
                        ? globalThis.CONFIG
                        : {}
                );

        const crfPunto =
            (configGlobal.crf &&
             configGlobal.crf.puntos &&
             configGlobal.crf.puntos.LA_GRANJA)
                ? configGlobal.crf.puntos.LA_GRANJA
                : null;

        const origen =
            crfPunto &&
            Number.isFinite(Number(crfPunto.lat)) &&
            Number.isFinite(Number(crfPunto.lng))
                ? { lat: Number(crfPunto.lat), lng: Number(crfPunto.lng) }
                : { lat: 39.4699, lng: -0.3763 };

        const destino = {
            lat: 39.4,
            lng: -0.3
        };

        const resultado = await obtenerRutaOSRM(
            origen,
            destino
        );

        if (
            !Number.isFinite(resultado.distanciaMetros) ||
            !Number.isFinite(resultado.duracionSegundos)
        ) {
            throw new Error(
                "La prueba no devolvió distancia o duración válidas."
            );
        }

        return resultado;
    }

    if (typeof window !== "undefined") {
        window.obtenerRutaOSRM = obtenerRutaOSRM;
        window.obtenerRutasOSRM = obtenerRutasOSRM;
        window.probarObtenerRutaOSRM = probarObtenerRutaOSRM;
        window.OSRM_CODIGOS_ERROR = CODIGOS_ERROR_OSRM;
        window.OSRM_SERVICIO = {
            baseUrl: SERVICIO_OSRM.baseUrl,
            rutaEndpoint: SERVICIO_OSRM.rutaEndpoint,
            timeoutMs: OPCIONES_OSRM_PREDETERMINADAS.timeoutMs,
            reintentos: OPCIONES_OSRM_PREDETERMINADAS.reintentos,
            esperaReintentoMs: OPCIONES_OSRM_PREDETERMINADAS.esperaReintentoMs,
            codigosError: CODIGOS_ERROR_OSRM,
            obtenerRutaOSRM: obtenerRutaOSRM,
            obtenerRutasOSRM: obtenerRutasOSRM
        };
    }

    if (typeof globalThis !== "undefined") {
        globalThis.obtenerRutaOSRM = obtenerRutaOSRM;
        globalThis.obtenerRutasOSRM = obtenerRutasOSRM;
        globalThis.probarObtenerRutaOSRM = probarObtenerRutaOSRM;
        globalThis.OSRM_CODIGOS_ERROR = CODIGOS_ERROR_OSRM;
        globalThis.OSRM_SERVICIO = {
            baseUrl: SERVICIO_OSRM.baseUrl,
            rutaEndpoint: SERVICIO_OSRM.rutaEndpoint,
            timeoutMs: OPCIONES_OSRM_PREDETERMINADAS.timeoutMs,
            reintentos: OPCIONES_OSRM_PREDETERMINADAS.reintentos,
            esperaReintentoMs: OPCIONES_OSRM_PREDETERMINADAS.esperaReintentoMs,
            codigosError: CODIGOS_ERROR_OSRM,
            obtenerRutaOSRM: obtenerRutaOSRM,
            obtenerRutasOSRM: obtenerRutasOSRM
        };
    }

})();
