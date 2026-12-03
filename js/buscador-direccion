/* ============================================================
   CRF · BUSCADOR DE DIRECCIONES

   Panel de búsqueda de direcciones sobre ServicioPhoton.

   - No busca al escribir: solo al enviar el formulario (botón o
     Enter).
   - Antes de consultar Photon exige el límite provincial cargado
     y validado (features.length > 0).
   - Un token local invalida las respuestas antiguas.
   - Al cerrar, invalida lo pendiente y cancela con
     ServicioPhoton.cancelarBusqueda().
   - Los resultados son seleccionables: el alta de la parada
     usa la función común crearParadaDesdeCoordenadas() con
     las coordenadas reales del resultado (latitud/longitud)
     y origen de sesión PHOTON.
============================================================ */

var BuscadorDireccion = (function () {

    var ID_PANEL =
        "buscador-direccion";

    var ID_BOTON_CERRAR =
        "crf-buscador-cerrar";

    var CLASE_FONDO_BLOQUEADO =
        "buscador-abierto";

    var ID_FOCO_SEGURO =
        "accion-aviso";

    var ATRIBUTO_FONDO =
        "data-cerrar-buscador";

    var ID_FORMULARIO =
        "crf-buscador-formulario-busqueda";

    var ID_CAMPO =
        "crf-buscador-campo";

    var ID_CARGANDO =
        "crf-buscador-cargando";

    var ID_MENSAJE =
        "crf-buscador-mensaje";

    var ID_LISTA =
        "crf-buscador-lista";

    var ID_PISTA =
        "crf-buscador-pista";

    /* Marca de origen solo de sesión: no viaja al backend. */

    var ORIGEN_PHOTON =
        "PHOTON";

    var vehiculoId =
        null;

    var focoAnterior =
        null;

    var abierto =
        false;

    var manejadoresInstalados =
        false;

    /* Posición del documento antes de bloquear el fondo. Se
       restaura al cerrar y se limpia en todos los cierres. */

    var posicionScroll =
        null;

    /* Token local: cualquier respuesta con un token distinto al
       actual se descarta. */

    var tokenBusqueda =
        0;

    var buscando =
        false;

    /* Impide dos altas por doble clic o doble pulsación. */

    var seleccionando =
        false;


    function obtenerPanel() {

        return document.getElementById(
            ID_PANEL
        );
    }


    function estaAbierto() {

        return abierto === true;
    }


    function estaBuscando() {

        return buscando === true;
    }


    function errorLocal(codigo) {

        const error =
            new Error(codigo);

        error.codigo =
            codigo;

        return error;
    }


    /**
     * Elemento realmente pintado: conectado al documento, con
     * caja renderizada y sin ocultación por CSS.
     *
     * No basta con document.body.contains(): la clase .oculto es
     * display:none y el elemento sigue en el DOM, pero focus()
     * sobre él no hace nada.
     */

    function esVisible(elemento) {

        if (
            !elemento ||
            typeof elemento !==
                "object"
        ) {

            return false;
        }


        if (
            elemento.isConnected ===
            false
        ) {

            return false;
        }


        if (
            !document.documentElement.contains(
                elemento
            )
        ) {

            return false;
        }


        if (
            typeof elemento.getClientRects ===
                "function" &&
            elemento.getClientRects().length ===
                0
        ) {

            return false;
        }


        if (
            typeof window.getComputedStyle !==
            "function"
        ) {

            return true;
        }


        let estilo =
            null;


        try {

            estilo =
                window.getComputedStyle(
                    elemento
                );

        } catch (error) {

            estilo =
                null;
        }


        if (!estilo) {

            return true;
        }


        if (
            estilo.display ===
            "none"
        ) {

            return false;
        }


        if (
            estilo.visibility ===
            "hidden"
        ) {

            return false;
        }


        return true;
    }


    function esEnfocable(elemento) {

        if (
            !elemento ||
            typeof elemento.focus !==
                "function"
        ) {

            return false;
        }


        if (
            elemento.disabled ===
            true
        ) {

            return false;
        }


        /* Ni el propio elemento ni sus antecesores pueden estar
           ocultos a lectores de pantalla. */

        let ancestro =
            elemento;


        while (ancestro) {

            if (
                typeof ancestro.getAttribute ===
                    "function" &&
                ancestro.getAttribute(
                    "aria-hidden"
                ) === "true"
            ) {

                return false;
            }


            ancestro =
                ancestro.parentElement;
        }


        return esVisible(
            elemento
        );
    }


    /**
     * Intenta el foco y comprueba que se ha conseguido de verdad.
     * Devuelve true solo si document.activeElement es el elemento.
     */

    function intentarFoco(elemento) {

        if (
            !esEnfocable(elemento)
        ) {

            return false;
        }


        try {

            elemento.focus({
                preventScroll: true
            });

        } catch (error) {

            /* Navegadores que no aceptan opciones en focus(). */

            try {

                elemento.focus();

            } catch (errorSecundario) {

                return false;
            }
        }


        return document.activeElement ===
            elemento;
    }


    function enfocarInicial(panel) {

        const boton =
            document.getElementById(
                ID_BOTON_CERRAR
            );


        if (esEnfocable(boton)) {

            boton.focus();

            return;
        }


        if (
            panel &&
            typeof panel.focus ===
                "function"
        ) {

            panel.setAttribute(
                "tabindex",
                "-1"
            );

            panel.focus();
        }
    }


    function devolverFoco() {

        const destino =
            focoAnterior;


        focoAnterior =
            null;


        /* El origen solo vale si sigue siendo enfocable de verdad:
           focus() sobre un elemento oculto no mueve el foco. */

        if (
            destino &&
            destino !==
                document.body &&
            intentarFoco(
                destino
            )
        ) {

            return true;
        }


        /* Destino seguro: el mismo que usa el modal de avisos
           cuando el elemento de origen ya no está disponible. */

        const seguro =
            document.getElementById(
                ID_FOCO_SEGURO
            );


        if (
            intentarFoco(
                seguro
            )
        ) {

            return true;
        }


        return false;
    }


    /**
     * Diálogo modal visible por encima del buscador: el modal de
     * avisos y los diálogos dinámicos de borrado y cambio de día
     * declaran role="dialog" aria-modal="true".
     */

    function hayModalSuperior() {

        const dialogos =
            document.querySelectorAll(
                '[role="dialog"][aria-modal="true"]'
            );


        if (
            !dialogos ||
            !dialogos.length
        ) {

            return false;
        }


        for (
            let indice = 0;
            indice < dialogos.length;
            indice += 1
        ) {

            const dialogo =
                dialogos[indice];


            /* El panel del buscador no cuenta como superior. */

            if (
                dialogo.id ===
                ID_PANEL
            ) {

                continue;
            }


            if (
                esVisible(dialogo)
            ) {

                return true;
            }
        }


        return false;
    }


    function manejarTecla(evento) {

        if (!estaAbierto()) {

            return;
        }


        if (
            !evento ||
            (
                evento.key !== "Escape" &&
                evento.key !== "Esc"
            )
        ) {

            return;
        }


        /* Con otro diálogo modal visible por encima, Escape le
           pertenece: esta pulsación no cierra el buscador. */

        if (
            hayModalSuperior()
        ) {

            return;
        }


        if (
            typeof evento.preventDefault ===
            "function"
        ) {

            evento.preventDefault();
        }


        cerrar();
    }


    /* ========================================================
       ESTADO DEL PANEL
    ======================================================== */

    function mostrarPista() {

        const pista =
            document.getElementById(
                ID_PISTA
            );


        if (pista) {

            pista.classList.remove(
                "oculto"
            );
        }
    }


    function mostrarMensaje(texto, tipo) {

        const mensaje =
            document.getElementById(
                ID_MENSAJE
            );

        const pista =
            document.getElementById(
                ID_PISTA
            );


        if (pista) {

            pista.classList.add(
                "oculto"
            );
        }


        if (!mensaje) {

            return;
        }


        mensaje.textContent =
            String(texto || "");

        mensaje.className =
            "crf-buscador-mensaje" +
            (tipo ? " es-" + tipo : "");


        if (String(texto || "") !== "") {

            mensaje.classList.remove(
                "oculto"
            );
        }
    }


    function limpiarResultados() {

        const lista =
            document.getElementById(
                ID_LISTA
            );

        const mensaje =
            document.getElementById(
                ID_MENSAJE
            );

        const pista =
            document.getElementById(
                ID_PISTA
            );


        if (lista) {

            while (lista.firstChild) {

                lista.removeChild(
                    lista.firstChild
                );
            }

            lista.classList.add(
                "oculto"
            );
        }


        if (mensaje) {

            mensaje.textContent =
                "";

            mensaje.className =
                "crf-buscador-mensaje oculto";
        }


        if (pista) {

            pista.classList.add(
                "oculto"
            );
        }
    }


    function escribirEstado(cargando) {

        const indicador =
            document.getElementById(
                ID_CARGANDO
            );

        const panel =
            obtenerPanel();


        buscando =
            cargando === true;


        if (indicador) {

            if (buscando) {

                indicador.classList.remove(
                    "oculto"
                );
            } else {

                indicador.classList.add(
                    "oculto"
                );
            }
        }


        if (panel) {

            panel.setAttribute(
                "aria-busy",
                buscando
                    ? "true"
                    : "false"
            );
        }
    }


    /* ========================================================
       RESULTADOS
    ======================================================== */

    function coordenadasTexto(resultado) {

        const latitud =
            Number(resultado.latitud);

        const longitud =
            Number(resultado.longitud);


        if (
            !isFinite(latitud) ||
            !isFinite(longitud)
        ) {

            return "";
        }


        return (
            latitud.toFixed(5) +
            ", " +
            longitud.toFixed(5)
        );
    }


    function tituloResultado(resultado) {

        const calle =
            resultado.calle
                ? String(resultado.calle).trim()
                : "";

        const nombre =
            resultado.nombre
                ? String(resultado.nombre).trim()
                : "";

        const numero =
            resultado.numero
                ? String(resultado.numero).trim()
                : "";


        if (calle) {

            return numero
                ? calle + ", " + numero
                : calle;
        }


        if (nombre) {

            return numero
                ? nombre + ", " + numero
                : nombre;
        }


        return coordenadasTexto(resultado);
    }


    function detalleResultado(resultado) {

        const piezas =
            [];


        if (resultado.localidad) {

            piezas.push(
                String(resultado.localidad)
            );
        }


        if (resultado.barrio) {

            piezas.push(
                String(resultado.barrio)
            );
        }


        if (resultado.codigo_postal) {

            piezas.push(
                String(resultado.codigo_postal)
            );
        }


        return piezas.join(
            " · "
        );
    }


    function crearElementoResultado(resultado) {

        const item =
            document.createElement("li");

        const boton =
            document.createElement("button");

        boton.type =
            "button";

        boton.className =
            "crf-buscador-resultado";


        const titulo =
            document.createElement("strong");

        titulo.className =
            "crf-buscador-resultado-nombre";

        titulo.textContent =
            tituloResultado(resultado);

        boton.appendChild(
            titulo
        );


        const detalle =
            detalleResultado(resultado);


        if (detalle) {

            const span =
                document.createElement("span");

            span.className =
                "crf-buscador-resultado-detalle";

            span.textContent =
                detalle;

            boton.appendChild(
                span
            );
        }


        const coordenadas =
            coordenadasTexto(resultado);


        if (coordenadas) {

            const span =
                document.createElement("span");

            span.className =
                "crf-buscador-resultado-coords";

            span.textContent =
                coordenadas;

            boton.appendChild(
                span
            );
        }


        /* Sin coordenadas válidas el resultado no se puede
           seleccionar. */

        if (!coordenadasResultado(resultado)) {

            boton.disabled =
                true;

            boton.classList.add(
                "es-invalido"
            );

            boton.title =
                "Esta dirección no tiene coordenadas válidas.";

        } else {

            boton.addEventListener(
                "click",
                function () {

                    seleccionarResultado(
                        resultado
                    );
                }
            );
        }


        item.appendChild(
            boton
        );


        return item;
    }


    /* ========================================================
       ALTA DE PARADA DESDE UN RESULTADO
    ======================================================== */

    function numeroCoordenada(valor, limite) {

        if (
            valor === null ||
            valor === undefined ||
            typeof valor === "boolean"
        ) {

            return null;
        }


        if (
            typeof valor === "string" &&
            valor.trim() === ""
        ) {

            return null;
        }


        const numero =
            Number(valor);


        if (
            !isFinite(numero) ||
            Math.abs(numero) > limite
        ) {

            return null;
        }


        return numero;
    }


    /**
     * Coordenadas reales del resultado de Photon.
     *
     * Photon entrega números en "latitud" y "longitud" (las
     * coordenadas del geometry de la feature). Aquí solo se
     * validan y se convierten explícitamente a lat/lng: nunca
     * se geocodifica de nuevo ni se completan valores.
     */

    function coordenadasResultado(resultado) {

        if (!resultado) {

            return null;
        }


        const lat =
            numeroCoordenada(
                resultado.latitud,
                90
            );

        const lng =
            numeroCoordenada(
                resultado.longitud,
                180
            );


        if (
            lat === null ||
            lng === null
        ) {

            return null;
        }


        return {
            lat: lat,
            lng: lng
        };
    }


    /**
     * Nombre de la parada: calle y número si hay calle; si no,
     * el nombre descriptivo; si tampoco, el fallback de
     * coordenadas de la lista. Sin municipio, prefijos ni
     * recortes.
     */

    function nombreParada(resultado) {

        const calle =
            resultado.calle
                ? String(resultado.calle).trim()
                : "";

        const numero =
            resultado.numero
                ? String(resultado.numero).trim()
                : "";

        const nombre =
            resultado.nombre
                ? String(resultado.nombre).trim()
                : "";


        if (calle) {

            return numero
                ? calle + ", " + numero
                : calle;
        }


        if (nombre) {

            return nombre;
        }


        return coordenadasTexto(resultado);
    }


    function normalizarNombreParada(nombre) {

        return String(nombre || "")
            .trim()
            .toUpperCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/\s+/g, " ")
            .trim();
    }


    function paradasDelPlan(vehiculo) {

        if (
            typeof planificacionDia ===
                "undefined" ||
            !planificacionDia ||
            !vehiculo
        ) {

            return null;
        }


        const plan =
            planificacionDia[vehiculo];


        if (
            !plan ||
            !Array.isArray(plan.paradas)
        ) {

            return null;
        }


        return plan.paradas;
    }


    /**
     * Duplicado de una parada del buscador: deben coincidir las
     * coordenadas redondeadas a cinco decimales Y el nombre
     * normalizado. Dos establecimientos distintos en el mismo
     * portal siguen siendo válidos.
     */

    function esDuplicadoEnPlan(vehiculo, nombre, lat, lng) {

        const paradas =
            paradasDelPlan(vehiculo);


        if (!paradas) {

            return false;
        }


        const clave =
            normalizarNombreParada(nombre);

        const latitud =
            Number(lat).toFixed(5);

        const longitud =
            Number(lng).toFixed(5);


        return paradas.some(
            function (parada) {

                if (!parada) {

                    return false;
                }


                const latParada =
                    numeroCoordenada(parada.lat, 90);

                const lngParada =
                    numeroCoordenada(parada.lng, 180);


                if (
                    latParada === null ||
                    lngParada === null
                ) {

                    return false;
                }


                return (
                    latParada.toFixed(5) === latitud &&
                    lngParada.toFixed(5) === longitud &&
                    normalizarNombreParada(
                        parada.nombre
                    ) === clave
                );
            }
        );
    }


    function seleccionarResultado(resultado) {

        /* Doble clic o doble pulsación: una sola alta. */

        if (seleccionando) {

            return false;
        }


        const vehiculo =
            vehiculoId;


        if (!vehiculo) {

            mostrarMensaje(
                "No se ha podido identificar el vehículo de la planificación.",
                "error"
            );

            return false;
        }


        const creador =
            window.crearParadaDesdeCoordenadas;


        if (
            typeof creador !==
                "function"
        ) {

            mostrarMensaje(
                "El alta de paradas no está disponible en este momento.",
                "error"
            );

            return false;
        }


        const coordenadas =
            coordenadasResultado(resultado);


        if (!coordenadas) {

            mostrarMensaje(
                "Esta dirección no tiene coordenadas válidas y no se puede añadir.",
                "aviso"
            );

            return false;
        }


        const nombre =
            nombreParada(resultado);


        if (
            esDuplicadoEnPlan(
                vehiculo,
                nombre,
                coordenadas.lat,
                coordenadas.lng
            )
        ) {

            mostrarMensaje(
                "Esa dirección ya está en la planificación de este vehículo.",
                "aviso"
            );

            return false;
        }


        seleccionando =
            true;


        let creada =
            false;


        try {

            creada =
                creador(
                    vehiculo,
                    coordenadas.lat,
                    coordenadas.lng,
                    {
                        nombre: nombre,
                        origen: ORIGEN_PHOTON
                    }
                ) === true;

        } catch (error) {

            creada =
                false;

        } finally {

            seleccionando =
                false;
        }


        if (!creada) {

            mostrarMensaje(
                "No se ha podido crear la parada. Vuelve a intentarlo.",
                "error"
            );

            return false;
        }


        /* La función común ya ha ordenado, marcado la
           planificación, renderizado y lanzado el autosave. */

        cerrar();


        return true;
    }


    function textoCantidad(total) {

        if (total === 1) {

            return "1 dirección encontrada";
        }


        return total + " direcciones encontradas";
    }


    function textoSinResultados(salida) {

        const motivo =
            salida && salida.motivo_sin_resultados
                ? String(salida.motivo_sin_resultados)
                : "";


        if (motivo === "FILTRADO_TERRITORIAL") {

            return "No se han encontrado direcciones dentro de la provincia de Valencia.";
        }


        if (motivo === "RESULTADOS_INVALIDOS") {

            return "El servicio no ha devuelto direcciones utilizables.";
        }


        return "No se han encontrado direcciones para esa búsqueda.";
    }


    function pintarResultados(salida) {

        const lista =
            document.getElementById(
                ID_LISTA
            );


        if (!lista) {

            return;
        }


        const resultados =
            salida &&
            Array.isArray(salida.resultados)
                ? salida.resultados
                : [];


        if (!resultados.length) {

            mostrarMensaje(
                textoSinResultados(salida),
                "aviso"
            );

            return;
        }


        while (lista.firstChild) {

            lista.removeChild(
                lista.firstChild
            );
        }


        resultados.forEach(function (resultado) {

            lista.appendChild(
                crearElementoResultado(resultado)
            );
        });


        lista.classList.remove(
            "oculto"
        );


        mostrarMensaje(
            textoCantidad(
                resultados.length
            ),
            "info"
        );
    }


    /* ========================================================
       BÚSQUEDA
    ======================================================== */

    function asegurarLimiteProvincial() {

        const cargador =
            window.ServicioLimiteProvincia;


        if (
            !cargador ||
            typeof cargador.cargar !==
                "function"
        ) {

            return Promise.reject(
                errorLocal("LIMITE_NO_DISPONIBLE")
            );
        }


        return Promise.resolve()
            .then(function () {

                return cargador.cargar();
            })
            .then(function (limite) {

                const valido =
                    limite &&
                    limite.features &&
                    limite.features.length > 0;


                if (!valido) {

                    throw errorLocal("LIMITE_INVALIDO");
                }


                return limite;
            })
            .catch(function (error) {

                if (
                    error &&
                    (
                        error.codigo === "LIMITE_NO_DISPONIBLE" ||
                        error.codigo === "LIMITE_INVALIDO"
                    )
                ) {

                    throw error;
                }


                throw errorLocal("LIMITE_NO_DISPONIBLE");
            });
    }


    function consultarPhoton(consulta) {

        const photon =
            window.ServicioPhoton;


        if (
            !photon ||
            typeof photon.buscar !==
                "function"
        ) {

            return Promise.reject(
                errorLocal("SERVICIO_PHOTON_NO_DISPONIBLE")
            );
        }


        /* Sin opciones: el módulo aplica su sesgo geográfico por
           defecto y filtra a la provincia de Valencia. */

        return photon.buscar(
            consulta,
            {}
        );
    }


    function gestionarError(error) {

        const codigo =
            error && error.codigo
                ? String(error.codigo)
                : "";


        /* Las cancelaciones no son errores para el usuario. */

        if (
            codigo === "CANCELADA_VOLUNTARIA" ||
            codigo === "CANCELADA_POR_NUEVA_BUSQUEDA"
        ) {

            return;
        }


        if (codigo === "SIN_RESULTADOS") {

            mostrarMensaje(
                "No se han encontrado direcciones para esa búsqueda.",
                "aviso"
            );

            return;
        }


        if (codigo === "CONSULTA_REQUERIDA") {

            mostrarMensaje(
                "Escribe una dirección para buscar.",
                "aviso"
            );

            return;
        }


        if (
            codigo === "LIMITE_NO_DISPONIBLE" ||
            codigo === "LIMITE_INVALIDO"
        ) {

            mostrarMensaje(
                "No se ha podido cargar el límite provincial. Vuelve a pulsar Buscar para reintentarlo.",
                "error"
            );

            return;
        }


        if (
            codigo === "SERVICIO_PHOTON_NO_DISPONIBLE" ||
            codigo === "SERVICIO_GEOGRAFICO_NO_DISPONIBLE"
        ) {

            mostrarMensaje(
                "El servicio de direcciones no está disponible en este momento.",
                "error"
            );

            return;
        }


        if (codigo === "RED") {

            mostrarMensaje(
                "No se ha podido conectar con el servicio de direcciones. Revisa la conexión y vuelve a intentarlo.",
                "error"
            );

            return;
        }


        if (codigo === "TIMEOUT") {

            mostrarMensaje(
                "La búsqueda ha tardado demasiado. Vuelve a intentarlo.",
                "error"
            );

            return;
        }


        if (codigo === "HTTP") {

            mostrarMensaje(
                "El servicio de direcciones ha devuelto un error. Vuelve a intentarlo.",
                "error"
            );

            return;
        }


        if (
            codigo === "JSON_INVALIDO" ||
            codigo === "RESPUESTA_VACIA" ||
            codigo === "RESPUESTA_INVALIDA"
        ) {

            mostrarMensaje(
                "La respuesta del servicio de direcciones no es válida. Vuelve a intentarlo.",
                "error"
            );

            return;
        }


        mostrarMensaje(
            "No se ha podido completar la búsqueda. Vuelve a intentarlo.",
            "error"
        );
    }


    function iniciarBusqueda(consulta) {

        tokenBusqueda +=
            1;


        const token =
            tokenBusqueda;


        limpiarResultados();

        escribirEstado(
            true
        );


        asegurarLimiteProvincial()
            .then(function () {

                if (
                    token !==
                    tokenBusqueda
                ) {

                    return null;
                }


                return consultarPhoton(
                    consulta
                );
            })
            .then(function (salida) {

                if (
                    !salida ||
                    token !==
                        tokenBusqueda
                ) {

                    return;
                }


                escribirEstado(
                    false
                );

                pintarResultados(
                    salida
                );
            })
            .catch(function (error) {

                if (
                    token !==
                    tokenBusqueda
                ) {

                    return;
                }


                escribirEstado(
                    false
                );

                gestionarError(
                    error
                );
            });
    }


    function invalidarBusqueda() {

        tokenBusqueda +=
            1;


        const photon =
            window.ServicioPhoton;


        if (
            buscando &&
            photon &&
            typeof photon.cancelarBusqueda ===
                "function"
        ) {

            try {

                photon.cancelarBusqueda();
            } catch (error) {

                /* La cancelación nunca debe romper el cierre. */
            }
        }


        buscando =
            false;
    }


    function ejecutarBusqueda() {

        const campo =
            document.getElementById(
                ID_CAMPO
            );


        const consulta =
            campo && campo.value
                ? String(campo.value).trim()
                : "";


        if (!consulta) {

            invalidarBusqueda();

            escribirEstado(
                false
            );

            limpiarResultados();

            mostrarMensaje(
                "Escribe una dirección para buscar.",
                "aviso"
            );


            if (
                campo &&
                typeof campo.focus ===
                    "function"
            ) {

                campo.focus();
            }


            return false;
        }


        iniciarBusqueda(
            consulta
        );


        return true;
    }


    /* ========================================================
       APERTURA Y CIERRE
    ======================================================== */

    function posicionActualScroll() {

        const x =
            typeof window.scrollX ===
                "number"

                ? window.scrollX

                : window.pageXOffset;

        const y =
            typeof window.scrollY ===
                "number"

                ? window.scrollY

                : window.pageYOffset;


        return {
            x: isFinite(x) ? x : 0,
            y: isFinite(y) ? y : 0
        };
    }


    function bloquearFondo(activo) {

        if (
            typeof document ===
                "undefined" ||
            !document.body ||
            !document.body.classList
        ) {

            return;
        }


        if (activo === true) {

            document.body.classList.add(
                CLASE_FONDO_BLOQUEADO
            );

            return;
        }


        document.body.classList.remove(
            CLASE_FONDO_BLOQUEADO
        );
    }


    function restaurarScroll() {

        const posicion =
            posicionScroll;


        posicionScroll =
            null;


        if (
            !posicion ||
            typeof window.scrollTo !==
                "function"
        ) {

            return;
        }


        try {

            window.scrollTo(
                posicion.x,
                posicion.y
            );

        } catch (error) {

            try {

                window.scrollTo({
                    left: posicion.x,
                    top: posicion.y,
                    behavior: "auto"
                });

            } catch (errorSecundario) {

                /* La posición es cosmética: nunca impide el cierre. */
            }
        }
    }


    function instalarManejadores(panel) {

        if (manejadoresInstalados) {

            return;
        }


        manejadoresInstalados =
            true;


        panel.addEventListener(
            "click",
            function (evento) {

                const objetivo =
                    evento.target;


                if (
                    objetivo &&
                    typeof objetivo.getAttribute ===
                        "function" &&
                    objetivo.getAttribute(
                        ATRIBUTO_FONDO
                    ) === "true"
                ) {

                    cerrar();
                }
            }
        );


        const botonCerrar =
            document.getElementById(
                ID_BOTON_CERRAR
            );


        if (botonCerrar) {

            botonCerrar.addEventListener(
                "click",
                function () {

                    cerrar();
                }
            );
        }


        const formulario =
            document.getElementById(
                ID_FORMULARIO
            );


        if (formulario) {

            formulario.addEventListener(
                "submit",
                function (evento) {

                    if (
                        evento &&
                        typeof evento.preventDefault ===
                            "function"
                    ) {

                        evento.preventDefault();
                    }


                    ejecutarBusqueda();
                }
            );
        }


        /* En captura: el cierre del buscador se decide antes de
           que otros manejadores de Escape alteren el estado. */

        document.addEventListener(
            "keydown",
            manejarTecla,
            true
        );
    }


    function abrir(vehiculoIdRecibido) {

        const panel =
            obtenerPanel();


        if (!panel) {

            return false;
        }


        vehiculoId =
            vehiculoIdRecibido ===
                undefined ||
            vehiculoIdRecibido ===
                null

                ? null

                : String(
                    vehiculoIdRecibido
                );


        if (!abierto) {

            focoAnterior =
                document.activeElement;


            /* Se captura la posición antes de bloquear el fondo. */

            posicionScroll =
                posicionActualScroll();


            instalarManejadores(
                panel
            );


            invalidarBusqueda();

            limpiarResultados();

            mostrarPista();

            escribirEstado(
                false
            );


            panel.classList.remove(
                "oculto"
            );

            panel.setAttribute(
                "aria-hidden",
                "false"
            );


            bloquearFondo(
                true
            );


            abierto =
                true;
        }


        enfocarInicial(
            panel
        );


        return true;
    }


    function cerrar() {

        const panel =
            obtenerPanel();


        if (
            !panel ||
            !abierto
        ) {

            return false;
        }


        panel.classList.add(
            "oculto"
        );


        abierto =
            false;


        /* Solo se retira la clase propia: si el modal de avisos
           sigue abierto, su bloqueo permanece. */

        bloquearFondo(
            false
        );


        /* Nada de la sesión anterior debe reaparecer al reabrir. */

        invalidarBusqueda();

        escribirEstado(
            false
        );

        limpiarResultados();

        mostrarPista();


        devolverFoco();


        /* Después del foco (pedido con preventScroll) y antes de
           dar el cierre por bueno. */

        restaurarScroll();


        panel.setAttribute(
            "aria-hidden",
            "true"
        );


        return true;
    }


    return {
        abrir: abrir,
        cerrar: cerrar,
        buscar: ejecutarBusqueda,
        estaAbierto: estaAbierto,
        estaBuscando: estaBuscando,
        obtenerVehiculoId: function () {

            return vehiculoId;
        }
    };
})();


if (typeof window !== "undefined") {

    window.BuscadorDireccion =
        BuscadorDireccion;


    /* Punto de entrada que ya invoca rutas.js */

    window.abrirBuscadorDireccion =
        BuscadorDireccion.abrir;
}
