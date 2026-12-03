/* ============================================================
   CRF LA GRANJA DE EL SALER
   RUTAS.JS · PLANIFICACIÓN Y GESTIÓN DE PARADAS
============================================================ */

/* ============================================================
   ESTADO GLOBAL
============================================================ */

let planificacionDia = {};
let vehiculoPlanSeleccionado = null;
/* A-1.3a · controladores OSRM por vehículo. */
let controladoresCalculoOSRM = {};

let versionesRecalculoPlanificacion = {};

/* Evita lanzar dos recálculos conjuntos simultáneos. */
let recalculoPlanificacionTodosEnCurso = false;

/* A-1.3c · identidad y cancelación del lote global. */
let idRecalculoTodos = 0;
let cancelacionRecalculoTodosId = 0;
let controladorLoteActual = null;

/* Evita lanzar dos optimizaciones de ruta simultáneas. */
let optimizacionRutaEnCurso = null;

/* Evita lanzar dos consultas de alternativas de trazado simultáneas. */
let alternativasRutaEnCurso = null;


/*
 * FASE B · Comprueba si una versión de recálculo sigue siendo
 * la vigente para un vehículo. Solo la versión actualmente
 * vigente puede escribir resultados en planificacionDia.
 * Una versionLocal undefined (llamadas directas sin versionar)
 * conserva el comportamiento anterior sin comprobación.
 */
function versionVigente(
    vehiculoId,
    versionLocal
) {

    if (versionLocal === undefined) {
        return true;
    }


    return versionesRecalculoPlanificacion[
        vehiculoId
    ] === versionLocal;
}

/*
 * A-1.3a · controlador del cálculo de un vehículo.
 * Se crea antes de abortar el anterior y solo el vigente
 * puede borrar su entrada del mapa.
 */
function registrarControladorCalculoOSRM(vehiculoId) {
    const clave = String(vehiculoId);
    const anterior = controladoresCalculoOSRM[clave] || null;
    const controlador =
        typeof AbortController === "function"
            ? new AbortController()
            : null;

    controladoresCalculoOSRM[clave] = controlador;

    if (anterior && anterior !== controlador) {
        try {
            anterior.abort();
        } catch (error) {
            /* un aborto ya consumido no impide el cálculo nuevo */
        }
    }

    return controlador;
}


/*
 * Solo borra la entrada si sigue siendo su propio controlador.
 * El finally de un cálculo antiguo no puede eliminar el nuevo.
 */
function liberarControladorCalculoOSRM(vehiculoId, controlador) {
    const clave = String(vehiculoId);

    if (controladoresCalculoOSRM[clave] !== controlador) {
        return false;
    }

    delete controladoresCalculoOSRM[clave];

    return true;
}


function cancelarCalculoOSRM(vehiculoId) {
    const clave = String(vehiculoId);
    const controlador = controladoresCalculoOSRM[clave] || null;

    if (!controlador) {
        return false;
    }

    delete controladoresCalculoOSRM[clave];

    try {
        controlador.abort();
    } catch (error) {
        return false;
    }

    return true;
}


/*
 * A-1.3b · cancela todos los cálculos OSRM en vuelo. Solo se
 * usa cuando cambia el conjunto de planes (reconstrucción del
 * día): no distingue vehículos porque todos quedan obsoletos.
 */
function cancelarTodosLosCalculosOSRM() {
    const claves = Object.keys(controladoresCalculoOSRM);
    let cancelados = 0;

    claves.forEach(function(vehiculoId) {
        if (cancelarCalculoOSRM(vehiculoId)) {
            cancelados += 1;
        }
    });

    return cancelados;
}


/*
 * A-1.3c · cancela solo el controlador que el lote registró, y solo
 * si sigue siendo exactamente el mismo. Si otro cálculo lo sustituyó,
 * no se toca: el cálculo individual debe continuar.
 */
function cancelarControladorCalculoOSRMDeLote(
    vehiculoId,
    controlador,
    loteId
) {

    const clave = String(vehiculoId);
    const actual = controladorLoteActual;


    if (!controlador || !actual) {
        return false;
    }


    if (
        actual.loteId !== loteId ||
        actual.controlador !== controlador
    ) {
        return false;
    }


    if (controladoresCalculoOSRM[clave] !== controlador) {
        return false;
    }


    delete controladoresCalculoOSRM[clave];


    try {
        controlador.abort();
    } catch (error) {
        return false;
    }


    return true;
}


function solicitarCancelacionRecalculoTodos() {

    if (!recalculoPlanificacionTodosEnCurso) {
        return false;
    }


    const loteId =
        idRecalculoTodos;


    cancelacionRecalculoTodosId =
        loteId;


    const actual =
        controladorLoteActual;


    if (
        actual &&
        actual.loteId === loteId
    ) {

        cancelarControladorCalculoOSRMDeLote(
            actual.vehiculoId,
            actual.controlador,
            loteId
        );
    }


    return true;
}


function estaRecalculoTodosEnCurso() {

    return recalculoPlanificacionTodosEnCurso === true;
}


if (typeof window !== "undefined") {
    window.cancelarControladorCalculoOSRMDeLote =
        cancelarControladorCalculoOSRMDeLote;
    window.solicitarCancelacionRecalculoTodos =
        solicitarCancelacionRecalculoTodos;
    window.estaRecalculoTodosEnCurso =
        estaRecalculoTodosEnCurso;
}

if (typeof globalThis !== "undefined") {
    globalThis.cancelarControladorCalculoOSRMDeLote =
        cancelarControladorCalculoOSRMDeLote;
    globalThis.solicitarCancelacionRecalculoTodos =
        solicitarCancelacionRecalculoTodos;
    globalThis.estaRecalculoTodosEnCurso =
        estaRecalculoTodosEnCurso;
}


function esCancelacionOSRM(error) {
    return !!(
        error &&
        (
            error.codigo === "OSRM_CANCELADO" ||
            error.cancelado === true ||
            error.name === "AbortError"
        )
    );
}

/* Filtros de avisos */
let filtroAvisosTexto = "";
let filtroAvisosEstado = "PENDIENTE";


/* ============================================================
   ACCESO A DATOS DE LA APLICACIÓN
   ------------------------------------------------------------
   La aplicación carga y normaliza los datos en app.js dentro
   de window.DATOS_MOCK.
============================================================ */

/*
 * app.js normaliza /todo en una estructura propia y no conserva
 * confirmaciones_ok. Se guarda el indicador crudo de la respuesta
 * antes de esa normalización para que el bloqueo fail-closed no
 * dependa de un campo que se pierde en el camino.
 */
(function conservarConfirmacionesOk() {

    if (typeof window === "undefined" || !window) {
        return;
    }


    window.CRF_CONFIRMACIONES_OK = false;
    window.CRF_CONFIRMACIONES_OK_RECIBIDO = false;


    const api =
        typeof API !== "undefined" && API
            ? API
            : window.API;


    if (
        !api ||
        typeof api.obtenerDatos !== "function"
    ) {
        return;
    }


    const obtenerDatosOriginal =
        api.obtenerDatos;


    if (obtenerDatosOriginal.__crfA6 === true) {
        return;
    }


    const indicadorConfirmaciones = function(datos) {

        if (
            datos &&
            typeof datos.confirmaciones_ok === "boolean"
        ) {
            return datos.confirmaciones_ok;
        }


        /* En modo mock no hay backend de confirmaciones. */
        return !!(
            typeof CONFIG !== "undefined" &&
            CONFIG &&
            CONFIG.modo === "mock"
        );
    };


    const obtenerDatosEnvuelto = function() {

        /*
         * Cada carga empieza sin confianza. Si la petición falla o
         * se rechaza, el indicador no puede conservar un true de la
         * carga anterior.
         */
        window.CRF_CONFIRMACIONES_OK = false;
        window.CRF_CONFIRMACIONES_OK_RECIBIDO = false;


        const resultado =
            obtenerDatosOriginal.apply(this, arguments);


        if (
            resultado &&
            typeof resultado.then === "function"
        ) {

            return resultado.then(function(datos) {

                window.CRF_CONFIRMACIONES_OK =
                    indicadorConfirmaciones(datos);

                window.CRF_CONFIRMACIONES_OK_RECIBIDO = true;

                return datos;
            });
        }


        window.CRF_CONFIRMACIONES_OK =
            indicadorConfirmaciones(resultado);

        window.CRF_CONFIRMACIONES_OK_RECIBIDO = true;


        return resultado;
    };


    obtenerDatosEnvuelto.__crfA6 = true;

    api.obtenerDatos =
        obtenerDatosEnvuelto;
})();


function obtenerDatosAplicacion() {
    return (
        window.DATOS_MOCK &&
        typeof window.DATOS_MOCK === "object"
            ? window.DATOS_MOCK
            : {}
    );
}


/* ============================================================
   INICIALIZACIÓN
============================================================ */

async function inicializarPlanificacion() {
    try {

        /*
         * IMPORTANTE:
         * Los datos ya han sido cargados por app.js mediante
         * API.obtenerDatos() y almacenados en window.DATOS_MOCK.
         *
         * No llamar a cargarDatos(), porque esa función no
         * existe en la arquitectura actual.
         */

        const datos =
            obtenerDatosAplicacion();

        if (
            !datos ||
            typeof datos !== "object"
        ) {
            throw new Error(
                "No están disponibles los datos de la aplicación."
            );
        }

        renderizarLeyendaRutas();

        cargarPlanificacionDesdeDatos();

        seleccionarVehiculoPlanInicial();

        renderizarAvisosPendientes();

        renderizarPlanificacion();


        /*
         * BLOQUE 7 · el mapa se dibujó antes de cargar los planes.
         * Se refresca para que el vehículo y su recorrido diario
         * reflejen la ruta seleccionada, no solo la habitual.
         */
        refrescarMapaPlanificacion();


        /*
         * FASE 3F.6.7-C4-B · recuperar marcas de borrado
         * ANTES de que cualquier gesto pueda emitir: los
         * bloqueos reconstruidos frenan de inmediato todas
         * las vías de guardado. Nunca interrumpe el arranque.
         */
        try {

            if (
                typeof recuperarMarcasBorradoAlIniciar ===
                    "function"
            ) {

                recuperarMarcasBorradoAlIniciar();
            }

        } catch (error) {

            console.error(
                "No se pudo recuperar el registro de borrados:",
                error
            );
        }

    } catch (error) {

        console.error(
            "Error inicializando planificación:",
            error
        );

        const avisos =
            document.getElementById(
                "avisos-pendientes-planificacion"
            );

        if (avisos) {
            avisos.innerHTML = `
                <div class="sin-avisos-pendientes">
                    No se han podido cargar los avisos.
                </div>
            `;
        }

        const planificacion =
            document.getElementById(
                "planificacion-dia"
            );

        if (planificacion) {
            planificacion.innerHTML = `
                <div class="sin-planificacion">
                    No se ha podido cargar la planificación.
                </div>
            `;
        }
    }
}


/* ============================================================
   AVISOS
============================================================ */

/**
 * Devuelve todos los avisos disponibles.
 */
function obtenerTodosAvisos() {

    const datos =
        obtenerDatosAplicacion();

    return Array.isArray(
        datos.AVISOS
    )
        ? datos.AVISOS
        : [];
}


/**
 * FASE AVISOS · F3: un plan pertenece a la fecha seleccionada
 * (fecha de pertenencia cargada en esta sesión). Los planes de
 * otras fechas no deben bloquear traslados ni ocultar avisos.
 */
function planPerteneceAFechaSeleccionada(plan) {

    if (!plan) {
        return false;
    }

    const fechaPlan =
        fechaServidorValidaRutas(plan.fecha);

    const fechaActual =
        fechaServidorValidaRutas(fechaServidor);

    /*
     * Sin fecha (servidor desconocido o plan sin fecha) no se
     * puede distinguir el día: se mantiene la protección para
     * no duplicar avisos dentro de la sesión.
     */
    if (!fechaPlan || !fechaActual) {
        return true;
    }

    return fechaPlan === fechaActual;
}


function encontrarVehiculoConAvisoEnFechaSeleccionada(avisoId) {

    for (
        const vehiculoId
        in planificacionDia
    ) {

        const plan =
            planificacionDia[vehiculoId];

        if (!planPerteneceAFechaSeleccionada(plan)) {
            continue;
        }

        if (
            plan.paradas &&
            plan.paradas.some(
                parada => {
                    return (
                        String(parada.tipo).toUpperCase() === "AVISO" &&
                        String(
                            parada.avisoId ||
                            parada.id_aviso ||
                            parada.id
                        ) === String(avisoId)
                    );
                }
            )
        ) {
            return vehiculoId;
        }
    }

    return null;
}


function avisoEstaPlanificadoEnFechaSeleccionada(avisoId) {

    return (
        encontrarVehiculoConAvisoEnFechaSeleccionada(avisoId) !== null
    );
}


/**
 * Estado efectivo de un aviso para la fecha seleccionada.
 *
 * La planificación es la referencia de asignación: un aviso que
 * figura en un plan válido de la fecha seleccionada se clasifica
 * como ASIGNADO aunque su estado persistido siga siendo
 * PENDIENTE. RECOGIDO siempre prevalece. No modifica el aviso.
 */
function obtenerEstadoEfectivoAviso(aviso) {

    const estado =
        normalizarEstado(
            aviso && aviso.estado
        );


    if (estado === "RECOGIDO") {
        return "RECOGIDO";
    }


    const idAviso =
        obtenerIdAviso(
            aviso
        );


    if (
        idAviso === null ||
        idAviso === undefined
    ) {
        return estado;
    }


    return avisoEstaPlanificadoEnFechaSeleccionada(
        idAviso
    )
        ? "ASIGNADO"
        : estado;
}


/**
 * Devuelve los avisos cuyo estado efectivo es PENDIENTE.
 *
 * Un aviso incluido en un plan válido de la fecha seleccionada
 * se clasifica como ASIGNADO y no aparece en esta lista. La
 * exclusión anti-duplicado del menú de añadir paradas sigue en
 * obtenerAvisosDisponiblesParaPlan().
 */
function obtenerAvisosPendientes() {

    return obtenerTodosAvisos()
        .filter(
            aviso =>
                obtenerEstadoEfectivoAviso(
                    aviso
                ) === "PENDIENTE"
        );
}


/**
 * CORRECCIÓN FILTRO · PENDIENTES: avisos disponibles para una
 * NUEVA parada de la planificación (menú «Añadir» de una
 * parada). Mantiene la exclusión de los avisos ya incorporados
 * a la planificación de la fecha seleccionada para no duplicar
 * paradas del mismo aviso.
 */
function obtenerAvisosDisponiblesParaPlan() {

    return obtenerAvisosPendientes()
        .filter(
            aviso =>
                !avisoEstaPlanificadoEnFechaSeleccionada(
                    obtenerIdAviso(aviso)
                )
        );
}



/**
 * Obtiene el colaborador/punto asociado al aviso.
 */
function obtenerColaboradorAviso(aviso) {

    if (!aviso) {
        return "Sin colaborador";
    }

    return (
        aviso.colaborador ||
        aviso.nombre_colaborador ||
        aviso.punto ||
        aviso.nombre_punto ||
        aviso.punto_recogida ||
        aviso.COLABORADOR ||
        aviso.NOMBRE_COLABORADOR ||
        aviso.NOMBRE_PUNTO ||
        "Sin colaborador"
    );
}


/**
 * Obtiene el municipio del aviso.
 *
 * Los avisos normalizados actualmente pueden no llevar
 * municipio directamente. En ese caso se busca el municipio
 * del punto permanente asociado.
 */
function obtenerMunicipioAviso(aviso) {

    if (!aviso) {
        return "—";
    }

    const municipioDirecto =
        aviso.municipio ||
        aviso.localidad ||
        aviso.MUNICIPIO ||
        aviso.LOCALIDAD;

    if (municipioDirecto) {
        return municipioDirecto;
    }


    /*
     * Si el aviso tiene puntoId, buscamos el punto en
     * PUNTOS_RECOGIDA.
     */

    const puntoId =
        aviso.puntoId ||
        aviso.id_punto ||
        aviso.punto_id ||
        aviso.PUNTO_ID ||
        null;

    if (puntoId) {

        const datos =
            obtenerDatosAplicacion();

        const puntos =
            Array.isArray(
                datos.PUNTOS_RECOGIDA
            )
                ? datos.PUNTOS_RECOGIDA
                : [];

        const punto =
            puntos.find(
                elemento => {

                    const id =
                        elemento.id_punto ||
                        elemento.id ||
                        elemento.ID_PUNTO;

                    return (
                        String(id) ===
                        String(puntoId)
                    );
                }
            );

        if (
            punto &&
            punto.municipio
        ) {
            return punto.municipio;
        }
    }


    /*
     * También se contempla un punto recibido como objeto.
     */

    if (
        aviso.punto_recogida &&
        typeof aviso.punto_recogida === "object"
    ) {

        return (
            aviso.punto_recogida.municipio ||
            "—"
        );
    }

    return "—";
}


/**
 * Obtiene el teléfono del aviso.
 */
function obtenerTelefonoAviso(aviso) {

    if (!aviso) {
        return "—";
    }

    return (
        aviso.telefono ||
        aviso.telefono_contacto ||
        aviso.telefono_aviso ||
        aviso.phone ||
        aviso.TELEFONO ||
        aviso.TELEFONO_CONTACTO ||
        "—"
    );
}


/**
 * Obtiene la especie indicada en el aviso.
 */
function obtenerEspecieAviso(aviso) {

    if (!aviso) {
        return "Especie no indicada";
    }

    return (
        aviso.especie ||
        aviso.especie_reportada ||
        aviso.ESPECIE ||
        aviso.ESPECIE_REPORTADA ||
        "Especie no indicada"
    );
}


/**
 * Obtiene la cantidad de animales.
 */
function obtenerCantidadAviso(aviso) {

    if (!aviso) {
        return 1;
    }

    const cantidad =
        aviso.cantidad ??
        aviso.numero_animales ??
        aviso.animales ??
        aviso.CANTIDAD ??
        aviso.NUMERO_ANIMALES ??
        1;

    const numero =
        Number(cantidad);

    return (
        Number.isFinite(numero) &&
        numero > 0
    )
        ? numero
        : 1;
}


/**
 * Obtiene el punto/dirección principal del aviso.
 */
function obtenerPuntoAviso(aviso) {

    if (!aviso) {
        return "Punto no indicado";
    }

    return (
        aviso.punto ||
        aviso.nombre_punto ||
        aviso.punto_recogida ||
        aviso.direccion ||
        aviso.PUNTO ||
        aviso.NOMBRE_PUNTO ||
        aviso.DIRECCION ||
        "Punto no indicado"
    );
}


/**
 * Obtiene la ruta geográfica asociada al aviso.
 */
function obtenerRutaAviso(aviso) {

    if (!aviso) {
        return "";
    }

    return (
        aviso.ruta_id ||
        aviso.ruta ||
        aviso.ruta_geografica ||
        aviso.RUTA_ID ||
        aviso.RUTA ||
        aviso.RUTA_GEOGRAFICA ||
        ""
    );
}


/**
 * Devuelve todos los avisos aplicando búsqueda y estado.
 */
function obtenerAvisosFiltrados() {

    const avisos =
        obtenerTodosAvisos();

    const textoBusqueda =
        normalizarTexto(
            filtroAvisosTexto
        );

    return avisos.filter(
        aviso => {

            /* --------------------------------------------
               Filtro por estado
            --------------------------------------------- */

            if (
                filtroAvisosEstado &&
                filtroAvisosEstado !== "TODOS"
            ) {

                const estado =
                    obtenerEstadoEfectivoAviso(
                        aviso
                    );

                if (
                    estado !==
                    normalizarEstado(
                        filtroAvisosEstado
                    )
                ) {
                    return false;
                }
            }


            /*
             * El estado efectivo ya incorpora la pertenencia al
             * plan válido de la fecha seleccionada. La exclusión
             * anti-duplicado sigue reservada al menú de añadir
             * paradas (obtenerAvisosDisponiblesParaPlan).
             */

            /* --------------------------------------------
               Filtro de texto
            --------------------------------------------- */

            if (!textoBusqueda) {
                return true;
            }


            const camposBusqueda = [

                obtenerIdAviso(
                    aviso
                ),

                obtenerEspecieAviso(
                    aviso
                ),

                obtenerColaboradorAviso(
                    aviso
                ),

                obtenerMunicipioAviso(
                    aviso
                ),

                obtenerPuntoAviso(
                    aviso
                ),

                obtenerTelefonoAviso(
                    aviso
                ),

                obtenerNombreRuta(
                    obtenerRutaAviso(
                        aviso
                    )
                )
            ];


            const textoCompleto =
                normalizarTexto(
                    camposBusqueda
                        .filter(
                            valor =>
                                valor !== null &&
                                valor !== undefined
                        )
                        .join(" ")
                );


            return textoCompleto.includes(
                textoBusqueda
            );
        }
    );
}


/**
 * Renderiza el bloque completo de avisos pendientes.
 */
function renderizarAvisosPendientes() {

    const contenedor =
        document.getElementById(
            "avisos-pendientes-planificacion"
        );

    const contador =
        document.getElementById(
            "contador-avisos-pendientes"
        );

    if (!contenedor) {
        return;
    }


    const avisosPendientes =
        obtenerAvisosPendientes();

    const avisos =
        obtenerAvisosFiltrados();


    /* --------------------------------------------
       Contador principal
    --------------------------------------------- */

    if (contador) {

        contador.textContent =
            avisosPendientes.length;
    }


    /* --------------------------------------------
       Estado actual
    --------------------------------------------- */

    const estadoActual =
        filtroAvisosEstado ||
        "PENDIENTE";

    const textoBusqueda =
        filtroAvisosTexto ||
        "";


    /* --------------------------------------------
       Construcción
    --------------------------------------------- */

    contenedor.innerHTML = `

        <div class="cabecera-avisos-pendientes">

            <div class="controles-avisos-pendientes">

                <div class="buscador-avisos-pendientes">

                    <label
                        for="buscador-avisos-pendientes"
                        class="sr-only"
                    >
                        Buscar avisos
                    </label>

                    <span
                        class="icono-buscador-avisos"
                        aria-hidden="true"
                    >
                        🔎
                    </span>

                    <input
                        id="buscador-avisos-pendientes"
                        name="buscador-avisos-pendientes"
                        type="search"
                        placeholder="Buscar por municipio, colaborador, ID o especie..."
                        value="${escaparHTML(
                            textoBusqueda
                        )}"
                        oninput="filtrarAvisosPendientes(this.value)"
                    />

                </div>


                <div class="filtro-avisos-pendientes">

                    <label
                        for="filtro-estado-avisos"
                        class="sr-only"
                    >
                        Filtrar avisos por estado
                    </label>

                    <select
                        id="filtro-estado-avisos"
                        name="filtro-estado-avisos"
                        onchange="cambiarFiltroAvisosPendientes(this.value)"
                    >

                        <option
                            value="PENDIENTE"
                            ${
                                estadoActual === "PENDIENTE"
                                    ? "selected"
                                    : ""
                            }
                        >
                            Pendientes
                        </option>

                        <option
                            value="ASIGNADO"
                            ${
                                estadoActual === "ASIGNADO"
                                    ? "selected"
                                    : ""
                            }
                        >
                            Asignados
                        </option>

                        <option
                            value="RECOGIDO"
                            ${
                                estadoActual === "RECOGIDO"
                                    ? "selected"
                                    : ""
                            }
                        >
                            Recogidos
                        </option>

                        <option
                            value="TODOS"
                            ${
                                estadoActual === "TODOS"
                                    ? "selected"
                                    : ""
                            }
                        >
                            Todos
                        </option>

                    </select>

                </div>


                ${
                    estadoActual !== "TODOS"
                        ? `
                            <button
                                type="button"
                                class="boton-ver-todos-avisos"
                                onclick="mostrarTodosAvisos()"
                            >
                                Ver todos
                            </button>
                        `
                        : ""
                }

            </div>

        </div>


        ${
            avisos.length
                ? `

                    <div class="tabla-avisos-wrapper">

                        <table
                            class="tabla-avisos-pendientes"
                        >

                            <thead>

                                <tr>

                                    <th scope="col">
                                        ID
                                    </th>

                                    <th scope="col">
                                        COLABORADOR
                                    </th>

                                    <th scope="col">
                                        MUNICIPIO
                                    </th>

                                    <th scope="col">
                                        ANIMALES
                                    </th>

                                    <th scope="col">
                                        ESTADO
                                    </th>

                                    <th scope="col">
                                        TELÉFONO
                                    </th>

                                    <th scope="col">
                                        VEHÍCULO
                                    </th>

                                    <th scope="col">
                                        ACCIONES
                                    </th>

                                </tr>

                            </thead>


                            <tbody>

                                ${
                                    avisos
                                        .map(
                                            aviso =>
                                                crearFilaAvisoPendiente(
                                                    aviso
                                                )
                                        )
                                        .join("")
                                }

                            </tbody>

                        </table>

                    </div>

                `
                : `

                    <div class="sin-avisos-pendientes">

                        ${
                            textoBusqueda
                                ? "No se han encontrado avisos que coincidan con la búsqueda."
                                : estadoActual === "PENDIENTE"
                                    ? "No hay avisos pendientes de asignar."
                                    : "No hay avisos para mostrar con este filtro."
                        }

                    </div>

                `
        }

    `;
}


/**
 * Crea una fila de la tabla de avisos.
 */
function crearFilaAvisoPendiente(
    aviso
) {

    const idAviso =
        obtenerIdAviso(
            aviso
        );

    const idTexto =
        idAviso !== null &&
        idAviso !== undefined
            ? String(idAviso)
            : "—";

    const colaborador =
        obtenerColaboradorAviso(
            aviso
        );

    const municipio =
        obtenerMunicipioAviso(
            aviso
        );

    const especie =
        obtenerEspecieAviso(
            aviso
        );

    const cantidad =
        obtenerCantidadAviso(
            aviso
        );

    const telefono =
        obtenerTelefonoAviso(
            aviso
        );

    const estado =
        obtenerEstadoEfectivoAviso(
            aviso
        ) ||
        "PENDIENTE";

    const ruta =
        obtenerRutaAviso(
            aviso
        );

    const vehiculoEnPlan =
        idAviso !== null &&
        idAviso !== undefined
            ? encontrarVehiculoConAvisoEnFechaSeleccionada(
                idAviso
            )
            : null;

    const vehiculoAsignado =
        vehiculoEnPlan ||
        aviso.vehiculo_id ||
        aviso.vehiculo ||
        aviso.id_vehiculo ||
        "";


    const vehiculoRecomendado =
        obtenerVehiculoRecomendado(
            aviso
        );


    const vehiculoSeleccionado =
        vehiculoAsignado ||
        vehiculoRecomendado ||
        "";


    /* --------------------------------------------
       Estado visual
    --------------------------------------------- */

    let claseEstado =
        "estado-aviso-tabla";


    if (
        estado === "PENDIENTE"
    ) {
        claseEstado +=
            " estado-aviso-pendiente";
    }


    if (
        estado === "ASIGNADO"
    ) {
        claseEstado +=
            " estado-aviso-asignado";
    }


    if (
        estado === "RECOGIDO"
    ) {
        claseEstado +=
            " estado-aviso-recogido";
    }


    const textoEstado =
        textoEstadoParada(
            estado
        );


    /* --------------------------------------------
       Selector de vehículo
    --------------------------------------------- */

    let controlVehiculo = "";


    if (
        estado === "RECOGIDO"
    ) {

        controlVehiculo = `

            <span
                class="vehiculo-aviso-tabla vehiculo-sin-accion"
            >
                ${
                    vehiculoAsignado
                        ? escaparHTML(
                            obtenerNombreVehiculo(
                                vehiculoAsignado
                            )
                        )
                        : "—"
                }
            </span>

        `;

    } else {

        const botonTexto =
            estado === "ASIGNADO"
                ? "Cambiar"
                : "Asignar";


        const idSeguro =
            String(
                idAviso
            );


        controlVehiculo = `

            <div
                class="asignacion-aviso-tabla"
            >

                <label
                    for="vehiculo-aviso-${escaparHTML(
                        idSeguro
                    )}"
                    class="sr-only"
                >
                    Vehículo para aviso
                    ${escaparHTML(idSeguro)}
                </label>


                <select
                    id="vehiculo-aviso-${escaparHTML(
                        idSeguro
                    )}"
                    name="vehiculo-aviso-${escaparHTML(
                        idSeguro
                    )}"
                    class="selector-vehiculo-aviso"
                    data-aviso-id="${escaparHTML(
                        idSeguro
                    )}"
                    aria-label="Vehículo para aviso ${escaparHTML(
                        idSeguro
                    )}"
                >

                    ${crearOpcionesVehiculosAsignacion(
                        vehiculoSeleccionado
                    )}

                </select>


                <button
                    type="button"
                    class="boton-asignar-aviso"
                    onclick="asignarAvisoAVehiculo('${escaparHTML(
                        idSeguro
                    )}')"
                >
                    ${botonTexto}
                </button>

            </div>

        `;
    }


    return `

        <tr
            class="fila-aviso-pendiente"
            data-aviso-id="${escaparHTML(
                String(idAviso)
            )}"
            data-ruta="${escaparHTML(
                String(ruta)
            )}"
        >

            <td class="celda-id-aviso">

                <strong>
                    #${escaparHTML(idTexto)}
                </strong>

            </td>


            <td class="celda-colaborador-aviso">

                <strong>
                    ${escaparHTML(
                        String(colaborador)
                    )}
                </strong>

                <span
                    class="especie-secundaria-aviso"
                >
                    ${escaparHTML(
                        String(especie)
                    )}
                </span>

            </td>


            <td class="celda-municipio-aviso">

                <strong>
                    ${escaparHTML(
                        String(municipio)
                    )}
                </strong>

            </td>


            <td class="celda-animales-aviso">

                <span
                    class="cantidad-animales-aviso"
                >
                    ${escaparHTML(
                        String(cantidad)
                    )}
                </span>

            </td>


            <td class="celda-estado-aviso">

                <span
                    class="${claseEstado}"
                >

                    <span
                        class="punto-estado-aviso"
                        aria-hidden="true"
                    ></span>

                    ${escaparHTML(
                        textoEstado
                    )}

                </span>

            </td>


            <td class="celda-telefono-aviso">

                ${
                    telefono !== "—"
                        ? `
                            <span>
                                ${escaparHTML(
                                    String(
                                        telefono
                                    )
                                )}
                            </span>
                        `
                        : `
                            <span
                                class="telefono-no-disponible"
                            >
                                —
                            </span>
                        `
                }

            </td>


            <td class="celda-vehiculo-aviso">

                ${controlVehiculo}

            </td>


            <td class="celda-acciones-aviso">

                ${
                    idAviso !== null &&
                    idAviso !== undefined
                        ? `
                            <div
                                class="acciones-aviso-tabla"
                            >

                                <button
                                    type="button"
                                    class="boton-asignar-aviso boton-accion-aviso"
                                    title="Ver aviso en el mapa"
                                    aria-label="Ver aviso ${escaparHTML(
                                        String(idAviso)
                                    )} en el mapa"
                                    data-aviso-id="${escaparHTML(
                                        String(idAviso)
                                    )}"
                                    onclick="event.stopPropagation(); verAvisoEnMapa(this.dataset.avisoId)"
                                >
                                    📍
                                </button>


                                <button
                                    type="button"
                                    class="boton-editar-aviso boton-accion-aviso"
                                    title="Editar aviso"
                                    aria-label="Editar aviso ${escaparHTML(
                                        String(idAviso)
                                    )}"
                                    data-aviso-id="${escaparHTML(
                                        String(idAviso)
                                    )}"
                                    onclick="event.stopPropagation(); abrirFormularioEdicionAviso(this.dataset.avisoId)"
                                >
                                    ✏️
                                </button>


                                <button
                                    type="button"
                                    class="boton-eliminar-aviso boton-accion-aviso"
                                    title="Eliminar aviso"
                                    aria-label="Eliminar aviso ${escaparHTML(
                                        String(idAviso)
                                    )}"
                                    data-aviso-id="${escaparHTML(
                                        String(idAviso)
                                    )}"
                                    onclick="event.stopPropagation(); eliminarAvisoAplicacion(this.dataset.avisoId)"
                                >
                                    🗑️
                                </button>

                            </div>
                        `
                        : ""
                }

            </td>

        </tr>

    `;
}


/**
 * Cambia el texto de búsqueda de avisos.
 */
function filtrarAvisosPendientes(
    valor
) {

    filtroAvisosTexto =
        String(
            valor || ""
        );

    renderizarAvisosPendientes();
}


/**
 * Cambia el filtro de estado.
 */
function cambiarFiltroAvisosPendientes(
    valor
) {

    filtroAvisosEstado =
        String(
            valor ||
            "PENDIENTE"
        );

    renderizarAvisosPendientes();
}


/**
 * Muestra todos los avisos.
 */
function mostrarTodosAvisos() {

    filtroAvisosEstado =
        "TODOS";

    renderizarAvisosPendientes();
}


/* ============================================================
   ASIGNACIÓN INTELIGENTE
============================================================ */

function obtenerVehiculoRecomendado(
    aviso
) {

    const planes =
        Object.values(
            planificacionDia
        );


    if (!planes.length) {
        return null;
    }


    let mejorVehiculo =
        null;

    let mejorPuntuacion =
        -Infinity;


    planes.forEach(
        plan => {

            const puntuacion =
                evaluarVehiculoParaAviso(
                    plan,
                    aviso
                );


            if (
                puntuacion >
                mejorPuntuacion
            ) {

                mejorPuntuacion =
                    puntuacion;

                mejorVehiculo =
                    plan.vehiculoId;
            }
        }
    );


    return mejorVehiculo;
}


function evaluarVehiculoParaAviso(
    plan,
    aviso
) {

    let puntuacion =
        0;


    const rutaAviso =
        normalizarTexto(
            obtenerRutaAviso(
                aviso
            )
        );


    const rutaHabitual =
        normalizarTexto(
            plan.rutaHabitual ||
            ""
        );


    const rutaActiva =
        normalizarTexto(
            plan.rutaActiva ||
            ""
        );


    /* --------------------------------------------
       Coincidencia de ruta
    --------------------------------------------- */

    if (
        rutaAviso &&
        rutaActiva &&
        rutaAviso ===
            rutaActiva
    ) {

        puntuacion +=
            100;
    }


    if (
        rutaAviso &&
        rutaHabitual &&
        rutaAviso ===
            rutaHabitual
    ) {

        puntuacion +=
            50;
    }


    /* --------------------------------------------
       Coordenadas
    --------------------------------------------- */

    const latAviso =
        obtenerLat(
            aviso
        );

    const lngAviso =
        obtenerLng(
            aviso
        );


    if (
        coordenadasValidas(
            latAviso,
            lngAviso
        )
    ) {

        /* ----------------------------------------
           Proximidad a paradas
        ----------------------------------------- */

        let distanciaMinima =
            Infinity;


        (
            plan.paradas ||
            []
        ).forEach(
            parada => {

                const lat =
                    obtenerLat(
                        parada
                    );

                const lng =
                    obtenerLng(
                        parada
                    );


                if (
                    !coordenadasValidas(
                        lat,
                        lng
                    )
                ) {
                    return;
                }


                const distancia =
                    calcularDistanciaKm(
                        latAviso,
                        lngAviso,
                        lat,
                        lng
                    );


                if (
                    distancia <
                    distanciaMinima
                ) {

                    distanciaMinima =
                        distancia;
                }
            }
        );


        if (
            distanciaMinima <= 5
        ) {

            puntuacion +=
                40;

        } else if (
            distanciaMinima <= 15
        ) {

            puntuacion +=
                25;

        } else if (
            distanciaMinima <= 30
        ) {

            puntuacion +=
                10;
        }


        /* ----------------------------------------
           Proximidad al vehículo
        ----------------------------------------- */

        const posicionVehiculo =
            obtenerPosicionVehiculo(
                plan.vehiculoId
            );


        if (
            posicionVehiculo
        ) {

            const latVehiculo =
                Number(
                    posicionVehiculo.lat
                );


            const lngVehiculo =
                Number(
                    posicionVehiculo.lng
                );


            if (
                coordenadasValidas(
                    latVehiculo,
                    lngVehiculo
                )
            ) {

                const distanciaVehiculo =
                    calcularDistanciaKm(
                        latAviso,
                        lngAviso,
                        latVehiculo,
                        lngVehiculo
                    );


                if (
                    distanciaVehiculo <= 5
                ) {

                    puntuacion +=
                        20;

                } else if (
                    distanciaVehiculo <= 15
                ) {

                    puntuacion +=
                        10;
                }
            }
        }
    }


    return puntuacion;
}


/**
 * Obtiene la posición actual de un vehículo.
 *
 * Se contempla:
 * 1. window.POSICIONES_VEHICULOS
 * 2. window.posicionesVehiculos
 * 3. DATOS_MOCK.POSICIONES
 */
function obtenerPosicionVehiculo(
    vehiculoId
) {

    if (
        window.POSICIONES_VEHICULOS &&
        typeof window.POSICIONES_VEHICULOS ===
            "object"
    ) {

        const posicion =
            window.POSICIONES_VEHICULOS[
                vehiculoId
            ];

        if (posicion) {
            return posicion;
        }
    }


    if (
        window.posicionesVehiculos &&
        typeof window.posicionesVehiculos ===
            "object"
    ) {

        const posicion =
            window.posicionesVehiculos[
                vehiculoId
            ];

        if (posicion) {
            return posicion;
        }
    }


    const datos =
        obtenerDatosAplicacion();


    const posiciones =
        Array.isArray(
            datos.POSICIONES
        )
            ? datos.POSICIONES
            : [];


    return (
        posiciones.find(
            posicion => {

                const id =
                    posicion.id_vehiculo ||
                    posicion.vehiculo_id ||
                    posicion.vehiculo ||
                    posicion.id;


                return (
                    String(id) ===
                    String(vehiculoId)
                );
            }
        ) ||
        null
    );
}


/* ============================================================
   ASIGNAR AVISO A VEHÍCULO
============================================================ */

function asignarAvisoAVehiculo(
    avisoId
) {

    let selector =
        null;


    /*
     * CSS.escape puede no estar disponible en algunos
     * navegadores antiguos. Primero intentamos el selector
     * seguro y, si falla, buscamos por data-aviso-id.
     */

    try {

        if (
            typeof CSS !== "undefined" &&
            typeof CSS.escape ===
                "function"
        ) {

            selector =
                document.querySelector(
                    `.selector-vehiculo-aviso[data-aviso-id="${CSS.escape(
                        String(avisoId)
                    )}"]`
                );
        }

    } catch (error) {

        selector =
            null;
    }


    if (!selector) {

        selector =
            Array.from(
                document.querySelectorAll(
                    ".selector-vehiculo-aviso"
                )
            ).find(
                elemento =>
                    String(
                        elemento.dataset.avisoId
                    ) ===
                    String(avisoId)
            );
    }


    if (!selector) {
        return;
    }


    const vehiculoId =
        selector.value;


    if (!vehiculoId) {

        alert(
            "Selecciona un vehículo."
        );

        return;
    }


    /*
     * FASE AVISOS · F1: una única vía de alta/traslado,
     * compartida con el menú «+ Añadir parada → Aviso
     * pendiente». La validación, el traslado y los efectos
     * posteriores viven en incorporarAvisoAPlan().
     */
    return incorporarAvisoAPlan(
        vehiculoId,
        avisoId
    );
}


function encontrarAvisoPorId(
    avisoId
) {

    const avisos =
        obtenerTodosAvisos();


    return (
        avisos.find(
            aviso => {

                return (
                    String(
                        obtenerIdAviso(
                            aviso
                        )
                    ) ===
                    String(avisoId)
                );
            }
        ) ||
        null
    );
}


function encontrarVehiculoConAviso(
    avisoId
) {

    for (
        const vehiculoId
        in planificacionDia
    ) {

        const plan =
            planificacionDia[
                vehiculoId
            ];


        if (
            plan.paradas &&
            plan.paradas.some(
                parada => {

                    return (
                        String(
                            parada.tipo
                        ).toUpperCase() ===
                            "AVISO" &&
                        String(
                            parada.avisoId ||
                            parada.id_aviso ||
                            parada.id
                        ) ===
                            String(avisoId)
                    );
                }
            )
        ) {

            return vehiculoId;
        }
    }


    return null;
}


function quitarAvisoDePlanSinPerderAviso(
    avisoId,
    vehiculoId
) {

    const plan =
        planificacionDia[
            vehiculoId
        ];


    if (!plan) {
        return false;
    }


    if (
        bloquearModificacionPlan(
            plan,
            "quitar_aviso"
        )
    ) {

        return false;
    }


    plan.paradas =
        (
            plan.paradas ||
            []
        ).filter(
            parada => {

                return !(
                    String(
                        parada.tipo
                    ).toUpperCase() ===
                        "AVISO" &&
                    String(
                        parada.avisoId ||
                        parada.id_aviso ||
                        parada.id
                    ) ===
                        String(avisoId)
                );
            }
        );


    actualizarOrdenes(
        plan
    );


    /*
     * FASE 3F.1 · P3: el plan de ORIGEN también cambia
     * (se le retira una parada), por lo que debe quedar
     * marcado como pendiente de guardar mediante la
     * llamada central única.
     */

    marcarPlanificacionModificada(
        plan
    );
}


/* ============================================================
   FASE AVISOS · INCORPORACIÓN ÚNICA DE UN AVISO
============================================================ */

/**
 * Busca un punto de recogida por identificador.
 * No modifica datos; devuelve null si no existe.
 */
function buscarPuntoRecogidaPorId(puntoId) {

    if (
        puntoId === null ||
        puntoId === undefined ||
        String(puntoId).trim() === ""
    ) {
        return null;
    }

    const datos =
        obtenerDatosAplicacion();

    const puntos =
        Array.isArray(datos.PUNTOS_RECOGIDA)
            ? datos.PUNTOS_RECOGIDA
            : [];

    return (
        puntos.find(
            function(punto) {

                const id =
                    punto.id_punto ||
                    punto.id ||
                    punto.ID_PUNTO;

                return String(id) === String(puntoId);
            }
        ) ||
        null
    );
}


/**
 * FASE AVISOS · F4: coordenadas de un aviso.
 *
 * 1. Usa las del propio aviso si son válidas.
 * 2. Si faltan, usa las del punto de recogida asociado.
 * 3. Si tampoco hay, devuelve null (el alta se bloquea).
 *
 * Nunca inventa coordenadas ni toca otros tipos de parada.
 */
function resolverCoordenadasAvisoRutas(aviso) {

    if (!aviso) {
        return null;
    }

    const latAviso =
        obtenerLat(aviso);

    const lngAviso =
        obtenerLng(aviso);

    if (coordenadasValidas(latAviso, lngAviso)) {
        return {
            lat: Number(latAviso),
            lng: Number(lngAviso),
            origen: "AVISO"
        };
    }

    const puntoId =
        aviso.puntoId ||
        aviso.id_punto ||
        aviso.punto_id ||
        aviso.PUNTO_ID ||
        null;

    if (!puntoId) {
        return null;
    }

    const punto =
        buscarPuntoRecogidaPorId(puntoId);

    if (!punto) {
        return null;
    }

    const latPunto =
        obtenerLat(punto);

    const lngPunto =
        obtenerLng(punto);

    if (!coordenadasValidas(latPunto, lngPunto)) {
        return null;
    }

    return {
        lat: Number(latPunto),
        lng: Number(lngPunto),
        origen: "PUNTO"
    };
}


/**
 * FASE AVISOS · F1: única vía de alta/traslado de un aviso,
 * compartida por el menú «+ Añadir parada → Aviso pendiente»
 * y por el panel «Avisos pendientes → Asignar/Cambiar».
 *
 * Reglas:
 *  - valida destino, aviso, duplicado y coordenadas ANTES de
 *    modificar ningún plan;
 *  - si el aviso está en otro vehículo de la misma fecha, pide
 *    confirmación y solo entonces lo retira del plan de origen;
 *  - un traslado exige que AMBOS planes puedan guardarse; si
 *    alguno está bloqueado no se toca nada;
 *  - no crea persistencia nueva: usa el autosave existente y
 *    no declara el guardado como confirmado.
 */
async function incorporarAvisoAPlan(vehiculoId, avisoId) {

    const idDestino =
        String(vehiculoId || "");

    vehiculoId =
        idDestino;

    const planDestino =
        planificacionDia[idDestino];


    /*
     * B4 · una ruta confirmada no admite altas, ni como destino
     * ni como origen de un traslado.
     */
    if (
        bloquearModificacionPlan(
            planDestino,
            "incorporar_aviso"
        )
    ) {

        return {
            ok: false,
            motivo: "BLOQUEO_CONFIRMADA",
            error: motivoBloqueoModificacionPlan(planDestino)
        };
    }

    if (!planDestino) {

        alert(
            "No se ha encontrado la planificación del vehículo."
        );

        return {
            ok: false,
            motivo: "SIN_PLAN"
        };
    }

    if (!avisoId) {

        alert(
            "Selecciona un aviso."
        );

        return {
            ok: false,
            motivo: "SIN_AVISO"
        };
    }

    const aviso =
        encontrarAvisoPorId(avisoId);

    if (!aviso) {

        alert(
            "No se ha encontrado el aviso."
        );

        return {
            ok: false,
            motivo: "AVISO_INEXISTENTE"
        };
    }

    const idAviso =
        obtenerIdAviso(aviso);

    if (
        idAviso === null ||
        idAviso === undefined ||
        String(idAviso).trim() === ""
    ) {

        alert(
            "El aviso no tiene identificador."
        );

        return {
            ok: false,
            motivo: "AVISO_SIN_ID"
        };
    }


    /* --------------------------------------------------------
       Duplicado dentro del plan de destino
    -------------------------------------------------------- */

    const yaEnDestino =
        (planDestino.paradas || []).some(
            function(parada) {

                return (
                    String(parada.tipo).toUpperCase() === "AVISO" &&
                    String(
                        parada.avisoId ||
                        parada.id_aviso ||
                        parada.id
                    ) === String(idAviso)
                );
            }
        );

    if (yaEnDestino) {

        alert(
            "Este aviso ya está incluido en la ruta."
        );

        return {
            ok: false,
            motivo: "DUPLICADO"
        };
    }


    /* --------------------------------------------------------
       F4 · coordenadas obligatorias para una parada AVISO
    -------------------------------------------------------- */

    const coordenadas =
        resolverCoordenadasAvisoRutas(aviso);

    if (!coordenadas) {

        alert(
            "No se puede añadir el aviso: no tiene coordenadas " +
            "válidas y su punto de recogida tampoco.\n\n" +
            "Corrige la ubicación del aviso o añade el punto " +
            "correspondiente."
        );

        return {
            ok: false,
            motivo: "SIN_COORDENADAS"
        };
    }


    /* --------------------------------------------------------
       BLOQUE 11 · el destino debe poder guardarse antes de tocar
       ningún plan. No se usa la ruta habitual.
    -------------------------------------------------------- */

    const validacionDestino =
        validarPlanParaGuardado(
            planDestino,
            { aplicarRutaAsignada: false }
        );


    if (!validacionDestino.ok) {

        alert(
            "No se puede añadir el aviso: " +
            validacionDestino.error
        );

        return {
            ok: false,
            motivo: validacionDestino.motivo,
            error: validacionDestino.error
        };
    }


    /* --------------------------------------------------------
       Traslado desde otro vehículo de la misma fecha
    -------------------------------------------------------- */

    const vehiculoOrigen =
        encontrarVehiculoConAvisoEnFechaSeleccionada(idAviso);

    const esTraslado =
        vehiculoOrigen !== null &&
        String(vehiculoOrigen) !== String(vehiculoId);

    let planOrigenTraslado = null;
    let paradasOrigenRestantes = [];
    let origenTeniaPlanGuardado = false;

    if (esTraslado) {

        planOrigenTraslado =
            planificacionDia[vehiculoOrigen];

        if (!planOrigenTraslado) {

            alert(
                "No se ha encontrado la planificación del " +
                "vehículo de origen."
            );

            return {
                ok: false,
                motivo: "SIN_PLAN_ORIGEN"
            };
        }

        const motivoOrigen =
            motivoBloqueoGuardado(planOrigenTraslado);

        const motivoDestino =
            motivoBloqueoGuardado(planDestino);

        if (motivoOrigen || motivoDestino) {

            alert(
                "No se ha trasladado el aviso: el cambio no se " +
                "podría guardar.\n\n" +
                (motivoOrigen || motivoDestino)
            );

            return {
                ok: false,
                motivo: "GUARDADO_BLOQUEADO"
            };
        }


        /*
         * BLOQUE 11 · si el origen conserva paradas, también debe
         * poder guardarse. Si queda vacío, no se envía un plan
         * vacío: se usará el borrado explícito.
         */
        paradasOrigenRestantes =
            (planOrigenTraslado.paradas || []).filter(
                function(parada) {

                    return !(
                        String(
                            parada.tipo
                        ).toUpperCase() === "AVISO" &&
                        String(
                            parada.avisoId ||
                            parada.id_aviso ||
                            parada.id
                        ) === String(idAviso)
                    );
                }
            );


        origenTeniaPlanGuardado =
            planOrigenTraslado.tienePlanGuardado === true;


        if (paradasOrigenRestantes.length > 0) {

            const validacionOrigen =
                validarPlanParaGuardado(
                    planOrigenTraslado,
                    { aplicarRutaAsignada: false }
                );


            if (!validacionOrigen.ok) {

                alert(
                    "No se ha trasladado el aviso: el plan de " +
                    obtenerNombreVehiculo(vehiculoOrigen) +
                    " no se podría guardar.\n\n" +
                    validacionOrigen.error
                );

                return {
                    ok: false,
                    motivo: validacionOrigen.motivo,
                    error: validacionOrigen.error
                };
            }
        }


        if (
            guardandoPlanificacion === true ||
            vehiculoAutosaveEnCurso !== null ||
            bloqueoBorradoActivo(vehiculoId) ||
            bloqueoBorradoActivo(vehiculoOrigen)
        ) {

            alert(
                "No se ha trasladado el aviso: hay un guardado o " +
                "un borrado en curso. Inténtalo de nuevo cuando " +
                "termine."
            );

            return {
                ok: false,
                motivo: "GUARDADO_EN_CURSO"
            };
        }


        const nombreOrigen =
            obtenerNombreVehiculo(vehiculoOrigen);

        const nombreDestino =
            obtenerNombreVehiculo(vehiculoId);

        let textoConfirmacion =
            "El aviso ya está asignado a " + nombreOrigen + ".\n\n" +
            "¿Quieres moverlo a " + nombreDestino + "?";


        if (paradasOrigenRestantes.length === 0) {

            textoConfirmacion +=
                "\n\n" +
                nombreOrigen +
                " quedará sin paradas";


            if (origenTeniaPlanGuardado) {

                textoConfirmacion +=
                    " y su planificación guardada se eliminará " +
                    "del servidor.";
            } else {
                textoConfirmacion += ".";
            }
        }


        const confirmar =
            confirm(
                textoConfirmacion
            );

        if (!confirmar) {
            return {
                ok: false,
                motivo: "CANCELADO"
            };
        }
    }


    /* --------------------------------------------------------
       Alta (y retirada del origen) tras validar todo.
       Ambas mutaciones son síncronas: no hay await entre ellas.
    -------------------------------------------------------- */

    if (
        esTraslado &&
        validacionDestino.rutaDesdeAsignacion === true
    ) {

        planDestino.rutaActiva =
            validacionDestino.ruta;
    }

    if (esTraslado) {

        quitarAvisoDePlanSinPerderAviso(
            idAviso,
            vehiculoOrigen
        );

        invalidarCalculosPlanificacion(
            planificacionDia[vehiculoOrigen]
        );
    }

    /*
     * BLOQUE 12D · un aviso RECOGIDO conserva su estado al
     * trasladarlo. `asignar_aviso` no toca la columna `estado`
     * de la hoja AVISOS; la nueva parada y el aviso en memoria
     * heredan también RECOGIDO para no degradarlo a ASIGNADO
     * durante la sesión.
     */

    const estadoAvisoTrasladado =

        normalizarEstado(aviso.estado) === "RECOGIDO"
            ? "RECOGIDO"
            : "ASIGNADO";

    planDestino.paradas.push({
        id:
            `AVISO-${idAviso}`,
        avisoId:
            idAviso,
        tipo:
            "AVISO",
        nombre:
            obtenerPuntoAviso(aviso),
        especie:
            obtenerEspecieAviso(aviso),
        cantidad:
            obtenerCantidadAviso(aviso),
        lat:
            coordenadas.lat,
        lng:
            coordenadas.lng,
        municipio:
            obtenerMunicipioAviso(aviso),
        estado:
            estadoAvisoTrasladado,
        origen:
            "AVISO"
    });

    aviso.estado =
        estadoAvisoTrasladado;

    aviso.vehiculo_id =
        vehiculoId;

    aviso.vehiculo =
        vehiculoId;

    actualizarOrdenes(
        planDestino
    );

    marcarPlanificacionModificada(
        planDestino
    );

    invalidarCalculosPlanificacion(
        planDestino
    );


    /* --------------------------------------------------------
       F2 · efectos homogéneos en las dos vías
    -------------------------------------------------------- */

    cerrarMenusAnadirParada();

    renderizarAvisosPendientes();

    if (
        typeof renderizarAvisos ===
        "function"
    ) {
        renderizarAvisos();
    }

    if (
        typeof dibujarAvisos ===
        "function"
    ) {
        dibujarAvisos();
    }

    if (
        typeof actualizarRutaEnMapa ===
        "function"
    ) {
        actualizarRutaEnMapa(
            planDestino
        );
    }

    if (
        typeof dibujarRutas ===
        "function"
    ) {
        dibujarRutas();
    }

    recalcularYActualizarPlanificacionVehiculo(
        vehiculoId
    );

    if (esTraslado) {
        recalcularYActualizarPlanificacionVehiculo(
            vehiculoOrigen
        );
    }


    /*
     * BLOQUE 11 · alta simple: se conserva el autosave existente.
     * No se declara guardada: el cambio queda pendiente hasta que
     * el motor reciba confirmación del servidor.
     */
    if (!esTraslado) {

        const motivoDestinoFinal =
            motivoBloqueoGuardado(planDestino);

        if (motivoDestinoFinal) {

            establecerFeedbackGuardadoPlanificacion(
                vehiculoId,
                "error"
            );

            alert(
                "El aviso se ha incorporado, pero el cambio NO se ha " +
                "guardado:\n\n" +
                motivoDestinoFinal
            );

            return {
                ok: false,
                traslado: false,
                guardado: false,
                error: motivoDestinoFinal
            };
        }

        return {
            ok: true,
            traslado: false,
            guardado: false,
            pendiente: true,
            vehiculoOrigen: null
        };
    }


    /*
     * BLOQUE 11 · traslado con persistencia comprobada.
     *
     * Se cancela el debounce de ambos planes para que no se cruce
     * un POST automático del origen con la secuencia controlada:
     * primero destino, después origen. Nunca se declara completo
     * si alguna de las dos operaciones no confirma.
     */

    cancelarEsperasAutosave(vehiculoId);
    cancelarEsperasAutosave(vehiculoOrigen);

    colaAutosave =
        colaAutosave.filter(
            function(entrada) {

                return (
                    String(entrada) !== String(vehiculoId) &&
                    String(entrada) !== String(vehiculoOrigen)
                );
            }
        );


    let resultadoDestino = null;

    try {

        resultadoDestino =
            await guardarPlanificacionVehiculo(
                vehiculoId
            );

    } catch (error) {

        resultadoDestino = {
            ok: false,
            error:
                String(
                    (error && error.message) || error
                )
        };
    }


    if (
        !resultadoDestino ||
        resultadoDestino.ok !== true
    ) {

        const errorDestino =
            (
                resultadoDestino &&
                resultadoDestino.error
            ) ||
            "No se ha confirmado el guardado del destino.";


        establecerFeedbackGuardadoPlanificacion(
            vehiculoId,
            "error"
        );

        renderizarPlanificacion();


        alert(
            "El aviso se ha movido solo en esta pantalla.\n\n" +
            "NO se ha guardado la planificación de " +
            obtenerNombreVehiculo(vehiculoId) +
            ":\n" +
            errorDestino +
            "\n\nEl origen no se ha modificado en el servidor."
        );


        return {
            ok: false,
            traslado: true,
            guardado: false,
            guardadoDestino: false,
            vehiculoOrigen: vehiculoOrigen,
            error: errorDestino
        };
    }


    planDestino.tienePlanGuardado =
        true;


    let origenGuardado = false;
    let origenEliminado = false;


    if (paradasOrigenRestantes.length > 0) {

        let resultadoOrigen = null;

        try {

            resultadoOrigen =
                await guardarPlanificacionVehiculo(
                    vehiculoOrigen
                );

        } catch (error) {

            resultadoOrigen = {
                ok: false,
                error:
                    String(
                        (error && error.message) || error
                    )
            };
        }


        if (
            !resultadoOrigen ||
            resultadoOrigen.ok !== true
        ) {

            const errorOrigen =
                (
                    resultadoOrigen &&
                    resultadoOrigen.error
                ) ||
                "No se ha confirmado el guardado del origen.";


            alert(
                "El aviso se ha guardado en " +
                obtenerNombreVehiculo(vehiculoId) +
                ", pero NO se ha podido guardar el plan de " +
                obtenerNombreVehiculo(vehiculoOrigen) +
                ":\n" +
                errorOrigen +
                "\n\nEl traslado NO está completo: el origen puede " +
                "conservar todavía el aviso."
            );


            return {
                ok: false,
                traslado: true,
                parcial: true,
                guardado: false,
                guardadoDestino: true,
                guardadoOrigen: false,
                vehiculoOrigen: vehiculoOrigen,
                error: errorOrigen
            };
        }


        planOrigenTraslado.tienePlanGuardado =
            true;

        origenGuardado = true;

    } else if (origenTeniaPlanGuardado) {

        const fechaOrigen =
            fechaPertenenciaPlan(
                planOrigenTraslado
            );


        if (!fechaOrigen) {

            alert(
                "El aviso se ha guardado en " +
                obtenerNombreVehiculo(vehiculoId) +
                ", pero NO se ha podido eliminar el plan vacío de " +
                obtenerNombreVehiculo(vehiculoOrigen) +
                ": fecha desconocida."
            );

            return {
                ok: false,
                traslado: true,
                parcial: true,
                guardado: false,
                guardadoDestino: true,
                eliminadoOrigen: false,
                vehiculoOrigen: vehiculoOrigen,
                error: "Fecha del plan de origen desconocida."
            };
        }


        let resultadoEliminacion = null;

        try {

            resultadoEliminacion =
                await API.eliminarPlanificacion({
                    accion:
                        "eliminar_planificacion",
                    fecha:
                        fechaOrigen,
                    vehiculo_id:
                        String(vehiculoOrigen),
                    confirmar_borrado:
                        true
                });

        } catch (error) {

            resultadoEliminacion = {
                ok: false,
                error:
                    String(
                        (error && error.message) || error
                    )
            };
        }


        if (
            !resultadoEliminacion ||
            resultadoEliminacion.ok !== true ||
            resultadoEliminacion.accion !==
                "eliminar_planificacion" ||
            typeof resultadoEliminacion.eliminadas !==
                "number"
        ) {

            const desconocido =
                resultadoEliminacion &&
                resultadoEliminacion.timeout === true;


            alert(
                "El aviso se ha guardado en " +
                obtenerNombreVehiculo(vehiculoId) +
                ", pero NO se ha confirmado la eliminación del plan " +
                "vacío de " +
                obtenerNombreVehiculo(vehiculoOrigen) +
                ":\n" +
                (
                    desconocido
                        ? "El resultado es DESCONOCIDO (sin respuesta " +
                          "del servidor)."
                        : (
                            resultadoEliminacion &&
                            resultadoEliminacion.error
                        ) ||
                          "Error eliminando la planificación."
                ) +
                "\n\nEl traslado NO está completo y puede quedar " +
                "duplicado hasta resolverlo."
            );


            return {
                ok: false,
                traslado: true,
                parcial: true,
                guardado: false,
                guardadoDestino: true,
                eliminadoOrigen: false,
                eliminacionDesconocida: Boolean(desconocido),
                vehiculoOrigen: vehiculoOrigen,
                error:
                    desconocido
                        ? "Resultado de eliminación desconocido."
                        : "No se ha eliminado el plan de origen."
            };
        }


        limpiarEstadoLocalTrasBorrado(
            vehiculoOrigen,
            false
        );

        origenEliminado = true;
    } else {

        /*
         * El origen no tenía plan persistido: no hay nada que
         * borrar en el servidor. Solo se limpia su estado local.
         */
        limpiarEstadoLocalTrasBorrado(
            vehiculoOrigen,
            false
        );
    }


    establecerFeedbackGuardadoPlanificacion(
        vehiculoId,
        "ok"
    );

    renderizarPlanificacion();

    if (
        typeof refrescarMapaPlanificacion ===
        "function"
    ) {

        refrescarMapaPlanificacion();
    }


    /*
     * BLOQUE 12C · tras confirmar los planes, se persiste la
     * asignación del aviso en la hoja AVISOS (vehiculo_id).
     * Sin esta confirmación el traslado NO se declara completo:
     * al cambiar de día la reconstrucción volvería a depender
     * del vehículo antiguo registrado en AVISOS.
     */

    let resultadoAsignacion = null;

    try {

        resultadoAsignacion =
            await API.asignarAviso(
                idAviso,
                String(vehiculoId)
            );

    } catch (error) {

        resultadoAsignacion = {
            ok: false,
            error:
                String(
                    (error && error.message) || error
                )
        };
    }


    const textoOrigenPlan =

        obtenerNombreVehiculo(vehiculoOrigen) +
        (
            origenEliminado
                ? ": plan vacío eliminado del servidor."
                : (
                    origenGuardado
                        ? ": planificación guardada sin el aviso."
                        : ": sin plan persistido que eliminar."
                )
        );


    if (
        resultadoAsignacion &&
        resultadoAsignacion.ok === true
    ) {

        /*
         * BLOQUE 12C · si el servidor confirma la asignación,
         * se limpia cualquier registro pendiente de este aviso.
         */
        eliminarAsignacionPendiente(idAviso);


        alert(
            "Aviso trasladado y guardado.\n\n" +
            obtenerNombreVehiculo(vehiculoId) +
            ": planificación guardada con el aviso.\n" +
            textoOrigenPlan +
            "\n\nAsignación del aviso persistida en la hoja " +
            "AVISOS (vehículo " +
            obtenerNombreVehiculo(vehiculoId) + ")."
        );


        return {
            ok: true,
            traslado: true,
            guardado: true,
            guardadoDestino: true,
            guardadoOrigen: origenGuardado,
            eliminadoOrigen: origenEliminado,
            asignacionAviso: true,
            vehiculoOrigen: vehiculoOrigen,
            persistenciaAviso: "CONFIRMADA"
        };
    }


    const asignacionDesconocida =
        Boolean(
            resultadoAsignacion &&
            resultadoAsignacion.incierto === true
        );


    const errorAsignacion =

        (resultadoAsignacion && resultadoAsignacion.error) ||
        "El servidor no ha confirmado la asignación del aviso.";


    /*
     * BLOQUE 12C · escritura parcial sin rollback: los planes ya
     * están guardados de forma coherente (destino con el aviso;
     * origen vacío o sin él), pero AVISOS sigue ligando el aviso
     * a su vehículo anterior. Se informa del estado exacto y se
     * registra el reintento; `procesarAsignacionesAvisoPendientes`
     * lo reintenta en la próxima recarga o cambio de día.
     */
    registrarAsignacionAvisoPendiente(
        idAviso,
        String(vehiculoId),
        {
            vehiculo_origen: vehiculoOrigen,
            fecha_planificacion: fechaServidor || ""
        }
    );


    const textoAsignacionKo =

        asignacionDesconocida
            ? "La asignación del aviso en la hoja AVISOS NO ha " +
              "podido verificarse con el servidor."
            : "NO se ha confirmado la asignación del aviso en la " +
              "hoja AVISOS:\n" + errorAsignacion;


    alert(
        "El traslado NO está completamente guardado.\n\n" +
        obtenerNombreVehiculo(vehiculoId) +
        ": planificación guardada con el aviso.\n" +
        textoOrigenPlan +
        "\n\n" +
        textoAsignacionKo +
        "\n\nAl recargar el MISMO día no habrá duplicados (el plan " +
        "guardado manda), pero al cambiar de día el aviso puede " +
        "volver a " +
        obtenerNombreVehiculo(vehiculoOrigen) +
        ". Se registró el reintento de la asignación para la " +
        "próxima recarga."
    );


    return {
        ok: false,
        traslado: true,
        parcial: true,
        guardado: true,
        guardadoDestino: true,
        guardadoOrigen: origenGuardado,
        eliminadoOrigen: origenEliminado,
        asignacionAviso: false,
        asignacionDesconocida: asignacionDesconocida,
        vehiculoOrigen: vehiculoOrigen,
        error: errorAsignacion
    };
}


/* ============================================================
   CARGA DE PLANIFICACIÓN
============================================================ */

function crearPlanVehiculo(
    vehiculo,
    vehiculoId,
    fecha
) {

    const tabletId =
        vehiculo.tablet_id ||
        vehiculo.tablet ||
        vehiculo.TABLET_ID ||
        "";


    const rutaHabitual =
        vehiculo.ruta_habitual_identificada ||
        vehiculo.rutaHabitual ||
        vehiculo.ruta_habitual ||
        vehiculo.ruta_id ||
        vehiculo.ruta ||
        vehiculo.RUTA_ID ||
        "";


    return {

        vehiculoId:
            vehiculoId,

        vehiculo:
            vehiculo,

        tabletId:
            tabletId,

        rutaHabitual:
            rutaHabitual,

        /*
         * BLOQUE 3 · la ruta diaria arranca ausente. La ruta
         * habitual es solo una referencia y no se copia aquí;
         * se rellena únicamente si el plan guardado la define
         * o si el usuario la selecciona explícitamente.
         */
        rutaActiva:
            "",

        horaSalida:
            vehiculo.hora_salida ||
            "08:00",

        paradas:
            [],

        fecha:
            fecha,

        modificado:
            false,

        /*
         * BLOQUE 6 · distingue una planificación realmente
         * guardada de un plan que solo existe en memoria porque
         * se reconstruyó desde avisos ASIGNADO/RECOGIDO.
         */
        tienePlanGuardado:
            false,

        /*
         * BLOQUE B2 · estado de confirmación del plan para su
         * fecha (nunca de otro día). Lo rellena
         * cargarConfirmacionesPlanificacion(); hasta entonces el
         * plan está SIN_CONFIRMAR.
         */
        confirmacion:
            null
    };
}


/* ============================================================
   BLOQUE 12D · ASIGNACIONES DE AVISO PENDIENTES (PERSISTENTES)
   ------------------------------------------------------------
   Traslados cuyos planes quedaron guardados y coherentes pero
   cuyo `vehiculo_id` no se pudo actualizar (o no se pudo
   verificar) en la hoja AVISOS.

   - Registro en MEMORIA (`asignacionesAvisoPendientes`) y
     ESPEJO en localStorage (`crf-traslados-pendientes-v1`),
     mismo patrón que `crf-borrado-v1` / `crf-distribucion-v1`:
     clave versionada, try/catch, solo identificadores y marcas
     temporales (nunca datos personales ni campos del aviso).
     Si el almacenamiento no está disponible, la sesión sigue
     con la copia en memoria y los límites de reintentos.
   - Estados definitivos de un pendiente:
     CONFIRMADO   → eliminado tras eco del servidor.
     SUPERADO     → el servidor ya registra una asignación
                    distinta (más reciente): NO se reaplica
                    para no revertir un traslado posterior.
     NO_RESUELTO  → el servidor rechaza de forma definitiva
                    (aviso no encontrado, id duplicado,
                    columnas ausentes): visible, sin bucles.
     AGOTADO      → límite de reintentos automáticos alcanzado.
     CADUCADO     → demasiado antiguo para verificar vigencia:
                    no se reaplica automáticamente.
     INCIERTO/FALLO → se conserva y se reintenta al volver a
                    cargar; tras INCIERTO se verifica el estado
                    del servidor (API.obtenerAvisos, lectura
                    existente) antes de repetir la escritura.
   - El reintento solo toca la celda vehiculo_id del aviso:
     nunca crea planes ni duplica paradas.
   - Estado visible: una única alerta por sesión con los
     pendientes sin confirmación. Nunca se simula rollback:
     el backend no lo ofrece.
============================================================ */

const CLAVE_TRASLADOS_PENDIENTES =
    "crf-traslados-pendientes-v1";

const LIMITE_REINTENTOS_ASIGNACION = 5;

const ANTIGUEDAD_MAX_TRASLADO_PENDIENTE_MS =
    7 * 24 * 60 * 60 * 1000;

let asignacionesAvisoPendientes = [];

let trasladosPendientesRecuperados = false;

let alertaTrasladosPendientesMostrada = false;


function leerTrasladosPendientesAlmacenados() {

    let texto = null;

    try {

        texto =
            window.localStorage.getItem(
                CLAVE_TRASLADOS_PENDIENTES
            );

    } catch (error) {

        return [];

    }


    if (!texto) {
        return [];
    }


    let registro = null;

    try {

        registro = JSON.parse(texto);

    } catch (error) {

        return [];

    }


    if (
        !registro ||
        typeof registro !== "object" ||
        registro.version !== 1 ||
        !Array.isArray(registro.pendientes)
    ) {
        return [];
    }


    const pendientes = [];


    registro.pendientes.forEach(
        function(entrada) {

            if (
                !entrada ||
                typeof entrada !== "object"
            ) {
                return;
            }


            const id =
                String(entrada.id_aviso || "").trim();

            const destino =
                String(entrada.vehiculo_id || "").trim();


            if (!id || !destino) {
                return;
            }


            pendientes.push({
                id_aviso: id,
                vehiculo_id: destino,
                vehiculo_origen:
                    String(entrada.vehiculo_origen || "").trim(),
                fecha_planificacion:
                    String(entrada.fecha_planificacion || "").trim(),
                registrada_en:
                    String(entrada.registrada_en || "").trim(),
                intentos:
                    typeof entrada.intentos === "number" &&
                    isFinite(entrada.intentos)
                        ? entrada.intentos
                        : 1,
                ultimo_intento_en:
                    String(entrada.ultimo_intento_en || "").trim(),
                ultimo_resultado:
                    String(entrada.ultimo_resultado || "").trim()
            });

        }
    );

    return pendientes;
}


function guardarTrasladosPendientesAlmacenados() {

    try {

        window.localStorage.setItem(
            CLAVE_TRASLADOS_PENDIENTES,
            JSON.stringify({
                version: 1,
                pendientes:
                    asignacionesAvisoPendientes.map(
                        function(registro) {
                            return {
                                id_aviso: registro.id_aviso,
                                vehiculo_id: registro.vehiculo_id,
                                vehiculo_origen:
                                    registro.vehiculo_origen || "",
                                fecha_planificacion:
                                    registro.fecha_planificacion || "",
                                registrada_en:
                                    registro.registrada_en || "",
                                intentos:
                                    registro.intentos || 1,
                                ultimo_intento_en:
                                    registro.ultimo_intento_en || "",
                                ultimo_resultado:
                                    registro.ultimo_resultado || ""
                            };
                        }
                    )
            })
        );

    } catch (error) {

        /*
         * Sin almacenamiento disponible sigue funcionando la
         * copia en memoria, con los mismos límites de reintentos.
         */
    }
}


function recuperarTrasladosPendientesAlmacenados() {

    if (trasladosPendientesRecuperados) {
        return 0;
    }

    trasladosPendientesRecuperados = true;


    const almacenados =
        leerTrasladosPendientesAlmacenados();

    let recuperados = 0;


    almacenados.forEach(
        function(entrada) {

            const existente =
                asignacionesAvisoPendientes.find(
                    function(registro) {
                        return registro.id_aviso === entrada.id_aviso;
                    }
                );


            if (existente) {
                return;
            }


            asignacionesAvisoPendientes.push(entrada);

            recuperados += 1;

        }
    );

    return recuperados;
}


function registrarAsignacionAvisoPendiente(
    idAviso,
    vehiculoId,
    contexto
) {

    const id =
        String(
            idAviso || ""
        ).trim();

    const vehiculo =
        String(
            vehiculoId || ""
        ).trim();


    if (
        !id ||
        !vehiculo
    ) {
        return;
    }


    const datosContexto = contexto || {};


    const existente =
        asignacionesAvisoPendientes.find(
            function(registro) {
                return registro.id_aviso === id;
            }
        );


    if (existente) {

        existente.vehiculo_id =
            vehiculo;

        existente.vehiculo_origen =
            String(datosContexto.vehiculo_origen || "").trim() ||
            existente.vehiculo_origen ||
            "";

        existente.fecha_planificacion =
            String(datosContexto.fecha_planificacion || "").trim() ||
            existente.fecha_planificacion ||
            "";

        existente.intentos += 1;

        guardarTrasladosPendientesAlmacenados();

        return;
    }


    asignacionesAvisoPendientes.push({
        id_aviso: id,
        vehiculo_id: vehiculo,
        vehiculo_origen:
            String(datosContexto.vehiculo_origen || "").trim(),
        fecha_planificacion:
            String(datosContexto.fecha_planificacion || "").trim(),
        registrada_en:
            new Date().toISOString(),
        intentos: 1,
        ultimo_intento_en: "",
        ultimo_resultado: "NUEVO"
    });

    guardarTrasladosPendientesAlmacenados();
}


function eliminarAsignacionPendiente(
    idAviso
) {

    const id =
        String(
            idAviso || ""
        ).trim();


    const indice =
        asignacionesAvisoPendientes.findIndex(
            function(registro) {
                return registro.id_aviso === id;
            }
        );


    if (indice >= 0) {

        asignacionesAvisoPendientes.splice(
            indice,
            1
        );

        guardarTrasladosPendientesAlmacenados();
    }
}


function obtenerVehiculoConsolidadoAviso(aviso) {

    if (!aviso) {
        return "";
    }

    return String(
        aviso.vehiculo_id ||
        aviso.vehiculo ||
        aviso.id_vehiculo ||
        ""
    ).trim();
}


function clasificarFalloAsignacion(errorAsignacion) {

    const texto =
        String(errorAsignacion || "").toLowerCase();

    if (
        texto.indexOf("no se ha encontrado el aviso") !== -1 ||
        texto.indexOf("no se actualiza ninguna") !== -1 ||
        texto.indexOf("faltan columnas obligatorias") !== -1
    ) {
        return "NO_RESUELTO";
    }

    return "FALLO";
}


function actualizarPendienteConResultado(
    pendiente,
    resultado
) {

    pendiente.intentos =
        (pendiente.intentos || 0) + 1;

    pendiente.ultimo_intento_en =
        new Date().toISOString();

    pendiente.ultimo_resultado =
        resultado;

    guardarTrasladosPendientesAlmacenados();
}


function textoEstadoPendiente(resultado) {

    switch (resultado) {

        case "NUEVO":
            return "sin intento resuelto aún";

        case "CONFIRMADO":
            return "confirmado";

        case "INCIERTO":
            return "sin confirmar (resultado incierto)";

        case "NO_RESUELTO":
            return "el servidor rechaza de forma definitiva la operación";

        case "AGOTADO":
            return "reintentos automáticos agotados";

        case "CADUCADO":
            return "operación demasiado antigua para verificarla";

        case "SUPERADO":
            return "el servidor ya registra una asignación más reciente";

        default:
            return "fallo pendiente de reintentar";

    }
}


async function procesarAsignacionesAvisoPendientes(origenProceso) {

    /*
     * BLOQUE 12D · en modo "carga" los datos en memoria acaban de
     * normalizarse desde el servidor, así que "aviso.vehiculo_id"
     * refleja la verdad del servidor y permite verificar la
     * vigencia. En sesiones en vivo, tras un traslado fallido la
     * memoria ya contiene el destino optimista, y usarla para esa
     * comprobación daría resultados falsos: ahí solo se reintentan
     * escrituras (o relecturas frente al servidor).
     */
    const verificarVigencia =
        origenProceso === "carga";

    recuperarTrasladosPendientesAlmacenados();

    if (
        asignacionesAvisoPendientes.length === 0
    ) {
        return;
    }


    const pendientes =
        asignacionesAvisoPendientes.slice();


    for (
        let indice = 0;
        indice < pendientes.length;
        indice += 1
    ) {

        const pendiente =
            pendientes[indice];


        try {

            const resultadoPrevio =
                String(pendiente.ultimo_resultado || "");


            // Resultados terminales: visibles, sin nuevos intentos.
            if (
                resultadoPrevio === "NO_RESUELTO" ||
                resultadoPrevio === "AGOTADO" ||
                resultadoPrevio === "CADUCADO" ||
                resultadoPrevio === "SUPERADO"
            ) {
                continue;
            }


            // Límite de reintentos automáticos (anti-bucle).
            if (
                (pendiente.intentos || 0) >=
                LIMITE_REINTENTOS_ASIGNACION
            ) {

                pendiente.ultimo_resultado = "AGOTADO";

                guardarTrasladosPendientesAlmacenados();

                continue;
            }


            // Vigencia temporal: un pendiente muy antiguo no se
            // reaplica automáticamente.
            const registradaEn =
                Date.parse(pendiente.registrada_en || "");

            if (
                !isNaN(registradaEn) &&
                Date.now() - registradaEn >
                    ANTIGUEDAD_MAX_TRASLADO_PENDIENTE_MS
            ) {

                pendiente.ultimo_resultado = "CADUCADO";

                guardarTrasladosPendientesAlmacenados();

                continue;
            }


            // Vigencia frente al estado del servidor cargado
            // (solo con datos recién llegados del servidor).
            const aviso =
                encontrarAvisoPorId(pendiente.id_aviso);

            const vehiculoServidor =
                obtenerVehiculoConsolidadoAviso(aviso);

            if (
                verificarVigencia &&
                aviso &&
                vehiculoServidor === pendiente.vehiculo_id
            ) {

                // El servidor ya tiene el destino del pendiente:
                // no hace falta escribir de nuevo.
                eliminarAsignacionPendiente(pendiente.id_aviso);

                continue;
            }


            if (
                verificarVigencia &&
                aviso &&
                vehiculoServidor !== "" &&
                vehiculoServidor !== pendiente.vehiculo_id &&
                vehiculoServidor !== pendiente.vehiculo_origen
            ) {

                // Asignación posterior distinta en el servidor:
                // reaplicar revertiría un traslado más reciente.
                pendiente.ultimo_resultado = "SUPERADO";

                guardarTrasladosPendientesAlmacenados();

                continue;
            }


            // Tras un resultado incierto, se verifica el estado del
            // servidor con la lectura existente antes de repetir la
            // escritura.
            if (resultadoPrevio === "INCIERTO") {

                const lectura =
                    await API.obtenerAvisos();

                if (
                    !lectura ||
                    lectura.ok !== true
                ) {

                    actualizarPendienteConResultado(
                        pendiente,
                        "INCIERTO"
                    );

                    continue;
                }


                const lista = lectura.avisos || [];


                const fila =
                    lista.find(
                        function(entrada) {
                            return String(
                                entrada.id_aviso || ""
                            ).trim().toUpperCase() ===
                                String(
                                    pendiente.id_aviso
                                ).trim().toUpperCase();
                        }
                    );

                const vehiculoLeido =
                    fila
                        ? obtenerVehiculoConsolidadoAviso(fila)
                        : null;


                if (
                    fila &&
                    vehiculoLeido === pendiente.vehiculo_id
                ) {

                    // La escritura sí llegó al servidor.
                    eliminarAsignacionPendiente(
                        pendiente.id_aviso
                    );

                    continue;
                }


                if (
                    fila &&
                    vehiculoLeido !== "" &&
                    vehiculoLeido !== pendiente.vehiculo_id &&
                    vehiculoLeido !== pendiente.vehiculo_origen
                ) {

                    pendiente.ultimo_resultado = "SUPERADO";

                    guardarTrasladosPendientesAlmacenados();

                    continue;
                }


                // Lectura válida sin evidencia de la asignación:
                // procede repetir la escritura.
            }


            const resultado =
                await API.asignarAviso(
                    pendiente.id_aviso,
                    pendiente.vehiculo_id
                );


            if (
                resultado &&
                resultado.ok === true
            ) {

                if (aviso) {

                    aviso.vehiculo_id =
                        pendiente.vehiculo_id;

                    aviso.vehiculo =
                        pendiente.vehiculo_id;

                }

                eliminarAsignacionPendiente(
                    pendiente.id_aviso
                );

                continue;
            }


            if (
                resultado &&
                resultado.incierto === true
            ) {

                actualizarPendienteConResultado(
                    pendiente,
                    "INCIERTO"
                );

                continue;
            }


            actualizarPendienteConResultado(
                pendiente,
                clasificarFalloAsignacion(
                    (resultado && resultado.error) || ""
                )
            );

        } catch (error) {

            /*
             * El reintento no puede interrumpir la carga:
             * el fallo queda registrado para el siguiente
             * intento y es visible en el traslado anterior.
             */
        }

    }


    // Estado visible: una única alerta por sesión con los
    // pendientes que siguen sin confirmación.
    if (
        asignacionesAvisoPendientes.length > 0 &&
        !alertaTrasladosPendientesMostrada
    ) {

        alertaTrasladosPendientesMostrada = true;

        const lineas =
            asignacionesAvisoPendientes.map(
                function(registro) {
                    return (
                        "Aviso " + registro.id_aviso +
                        " → " +
                        obtenerNombreVehiculo(registro.vehiculo_id) +
                        " (" +
                        textoEstadoPendiente(
                            registro.ultimo_resultado
                        ) + ")"
                    );
                }
            );

        alert(
            "Hay traslados de avisos sin confirmación completa en la " +
            "hoja AVISOS. Los planes están guardados, pero al cambiar de " +
            "día el aviso podría volver al vehículo anterior.\n\n" +
            lineas.join("\n")
        );
    }
}


/**
 * BLOQUE 6 · clave fiable de una parada de tipo AVISO.
 *
 * Solo se usan identificadores explícitos del aviso. No se
 * emplean nombre, coordenadas, orden, posición del array ni el
 * campo genérico `id` (que puede ser sintético): si no hay
 * avisoId/id_aviso, no se puede deduplicar con garantías.
 */
function obtenerClaveAvisoParada(parada) {

    if (
        !parada ||
        String(
            parada.tipo || ""
        ).toUpperCase() !== "AVISO"
    ) {

        return null;
    }


    const candidatos = [
        parada.avisoId,
        parada.id_aviso
    ];


    for (
        let indice = 0;
        indice < candidatos.length;
        indice += 1
    ) {

        const valor =
            candidatos[indice];


        if (
            valor !== null &&
            valor !== undefined &&
            String(valor).trim() !== ""
        ) {

            return String(valor);
        }
    }


    return null;
}


/**
 * BLOQUE 6 · combina las paradas del plan guardado con las
 * paradas reconstruidas desde avisos.
 *
 * - Conserva el orden y el contenido del plan guardado.
 * - Añade al final solo los avisos reconstruidos que no estén
 *   ya representados por la misma clave de aviso.
 * - Nunca deduplica por nombre, coordenadas, orden o posición.
 */
function fusionarParadasGuardadasConReconstruidas(
    plan,
    paradasGuardadas
) {

    const guardadas =
        Array.isArray(paradasGuardadas)
            ? paradasGuardadas
            : [];


    const clavesGuardadas =
        new Set();


    guardadas.forEach(
        parada => {

            const clave =
                obtenerClaveAvisoParada(
                    parada
                );


            if (clave !== null) {

                clavesGuardadas.add(
                    clave
                );
            }
        }
    );


    const reconstruidas =
        (
            Array.isArray(plan && plan.paradas)
                ? plan.paradas
                : []
        ).filter(
            parada =>
                parada &&
                parada.reconstruidaDesdeAviso === true
        );


    const noRepresentadas =
        reconstruidas.filter(
            parada => {

                const clave =
                    obtenerClaveAvisoParada(
                        parada
                    );


                return (
                    clave === null ||
                    !clavesGuardadas.has(
                        clave
                    )
                );
            }
        );


    plan.paradas =
        guardadas.concat(
            noRepresentadas
        );


    return {
        guardadas: guardadas.length,
        reconstruidas: noRepresentadas.length
    };
}


/**
 * BLOQUE 11 · una parada reconstruida desde AVISOS no puede
 * duplicar un aviso que ya forma parte de un plan persistido de
 * otro vehículo.
 *
 * Tras un traslado V1 -> V2, AVISOS puede seguir apuntando a V1
 * porque la API actual no permite cambiar su vehículo. El plan
 * guardado de V2 es la referencia de la asignación real; la copia
 * reconstruida de V1 se retira al cargar.
 *
 * Solo se eliminan paradas con `reconstruidaDesdeAviso === true`.
 * Si el mismo aviso aparece persistido en dos planes, no se elige
 * uno arbitrariamente: se conserva tal cual para que el conflicto
 * siga visible.
 */
function eliminarReconstruidasDuplicadasEnOtroPlan() {

    const planes =
        Object.keys(planificacionDia).map(
            function(vehiculoId) {

                return planificacionDia[
                    vehiculoId
                ];
            }
        );


    const planesPersistidosPorAviso =
        {};


    planes.forEach(
        function(plan) {

            if (
                !plan ||
                !Array.isArray(plan.paradas)
            ) {
                return;
            }


            plan.paradas.forEach(
                function(parada) {

                    if (
                        !parada ||
                        parada.reconstruidaDesdeAviso ===
                            true
                    ) {
                        return;
                    }


                    const clave =
                        obtenerClaveAvisoParada(
                            parada
                        );


                    if (clave === null) {
                        return;
                    }


                    if (
                        !planesPersistidosPorAviso[
                            clave
                        ]
                    ) {

                        planesPersistidosPorAviso[
                            clave
                        ] = [];
                    }


                    planesPersistidosPorAviso[
                        clave
                    ].push(plan);
                }
            );
        }
    );


    planes.forEach(
        function(plan) {

            if (
                !plan ||
                !Array.isArray(plan.paradas)
            ) {
                return;
            }


            plan.paradas =
                plan.paradas.filter(
                    function(parada) {

                        if (
                            !parada ||
                            parada.reconstruidaDesdeAviso !==
                                true
                        ) {
                            return true;
                        }


                        const clave =
                            obtenerClaveAvisoParada(
                                parada
                            );


                        if (clave === null) {
                            return true;
                        }


                        const planesPersistidos =
                            planesPersistidosPorAviso[
                                clave
                            ] || [];


                        return !planesPersistidos.some(
                            function(otroPlan) {

                                return otroPlan !==
                                    plan;
                            }
                        );
                    }
                );
        }
    );
}


/**
 * BLOQUE 6 · tras un guardado confirmado, las paradas
 * reconstruidas que formaban parte del snapshot ya están
 * persistidas. Se retira su marca solo si su clave de aviso
 * aparece en el payload; así una parada distinta no se
 * declara guardada por error.
 */
function confirmarParadasPersistidasEnPlan(
    plan,
    paradasPayload
) {

    if (!plan) {

        return;
    }


    /*
     * B4 · una ruta confirmada no recibe escrituras derivadas de
     * respuestas de guardado (ni siquiera las de éxito).
     */
    if (planConContenidoBloqueado(plan)) {

        return;
    }


    const clavesPersistidas =
        new Set();


    (
        Array.isArray(paradasPayload)
            ? paradasPayload
            : []
    ).forEach(
        parada => {

            const clave =
                obtenerClaveAvisoParada(
                    parada
                );


            if (clave !== null) {

                clavesPersistidas.add(
                    clave
                );
            }
        }
    );


    (
        Array.isArray(plan.paradas)
            ? plan.paradas
            : []
    ).forEach(
        parada => {

            if (
                !parada ||
                parada.reconstruidaDesdeAviso !== true
            ) {

                return;
            }


            const clave =
                obtenerClaveAvisoParada(
                    parada
                );


            if (
                clave !== null &&
                clavesPersistidas.has(
                    clave
                )
            ) {

                delete parada.reconstruidaDesdeAviso;
            }
        }
    );


    plan.tienePlanGuardado =
        true;
}


function cargarPlanificacionDesdeDatos() {

    /*
     * FASE 3F.2.3 · §21: los temporizadores de retry/backoff y
     * sus contadores NO sobreviven a una reconstrucción de los
     * planes (un timer huérfano podría disparar sobre planes
     * recién creados). Solo se limpia el estado de RECUPERACIÓN
     * nuevo de esta fase. Bloque 8 añade, además, la limpieza
     * del feedback de guardado y la invalidación monótona de
     * las versiones de cálculo, para que ninguna respuesta
     * asíncrona del plan anterior escriba en el plan nuevo.
     */

    Object.keys(estadoRecuperacionAutosave).forEach(
        function(vehiculoId) {

            cancelarReintentoAutosave(vehiculoId);

            delete estadoRecuperacionAutosave[vehiculoId];
        }
    );


    /*
     * BLOQUE 8 · al reconstruir la planificación se sustituye
     * el estado visible por el persistido. Una confirmación de
     * guardado del día o del plan anterior no puede sobrevivir
     * a esa sustitución.
     */
    limpiarFeedbackGuardadoPlanificacion();


    /*
     * BLOQUE 8 · los cálculos en vuelo pertenecen a los planes
     * que se van a descartar. Se invalida su versión para que
     * una respuesta tardía no escriba en el día nuevo.
     */
    /*
     * A-1.3b · el día completo se reconstruye: se abortan las
     * peticiones OSRM en vuelo antes de invalidar sus versiones.
     */
    cancelarTodosLosCalculosOSRM();


    invalidarVersionesCalculoPlanificacion();


    /*
     * FASE 3F.6.6-B2 · fecha de pertenencia: se fija desde la
     * fecha efectiva del servidor y se reinicia el estado de
     * día y versiones. Esta función solo se invoca en carga
     * inicial o tras decisión explícita / recarga limpia.
     */

    const datosCarga =
        obtenerDatosAplicacion();


    establecerFechaServidor(
        datosCarga.FECHA_SERVIDOR !== undefined
            ? datosCarga.FECHA_SERVIDOR
            : datosCarga.fecha
    );

    pausaCambioDia = null;

    resolucionCambioDia = null;

    falloRecargaDia = null;

    cerrarDialogoCambioDia();

    Object.keys(estadoVersionesAutosave).forEach(
        function(vehiculoId) {

            delete estadoVersionesAutosave[vehiculoId];
        }
    );

    Object.keys(temporizadoresAutosave).forEach(
        function(vehiculoId) {

            cancelarDebounceAutosave(vehiculoId);
        }
    );

    colaAutosave = [];


    planificacionDia =
        {};


    const vehiculos =
        obtenerVehiculosDisponibles();


    /*
     * BLOQUE 2 · mapa de TODOS los vehículos (también inactivos
     * o desconocidos). No crea planes por sí mismo: solo permite
     * reconstruir un plan guardado cuyo vehículo ya no está
     * confirmado como activo.
     */
    const vehiculosPorId =
        {};


    (
        Array.isArray(datosCarga.VEHICULOS)
            ? datosCarga.VEHICULOS
            : []
    ).forEach(
        vehiculo => {

            const id =
                obtenerIdVehiculo(
                    vehiculo
                );


            if (
                id !== null &&
                id !== undefined
            ) {

                vehiculosPorId[
                    String(id)
                ] = vehiculo;
            }
        }
    );


    vehiculos.forEach(
        vehiculo => {

            const vehiculoId =
                obtenerIdVehiculo(
                    vehiculo
                );


            if (!vehiculoId) {
                return;
            }


            planificacionDia[
                vehiculoId
            ] = crearPlanVehiculo(
                vehiculo,
                vehiculoId,
                fechaServidor
            );
        }
    );


    /* --------------------------------------------------------
       Incorporar avisos ya asignados
    -------------------------------------------------------- */

    const avisos =
        obtenerTodosAvisos();


    avisos.forEach(
        aviso => {

            const estado =
                normalizarEstado(
                    aviso.estado
                );


            if (
                estado !== "ASIGNADO" &&
                estado !== "RECOGIDO"
            ) {
                return;
            }


            const vehiculoId =
                aviso.vehiculo_id ||
                aviso.vehiculo ||
                aviso.id_vehiculo;


            if (!vehiculoId) {
                return;
            }


            let plan =
                planificacionDia[
                    vehiculoId
                ];


            /*
             * BLOQUE 2 · un aviso ya asignado a un vehículo
             * inactivo o desconocido se conserva: se reconstruye
             * su plan solo para no perder la parada existente.
             * No se crean planes vacíos por esta vía.
             */
            if (!plan) {

                const vehiculo =
                    vehiculosPorId[
                        String(
                            vehiculoId
                        )
                    ];


                if (!vehiculo) {
                    return;
                }


                plan =
                    crearPlanVehiculo(
                        vehiculo,
                        vehiculoId,
                        fechaServidor
                    );


                planificacionDia[
                    vehiculoId
                ] = plan;
            }


            const avisoId =
                obtenerIdAviso(
                    aviso
                );


            const existe =
                plan.paradas.some(
                    parada => {

                        return (
                            String(
                                parada.tipo
                            ).toUpperCase() ===
                                "AVISO" &&
                            String(
                                parada.avisoId
                            ) ===
                                String(avisoId)
                        );
                    }
                );


            if (existe) {
                return;
            }


            plan.paradas.push({

                id:
                    `AVISO-${avisoId}`,

                avisoId:
                    avisoId,

                tipo:
                    "AVISO",

                nombre:
                    obtenerPuntoAviso(
                        aviso
                    ),

                especie:
                    obtenerEspecieAviso(
                        aviso
                    ),

                cantidad:
                    obtenerCantidadAviso(
                        aviso
                    ),

                lat:
                    obtenerLat(
                        aviso
                    ),

                lng:
                    obtenerLng(
                        aviso
                    ),

                municipio:
                    obtenerMunicipioAviso(
                        aviso
                    ),

                estado:
                    estado,

                origen:
                    "AVISO",

                /*
                 * BLOQUE 6 · esta parada no viene de una
                 * planificación guardada: se reconstruye desde
                 * el estado del aviso. La interfaz debe poder
                 * distinguirla.
                 */
                reconstruidaDesdeAviso:
                    true
            });
        }
    );


    /* --------------------------------------------------------
       Incorporar planificación almacenada
    -------------------------------------------------------- */

    const datos =
        obtenerDatosAplicacion();


    const planificacionGuardada =
        window.planificacionGuardada ||
        datos.PLANIFICACION ||
        null;


    if (
        planificacionGuardada &&
        typeof planificacionGuardada ===
            "object"
    ) {

        /*
         * Puede llegar como ARRAY indexado por vehiculo_id
         * (formato actual de los datos) o como objeto indexado
         * directamente por vehiculoId (formato anterior).
         */

        const entradasPlanificacion = [];


        if (Array.isArray(planificacionGuardada)) {

            planificacionGuardada.forEach(
                guardada => {

                    if (!guardada) {
                        return;
                    }

                    const vehiculoId =
                        guardada.vehiculo_id ||
                        guardada.vehiculoId ||
                        null;

                    if (!vehiculoId) {
                        return;
                    }

                    entradasPlanificacion.push([
                        vehiculoId,
                        guardada
                    ]);
                }
            );

        } else {

            Object.keys(
                planificacionGuardada
            ).forEach(
                vehiculoId => {

                    entradasPlanificacion.push([
                        vehiculoId,
                        planificacionGuardada[
                            vehiculoId
                        ]
                    ]);
                }
            );
        }


        entradasPlanificacion.forEach(
            entrada => {

                const vehiculoId = entrada[0];
                const guardada = entrada[1];


                if (!guardada) {
                    return;
                }


                let plan =
                    planificacionDia[
                        vehiculoId
                    ];


                /*
                 * BLOQUE 2 · un plan YA GUARDADO no se descarta
                 * porque su vehículo esté inactivo o tenga
                 * actividad desconocida. Solo en ese caso se
                 * reconstruye la base del plan; nunca se crea un
                 * plan vacío para un vehículo no confirmado.
                 */
                if (!plan) {

                    const vehiculo =
                        vehiculosPorId[
                            String(
                                vehiculoId
                            )
                        ];


                    if (!vehiculo) {
                        return;
                    }


                    plan =
                        crearPlanVehiculo(
                            vehiculo,
                            vehiculoId,
                            fechaServidor
                        );


                    planificacionDia[
                        vehiculoId
                    ] = plan;
                }


                if (
                    Array.isArray(
                        guardada.paradas
                    )
                ) {

                    /*
                     * BLOQUE 6 · el plan guardado y los avisos
                     * reconstruidos son fuentes distintas: el
                     * plan guardado no debe hacer desaparecer
                     * avisos asignados/recogidos que aún no
                     * figuren en él. Se conserva el orden del
                     * plan y se añaden solo los avisos cuya
                     * clave real no esté ya representada.
                     */
                    fusionarParadasGuardadasConReconstruidas(
                        plan,
                        guardada.paradas
                    );


                    plan.tienePlanGuardado =
                        guardada.paradas.length > 0;
                }


                const rutaActiva =
                    guardada.rutaActiva ||
                    guardada.ruta_activa ||
                    guardada.ruta_id;


                if (rutaActiva) {

                    plan.rutaActiva =
                        rutaActiva;
                }


                const horaSalida =
                    guardada.horaSalida ||
                    guardada.hora_salida;


                if (horaSalida) {

                    plan.horaSalida =
                        horaSalida;
                }


                /*
                 * FASE C · Los valores almacenados de regreso
                 * (horaRegreso, hora_regreso, horaEstimadaRegreso)
                 * se ignoran intencionadamente: ya no existe hora
                 * manual de regreso. La hora estimada la calcula
                 * el recálculo en plan.horaRegresoEstimada.
                 */
            }
        );
    }


    /*
     * BLOQUE 11 · la planificación guardada es autoritativa frente
     * a un `vehiculo_id` obsoleto de AVISOS. Se retiran solo las
     * copias reconstruidas que ya constan en otro plan persistido.
     */
    eliminarReconstruidasDuplicadasEnOtroPlan();


    /*
     * BLOQUE 12D · reintento de asignaciones de aviso que
     * quedaron pendientes tras un traslado cuyas escrituras
     * parciales no confirmaron la actualización de AVISOS.
     * En modo "carga" los datos en memoria reflejan el estado
     * del servidor (normalizado), por lo que aquí sí se puede
     * verificar la vigencia de cada pendiente. No bloquea la
     * carga ni lanza errores.
     */
    procesarAsignacionesAvisoPendientes("carga");


    /*
     * BLOQUE B2 · estado de confirmación por vehículo y fecha.
     * Si no hay confirmaciones los planes quedan SIN_CONFIRMAR;
     * si la lectura falla quedan SIN_VERIFICAR. La carga nunca
     * se interrumpe por este motivo.
     */
    cargarConfirmacionesPlanificacion();


    Object.values(
        planificacionDia
    ).forEach(
        plan => {

            actualizarOrdenes(
                plan
            );
        }
    );


    /*
     * La planificación cargada es la referencia de asignación:
     * se redibujan los marcadores para reflejar avisos que solo
     * constan en el plan y no en el estado de la hoja AVISOS.
     */
    if (
        typeof dibujarAvisos ===
        "function"
    ) {

        dibujarAvisos();
    }
}


/* ============================================================
   BLOQUE B2 · CONFIRMACIONES DE PLANIFICACIÓN
   ------------------------------------------------------------
   Modelo por plan (plan.confirmacion):

     estado: "SIN_CONFIRMAR" | "CONFIRMADA" | "INVALIDA" | "SIN_VERIFICAR"
     fecha, vehiculoId
     confirmadaEn, confirmadaPor
     rutaId, horaSalida, paradasHash, paradasTotal
     desconfirmadaEn, desconfirmadaPor, motivo
     hashActual: null       (B3)
     hashVerificado: false  (B3 compara el hash con el contenido)
     datos: fila original devuelta por el backend

   Reglas de este bloque:
   - la confirmación se asocia por FECHA y VEHÍCULO: una fila de
     otra fecha no se aplica nunca (D-8);
   - sin confirmaciones los planes quedan SIN_CONFIRMAR; si la
     lectura falla quedan SIN_VERIFICAR (bloqueados) y la carga
     sigue con normalidad;
   - aquí NO se bloquea la edición, no se valida nada y no se
     calcula el hash del contenido: eso son bloques posteriores.
============================================================ */

const ESTADO_CONFIRMACION_SIN_CONFIRMAR = "SIN_CONFIRMAR";

const ESTADO_CONFIRMACION_CONFIRMADA = "CONFIRMADA";

const ESTADO_CONFIRMACION_INVALIDA = "INVALIDA";

const ESTADO_CONFIRMACION_SIN_VERIFICAR = "SIN_VERIFICAR";


let estadoCargaConfirmaciones = {
    comprobado: false,
    ok: false,
    fecha: null,
    error: "",
    total: 0
};


function textoConfirmacionPlan(valor) {

    if (
        valor === null ||
        valor === undefined
    ) {

        return "";
    }


    return String(valor).trim();
}


function normalizarFechaConfirmacionPlan(valor) {

    const texto =
        textoConfirmacionPlan(valor);


    return /^\d{4}-\d{2}-\d{2}$/.test(texto)
        ? texto
        : "";
}


/*
 * Normaliza una fila de confirmación recibida del backend.
 * Devuelve null si no se puede identificar por fecha y vehículo:
 * una fila sin clave no se aplica a ningún plan.
 */
function normalizarConfirmacionRecibida(fila) {

    if (
        !fila ||
        typeof fila !== "object" ||
        Array.isArray(fila)
    ) {

        return null;
    }


    const fecha =
        normalizarFechaConfirmacionPlan(fila.fecha);

    const vehiculoId =
        textoConfirmacionPlan(fila.vehiculo_id);


    if (
        fecha === "" ||
        vehiculoId === ""
    ) {

        return null;
    }


    const estadoTexto =
        textoConfirmacionPlan(fila.estado).toUpperCase();

    const estado =
        estadoTexto === "SI" || estadoTexto === "NO"
            ? estadoTexto
            : "";


    const total =
        Number(fila.paradas_total);


    return {

        fecha:
            fecha,

        vehiculoId:
            vehiculoId,

        estado:
            estado,

        confirmadaEn:
            textoConfirmacionPlan(fila.confirmada_en),

        confirmadaPor:
            textoConfirmacionPlan(fila.confirmada_por),

        rutaId:
            textoConfirmacionPlan(fila.ruta_id),

        horaSalida:
            textoConfirmacionPlan(fila.hora_salida),

        paradasHash:
            textoConfirmacionPlan(fila.paradas_hash),

        paradasTotal:
            Number.isFinite(total) ? total : 0,

        desconfirmadaEn:
            textoConfirmacionPlan(fila.desconfirmada_en),

        desconfirmadaPor:
            textoConfirmacionPlan(fila.desconfirmada_por),

        motivo:
            textoConfirmacionPlan(fila.motivo),

        eventoId:
            textoConfirmacionPlan(fila.evento_id),

        ciclo:
            Number.isFinite(Number(fila.ciclo))
                ? Number(fila.ciclo)
                : 0,

        confirmacionIdRef:
            textoConfirmacionPlan(fila.confirmacion_id_ref),

        origenEstado:
            textoConfirmacionPlan(fila.origen_estado),

        duplicados:
            fila.duplicados === true,

        datos:
            Object.assign({}, fila)
    };
}


/*
 * B6.1 · POLÍTICA ÚNICA DE SELECCIÓN (idéntica al backend).
 *
 * - Si la fila viene del historial (ciclo > 0), manda el ciclo
 *   mayor y, dentro del ciclo, el último estado (DESCONFIRMA
 *   después de CONFIRMA).
 * - Sin historial (filas anteriores a B6.1), manda el momento más
 *   reciente de confirmación o desconfirmación y, en empate, la
 *   última fila recibida.
 *
 * Backend y cliente aplican la misma regla: nunca interpretan
 * estados distintos del mismo registro.
 */
function seleccionarConfirmacionVigente(filas, fecha, vehiculoId) {

    const fechaBuscada =
        normalizarFechaConfirmacionPlan(fecha);


    const vehiculoBuscado =
        vehiculoId === undefined || vehiculoId === null
            ? ""
            : String(vehiculoId);


    const candidatas = [];


    (
        Array.isArray(filas) ? filas : []
    ).forEach(
        function(fila) {

            const confirmacion =
                normalizarConfirmacionRecibida(
                    fila
                );


            if (!confirmacion) {
                return;
            }


            if (
                fechaBuscada !== "" &&
                confirmacion.fecha !== fechaBuscada
            ) {
                return;
            }


            if (
                vehiculoBuscado !== "" &&
                confirmacion.vehiculoId !== vehiculoBuscado
            ) {
                return;
            }


            candidatas.push(
                confirmacion
            );
        }
    );


    if (candidatas.length === 0) {
        return null;
    }


    const delHistorial =
        candidatas.filter(
            function(confirmacion) {
                return confirmacion.ciclo > 0;
            }
        );


    if (delHistorial.length > 0) {

        let elegida =
            delHistorial[0];


        delHistorial.forEach(
            function(confirmacion) {

                const claveNueva =
                    confirmacion.ciclo * 2 +
                    (confirmacion.estado === "NO" ? 1 : 0);


                const claveElegida =
                    elegida.ciclo * 2 +
                    (elegida.estado === "NO" ? 1 : 0);


                if (claveNueva >= claveElegida) {
                    elegida = confirmacion;
                }
            }
        );


        return elegida;
    }


    function momento(confirmacion) {

        const confirmada =
            confirmacion.confirmadaEn || "";

        const desconfirmada =
            confirmacion.desconfirmadaEn || "";


        return confirmada > desconfirmada
            ? confirmada
            : desconfirmada;
    }


    let elegida =
        candidatas[0];


    let momentoElegido =
        momento(elegida);


    for (let i = 1; i < candidatas.length; i++) {

        const actual = candidatas[i];

        const momentoActual = momento(actual);


        if (momentoActual >= momentoElegido) {

            elegida = actual;

            momentoElegido = momentoActual;
        }
    }


    return elegida;
}


/*
 * Construye plan.confirmacion a partir de la confirmación de SU
 * fecha y vehículo (o de null si no hay ninguna).
 *
 * sina hash guardado, la confirmación no se puede certificar y
 * queda como INVALIDA. La comparación del hash con el contenido
 * actual exige `hashActual`, que rellenará B3.
 */
function construirConfirmacionPlan(plan, confirmacion, hashActual) {

    const fechaPlan =
        normalizarFechaConfirmacionPlan(
            plan && plan.fecha
        );


    const vehiculoId =
        textoConfirmacionPlan(
            plan && plan.vehiculoId
        );


    const hash =
        typeof hashActual === "string" && hashActual !== ""
            ? hashActual
            : null;


    const base = {

        estado:
            ESTADO_CONFIRMACION_SIN_CONFIRMAR,

        fecha:
            fechaPlan,

        vehiculoId:
            vehiculoId,

        confirmadaEn:
            "",

        confirmadaPor:
            "",

        rutaId:
            "",

        horaSalida:
            "",

        paradasHash:
            "",

        paradasTotal:
            0,

        desconfirmadaEn:
            "",

        desconfirmadaPor:
            "",

        motivo:
            "",

        /*
         * B6.1 · trazabilidad del acontecimiento (ciclo y evento)
         * y origen del estado (HISTORIAL / COMPATIBILIDAD).
         */
        eventoId:
            "",

        ciclo:
            0,

        confirmacionIdRef:
            "",

        origenEstado:
            "",

        duplicados:
            false,

        hashActual:
            hash,

        hashVerificado:
            false,

        datos:
            null
    };


    if (!confirmacion) {

        return base;
    }


    /*
     * D-8 · la confirmación solo vale para su propia fecha y su
     * propio vehículo: nunca se arrastra a otro día.
     */
    if (
        confirmacion.fecha !== fechaPlan ||
        confirmacion.vehiculoId !== vehiculoId
    ) {

        return base;
    }


    const conHistorico = {

        estado:
            ESTADO_CONFIRMACION_SIN_CONFIRMAR,

        fecha:
            confirmacion.fecha,

        vehiculoId:
            confirmacion.vehiculoId,

        confirmadaEn:
            confirmacion.confirmadaEn,

        confirmadaPor:
            confirmacion.confirmadaPor,

        rutaId:
            confirmacion.rutaId,

        horaSalida:
            confirmacion.horaSalida,

        paradasHash:
            confirmacion.paradasHash,

        paradasTotal:
            confirmacion.paradasTotal,

        desconfirmadaEn:
            confirmacion.desconfirmadaEn,

        desconfirmadaPor:
            confirmacion.desconfirmadaPor,

        motivo:
            confirmacion.motivo,

        eventoId:
            confirmacion.eventoId,

        ciclo:
            confirmacion.ciclo,

        confirmacionIdRef:
            confirmacion.confirmacionIdRef,

        origenEstado:
            confirmacion.origenEstado,

        duplicados:
            confirmacion.duplicados === true,

        hashActual:
            hash,

        hashVerificado:
            false,

        datos:
            confirmacion.datos
    };


    /*
     * Sin confirmación activa (estado "NO", desconocido o vacío)
     * el plan está SIN_CONFIRMAR, pero se conserva el histórico
     * que haya devuelto el backend.
     */
    if (confirmacion.estado !== "SI") {

        return conHistorico;
    }


    let estado =
        ESTADO_CONFIRMACION_CONFIRMADA;


    if (confirmacion.paradasHash === "") {

        estado =
            ESTADO_CONFIRMACION_INVALIDA;

    } else if (
        hash !== null &&
        hash !== confirmacion.paradasHash
    ) {

        estado =
            ESTADO_CONFIRMACION_INVALIDA;
    }


    conHistorico.estado = estado;

    conHistorico.hashVerificado =
        hash !== null &&
        confirmacion.paradasHash !== "";


    return conHistorico;
}


/*
 * Aplica las confirmaciones a los planes por fecha y vehículo.
 * `planes` permite pasar un mapa explícito (pruebas); por defecto
 * se usa planificacionDia.
 */
function aplicarConfirmacionesAPlanificacion(
    confirmaciones,
    fecha,
    planes
) {

    const destino =
        planes && typeof planes === "object"
            ? planes
            : planificacionDia;


    const fechaAplicacion =
        normalizarFechaConfirmacionPlan(fecha) ||
        normalizarFechaConfirmacionPlan(
            fechaServidor
        );


    Object.keys(destino || {}).forEach(
        vehiculoId => {

            const plan =
                destino[vehiculoId];


            if (!plan) {
                return;
            }


            const fechaPlan =
                normalizarFechaConfirmacionPlan(
                    plan.fecha
                ) ||
                fechaAplicacion;


            const confirmacion =
                seleccionarConfirmacionVigente(
                    confirmaciones,
                    fechaPlan,
                    vehiculoId
                );


            /*
             * B3 · La confirmación se compara con el hash real
             * del contenido actual: si difiere queda INVALIDA.
             */
            plan.confirmacion =
                construirConfirmacionPlan(
                    plan,
                    confirmacion,
                    calcularHashParadasPlanificacion(
                        plan.paradas
                    )
                );
        }
    );


    return destino;
}


function obtenerConfirmacionesCargadas() {

    const datos =
        obtenerDatosAplicacion();


    if (
        Array.isArray(
            datos.CONFIRMACIONES_PLANIFICACION
        )
    ) {

        return datos.CONFIRMACIONES_PLANIFICACION;
    }


    if (Array.isArray(datos.confirmaciones)) {

        return datos.confirmaciones;
    }


    return [];
}


/*
 * Fallo de lectura de confirmaciones: ningún plan puede quedar
 * editable por no saber si está confirmado. Se marca SIN_VERIFICAR
 * y se bloquea cualquier modificación hasta una carga correcta.
 */
function marcarConfirmacionesSinVerificar(fecha, mensaje) {

    const fechaNormalizada =
        normalizarFechaConfirmacionPlan(fecha);


    estadoCargaConfirmaciones = {
        comprobado: true,
        ok: false,
        fecha:
            fechaNormalizada !== ""
                ? fechaNormalizada
                : null,
        error:
            mensaje ||
            "No se ha podido comprobar el estado de confirmación de las rutas.",
        total: 0
    };


    Object.keys(
        planificacionDia || {}
    ).forEach(
        vehiculoId => {

            try {

                const plan =
                    planificacionDia[vehiculoId];


                if (!plan) {
                    return;
                }


                const base =
                    construirConfirmacionPlan(
                        plan,
                        null,
                        null
                    );


                base.estado =
                    ESTADO_CONFIRMACION_SIN_VERIFICAR;


                if (fechaNormalizada !== "") {
                    base.fecha = fechaNormalizada;
                }


                plan.confirmacion = base;

            } catch (errorPlan) {
                /* solo rehidratación: nunca interrumpe la carga */
            }
        }
    );
}


/*
 * Rehidrata el estado de confirmación de la planificación cargada.
 * No lanza excepciones y no impide la carga normal, pero si la
 * lectura no es fiable deja todos los planes en SIN_VERIFICAR.
 */
function cargarConfirmacionesPlanificacion() {

    const fecha =
        normalizarFechaConfirmacionPlan(
            fechaServidor
        );


    const datos =
        obtenerDatosAplicacion();


    const confirmacionesOk =
        typeof datos.confirmaciones_ok === "boolean"
            ? datos.confirmaciones_ok
            : window.CRF_CONFIRMACIONES_OK_RECIBIDO === true
                ? window.CRF_CONFIRMACIONES_OK === true
                : !!(
                    typeof CONFIG !== "undefined" &&
                    CONFIG &&
                    CONFIG.modo === "mock"
                );


    if (!confirmacionesOk) {

        marcarConfirmacionesSinVerificar(
            fecha,
            "No se ha podido comprobar el estado de confirmación de las rutas."
        );

        return;
    }


    try {

        const confirmaciones =
            obtenerConfirmacionesCargadas();


        aplicarConfirmacionesAPlanificacion(
            confirmaciones,
            fecha
        );


        estadoCargaConfirmaciones = {
            comprobado: true,
            ok: true,
            fecha: fecha !== "" ? fecha : null,
            error: "",
            total: confirmaciones.length
        };

    } catch (error) {

        marcarConfirmacionesSinVerificar(
            fecha,
            error && error.message
                ? error.message
                : String(error)
        );
    }
}


function obtenerEstadoCargaConfirmaciones() {

    return {
        comprobado: estadoCargaConfirmaciones.comprobado,
        ok: estadoCargaConfirmaciones.ok,
        fecha: estadoCargaConfirmaciones.fecha,
        error: estadoCargaConfirmaciones.error,
        total: estadoCargaConfirmaciones.total
    };
}


/* ============================================================
   BLOQUE B3 · SHA-256, VALIDADORES Y CÁLCULOS OBSOLETOS
   ------------------------------------------------------------
   Todo lo de este bloque es de SOLO LECTURA: ninguna función
   modifica paradas, avisos, cálculos ni el estado de guardado.
   (El único cambio de estado permitido es el de
   plan.confirmacion en revalidarConfirmacionPlan, que nunca
   desconfirma ni toca el contenido de la ruta.)

   El hash reproduce EXACTAMENTE el del backend (B1):

     sha256( serialización canónica )
       - paradas ordenadas por `orden`
       - 8 campos: orden | tipo | aviso_id | punto_id |
                   nombre | estado | lat | lng
       - unión con "|" y saltos de línea entre paradas
       - UTF-8, coordenadas vacías como "" (nunca 0)
       - NUNCA se usa parada.id (regla §45)
============================================================ */

const PREFIJO_HASH_PLANIFICACION_CLIENTE = "sha256:";


// ============================================================
// TEXTO Y COORDENADAS PARA EL HASH
// ============================================================
//
// Reproduce textoSeguroParaGuardar y textoCoordenadaParaHash
// del backend: recorte de textos y vacío -> "".
//
// ============================================================

function textoHashPlanificacion(valor) {

    if (
        valor === null ||
        valor === undefined
    ) {

        return "";
    }


    const tipo =
        typeof valor;


    if (
        tipo === "string" ||
        tipo === "number"
    ) {

        return String(valor).trim();
    }


    return "";
}


function textoCoordenadaHashPlanificacion(valor) {

    if (
        valor === null ||
        valor === undefined ||
        valor === ""
    ) {

        return "";
    }


    const numero =
        Number(valor);


    return isFinite(numero)
        ? String(numero)
        : "";
}


// ============================================================
// SERIALIZACIÓN CANÓNICA DE LAS PARADAS
// ============================================================
//
// Normaliza cada parada como la guarda el backend y produce la
// cadena exacta que se firma. El orden es la POSICIÓN en la
// lista (1..n), que es lo que envía construirPayloadPlanificacion
// y lo que persiste el servidor.
//
// ============================================================

function normalizarParadaParaHashPlanificacion(parada, indice) {

    const origen =
        parada && typeof parada === "object"
            ? parada
            : {};


    const tipo =
        textoHashPlanificacion(origen.tipo).toUpperCase();


    const avisoId =
        tipo === "AVISO"
            ? textoHashPlanificacion(origen.avisoId)
            : "";


    const puntoId =
        tipo === "PUNTO"
            ? textoHashPlanificacion(origen.puntoId)
            : "";


    return {

        orden:
            indice + 1,

        tipo:
            tipo,

        avisoId:
            avisoId,

        puntoId:
            puntoId,

        nombre:
            textoHashPlanificacion(origen.nombre),

        estado:
            textoHashPlanificacion(origen.estado).toUpperCase(),

        lat:
            textoCoordenadaHashPlanificacion(origen.lat),

        lng:
            textoCoordenadaHashPlanificacion(origen.lng)
    };
}


function serializarParadasParaHashPlanificacion(paradas) {

    if (!Array.isArray(paradas)) {

        return "";
    }


    const normalizadas =
        paradas.map(
            function(parada, indice) {

                return normalizarParadaParaHashPlanificacion(
                    parada,
                    indice
                );
            }
        );


    normalizadas.sort(
        function(a, b) {

            return a.orden - b.orden;
        }
    );


    return normalizadas
        .map(
            function(parada) {

                return [

                    String(parada.orden),

                    parada.tipo,

                    parada.avisoId,

                    parada.puntoId,

                    parada.nombre,

                    parada.estado,

                    parada.lat,

                    parada.lng

                ].join("|");
            }
        )
        .join("\n");
}


// ============================================================
// SHA-256 EN JAVASCRIPT PURO (misma implementación que B1)
// ============================================================

const CONSTANTES_SHA256_PLANIFICACION = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
    0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
    0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
    0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
    0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];


function rotarDerechaSha256Planificacion(valor, bits) {

    return (
        (valor >>> bits) |
        (valor << (32 - bits))
    );
}


function hex32Sha256Planificacion(valor) {

    return (
        "00000000" +
        (valor >>> 0).toString(16)
    ).slice(-8);
}


function codificarUTF8Planificacion(texto) {

    const bytes = [];


    for (let i = 0; i < texto.length; i++) {

        let codigo =
            texto.charCodeAt(i);


        if (
            codigo >= 0xd800 &&
            codigo <= 0xdbff
        ) {

            const siguiente =
                texto.charCodeAt(i + 1);


            if (
                siguiente >= 0xdc00 &&
                siguiente <= 0xdfff
            ) {

                codigo =
                    0x10000 +
                    ((codigo - 0xd800) << 10) +
                    (siguiente - 0xdc00);

                i++;
            }
        }


        if (codigo < 0x80) {

            bytes.push(codigo);

        } else if (codigo < 0x800) {

            bytes.push(
                0xc0 | (codigo >> 6),
                0x80 | (codigo & 0x3f)
            );

        } else if (codigo < 0x10000) {

            bytes.push(
                0xe0 | (codigo >> 12),
                0x80 | ((codigo >> 6) & 0x3f),
                0x80 | (codigo & 0x3f)
            );

        } else {

            bytes.push(
                0xf0 | (codigo >> 18),
                0x80 | ((codigo >> 12) & 0x3f),
                0x80 | ((codigo >> 6) & 0x3f),
                0x80 | (codigo & 0x3f)
            );
        }
    }


    return bytes;
}


function sha256HexPlanificacion(texto) {

    const entrada =
        texto === null || texto === undefined
            ? ""
            : String(texto);


    const bytes =
        codificarUTF8Planificacion(entrada);


    const longitudBits =
        bytes.length * 8;


    const relleno =
        bytes.slice();


    relleno.push(0x80);


    while (relleno.length % 64 !== 56) {
        relleno.push(0);
    }


    const longitudAlta =
        Math.floor(longitudBits / 4294967296);

    const longitudBaja =
        longitudBits >>> 0;


    relleno.push(
        (longitudAlta >>> 24) & 0xff,
        (longitudAlta >>> 16) & 0xff,
        (longitudAlta >>> 8) & 0xff,
        longitudAlta & 0xff,
        (longitudBaja >>> 24) & 0xff,
        (longitudBaja >>> 16) & 0xff,
        (longitudBaja >>> 8) & 0xff,
        longitudBaja & 0xff
    );


    let h0 = 0x6a09e667;
    let h1 = 0xbb67ae85;
    let h2 = 0x3c6ef372;
    let h3 = 0xa54ff53a;
    let h4 = 0x510e527f;
    let h5 = 0x9b05688c;
    let h6 = 0x1f83d9ab;
    let h7 = 0x5be0cd19;


    const w = new Array(64);


    for (let bloque = 0; bloque < relleno.length; bloque += 64) {

        for (let t = 0; t < 16; t++) {

            const base =
                bloque + t * 4;


            w[t] = (
                (relleno[base] << 24) |
                (relleno[base + 1] << 16) |
                (relleno[base + 2] << 8) |
                relleno[base + 3]
            );
        }


        for (let t = 16; t < 64; t++) {

            const s0 =
                rotarDerechaSha256Planificacion(w[t - 15], 7) ^
                rotarDerechaSha256Planificacion(w[t - 15], 18) ^
                (w[t - 15] >>> 3);


            const s1 =
                rotarDerechaSha256Planificacion(w[t - 2], 17) ^
                rotarDerechaSha256Planificacion(w[t - 2], 19) ^
                (w[t - 2] >>> 10);


            w[t] =
                (w[t - 16] + s0 + w[t - 7] + s1) | 0;
        }


        let a = h0;
        let b = h1;
        let c = h2;
        let d = h3;
        let e = h4;
        let f = h5;
        let g = h6;
        let h = h7;


        for (let t = 0; t < 64; t++) {

            const S1 =
                rotarDerechaSha256Planificacion(e, 6) ^
                rotarDerechaSha256Planificacion(e, 11) ^
                rotarDerechaSha256Planificacion(e, 25);


            const ch =
                (e & f) ^ (~e & g);


            const temp1 =
                (h + S1 + ch + CONSTANTES_SHA256_PLANIFICACION[t] + w[t]) | 0;


            const S0 =
                rotarDerechaSha256Planificacion(a, 2) ^
                rotarDerechaSha256Planificacion(a, 13) ^
                rotarDerechaSha256Planificacion(a, 22);


            const maj =
                (a & b) ^ (a & c) ^ (b & c);


            const temp2 =
                (S0 + maj) | 0;


            h = g;
            g = f;
            f = e;
            e = (d + temp1) | 0;
            d = c;
            c = b;
            b = a;
            a = (temp1 + temp2) | 0;
        }


        h0 = (h0 + a) | 0;
        h1 = (h1 + b) | 0;
        h2 = (h2 + c) | 0;
        h3 = (h3 + d) | 0;
        h4 = (h4 + e) | 0;
        h5 = (h5 + f) | 0;
        h6 = (h6 + g) | 0;
        h7 = (h7 + h) | 0;
    }


    return (
        hex32Sha256Planificacion(h0) +
        hex32Sha256Planificacion(h1) +
        hex32Sha256Planificacion(h2) +
        hex32Sha256Planificacion(h3) +
        hex32Sha256Planificacion(h4) +
        hex32Sha256Planificacion(h5) +
        hex32Sha256Planificacion(h6) +
        hex32Sha256Planificacion(h7)
    );
}


function calcularHashParadasPlanificacion(paradas) {

    return (
        PREFIJO_HASH_PLANIFICACION_CLIENTE +
        sha256HexPlanificacion(
            serializarParadasParaHashPlanificacion(
                paradas
            )
        )
    );
}


function calcularHashPlan(plan) {

    return calcularHashParadasPlanificacion(
        plan && Array.isArray(plan.paradas)
            ? plan.paradas
            : []
    );
}


// ============================================================
// RESULTADOS DE VALIDACIÓN
// ============================================================

function validacionCorrectaPlan(codigo) {

    return {
        ok: true,
        codigo: codigo || "OK",
        motivo: "",
        detalle: null,
        avisos: []
    };
}


function validacionIncorrectaPlan(codigo, motivo, detalle, avisos) {

    return {
        ok: false,
        codigo: codigo,
        motivo: motivo,
        detalle: detalle || null,
        avisos: Array.isArray(avisos) ? avisos : []
    };
}


// ============================================================
// VALIDADOR · PARADAS (D-3)
// ============================================================

function validarParadasPlanParaConfirmar(plan) {

    if (
        !plan ||
        typeof plan !== "object"
    ) {

        return validacionIncorrectaPlan(
            "SIN_PLAN",
            "No se ha encontrado la planificación."
        );
    }


    const paradas =
        Array.isArray(plan.paradas)
            ? plan.paradas
            : [];


    if (paradas.length === 0) {

        return validacionIncorrectaPlan(
            "SIN_PARADAS",
            "No se puede confirmar una planificación sin paradas."
        );
    }


    return validacionCorrectaPlan();
}


// ============================================================
// VALIDADOR · INTEGRIDAD DE PARADAS Y ORDEN (7.2)
// ============================================================

function validarIntegridadParadasPlanParaConfirmar(plan) {

    const paradas =
        plan && Array.isArray(plan.paradas)
            ? plan.paradas
            : [];


    const avisosVistos = {};

    const ordenesVistos = {};


    for (let i = 0; i < paradas.length; i++) {

        const parada =
            paradas[i] || {};

        const tipo =
            textoHashPlanificacion(parada.tipo).toUpperCase();

        const etiqueta =
            "paradas[" + i + "]";


        if (
            tipo !== "AVISO" &&
            tipo !== "PUNTO" &&
            tipo !== "MAPA"
        ) {

            return validacionIncorrectaPlan(
                "PARADA_TIPO_INVALIDO",
                etiqueta + ".tipo: se espera AVISO, PUNTO o MAPA.",
                { indice: i }
            );
        }


        if (
            parada.orden !== undefined &&
            parada.orden !== null
        ) {

            const claveOrden =
                String(parada.orden);


            if (ordenesVistos[claveOrden] === true) {

                return validacionIncorrectaPlan(
                    "ORDEN_DUPLICADO",
                    etiqueta + ".orden: el orden " +
                        claveOrden + " está repetido.",
                    { indice: i, orden: parada.orden }
                );
            }


            ordenesVistos[claveOrden] = true;
        }


        if (tipo === "AVISO") {

            const avisoId =
                textoHashPlanificacion(parada.avisoId);


            if (avisoId === "") {

                return validacionIncorrectaPlan(
                    "PARADA_SIN_AVISO",
                    etiqueta + ".avisoId: es obligatorio en las paradas de tipo AVISO.",
                    { indice: i }
                );
            }


            if (avisosVistos[avisoId] === true) {

                return validacionIncorrectaPlan(
                    "AVISO_DUPLICADO",
                    "El aviso " + avisoId +
                        " aparece más de una vez en la ruta.",
                    { indice: i, avisoId: avisoId }
                );
            }


            avisosVistos[avisoId] = true;
        }


        if (tipo === "MAPA") {

            const lat =
                textoCoordenadaHashPlanificacion(parada.lat);

            const lng =
                textoCoordenadaHashPlanificacion(parada.lng);


            if (lat === "" || lng === "") {

                return validacionIncorrectaPlan(
                    "PARADA_SIN_COORDENADAS",
                    etiqueta +
                        ": las paradas de tipo MAPA necesitan latitud y longitud.",
                    { indice: i }
                );
            }
        }


        if (parada.reconstruidaDesdeAviso === true) {

            return validacionIncorrectaPlan(
                "PARADA_NO_PERSISTIDA",
                etiqueta +
                    ": la parada se reconstruyó desde un aviso y todavía no forma parte de la planificación guardada.",
                { indice: i }
            );
        }
    }


    return validacionCorrectaPlan();
}


// ============================================================
// VALIDADOR · GUARDADO PREVIO (D-4)
// ============================================================

function validarEstadoGuardadoPlanParaConfirmar(plan) {

    if (
        typeof motivoBloqueoGuardado === "function"
    ) {

        const bloqueo =
            motivoBloqueoGuardado(plan);


        if (bloqueo) {

            return validacionIncorrectaPlan(
                "GUARDADO_BLOQUEADO",
                String(bloqueo)
            );
        }
    }


    if (plan && plan.modificado === true) {

        return validacionIncorrectaPlan(
            "CAMBIOS_SIN_GUARDAR",
            "Hay cambios sin guardar: guarda la planificación antes de confirmarla."
        );
    }


    if (!plan || plan.tienePlanGuardado !== true) {

        return validacionIncorrectaPlan(
            "SIN_GUARDAR",
            "La planificación todavía no está guardada en el servidor."
        );
    }


    return validacionCorrectaPlan();
}


// ============================================================
// ANÁLISIS DE CÁLCULOS (D-1 · OSRM, GEOMETRÍA Y HORARIOS)
// ============================================================
//
// "Vigente" se comprueba SIN modificar nada: se compara la
// cadena de tramos calculada con las coordenadas actuales de
// las paradas (en su orden) y la hora de salida con la que se
// usó para los horarios.
//
// ============================================================

function coordenadasCalculoIgualesPlan(a, b) {

    if (!a || !b) {

        return false;
    }


    return (
        textoCoordenadaHashPlanificacion(a.lat) ===
            textoCoordenadaHashPlanificacion(b.lat) &&
        textoCoordenadaHashPlanificacion(a.lng) ===
            textoCoordenadaHashPlanificacion(b.lng)
    );
}


function cadenaTramosCorrespondePlan(plan, calculo) {

    if (
        !calculo ||
        !Array.isArray(calculo.tramos)
    ) {

        return null;
    }


    const origen =
        calculo.origenCRF;


    if (!origen) {

        return null;
    }


    /*
     * A-2a · un cálculo cuyo origenCRF no coincida con el punto
     * CRF configurado actualmente se considera obsoleto.
     */
    try {

        const puntoConfigurado =
            obtenerPuntoCRF('salida');

        if (
            !coordenadasCalculoIgualesPlan(
                origen,
                puntoConfigurado
            )
        ) {

            return false;
        }

    } catch (error) {

        return false;
    }


    const paradas =
        plan && Array.isArray(plan.paradas)
            ? plan.paradas
            : [];


    const puntos = [
        { lat: origen.lat, lng: origen.lng }
    ];


    paradas.forEach(
        function(parada) {

            puntos.push({
                lat: parada.lat,
                lng: parada.lng
            });
        }
    );


    puntos.push({
        lat: origen.lat,
        lng: origen.lng
    });


    if (calculo.tramos.length !== puntos.length - 1) {

        return false;
    }


    for (let i = 0; i < calculo.tramos.length; i++) {

        const tramo =
            calculo.tramos[i] || {};


        if (
            !coordenadasCalculoIgualesPlan(tramo.origen, puntos[i]) ||
            !coordenadasCalculoIgualesPlan(tramo.destino, puntos[i + 1])
        ) {

            return false;
        }
    }


    return true;
}


function analizarCalculosPlanParaConfirmar(plan) {

    const calculo =
        plan && plan.calculosRuta
            ? plan.calculosRuta
            : null;

    const horarios =
        plan && plan.calculosTemporales
            ? plan.calculosTemporales
            : null;

    const paradas =
        plan && Array.isArray(plan.paradas)
            ? plan.paradas
            : [];


    const tramos =
        calculo && Array.isArray(calculo.tramos)
            ? calculo.tramos
            : [];


    return {

        calculo:
            calculo,

        estado:
            calculo ? textoHashPlanificacion(calculo.estado) : "",

        tramos:
            tramos.length,

        tramosEsperados:
            paradas.length + 1,

        cadenaCoincide:
            cadenaTramosCorrespondePlan(plan, calculo),

        tramoError:
            tramos.some(
                function(tramo) {

                    return (
                        !tramo ||
                        textoHashPlanificacion(tramo.estado).toUpperCase() !== "OK"
                    );
                }
            ),

        geometriaEstado:
            calculo
                ? textoHashPlanificacion(calculo.geometriaEstado)
                : "",

        geometriaCompleta:
            !!(calculo &&
                Array.isArray(calculo.geometria) &&
                calculo.geometria.length >= 2),

        horarios:
            horarios,

        estadoHorarios:
            horarios ? textoHashPlanificacion(horarios.estado) : "",

        horariosParadas:
            horarios && Array.isArray(horarios.paradas)
                ? horarios.paradas.length
                : 0,

        horaSalidaCalculo:
            horarios && horarios.horaSalidaCalculo !== undefined
                ? horarios.horaSalidaCalculo
                : null,

        horaSalidaPlan:
            plan ? plan.horaSalida : null
    };
}


function validarCalculoPlanParaConfirmar(plan) {

    const analisis =
        analizarCalculosPlanParaConfirmar(plan);


    if (!analisis.calculo) {

        return validacionIncorrectaPlan(
            "CALCULO_PENDIENTE",
            "La ruta no tiene un cálculo OSRM. Recalcula la planificación.",
            analisis
        );
    }


    if (analisis.estado !== "OK") {

        return validacionIncorrectaPlan(
            "CALCULO_ERROR",
            "El cálculo de la ruta no es válido (estado " +
                (analisis.estado || "desconocido") + ").",
            analisis
        );
    }


    if (analisis.cadenaCoincide === null) {

        return validacionIncorrectaPlan(
            "CALCULO_SIN_VERIFICAR",
            "No se puede acreditar que el cálculo corresponda a las paradas actuales.",
            analisis
        );
    }


    if (
        analisis.cadenaCoincide === false ||
        analisis.tramos !== analisis.tramosEsperados
    ) {

        return validacionIncorrectaPlan(
            "CALCULO_OBSOLETO",
            "El cálculo no corresponde a las paradas actuales (orden, altas o bajas). Recalcula la ruta.",
            analisis
        );
    }


    if (analisis.tramoError) {

        return validacionIncorrectaPlan(
            "TRAMO_ERROR",
            "Hay tramos de la ruta con error de cálculo.",
            analisis
        );
    }


    if (
        analisis.geometriaEstado !== "OK" ||
        !analisis.geometriaCompleta
    ) {

        return validacionIncorrectaPlan(
            "GEOMETRIA_INCOMPLETA",
            "Falta el trazado por carretera de la ruta. Recalcula la ruta.",
            analisis
        );
    }


    if (!analisis.horarios) {

        return validacionIncorrectaPlan(
            "HORARIOS_INCOMPLETOS",
            "La ruta no tiene horarios calculados.",
            analisis
        );
    }


    if (analisis.estadoHorarios !== "OK") {

        return validacionIncorrectaPlan(
            "HORARIOS_INCOMPLETOS",
            "Los horarios de la ruta no están completos (estado " +
                (analisis.estadoHorarios || "desconocido") + ").",
            analisis
        );
    }


    if (
        analisis.horariosParadas !== analisis.tramosEsperados - 1
    ) {

        return validacionIncorrectaPlan(
            "HORARIOS_OBSOLETOS",
            "Los horarios no corresponden a las paradas actuales. Recalcula la ruta.",
            analisis
        );
    }


    if (
        analisis.horaSalidaCalculo === null ||
        analisis.horaSalidaCalculo === undefined
    ) {

        return validacionIncorrectaPlan(
            "HORARIOS_SIN_VERIFICAR",
            "No se puede acreditar que los horarios correspondan a la hora de salida actual. Recalcula la ruta.",
            analisis
        );
    }


    if (
        textoHashPlanificacion(analisis.horaSalidaCalculo) !==
        textoHashPlanificacion(analisis.horaSalidaPlan)
    ) {

        return validacionIncorrectaPlan(
            "HORARIOS_OBSOLETOS",
            "La hora de salida cambió después de calcular los horarios. Recalcula la ruta.",
            analisis
        );
    }


    return validacionCorrectaPlan("CALCULO_OK");
}


// ============================================================
// VALIDADOR · AVISOS (D-2)
// ============================================================

function vehiculoDelAvisoPlan(aviso) {

    if (!aviso) {

        return "";
    }


    return textoHashPlanificacion(
        aviso.vehiculo_id ||
        aviso.vehiculo ||
        aviso.id_vehiculo
    );
}


function validarAvisosPlanParaConfirmar(plan, opciones) {

    const avisos =
        opciones && Array.isArray(opciones.avisos)
            ? opciones.avisos
            : (
                typeof obtenerTodosAvisos === "function"
                    ? obtenerTodosAvisos()
                    : []
            );


    const indice = {};


    avisos.forEach(
        function(aviso) {

            const id =
                textoHashPlanificacion(
                    typeof obtenerIdAviso === "function"
                        ? obtenerIdAviso(aviso)
                        : (aviso && (aviso.id_aviso || aviso.id))
                );


            if (id === "") {
                return;
            }


            indice[id] = aviso;
        }
    );


    const paradas =
        plan && Array.isArray(plan.paradas)
            ? plan.paradas
            : [];


    const afectados = [];


    for (let i = 0; i < paradas.length; i++) {

        const parada =
            paradas[i] || {};


        if (
            textoHashPlanificacion(parada.tipo).toUpperCase() !== "AVISO"
        ) {

            continue;
        }


        const avisoId =
            textoHashPlanificacion(parada.avisoId);


        if (avisoId === "") {

            continue;
        }


        const aviso =
            indice[avisoId];


        if (!aviso) {

            afectados.push({
                avisoId: avisoId,
                orden: i + 1,
                motivo: "No se encuentra el aviso asociado.",
                codigo: "AVISO_NO_ENCONTRADO",
                estado: "",
                vehiculoId: ""
            });

            continue;
        }


        const estado =
            typeof normalizarEstado === "function"
                ? normalizarEstado(aviso.estado)
                : textoHashPlanificacion(aviso.estado).toUpperCase();

        const vehiculoId =
            vehiculoDelAvisoPlan(aviso);


        if (estado === "RECOGIDO") {

            afectados.push({
                avisoId: avisoId,
                orden: i + 1,
                motivo: "Aviso ya recogido.",
                codigo: "AVISO_RECOGIDO",
                estado: estado,
                vehiculoId: vehiculoId
            });

            continue;
        }


        if (
            vehiculoId !== "" &&
            String(vehiculoId) !== String(plan.vehiculoId)
        ) {

            afectados.push({
                avisoId: avisoId,
                orden: i + 1,
                motivo: "Aviso reasignado al vehículo " + vehiculoId + ".",
                codigo: "AVISO_REASIGNADO",
                estado: estado,
                vehiculoId: vehiculoId
            });

            continue;
        }


        if (estado !== "ASIGNADO") {

            afectados.push({
                avisoId: avisoId,
                orden: i + 1,
                motivo: "Estado del aviso incompatible con la confirmación.",
                codigo: "AVISO_ESTADO_INCOMPATIBLE",
                estado: estado,
                vehiculoId: vehiculoId
            });
        }
    }


    if (afectados.length > 0) {

        const primero =
            afectados[0];


        return validacionIncorrectaPlan(
            primero.codigo,
            "Hay avisos de la ruta que impiden confirmarla.",
            { total: afectados.length },
            afectados
        );
    }


    return validacionCorrectaPlan();
}


// ============================================================
// VALIDADOR · CONFIRMACIÓN VIGENTE (D-6)
// ============================================================
//
// Compara el hash actual del contenido con el guardado al
// confirmar. NO desconfirma: solo informa (y permite marcar el
// estado con revalidarConfirmacionPlan).
//
// ============================================================

function validarConfirmacionVigentePlan(plan) {

    const hashActual =
        calcularHashPlan(plan);


    const confirmacion =
        plan && plan.confirmacion && typeof plan.confirmacion === "object"
            ? plan.confirmacion
            : null;


    if (
        !confirmacion ||
        confirmacion.estado === "SIN_CONFIRMAR"
    ) {

        return {
            ok: true,
            codigo: "SIN_CONFIRMACION",
            motivo: "",
            estado: "SIN_CONFIRMAR",
            hashActual: hashActual,
            hashGuardado: "",
            coincide: null
        };
    }


    const hashGuardado =
        textoHashPlanificacion(confirmacion.paradasHash);


    if (hashGuardado === "") {

        return {
            ok: false,
            codigo: "CONFIRMACION_INVALIDA",
            motivo: "La confirmación no tiene huella del contenido.",
            estado: "INVALIDA",
            hashActual: hashActual,
            hashGuardado: "",
            coincide: false
        };
    }


    const coincide =
        hashGuardado === hashActual;


    if (!coincide) {

        return {
            ok: false,
            codigo: "CONFIRMACION_INVALIDA",
            motivo: "El contenido de la ruta cambió desde que se confirmó.",
            estado: "INVALIDA",
            hashActual: hashActual,
            hashGuardado: hashGuardado,
            coincide: false
        };
    }


    return {
        ok: true,
        codigo: "CONFIRMADA",
        motivo: "",
        estado: "CONFIRMADA",
        hashActual: hashActual,
        hashGuardado: hashGuardado,
        coincide: true
    };
}


function revalidarConfirmacionPlan(plan) {

    const vigente =
        validarConfirmacionVigentePlan(plan);


    if (
        plan &&
        plan.confirmacion &&
        typeof plan.confirmacion === "object"
    ) {

        plan.confirmacion.hashActual = vigente.hashActual;


        if (vigente.codigo === "CONFIRMACION_INVALIDA") {

            plan.confirmacion.estado = "INVALIDA";

            plan.confirmacion.hashVerificado = true;

        } else if (vigente.codigo === "CONFIRMADA") {

            plan.confirmacion.estado = "CONFIRMADA";

            plan.confirmacion.hashVerificado = true;
        }
    }


    return vigente;
}


// ============================================================
// VALIDACIÓN COMPLETA PREVIA A LA CONFIRMACIÓN
// ============================================================
//
// Devuelve TODOS los bloqueos (no solo el primero) para que la
// interfaz pueda listarlos. No modifica nada.
//
// ============================================================

function validarPlanParaConfirmar(plan, opciones) {

    const errores = [];

    const avisosAfectados = [];


    function acumular(resultado) {

        if (!resultado || resultado.ok === true) {

            return;
        }


        errores.push({
            codigo: resultado.codigo,
            motivo: resultado.motivo,
            detalle: resultado.detalle
        });


        (resultado.avisos || []).forEach(
            function(aviso) {

                avisosAfectados.push(aviso);
            }
        );
    }


    const paradas =
        validarParadasPlanParaConfirmar(plan);

    acumular(paradas);


    if (!plan) {

        return {
            ok: false,
            codigo: "SIN_PLAN",
            errores: errores,
            avisosAfectados: [],
            calculo: null,
            contenido: null,
            confirmacion: null
        };
    }


    const integridad =
        validarIntegridadParadasPlanParaConfirmar(plan);

    acumular(integridad);


    const guardado =
        validarEstadoGuardadoPlanParaConfirmar(plan);

    acumular(guardado);


    const calculo =
        validarCalculoPlanParaConfirmar(plan);

    acumular(calculo);


    const avisos =
        validarAvisosPlanParaConfirmar(plan, opciones);

    acumular(avisos);


    return {

        ok: errores.length === 0,

        codigo: errores.length > 0
            ? errores[0].codigo
            : "OK",

        errores: errores,

        avisosAfectados: avisosAfectados,

        calculo:
            analizarCalculosPlanParaConfirmar(plan),

        contenido:
            capturarContenidoPlanificacion(plan),

        confirmacion:
            validarConfirmacionVigentePlan(plan)
    };
}


// ============================================================
// CONTENIDO QUE DEFINE LA RUTA (D-4 · D-5)
// ============================================================
//
// Separa lo que forma parte del contenido confirmado (paradas,
// ruta diaria y hora de salida) de los datos derivados
// (geometría, distancias, duraciones y horarios), que pueden
// recalcularse sin cambiar la ruta.
//
// ============================================================

function capturarContenidoPlanificacion(plan) {

    return {

        hashParadas:
            calcularHashPlan(plan),

        rutaActiva:
            textoHashPlanificacion(plan && plan.rutaActiva),

        horaSalida:
            textoHashPlanificacion(plan && plan.horaSalida),

        totalParadas:
            plan && Array.isArray(plan.paradas)
                ? plan.paradas.length
                : 0
    };
}


function compararContenidoPlanificacion(antes, plan) {

    const despues =
        capturarContenidoPlanificacion(plan);


    const referencia =
        antes && typeof antes === "object"
            ? antes
            : { hashParadas: "", rutaActiva: "", horaSalida: "" };


    const paradasCambiadas =
        referencia.hashParadas !== despues.hashParadas;

    const rutaCambiada =
        referencia.rutaActiva !== despues.rutaActiva;

    const horaCambiada =
        referencia.horaSalida !== despues.horaSalida;


    const cambios = [];


    if (paradasCambiadas) {
        cambios.push("PARADAS");
    }

    if (rutaCambiada) {
        cambios.push("RUTA");
    }

    if (horaCambiada) {
        cambios.push("HORA");
    }


    return {
        antes: referencia,
        despues: despues,
        paradasCambiadas: paradasCambiadas,
        rutaCambiada: rutaCambiada,
        horaCambiada: horaCambiada,
        cambio:
            cambios.length === 0
                ? "NINGUNO"
                : cambios.length > 1
                    ? "VARIOS"
                    : cambios[0],
        soloDerivados:
            cambios.length === 0
    };
}


/* ============================================================
   VEHÍCULOS
============================================================ */

function obtenerVehiculosDisponibles() {

    const datos =
        obtenerDatosAplicacion();


    const vehiculos =
        Array.isArray(
            datos.VEHICULOS
        )
            ? datos.VEHICULOS
            : [];


    /*
     * BLOQUE 2 · solo activos confirmados. No se interpretan
     * 1/0 ni valores ausentes como activos: un vehículo
     * desconocido queda fuera de la creación de planes nuevos
     * y de los selectores de asignación.
     */
    return vehiculos.filter(
        vehiculo => {

            if (
                typeof clasificarActividadVehiculo !==
                "function"
            ) {

                return false;
            }


            const valorActividad =
                vehiculo.actividad !== undefined
                    ? vehiculo.actividad
                    : vehiculo.activo !== undefined
                        ? vehiculo.activo
                        : vehiculo.ACTIVO;


            return (
                clasificarActividadVehiculo(
                    valorActividad
                ) === "ACTIVO"
            );
        }
    );
}


function obtenerIdVehiculo(
    vehiculo
) {

    if (!vehiculo) {
        return null;
    }


    return (
        vehiculo.id_vehiculo ||
        vehiculo.vehiculo_id ||
        vehiculo.id ||
        vehiculo.ID_VEHICULO ||
        vehiculo.VEHICULO_ID ||
        vehiculo.VEHICULO ||
        null
    );
}


function obtenerNombreVehiculo(
    vehiculoId
) {

    const vehiculo =
        planificacionDia[
            vehiculoId
        ]?.vehiculo ||
        obtenerVehiculosDisponibles()
            .find(
                v =>
                    String(
                        obtenerIdVehiculo(
                            v
                        )
                    ) ===
                    String(
                        vehiculoId
                    )
            );


    if (!vehiculo) {
        return String(
            vehiculoId
        );
    }


    return (
        vehiculo.nombre ||
        vehiculo.nombre_vehiculo ||
        vehiculo.vehiculo ||
        vehiculoId
    );
}


function crearOpcionesVehiculosAsignacion(
    seleccionado
) {

    const vehiculos =
        obtenerVehiculosDisponibles();


    return `

        <option value="">
            Seleccionar...
        </option>

        ${
            vehiculos
                .map(
                    vehiculo => {

                        const id =
                            obtenerIdVehiculo(
                                vehiculo
                            );


                        const nombre =
                            vehiculo.nombre ||
                            vehiculo.nombre_vehiculo ||
                            vehiculo.vehiculo ||
                            id;


                        const selected =
                            String(id) ===
                            String(seleccionado)
                                ? " selected"
                                : "";


                        return `

                            <option
                                value="${escaparHTML(
                                    String(id)
                                )}"
                                ${selected}
                            >
                                ${escaparHTML(
                                    String(nombre)
                                )}
                            </option>

                        `;
                    }
                )
                .join("")
        }

    `;
}


/* ============================================================
   RUTAS
============================================================ */

function obtenerRutasDisponibles() {

    const datos =
        obtenerDatosAplicacion();


    return Array.isArray(
        datos.RUTAS
    )
        ? datos.RUTAS
        : [];
}


function obtenerIdRutaCatalogo(
    ruta
) {

    if (
        !ruta ||
        typeof ruta !== "object"
    ) {

        return "";
    }


    const id =
        ruta.id_ruta ||
        ruta.ruta_id ||
        ruta.id ||
        ruta.RUTA_ID;


    return (
        id === null ||
        id === undefined
    )
        ? ""
        : String(id);
}


function buscarRutaEnCatalogo(
    rutaId
) {

    if (
        rutaId === null ||
        rutaId === undefined ||
        String(rutaId) === ""
    ) {

        return null;
    }


    return (
        obtenerRutasDisponibles()
            .find(
                ruta => {

                    return (
                        obtenerIdRutaCatalogo(
                            ruta
                        ) ===
                        String(rutaId)
                    );
                }
            ) ||
        null
    );
}


/*
 * BLOQUE 4 · estado de la ruta del plan.
 *
 * Un catálogo vacío se considera "todavía no disponible":
 * no se concluye que una ruta guardada sea inválida.
 */
function obtenerEstadoRutaPlan(
    rutaId
) {

    if (
        rutaId === null ||
        rutaId === undefined ||
        String(rutaId) === ""
    ) {

        return "SIN_RUTA";
    }


    if (
        !obtenerRutasDisponibles().length
    ) {

        return "CATALOGO_NO_CARGADO";
    }


    return buscarRutaEnCatalogo(
        rutaId
    )
        ? "VALIDA"
        : "NO_DISPONIBLE";
}


/*
 * BLOQUE 11 · ruta diaria válida para guardar.
 *
 * La ruta del plan es la fuente principal. Solo si está vacía se
 * consulta ASIGNACIONES_RUTA (la ruta habitual NUNCA se usa como
 * sustituto). Si hay más de una asignación activa no se elige una
 * al azar: se informa de la ambigüedad y se pide selección explícita.
 */
function obtenerAsignacionesRutaVehiculo(vehiculoId) {

    const datos =
        obtenerDatosAplicacion();


    const asignaciones =
        Array.isArray(
            datos.ASIGNACIONES_RUTA
        )
            ? datos.ASIGNACIONES_RUTA
            : [];


    return asignaciones.filter(
        function(asignacion) {

            return (
                asignacion &&
                String(
                    asignacion.vehiculo_id ||
                    ""
                ).trim() ===
                    String(vehiculoId) &&
                asignacion.activa === true &&
                String(
                    asignacion.ruta_id ||
                    ""
                ).trim() !== ""
            );
        }
    );
}


function resolverRutaDiariaPlan(plan) {

    const rutaActiva =
        plan &&
        plan.rutaActiva !== null &&
        plan.rutaActiva !== undefined
            ? String(plan.rutaActiva).trim()
            : "";


    const catalogo =
        obtenerRutasDisponibles();


    function validarEnCatalogo(ruta) {

        if (
            catalogo.length > 0 &&
            !buscarRutaEnCatalogo(ruta)
        ) {

            return {
                ok: false,
                motivo: "RUTA_NO_CATALOGO",
                error:
                    "La ruta diaria \"" + ruta + "\" no existe " +
                    "en el catálogo de rutas."
            };
        }


        return {
            ok: true,
            ruta: ruta
        };
    }


    if (rutaActiva !== "") {

        const validacion =
            validarEnCatalogo(
                rutaActiva
            );


        if (!validacion.ok) {
            return validacion;
        }


        return {
            ok: true,
            ruta: rutaActiva,
            desdeAsignacion: false
        };
    }


    const asignaciones =
        obtenerAsignacionesRutaVehiculo(
            plan ? plan.vehiculoId : ""
        );


    const rutas =
        Array.from(
            new Set(
                asignaciones.map(
                    function(asignacion) {
                        return String(
                            asignacion.ruta_id
                        ).trim();
                    }
                )
            )
        );


    if (rutas.length === 0) {

        return {
            ok: false,
            motivo: "SIN_RUTA",
            error:
                "No hay una ruta diaria activa asignada al " +
                "vehículo. Selecciona una ruta en la planificación " +
                "antes de guardar."
        };
    }


    if (rutas.length > 1) {

        return {
            ok: false,
            motivo: "RUTA_AMBIGUA",
            error:
                "El vehículo tiene varias rutas diarias activas (" +
                rutas.join(", ") +
                "). Selecciona una ruta en la planificación antes " +
                "de guardar."
        };
    }


    const validacion =
        validarEnCatalogo(
            rutas[0]
        );


    if (!validacion.ok) {
        return validacion;
    }


    return {
        ok: true,
        ruta: rutas[0],
        desdeAsignacion: true
    };
}


function validarPlanParaGuardado(plan, opciones) {

    if (
        !plan ||
        typeof plan !== "object"
    ) {

        return {
            ok: false,
            motivo: "SIN_PLAN",
            error: "No se ha encontrado la planificación."
        };
    }


    const resolucionRuta =
        resolverRutaDiariaPlan(
            plan
        );


    if (!resolucionRuta.ok) {
        return resolucionRuta;
    }


    const horaSalida =
        plan.horaSalida === null ||
        plan.horaSalida === undefined
            ? ""
            : String(plan.horaSalida);


    if (
        !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(
            horaSalida
        )
    ) {

        return {
            ok: false,
            motivo: "HORA_INVALIDA",
            error:
                "La hora de salida \"" + horaSalida + "\" no tiene " +
                "el formato HH:MM que exige el servidor (por " +
                "ejemplo 08:00)."
        };
    }


    if (
        opciones &&
        opciones.aplicarRutaAsignada === true &&
        resolucionRuta.desdeAsignacion === true
    ) {

        plan.rutaActiva =
            resolucionRuta.ruta;
    }


    return {
        ok: true,
        ruta:
            resolucionRuta.ruta,
        horaSalida:
            horaSalida,
        rutaDesdeAsignacion:
            resolucionRuta.desdeAsignacion === true
    };
}


function obtenerTextoRutaPlan(
    rutaId
) {

    const estado =
        obtenerEstadoRutaPlan(
            rutaId
        );


    if (
        estado === "SIN_RUTA"
    ) {

        return "Sin ruta";
    }


    if (
        estado === "NO_DISPONIBLE"
    ) {

        return (
            "Ruta no disponible (" +
            String(rutaId) +
            ")"
        );
    }


    if (
        estado === "CATALOGO_NO_CARGADO"
    ) {

        return (
            "Ruta " +
            String(rutaId) +
            " (catálogo no disponible)"
        );
    }


    return obtenerNombreRuta(
        rutaId
    );
}


function obtenerNombreRuta(
    rutaId
) {

    if (!rutaId) {
        return "Sin ruta";
    }


    const ruta =
        obtenerRutasDisponibles()
            .find(
                r => {

                    const id =
                        r.id_ruta ||
                        r.ruta_id ||
                        r.id ||
                        r.RUTA_ID;


                    return (
                        String(id) ===
                        String(rutaId)
                    );
                }
            );


    if (!ruta) {

        const texto =
            String(
                rutaId
            ).toUpperCase();


        const nombres = {

            R1:
                "Norte",

            R2:
                "Interior",

            R3:
                "Sur"
        };


        return (
            nombres[
                texto
            ] ||
            String(
                rutaId
            )
        );
    }


    return (
        ruta.nombre ||
        ruta.nombre_ruta ||
        ruta.descripcion ||
        rutaId
    );
}


function obtenerColorRuta(
    rutaId
) {

    const id =
        String(
            rutaId ||
            ""
        ).toUpperCase();


    if (
        id === "R1"
    ) {
        return "#1976D2";
    }


    if (
        id === "R2"
    ) {
        return "#388E3C";
    }


    if (
        id === "R3"
    ) {
        return "#F57C00";
    }


    return "#467886";
}


function renderizarLeyendaRutas() {

    const contenedor =
        document.getElementById(
            "leyenda-rutas"
        );


    if (!contenedor) {
        return;
    }


    const rutas =
        obtenerRutasDisponibles();


    if (!rutas.length) {

        contenedor.innerHTML = `

            <div class="sin-rutas">
                No hay rutas configuradas.
            </div>

        `;

        return;
    }


    /* ============================================================
       FASE 2 · CASILLA INDIVIDUAL POR RUTA

       La fuente de verdad de la visibilidad es el `checked` de
       cada casilla. Si una casilla ya existía desmarcada, se
       respeta al volver a pintar la leyenda (no se vuelve a
       marcar sola). La primera vez arrancan todas marcadas.

       Estado actual (Fase 3): cada casilla genera su listener
       `change`, que llama a `dibujarRutas()`; y `dibujarRutas()`
       filtra las rutas según el `checked` de cada checkbox. Por
       tanto, marcar o desmarcar una casilla ya oculta o muestra
       su ruta en el mapa.
    ============================================================ */

    const casillasPrevias = {};


    rutas.forEach(
        ruta => {

            const idPrevia =
                ruta.id_ruta ||
                ruta.ruta_id ||
                ruta.id ||
                ruta.RUTA_ID;


            const clavePrevia =
                "capa-ruta-" +
                String(
                    idPrevia
                ).toUpperCase();


            const elementoPrevio =
                document.getElementById(
                    clavePrevia
                );


            if (elementoPrevio) {

                casillasPrevias[clavePrevia] =
                    elementoPrevio.checked;
            }
        }
    );


    contenedor.innerHTML =
        rutas
            .map(
                ruta => {

                    const id =
                        ruta.id_ruta ||
                        ruta.ruta_id ||
                        ruta.id ||
                        ruta.RUTA_ID;


                    const nombre =
                        ruta.nombre ||
                        ruta.nombre_ruta ||
                        ruta.descripcion ||
                        obtenerNombreRuta(
                            id
                        );


                    const color =
                        obtenerColorRuta(
                            id
                        );


                    const idCasilla =
                        "capa-ruta-" +
                        String(
                            id
                        ).toUpperCase();


                    const marcada =
                        casillasPrevias[idCasilla] !==
                        false;


                    return `

                        <label
                            class="item-leyenda-ruta"
                            for="${escaparHTML(
                                idCasilla
                            )}"
                        >

                            <input
                                type="checkbox"
                                id="${escaparHTML(
                                    idCasilla
                                )}"
                                name="${escaparHTML(
                                    idCasilla
                                )}"
                                ${marcada ? "checked" : ""}
                            >

                            <span
                                class="color-leyenda-ruta"
                                style="background:${color}"
                            ></span>

                            <span>
                                ${escaparHTML(
                                    String(
                                        nombre
                                    )
                                )}
                            </span>

                        </label>

                    `;
                }
            )
            .join("");
    /* ============================================================
       FASE 3 · VISIBILIDAD INDIVIDUAL DE RUTAS

       Cada casilla controla directamente la visibilidad de su
       ruta. Al cambiar una casilla se redibuja el conjunto de
       rutas respetando los estados checked.
    ============================================================ */

    rutas.forEach(
        ruta => {

            const id =
                ruta.id_ruta ||
                ruta.ruta_id ||
                ruta.id ||
                ruta.RUTA_ID;


            const idCasilla =
                "capa-ruta-" +
                String(
                    id
                ).toUpperCase();


            const casilla =
                document.getElementById(
                    idCasilla
                );


            if (!casilla) {
                return;
            }


            casilla.addEventListener(
                "change",
                function () {

                    if (
                        typeof dibujarRutas ===
                        "function"
                    ) {
                        dibujarRutas();
                    }

                }
            );
        }
    );
}


/* ============================================================
   SELECCIÓN DE VEHÍCULO
============================================================ */

function seleccionarVehiculoPlanInicial() {

    const ids =
        Object.keys(
            planificacionDia
        );


    if (!ids.length) {

        vehiculoPlanSeleccionado =
            null;

        return;
    }


    if (
        vehiculoPlanSeleccionado &&
        planificacionDia[
            vehiculoPlanSeleccionado
        ]
    ) {
        return;
    }


    vehiculoPlanSeleccionado =
        ids[0];
}


function seleccionarVehiculoPlan(
    vehiculoId
) {

    if (
        !planificacionDia[
            vehiculoId
        ]
    ) {
        return;
    }


    vehiculoPlanSeleccionado =
        vehiculoId;


    renderizarPlanificacion();


    /*
     * BLOQUE 7 · al cambiar de vehículo se retira el recorrido
     * calculado del anterior y se dibuja solo el del nuevo.
     */
    if (
        typeof dibujarRutas ===
        "function"
    ) {
        dibujarRutas();
    }
}


function obtenerPlanSeleccionado() {

    if (
        !vehiculoPlanSeleccionado
    ) {
        return null;
    }


    return (
        planificacionDia[
            vehiculoPlanSeleccionado
        ] ||
        null
    );
}


/*
 * BLOQUE 7 · refresco único del mapa tras cargar, sustituir o
 * borrar la planificación. Las funciones de mapa pueden no estar
 * cargadas en pruebas o en otros contextos: se comprueban.
 */
function refrescarMapaPlanificacion() {

    if (
        typeof dibujarRutas ===
        "function"
    ) {
        dibujarRutas();
    }


    if (
        typeof dibujarVehiculos ===
        "function"
    ) {
        dibujarVehiculos();
    }
}


/* ============================================================
   GEOMETRÍA OSRM · NORMALIZACIÓN
============================================================ */

/*
 * BLOQUE 7 · La geometría es la única fuente válida para pintar
 * el recorrido real. Nunca se sustituye por una línea recta
 * entre origen y destino.
 */

function normalizarPuntoGeometriaOSRM(punto) {

    if (Array.isArray(punto)) {

        const lng =
            Number(punto[0]);

        const lat =
            Number(punto[1]);


        if (
            !Number.isFinite(lat) ||
            !Number.isFinite(lng) ||
            lat < -90 ||
            lat > 90 ||
            lng < -180 ||
            lng > 180
        ) {
            return null;
        }


        return [lat, lng];
    }


    if (
        punto &&
        typeof punto === "object"
    ) {

        const lat =
            Number(punto.lat);

        const lng =
            Number(punto.lng);


        if (
            !Number.isFinite(lat) ||
            !Number.isFinite(lng) ||
            lat < -90 ||
            lat > 90 ||
            lng < -180 ||
            lng > 180
        ) {
            return null;
        }


        return [lat, lng];
    }


    return null;
}


function decodificarPolilineaOSRM(texto, precision) {

    if (
        typeof texto !== "string" ||
        texto.length === 0
    ) {
        return [];
    }


    const factor =
        Math.pow(
            10,
            precision || 5
        );

    let indice = 0;
    let lat = 0;
    let lng = 0;

    const coordenadas = [];


    while (indice < texto.length) {

        let cambioLat = 0;
        let desplazamiento = 0;
        let byte = 0;


        do {

            if (indice >= texto.length) {
                return [];
            }


            byte =
                texto.charCodeAt(
                    indice++
                ) - 63;


            cambioLat |=
                (byte & 0x1f) <<
                desplazamiento;


            desplazamiento += 5;

        } while (byte >= 0x20);


        let cambioLng = 0;
        let desplazamientoLng = 0;


        do {

            if (indice >= texto.length) {
                return [];
            }


            byte =
                texto.charCodeAt(
                    indice++
                ) - 63;


            cambioLng |=
                (byte & 0x1f) <<
                desplazamientoLng;


            desplazamientoLng += 5;

        } while (byte >= 0x20);


        lat +=
            (cambioLat & 1)
                ? ~(cambioLat >> 1)
                : (cambioLat >> 1);


        lng +=
            (cambioLng & 1)
                ? ~(cambioLng >> 1)
                : (cambioLng >> 1);


        coordenadas.push(
            [
                lat / factor,
                lng / factor
            ]
        );
    }


    return coordenadas;
}


function errorExtremosGeometriaOSRM(
    coordenadas,
    origen,
    destino
) {

    if (
        !Array.isArray(coordenadas) ||
        coordenadas.length < 2 ||
        !origen ||
        !destino
    ) {
        return Infinity;
    }


    const latOrigen =
        Number(origen.lat);

    const lngOrigen =
        Number(origen.lng);

    const latDestino =
        Number(destino.lat);

    const lngDestino =
        Number(destino.lng);


    if (
        !Number.isFinite(latOrigen) ||
        !Number.isFinite(lngOrigen) ||
        !Number.isFinite(latDestino) ||
        !Number.isFinite(lngDestino)
    ) {
        return Infinity;
    }


    const primera =
        coordenadas[0];

    const ultima =
        coordenadas[
            coordenadas.length - 1
        ];


    const diferenciaLatOrigen =
        primera[0] - latOrigen;

    const diferenciaLngOrigen =
        primera[1] - lngOrigen;

    const diferenciaLatDestino =
        ultima[0] - latDestino;

    const diferenciaLngDestino =
        ultima[1] - lngDestino;


    return (
        diferenciaLatOrigen *
            diferenciaLatOrigen +
        diferenciaLngOrigen *
            diferenciaLngOrigen +
        diferenciaLatDestino *
            diferenciaLatDestino +
        diferenciaLngDestino *
            diferenciaLngDestino
    );
}


function geometriaValidaOSRM(coordenadas) {

    if (
        !Array.isArray(coordenadas) ||
        coordenadas.length < 2
    ) {
        return false;
    }


    for (
        let indice = 0;
        indice < coordenadas.length;
        indice++
    ) {

        const punto =
            coordenadas[indice];


        if (!Array.isArray(punto)) {
            return false;
        }


        const lat =
            Number(punto[0]);

        const lng =
            Number(punto[1]);


        if (
            !Number.isFinite(lat) ||
            !Number.isFinite(lng) ||
            lat < -90 ||
            lat > 90 ||
            lng < -180 ||
            lng > 180
        ) {
            return false;
        }
    }


    return true;
}


function extraerCoordenadasGeometriaOSRM(
    ruta,
    origen,
    destino
) {

    if (
        !ruta ||
        typeof ruta !== "object"
    ) {
        return [];
    }


    if (
        typeof ruta.geometry === "string"
    ) {

        const precisionCinco =
            decodificarPolilineaOSRM(
                ruta.geometry,
                5
            );

        const precisionSeis =
            decodificarPolilineaOSRM(
                ruta.geometry,
                6
            );


        const cincoValida =
            geometriaValidaOSRM(
                precisionCinco
            );

        const seisValida =
            geometriaValidaOSRM(
                precisionSeis
            );


        if (cincoValida && seisValida) {

            /*
             * Una polilínea puede decodificar en ambos formatos.
             * Se elige la que acerca más sus extremos al origen y
             * destino solicitados; nunca se inventa el trazado.
             */
            const errorCinco =
                errorExtremosGeometriaOSRM(
                    precisionCinco,
                    origen,
                    destino
                );

            const errorSeis =
                errorExtremosGeometriaOSRM(
                    precisionSeis,
                    origen,
                    destino
                );


            return errorSeis < errorCinco
                ? precisionSeis
                : precisionCinco;
        }


        if (cincoValida) {
            return precisionCinco;
        }


        return seisValida
            ? precisionSeis
            : [];
    }


    let fuente = null;


    if (
        ruta.geometry &&
        typeof ruta.geometry === "object"
    ) {

        if (
            Array.isArray(
                ruta.geometry.coordinates
            )
        ) {
            fuente =
                ruta.geometry.coordinates;
        } else if (
            Array.isArray(
                ruta.geometry
            )
        ) {
            fuente =
                ruta.geometry;
        }
    } else if (
        Array.isArray(
            ruta.geometry
        )
    ) {
        fuente =
            ruta.geometry;
    } else if (
        Array.isArray(
            ruta.coordinates
        )
    ) {
        fuente =
            ruta.coordinates;
    }


    if (!fuente) {
        return [];
    }


    const normalizadas = [];


    for (
        let indice = 0;
        indice < fuente.length;
        indice++
    ) {

        const punto =
            normalizarPuntoGeometriaOSRM(
                fuente[indice]
            );


        if (!punto) {
            return [];
        }


        normalizadas.push(
            punto
        );
    }


    return normalizadas.length >= 2
        ? normalizadas
        : [];
}


function unirCoordenadasGeometriaOSRM(tramos) {

    if (!Array.isArray(tramos)) {
        return [];
    }


    const coordenadas = [];


    for (
        let indiceTramo = 0;
        indiceTramo < tramos.length;
        indiceTramo++
    ) {

        const tramo =
            tramos[indiceTramo];

        const tramoCoordenadas =
            tramo &&
            Array.isArray(tramo.coordenadas)
                ? tramo.coordenadas
                : [];


        if (tramoCoordenadas.length < 2) {
            return [];
        }


        let inicio = 0;


        if (coordenadas.length > 0) {

            const ultima =
                coordenadas[
                    coordenadas.length - 1
                ];

            const primera =
                tramoCoordenadas[0];


            if (
                ultima[0] === primera[0] &&
                ultima[1] === primera[1]
            ) {
                inicio = 1;
            }
        }


        for (
            let indicePunto = inicio;
            indicePunto < tramoCoordenadas.length;
            indicePunto++
        ) {

            coordenadas.push(
                tramoCoordenadas[indicePunto]
            );
        }
    }


    return coordenadas.length >= 2
        ? coordenadas
        : [];
}


/* ============================================================
   CÁLCULO DE RUTAS REALES CON OSRM
============================================================ */

async function calcularRutasRealesVehiculo(
    vehiculoId,
    versionLocal,
    opciones
) {
    const plan = planificacionDia[vehiculoId];

    if (!plan) {
        return null;
    }

    const configuracion =
        opciones && typeof opciones === "object"
            ? opciones
            : {};

    const signal = configuracion.signal || null;
    const paradas = plan.paradas || [];

    const origenCRF = obtenerPuntoCRF('salida');

    const tramos = [];
    let estadoGeneral = "OK";

    const puntos = [
        origenCRF,
        ...paradas.map(
            parada => ({
                lat: obtenerLat(parada),
                lng: obtenerLng(parada)
            })
        ),
        origenCRF
    ];

    for (let i = 0; i < puntos.length - 1; i++) {
        /*
         * A-1.3a · antes de cada tramo se comprueba la cancelación
         * y la vigencia de la versión. Una cancelación detiene el
         * bucle sin lanzar los tramos restantes.
         */
        if (signal && signal.aborted === true) {
            return {
                estado: "CANCELADO",
                cancelado: true,
                descartado: false,
                tramos: tramos
            };
        }

        if (!versionVigente(vehiculoId, versionLocal)) {
            return {
                estado: "DESCARTADO",
                descartado: true,
                tramos: tramos
            };
        }

        const origen = puntos[i];
        const destino = puntos[i + 1];

        const tramo = {
            origen: {
                lat: origen.lat,
                lng: origen.lng
            },
            destino: {
                lat: destino.lat,
                lng: destino.lng
            },
            estado: "OK",
            distanciaMetros: null,
            duracionSegundos: null
        };

        try {
            const resultado = await obtenerRutaOSRM(
                origen,
                destino,
                signal ? { signal } : undefined
            );

            tramo.distanciaMetros = Number(resultado.distanciaMetros);
            tramo.duracionSegundos = Number(resultado.duracionSegundos);

            const geometriaTramo = extraerCoordenadasGeometriaOSRM(
                resultado.ruta,
                origen,
                destino
            );

            if (geometriaTramo.length >= 2) {
                tramo.coordenadas = geometriaTramo;
                tramo.geometriaEstado = "OK";
            } else {
                tramo.geometriaEstado = "SIN_GEOMETRIA";
            }
        } catch (error) {
            /*
             * A-1.3a · una cancelación no es un fallo de OSRM: no se
             * marca el tramo como ERROR ni se establece ERROR_PARCIAL,
             * y no se escribe ninguna geometría.
             */
            if (
                esCancelacionOSRM(error) ||
                (signal && signal.aborted === true)
            ) {
                return {
                    estado: "CANCELADO",
                    cancelado: true,
                    descartado: false,
                    tramos: tramos
                };
            }

            tramo.estado = "ERROR";
            tramo.geometriaEstado = "ERROR";
            tramo.error =
                error && error.message
                    ? error.message
                    : "Error calculando tramo OSRM.";

            estadoGeneral = "ERROR_PARCIAL";

            console.warn("OSRM: fallo en tramo", i, error);
        }

        tramos.push(tramo);
    }

    /*
     * A-1.3a · si la cancelación llega tras el último tramo,
     * tampoco se publica la geometría nueva.
     */
    if (signal && signal.aborted === true) {
        return {
            estado: "CANCELADO",
            cancelado: true,
            descartado: false,
            tramos: tramos
        };
    }

    /*
     * FASE B · Si durante los tramos OSRM empezó un recálculo más
     * reciente, esta respuesta es antigua: termina sin escribir
     * en planificacionDia.
     */
    if (!versionVigente(vehiculoId, versionLocal)) {
        return {
            estado: "DESCARTADO",
            descartado: true,
            tramos: tramos
        };
    }

    /*
     * BLOQUE 7 · Solo se publica una geometría completa cuando
     * todos los tramos tienen coordenadas válidas. Si falta un
     * tramo, no se dibuja un recorrido parcial ni una línea recta.
     */
    /*
     * A-4 · distancia total de la ruta: suma de los tramos
     * OSRM válidos. Un tramo en ERROR no aporta distancia.
     */
    const distanciaTotalMetros =
        tramos.reduce(
            (total, tramo) => {
                if (
                    !tramo ||
                    tramo.estado !== "OK"
                ) {
                    return total;
                }

                const distancia =
                    Number(
                        tramo.distanciaMetros
                    );

                if (
                    !Number.isFinite(distancia) ||
                    distancia < 0
                ) {
                    return total;
                }

                return total + distancia;
            },
            0
        );

    const geometria = unirCoordenadasGeometriaOSRM(tramos);

    const geometriaEstado =
        estadoGeneral === "OK" && geometria.length >= 2
            ? "OK"
            : "SIN_GEOMETRIA";

    plan.calculosRuta = {
        estado: estadoGeneral,
        origenCRF: {
            lat: origenCRF.lat,
            lng: origenCRF.lng
        },
        tramos: tramos,
        geometria: geometria,
        geometriaEstado: geometriaEstado,
        distanciaTotalMetros: distanciaTotalMetros
    };

    return plan.calculosRuta;
}

if (typeof window !== "undefined") {
    window.calcularRutasRealesVehiculo = calcularRutasRealesVehiculo;
}

if (typeof globalThis !== "undefined") {
    globalThis.calcularRutasRealesVehiculo = calcularRutasRealesVehiculo;
}


/* ============================================================
   CÁLCULO DE HORARIOS INTERNOS DE PLANIFICACIÓN
============================================================ */

function calcularTiemposPlanificacionVehiculo(
    vehiculoId,
    versionLocal
) {

    const plan =
        planificacionDia[
            vehiculoId
        ];

    if (!plan) {
        return null;
    }

    const tramos =
        plan.calculosRuta &&
        Array.isArray(
            plan.calculosRuta.tramos
        )
            ? plan.calculosRuta.tramos
            : [];

    const paradas =
        Array.isArray(
            plan.paradas
        )
            ? plan.paradas
            : [];

    const duracionRecogidaSegundos = 420;

    function parseHoraHHMM(
        valor
    ) {

        if (
            typeof valor !== "string" ||
            !valor.includes(":")
        ) {
            return 0;
        }

        const partes =
            valor.split(":");

        const horas =
            Number(partes[0]) || 0;

        const minutos =
            Number(partes[1]) || 0;

        return (
            horas * 3600 +
            minutos * 60
        );
    }

    function formatearHoraHHMM(
        segundos
    ) {

        const total =
            Math.max(
                0,
                Math.round(
                    segundos
                )
            );

        const horas =
            String(
                Math.floor(
                    total / 3600
                )
            ).padStart(2, "0");

        const minutos =
            String(
                Math.floor(
                    (total % 3600) / 60
                )
            ).padStart(2, "0");

        return horas + ":" + minutos;
    }

    if (
        !plan.calculosRuta ||
        plan.calculosRuta.estado !== "OK" ||
        tramos.length !== paradas.length + 1
    ) {

        const error =
            "OSRM no disponible para calcular horarios internos de la planificación.";

        console.warn(
            error,
            {
                vehiculoId:
                    vehiculoId,
                tramos:
                    tramos.length,
                paradas:
                    paradas.length
            }
        );

        plan.calculosTemporales = {
            estado: "ERROR",
            error: error,
            paradas: [],
            tiempoTotalConduccionSegundos: 0,
            tiempoTotalRecogidasSegundos: 0,
            tiempoTotalEstimadoSegundos: 0,
            horaRegresoEstimada: null,
            distanciaTotalMetros: null
        };

        return plan.calculosTemporales;
    }

    const hayTramoError =
        tramos.some(
            tramo =>
                !tramo ||
                tramo.estado !== "OK"
        );

    if (hayTramoError) {

        const error =
            "Hay tramos de OSRM con estado no válido para calcular horarios internos.";

        console.warn(
            error,
            {
                vehiculoId:
                    vehiculoId,
                tramos: tramos
            }
        );

        plan.calculosTemporales = {
            estado: "ERROR",
            error: error,
            paradas: [],
            tiempoTotalConduccionSegundos: 0,
            tiempoTotalRecogidasSegundos: 0,
            tiempoTotalEstimadoSegundos: 0,
            horaRegresoEstimada: null,
            distanciaTotalMetros: null
        };

        return plan.calculosTemporales;
    }

    const horaSalidaSegundos =
        parseHoraHHMM(
            plan.horaSalida
        );

    let tiempoConduccionAcumulado = 0;
    let tiempoRecogidasAcumulado = 0;
    let horaActualSegundos =
        horaSalidaSegundos;

    const calculosParadas = [];

    for (let i = 0; i < paradas.length; i++) {

        const tramoActual =
            tramos[i];

        const tramoDuracion =
            Number(
                tramoActual &&
                tramoActual.duracionSegundos
            ) || 0;

        const tramoDistancia =
            Number(
                tramoActual &&
                tramoActual.distanciaMetros
            ) || 0;

        const horaLlegadaSegundos =
            horaActualSegundos +
            tramoDuracion;

        const horaSalidaParadaSegundos =
            horaLlegadaSegundos +
            duracionRecogidaSegundos;

        calculosParadas.push({
            paradaId:
                paradas[i].id ||
                paradas[i].avisoId ||
                paradas[i].puntoId ||
                String(i + 1),
            horaLlegada:
                formatearHoraHHMM(
                    horaLlegadaSegundos
                ),
            horaSalida:
                formatearHoraHHMM(
                    horaSalidaParadaSegundos
                ),
            duracionRecogidaSegundos:
                duracionRecogidaSegundos,
            duracionConduccionHastaParadaSegundos:
                tramoDuracion +
                tiempoConduccionAcumulado,
            distanciaHastaParadaMetros:
                tramoDistancia +
                (i === 0 ? 0 : calculosParadas[i - 1].distanciaHastaParadaMetros)
        });

        tiempoConduccionAcumulado +=
            tramoDuracion;

        tiempoRecogidasAcumulado +=
            duracionRecogidaSegundos;

        horaActualSegundos =
            horaSalidaParadaSegundos;
    }

    const ultimoTramo =
        tramos[paradas.length];

    const duracionRegreso =
        ultimoTramo &&
        Number(
            ultimoTramo.duracionSegundos
        )
            ? Number(
                ultimoTramo.duracionSegundos
            )
            : 0;

    /*
     * A-4 · distancia total de la ruta: suma de los tramos
     * OSRM válidos. Un tramo en ERROR no aporta distancia.
     */
    const distanciaTotalMetros =
        tramos.reduce(
            (total, tramo) => {
                if (
                    !tramo ||
                    tramo.estado !== "OK"
                ) {
                    return total;
                }

                const distancia =
                    Number(
                        tramo.distanciaMetros
                    );

                if (
                    !Number.isFinite(distancia) ||
                    distancia < 0
                ) {
                    return total;
                }

                return total + distancia;
            },
            0
        );

    const tiempoTotalConduccionSegundos =
        tramos.reduce(
            (total, tramo) => {
                if (
                    !tramo ||
                    !Number.isFinite(
                        Number(
                            tramo.duracionSegundos
                        )
                    )
                ) {
                    return total;
                }

                return total + Number(tramo.duracionSegundos);
            },
            0
        );

    const tiempoTotalRecogidasSegundos =
        paradas.length *
        duracionRecogidaSegundos;

    const tiempoTotalEstimadoSegundos =
        tiempoTotalConduccionSegundos +
        tiempoTotalRecogidasSegundos;

    const horaRegresoEstimadaSegundos =
        horaSalidaSegundos +
        tiempoTotalEstimadoSegundos;

    /*
     * FASE B · Si empezó un recálculo más reciente mientras se
     * calculaba la ruta, estos tiempos son antiguos: no se
     * escriben en planificacionDia.
     */
    if (
        !versionVigente(
            vehiculoId,
            versionLocal
        )
    ) {
        return {
            estado: "DESCARTADO",
            descartado: true,
            paradas: [],
            tiempoTotalConduccionSegundos: 0,
            tiempoTotalRecogidasSegundos: 0,
            tiempoTotalEstimadoSegundos: 0,
            horaRegresoEstimada: null,
            distanciaTotalMetros: null
        };
    }


    plan.calculosTemporales = {
        /*
         * A-4 · distancia total de la ruta calculada.
         */
        distanciaTotalMetros:
            distanciaTotalMetros,

        estado: "OK",

        /*
         * B3 · Hora de salida con la que se calcularon los
         * horarios. Permite detectar horarios obsoletos cuando
         * la salida cambia, sin tocar las paradas (D-5).
         */
        horaSalidaCalculo:
            plan.horaSalida,

        paradas: calculosParadas,
        tiempoTotalConduccionSegundos:
            tiempoTotalConduccionSegundos,
        tiempoTotalRecogidasSegundos:
            tiempoTotalRecogidasSegundos,
        tiempoTotalEstimadoSegundos:
            tiempoTotalEstimadoSegundos,
        horaRegresoEstimada:
            formatearHoraHHMM(
                horaRegresoEstimadaSegundos
            )
    };

    plan.horaRegresoEstimada =
        plan.calculosTemporales.horaRegresoEstimada;

    return plan.calculosTemporales;
}

if (typeof window !== "undefined") {
    window.calcularTiemposPlanificacionVehiculo = calcularTiemposPlanificacionVehiculo;
}

if (typeof globalThis !== "undefined") {
    globalThis.calcularTiemposPlanificacionVehiculo = calcularTiemposPlanificacionVehiculo;
}


/* ============================================================
   COORDINACIÓN DE FASES DE CÁLCULO
============================================================ */

async function recalcularPlanificacionVehiculo(
    vehiculoId,
    versionLocal,
    opciones
) {
    /*
     * BLOQUE 8 · identidad del plan al iniciar el cálculo. Si una
     * recarga de día reconstruye el plan mientras OSRM responde,
     * la fase de tiempos no puede escribir sobre el plan nuevo
     * usando los tramos del plan anterior.
     */
    const planInicial = planificacionDia[vehiculoId] || null;

    try {
        const resultadoRuta = await calcularRutasRealesVehiculo(
            vehiculoId,
            versionLocal,
            opciones
        );

        /*
         * A-1.3a · una cancelación no es un error: se devuelve tal
         * cual, sin calcular horarios ni tocar la geometría.
         */
        if (resultadoRuta && resultadoRuta.cancelado === true) {
            return resultadoRuta;
        }

        if (resultadoRuta && resultadoRuta.descartado === true) {
            return resultadoRuta;
        }

        if (
            !planInicial ||
            planificacionDia[vehiculoId] !== planInicial
        ) {
            return {
                estado: "DESCARTADO",
                descartado: true
            };
        }

        if (!resultadoRuta || resultadoRuta.estado !== "OK") {
            return {
                estado: "ERROR",
                error: "La fase OSRM no está OK. No se calculan tiempos temporales.",
                osrm: resultadoRuta || null
            };
        }

        const resultadoTemporal = calcularTiemposPlanificacionVehiculo(
            vehiculoId,
            versionLocal
        );

        return resultadoTemporal;
    } catch (error) {
        return {
            estado: "ERROR",
            error:
                error && error.message
                    ? error.message
                    : "Error al recalcular la planificación del vehículo."
        };
    }
}

if (typeof window !== "undefined") {
    window.recalcularPlanificacionVehiculo = recalcularPlanificacionVehiculo;
}

if (typeof globalThis !== "undefined") {
    globalThis.recalcularPlanificacionVehiculo = recalcularPlanificacionVehiculo;
}

/* ============================================================
   RECALCULAR Y ACTUALIZAR PLANIFICACIÓN
============================================================ */

async function recalcularYActualizarPlanificacionVehiculo(
    vehiculoId,
    opciones
) {
    const plan = planificacionDia[vehiculoId];

    if (!plan) {
        return {
            estado: "ERROR",
            error: `No existe planificación para el vehículo ${vehiculoId}.`
        };
    }

    /*
     * A-1.3a · controlador propio del vehículo. Registrar uno nuevo
     * cancela el cálculo anterior del mismo vehículo; el finally
     * solo libera su propia entrada.
     */
    const controlador = registrarControladorCalculoOSRM(vehiculoId);


    /*
     * A-1.3c · hook opcional de observación. Se ejecuta justo
     * después del registro y antes del primer await. No altera el
     * cálculo; si lanza, se captura y el cálculo continúa.
     */
    if (
        controlador &&
        opciones &&
        typeof opciones.alRegistrarControlador === "function"
    ) {

        try {

            opciones.alRegistrarControlador(
                controlador
            );

        } catch (error) {

            /* el hook nunca puede impedir el cálculo */
        }
    }


    const opcionesCalculo =
        controlador
            ? { signal: controlador.signal }
            : undefined;

    /*
     * FASE B · Cada recálculo abre una versión nueva para el
     * vehículo. Solo la versión vigente puede aplicar resultados;
     * las respuestas antiguas se descartan sin escribir.
     */
    versionesRecalculoPlanificacion[vehiculoId] =
        (versionesRecalculoPlanificacion[vehiculoId] || 0) + 1;

    const versionLocal = versionesRecalculoPlanificacion[vehiculoId];

    try {
        const resultado = await recalcularPlanificacionVehiculo(
            vehiculoId,
            versionLocal,
            opcionesCalculo
        );

        /*
         * A-1.3a · cancelación: no se redibuja el mapa, no se
         * presenta como error y la geometría anterior se mantiene.
         */
        if (resultado && resultado.cancelado === true) {
            return resultado;
        }

        if (resultado && resultado.estado === "ERROR") {
            /*
             * BLOQUE 7 · un cálculo fallido no puede dejar en el
             * mapa el trazado de una versión anterior. La función
             * de dibujo decide si aún hay geometría válida.
             */
            if (typeof dibujarRutas === "function") {
                dibujarRutas();
            }

            return resultado;
        }

        if (resultado && resultado.descartado === true) {
            return resultado;
        }

        if (typeof renderizarPlanificacion === "function") {
            renderizarPlanificacion();
        }

        if (typeof dibujarRutas === "function") {
            dibujarRutas();
        }

        return resultado;
    } catch (error) {
        return {
            estado: "ERROR",
            error:
                error && error.message
                    ? error.message
                    : "Error al recalcular y actualizar la planificación del vehículo."
        };
    } finally {
        /*
         * Solo el controlador vigente limpia la entrada: el finally
         * de un cálculo antiguo no puede borrar el de uno nuevo.
         */
        liberarControladorCalculoOSRM(vehiculoId, controlador);
    }
}

if (typeof window !== "undefined") {
    window.recalcularYActualizarPlanificacionVehiculo =
        recalcularYActualizarPlanificacionVehiculo;
}

if (typeof globalThis !== "undefined") {
    globalThis.recalcularYActualizarPlanificacionVehiculo =
        recalcularYActualizarPlanificacionVehiculo;
}


/* ============================================================
   RECALCULAR TODOS LOS VEHÍCULOS CON PARADAS
   ------------------------------------------------------------
   Recorre los planes en orden y reutiliza el recálculo individual.
   No cambia la selección ni el orden de las paradas. El mapa se
   refresca al final con todas las geometrías válidas disponibles.
============================================================ */

function crearResumenRecalculoTodos(
    calculados,
    fallidos,
    omitidos,
    cancelados
) {

    return (
        "completadas: " +
        calculados.length +
        " · fallidas: " +
        fallidos.length +
        " · omitidas: " +
        omitidos.length +
        " · canceladas: " +
        (cancelados || []).length
    );
}


function notificarProgresoRecalculoTodos(
    alProgreso,
    datos
) {

    if (typeof alProgreso !== "function") {
        return;
    }


    try {

        alProgreso(datos);

    } catch (error) {

        if (
            typeof console !== "undefined" &&
            typeof console.warn === "function"
        ) {
            console.warn(
                "No se pudo notificar el progreso del recálculo conjunto.",
                error
            );
        }

    }
}


function obtenerErrorRecalculoTodos(
    resultado,
    motivo
) {

    if (
        resultado &&
        resultado.error
    ) {
        return String(
            resultado.error
        );
    }


    if (
        resultado &&
        resultado.osrm &&
        resultado.osrm.error
    ) {
        return String(
            resultado.osrm.error
        );
    }


    if (motivo === "DESCARTADO") {
        return "Cálculo descartado por un cambio de planificación.";
    }


    if (motivo === "SIN_GEOMETRIA") {
        return "El cálculo no devolvió una geometría válida.";
    }


    if (motivo === "SIN_TIEMPOS") {
        return "El cálculo no devolvió horarios válidos.";
    }


    return "No se pudo calcular la ruta.";
}


/*
 * A-1.3c · marca como cancelados por el usuario todos los vehículos
 * pendientes desde desdeIndice, sin iniciarlos y sin clasificarlos
 * como fallidos ni como omitidos.
 */
function cancelarPendientesRecalculoTodos(
    ids,
    desdeIndice,
    cancelados,
    resultados
) {

    let total = 0;


    for (
        let indice = desdeIndice;
        indice < ids.length;
        indice++
    ) {

        const vehiculoId =
            ids[indice];


        cancelados.push({
            vehiculoId: vehiculoId,
            motivo: "CANCELADO_USUARIO"
        });


        resultados.push({
            vehiculoId: vehiculoId,
            estado: "CANCELADO",
            motivo: "CANCELADO_USUARIO",
            error: null
        });


        total += 1;
    }


    return total;
}


/*
 * opciones.alProgreso(evento) recibe INICIO, CALCULADO, FALLIDO,
 * OMITIDO, CANCELADO, CANCELADO_LOTE y FIN. El retorno incluye
 * calculados, fallidos, omitidos, cancelados y un resumen para que
 * la interfaz pueda informar del resultado.
 */
async function recalcularPlanificacionTodosLosVehiculos(
    opciones
) {

    const opcionesSeguras =
        opciones &&
        typeof opciones === "object"
            ? opciones
            : {};


    const alProgreso =
        opcionesSeguras.alProgreso;


    const ids =
        Object.keys(
            planificacionDia ||
            {}
        );


    if (recalculoPlanificacionTodosEnCurso) {

        return {
            estado: "EN_CURSO",
            mensaje:
                "Ya hay un recálculo conjunto en curso.",
            total: ids.length,
            calculados: [],
            fallidos: [],
            omitidos: [],
            cancelados: [],
            resultados: [],
            resumen:
                "Recálculo ya en curso"
        };
    }


    const loteId =
        ++idRecalculoTodos;

    cancelacionRecalculoTodosId =
        0;

    recalculoPlanificacionTodosEnCurso =
        true;


    const calculados = [];
    const fallidos = [];
    const omitidos = [];
    const cancelados = [];
    const resultados = [];


    const cerrarPorCancelacion =
        function(desdeIndice) {

            cancelarPendientesRecalculoTodos(
                ids,
                desdeIndice,
                cancelados,
                resultados
            );


            notificarProgresoRecalculoTodos(
                alProgreso,
                {
                    fase: "CANCELADO_LOTE",
                    total: ids.length,
                    calculados: calculados.length,
                    fallidos: fallidos.length,
                    omitidos: omitidos.length,
                    cancelados: cancelados.length
                }
            );
        };


    try {

        for (
            let indice = 0;
            indice < ids.length;
            indice++
        ) {

            /*
             * A-1.3c · yield de macrotarea: permite entregar un clic
             * de cancelación entre vehículos, antes de iniciar el
             * siguiente y de registrar su controlador.
             */
            await new Promise(
                function(resolve) {

                    setTimeout(
                        resolve,
                        0
                    );
                }
            );


            if (
                cancelacionRecalculoTodosId ===
                loteId
            ) {

                cerrarPorCancelacion(
                    indice
                );

                break;
            }


            const vehiculoId =
                ids[indice];


            const plan =
                planificacionDia[
                    vehiculoId
                ];


            const paradas =
                plan &&
                Array.isArray(
                    plan.paradas
                )
                    ? plan.paradas
                    : [];


            const progresoBase = {
                indice: indice + 1,
                total: ids.length,
                vehiculoId: vehiculoId
            };


            if (!paradas.length) {

                const omitido = {
                    vehiculoId: vehiculoId,
                    motivo: "SIN_PARADAS"
                };


                omitidos.push(
                    omitido
                );


                resultados.push({
                    vehiculoId: vehiculoId,
                    estado: "OMITIDO",
                    motivo: "SIN_PARADAS",
                    error: null
                });


                notificarProgresoRecalculoTodos(
                    alProgreso,
                    Object.assign(
                        {},
                        progresoBase,
                        {
                            fase: "OMITIDO",
                            omitido: omitido,
                            calculados: calculados.length,
                            fallidos: fallidos.length,
                            omitidos: omitidos.length
                        }
                    )
                );


                continue;
            }


            notificarProgresoRecalculoTodos(
                alProgreso,
                Object.assign(
                    {},
                    progresoBase,
                    {
                        fase: "INICIO",
                        calculados: calculados.length,
                        fallidos: fallidos.length,
                        omitidos: omitidos.length
                    }
                )
            );


            let controladorDelLote =
                null;

            let resultado;


            try {

                resultado =
                    await recalcularYActualizarPlanificacionVehiculo(
                        vehiculoId,
                        {
                            alRegistrarControlador:
                                function(controlador) {

                                    controladorDelLote =
                                        controlador;

                                    controladorLoteActual = {
                                        loteId: loteId,
                                        vehiculoId: vehiculoId,
                                        controlador: controlador
                                    };
                                }
                        }
                    );

            } catch (error) {

                resultado = {
                    estado: "ERROR",
                    error:
                        error &&
                        error.message
                            ? error.message
                            : "Error al recalcular la ruta."
                };

            } finally {

                if (
                    controladorLoteActual &&
                    controladorLoteActual.loteId === loteId &&
                    controladorLoteActual.vehiculoId === vehiculoId &&
                    controladorLoteActual.controlador === controladorDelLote
                ) {

                    controladorLoteActual =
                        null;
                }
            }


            const planActual =
                planificacionDia[
                    vehiculoId
                ] ||
                null;


            const tiemposOk =
                !!(
                    resultado &&
                    resultado.estado === "OK" &&
                    planActual &&
                    planActual.calculosTemporales &&
                    planActual.calculosTemporales.estado === "OK"
                );


            const geometriaOk =
                !!(
                    planActual &&
                    planActual.calculosRuta &&
                    planActual.calculosRuta.estado === "OK" &&
                    planActual.calculosRuta.geometriaEstado === "OK"
                );


            const cancelacionSolicitada =
                cancelacionRecalculoTodosId === loteId;


            if (
                tiemposOk &&
                geometriaOk
            ) {

                const calculado = {
                    vehiculoId: vehiculoId,
                    paradas: paradas.length,
                    horaRegresoEstimada:
                        planActual
                            .calculosTemporales
                            .horaRegresoEstimada ||
                        null
                };


                calculados.push(
                    calculado
                );


                resultados.push({
                    vehiculoId: vehiculoId,
                    estado: "OK",
                    motivo: null,
                    error: null
                });


                notificarProgresoRecalculoTodos(
                    alProgreso,
                    Object.assign(
                        {},
                        progresoBase,
                        {
                            fase: "CALCULADO",
                            calculado: calculado,
                            calculados: calculados.length,
                            fallidos: fallidos.length,
                            omitidos: omitidos.length,
                            cancelados: cancelados.length
                        }
                    )
                );


                /*
                 * A-1.3c · si el resultado llegó bien justo cuando se
                 * solicitó cancelar, se conserva como completado y
                 * solo se cancelan los pendientes.
                 */
                if (cancelacionSolicitada) {

                    cerrarPorCancelacion(
                        indice + 1
                    );

                    break;
                }


                continue;
            }


            /*
             * A-1.3c · si el usuario pidió cancelar el lote y este
             * vehículo no llegó a completarse, se cuenta como
             * cancelado por el usuario (no como fallido ni omitido)
             * y los pendientes tampoco se inician.
             */
            if (cancelacionSolicitada) {

                const canceladoActual = {
                    vehiculoId: vehiculoId,
                    motivo: "CANCELADO_USUARIO"
                };


                cancelados.push(
                    canceladoActual
                );


                resultados.push({
                    vehiculoId: vehiculoId,
                    estado: "CANCELADO",
                    motivo: "CANCELADO_USUARIO",
                    error: null
                });


                notificarProgresoRecalculoTodos(
                    alProgreso,
                    Object.assign(
                        {},
                        progresoBase,
                        {
                            fase: "CANCELADO",
                            cancelado: canceladoActual,
                            calculados: calculados.length,
                            fallidos: fallidos.length,
                            omitidos: omitidos.length,
                            cancelados: cancelados.length
                        }
                    )
                );


                cerrarPorCancelacion(
                    indice + 1
                );

                break;
            }


            /*
             * A-1.3b/A-1.3c · una cancelación individual o una
             * invalidación estructural no son fallos del cálculo:
             * la operación que las provocó lanzará su propio
             * recálculo. Se informan como omitidas, nunca como
             * vehículo fallido ni como ERROR, y el lote continúa.
             */
            if (
                resultado &&
                (
                    resultado.estado === "CANCELADO" ||
                    resultado.estado === "DESCARTADO"
                )
            ) {

                const motivoOmitido =
                    resultado.estado === "CANCELADO"
                        ? "CANCELADO"
                        : "DESCARTADO";


                const omitidoIndividual = {
                    vehiculoId: vehiculoId,
                    motivo: motivoOmitido
                };


                omitidos.push(
                    omitidoIndividual
                );


                resultados.push({
                    vehiculoId: vehiculoId,
                    estado: "OMITIDO",
                    motivo: motivoOmitido,
                    error: null
                });


                notificarProgresoRecalculoTodos(
                    alProgreso,
                    Object.assign(
                        {},
                        progresoBase,
                        {
                            fase: "OMITIDO",
                            omitido: omitidoIndividual,
                            calculados: calculados.length,
                            fallidos: fallidos.length,
                            omitidos: omitidos.length,
                            cancelados: cancelados.length
                        }
                    )
                );


                continue;
            }


            let motivo =
                "ERROR";


            if (
                resultado &&
                resultado.estado === "DESCARTADO"
            ) {

                motivo = "DESCARTADO";

            } else if (!geometriaOk) {

                motivo = "SIN_GEOMETRIA";

            } else if (!tiemposOk) {

                motivo = "SIN_TIEMPOS";

            }


            const fallido = {
                vehiculoId: vehiculoId,
                motivo: motivo,
                error:
                    obtenerErrorRecalculoTodos(
                        resultado,
                        motivo
                    )
            };


            fallidos.push(
                fallido
            );


            resultados.push({
                vehiculoId: vehiculoId,
                estado: "FALLIDO",
                motivo: motivo,
                error: fallido.error
            });


            notificarProgresoRecalculoTodos(
                alProgreso,
                Object.assign(
                    {},
                    progresoBase,
                    {
                        fase: "FALLIDO",
                        fallido: fallido,
                        calculados: calculados.length,
                        fallidos: fallidos.length,
                        omitidos: omitidos.length
                    }
                )
            );
        }


        /*
         * La selección no se modifica: renderizarPlanificacion conserva
         * el vehículo seleccionado si su plan sigue existiendo.
         */
        if (
            typeof renderizarPlanificacion ===
            "function"
        ) {
            renderizarPlanificacion();
        }


        if (
            typeof dibujarRutas ===
            "function"
        ) {
            dibujarRutas();
        }


        let estado =
            "SIN_CALCULOS";


        if (calculados.length > 0) {

            if (fallidos.length > 0) {

                estado = "PARCIAL";

            } else if (cancelados.length > 0) {

                estado = "CANCELADO_PARCIAL";

            } else {

                estado = "OK";
            }

        } else if (fallidos.length > 0) {

            /*
             * A-1.3c · si coexisten errores reales y cancelaciones,
             * el estado no oculta los errores; el resumen conserva
             * ambos recuentos.
             */
            estado = "ERROR";

        } else if (cancelados.length > 0) {

            estado = "CANCELADO";
        }


        const resumen =
            crearResumenRecalculoTodos(
                calculados,
                fallidos,
                omitidos,
                cancelados
            );


        notificarProgresoRecalculoTodos(
            alProgreso,
            {
                fase: "FIN",
                total: ids.length,
                estado: estado,
                calculados: calculados.length,
                fallidos: fallidos.length,
                omitidos: omitidos.length,
                cancelados: cancelados.length,
                resumen: resumen
            }
        );


        return {
            estado: estado,
            total: ids.length,
            calculados: calculados,
            fallidos: fallidos,
            omitidos: omitidos,
            cancelados: cancelados,
            resultados: resultados,
            resumen: resumen
        };

    } finally {

        if (idRecalculoTodos === loteId) {

            recalculoPlanificacionTodosEnCurso =
                false;

            controladorLoteActual =
                null;
        }

    }
}


if (typeof window !== "undefined") {
    window.recalcularPlanificacionTodosLosVehiculos =
        recalcularPlanificacionTodosLosVehiculos;
}

if (typeof globalThis !== "undefined") {
    globalThis.recalcularPlanificacionTodosLosVehiculos =
        recalcularPlanificacionTodosLosVehiculos;
}

/* ============================================================
   RESUMEN
============================================================ */

function actualizarResumenPlanificacion() {

    const contenedor =
        document.getElementById(
            "resumen-planificacion-dia"
        );


    if (!contenedor) {
        return;
    }


    const planes =
        Object.values(
            planificacionDia
        );


    let totalAnimales =
        0;


    planes.forEach(
        plan => {

            (
                plan.paradas ||
                []
            ).forEach(
                parada => {

                    if (
                        String(
                            parada.tipo
                        ).toUpperCase() ===
                        "AVISO"
                    ) {

                        totalAnimales +=
                            Number(
                                parada.cantidad ||
                                1
                            );
                    }
                }
            );
        }
    );


    contenedor.innerHTML = `

        <span>
            ${planes.length}
            ${
                planes.length === 1
                    ? "ruta"
                    : "rutas"
            }
        </span>

        <span>
            ·
        </span>

        <span>
            ${totalAnimales}
            ${
                totalAnimales === 1
                    ? "animal"
                    : "animales"
            }
        </span>

        <a
            href="#"
            class="link-action"
            onclick="mostrarDetallePlanificacion(event)"
        >
            Ver detalle
        </a>

    `;
}


/* ============================================================
   RENDERIZADO PRINCIPAL
============================================================ */

function renderizarPlanificacion() {

    const contenedor =
        document.getElementById(
            "planificacion-dia"
        );


    if (!contenedor) {
        return;
    }


    /*
     * FASE 3F.6.6-B2 · aviso de pausa o fecha desconocida. Es
     * un hermano del contenedor: sobrevive a los innerHTML.
     */
    actualizarBannerCambioDia(contenedor);


    actualizarResumenPlanificacion();


    /*
     * B5 · el botón «Confirmar rutas» refleja el estado real de
     * las confirmaciones en cada render.
     */
    actualizarBotonConfirmarRutas();


    const planes =
        Object.values(
            planificacionDia
        );


    if (!planes.length) {

        contenedor.innerHTML = `

            <div class="sin-planificacion">
                No hay vehículos disponibles para planificar.
            </div>

        `;

        return;
    }


    seleccionarVehiculoPlanInicial();


    const planSeleccionado =
        obtenerPlanSeleccionado();


    contenedor.innerHTML = `

        ${crearSelectorVehiculosPlan(
            planes
        )}

        ${crearAvisoErrorGuardadoPlanificacion()}

        ${
            planSeleccionado
                ? crearDetalleVehiculoPlan(
                    planSeleccionado
                )
                : ""
        }

    `;
}


/* ============================================================
   SELECTOR DE VEHÍCULOS
============================================================ */

function crearSelectorVehiculosPlan(
    planes
) {

    return `

        <div
            class="selector-vehiculos-plan"
        >

            ${
                planes
                    .map(
                        plan => {

                            const activo =
                                plan.vehiculoId ===
                                vehiculoPlanSeleccionado;


                            const nombreVehiculo =
                                obtenerNombreVehiculo(
                                    plan.vehiculoId
                                );


                            const ruta =
                                obtenerNombreRuta(
                                    plan.rutaHabitual
                                );


                            /*
                             * FASE 3F.2.4 · I3: "guardando…" representa
                             * EXCLUSIVAMENTE un POST en vuelo de ESTE
                             * vehículo (guardandoPlanificacion + carril
                             * asignado a su id). Durante un backoff /
                             * espera de reintento no hay POST activo →
                             * el vehículo sigue como "cambios pendientes".
                             */

                            const enVuelo =
                                guardandoPlanificacion ===
                                    true &&
                                String(
                                    vehiculoGuardandoPlanificacion
                                ) ===
                                String(
                                    plan.vehiculoId
                                );


                            return `

                                <button
                                    type="button"
                                    class="
                                        boton-vehiculo-plan
                                        boton-selector-vehiculo-plan
                                        ${
                                            activo
                                                ? "active activo"
                                                : ""
                                        }
                                    "
                                    onclick="
                                        seleccionarVehiculoPlan(
                                            '${escaparHTML(
                                                String(
                                                    plan.vehiculoId
                                                )
                                            )}'
                                        )
                                    "
                                >

                                    <strong>
                                        ${escaparHTML(
                                            String(
                                                nombreVehiculo
                                            )
                                        )}
                                    </strong>

                                    <span>
                                        ${
                                            plan.tabletId
                                                ? `Tablet ${escaparHTML(
                                                    String(
                                                        plan.tabletId
                                                    ).replace(
                                                        /^T/i,
                                                        ""
                                                    )
                                                )}`
                                                : "Sin tablet"
                                        }

                                        · Ruta habitual:
                                        ${escaparHTML(
                                            String(
                                                ruta
                                            )
                                        )}
                                    </span>

                                    <span
                                        class="
                                            badge-estado-plan
                                            ${
                                                enVuelo
                                                    ? "guardando"
                                                    : plan.modificado ===
                                                        true
                                                        ? "pendiente"
                                                        : "guardado"
                                            }
                                        "
                                    >
                                        ${
                                            enVuelo
                                                ? "guardando…"
                                                : plan.modificado ===
                                                    true
                                                    ? "cambios pendientes"
                                                    : "guardado"
                                        }
                                    </span>

                                </button>

                            `;
                        }
                    )
                    .join("")
            }

        </div>

    `;
}


/* ============================================================
   FORMATO DE DURACIONES · HORARIO PREVISTO
============================================================ */

/*
 * Convierte segundos en texto legible. Solo presentación:
 * no recalcula nada, solo formatea valores ya calculados.
 * 45 -> "45 s" · 2400 -> "40 min" · 3660 -> "1 h 01 min".
 */
function formatearDuracionLegible(
    segundos
) {

    var total =
        Math.max(
            0,
            Math.round(
                Number(segundos) || 0
            )
        );


    if (total < 60) {
        return total + " s";
    }


    var minutosTotales =
        Math.round(total / 60);


    if (minutosTotales < 60) {
        return minutosTotales + " min";
    }


    var horas =
        Math.floor(minutosTotales / 60);

    var minutos =
        String(minutosTotales % 60).padStart(2, "0");


    return horas + " h " + minutos + " min";
}


/* ============================================================
   DETALLE DEL VEHÍCULO SELECCIONADO
============================================================ */

function contarParadasReconstruidasDesdeAvisos(
    plan
) {

    return (
        Array.isArray(plan && plan.paradas)
            ? plan.paradas
            : []
    ).filter(
        parada =>
            parada &&
            parada.reconstruidaDesdeAviso === true
    ).length;
}


/**
 * BLOQUE 6 · aviso de coherencia del plan.
 *
 * No afirma que un plan eliminado se haya recuperado: si no
 * hay planificación persistida, explica que las paradas
 * proceden de avisos ASIGNADO/RECOGIDO.
 */
function crearAvisoCoherenciaPlan(
    plan
) {

    const total =
        contarParadasReconstruidasDesdeAvisos(
            plan
        );


    if (total === 0) {

        return "";
    }


    const singular =
        total === 1;


    let texto = "";


    if (
        plan &&
        plan.tienePlanGuardado === true
    ) {

        texto =
            singular
                ? "Este plan incluye 1 parada reconstruida desde avisos que no figuraba en el plan guardado."
                : "Este plan incluye " + total +
                  " paradas reconstruidas desde avisos que no figuraban en el plan guardado.";

    } else {

        texto =
            singular
                ? "No hay planificación guardada para este vehículo y fecha. La parada mostrada procede de un aviso asignado o recogido; no es un plan recuperado."
                : "No hay planificación guardada para este vehículo y fecha. Las " + total +
                  " paradas mostradas proceden de avisos asignados o recogidos; no son un plan recuperado.";
    }


    return `

        <div
            style="
                margin:0 0 12px;
                padding:10px 12px;
                border-left:4px solid #b26a00;
                background:#fff4e0;
                color:#5a3a00;
                border-radius:6px;
                font-size:13px;
                line-height:1.45;
            "
        >
            <strong>
                Origen de las paradas
            </strong>

            <br />

            ${escaparHTML(texto)}
        </div>
    `;
}


function crearDetalleVehiculoPlan(
    plan
) {

    const vehiculoId =
        plan.vehiculoId;


    const nombreVehiculo =
        obtenerNombreVehiculo(
            vehiculoId
        );


    const rutaHabitual =
        obtenerNombreRuta(
            plan.rutaHabitual
        );


    /*
     * BLOQUE 4 · la ruta diaria se muestra con su estado real:
     * sin ruta, válida, no disponible en el catálogo o catálogo
     * todavía no cargado. No se sustituye por otra ruta.
     */
    const rutaActiva =
        obtenerTextoRutaPlan(
            plan.rutaActiva
        );


    const colorRuta =
        obtenerColorRuta(
            plan.rutaActiva
        );


    const totalParadas =
        (
            plan.paradas ||
            []
        ).length;


    const totalAnimales =
        (
            plan.paradas ||
            []
        ).reduce(
            (
                total,
                parada
            ) => {

                if (
                    String(
                        parada.tipo
                    ).toUpperCase() ===
                    "AVISO"
                ) {

                    return (
                        total +
                        Number(
                            parada.cantidad ||
                            1
                        )
                    );
                }


                return total;
            },
            0
        );


    const modificada =
        plan.modificado ===
        true;


    /*
     * FASE C · Texto de "Regreso estimado" (solo lectura).
     * Única fuente: plan.horaRegresoEstimada (calculada).
     * Nunca se muestra una hora manual antigua.
     */

    const horaRegresoEstimadaTexto =
        typeof plan.horaRegresoEstimada ===
            "string" &&
        plan.horaRegresoEstimada.indexOf(":") >=
            0
            ? plan.horaRegresoEstimada
            : null;


    const hayErrorCalculo =
        (
            plan.calculosRuta &&
            plan.calculosRuta.estado !== "OK"
        ) ||
        (
            plan.calculosTemporales &&
            plan.calculosTemporales.estado ===
                "ERROR"
        );


    const textoRegresoEstimado =
        horaRegresoEstimadaTexto ||
        (
            hayErrorCalculo
                ? "No disponible"
                : "Pendiente de cálculo"
        );


    /*
     * Textos de Conducción / Recogidas / Tiempo total.
     * Única fuente: plan.calculosTemporales (calculado).
     * Sin cálculo válido se muestra el mismo estado neutro
     * que en Regreso estimado.
     */

    const tiemposValidos =
        plan.calculosTemporales &&
        plan.calculosTemporales.estado ===
            "OK";


    const textoSinCalculo =
        hayErrorCalculo
            ? "No disponible"
            : "Pendiente de cálculo";


    const textoConduccion =
        tiemposValidos
            ? formatearDuracionLegible(
                plan.calculosTemporales
                    .tiempoTotalConduccionSegundos
            )
            : textoSinCalculo;


    const textoRecogidas =
        tiemposValidos
            ? formatearDuracionLegible(
                plan.calculosTemporales
                    .tiempoTotalRecogidasSegundos
            )
            : textoSinCalculo;


    /*
     * A-4 · distancia total (solo lectura). Sin cálculo válido
     * se muestra "No disponible"; no se inventa ningún valor.
     */
    const textoDistancia =
        tiemposValidos &&
        Number.isFinite(
            Number(
                plan.calculosTemporales
                    .distanciaTotalMetros
            )
        )
            ? formatearDistanciaLegible(
                plan.calculosTemporales
                    .distanciaTotalMetros
            )
            : "No disponible";


    const textoTotal =
        tiemposValidos
            ? formatearDuracionLegible(
                plan.calculosTemporales
                    .tiempoTotalEstimadoSegundos
            )
            : textoSinCalculo;


    return `

        <div
            class="
                plan-vehiculo-seleccionado
                detalle-plan-vehiculo
            "
            data-vehiculo-id="${escaparHTML(
                String(
                    vehiculoId
                )
            )}"
        >

            <div
                class="plan-vehiculo-columnas"
            >

                <!-- ==========================================
                     COLUMNA INFORMACIÓN
                =========================================== -->

                <div
                    class="
                        plan-columna
                        columna-info-plan
                    "
                >

                    <div
                        class="
                            plan-bloque
                            bloque-cabecera-vehiculo
                        "
                    >

                        <div
                            class="cabecera-plan-vehiculo"
                        >

                            <div>

                                <span
                                    class="etiqueta-plan"
                                >
                                    VEHÍCULO
                                </span>

                                <h3>
                                    ${escaparHTML(
                                        String(
                                            nombreVehiculo
                                        )
                                    )}
                                </h3>

                            </div>


                            <button
                                type="button"
                                class="boton-centro-plan"
                                onclick="
                                    centrarVehiculoDesdePlan(
                                        '${escaparHTML(
                                            String(
                                                vehiculoId
                                            )
                                        )}'
                                    )
                                "
                                title="Centrar vehículo en el mapa"
                            >
                                📍
                            </button>

                        </div>


                        <div
                            class="datos-vehiculo-plan"
                        >

                            <div>

                                <span>
                                    Tablet
                                </span>

                                <strong>
                                    ${
                                        plan.tabletId
                                            ? escaparHTML(
                                                String(
                                                    plan.tabletId
                                                )
                                            )
                                            : "—"
                                    }
                                </strong>

                            </div>


                            <div>

                                <span>
                                    Ruta habitual
                                </span>

                                <strong>
                                    ${escaparHTML(
                                        String(
                                            rutaHabitual
                                        )
                                    )}
                                </strong>

                            </div>

                        </div>

                    </div>


                    ${crearAvisoCoherenciaPlan(plan)}


                    <!-- B6 · ESTADO DE CONFIRMACIÓN Y DESCONFIRMAR -->

                    ${crearBloqueConfirmacionPlan(plan)}


                    <!-- RUTA ACTIVA -->

                    <div
                        class="plan-bloque"
                    >

                        <div
                            class="titulo-bloque-plan"
                        >
                            <span>
                                RUTA ACTIVA
                            </span>
                        </div>


                        <label
                            for="ruta-plan-${escaparHTML(
                                String(
                                    vehiculoId
                                )
                            )}"
                            class="etiqueta-campo-plan"
                        >
                            Ruta de trabajo
                        </label>


                        <select
                            id="ruta-plan-${escaparHTML(
                                String(
                                    vehiculoId
                                )
                            )}"
                            name="ruta-plan-${escaparHTML(
                                String(
                                    vehiculoId
                                )
                            )}"
                            class="selector-ruta-plan"
                            onchange="
                                cambiarRutaPlanificada(
                                    '${escaparHTML(
                                        String(
                                            vehiculoId
                                        )
                                    )}',
                                    this.value
                                )
                            "
                        >
                            ${crearOpcionesRutas(
                                plan.rutaActiva
                            )}
                        </select>


                        <div
                            class="ruta-activa-indicador"
                            style="border-left-color:${colorRuta}"
                        >

                            <span>
                                Habitual:
                            </span>

                            <strong>
                                ${escaparHTML(
                                    String(
                                        rutaHabitual
                                    )
                                )}
                            </strong>

                            <span>
                                →
                            </span>

                            <strong>
                                ${escaparHTML(
                                    String(
                                        rutaActiva
                                    )
                                )}
                            </strong>

                        </div>

                    </div>


                    <!-- HORARIOS -->

                    <div
                        class="plan-bloque"
                    >

                        <div
                            class="titulo-bloque-plan"
                        >

                            <span>
                                HORARIO PREVISTO
                            </span>

                        </div>


                        <div
                            class="horarios-plan"
                        >

                            <div
                                class="campo-hora-plan"
                            >

                                <label
                                    for="salida-plan-${escaparHTML(
                                        String(
                                            vehiculoId
                                        )
                                    )}"
                                >
                                    Salida
                                </label>


                                <input
                                    id="salida-plan-${escaparHTML(
                                        String(
                                            vehiculoId
                                        )
                                    )}"
                                    name="salida-plan-${escaparHTML(
                                        String(
                                            vehiculoId
                                        )
                                    )}"
                                    type="time"
                                    value="${escaparHTML(
                                        String(
                                            plan.horaSalida ||
                                            "08:00"
                                        )
                                    )}"
                                    onchange="
                                        cambiarHoraPlanificacion(
                                            '${escaparHTML(
                                                String(
                                                    vehiculoId
                                                )
                                            )}',
                                            'salida',
                                            this.value
                                        )
                                    "
                                />

                            </div>


                            <div
                                class="campo-hora-plan"
                            >

                                <label>
                                    Conducción
                                </label>


                                <span>
                                    ${escaparHTML(
                                        textoConduccion
                                    )}
                                </span>

                            </div>


                            <div
                                class="campo-hora-plan"
                            >

                                <label>
                                    Recogidas
                                </label>


                                <span>
                                    ${escaparHTML(
                                        textoRecogidas
                                    )}
                                </span>

                            </div>


                            <div
                                class="campo-hora-plan"
                            >

                                <label>
                                    Tiempo total
                                </label>


                                <span>
                                    ${escaparHTML(
                                        textoTotal
                                    )}
                                </span>

                            </div>


                            <div
                                class="campo-hora-plan"
                            >

                                <label>
                                    Distancia
                                </label>


                                <span>
                                    ${escaparHTML(
                                        textoDistancia
                                    )}
                                </span>

                            </div>


                            <div
                                class="campo-hora-plan"
                            >

                                <label>
                                    Regreso estimado
                                </label>


                                <span>
                                    ${escaparHTML(
                                        textoRegresoEstimado
                                    )}
                                </span>

                            </div>

                        </div>

                    </div>


                    <!-- RESUMEN -->

                    <div
                        class="
                            plan-bloque
                            resumen-plan-vehiculo
                        "
                    >

                        <div
                            class="titulo-bloque-plan"
                        >

                            <span>
                                RESUMEN
                            </span>

                        </div>


                        <div
                            class="resumen-plan-datos"
                        >

                            <div>

                                <strong>
                                    ${totalParadas}
                                </strong>

                                <span>
                                    ${
                                        totalParadas === 1
                                            ? "parada"
                                            : "paradas"
                                    }
                                </span>

                            </div>


                            <div>

                                <strong>
                                    ${totalAnimales}
                                </strong>

                                <span>
                                    ${
                                        totalAnimales === 1
                                            ? "animal"
                                            : "animales"
                                    }
                                </span>

                            </div>

                        </div>


                        ${
                            modificada
                                ? `
                                    <div
                                        id="indicador-planificacion-modificada"
                                        class="plan-modificado"
                                    >
                                        ● Planificación modificada
                                    </div>
                                `
                                : `
                                    <div
                                        id="indicador-planificacion-modificada"
                                        class="
                                            plan-modificado
                                            oculto
                                        "
                                    >
                                        ● Planificación modificada
                                    </div>
                                `
                        }


                        ${
                            crearBotonGuardarPlanificacion(
                                plan
                            )
                        }

                    </div>

                </div>


                <!-- ==========================================
                     COLUMNA RUTA PROPUESTA
                =========================================== -->

                <div
                    class="
                        plan-columna
                        columna-ruta-plan
                    "
                >

                    <div
                        class="
                            ruta-propuesta-header
                            cabecera-ruta-propuesta
                        "
                    >

                        <div>

                            <h3>
                                RUTA PROPUESTA
                            </h3>

                            <div
                                class="
                                    ruta-propuesta-info
                                    contador-paradas-ruta
                                "
                            >
                                ${totalParadas}
                                ${
                                    totalParadas === 1
                                        ? "parada"
                                        : "paradas"
                                }
                            </div>

                        </div>


                        <span
                            class="indicador-color-ruta"
                            style="background:${colorRuta}"
                            title="${escaparHTML(
                                String(
                                    rutaActiva
                                )
                            )}"
                        ></span>

                    </div>


                    <div
                        class="
                            ruta-propuesta
                            lista-paradas
                        "
                    >

                        ${
                            totalParadas
                                ? plan.paradas
                                    .map(
                                        (
                                            parada,
                                            index
                                        ) =>
                                            crearParadaHTML(
                                                plan,
                                                parada,
                                                index
                                            )
                                    )
                                    .join("")
                                : `
                                    <div
                                        class="sin-paradas"
                                    >
                                        No hay paradas planificadas.
                                    </div>
                                `
                        }

                    </div>


                    <!-- AÑADIR PARADA -->

                    <button
                        type="button"
                        class="boton-anadir-parada-principal"
                        onclick="
                            mostrarMenuAnadirParada(
                                '${escaparHTML(
                                    String(
                                        vehiculoId
                                    )
                                )}'
                            )
                        "
                    >
                        + Añadir parada
                    </button>


                    <div
                        id="menu-anadir-parada-${escaparHTML(
                            String(
                                vehiculoId
                            )
                        )}"
                        class="
                            menu-anadir-parada
                            opciones-anadir-parada
                            oculto
                        "
                    >

                        <button
                            type="button"
                            class="opcion-anadir-parada"
                            onclick="
                                mostrarOpcionesAvisosParada(
                                    '${escaparHTML(
                                        String(
                                            vehiculoId
                                        )
                                    )}'
                                )
                            "
                        >
                            <span>
                                🔔
                            </span>

                            <strong>
                                Aviso pendiente
                            </strong>

                        </button>


                        <button
                            type="button"
                            class="opcion-anadir-parada"
                            onclick="
                                mostrarOpcionesPuntosParada(
                                    '${escaparHTML(
                                        String(
                                            vehiculoId
                                        )
                                    )}'
                                )
                            "
                        >
                            <span>
                                📍
                            </span>

                            <strong>
                                Punto habitual
                            </strong>

                        </button>


                        <button
                            type="button"
                            class="opcion-anadir-parada"
                            onclick="
                                prepararNuevoPuntoEnMapa(
                                    '${escaparHTML(
                                        String(
                                            vehiculoId
                                        )
                                    )}'
                                )
                            "
                        >
                            <span>
                                📌
                            </span>

                            <strong>
                                Nuevo punto en mapa
                            </strong>

                        </button>


                        <button
                            type="button"
                            class="opcion-anadir-parada"
                            onclick="
                                buscarDireccionParaParada(
                                    '${escaparHTML(
                                        String(
                                            vehiculoId
                                        )
                                    )}'
                                )
                            "
                        >
                            <span>
                                🔎
                            </span>

                            <strong>
                                Buscar dirección
                            </strong>

                        </button>

                    </div>


                    <!-- OPTIMIZACIÓN -->

                    <div
                        class="acciones-plan"
                    >

                        <button
                            type="button"
                            class="boton-secundario"
                            onclick="
                                reordenarParadas(
                                    '${escaparHTML(
                                        String(
                                            vehiculoId
                                        )
                                    )}'
                                )
                            "
                        >
                            ↕ Optimizar orden de paradas
                        </button>

                        ${
                            totalParadas > 0
                                ? `
                        <button
                            type="button"
                            class="boton-secundario"
                            onclick="
                                mostrarAlternativasRuta(
                                    '${escaparHTML(
                                        String(
                                            vehiculoId
                                        )
                                    )}'
                                )
                            "
                        >
                            🧭 Buscar rutas alternativas
                        </button>
                                `
                                : ""
                        }

                    </div>

                </div>

            </div>

        </div>

    `;
}


/* ============================================================
   OPCIONES DE RUTAS
============================================================ */

function crearOpcionesRutas(
    rutaSeleccionada
) {

    const rutas =
        obtenerRutasDisponibles();


    const seleccionada =
        rutaSeleccionada === null ||
        rutaSeleccionada === undefined
            ? ""
            : String(
                rutaSeleccionada
            );


    const opciones =
        [];


    /*
     * BLOQUE 4 · opción explícita para un plan sin ruta.
     * No asigna ni modifica nada por sí sola.
     */
    opciones.push(`

        <option
            value=""
            ${seleccionada === "" ? " selected" : ""}
        >
            Sin ruta
        </option>

    `);


    const idsCatalogo =
        {};


    rutas.forEach(
        ruta => {

            const id =
                obtenerIdRutaCatalogo(
                    ruta
                );


            if (id === "") {

                return;
            }


            idsCatalogo[id] =
                true;


            const nombre =
                ruta.nombre ||
                ruta.nombre_ruta ||
                ruta.descripcion ||
                obtenerNombreRuta(
                    id
                );


            const selected =
                id === seleccionada
                    ? " selected"
                    : "";


            opciones.push(`

                <option
                    value="${escaparHTML(
                        id
                    )}"
                    ${selected}
                >
                    ${escaparHTML(
                        String(
                            nombre
                        )
                    )}
                </option>

            `);
        }
    );


    /*
     * Una ruta guardada que no está en el catálogo se conserva
     * como opción de estado, nunca se sustituye por otra.
     *
     * Si el catálogo está vacío no se afirma que sea inválida:
     * puede no haberse cargado todavía.
     */
    if (
        seleccionada !== "" &&
        !Object.prototype.hasOwnProperty.call(
            idsCatalogo,
            seleccionada
        )
    ) {

        const esCatalogoVacio =
            rutas.length === 0;


        const etiqueta =
            esCatalogoVacio
                ? "Ruta " +
                  seleccionada +
                  " (catálogo no disponible)"
                : "Ruta no disponible (" +
                  seleccionada +
                  ")";


        opciones.push(`

            <option
                value="${escaparHTML(
                    seleccionada
                )}"
                selected
            >
                ${escaparHTML(
                    etiqueta
                )}
            </option>

        `);
    }


    return opciones.join("");
}



/* ============================================================
   MENÚ AÑADIR PARADA
============================================================ */

function mostrarMenuAnadirParada(
    vehiculoId
) {

    const menu =
        document.getElementById(
            `menu-anadir-parada-${vehiculoId}`
        );

    if (!menu) {
        return;
    }

    const estaOculto =
        menu.classList.contains(
            "oculto"
        );

    cerrarMenusAnadirParada();

    if (estaOculto) {
        menu.classList.remove(
            "oculto"
        );
    }
}


function cerrarMenusAnadirParada() {

    document
        .querySelectorAll(
            ".menu-anadir-parada"
        )
        .forEach(
            menu => {

                menu.classList.add(
                    "oculto"
                );
            }
        );


    document
        .querySelectorAll(
            ".subopciones-anadir-parada"
        )
        .forEach(
            elemento => {

                elemento.remove();
            }
        );
}


/* ============================================================
   AÑADIR AVISO
============================================================ */

function mostrarOpcionesAvisosParada(
    vehiculoId
) {

    const menu =
        document.getElementById(
            `menu-anadir-parada-${vehiculoId}`
        );


    if (!menu) {
        return;
    }


    const avisos =
        obtenerAvisosDisponiblesParaPlan();


    const existente =
        menu.querySelector(
            ".subopciones-anadir-parada"
        );


    if (existente) {
        existente.remove();
    }


    if (!avisos.length) {

        const mensaje =
            document.createElement(
                "div"
            );


        mensaje.className =
            "subopciones-anadir-parada";


        mensaje.innerHTML = `

            <div
                class="sin-opciones-parada"
            >
                No hay avisos pendientes disponibles.
            </div>

        `;


        menu.appendChild(
            mensaje
        );


        return;
    }


    const wrapper =
        document.createElement(
            "div"
        );


    wrapper.className =
        "subopciones-anadir-parada selector-secundario-parada";


    const select =
        document.createElement(
            "select"
        );


    select.id =
        `selector-aviso-${vehiculoId}`;


    select.name =
        `selector-aviso-${vehiculoId}`;


    select.innerHTML = `

        <option value="">
            Seleccionar aviso...
        </option>

        ${
            avisos
                .map(
                    aviso => {

                        const id =
                            obtenerIdAviso(
                                aviso
                            );


                        const especie =
                            obtenerEspecieAviso(
                                aviso
                            );


                        const punto =
                            obtenerPuntoAviso(
                                aviso
                            );


                        return `

                            <option
                                value="${escaparHTML(
                                    String(id)
                                )}"
                            >
                                ${escaparHTML(
                                    String(
                                        especie
                                    )
                                )}
                                ·
                                ${escaparHTML(
                                    String(
                                        punto
                                    )
                                )}
                            </option>

                        `;
                    }
                )
                .join("")
        }

    `;


    const boton =
        document.createElement(
            "button"
        );


    boton.type =
        "button";


    boton.textContent =
        "Añadir";


    boton.onclick =
        function () {

            anadirParadaSeleccionada(
                vehiculoId,
                "AVISO",
                select.value
            );
        };


    wrapper.appendChild(
        select
    );


    wrapper.appendChild(
        boton
    );


    menu.appendChild(
        wrapper
    );
}


/* ============================================================
   AÑADIR PUNTO HABITUAL
============================================================ */

function mostrarOpcionesPuntosParada(
    vehiculoId
) {

    const menu =
        document.getElementById(
            `menu-anadir-parada-${vehiculoId}`
        );


    if (!menu) {
        return;
    }


    const existente =
        menu.querySelector(
            ".subopciones-anadir-parada"
        );


    if (existente) {
        existente.remove();
    }


    const datos =
        obtenerDatosAplicacion();


    const puntos =
        Array.isArray(
            datos.PUNTOS_RECOGIDA
        )
            ? datos.PUNTOS_RECOGIDA
            : [];


    const activos =
        puntos.filter(
            punto => {

                const activo =
                    punto.activo ??
                    punto.ACTIVO ??
                    true;


                return (
                    activo === true ||
                    String(
                        activo
                    ).toUpperCase() ===
                        "TRUE" ||
                    String(
                        activo
                    ) === "1"
                );
            }
        );


    const wrapper =
        document.createElement(
            "div"
        );


    wrapper.className =
        "subopciones-anadir-parada selector-secundario-parada";


    if (!activos.length) {

        wrapper.innerHTML = `

            <div
                class="sin-opciones-parada"
            >
                No hay puntos habituales disponibles.
            </div>

        `;


        menu.appendChild(
            wrapper
        );


        return;
    }


    const select =
        document.createElement(
            "select"
        );


    select.id =
        `selector-punto-${vehiculoId}`;


    select.name =
        `selector-punto-${vehiculoId}`;


    select.innerHTML = `

        <option value="">
            Seleccionar punto...
        </option>

        ${
            activos
                .map(
                    punto => {

                        const id =
                            punto.id_punto ||
                            punto.id ||
                            punto.ID_PUNTO;


                        const nombre =
                            punto.nombre ||
                            punto.nombre_punto ||
                            punto.descripcion ||
                            "Punto de recogida";


                        const municipio =
                            punto.municipio ||
                            "";


                        return `

                            <option
                                value="${escaparHTML(
                                    String(id)
                                )}"
                            >
                                ${escaparHTML(
                                    String(
                                        nombre
                                    )
                                )}

                                ${
                                    municipio
                                        ? ` · ${escaparHTML(
                                            String(
                                                municipio
                                            )
                                        )}`
                                        : ""
                                }

                            </option>

                        `;
                    }
                )
                .join("")
        }

    `;


    const boton =
        document.createElement(
            "button"
        );


    boton.type =
        "button";


    boton.textContent =
        "Añadir";


    boton.onclick =
        function () {

            anadirParadaSeleccionada(
                vehiculoId,
                "PUNTO",
                select.value
            );
        };


    wrapper.appendChild(
        select
    );


    wrapper.appendChild(
        boton
    );


    menu.appendChild(
        wrapper
    );
}


/* ============================================================
   NUEVO PUNTO EN MAPA
============================================================ */

function prepararNuevoPuntoEnMapa(
    vehiculoId
) {

    cerrarMenusAnadirParada();


    alert(
        "Selecciona el nuevo punto directamente en el mapa."
    );


    if (
        typeof window.activarSeleccionPuntoMapa ===
        "function"
    ) {

        window.activarSeleccionPuntoMapa(
            vehiculoId
        );
    }
}


/* ============================================================
   BUSCAR DIRECCIÓN
============================================================ */

function buscarDireccionParaParada(
    vehiculoId
) {

    cerrarMenusAnadirParada();


    if (
        typeof window.abrirBuscadorDireccion ===
        "function"
    ) {

        window.abrirBuscadorDireccion(
            vehiculoId
        );
    }
}


/* ============================================================
   PARADA DESDE MAPA
============================================================ */

/**
 * Crea una parada de tipo MAPA a partir de unas coordenadas y
 * aplica todos los efectos comunes: inserción, orden, autosave,
 * renderizado y recálculo de la ruta del vehículo.
 *
 * Es la única implementación del alta manual por coordenadas;
 * crearParadaDesdeMapa() delega aquí sin opciones.
 *
 * Sin opciones, el resultado es idéntico al alta manual desde
 * el mapa: id MAPA-<lat5>-<lng5>, nombre
 * "Punto en mapa · lat5, lng5" y origen "MAPA".
 *
 * @param {string} vehiculoId
 * @param {number} lat
 * @param {number} lng
 * @param {Object} [opciones]
 * @param {string} [opciones.id]     id de la parada; por defecto
 *                                   MAPA-<lat5>-<lng5>.
 * @param {string} [opciones.nombre] nombre visible; por defecto
 *                                   "Punto en mapa · lat5, lng5".
 * @param {string} [opciones.origen] marca de origen; por defecto
 *                                   "MAPA".
 * @returns {boolean} true si la parada se ha creado.
 */

function crearParadaDesdeCoordenadas(
    vehiculoId,
    lat,
    lng,
    opciones
) {

    /*
     * B4 · alta de parada bloqueada en rutas confirmadas.
     */
    if (
        bloquearModificacionPlan(
            planificacionDia[vehiculoId],
            "crear_parada"
        )
    ) {

        return {
            ok: false,
            motivo: "BLOQUEO_CONFIRMADA"
        };
    }


    const opcionesParada =
        opciones || {};


    const plan =
        planificacionDia[
            vehiculoId
        ];


    if (!plan) {

        alert(
            `No existe planificación para el vehículo ${vehiculoId}.`
        );

        return false;
    }


    /* coordenadasValidas() ya rechaza null, undefined, NaN,
       vacíos y valores fuera de rango. */

    if (
        !coordenadasValidas(
            lat,
            lng
        )
    ) {

        alert(
            "Las coordenadas del punto seleccionado no son válidas."
        );

        return false;
    }


    const latitud =
        Number(lat);


    const longitud =
        Number(lng);


    const id =
        opcionesParada.id
            ? String(opcionesParada.id)
            : `MAPA-${latitud.toFixed(5)}-${longitud.toFixed(5)}`;


    const nombre =
        opcionesParada.nombre
            ? String(opcionesParada.nombre)
            : `Punto en mapa · ${latitud.toFixed(5)}, ${longitud.toFixed(5)}`;


    const origen =
        opcionesParada.origen
            ? String(opcionesParada.origen)
            : "MAPA";


    plan.paradas.push({
        id: id,
        tipo: "MAPA",
        origen: origen,
        nombre: nombre,
        lat: latitud,
        lng: longitud,
        estado: "PLANIFICADO"
    });


    actualizarOrdenes(
        plan
    );

    marcarPlanificacionModificada(
        plan
    );

    renderizarPlanificacion();


    if (
        typeof actualizarRutaEnMapa ===
            "function"
    ) {

        actualizarRutaEnMapa(
            plan
        );
    }


    if (
        typeof dibujarRutas ===
            "function"
    ) {

        dibujarRutas();
    }


    /* El recálculo puede fallar si OSRM no está disponible;
       la parada ya está creada, ordenada y renderizada. */

    recalcularYActualizarPlanificacionVehiculo(
        vehiculoId
    );


    return true;
}


/**
 * Alta manual de una parada seleccionando un punto en el mapa.
 *
 * Delega en crearParadaDesdeCoordenadas() sin opciones, de modo
 * que conserva exactamente el id, el nombre, el origen y todos
 * los efectos que tenía cuando era autónoma.
 *
 * @param {string} vehiculoId
 * @param {number} lat
 * @param {number} lng
 * @returns {boolean}
 */

function crearParadaDesdeMapa(
    vehiculoId,
    lat,
    lng
) {

    return crearParadaDesdeCoordenadas(
        vehiculoId,
        lat,
        lng
    );
}


/* ============================================================
AÑADIR PARADA SELECCIONADA
============================================================ */
function anadirParadaSeleccionada(
vehiculoId,
tipo,
elementoId
) {
const plan =
     planificacionDia[
         vehiculoId
     ];
 if (!plan) {
     return;
 }
 if (
     bloquearModificacionPlan(
         plan,
         "anadir_parada"
     )
 ) {
     return;
 }
 if (!elementoId) {
     alert(
         "Selecciona un elemento."
     );
     return;
 }
 /* --------------------------------------------------------
    AVISO · F1: lógica única compartida con el panel
 -------------------------------------------------------- */
 if (
     String(
         tipo
     ).toUpperCase() ===
     "AVISO"
 ) {
     return incorporarAvisoAPlan(
         vehiculoId,
         elementoId
     );
 }
 /* --------------------------------------------------------
    PUNTO HABITUAL
 -------------------------------------------------------- */
 if (
     String(
         tipo
     ).toUpperCase() ===
     "PUNTO"
 ) {
     const datos =
         obtenerDatosAplicacion();
     const puntos =
         Array.isArray(
             datos.PUNTOS_RECOGIDA
         )
             ? datos.PUNTOS_RECOGIDA
             : [];
     const punto =
         puntos.find(
             p => {
                 const id =
                     p.id_punto ||
                     p.id ||
                     p.ID_PUNTO;
                 return (
                     String(id) ===
                     String(
                         elementoId
                     )
                 );
             }
         );
     if (!punto) {
         alert(
             "No se ha encontrado el punto."
         );
         return;
     }
     const puntoId =
         punto.id_punto ||
         punto.id ||
         punto.ID_PUNTO;
     const existe =
         plan.paradas.some(
             parada => {
                 return (
                     String(
                         parada.tipo
                     ).toUpperCase() ===
                         "PUNTO" &&
                     String(
                         parada.puntoId
                     ) ===
                         String(
                             puntoId
                         )
                 );
             }
         );
     if (existe) {
         alert(
             "Este punto ya está incluido en la ruta."
         );
         return;
     }
     plan.paradas.push({
         id:
             `PUNTO-${puntoId}`,
         puntoId:
             puntoId,
         tipo:
             "PUNTO",
         nombre:
             punto.nombre ||
             punto.nombre_punto ||
             punto.descripcion ||
             "Punto de recogida",
         municipio:
             punto.municipio ||
             "",
         lat:
             obtenerLat(
                 punto
             ),
         lng:
             obtenerLng(
                 punto
             ),
         estado:
             "PLANIFICADO",
         origen:
             "PUNTO"
     });
 }
 actualizarOrdenes(
     plan
 );
 marcarPlanificacionModificada(
     plan
 );
 cerrarMenusAnadirParada();
 renderizarPlanificacion();
 if (
     typeof actualizarRutaEnMapa ===
     "function"
 ) {
     actualizarRutaEnMapa(
         plan
     );
 }
 if (
     typeof dibujarRutas ===
     "function"
 ) {
     dibujarRutas();
 }
 
 // NUEVA LLAMADA A RECALCULO AUTOMÁTICO
 recalcularYActualizarPlanificacionVehiculo(vehiculoId);
}


/* ============================================================
   INFORMACIÓN DE LA FICHA DE PARADA
============================================================ */

/**
 * Indica si una parada se ha creado desde el buscador de
 * direcciones durante esta misma sesión.
 *
 * "origen" es un dato de sesión: no forma parte del payload
 * que se envía al backend (construirPayloadPlanificacion()
 * solo copia orden, tipo, avisoId, puntoId, nombre, estado,
 * lat y lng). Tras recargar, la parada se comporta como una
 * ubicación normal.
 *
 * @param {Object} parada
 * @returns {boolean}
 */

function esParadaOrigenPhoton(parada) {

    if (!parada) {

        return false;
    }


    return (
        String(
            parada.origen || ""
        ).toUpperCase() ===
        "PHOTON"
    );
}


/**
 * Determina el título y la información secundaria que debe
 * mostrar la ficha de una parada en "RUTA PROPUESTA".
 *
 * Función pura: solo consulta la propia parada y los catálogos
 * existentes. Nunca modifica datos ni inventa información
 * ambigua.
 *
 * Reglas:
 *  - MAPA:  secundaria fija "Ubicación"; "Dirección (Photon)"
 *           solo si la parada se creó en esta sesión desde el
 *           buscador de direcciones (origen de sesión).
 *  - PUNTO: "Punto habitual · municipio", usando el municipio
 *           de la parada o recuperándolo de forma segura por
 *           puntoId (nunca por nombre).
 *  - AVISO: especie/cantidad propias de la parada; si faltan,
 *           se recupera el aviso por avisoId/id_aviso. Solo
 *           cuando la parada NO lleva avisoId se localiza el
 *           aviso por nombre, con coincidencia exacta y única.
 *
 * @param {Object} parada
 * @returns {{titulo: string, secundaria: string}}
 */
function obtenerInfoParada(parada) {

    if (!parada) {
        return {
            titulo: "Parada sin nombre",
            secundaria: ""
        };
    }


    const tipo =
        String(
            parada.tipo ||
            ""
        ).toUpperCase();


    const titulo =
        parada.nombre ||
        "Parada sin nombre";


    // ------------------------------------------------------
    // MAPA
    // ------------------------------------------------------

    if (tipo === "MAPA") {

        return {
            titulo,
            secundaria: esParadaOrigenPhoton(parada)
                ? "Dirección (Photon)"
                : "Ubicación"
        };
    }


    // ------------------------------------------------------
    // PUNTO
    // ------------------------------------------------------

    if (tipo === "PUNTO") {

        let municipio =
            parada.municipio ||
            "";


        if (!municipio) {

            const puntoId =
                parada.puntoId ||
                parada.id_punto ||
                null;


            if (puntoId) {

                const datos =
                    obtenerDatosAplicacion();

                const puntos =
                    Array.isArray(
                        datos.PUNTOS_RECOGIDA
                    )
                        ? datos.PUNTOS_RECOGIDA
                        : [];

                const punto =
                    puntos.find(
                        elemento => {

                            const id =
                                elemento.id_punto ||
                                elemento.id ||
                                elemento.ID_PUNTO;

                            return (
                                String(id) ===
                                String(puntoId)
                            );
                        }
                    );

                municipio =
                    punto
                        ? punto.municipio || ""
                        : "";
            }
        }

        return {
            titulo,
            secundaria: municipio
                ? `Punto habitual · ${municipio}`
                : "Punto habitual"
        };
    }


    // ------------------------------------------------------
    // AVISO
    // ------------------------------------------------------

    if (tipo === "AVISO") {

        let especie =
            parada.especie ||
            parada.especie_reportada ||
            "";

        let cantidad =
            parada.cantidad ??
            parada.numero_animales ??
            null;


        if (!especie) {

            const avisoId =
                parada.avisoId ??
                parada.id_aviso ??
                null;

            let aviso = null;


            if (
                avisoId !== null &&
                avisoId !== undefined &&
                String(avisoId) !== ""
            ) {

                // Recuperación segura por identificador.
                aviso =
                    encontrarAvisoPorId(
                        avisoId
                    );

            } else {

                /*
                 * Planificación antigua sin avisoId:
                 * solo se admite coincidencia EXACTA de nombre
                 * y UNA ÚNICA coincidencia. Con más de una no
                 * se inventa información.
                 */

                const coincidencias =
                    obtenerTodosAvisos()
                        .filter(
                            elemento =>
                                String(
                                    obtenerPuntoAviso(
                                        elemento
                                    )
                                ) ===
                                String(titulo)
                        );

                if (
                    coincidencias.length === 1
                ) {

                    aviso =
                        coincidencias[0];
                }
            }


            if (aviso) {

                especie =
                    obtenerEspecieAviso(
                        aviso
                    );


                const cantidadCruda =
                    aviso.cantidad ??
                    aviso.numero_animales ??
                    aviso.animales ??
                    aviso.CANTIDAD ??
                    aviso.NUMERO_ANIMALES ??
                    null;

                const numeroCrudo =
                    Number(cantidadCruda);


                if (
                    cantidad === null &&
                    cantidadCruda !== null &&
                    String(cantidadCruda).trim() !== "" &&
                    Number.isFinite(numeroCrudo) &&
                    numeroCrudo > 0
                ) {

                    // Solo cantidades explícitas del aviso.
                    cantidad =
                        obtenerCantidadAviso(
                            aviso
                        );
                }
            }
        }


        /*
         * "Especie no indicada" no identifica al animal:
         * se trata como dato no disponible.
         */

        if (
            String(especie)
                .trim()
                .toUpperCase() ===
            "ESPECIE NO INDICADA"
        ) {

            especie = "";
        }


        especie =
            String(especie || "").trim();


        if (!especie) {

            // Sin dato seguro → sin información secundaria.
            return {
                titulo,
                secundaria: ""
            };
        }


        let secundaria =
            especie;

        const numero =
            Number(cantidad);


        if (
            cantidad !== null &&
            cantidad !== undefined &&
            Number.isFinite(numero) &&
            numero > 0
        ) {

            secundaria +=
                ` · ${numero} ${
                    numero === 1
                        ? "ejemplar"
                        : "ejemplares"
                }`;
        }

        return {
            titulo,
            secundaria
        };
    }


    return {
        titulo,
        secundaria: ""
    };
}


/* ============================================================
   CREAR HTML DE PARADA
============================================================ */

function crearParadaHTML(
    plan,
    parada,
    index
) {

    const tipo =
        String(
            parada.tipo ||
            ""
        ).toUpperCase();


    const esAviso =
        tipo === "AVISO";


    const esPhoton =
        esParadaOrigenPhoton(parada);


    const esMapa =
        tipo === "MAPA";


    const numero =
        index + 1;


    const latParada =
        obtenerLat(parada);


    const lngParada =
        obtenerLng(parada);


    const tieneUbicacion =
        coordenadasValidas(
            latParada,
            lngParada
        );


    /*
     * Título e información secundaria de la ficha:
     * única fuente de información (AVISO / PUNTO / MAPA).
     */

    const info =
        obtenerInfoParada(parada);


    const nombre =
        info.titulo;


    const estado =
        normalizarEstado(
            parada.estado
        );


    let claseEstado =
        "estado-parada";


    if (
        estado ===
        "ASIGNADO"
    ) {

        claseEstado +=
            " estado-asignado";
    }


    if (
        estado ===
        "RECOGIDO"
    ) {

        claseEstado +=
            " estado-recogido";
    }


    if (
        estado ===
        "PENDIENTE"
    ) {

        claseEstado +=
            " estado-pendiente";
    }


    /*
     * A-4 · hora estimada de llegada de esta parada. Solo se
     * muestra si el cálculo temporal está en estado OK y existe
     * un cálculo para la posición de la parada.
     */
    const calculosTemporales =
        plan.calculosTemporales;


    const calculoParada =
        calculosTemporales &&
        calculosTemporales.estado ===
            "OK" &&
        Array.isArray(
            calculosTemporales.paradas
        )
            ? calculosTemporales.paradas[index]
            : null;


    const horaLlegadaParada =
        calculoParada &&
        typeof calculoParada.horaLlegada ===
            "string" &&
        calculoParada.horaLlegada.indexOf(
            ":"
        ) >= 0
            ? calculoParada.horaLlegada
            : null;


    const textoHoraLlegada =
        horaLlegadaParada
            ? "Llegada estimada: " +
              horaLlegadaParada
            : "Llegada estimada: No disponible";


    return `

        <div
            class="parada-plan"
            data-parada-index="${index}"
            data-vehiculo-id="${escaparHTML(
                String(
                    plan.vehiculoId
                )
            )}"
            onclick="
                seleccionarParadaEnMapa(
                    '${escaparHTML(
                        String(
                            plan.vehiculoId
                        )
                    )}',
                    ${index}
                )
            "
        >

            <div
                class="numero-parada"
            >
                ${numero}
            </div>


            <div
                class="icono-parada"
            >
                ${
                    esAviso
                        ? "🔔"
                        : esPhoton
                            ? "🔎"
                            : "📍"
                }
            </div>


            <div
                class="informacion-parada"
            >

                <strong>
                    ${escaparHTML(
                        String(
                            nombre
                        )
                    )}
                </strong>


                ${
                    info.secundaria
                        ? `
                            <span
                                class="${
                                    esAviso
                                        ? "especie-parada detalles-parada"
                                        : "detalles-parada"
                                }"
                            >
                                ${escaparHTML(
                                    String(
                                        info.secundaria
                                    )
                                )}
                            </span>
                        `
                        : ""
                }


                <span
                    class="${claseEstado}"
                >
                    ${textoEstadoParada(
                        estado
                    )}
                </span>


                <span
                    class="hora-llegada-parada"
                    style="
                        display:block;
                        margin-top:2px;
                        font-size:11px;
                        font-weight:600;
                        opacity:0.9;
                    "
                >
                    ${escaparHTML(
                        textoHoraLlegada
                    )}
                </span>


                ${
                    parada.reconstruidaDesdeAviso === true
                        ? `
                            <span
                                style="
                                    display:inline-block;
                                    margin-top:4px;
                                    margin-left:4px;
                                    padding:1px 6px;
                                    border-radius:999px;
                                    background:#fff4e0;
                                    color:#7a4a00;
                                    font-size:11px;
                                    font-weight:600;
                                "
                            >
                                Reconstruida desde aviso
                            </span>
                        `
                        : ""
                }

            </div>


            <div
                class="acciones-parada"
                onclick="event.stopPropagation()"
            >

                <button
                    type="button"
                    title="Subir parada"
                    onclick="
                        subirParada(
                            '${escaparHTML(
                                String(
                                    plan.vehiculoId
                                )
                            )}',
                            ${index}
                        )
                    "
                    ${
                        index === 0
                            ? "disabled"
                            : ""
                    }
                >
                    ↑
                </button>


                <button
                    type="button"
                    title="Bajar parada"
                    onclick="
                        bajarParada(
                            '${escaparHTML(
                                String(
                                    plan.vehiculoId
                                )
                            )}',
                            ${index}
                        )
                    "
                    ${
                        index ===
                        (
                            plan.paradas.length -
                            1
                        )
                            ? "disabled"
                            : ""
                    }
                >
                    ↓
                </button>


                <button
                    type="button"
                    title="Eliminar parada"
                    onclick="
                        eliminarParada(
                            '${escaparHTML(
                                String(
                                    plan.vehiculoId
                                )
                            )}',
                            ${index}
                        )
                    "
                >
                    ×
                </button>


                <button
                    type="button"
                    title="${
                        tieneUbicacion
                            ? "Localizar parada en el mapa"
                            : "Esta parada no tiene ubicación disponible"
                    }"
                    onclick="
                        event.stopPropagation();
                        seleccionarParadaEnMapa(
                            '${escaparHTML(
                                String(
                                    plan.vehiculoId
                                )
                            )}',
                            ${index}
                        )
                    "
                    ${
                        tieneUbicacion
                            ? ""
                            : "disabled"
                    }
                >
                    ◎
                </button>


                ${
                    esMapa
                        ? `
                            <button
                                type="button"
                                title="Editar nombre del punto"
                                onclick="
                                    editarNombreParada(
                                        '${escaparHTML(
                                            String(
                                                plan.vehiculoId
                                            )
                                        )}',
                                        ${index}
                                    )
                                "
                            >
                                ✎
                            </button>
                        `
                        : ""
                }

            </div>

        </div>

    `;
}


/* ============================================================
   EDITAR NOMBRE DE PUNTOS CREADOS EN MAPA
============================================================ */

/**
 * Permite renombrar una parada de tipo MAPA mediante prompt().
 *
 * Solo se modifica parada.nombre: ni coordenadas, ni orden,
 * ni estado. Si el usuario cancela o deja el campo vacío,
 * no se cambia nada.
 *
 * @param {string} vehiculoId
 * @param {number} index
 * @returns {boolean} true si el nombre cambió
 */
function editarNombreParada(
    vehiculoId,
    index
) {

    const plan =
        planificacionDia[
            vehiculoId
        ];


    /*
     * B4 · modificar una parada (nombre) es contenido confirmado.
     */
    if (
        bloquearModificacionPlan(
            plan,
            "editar_parada"
        )
    ) {

        return false;
    }


    if (
        !plan ||
        !Array.isArray(
            plan.paradas
        )
    ) {
        return false;
    }


    const parada =
        plan.paradas[
            index
        ];


    if (!parada) {
        return false;
    }


    // Solo las paradas MAPA tienen nombre editable.
    if (
        String(
            parada.tipo ||
            ""
        ).toUpperCase() !==
        "MAPA"
    ) {
        return false;
    }


    const nombreAnterior =
        parada.nombre || "";


    const respuesta =
        prompt(
            "Nombre del punto",
            nombreAnterior
        );


    // Cancelado → no se modifica nada.
    if (respuesta === null) {
        return false;
    }


    const nombreNuevo =
        String(respuesta).trim();


    if (!nombreNuevo) {

        alert(
            "El nombre no puede estar vacío. Se conserva el nombre anterior."
        );

        return false;
    }


    if (nombreNuevo === nombreAnterior) {
        return false;
    }


    // Único campo modificado.
    parada.nombre =
        nombreNuevo;


    marcarPlanificacionModificada(
        plan
    );


    renderizarPlanificacion();


    return true;
}


/* ============================================================
   SELECCIÓN / CENTRADO EN MAPA
============================================================ */

function seleccionarParadaEnMapa(
    vehiculoId,
    index
) {

    const plan =
        planificacionDia[
            vehiculoId
        ];


    if (!plan) {
        return;
    }


    const parada =
        plan.paradas[
            index
        ];


    if (!parada) {
        return;
    }


    if (
        typeof window.centrarParadaEnMapa ===
        "function"
    ) {

        window.centrarParadaEnMapa(
            parada
        );

        return;
    }


    if (
        typeof mapa !==
            "undefined" &&
        mapa &&
        typeof mapa.setView ===
            "function" &&
        coordenadasValidas(
            obtenerLat(
                parada
            ),
            obtenerLng(
                parada
            )
        )
    ) {

        mapa.setView(
            [
                obtenerLat(
                    parada
                ),
                obtenerLng(
                    parada
                )
            ],
            14
        );
    }
}


function centrarVehiculoDesdePlan(
    vehiculoId
) {

    if (
        typeof window.centrarVehiculoEnMapa ===
        "function"
    ) {

        window.centrarVehiculoEnMapa(
            vehiculoId
        );

        return;
    }


    if (
        typeof window.centrarVehiculo ===
        "function"
    ) {

        window.centrarVehiculo(
            vehiculoId
        );
    }
}


/* ============================================================
   ELIMINAR PARADA
============================================================ */

function eliminarParada(
    vehiculoId,
    index
) {

    const plan =
        planificacionDia[
            vehiculoId
        ];


    if (!plan) {
        return;
    }


    /*
     * B4 · la baja se comprueba ANTES de tocar la parada y antes
     * de devolver el aviso a la cola: una ruta confirmada no
     * cambia ni sus paradas ni el estado de sus avisos.
     */
    if (
        bloquearModificacionPlan(
            plan,
            "eliminar_parada"
        )
    ) {

        return;
    }


    const parada =
        plan.paradas[
            index
        ];


    if (!parada) {
        return;
    }


    const confirmar =
        confirm(
            `¿Eliminar la parada "${parada.nombre}" de la planificación?`
        );


    if (!confirmar) {
        return;
    }


    if (
        String(
            parada.tipo
        ).toUpperCase() ===
        "AVISO"
    ) {

        const aviso =
            encontrarAvisoPorId(
                parada.avisoId
            );


        if (
            aviso &&
            normalizarEstado(
                aviso.estado
            ) !==
                "RECOGIDO"
        ) {

            aviso.estado =
                "PENDIENTE";


            delete aviso.vehiculo_id;

            delete aviso.vehiculo;
        }
    }


    plan.paradas.splice(
        index,
        1
    );


    actualizarOrdenes(
        plan
    );


    marcarPlanificacionModificada(
        plan
    );


    invalidarCalculosPlanificacion(
        plan
    );


    renderizarAvisosPendientes();

    renderizarPlanificacion();


    if (
        typeof renderizarAvisos ===
        "function"
    ) {

        renderizarAvisos();
    }


    if (
        typeof dibujarAvisos ===
        "function"
    ) {

        dibujarAvisos();
    }


    if (
        typeof dibujarRutas ===
        "function"
    ) {

        dibujarRutas();
    }


    recalcularYActualizarPlanificacionVehiculo(
        vehiculoId
    );
}


/* ============================================================
   INVALIDAR CÁLCULOS OBSOLETOS · FASE A
============================================================ */

/*
 * Después de un cambio estructural (subir, bajar, eliminar) o
 * de reconstruir la planificación por un día nuevo, los cálculos
 * anteriores dejan de representar la ruta actual. Se invalidan
 * antes de lanzar el nuevo cálculo para que nunca se presenten
 * como vigentes. El nuevo cálculo los regenera.
 */
function invalidarVersionesCalculoPlanificacion() {

    /*
     * BLOQUE 8 · sube de forma monótona la versión de todos
     * los cálculos conocidos. No se reinicia el mapa: reiniciar
     * permitiría que una respuesta antigua (versión 1) volviera
     * a coincidir con un cálculo nuevo del día siguiente.
     */
    Object.keys(
        versionesRecalculoPlanificacion || {}
    ).forEach(
        function(vehiculoId) {

            versionesRecalculoPlanificacion[
                vehiculoId
            ] =
                (
                    Number(
                        versionesRecalculoPlanificacion[
                            vehiculoId
                        ]
                    ) || 0
                ) + 1;
        }
    );
}


function invalidarCalculosPlanificacion(
    plan
) {

    if (!plan) {
        return;
    }


    /*
     * BLOQUE 8 · una respuesta de OSRM iniciada antes de este
     * cambio estructural ya no representa la ruta actual. Se
     * invalida su versión para que no pueda volver a escribir
     * los cálculos que se están limpiando.
     */
    if (
        plan.vehiculoId &&
        planificacionDia[
            String(plan.vehiculoId)
        ] === plan
    ) {

        /*
         * A-1.3b · el cambio estructural invalida el cálculo en
         * vuelo de ESTE plan: se aborta su petición OSRM antes
         * de subir la versión. Nunca se tocan otros vehículos.
         */
        cancelarCalculoOSRM(
            String(plan.vehiculoId)
        );


        versionesRecalculoPlanificacion[
            String(plan.vehiculoId)
        ] =
            (
                Number(
                    versionesRecalculoPlanificacion[
                        String(plan.vehiculoId)
                    ]
                ) || 0
            ) + 1;
    }


    plan.calculosRuta =
        null;

    plan.calculosTemporales =
        null;

    plan.horaRegresoEstimada =
        null;
}


/* ============================================================
   SUBIR / BAJAR PARADA
============================================================ */

function subirParada(
    vehiculoId,
    index
) {

    const plan =
        planificacionDia[
            vehiculoId
        ];


    /*
     * B4 · el orden de las paradas es contenido confirmado.
     */
    if (
        bloquearModificacionPlan(
            plan,
            "subir_parada"
        )
    ) {

        return false;
    }


    if (
        !plan ||
        index <= 0 ||
        index >=
            plan.paradas.length
    ) {
        return;
    }


    const temporal =
        plan.paradas[
            index - 1
        ];


    plan.paradas[
        index - 1
    ] =
        plan.paradas[
            index
        ];


    plan.paradas[
        index
    ] =
        temporal;


    actualizarOrdenes(
        plan
    );


    marcarPlanificacionModificada(
        plan
    );


    invalidarCalculosPlanificacion(
        plan
    );


    renderizarPlanificacion();


    if (
        typeof dibujarRutas ===
        "function"
    ) {

        dibujarRutas();
    }


    recalcularYActualizarPlanificacionVehiculo(
        vehiculoId
    );
}


function bajarParada(
    vehiculoId,
    index
) {

    const plan =
        planificacionDia[
            vehiculoId
        ];


    /*
     * B4 · el orden de las paradas es contenido confirmado.
     */
    if (
        bloquearModificacionPlan(
            plan,
            "bajar_parada"
        )
    ) {

        return false;
    }


    if (
        !plan ||
        index < 0 ||
        index >=
            plan.paradas.length - 1
    ) {
        return;
    }


    const temporal =
        plan.paradas[
            index + 1
        ];


    plan.paradas[
        index + 1
    ] =
        plan.paradas[
            index
        ];


    plan.paradas[
        index
    ] =
        temporal;


    actualizarOrdenes(
        plan
    );


    marcarPlanificacionModificada(
        plan
    );


    invalidarCalculosPlanificacion(
        plan
    );


    renderizarPlanificacion();


    if (
        typeof dibujarRutas ===
        "function"
    ) {

        dibujarRutas();
    }


    recalcularYActualizarPlanificacionVehiculo(
        vehiculoId
    );
}


/* ============================================================
   ORDENES
============================================================ */

function actualizarOrdenes(
    plan
) {

    if (
        !plan ||
        !Array.isArray(
            plan.paradas
        )
    ) {
        return;
    }


    plan.paradas.forEach(
        (
            parada,
            index
        ) => {

            parada.orden =
                index + 1;
        }
    );
}


/* ============================================================
   OPTIMIZACIÓN DE RUTA
============================================================ */

/* El punto CRF se resuelve siempre desde la configuración centralizada. */


function informarOptimizacionRuta(
    tipo,
    texto
) {

    try {

        if (
            typeof mostrarNotificacionAviso ===
            "function"
        ) {

            mostrarNotificacionAviso(
                tipo,
                texto
            );

            return;
        }


        if (typeof alert === "function") {

            alert(texto);
        }

    } catch (error) {

        if (
            typeof console !== "undefined" &&
            typeof console.warn === "function"
        ) {

            console.warn(
                "No se pudo mostrar el aviso de optimización.",
                error
            );
        }
    }
}


/*
 * A-4 · Distancia legible. Solo presentación: no recalcula
 * nada. 850 -> "850 m" · 2450 -> "2.5 km".
 */
function formatearDistanciaLegible(
    metros
) {

    var valor =
        Number(metros);


    if (
        metros === null ||
        metros === undefined ||
        metros === "" ||
        !Number.isFinite(valor) ||
        valor < 0
    ) {

        return "No disponible";
    }


    if (valor < 1000) {

        return Math.round(valor) + " m";
    }


    return (
        valor / 1000
    ).toFixed(1) + " km";
}


function formatearDistanciaOptimizacion(
    metros
) {

    const valor =
        Number(metros);


    if (!Number.isFinite(valor)) {

        return "—";
    }


    return (
        (valor / 1000).toFixed(2) +
        " km"
    );
}


function formatearDuracionOptimizacion(
    segundos
) {

    const valor =
        Number(segundos);


    if (!Number.isFinite(valor)) {

        return "—";
    }


    const minutosTotales =
        Math.max(
            0,
            Math.round(valor / 60)
        );


    const horas =
        Math.floor(
            minutosTotales / 60
        );


    const minutos =
        minutosTotales % 60;


    return horas > 0
        ? horas + " h " + minutos + " min"
        : minutos + " min";
}


function obtenerResumenMetricasOptimizacion(
    metricas
) {

    return (
        "Distancia: " +
        formatearDistanciaOptimizacion(
            metricas.distanciaMetros
        ) +
        " · Duración de conducción: " +
        formatearDuracionOptimizacion(
            metricas.duracionSegundos
        )
    );
}


function formatearOrdenParadasOptimizacion(
    paradas
) {

    return paradas.map(
        (
            parada,
            indice
        ) => {

            const info =
                typeof obtenerInfoParada ===
                "function"
                    ? obtenerInfoParada(parada)
                    : null;


            const titulo =
                info &&
                info.titulo
                    ? info.titulo
                    : (
                        parada &&
                        parada.nombre
                    ) || "Parada sin nombre";


            const avisoId =
                parada &&
                (
                    parada.avisoId ||
                    parada.id_aviso ||
                    parada.idAviso
                );


            return (
                (indice + 1) +
                ". " +
                (
                    avisoId
                        ? "#" + avisoId + " · "
                        : ""
                ) +
                titulo
            );
        }
    ).join("\n");
}


function obtenerCoordenadasOptimizacion(
    paradas
) {

    return paradas.map(
        (
            parada,
            indice
        ) => {

            const lat =
                obtenerLat(parada);

            const lng =
                obtenerLng(parada);


            if (
                !Number.isFinite(lat) ||
                !Number.isFinite(lng) ||
                Math.abs(lat) > 90 ||
                Math.abs(lng) > 180
            ) {

                throw new Error(
                    "La parada " +
                    (indice + 1) +
                    " no tiene coordenadas válidas."
                );
            }


            return {
                lat,
                lng
            };
        }
    );
}


function calcularDistanciaRutaOptimizacion(
    orden,
    coordenadas,
    origen
) {

    if (!Array.isArray(orden) || orden.length === 0) {

        return 0;
    }


    let total =
        calcularDistanciaKm(
            origen.lat,
            origen.lng,
            coordenadas[orden[0]].lat,
            coordenadas[orden[0]].lng
        );


    for (
        let i = 0;
        i < orden.length - 1;
        i++
    ) {

        total +=
            calcularDistanciaKm(
                coordenadas[orden[i]].lat,
                coordenadas[orden[i]].lng,
                coordenadas[orden[i + 1]].lat,
                coordenadas[orden[i + 1]].lng
            );
    }


    const ultima =
        coordenadas[
            orden[orden.length - 1]
        ];


    total +=
        calcularDistanciaKm(
            ultima.lat,
            ultima.lng,
            origen.lat,
            origen.lng
        );


    return total;
}


function calcularOrdenOptimizadoParadas(
    paradas
) {

    const indices =
        paradas.map(
            (
                _parada,
                indice
            ) => indice
        );


    if (indices.length < 2) {

        return indices;
    }


    const coordenadas =
        obtenerCoordenadasOptimizacion(
            paradas
        );

    const origen =
        obtenerPuntoCRF('salida');


    /* Vecino más cercano desde el CRF. */
    const pendientes =
        indices.slice();

    let orden = [];

    let actual =
        origen;


    while (pendientes.length > 0) {

        let mejorPosicion = 0;
        let mejorDistancia = Infinity;


        for (
            let posicion = 0;
            posicion < pendientes.length;
            posicion++
        ) {

            const indice =
                pendientes[posicion];

            const distancia =
                calcularDistanciaKm(
                    actual.lat,
                    actual.lng,
                    coordenadas[indice].lat,
                    coordenadas[indice].lng
                );


            if (distancia < mejorDistancia) {

                mejorDistancia =
                    distancia;

                mejorPosicion =
                    posicion;
            }
        }


        const indiceElegido =
            pendientes.splice(
                mejorPosicion,
                1
            )[0];


        orden.push(
            indiceElegido
        );


        actual =
            coordenadas[indiceElegido];
    }


    /* Mejora 2-opt sobre el orden anterior. */
    let mejorDistancia =
        calcularDistanciaRutaOptimizacion(
            orden,
            coordenadas,
            origen
        );

    let mejorado = true;
    let iteraciones = 0;

    const maxIteraciones =
        Math.max(
            10,
            orden.length * 3
        );


    while (
        mejorado &&
        iteraciones < maxIteraciones
    ) {

        mejorado = false;
        iteraciones++;


        for (
            let i = 0;
            i < orden.length - 1;
            i++
        ) {

            for (
                let j = i + 1;
                j < orden.length;
                j++
            ) {

                const candidato =
                    orden
                        .slice(0, i + 1)
                        .concat(
                            orden
                                .slice(i + 1, j + 1)
                                .reverse()
                        )
                        .concat(
                            orden.slice(j + 1)
                        );


                const distanciaCandidato =
                    calcularDistanciaRutaOptimizacion(
                        candidato,
                        coordenadas,
                        origen
                    );


                if (
                    distanciaCandidato + 1e-9 <
                    mejorDistancia
                ) {

                    orden = candidato;
                    mejorDistancia = distanciaCandidato;
                    mejorado = true;
                }
            }
        }
    }


    return orden;
}


function mismaOrdenParadasOptimizacion(
    primera,
    segunda
) {

    if (
        !Array.isArray(primera) ||
        !Array.isArray(segunda) ||
        primera.length !== segunda.length
    ) {

        return false;
    }


    for (
        let i = 0;
        i < primera.length;
        i++
    ) {

        if (primera[i] !== segunda[i]) {

            return false;
        }
    }


    return true;
}


function validarParadasOptimizacion(
    originales,
    candidatas
) {

    if (
        !Array.isArray(originales) ||
        !Array.isArray(candidatas) ||
        originales.length !== candidatas.length
    ) {

        return false;
    }


    const restantes =
        originales.slice();


    for (const parada of candidatas) {

        const posicion =
            restantes.indexOf(parada);


        if (posicion === -1) {

            return false;
        }


        restantes.splice(
            posicion,
            1
        );
    }


    return restantes.length === 0;
}


function construirPuntosRutaOptimizacion(
    paradas
) {

    const coordenadas =
        obtenerCoordenadasOptimizacion(
            paradas
        );


    return [
        obtenerPuntoCRF('salida'),
        ...coordenadas,
        obtenerPuntoCRF('regreso')
    ];
}


async function calcularMetricasRutaOSRM(
    paradas
) {

    const motor =
        typeof obtenerRutaOSRM ===
        "function"
            ? obtenerRutaOSRM
            : (
                typeof window !== "undefined" &&
                typeof window.obtenerRutaOSRM ===
                "function"
                    ? window.obtenerRutaOSRM
                    : null
            );


    if (typeof motor !== "function") {

        throw new Error(
            "El motor OSRM no está disponible."
        );
    }


    const puntos =
        construirPuntosRutaOptimizacion(
            paradas
        );


    let distanciaMetros = 0;
    let duracionSegundos = 0;


    for (
        let i = 0;
        i < puntos.length - 1;
        i++
    ) {

        const resultado =
            await motor(
                puntos[i],
                puntos[i + 1]
            );


        const distancia =
            Number(
                resultado &&
                resultado.distanciaMetros
            );

        const duracion =
            Number(
                resultado &&
                resultado.duracionSegundos
            );


        if (
            !Number.isFinite(distancia) ||
            !Number.isFinite(duracion)
        ) {

            throw new Error(
                "OSRM devolvió un tramo sin distancia o duración válidas."
            );
        }


        distanciaMetros += distancia;
        duracionSegundos += duracion;
    }


    return {
        distanciaMetros,
        duracionSegundos
    };
}


function obtenerMetricasRutaActual(
    plan,
    paradas
) {

    const calculos =
        plan &&
        plan.calculosRuta;


    if (
        !calculos ||
        calculos.estado !== "OK" ||
        !Array.isArray(calculos.tramos) ||
        calculos.tramos.length !== paradas.length + 1
    ) {

        return null;
    }


    const puntos =
        construirPuntosRutaOptimizacion(
            paradas
        );


    let distanciaMetros = 0;
    let duracionSegundos = 0;


    for (
        let i = 0;
        i < calculos.tramos.length;
        i++
    ) {

        const tramo =
            calculos.tramos[i];


        if (
            !tramo ||
            tramo.estado !== "OK" ||
            !tramo.origen ||
            !tramo.destino
        ) {

            return null;
        }


        const distancia =
            Number(
                tramo.distanciaMetros
            );

        const duracion =
            Number(
                tramo.duracionSegundos
            );


        if (
            !Number.isFinite(distancia) ||
            !Number.isFinite(duracion)
        ) {

            return null;
        }


        const mismoOrigen =
            Math.abs(
                Number(tramo.origen.lat) -
                puntos[i].lat
            ) < 1e-6 &&
            Math.abs(
                Number(tramo.origen.lng) -
                puntos[i].lng
            ) < 1e-6;


        const mismoDestino =
            Math.abs(
                Number(tramo.destino.lat) -
                puntos[i + 1].lat
            ) < 1e-6 &&
            Math.abs(
                Number(tramo.destino.lng) -
                puntos[i + 1].lng
            ) < 1e-6;


        if (!mismoOrigen || !mismoDestino) {

            return null;
        }


        distanciaMetros += distancia;
        duracionSegundos += duracion;
    }


    return {
        distanciaMetros,
        duracionSegundos
    };
}


function mostrarDialogoComparacionOptimizacion(
    vehiculoId,
    paradasOriginales,
    paradasOptimizadas,
    metricasOriginal,
    metricasOptimizada
) {

    return new Promise(
        resolve => {

            if (
                typeof document === "undefined" ||
                !document.body
            ) {

                resolve(false);

                return;
            }


            const fondo =
                document.createElement("div");

            fondo.id =
                "dialogo-optimizacion-ruta";

            fondo.setAttribute(
                "role",
                "dialog"
            );

            fondo.setAttribute(
                "aria-modal",
                "true"
            );

            fondo.style.cssText =
                "position:fixed;inset:0;z-index:10004;" +
                "background:rgba(0,0,0,0.65);display:flex;" +
                "align-items:center;justify-content:center;padding:16px;";


            const panel =
                document.createElement("div");

            panel.style.cssText =
                "background:#fff;color:#222;max-width:680px;width:100%;" +
                "max-height:85vh;overflow:auto;border-radius:12px;" +
                "padding:20px;box-shadow:0 10px 30px rgba(0,0,0,0.35);";


            const titulo =
                document.createElement("h2");

            titulo.textContent =
                "Comparación de ruta · " +
                String(vehiculoId);

            titulo.style.cssText =
                "margin:0 0 12px 0;font-size:1.25rem;";


            const intro =
                document.createElement("p");

            intro.textContent =
                "Se ha calculado una propuesta con OSRM. " +
                "La ruta original no se ha modificado.";

            intro.style.cssText =
                "margin:0 0 12px 0;line-height:1.45;";


            const resumen =
                document.createElement("pre");

            resumen.textContent =
                "RUTA ORIGINAL\n" +
                obtenerResumenMetricasOptimizacion(
                    metricasOriginal
                ) +
                "\n\nRUTA OPTIMIZADA\n" +
                obtenerResumenMetricasOptimizacion(
                    metricasOptimizada
                );

            resumen.style.cssText =
                "background:#f4f6f8;border:1px solid #d9dee3;" +
                "border-radius:8px;padding:12px;margin:0 0 12px 0;" +
                "white-space:pre-wrap;font-family:inherit;line-height:1.5;";


            const advertencia =
                document.createElement("p");

            const avisos = [];


            if (
                metricasOptimizada.distanciaMetros >
                metricasOriginal.distanciaMetros + 1
            ) {

                avisos.push(
                    "La distancia empeora respecto a la ruta original."
                );
            }


            if (
                metricasOptimizada.duracionSegundos >
                metricasOriginal.duracionSegundos + 1
            ) {

                avisos.push(
                    "La duración empeora respecto a la ruta original."
                );
            }


            advertencia.textContent =
                avisos.join(" ");

            advertencia.style.cssText =
                "margin:0 0 12px 0;color:#b45309;font-weight:600;" +
                "line-height:1.45;";


            if (avisos.length === 0) {

                advertencia.style.display =
                    "none";
            }


            const tituloOrden =
                document.createElement("h3");

            tituloOrden.textContent =
                "Orden de paradas";

            tituloOrden.style.cssText =
                "margin:0 0 8px 0;font-size:1rem;";


            const orden =
                document.createElement("pre");

            orden.textContent =
                "ORIGINAL\n" +
                formatearOrdenParadasOptimizacion(
                    paradasOriginales
                ) +
                "\n\nOPTIMIZADO\n" +
                formatearOrdenParadasOptimizacion(
                    paradasOptimizadas
                );

            orden.style.cssText =
                "background:#fbfbfc;border:1px solid #e1e5e9;" +
                "border-radius:8px;padding:12px;margin:0 0 16px 0;" +
                "white-space:pre-wrap;font-family:inherit;line-height:1.5;";


            const acciones =
                document.createElement("div");

            acciones.style.cssText =
                "display:flex;gap:10px;justify-content:flex-end;" +
                "flex-wrap:wrap;";


            const botonCancelar =
                document.createElement("button");

            botonCancelar.type =
                "button";

            botonCancelar.textContent =
                "Conservar ruta original";

            botonCancelar.style.cssText =
                "background:#eef1f4;color:#263238;border:1px solid #c7ced4;" +
                "border-radius:8px;padding:10px 14px;font-weight:600;cursor:pointer;";


            const botonAceptar =
                document.createElement("button");

            botonAceptar.type =
                "button";

            botonAceptar.textContent =
                "Aceptar ruta optimizada";

            botonAceptar.style.cssText =
                "background:#15803d;color:#fff;border:0;" +
                "border-radius:8px;padding:10px 14px;font-weight:600;cursor:pointer;";


            let cerrado = false;


            const cerrar =
                aceptar => {

                    if (cerrado) {

                        return;
                    }

                    cerrado = true;


                    document.removeEventListener(
                        "keydown",
                        alPulsarTecla
                    );


                    if (fondo.parentNode) {

                        fondo.parentNode.removeChild(
                            fondo
                        );
                    }


                    resolve(
                        aceptar === true
                    );
                };


            const alPulsarTecla =
                event => {

                    if (event.key === "Escape") {

                        cerrar(false);
                    }
                };


            botonAceptar.addEventListener(
                "click",
                () => cerrar(true)
            );

            botonCancelar.addEventListener(
                "click",
                () => cerrar(false)
            );


            fondo.addEventListener(
                "click",
                event => {

                    if (event.target === fondo) {

                        cerrar(false);
                    }
                }
            );


            document.addEventListener(
                "keydown",
                alPulsarTecla
            );


            acciones.appendChild(
                botonCancelar
            );

            acciones.appendChild(
                botonAceptar
            );


            panel.appendChild(
                titulo
            );

            panel.appendChild(
                intro
            );

            panel.appendChild(
                resumen
            );

            panel.appendChild(
                advertencia
            );

            panel.appendChild(
                tituloOrden
            );

            panel.appendChild(
                orden
            );

            panel.appendChild(
                acciones
            );


            fondo.appendChild(
                panel
            );

            document.body.appendChild(
                fondo
            );


            botonAceptar.focus();
        }
    );
}


async function optimizarRutaVehiculo(
    vehiculoId
) {

    const plan =
        planificacionDia[
            vehiculoId
        ];


    /*
     * B4 · D-5: la optimización reordena paradas; no es una
     * modificación permitida de una ruta confirmada.
     */
    if (
        bloquearModificacionPlan(
            plan,
            "optimizar_ruta"
        )
    ) {

        return {
            ok: false,
            motivo: "BLOQUEO_CONFIRMADA",
            error: motivoBloqueoModificacionPlan(plan)
        };
    }


    if (!plan) {

        informarOptimizacionRuta(
            "error",
            "No existe planificación para el vehículo seleccionado."
        );

        return {
            ok: false,
            motivo: "SIN_PLAN"
        };
    }


    if (optimizacionRutaEnCurso !== null) {

        informarOptimizacionRuta(
            "info",
            "Ya hay una optimización de ruta en curso."
        );

        return {
            ok: false,
            motivo: "EN_CURSO"
        };
    }


    const paradasOriginales =
        Array.isArray(plan.paradas)
            ? plan.paradas.slice()
            : [];


    if (paradasOriginales.length < 2) {

        informarOptimizacionRuta(
            "info",
            "Añade al menos dos paradas para poder optimizar la ruta."
        );

        return {
            ok: false,
            motivo: "SIN_PARADAS_SUFICIENTES"
        };
    }


    optimizacionRutaEnCurso =
        String(vehiculoId);


    let aplicacionIniciada = false;

    let calculosRutaOriginal = null;
    let calculosTemporalesOriginal = null;
    let horaRegresoEstimadaOriginal = null;
    let modificadoOriginal = false;


    try {

        const ordenOptimizado =
            calcularOrdenOptimizadoParadas(
                paradasOriginales
            );


        const paradasOptimizadas =
            ordenOptimizado.map(
                indice =>
                    paradasOriginales[indice]
            );


        if (
            !validarParadasOptimizacion(
                paradasOriginales,
                paradasOptimizadas
            )
        ) {

            throw new Error(
                "La optimización generó un conjunto de paradas no válido."
            );
        }


        if (
            mismaOrdenParadasOptimizacion(
                paradasOriginales,
                paradasOptimizadas
            )
        ) {

            informarOptimizacionRuta(
                "info",
                "El orden actual ya es el mejor encontrado. " +
                "Se conserva la ruta original."
            );

            return {
                ok: false,
                motivo: "SIN_CAMBIO"
            };
        }


        informarOptimizacionRuta(
            "info",
            "Comparando la ruta original con la propuesta optimizada…"
        );


        const metricasOriginal =
            obtenerMetricasRutaActual(
                plan,
                paradasOriginales
            ) ||
            await calcularMetricasRutaOSRM(
                paradasOriginales
            );


        const metricasOptimizada =
            await calcularMetricasRutaOSRM(
                paradasOptimizadas
            );


        const hayMejora =
            metricasOptimizada.distanciaMetros <
            metricasOriginal.distanciaMetros - 1 ||
            metricasOptimizada.duracionSegundos <
            metricasOriginal.duracionSegundos - 1;


        if (!hayMejora) {

            informarOptimizacionRuta(
                "info",
                "No se ha encontrado una mejora en la ruta optimizada.\n\n" +
                "Original: " +
                obtenerResumenMetricasOptimizacion(
                    metricasOriginal
                ) +
                "\nOptimizada: " +
                obtenerResumenMetricasOptimizacion(
                    metricasOptimizada
                ) +
                "\n\nSe conserva la ruta original."
            );

            return {
                ok: false,
                motivo: "SIN_MEJORA",
                metricasOriginal,
                metricasOptimizada
            };
        }


        const aceptar =
            await mostrarDialogoComparacionOptimizacion(
                vehiculoId,
                paradasOriginales,
                paradasOptimizadas,
                metricasOriginal,
                metricasOptimizada
            );


        if (!aceptar) {

            informarOptimizacionRuta(
                "info",
                "Se conserva la ruta original."
            );

            return {
                ok: false,
                motivo: "CANCELADO",
                metricasOriginal,
                metricasOptimizada
            };
        }


        /*
         * Si la planificación o el orden cambiaron mientras se
         * comparaba la propuesta, no se aplica nada.
         *
         * B4 · tampoco se aplica si la ruta se confirmó durante
         * la comparación: el orden confirmado no cambia.
         */
        if (
            planificacionDia[vehiculoId] !== plan ||
            planConContenidoBloqueado(plan) ||
            !mismaOrdenParadasOptimizacion(
                paradasOriginales,
                plan.paradas || []
            )
        ) {

            informarOptimizacionRuta(
                "info",
                "La planificación cambió durante el cálculo. " +
                "No se aplica la ruta optimizada."
            );

            return {
                ok: false,
                motivo: "PLAN_CAMBIADO"
            };
        }


        calculosRutaOriginal =
            plan.calculosRuta;

        calculosTemporalesOriginal =
            plan.calculosTemporales;

        horaRegresoEstimadaOriginal =
            plan.horaRegresoEstimada;

        modificadoOriginal =
            plan.modificado === true;


        plan.paradas =
            paradasOptimizadas;

        aplicacionIniciada =
            true;


        actualizarOrdenes(
            plan
        );


        const resultadoRecalculo =
            await recalcularYActualizarPlanificacionVehiculo(
                vehiculoId
            );


        /*
         * A-1.3b · una edición del usuario canceló el cálculo: su
         * cambio ya está aplicado sobre estas paradas. No se
         * revierte nada, no se restauran las paradas originales y
         * no se informa de un error.
         */
        if (
            resultadoRecalculo &&
            resultadoRecalculo.estado === "CANCELADO"
        ) {

            informarOptimizacionRuta(
                "info",
                "La planificación cambió durante la optimización. " +
                "Se conserva el orden actual."
            );


            return {
                ok: false,
                motivo: "CANCELADO"
            };
        }


        const calculoOk =
            resultadoRecalculo &&
            resultadoRecalculo.estado === "OK" &&
            plan.calculosRuta &&
            plan.calculosRuta.estado === "OK" &&
            plan.calculosRuta.geometriaEstado === "OK" &&
            plan.calculosTemporales &&
            plan.calculosTemporales.estado === "OK";


        if (!calculoOk) {

            plan.paradas =
                paradasOriginales;

            actualizarOrdenes(
                plan
            );

            plan.calculosRuta =
                calculosRutaOriginal;

            plan.calculosTemporales =
                calculosTemporalesOriginal;

            plan.horaRegresoEstimada =
                horaRegresoEstimadaOriginal;

            plan.modificado =
                modificadoOriginal;

            aplicacionIniciada =
                false;


            if (
                typeof renderizarPlanificacion ===
                "function"
            ) {

                renderizarPlanificacion();
            }


            if (
                typeof dibujarRutas ===
                "function"
            ) {

                dibujarRutas();
            }


            informarOptimizacionRuta(
                "error",
                "No se pudo calcular la ruta optimizada. " +
                "Se conserva la ruta original."
            );

            return {
                ok: false,
                motivo: "ERROR_CALCULO",
                error:
                    resultadoRecalculo &&
                    resultadoRecalculo.error
                        ? resultadoRecalculo.error
                        : "El recálculo no devolvió una ruta válida."
            };
        }


        marcarPlanificacionModificada(
            plan
        );


        informarOptimizacionRuta(
            "exito",
            "Ruta optimizada aplicada. " +
            "Se ha programado el guardado de la planificación."
        );


        return {
            ok: true,
            metricasOriginal,
            metricasOptimizada
        };

    } catch (error) {

        if (aplicacionIniciada) {

            plan.paradas =
                paradasOriginales;

            actualizarOrdenes(
                plan
            );

            plan.calculosRuta =
                calculosRutaOriginal;

            plan.calculosTemporales =
                calculosTemporalesOriginal;

            plan.horaRegresoEstimada =
                horaRegresoEstimadaOriginal;

            plan.modificado =
                modificadoOriginal;

            aplicacionIniciada =
                false;


            if (
                typeof renderizarPlanificacion ===
                "function"
            ) {

                renderizarPlanificacion();
            }


            if (
                typeof dibujarRutas ===
                "function"
            ) {

                dibujarRutas();
            }
        }


        informarOptimizacionRuta(
            "error",
            "No se pudo optimizar la ruta. " +
            "Se conserva la ruta original.\n\n" +
            (
                error &&
                error.message
                    ? error.message
                    : "Error desconocido."
            )
        );


        return {
            ok: false,
            motivo: "ERROR",
            error:
                error &&
                error.message
                    ? error.message
                    : "Error desconocido."
        };

    } finally {

        optimizacionRutaEnCurso =
            null;
    }
}


async function reordenarParadas(
    vehiculoId
) {

    return optimizarRutaVehiculo(
        vehiculoId
    );
}


/* ============================================================
   ALTERNATIVAS DE TRAZADO
   ------------------------------------------------------------
   Una única consulta cubre la ruta completa:
   CRF -> paradas en su orden actual -> CRF.
   Nunca se reordena ninguna parada y ninguna alternativa se
   aplica sin una acción explícita del usuario.
============================================================ */

let previsualizacionAlternativasRuta = null;


function informarAlternativasRuta(
    tipo,
    texto
) {

    try {

        if (
            typeof mostrarNotificacionAviso ===
            "function"
        ) {

            mostrarNotificacionAviso(
                tipo,
                texto
            );

            return;
        }


        if (typeof alert === "function") {

            alert(texto);
        }

    } catch (error) {

        if (
            typeof console !== "undefined" &&
            typeof console.warn === "function"
        ) {

            console.warn(
                "No se pudo mostrar el aviso de alternativas de ruta.",
                error
            );
        }
    }
}


function obtenerMotorRutasOSRM() {

    if (typeof obtenerRutasOSRM === "function") {

        return obtenerRutasOSRM;
    }


    if (
        typeof window !== "undefined" &&
        typeof window.obtenerRutasOSRM === "function"
    ) {

        return window.obtenerRutasOSRM;
    }


    if (
        typeof globalThis !== "undefined" &&
        typeof globalThis.obtenerRutasOSRM === "function"
    ) {

        return globalThis.obtenerRutasOSRM;
    }


    return null;
}


function construirCalculosRutaAlternativa(
    puntos,
    ruta
) {

    if (
        !Array.isArray(puntos) ||
        puntos.length < 2 ||
        !ruta ||
        typeof ruta !== "object"
    ) {

        return null;
    }


    const legs =
        Array.isArray(ruta.legs)
            ? ruta.legs
            : [];


    if (legs.length !== puntos.length - 1) {

        return null;
    }


    const tramos = [];


    for (
        let indice = 0;
        indice < legs.length;
        indice++
    ) {

        const leg =
            legs[indice];

        const distancia =
            Number(
                leg &&
                leg.distance
            );

        const duracion =
            Number(
                leg &&
                leg.duration
            );


        if (
            !Number.isFinite(distancia) ||
            !Number.isFinite(duracion) ||
            distancia < 0 ||
            duracion < 0
        ) {

            return null;
        }


        tramos.push({
            origen: {
                lat: Number(
                    puntos[indice].lat
                ),
                lng: Number(
                    puntos[indice].lng
                )
            },
            destino: {
                lat: Number(
                    puntos[indice + 1].lat
                ),
                lng: Number(
                    puntos[indice + 1].lng
                )
            },
            estado: "OK",
            distanciaMetros: distancia,
            duracionSegundos: duracion
        });
    }


    const origen =
        puntos[0];

    const destino =
        puntos[puntos.length - 1];


    const geometria =
        extraerCoordenadasGeometriaOSRM(
            ruta,
            origen,
            destino
        );


    if (!geometriaValidaOSRM(geometria)) {

        return null;
    }


    return {
        estado: "OK",
        origenCRF: {
            lat: Number(origen.lat),
            lng: Number(origen.lng)
        },
        tramos: tramos,
        geometria: geometria,
        geometriaEstado: "OK"
    };
}


function construirAlternativasRutaDesdeOSRM(
    puntos,
    rutasOSRM
) {

    if (!Array.isArray(rutasOSRM)) {

        return [];
    }


    const alternativas = [];


    rutasOSRM.forEach(
        elemento => {

            const ruta =
                elemento &&
                typeof elemento === "object" &&
                elemento.ruta &&
                typeof elemento.ruta === "object"
                    ? elemento.ruta
                    : elemento;


            const calculosRuta =
                construirCalculosRutaAlternativa(
                    puntos,
                    ruta
                );


            if (!calculosRuta) {

                return;
            }


            let distanciaMetros =
                elemento &&
                Number.isFinite(
                    Number(
                        elemento.distanciaMetros
                    )
                )
                    ? Number(
                        elemento.distanciaMetros
                    )
                    : Number(
                        ruta.distance
                    );


            let duracionSegundos =
                elemento &&
                Number.isFinite(
                    Number(
                        elemento.duracionSegundos
                    )
                )
                    ? Number(
                        elemento.duracionSegundos
                    )
                    : Number(
                        ruta.duration
                    );


            if (
                !Number.isFinite(distanciaMetros) ||
                distanciaMetros < 0
            ) {

                distanciaMetros =
                    calculosRuta.tramos.reduce(
                        (total, tramo) =>
                            total +
                            tramo.distanciaMetros,
                        0
                    );
            }


            if (
                !Number.isFinite(duracionSegundos) ||
                duracionSegundos < 0
            ) {

                duracionSegundos =
                    calculosRuta.tramos.reduce(
                        (total, tramo) =>
                            total +
                            tramo.duracionSegundos,
                        0
                    );
            }


            if (
                !Number.isFinite(distanciaMetros) ||
                !Number.isFinite(duracionSegundos) ||
                distanciaMetros < 0 ||
                duracionSegundos < 0
            ) {

                return;
            }


            alternativas.push({
                indice:
                    alternativas.length,
                etiqueta:
                    alternativas.length === 0
                        ? "Ruta 1 · Principal"
                        : "Ruta " +
                            (alternativas.length + 1),
                distanciaMetros:
                    distanciaMetros,
                duracionSegundos:
                    duracionSegundos,
                geometria:
                    calculosRuta.geometria,
                calculosRuta:
                    calculosRuta,
                ruta:
                    ruta
            });
        }
    );


    return alternativas;
}


function limpiarPrevisualizacionAlternativasRuta() {

    const estado =
        previsualizacionAlternativasRuta;


    previsualizacionAlternativasRuta =
        null;


    if (!estado) {

        return;
    }


    try {

        if (
            estado.grupo &&
            typeof estado.grupo.remove === "function"
        ) {

            estado.grupo.remove();
        }

    } catch (error) {

        if (
            typeof console !== "undefined" &&
            typeof console.warn === "function"
        ) {

            console.warn(
                "No se pudo retirar la previsualización de trazados.",
                error
            );
        }
    }
}


function actualizarPrevisualizacionAlternativasRuta(
    indiceSeleccionado
) {

    const estado =
        previsualizacionAlternativasRuta;


    if (!estado) {

        return;
    }


    estado.indiceSeleccionado =
        indiceSeleccionado;


    estado.lineas.forEach(
        elemento => {

            const activa =
                elemento.indice ===
                indiceSeleccionado;


            try {

                elemento.linea.setStyle({
                    weight: activa
                        ? 8
                        : 4,
                    opacity: activa
                        ? 1
                        : 0.35,
                    dashArray: activa
                        ? null
                        : "7 7"
                });


                if (
                    activa &&
                    typeof elemento.linea.bringToFront ===
                        "function"
                ) {

                    elemento.linea.bringToFront();
                }

            } catch (error) {

                if (
                    typeof console !== "undefined" &&
                    typeof console.warn === "function"
                ) {

                    console.warn(
                        "No se pudo actualizar el estilo del trazado.",
                        error
                    );
                }
            }
        }
    );


    try {

        const seleccionada =
            estado.lineas.find(
                elemento =>
                    elemento.indice ===
                    indiceSeleccionado
            );


        if (
            seleccionada &&
            typeof mapa !== "undefined" &&
            mapa &&
            typeof mapa.fitBounds === "function" &&
            typeof seleccionada.linea.getBounds ===
                "function"
        ) {

            mapa.fitBounds(
                seleccionada.linea.getBounds(),
                {
                    padding: [24, 24],
                    maxZoom: 16
                }
            );
        }

    } catch (error) {

        if (
            typeof console !== "undefined" &&
            typeof console.warn === "function"
        ) {

            console.warn(
                "No se pudo centrar el mapa en el trazado seleccionado.",
                error
            );
        }
    }
}


function crearPrevisualizacionAlternativasRuta(
    alternativas,
    indiceSeleccionado
) {

    limpiarPrevisualizacionAlternativasRuta();


    if (
        !Array.isArray(alternativas) ||
        !alternativas.length ||
        typeof mapa === "undefined" ||
        !mapa ||
        typeof L === "undefined" ||
        !L ||
        typeof L.layerGroup !== "function" ||
        typeof L.polyline !== "function"
    ) {

        return null;
    }


    const colores = [
        "#1565C0",
        "#EF6C00",
        "#6A1B9A"
    ];

    const grupo =
        L.layerGroup();

    const lineas = [];


    alternativas.forEach(
        (alternativa, indice) => {

            if (
                !alternativa ||
                !Array.isArray(
                    alternativa.geometria
                ) ||
                alternativa.geometria.length < 2
            ) {

                return;
            }


            const linea =
                L.polyline(
                    alternativa.geometria,
                    {
                        color:
                            colores[
                                indice %
                                colores.length
                            ],
                        weight: 6,
                        opacity: 0.8,
                        dashArray: "8 6",
                        lineJoin: "round"
                    }
                );


            linea.addTo(grupo);


            lineas.push({
                indice: indice,
                linea: linea
            });
        }
    );


    if (!lineas.length) {

        return null;
    }


    try {

        grupo.addTo(mapa);

    } catch (error) {

        if (
            typeof console !== "undefined" &&
            typeof console.warn === "function"
        ) {

            console.warn(
                "No se pudo añadir la previsualización al mapa.",
                error
            );
        }

        return null;
    }


    previsualizacionAlternativasRuta = {
        grupo: grupo,
        lineas: lineas,
        indiceSeleccionado: null
    };


    actualizarPrevisualizacionAlternativasRuta(
        Number.isInteger(indiceSeleccionado)
            ? indiceSeleccionado
            : 0
    );


    return previsualizacionAlternativasRuta;
}


function mostrarDialogoAlternativasRuta(
    vehiculoId,
    alternativas,
    metricasActual,
    paradas
) {

    return new Promise(
        resolve => {

            if (
                typeof document === "undefined" ||
                !document.body
            ) {

                limpiarPrevisualizacionAlternativasRuta();

                resolve(null);

                return;
            }


            const fondo =
                document.createElement("div");

            fondo.id =
                "dialogo-alternativas-ruta";

            fondo.setAttribute(
                "role",
                "dialog"
            );

            fondo.setAttribute(
                "aria-modal",
                "true"
            );

            fondo.style.cssText =
                "position:fixed;inset:0;z-index:10005;" +
                "background:rgba(0,0,0,0.35);display:flex;" +
                "align-items:center;justify-content:center;padding:16px;";


            const panel =
                document.createElement("div");

            panel.style.cssText =
                "background:#fff;color:#222;max-width:640px;width:100%;" +
                "max-height:88vh;overflow:auto;border-radius:12px;" +
                "padding:20px;box-shadow:0 10px 30px rgba(0,0,0,0.35);";


            const titulo =
                document.createElement("h2");

            titulo.textContent =
                "Buscar rutas alternativas · " +
                String(
                    typeof obtenerNombreVehiculo ===
                        "function"
                        ? obtenerNombreVehiculo(
                            vehiculoId
                        )
                        : vehiculoId
                );

            titulo.style.cssText =
                "margin:0 0 12px 0;font-size:1.25rem;";


            const intro =
                document.createElement("p");

            intro.textContent =
                "Se mantiene el orden actual de las paradas. " +
                "Selecciona una ruta alternativa para resaltarla en el mapa. " +
                "No se aplicará ningún cambio hasta que pulses " +
                "el botón de aceptar.";

            intro.style.cssText =
                "margin:0 0 12px 0;line-height:1.45;";


            const orden =
                document.createElement("p");

            orden.textContent =
                "Paradas: " +
                (
                    Array.isArray(paradas)
                        ? paradas.length
                        : 0
                ) +
                " · el orden no se modificará.";

            orden.style.cssText =
                "margin:0 0 12px 0;color:#455a64;font-weight:600;";


            const lista =
                document.createElement("div");

            lista.style.cssText =
                "display:grid;gap:10px;margin:0 0 16px 0;";


            let seleccionada = 0;

            const tarjetas = [];


            const actualizarTarjetas =
                () => {

                    tarjetas.forEach(
                        (tarjeta, indice) => {

                            const activa =
                                indice ===
                                seleccionada;


                            tarjeta.etiqueta.style.borderColor =
                                activa
                                    ? "#15803d"
                                    : "#d9dee3";

                            tarjeta.etiqueta.style.background =
                                activa
                                    ? "#f0fdf4"
                                    : "#f8fafc";

                            tarjeta.etiqueta.style.boxShadow =
                                activa
                                    ? "0 0 0 2px rgba(21,128,61,0.16)"
                                    : "none";
                        }
                    );
                };


            alternativas.forEach(
                (alternativa, indice) => {

                    const etiqueta =
                        document.createElement("label");

                    etiqueta.style.cssText =
                        "display:block;border:1px solid #d9dee3;" +
                        "border-radius:8px;padding:12px;" +
                        "background:#f8fafc;cursor:pointer;" +
                        "line-height:1.45;";


                    const radio =
                        document.createElement("input");

                    radio.type =
                        "radio";

                    radio.name =
                        "alternativa-ruta-" +
                        String(vehiculoId);

                    radio.value =
                        String(indice);

                    radio.checked =
                        indice === 0;

                    radio.style.cssText =
                        "margin-right:8px;";


                    const nombre =
                        document.createElement("strong");

                    nombre.textContent =
                        alternativa.etiqueta;


                    const datos =
                        document.createElement("div");

                    datos.textContent =
                        "Distancia: " +
                        formatearDistanciaOptimizacion(
                            alternativa.distanciaMetros
                        ) +
                        " · Duración: " +
                        formatearDuracionOptimizacion(
                            alternativa.duracionSegundos
                        );

                    datos.style.cssText =
                        "margin-top:4px;color:#455a64;";


                    radio.addEventListener(
                        "change",
                        () => {

                            if (!radio.checked) {

                                return;
                            }


                            seleccionada =
                                indice;

                            actualizarTarjetas();

                            actualizarPrevisualizacionAlternativasRuta(
                                indice
                            );
                        }
                    );


                    etiqueta.appendChild(
                        radio
                    );

                    etiqueta.appendChild(
                        nombre
                    );

                    etiqueta.appendChild(
                        datos
                    );


                    tarjetas.push({
                        etiqueta: etiqueta,
                        radio: radio
                    });


                    lista.appendChild(
                        etiqueta
                    );
                }
            );


            const acciones =
                document.createElement("div");

            acciones.style.cssText =
                "display:flex;gap:10px;justify-content:flex-end;" +
                "flex-wrap:wrap;";


            const botonCancelar =
                document.createElement("button");

            botonCancelar.type =
                "button";

            botonCancelar.textContent =
                "Cancelar";

            botonCancelar.style.cssText =
                "background:#eef1f4;color:#263238;border:1px solid #c7ced4;" +
                "border-radius:8px;padding:10px 14px;font-weight:600;cursor:pointer;";


            const botonAceptar =
                document.createElement("button");

            botonAceptar.type =
                "button";

            botonAceptar.textContent =
                "Aplicar ruta alternativa seleccionada";

            botonAceptar.style.cssText =
                "background:#15803d;color:#fff;border:0;" +
                "border-radius:8px;padding:10px 14px;font-weight:600;cursor:pointer;";


            let cerrado = false;


            const cerrar =
                resultado => {

                    if (cerrado) {

                        return;
                    }

                    cerrado = true;


                    document.removeEventListener(
                        "keydown",
                        alPulsarTecla
                    );


                    limpiarPrevisualizacionAlternativasRuta();


                    if (fondo.parentNode) {

                        fondo.parentNode.removeChild(
                            fondo
                        );
                    }


                    resolve(
                        resultado === undefined
                            ? null
                            : resultado
                    );
                };


            const alPulsarTecla =
                event => {

                    if (event.key === "Escape") {

                        cerrar(null);
                    }
                };


            botonAceptar.addEventListener(
                "click",
                () => cerrar(seleccionada)
            );

            botonCancelar.addEventListener(
                "click",
                () => cerrar(null)
            );


            fondo.addEventListener(
                "click",
                event => {

                    if (event.target === fondo) {

                        cerrar(null);
                    }
                }
            );


            document.addEventListener(
                "keydown",
                alPulsarTecla
            );


            acciones.appendChild(
                botonCancelar
            );

            acciones.appendChild(
                botonAceptar
            );


            panel.appendChild(
                titulo
            );

            panel.appendChild(
                intro
            );

            panel.appendChild(
                orden
            );


            if (metricasActual) {

                const resumenActual =
                    document.createElement("p");

                resumenActual.textContent =
                    "Ruta actual · " +
                    obtenerResumenMetricasOptimizacion(
                        metricasActual
                    );

                resumenActual.style.cssText =
                    "margin:0 0 12px 0;color:#455a64;" +
                    "line-height:1.45;";

                panel.appendChild(
                    resumenActual
                );
            }


            if (alternativas.length === 1) {

                const nota =
                    document.createElement("p");

                nota.textContent =
                    "Solo hay una ruta alternativa disponible.";

                nota.style.cssText =
                    "margin:0 0 12px 0;color:#b45309;" +
                    "font-weight:600;line-height:1.45;";

                panel.appendChild(
                    nota
                );
            }


            panel.appendChild(
                lista
            );

            panel.appendChild(
                acciones
            );


            fondo.appendChild(
                panel
            );

            document.body.appendChild(
                fondo
            );


            actualizarTarjetas();


            crearPrevisualizacionAlternativasRuta(
                alternativas,
                0
            );


            botonAceptar.focus();
        }
    );
}


function refrescarVistaAlternativaRuta() {

    try {

        if (
            typeof renderizarPlanificacion ===
            "function"
        ) {

            renderizarPlanificacion();
        }

    } catch (error) {

        if (
            typeof console !== "undefined" &&
            typeof console.warn === "function"
        ) {

            console.warn(
                "No se pudo renderizar la planificación tras aplicar el trazado.",
                error
            );
        }
    }


    try {

        if (
            typeof dibujarRutas ===
            "function"
        ) {

            dibujarRutas();
        }

    } catch (error) {

        if (
            typeof console !== "undefined" &&
            typeof console.warn === "function"
        ) {

            console.warn(
                "No se pudo actualizar el mapa tras aplicar el trazado.",
                error
            );
        }
    }
}


function paradasCoincidenConCalculosAlternativa(
    paradas,
    calculosRuta
) {

    if (
        !Array.isArray(paradas) ||
        !calculosRuta ||
        !Array.isArray(calculosRuta.tramos)
    ) {

        return false;
    }


    let puntos;


    try {

        puntos =
            construirPuntosRutaOptimizacion(
                paradas
            );

    } catch (error) {

        return false;
    }


    if (
        !Array.isArray(puntos) ||
        puntos.length !==
            calculosRuta.tramos.length + 1
    ) {

        return false;
    }


    return calculosRuta.tramos.every(
        (tramo, indice) => {

            if (
                !tramo ||
                !tramo.origen ||
                !tramo.destino
            ) {

                return false;
            }


            return (
                Math.abs(
                    Number(tramo.origen.lat) -
                    Number(puntos[indice].lat)
                ) < 1e-6 &&
                Math.abs(
                    Number(tramo.origen.lng) -
                    Number(puntos[indice].lng)
                ) < 1e-6 &&
                Math.abs(
                    Number(tramo.destino.lat) -
                    Number(puntos[indice + 1].lat)
                ) < 1e-6 &&
                Math.abs(
                    Number(tramo.destino.lng) -
                    Number(puntos[indice + 1].lng)
                ) < 1e-6
            );
        }
    );
}


function aplicarAlternativaRuta(
    vehiculoId,
    plan,
    paradasOriginales,
    alternativa
) {

    /*
     * B4 · D-5: aplicar una alternativa cambia el trazado
     * elegido (contenido de la ruta), no solo la geometría
     * recalculada. No está permitido en una ruta confirmada.
     */
    if (
        bloquearModificacionPlan(
            plan,
            "aplicar_alternativa"
        )
    ) {

        return {
            ok: false,
            motivo: "BLOQUEO_CONFIRMADA",
            error: motivoBloqueoModificacionPlan(plan)
        };
    }


    if (
        !plan ||
        !alternativa ||
        !alternativa.calculosRuta ||
        !Array.isArray(paradasOriginales)
    ) {

        return {
            ok: false,
            motivo: "ALTERNATIVA_INVALIDA"
        };
    }


    const paradasActuales =
        plan.paradas || [];


    const tramosEsperados =
        Array.isArray(
            alternativa.calculosRuta.tramos
        )
            ? alternativa.calculosRuta.tramos.length
            : -1;


    /*
     * Si la alternativa trae el número de tramos esperado, sus
     * coordenadas deben seguir coincidiendo con el plan actual.
     * Si no los trae, se deja que el cálculo de horarios detecte
     * la alternativa inválida y restaure la ruta anterior.
     */
    const coordenadasSinCambios =
        tramosEsperados !==
            paradasOriginales.length + 1 ||
        paradasCoincidenConCalculosAlternativa(
            paradasActuales,
            alternativa.calculosRuta
        );


    if (
        planificacionDia[vehiculoId] !== plan ||
        !mismaOrdenParadasOptimizacion(
            paradasOriginales,
            paradasActuales
        ) ||
        !coordenadasSinCambios
    ) {

        informarAlternativasRuta(
            "info",
            "La planificación cambió durante la consulta. " +
            "No se aplica la ruta alternativa."
        );

        return {
            ok: false,
            motivo: "PLAN_CAMBIADO"
        };
    }


    const calculosRutaOriginal =
        plan.calculosRuta;

    const calculosTemporalesOriginal =
        plan.calculosTemporales;

    const horaRegresoEstimadaOriginal =
        plan.horaRegresoEstimada;


    /*
     * A-1.3b · se aborta el cálculo en vuelo de este vehículo:
     * sus tramos ya no representan la alternativa elegida. Se
     * llega aquí solo tras superar todas las validaciones.
     */
    cancelarCalculoOSRM(
        String(vehiculoId)
    );


    /*
     * Cualquier recálculo OSRM iniciado antes de esta elección
     * deja de ser vigente. El trazado elegido debe prevalecer.
     */
    versionesRecalculoPlanificacion[
        String(vehiculoId)
    ] =
        (
            Number(
                versionesRecalculoPlanificacion[
                    String(vehiculoId)
                ]
            ) || 0
        ) + 1;


    plan.calculosRuta =
        alternativa.calculosRuta;


    try {

        const resultadoTemporal =
            calcularTiemposPlanificacionVehiculo(
                String(vehiculoId)
            );


        const calculoOk =
            plan.calculosRuta &&
            plan.calculosRuta.estado === "OK" &&
            plan.calculosRuta.geometriaEstado === "OK" &&
            plan.calculosTemporales &&
            plan.calculosTemporales.estado === "OK" &&
            resultadoTemporal &&
            resultadoTemporal.estado === "OK";


        if (!calculoOk) {

            throw new Error(
                "No se pudieron recalcular los horarios de la ruta alternativa."
            );
        }


        /*
         * No se marca la planificación como modificada: la
         * geometría y los horarios son datos derivados y el
         * payload persistido no incluye geometría. Se respeta el
         * mecanismo de guardado existente sin inventar persistencia.
         */
        refrescarVistaAlternativaRuta();


        informarAlternativasRuta(
            "exito",
            "Ruta alternativa aplicada. " +
            "Se mantiene el orden actual de las paradas."
        );


        return {
            ok: true,
            alternativa: alternativa
        };

    } catch (error) {

        plan.calculosRuta =
            calculosRutaOriginal;

        plan.calculosTemporales =
            calculosTemporalesOriginal;

        plan.horaRegresoEstimada =
            horaRegresoEstimadaOriginal;


        refrescarVistaAlternativaRuta();


        informarAlternativasRuta(
            "error",
            "No se pudo aplicar la ruta alternativa. " +
            "Se conserva la ruta anterior.\n\n" +
            (
                error &&
                error.message
                    ? error.message
                    : "Error desconocido."
            )
        );


        return {
            ok: false,
            motivo: "ERROR_CALCULO",
            error:
                error &&
                error.message
                    ? error.message
                    : "Error desconocido."
        };
    }
}


async function mostrarAlternativasRuta(
    vehiculoId
) {

    if (alternativasRutaEnCurso !== null) {

        informarAlternativasRuta(
            "info",
            "Ya hay una consulta de rutas alternativas en curso."
        );

        return {
            ok: false,
            motivo: "EN_CURSO"
        };
    }


    const plan =
        planificacionDia[
            vehiculoId
        ];


    if (!plan) {

        informarAlternativasRuta(
            "error",
            "No existe planificación para el vehículo seleccionado."
        );

        return {
            ok: false,
            motivo: "SIN_PLAN"
        };
    }


    const paradasOriginales =
        Array.isArray(plan.paradas)
            ? plan.paradas.slice()
            : [];


    if (!paradasOriginales.length) {

        informarAlternativasRuta(
            "info",
            "Añade al menos una parada para buscar rutas alternativas."
        );

        return {
            ok: false,
            motivo: "SIN_PARADAS"
        };
    }


    const motor =
        obtenerMotorRutasOSRM();


    if (typeof motor !== "function") {

        informarAlternativasRuta(
            "error",
            "El servicio de rutas OSRM no está disponible."
        );

        return {
            ok: false,
            motivo: "SIN_MOTOR_OSRM"
        };
    }


    alternativasRutaEnCurso =
        String(vehiculoId);


    try {

        let puntos;


        try {

            puntos =
                construirPuntosRutaOptimizacion(
                    paradasOriginales
                );

        } catch (error) {

            informarAlternativasRuta(
                "error",
                "No se pueden calcular rutas alternativas. " +
                (
                    error &&
                    error.message
                        ? error.message
                        : "Revisa las coordenadas de las paradas."
                )
            );

            return {
                ok: false,
                motivo: "COORDENADAS_INVALIDAS"
            };
        }


        if (
            !Array.isArray(puntos) ||
            puntos.length < 3
        ) {

            informarAlternativasRuta(
                "info",
                "La ruta no tiene paradas suficientes para comparar rutas alternativas."
            );

            return {
                ok: false,
                motivo: "SIN_PARADAS_SUFICIENTES"
            };
        }


        const origen =
            puntos[0];

        const destino =
            puntos[puntos.length - 1];

        const paradasCoordenadas =
            puntos.slice(1, -1);


        informarAlternativasRuta(
            "info",
            "Consultando rutas alternativas para la ruta completa…"
        );


        let rutasOSRM;


        try {

            rutasOSRM =
                await motor(
                    origen,
                    paradasCoordenadas,
                    destino,
                    {
                        alternativas: 3
                    }
                );

        } catch (error) {

            informarAlternativasRuta(
                "error",
                "No se pudieron obtener las rutas alternativas. " +
                "Se conserva la ruta actual.\n\n" +
                (
                    error &&
                    error.message
                        ? error.message
                        : "Error desconocido."
                )
            );

            return {
                ok: false,
                motivo: "ERROR_OSRM",
                error:
                    error &&
                    error.message
                        ? error.message
                        : "Error desconocido."
            };
        }


        if (
            !Array.isArray(rutasOSRM) ||
            !rutasOSRM.length
        ) {

            informarAlternativasRuta(
                "info",
                "OSRM no ha devuelto ninguna ruta alternativa. " +
                "Se conserva la ruta actual."
            );

            return {
                ok: false,
                motivo: "SIN_RUTAS"
            };
        }


        const alternativas =
            construirAlternativasRutaDesdeOSRM(
                puntos,
                rutasOSRM
            );


        if (!alternativas.length) {

            informarAlternativasRuta(
                "error",
                "OSRM ha devuelto rutas alternativas sin tramos válidos. " +
                "Se conserva la ruta actual."
            );

            return {
                ok: false,
                motivo: "SIN_ALTERNATIVAS_VALIDAS"
            };
        }


        if (
            planificacionDia[vehiculoId] !== plan ||
            planConContenidoBloqueado(plan) ||
            !mismaOrdenParadasOptimizacion(
                paradasOriginales,
                plan.paradas || []
            )
        ) {

            informarAlternativasRuta(
                "info",
                "La planificación cambió durante la consulta. " +
                "No se aplica ninguna ruta alternativa."
            );

            return {
                ok: false,
                motivo: "PLAN_CAMBIADO"
            };
        }


        let metricasActual = null;


        try {

            metricasActual =
                obtenerMetricasRutaActual(
                    plan,
                    paradasOriginales
                );

        } catch (error) {

            metricasActual =
                null;
        }


        let indiceSeleccionado;


        try {

            indiceSeleccionado =
                await mostrarDialogoAlternativasRuta(
                    vehiculoId,
                    alternativas,
                    metricasActual,
                    paradasOriginales
                );

        } catch (error) {

            limpiarPrevisualizacionAlternativasRuta();

            informarAlternativasRuta(
                "error",
                "No se pudo mostrar el selector de rutas alternativas. " +
                "Se conserva la ruta actual."
            );

            return {
                ok: false,
                motivo: "ERROR_DIALOGO",
                error:
                    error &&
                    error.message
                        ? error.message
                        : "Error desconocido."
            };
        }


        if (
            indiceSeleccionado === null ||
            indiceSeleccionado === undefined
        ) {

            informarAlternativasRuta(
                "info",
                "Se conserva la ruta actual."
            );

            return {
                ok: false,
                motivo: "CANCELADO"
            };
        }


        const alternativa =
            alternativas[indiceSeleccionado];


        if (!alternativa) {

            informarAlternativasRuta(
                "error",
                "La ruta alternativa seleccionada no es válida. " +
                "Se conserva la ruta actual."
            );

            return {
                ok: false,
                motivo: "ALTERNATIVA_INVALIDA"
            };
        }


        return aplicarAlternativaRuta(
            vehiculoId,
            plan,
            paradasOriginales,
            alternativa
        );

    } finally {

        alternativasRutaEnCurso =
            null;
    }
}


/* ============================================================
   CAMBIO DE RUTA
============================================================ */

function cambiarRutaPlanificada(
    vehiculoId,
    rutaId
) {

    const plan =
        planificacionDia[
            vehiculoId
        ];


    if (!plan) {
        return false;
    }


    /*
     * B4 · la ruta activa forma parte del contenido confirmado.
     */
    if (
        bloquearModificacionPlan(
            plan,
            "cambiar_ruta"
        )
    ) {

        return false;
    }


    plan.rutaActiva =
        rutaId;


    marcarPlanificacionModificada(
        plan
    );


    renderizarPlanificacion();


    if (
        typeof window.actualizarRutaVehiculoEnMapa ===
        "function"
    ) {

        window.actualizarRutaVehiculoEnMapa(
            vehiculoId,
            rutaId
        );
    }


    if (
        typeof dibujarRutas ===
        "function"
    ) {

        dibujarRutas();
    }


    /*
     * BLOQUE 7 · el marcador usa el color de la ruta diaria.
     * La ruta habitual del vehículo no se modifica.
     */
    if (
        typeof dibujarVehiculos ===
        "function"
    ) {

        dibujarVehiculos();
    }


    return true;
}


/* ============================================================
   CAMBIO DE HORAS
============================================================ */

function cambiarHoraPlanificacion(
    vehiculoId,
    tipo,
    valor
) {

    const plan =
        planificacionDia[
            vehiculoId
        ];


    if (!plan) {
        return false;
    }


    /*
     * B4 · la hora de salida forma parte del contenido
     * confirmado: no se puede cambiar en una ruta confirmada
     * (los horarios sí pueden recalcularse con ella).
     */
    if (
        bloquearModificacionPlan(
            plan,
            "cambiar_hora_salida"
        )
    ) {

        return false;
    }


    /*
     * A-3a · si la hora de salida no cambia, evitar trabajo y
     * guardados innecesarios.
     */
    if (
        tipo === "salida" &&
        valor === plan.horaSalida
    ) {

        return true;
    }


    if (
        tipo === "salida"
    ) {

        plan.horaSalida =
            valor;


        /*
         * A-3a · recálculo automático de horarios cuando cambia
         * la salida, usando las duraciones OSRM ya almacenadas.
         * No se realizan peticiones OSRM ni se modifican
         * geometría, distancias, paradas ni su orden.
         */
        if (
            plan.calculosRuta &&
            plan.calculosRuta.estado === "OK"
        ) {

            const resultadoTemporal =
                calcularTiemposPlanificacionVehiculo(
                    vehiculoId
                );

            /*
             * A-3a · si el cálculo temporal falla, los horarios
             * quedan en ERROR y se invalidan los anteriores.
             */
            if (
                !resultadoTemporal ||
                resultadoTemporal.estado !== "OK"
            ) {

                plan.horaRegresoEstimada = null;
            }
        }
    }


    marcarPlanificacionModificada(
        plan
    );


    return true;
}


/* ============================================================
   BLOQUE B4 · BLOQUEO DE MODIFICACIONES DE UNA RUTA CONFIRMADA
   ------------------------------------------------------------
   Regla única: mientras una planificación tenga una confirmación
   vigente (CONFIRMADA) o inválida (INVALIDA, D-6), su CONTENIDO
   —paradas, su orden, la ruta activa y la hora de salida— no
   puede cambiar.

   Las excepciones de D-5 (recalcular geometría, distancias,
   duraciones y horarios) NO pasan por aquí: solo escriben datos
   derivados (calculosRuta, calculosTemporales,
   horaRegresoEstimada) y no tocan el contenido.

   Este bloque nunca desconfirma ni modifica el historial: si algo
   intenta cambiar el contenido, se rechaza y se informa.

   El bloqueo es por PLAN (fecha + vehículo): otras fechas y otros
   vehículos no se ven afectados.
============================================================ */

const ESTADOS_CONFIRMACION_BLOQUEANTES = [
    "CONFIRMADA",
    "INVALIDA",
    "SIN_VERIFICAR"
];


/*
 * Último intento de modificación rechazado (diagnóstico y
 * pruebas). No altera ningún estado de la planificación.
 */
let ultimoBloqueoConfirmacion = null;


function estadoConfirmacionParaBloqueo(plan) {

    if (
        !plan ||
        !plan.confirmacion ||
        typeof plan.confirmacion !== "object"
    ) {

        return "SIN_CONFIRMAR";
    }


    const estado =
        textoHashPlanificacion(
            plan.confirmacion.estado
        ).toUpperCase();


    return estado === ""
        ? "SIN_CONFIRMAR"
        : estado;
}


/*
 * ¿El contenido de este plan está bloqueado? CONFIRMADA,
 * INVALIDA (D-6) y SIN_VERIFICAR (no se pudo leer el estado).
 * Una confirmación inválida permanece bloqueada hasta que el
 * usuario la desconfirme explícitamente.
 */
function planConContenidoBloqueado(plan) {

    return (
        ESTADOS_CONFIRMACION_BLOQUEANTES.indexOf(
            estadoConfirmacionParaBloqueo(plan)
        ) !== -1
    );
}


function motivoBloqueoModificacionPlan(plan) {

    const estado =
        estadoConfirmacionParaBloqueo(plan);


    if (estado === "CONFIRMADA") {

        return (
            "La ruta está confirmada: su contenido no se puede " +
            "modificar. Desconfírmala para editarla."
        );
    }


    if (estado === "INVALIDA") {

        return (
            "La ruta está confirmada y su contenido ya no coincide " +
            "con la confirmación: no se puede modificar mientras " +
            "siga confirmada. Desconfírmala para editarla."
        );
    }


    if (estado === "SIN_VERIFICAR") {

        return (
            "No se puede comprobar el estado de confirmación de la " +
            "ruta. La edición y el guardado están bloqueados hasta " +
            "que el servidor devuelva las confirmaciones."
        );
    }


    return "";
}


function puedeModificarContenidoPlan(plan) {

    return motivoBloqueoModificacionPlan(plan) === "";
}


/*
 * Resultado estructurado del bloqueo: útil para la interfaz de
 * B5/B6 y para las pruebas.
 */
function obtenerBloqueoConfirmacionPlan(plan, operacion) {

    const motivo =
        motivoBloqueoModificacionPlan(plan);


    return {

        bloqueado:
            motivo !== "",

        estado:
            estadoConfirmacionParaBloqueo(plan),

        motivo:
            motivo,

        operacion:
            operacion
                ? String(operacion)
                : "",

        fecha:
            plan && plan.fecha
                ? String(plan.fecha)
                : "",

        vehiculoId:
            plan && plan.vehiculoId !== undefined
                ? String(plan.vehiculoId)
                : ""
    };
}


function informarBloqueoModificacionPlan(motivo, opciones) {

    if (!motivo) {
        return;
    }


    if (
        opciones &&
        opciones.silencioso === true
    ) {

        console.warn(
            motivo
        );

        return;
    }


    try {

        if (
            typeof mostrarNotificacionAviso ===
            "function"
        ) {

            mostrarNotificacionAviso(
                "error",
                motivo
            );

            return;
        }

    } catch (error) {

        /*
         * Un fallo de presentación nunca puede romper la
         * operación ni dejarla a medias.
         */
        console.warn(
            "No se pudo mostrar el aviso de bloqueo.",
            error
        );
    }


    console.warn(
        motivo
    );
}


/*
 * Guarda única de contenido. Devuelve true cuando la operación
 * debe abortarse (y, salvo `silencioso`, informa al usuario).
 * No modifica ni la planificación ni los avisos.
 */
function bloquearModificacionPlan(plan, operacion, opciones) {

    const bloqueo =
        obtenerBloqueoConfirmacionPlan(
            plan,
            operacion
        );


    if (!bloqueo.bloqueado) {

        return false;
    }


    ultimoBloqueoConfirmacion =
        bloqueo;


    informarBloqueoModificacionPlan(
        bloqueo.motivo,
        opciones
    );


    return true;
}


/* ============================================================
   MARCAR MODIFICACIÓN
============================================================ */

function marcarPlanificacionModificada(
    plan
) {

    if (!plan) {
        return false;
    }


    /*
     * B4 · última barrera: aunque un llamador se saltara su
     * propia guarda, una ruta confirmada no queda "modificada"
     * ni programa autosave.
     */
    if (
        bloquearModificacionPlan(
            plan,
            "marcar_modificacion"
        )
    ) {

        return false;
    }


    plan.modificado =
        true;


    /*
     * BLOQUE 8 · una edición posterior invalida cualquier
     * confirmación de guardado que aún se estuviera mostrando
     * para este vehículo. El plan vuelve a estar pendiente y
     * el botón debe reflejarlo, no conservar un "guardada"
     * que ya no describe el estado actual.
     */
    if (
        plan.vehiculoId &&
        String(
            estadoFeedbackGuardadoPlanificacion.vehiculoId
        ) === String(plan.vehiculoId)
    ) {

        limpiarFeedbackGuardadoPlanificacion();
    }


    /*
     * FASE 3F.1 · P5: versión/generación de modificación.
     * Se incrementa en el punto central para cubrir todas
     * las mutaciones que pasan por esta función. Permite
     * saber si hubo cambios DURANTE un POST en curso.
     */

    /*
     * FASE 3F.2.2 · §3/§5: estado de versiones POR VEHÍCULO.
     * Se obtiene (o crea) ANTES del incremento para que
     * versionGuardada arranque en el último estado que el
     * servidor tiene confirmado.
     */
    const estadoVersiones =
        obtenerOCrearEstadoVersiones(plan);


    plan.versionModificacion =
        (
            Number(
                plan.versionModificacion
            ) || 0
        ) + 1;


    /*
     * FASE 3F.2.2 · §2/§5: versionActual (por vehículo) es
     * espejo de plan.versionModificacion, la fuente de verdad
     * de las mutaciones. Toda llamada a esta función queda
     * garantizada como:
     *   versionActual++
     *   plan.versionModificacion++
     *   plan.modificado = true
     * y después, al final, programarAutosave(plan).
     */
    estadoVersiones.versionActual =
        Number(plan.versionModificacion) || 0;


    const indicador =
        document.getElementById(
            "indicador-planificacion-modificada"
        );


    if (indicador) {

        /*
         * FASE 3F.1 · P6/P7: el indicador global pertenece
         * al vehículo SELECCIONADO. Solo se enciende si el
         * plan marcado es ese vehículo; si no, el estado
         * pendiente se comunica con los badges del selector.
         */

        const esPlanSeleccionado =
            !plan.vehiculoId ||
            !vehiculoPlanSeleccionado ||
            String(plan.vehiculoId) ===
            String(vehiculoPlanSeleccionado);


        if (esPlanSeleccionado) {

            indicador.classList.remove(
                "oculto"
            );
        }
    }


    /*
     * FASE 3F.2.4 · I1: render INMEDIATO de la interfaz.
     *
     * El indicador ya se ha actualizado arriba; sin este
     * render el badge y el botón podían quedar unos 3 segundos
     * (hasta el siguiente render de rutina) en "guardado" /
     * "Guardar planificación" mientras el indicador decía
     * "● Planificación modificada".
     *
     * SOLO presentación: el debounce de 3 segundos y el resto
     * del motor no cambian (el POST NO se adelanta).
     */

    renderizarPlanificacion();


    /*
     * FASE 3F.2.1 · PUNTO CENTRAL DE INYECCIÓN DEL AUTOSAVE.
     *
     * Único disparador: toda mutación de usuario que pasa por
     * aquí programa (o reprograma, cancelando el anterior) el
     * debounce de SU vehículo. El render nunca llega hasta
     * aquí, de modo que no puede existir el bucle
     * marcar → autosave → render → marcar.
     */

    programarAutosave(plan);


    return true;
}


/* ============================================================
   DETALLE COMPLETO
============================================================ */

function mostrarDetallePlanificacion(
    event
) {

    if (event) {
        event.preventDefault();
    }


    if (
        typeof window.mostrarVistaPlanificacionCompleta ===
        "function"
    ) {

        window.mostrarVistaPlanificacionCompleta();

        return;
    }


    const plan =
        obtenerPlanSeleccionado();


    if (!plan) {
        return;
    }


    alert(
        `Planificación de ${obtenerNombreVehiculo(
            plan.vehiculoId
        )}\n\n` +
        `${plan.paradas.length} paradas`
    );
}


/* ============================================================
   COORDENADAS
============================================================ */

function obtenerLat(
    elemento
) {

    if (!elemento) {
        return null;
    }


    const valor =
        elemento.lat ??
        elemento.latitud ??
        elemento.latitude ??
        elemento.LATITUD ??
        elemento.LAT ??
        null;


    if (
        valor === null ||
        valor === undefined ||
        (
            typeof valor === "string" &&
            valor.trim() === ""
        )
    ) {

        return null;

    }


    const numero =
        Number(
            String(
                valor
            )
                .replace(
                    ",",
                    "."
                )
                .trim()
        );


    return Number.isFinite(
        numero
    )
        ? numero
        : null;
}


function obtenerLng(
    elemento
) {

    if (!elemento) {
        return null;
    }


    const valor =
        elemento.lng ??
        elemento.lon ??
        elemento.longitud ??
        elemento.longitude ??
        elemento.LONGITUD ??
        elemento.LNG ??
        null;


    if (
        valor === null ||
        valor === undefined ||
        (
            typeof valor === "string" &&
            valor.trim() === ""
        )
    ) {

        return null;

    }


    const numero =
        Number(
            String(
                valor
            )
                .replace(
                    ",",
                    "."
                )
                .trim()
        );


    return Number.isFinite(
        numero
    )
        ? numero
        : null;
}


function coordenadasValidas(
    lat,
    lng
) {

    /* null, undefined, booleanos o vacíos nunca son
       coordenadas válidas (Number(null) === 0 y
       Number("") === 0 los harían pasar como 0,0). */

    if (
        lat === null ||
        lat === undefined ||
        lng === null ||
        lng === undefined
    ) {
        return false;
    }


    if (
        typeof lat === "boolean" ||
        typeof lng === "boolean"
    ) {
        return false;
    }


    if (
        String(lat).trim() === "" ||
        String(lng).trim() === ""
    ) {
        return false;
    }


    const latitud =
        Number(lat);


    const longitud =
        Number(lng);


    return (
        Number.isFinite(latitud) &&
        Number.isFinite(longitud) &&
        latitud >= -90 &&
        latitud <= 90 &&
        longitud >= -180 &&
        longitud <= 180
    );
}


function formatearCoordenadasAviso(
    aviso
) {

    const lat =
        obtenerLat(
            aviso
        );


    const lng =
        obtenerLng(
            aviso
        );


    if (
        !coordenadasValidas(
            lat,
            lng
        )
    ) {

        return "Sin coordenadas";
    }


    return (
        `${lat.toFixed(5)}, ` +
        `${lng.toFixed(5)}`
    );
}


/* ============================================================
   DISTANCIA
============================================================ */

function calcularDistanciaKm(
    lat1,
    lng1,
    lat2,
    lng2
) {

    const R =
        6371;


    const dLat =
        gradosARadianes(
            lat2 -
            lat1
        );


    const dLng =
        gradosARadianes(
            lng2 -
            lng1
        );


    const a =
        Math.sin(
            dLat / 2
        ) *
            Math.sin(
                dLat / 2
            ) +

        Math.cos(
            gradosARadianes(
                lat1
            )
        ) *

        Math.cos(
            gradosARadianes(
                lat2
            )
        ) *

        Math.sin(
            dLng / 2
        ) *

        Math.sin(
            dLng / 2
        );


    const c =
        2 *
        Math.atan2(
            Math.sqrt(a),
            Math.sqrt(
                1 - a
            )
        );


    return R * c;
}


function gradosARadianes(
    grados
) {

    return (
        grados *
        Math.PI /
        180
    );
}


/* ============================================================
   UTILIDADES DE AVISOS
============================================================ */

function obtenerIdAviso(
    aviso
) {

    if (!aviso) {
        return null;
    }


    return (
        aviso.id_aviso ||
        aviso.aviso_id ||
        aviso.id ||
        aviso.ID_AVISO ||
        aviso.AVISO_ID ||
        null
    );
}


/* ============================================================
   ESTADOS
============================================================ */

function normalizarEstado(
    estado
) {

    return String(
        estado || ""
    )
        .trim()
        .toUpperCase()
        .normalize("NFD")
        .replace(
            /[\u0300-\u036f]/g,
            ""
        );
}


function textoEstadoParada(
    estado
) {

    const normalizado =
        normalizarEstado(
            estado
        );


    switch (
        normalizado
    ) {

        case "PENDIENTE":
            return "Pendiente";

        case "ASIGNADO":
            return "Asignado";

        case "RECOGIDO":
            return "Recogido";

        case "PLANIFICADO":
            return "Planificado";

        default:
            return (
                estado ||
                "Planificado"
            );
    }
}


/* ============================================================
   NORMALIZACIÓN DE TEXTO
============================================================ */

function normalizarTexto(
    texto
) {

    return String(
        texto || ""
    )
        .trim()
        .toUpperCase()
        .normalize("NFD")
        .replace(
            /[\u0300-\u036f]/g,
            ""
        );
}


/* ============================================================
   ESCAPAR HTML
============================================================ */

function escaparHTML(
    texto
) {

    return String(
        texto ?? ""
    )
        .replace(
            /&/g,
            "&amp;"
        )
        .replace(
            /</g,
            "&lt;"
        )
        .replace(
            />/g,
            "&gt;"
        )
        .replace(
            /"/g,
            "&quot;"
        )
        .replace(
            /'/g,
            "&#039;"
        );
}


/* ============================================================
   GUARDADO DE PLANIFICACIÓN · FASE 3D
   ------------------------------------------------------------
   - construirPayloadPlanificacion(plan)
       Transformación pura del plan local al contrato
       camelCase del backend. Solo envía los 8 campos de
       parada admitidos; nunca id/especie/cantidad/municipio.

   - guardarPlanificacionVehiculo(vehiculoId)
       Guardado único y controlado: exige cambios pendientes
       y bloquea peticiones simultáneas.

   NINGUNA de ellas está todavía conectada a las mutaciones.
   No hay autosave, debounce, reintentos ni indicadores.
============================================================ */

let guardandoPlanificacion = false;


/*
 * Fecha local "YYYY-MM-DD".
 * Se calcula con getFullYear/getMonth/getDate (zona local) y
 * NUNCA con toISOString(), que usaría UTC y podría desplazar
 * el día en torno a la medianoche.
 */
function fechaLocalYYYYMMDD() {

    const ahora = new Date();

    const año = ahora.getFullYear();

    const mes = String(ahora.getMonth() + 1).padStart(2, "0");

    const dia = String(ahora.getDate()).padStart(2, "0");

    return `${año}-${mes}-${dia}`;
}


/*
 * Coordenada al contrato del backend:
 *   número válido -> número
 *   vacío / inválido -> ""  (nunca 0)
 */
function coordenadaParaPayload(valor) {

    if (
        valor === null ||
        valor === undefined
    ) {
        return "";
    }


    if (typeof valor === "number") {
        return Number.isFinite(valor)
            ? valor
            : "";
    }


    const texto = String(valor).trim();

    if (texto === "") {
        return "";
    }


    const numero = Number(
        texto.replace(",", ".")
    );

    return Number.isFinite(numero)
        ? numero
        : "";
}


/*
 * Construye el payload exacto que espera
 * guardar_planificacion en el backend.
 */
function construirPayloadPlanificacion(plan) {

    const planOrigen = plan || {};


    const paradas = Array.isArray(planOrigen.paradas)
        ? planOrigen.paradas
        : [];


    const paradasPayload = paradas.map(
        function(parada, indice) {

            const origen = parada || {};


            const tipo =
                origen.tipo === null ||
                origen.tipo === undefined
                    ? ""
                    : String(origen.tipo).toUpperCase();


            const orden = indice + 1;


            const avisoId =
                tipo === "AVISO" &&
                origen.avisoId !== null &&
                origen.avisoId !== undefined
                    ? String(origen.avisoId)
                    : "";


            const puntoId =
                tipo === "PUNTO" &&
                origen.puntoId !== null &&
                origen.puntoId !== undefined
                    ? String(origen.puntoId)
                    : "";


            const nombre =
                origen.nombre === null ||
                origen.nombre === undefined
                    ? ""
                    : String(origen.nombre);


            const estado =
                origen.estado === null ||
                origen.estado === undefined
                    ? ""
                    : String(origen.estado).toUpperCase();


            return {
                orden: orden,
                tipo: tipo,
                avisoId: avisoId,
                puntoId: puntoId,
                nombre: nombre,
                estado: estado,
                lat: coordenadaParaPayload(origen.lat),
                lng: coordenadaParaPayload(origen.lng)
            };
        }
    );


    /*
     * FASE 3F.6.6-B2 · fecha de pertenencia: se copia la fecha
     * fijada al cargar el plan. Nunca se recalcula aquí: un
     * reintento conserva así la fecha original. Sin fecha
     * válida no hay payload (el llamante bloquea antes).
     */
    const fechaPertenencia =
        fechaServidorValidaRutas(planOrigen.fecha);


    if (!fechaPertenencia) {

        throw new Error(
            "Planificación sin fecha de pertenencia válida: guardado bloqueado"
        );
    }


    const rutaId =
        planOrigen.rutaActiva === null ||
        planOrigen.rutaActiva === undefined
            ? ""
            : String(planOrigen.rutaActiva).trim();


    const horaSalida =
        planOrigen.horaSalida === null ||
        planOrigen.horaSalida === undefined
            ? ""
            : String(planOrigen.horaSalida);


    /*
     * BLOQUE 11 · defensa del contrato: nunca se construye un
     * payload con ruta_id vacío ni con una hora inválida. La
     * validación visible se hace antes de guardar; esta comprobación
     * impide que una llamada directa al constructor lo eluda.
     */
    if (rutaId === "") {

        throw new Error(
            "Planificación sin ruta diaria válida: guardado bloqueado"
        );
    }


    if (
        !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(
            horaSalida
        )
    ) {

        throw new Error(
            "Planificación con hora de salida inválida: guardado bloqueado"
        );
    }


    return {
        accion: "guardar_planificacion",
        fecha: fechaPertenencia,
        vehiculo_id:
            planOrigen.vehiculoId === null ||
            planOrigen.vehiculoId === undefined
                ? ""
                : String(planOrigen.vehiculoId),
        ruta_id:
            rutaId,
        horaSalida:
            horaSalida,
        paradas: paradasPayload
    };
}


async function guardarPlanificacionVehiculo(vehiculoId, opciones) {

    /*
     * FASE 3F.2.3 · §13/§14: distinguir el guardado MANUAL
     * (botón o llamada directa: comportamiento por defecto) del
     * AUTOMÁTICO (debounce, cola o retry del motor). Solo los
     * intentos automáticos generan reintentos; el manual
     * cancela las esperas pendientes y no deja "retries
     * fantasma" posteriores.
     */
    const automatico =
        !!(opciones && opciones.automatico === true);


    const plan = planificacionDia[vehiculoId];


    if (!plan) {

        return {
            ok: false,
            error: "Planificación no encontrada"
        };
    }


    if (plan.modificado !== true) {

        return {
            ok: false,
            omitido: true,
            error: "La planificación no tiene cambios pendientes"
        };
    }


    /*
     * FASE 3F.6.6-B2 · bloqueo temporal: pausa por cambio de
     * día o fecha de pertenencia desconocida. No se toca el
     * carril, no se emite POST, no se alteran versiones: el
     * trabajo sigue pendiente y visible.
     */
    const motivoBloqueo =
        motivoBloqueoGuardado(plan);


    if (motivoBloqueo) {

        establecerFeedbackGuardadoPlanificacion(
            vehiculoId,
            "error"
        );


        return {
            ok: false,
            bloqueado: true,
            error: motivoBloqueo
        };
    }


    /*
     * B4 · una ruta confirmada no se guarda: su contenido no
     * puede cambiar. Se cancela cualquier espera pendiente y se
     * conserva intacta la planificación (no se envía nada).
     */
    if (
        bloquearModificacionPlan(
            plan,
            "guardar_planificacion",
            { silencioso: automatico }
        )
    ) {

        reiniciarRecuperacionVehiculo(vehiculoId);


        return {
            ok: false,
            bloqueado: true,
            motivo: "BLOQUEO_CONFIRMADA",
            error: motivoBloqueoModificacionPlan(plan)
        };
    }


    if (guardandoPlanificacion) {

        return {
            ok: false,
            omitido: true,
            error: "Ya hay un guardado de planificación en curso"
        };
    }


    /*
     * BLOQUE 5 · un snapshot sin paradas NO se envía. El
     * backend lo acepta como no-op (ok:true, filas:0) y no
     * guarda ni borra nada; presentarlo como éxito dejaría el
     * plan local como "guardado" cuando al recargar volvería
     * el estado anterior. El borrado explícito es la única
     * operación que elimina filas del servidor.
     */
    if (
        !Array.isArray(plan.paradas) ||
        plan.paradas.length === 0
    ) {

        plan.modificado = true;

        establecerFeedbackGuardadoPlanificacion(
            vehiculoId,
            "vacio"
        );

        renderizarPlanificacion();


        return {
            ok: false,
            vacio: true,
            error:
                "Una planificación sin paradas no se puede " +
                "guardar. Use la eliminación explícita si " +
                "desea quitarla del servidor."
        };
    }


    /*
     * BLOQUE 11 · validación común antes de cualquier POST. Se
     * aplica igual al guardado automático y al manual. Un plan con
     * ruta diaria única en ASIGNACIONES_RUTA puede adoptarla; si no
     * hay ruta o hay varias, se detiene con un mensaje claro.
     */
    const validacionPlan =
        validarPlanParaGuardado(
            plan,
            { aplicarRutaAsignada: true }
        );


    if (!validacionPlan.ok) {

        plan.modificado = true;

        establecerFeedbackGuardadoPlanificacion(
            vehiculoId,
            "error"
        );

        renderizarPlanificacion();


        if (!automatico) {

            alert(
                "No se ha guardado la planificación:\n\n" +
                validacionPlan.error
            );
        }


        return {
            ok: false,
            error: validacionPlan.error,
            motivo: validacionPlan.motivo
        };
    }


    guardandoPlanificacion = true;

    vehiculoGuardandoPlanificacion = vehiculoId;


    /*
     * FASE 3F.2.3 · §13/§14: el guardado MANUAL toma el
     * control → cancela retry/backoff y debounce pendientes
     * (idempotente) antes de emitir SU snapshot. Si además
     * falla, no se programa ningún retry: el usuario está
     * viendo el error y puede volver a pulsar (§13.5).
     */

    if (!automatico) {

        reiniciarRecuperacionVehiculo(vehiculoId);
    }


    /*
     * FASE 3F.1 · P5: versión del plan ANTES de iniciar
     * el POST. El payload construido más abajo es ya el
     * snapshot que se envía.
     */

    const versionInicial =
        Number(
            plan.versionModificacion
        ) || 0;


    /*
     * FASE 3F.2.2 · §6 · INICIO DE POST (bloque síncrono):
     *   1. plan localizado (arriba)
     *   2. sigue modificado (arriba)
     *   3. capturar versionActual
     *   4. guardar esa versión como versionEnviada
     *   5. construir payload (justo más abajo)
     *   6. iniciar POST
     * Captura y payload permanecen en el MISMO bloque
     * síncrono previo al await: el snapshot no se congela
     * durante el debounce, se construye justo antes del POST.
     */
    const estadoVersiones =
        obtenerOCrearEstadoVersiones(plan);

    estadoVersiones.versionActual =
        versionInicial;

    estadoVersiones.versionEnviada =
        versionInicial;


    /*
     * FASE 3F.6.7-C2 · generación del envío: permite reconocer
     * respuestas tardías cuando un borrado se solicitó después
     * de iniciar este POST. Monótona por vehículo.
     */
    generacionEnvioPorVehiculo[vehiculoId] =
        (
            Number(
                generacionEnvioPorVehiculo[vehiculoId]
            ) || 0
        ) + 1;

    const generacionEsteEnvio =
        generacionEnvioPorVehiculo[vehiculoId];


    limpiarFeedbackGuardadoPlanificacion();

    renderizarPlanificacion();


    try {

        const payload =
            construirPayloadPlanificacion(plan);


        const resultado =
            await API.guardarPlanificacion(payload);


        if (
            resultado &&
            typeof resultado === "object" &&
            resultado.ok === true
        ) {

            /*
             * B4 · RESPUESTA ANTIGUA: la ruta se confirmó mientras
             * este POST estaba en vuelo. El snapshot enviado ya no
             * describe el contenido confirmado, así que no se
             * aplica nada (ni versiones, ni paradas persistidas, ni
             * feedback de éxito) y el motor no reprograma envíos.
             */
            if (planConContenidoBloqueado(plan)) {

                reiniciarRecuperacionVehiculo(vehiculoId);

                console.warn(
                    "Validación B4: respuesta de guardado " +
                    "descartada para " + vehiculoId +
                    " porque la ruta se confirmó durante el POST."
                );


                return {
                    ok: false,
                    obsoleto: true,
                    bloqueado: true,
                    motivo: "BLOQUEO_CONFIRMADA",
                    error:
                        "Respuesta de guardado descartada: la ruta " +
                        "se confirmó durante el guardado"
                };
            }

            /*
             * FASE 3F.1 · P5 · comparación de versiones.
             *
             * Caso A · sin cambios durante el POST:
             *   versionFinal === versionInicial → el snapshot
             *   guardado es el estado actual → modificado=false.
             *
             * Caso B · hubo cambios durante el POST:
             *   versionFinal !== versionInicial → ese POST
             *   guardó el snapshot A y el plan contiene el
             *   snapshot B, por lo que sigue pendiente.
             */

            const versionFinal =
                Number(
                    plan.versionModificacion
                ) || 0;


            estadoVersiones.versionActual =
                versionFinal;


            /*
             * BLOQUE 5 · confirmación real del snapshot: el
             * backend devuelve en filas el número de filas
             * escritas para estas paradas. Sin esa coincidencia
             * no hay guardado confirmado (filas:0 incluye el
             * caso de plan vacío, que el backend no persiste).
             */
            const filasConfirmadas =
                typeof resultado.filas === "number"
                    ? resultado.filas
                    : NaN;

            const filasEnviadas =
                payload.paradas.length;


            if (
                !Number.isFinite(filasConfirmadas) ||
                filasConfirmadas !== filasEnviadas ||
                filasEnviadas === 0
            ) {

                plan.modificado = true;

                estadoVersiones.versionActual =
                    versionFinal;

                establecerFeedbackGuardadoPlanificacion(
                    vehiculoId,
                    filasEnviadas === 0
                        ? "vacio"
                        : "error"
                );

                console.error(
                    "Guardado no confirmado para " +
                    vehiculoId + ": enviadas " +
                    filasEnviadas + ", confirmadas " +
                    filasConfirmadas
                );


                return {
                    ok: false,
                    vacio: filasEnviadas === 0,
                    error:
                        "El servidor no ha confirmado las " +
                        "paradas enviadas"
                };
            }


            plan.modificado =
                versionFinal !== versionInicial;


            /*
             * FASE 3F.6.7-C2 · respuesta obsoleta durante un
             * borrado: este POST se inició antes de solicitar
             * el borrado del vehículo. Aunque el servidor lo
             * haya almacenado, NO se declara guardado ni se
             * avanza versionGuardada: el trabajo sigue
             * pendiente y el borrado conserva el control. La
             * comparación usa la generación capturada antes
             * del await (nunca el estado mutable posterior).
             */
            const bloqueoBorrado =
                bloqueoBorradoActivo(vehiculoId);


            if (
                bloqueoBorrado &&
                bloqueoBorrado.generacionEnvioAlSolicitar >=
                    generacionEsteEnvio
            ) {

                plan.modificado = true;

                estadoVersiones.versionActual =
                    versionFinal;

                console.error(
                    "Respuesta de guardado obsoleta durante " +
                    "un borrado de " + vehiculoId + ": se " +
                    "conserva pendiente."
                );


                return {
                    ok: false,
                    error: "Respuesta de guardado obsoleta durante un borrado"
                };
            }


            /*
             * FASE 3F.2.2 · §7/§8 · ÉXITO: el servidor
             * confirma exactamente el snapshot ENVIADO, nunca
             * más, así que versionGuardada avanza hasta
             * versionEnviada y NUNCA hasta versionActual:
             *
             * §7 sin cambios durante el POST:
             *   actual === enviada → guardada = enviada = actual
             *   → modificado = false.
             * §8 con cambios durante el POST:
             *   actual > enviada → guardada = enviada < actual
             *   → modificado permanece true (§8: versionGuardada
             *   NO se actualiza a versionActual).
             */
            estadoVersiones.versionGuardada =
                estadoVersiones.versionEnviada;


            /*
             * FASE 3F.6.6-B2 · coherencia del eco: la respuesta
             * confirma el snapshot ENVIADO. Si el servidor
             * devuelve otra fecha, no se declara guardado: se
             * conserva pendiente y se reintenta (auto) con la
             * fecha original del plan.
             */
            const fechaEco =
                resultado &&
                typeof resultado.fecha === "string"
                    ? resultado.fecha
                    : "";


            if (
                fechaEco !== "" &&
                fechaEco !== payload.fecha
            ) {

                plan.modificado = true;

                estadoVersiones.versionActual =
                    versionFinal;

                establecerFeedbackGuardadoPlanificacion(
                    vehiculoId,
                    "error"
                );

                console.error(
                    "Fecha del servidor incoherente para " +
                    vehiculoId + ": enviada " +
                    payload.fecha + ", confirmada " +
                    fechaEco
                );


                if (
                    automatico &&
                    !pausaCambioDia &&
                    !bloqueoBorradoActivo(vehiculoId)
                ) {

                    programarReintentoAutosave(
                        vehiculoId
                    );
                }


                return {
                    ok: false,
                    error: "La fecha confirmada por el servidor no coincide con la enviada"
                };
            }


            /*
             * BLOQUE 6 · el backend ha confirmado el snapshot y
             * la fecha: las paradas reconstruidas incluidas en
             * él ya forman parte de una planificación persistida.
             */
            confirmarParadasPersistidasEnPlan(
                plan,
                payload.paradas
            );


            if (!plan.modificado) {

                /*
                 * FASE 3F.2.3 · §18: guardado exitoso → NO debe
                 * quedar NINGÚN timer relacionado con este
                 * vehículo (debounce, retry, contadores).
                 */

                reiniciarRecuperacionVehiculo(vehiculoId);


                /*
                 * FASE 3F.1 · P2 · feedback de éxito.
                 */

                establecerFeedbackGuardadoPlanificacion(
                    vehiculoId,
                    "ok"
                );

            } else {

                /*
                 * FASE 3F.2.2 · §8 · ÉXITO CON CAMBIOS
                 * DURANTE EL POST:
                 *   versionActual !== versionEnviada
                 * → versionGuardada quedó en versionEnviada (el
                 * snapshot anterior) y NO llegó a versionActual,
                 * por lo que modificado permanece true. El
                 * autosave se reprograma para enviar el estado
                 * final.
                 *
                 * FASE 3F.2.1 · PARTE 11: se abre una ventana
                 * de debounce nueva de 3 segundos para enviar,
                 * en un único POST posterior, el estado final
                 * (v6, v7 y v8 se coalescen en uno).
                 *
                 * FASE 3F.2.3 · este intento terminó bien: el
                 * ciclo de recuperación se reinicia antes de
                 * rearmar (sin restos de intentos previos).
                 */

                reiniciarRecuperacionVehiculo(vehiculoId);

                programarAutosave(plan);
            }

            return resultado;
        }


        /*
         * Fallo: el plan conserva (o recupera) el estado
         * modificado para que no se pierdan los cambios.
         */

        /*
         * FASE 3F.2.2 · §10/§11 · ERROR (incluye el timeout
         * de 15 s, que se trata como cualquier otro error):
         * modificado permanece true y versionGuardada NO
         * avanza; solo se refresca versionActual. Sin retry
         * automático en esta microfase.
         */
        plan.modificado = true;

        estadoVersiones.versionActual =
            Number(plan.versionModificacion) || 0;


        const fallo =
            resultado &&
            typeof resultado === "object"
                ? resultado
                : {
                    ok: false,
                    error: "Respuesta no válida del servidor"
                };


        /*
         * FASE 3F.1 · P2/P9: feedback visible de error,
         * sin depender exclusivamente de console.error.
         */

        establecerFeedbackGuardadoPlanificacion(
            vehiculoId,
            "error"
        );


        console.error(
            "No se ha guardado la planificación de " +
            vehiculoId + ":",
            fallo
        );


        /*
         * FASE 3F.2.3 · §4/§17: el fallo (incluido el timeout
         * de 15 s, que se trata como cualquier otro error)
         * cuenta como intento fallido y programa el SIGUIENTE
         * intento con el backoff centralizado. El retry
         * re-capturará la versión vigente justo antes de su
         * POST (nunca un snapshot antiguo, §8). Si es un
         * guardado MANUAL o se agotaron los intentos, no se
         * programa nada (§13/§15).
         */

        if (automatico) {
            programarReintentoAutosave(vehiculoId);
        }


        return fallo;

    } catch (error) {

        /*
         * FASE 3F.2.2 · §10 · excepción (incluye el timeout
         * de 15 s): idéntico al error — versionGuardada sin
         * avanzar, carril liberado en el finally, sin retry.
         */
        plan.modificado = true;

        estadoVersiones.versionActual =
            Number(plan.versionModificacion) || 0;

        establecerFeedbackGuardadoPlanificacion(
            vehiculoId,
            "error"
        );

        console.error(
            "Error guardando la planificación de " +
            vehiculoId + ":",
            error
        );


        /*
         * FASE 3F.2.3 · misma recuperación que el camino de
         * error: intento fallido + backoff (solo automático).
         */

        if (automatico) {
            programarReintentoAutosave(vehiculoId);
        }

        return {
            ok: false,
            error: "Error inesperado guardando la planificación"
        };

    } finally {

        guardandoPlanificacion = false;

        vehiculoGuardandoPlanificacion = "";


        /*
         * FASE 3F.2.3 · §7: el indicador "pendiente durante
         * vuelo" es EXCLUSIVO del POST en curso. Al terminar,
         * el trabajo pendiente (si lo hay) queda representado
         * por el retry o el debounce ya programados en el
         * cuerpo del try/catch.
         */
        const estadoRecupFinal =
            estadoRecuperacionAutosave[
                String(vehiculoId)
            ];

        if (estadoRecupFinal) {
            estadoRecupFinal.pendienteDuranteVuelo = false;
        }


        /*
         * FASE 3F.1 · P4: actualización inmediata de la
         * interfaz (indicador + botón) con el estado de
         * guardado ya liberado.
         */

        renderizarPlanificacion();


        /*
         * FASE 3F.2.1 · PARTE 18/19: el carril no puede
         * quedarse bloqueado. Se atiende la cola del motor.
         *
         * Si el guardado lo lanzó el motor, su marca
         * (vehiculoAutosaveEnCurso) sigue activa y esta
         * llamada no arranca nada; el motor libera su marca
         * después, en su propio .finally, y encadena el
         * siguiente vehículo.
         *
         * Si el guardado se lanzó directamente, fuera del
         * motor, esta llamada es la que evita que la cola
         * se quede sin procesamiento.
         */

        procesarColaAutosave();
    }
}


/* ============================================================
   FASE 3F.1 · BOTÓN DE GUARDADO · ESTADOS · FEEDBACK
============================================================ */

/*
 * Vehículo que tiene un POST en curso (null si ninguno).
 */
let vehiculoGuardandoPlanificacion = "";


/*
 * Feedback visible del último guardado de un vehículo.
 * estado: "" | "ok" | "error" | "vacio"
 */
let estadoFeedbackGuardadoPlanificacion = {
    vehiculoId: "",
    estado: ""
};


let feedbackGuardadoPlanificacionTimeout = null;


const DURACION_FEEDBACK_GUARDADO_MS = 4000;


function limpiarFeedbackGuardadoPlanificacion() {

    estadoFeedbackGuardadoPlanificacion = {
        vehiculoId: "",
        estado: ""
    };


    if (
        feedbackGuardadoPlanificacionTimeout !==
        null
    ) {

        try {

            window.clearTimeout(
                feedbackGuardadoPlanificacionTimeout
            );

        } catch (error) {
            /* entorno sin timers: ignorar */
        }

        feedbackGuardadoPlanificacionTimeout =
            null;
    }
}


function establecerFeedbackGuardadoPlanificacion(
    vehiculoId,
    estado
) {

    limpiarFeedbackGuardadoPlanificacion();


    if (!vehiculoId || !estado) {
        return;
    }


    estadoFeedbackGuardadoPlanificacion = {
        vehiculoId: String(vehiculoId),
        estado: String(estado)
    };


    try {

        feedbackGuardadoPlanificacionTimeout =
            window.setTimeout(
                function() {

                    limpiarFeedbackGuardadoPlanificacion();

                    renderizarPlanificacion();
                },
                DURACION_FEEDBACK_GUARDADO_MS
            );

    } catch (error) {

        /*
         * Si el entorno no dispone de timers, el feedback
         * permanece hasta el siguiente renderizado.
         */

        feedbackGuardadoPlanificacionTimeout =
            null;
    }
}


/*
 * FASE 3F.2.4 · I4: aviso de ERROR (o de plan sin paradas)
 * de guardado de un vehículo que NO está seleccionado.
 *
 * El fallo ya queda registrado en el feedback existente
 * (estadoFeedbackGuardadoPlanificacion), pero ese feedback se
 * muestra en el botón del vehículo SELECCIONADO: si falla V2
 * mientras el usuario mira V1, no había ninguna señal visible.
 *
 * Este aviso es ADICIONAL (nunca sustituye al indicador ni al
 * badge):
 *   - solo se muestra si el vehículo fallido NO es el
 *     seleccionado (para él ya está el propio botón);
 *   - el badge del vehículo fallido sigue en "cambios
 *     pendientes" y el plan conserva modificado = true;
 *   - desaparece con el propio feedback (éxito posterior o
 *     caducidad del feedback), igual que el resto de estados.
 */
function crearAvisoErrorGuardadoPlanificacion() {

    const estadoFeedback =
        estadoFeedbackGuardadoPlanificacion.estado;


    if (
        estadoFeedback !== "error" &&
        estadoFeedback !== "vacio"
    ) {
        return "";
    }


    const vehiculoId =
        String(
            estadoFeedbackGuardadoPlanificacion.vehiculoId ||
            ""
        );


    if (!vehiculoId) {
        return "";
    }


    /*
     * Vehículo seleccionado: su propio botón ya muestra el
     * estado (error o plan sin paradas). No se duplica el aviso.
     */

    if (
        String(
            vehiculoPlanSeleccionado || ""
        ) === vehiculoId
    ) {
        return "";
    }


    return `

        <div
            class="aviso-error-guardado-plan"
            role="alert"
            style="
                display: block;
                margin-top: 8px;
                padding: 6px 8px;
                border: 1px solid var(--danger);
                border-radius: 6px;
                background: var(--danger-soft);
                color: var(--danger);
                font-size: 11px;
                font-weight: 700;
            "
        >
            ⚠ ${
                estadoFeedback === "vacio"
                    ? "Planificación sin paradas no guardada"
                    : "No se ha podido guardar"
            } ${escaparHTML(
                vehiculoId
            )}
        </div>

    `;
}


/*
 * Estado del botón de guardado para un plan concreto.
 * Devuelve texto, clase y si debe quedar deshabilitado.
 */
function obtenerEstadoBotonGuardarPlanificacion(
    plan
) {

    const deshabilitado =
        guardandoPlanificacion === true;


    if (
        deshabilitado &&
        vehiculoGuardandoPlanificacion ===
            plan.vehiculoId
    ) {

        return {
            texto: "⏳ Guardando...",
            deshabilitado: true,
            clase: "guardando"
        };
    }


    /*
     * FASE 3F.2.4 · I2: la transmisión global está ocupada por
     * OTRO vehículo (el seleccionado no es el que está en
     * vuelo). El botón sigue deshabilitado —nunca se permiten
     * POST simultáneos— pero ahora explica el motivo.
     */

    if (deshabilitado) {

        return {
            texto: "⏳ Guardando otro vehículo...",
            deshabilitado: true,
            clase: "guardando"
        };
    }


    /*
     * FASE 3F.6.6-B2 · el botón refleja el bloqueo temporal:
     * deshabilitado, sin permitir clics, e indicando el motivo.
     * La guarda real la aplica guardarPlanificacionVehiculo.
     */
    if (pausaCambioDia) {

        return {
            texto: "⏸ Guardado en pausa por cambio de día",
            deshabilitado: true,
            clase: "pausado"
        };
    }


    if (!fechaPertenenciaPlan(plan)) {

        return {
            texto: "🚫 Fecha desconocida — guardado bloqueado",
            deshabilitado: true,
            clase: "bloqueado"
        };
    }


    /*
     * FASE 3F.6.7-C2 · borrado en curso: el botón manual queda
     * deshabilitado con motivo visible. La guarda real la
     * aplica guardarPlanificacionVehiculo.
     *
     * FASE 3F.6.7-C4-B · el bloqueo global también deshabilita,
     * con su propio mensaje.
     */
    if (bloqueoGlobalMarcas) {

        return {
            texto: "🚫 Registro de borrados ilegible — guardado bloqueado",
            deshabilitado: true,
            clase: "bloqueado"
        };
    }


    if (bloqueoBorradoActivo(plan.vehiculoId)) {

        return {
            texto: "🚫 Borrado en curso — guardado bloqueado",
            deshabilitado: true,
            clase: "bloqueado"
        };
    }


    if (
        estadoFeedbackGuardadoPlanificacion.vehiculoId ===
            String(plan.vehiculoId)
    ) {

        if (
            estadoFeedbackGuardadoPlanificacion.estado ===
            "ok"
        ) {

            return {
                texto: "✓ Planificación guardada",
                deshabilitado: deshabilitado,
                clase: "guardado"
            };
        }


        if (
            estadoFeedbackGuardadoPlanificacion.estado ===
            "vacio"
        ) {

            return {
                texto: "⚠ Plan sin paradas — no guardado",
                deshabilitado: deshabilitado,
                clase: "error"
            };
        }


        if (
            estadoFeedbackGuardadoPlanificacion.estado ===
            "error"
        ) {

            return {
                texto: "⚠ No se ha podido guardar",
                deshabilitado: deshabilitado,
                clase: "error"
            };
        }
    }


    if (plan.modificado === true) {

        return {
            texto: "💾 Guardar cambios",
            deshabilitado: deshabilitado,
            clase: "pendiente"
        };
    }


    return {
        texto: "💾 Guardar planificación",
        deshabilitado: deshabilitado,
        clase: "sin-cambios"
    };
}


function crearBotonGuardarPlanificacion(plan) {

    const estado =
        obtenerEstadoBotonGuardarPlanificacion(
            plan
        );


    return `

        <button
            type="button"
            id="boton-guardar-planificacion"
            class="
                boton-guardar-planificacion
                ${estado.clase}
            "
            ${
                estado.deshabilitado
                    ? "disabled"
                    : ""
            }
            onclick="
                guardarPlanificacionVehiculoSeleccionado()
            "
        >
            ${estado.texto}
        </button>

    `;
}


/*
 * Disparador del botón: FASE 3F.2.1 · funciona como FLUSH
 * del mismo motor de autosave. No crea un sistema paralelo:
 *
 * - con debounce pendiente → cancela el temporizador y
 *   guarda inmediatamente (sin esperar 3 segundos);
 * - sin debounce → comportamiento anterior;
 * - con POST en curso → no inicia un segundo envío; si es
 *   el mismo vehículo lo decide la comparación de versiones
 *   del POST en vuelo, y si es otro vehículo queda en cola.
 */
function guardarPlanificacionVehiculoSeleccionado() {

    if (!vehiculoPlanSeleccionado) {

        return Promise.resolve({
            ok: false,
            error: "No hay ningún vehículo seleccionado"
        });
    }


    const vehiculoId =
        String(vehiculoPlanSeleccionado);


    /*
     * FLUSH · se cancela el debounce de este vehículo.
     */

    cancelarDebounceAutosave(vehiculoId);


    /*
     * FASE 3F.2.3 · §13/§14: el guardado manual cancela
     * también la espera de retry/backoff del vehículo → nunca
     * coexisten "manual POST + retry POST". Si el vehículo
     * está EN VUELO no se toca su bookkeeping: ese POST en
     * curso sigue siendo el que decide con las versiones.
     */

    const enVuelo =
        vehiculoAutosaveEnCurso === vehiculoId;


    if (!enVuelo) {

        reiniciarRecuperacionVehiculo(vehiculoId);
    }


    /*
     * Carril libre → guardado inmediato por el motor,
     * con semántica MANUAL (sin reintentos automáticos).
     */

    if (!carrilAutosaveOcupado()) {

        return ejecutarAutosaveVehiculo(
            vehiculoId,
            { automatico: false }
        );
    }


    /*
     * Carril ocupado → nunca un segundo POST.
     * Si es el vehículo en vuelo, el POST actual ya decidirá
     * con las versiones. Si es otro, queda pendiente en la
     * cola y se procesará cuando el carril se libere.
     */

    if (!enVuelo) {

        const plan =
            planificacionDia[vehiculoId];


        if (plan && plan.modificado === true) {

            encolarAutosave(vehiculoId);
        }
    }


    return Promise.resolve({
        ok: false,
        omitido: true,
        error: "Ya hay un guardado de planificación en curso"
    });
}


/* ============================================================
   FASE 3F.1 · PROTECCIÓN ANTES DE SALIR / RECARGAR
============================================================ */

function hayPlanificacionModificadaSinGuardar() {

    return Object.keys(
        planificacionDia || {}
    ).some(
        function(vehiculoId) {

            const plan =
                planificacionDia[vehiculoId];

            return (
                !!plan &&
                plan.modificado === true
            );
        }
    );
}


window.addEventListener(
    "beforeunload",
    function(evento) {

        if (
            !hayPlanificacionModificadaSinGuardar()
        ) {
            return;
        }


        const mensaje =
            pausaCambioDia
                ? "Hay cambios de planificación sin guardar (guardado en pausa por cambio de día)."
                : "Hay cambios de planificación sin guardar.";


        if (
            typeof evento.preventDefault ===
            "function"
        ) {

            evento.preventDefault();
        }


        evento.returnValue = mensaje;

        return mensaje;
    }
);


/* ============================================================
   FASE 3F.6.6-B2 · FECHA DE PERTENENCIA Y PAUSA POR CAMBIO DE DÍA
   ------------------------------------------------------------
   - Cada plan conserva la fecha con la que se cargó (fecha de
     pertenencia). Los payloads la copian; nunca la recalculan.
   - Sin fecha válida no hay envíos (ni manuales ni automáticos).
   - Al cambiar el día con trabajo pendiente se entra en pausa:
     se cancelan temporizadores (NO se tocan datos ni versiones),
     se bloquean nuevos envíos y se pide decisión explícita.
   - Un POST ya en vuelo termina con su payload y fecha
     originales: aquí nunca se cancela ni se reescribe.
============================================================ */

let fechaServidor = null;

let pausaCambioDia = null;

/*
 * FASE 3F.6.6-B3 · decisión explícita "Guardar en D": mientras
 * la fecha autorizada coincida con la del servidor, el control
 * periódico no vuelve a pausar el trabajo pendiente de ese
 * día. Se limpia al reconstruir (nuevo día u otra decisión).
 */
let resolucionCambioDia = null;

/*
 * FASE 3F.6.6-B3 · recarga limpia fallida: día intentado y
 * motivo visible. Bloquea envíos hasta reintento explícito.
 */
let falloRecargaDia = null;

let recargaLimpiaEnCurso = false;

let ultimoDiaRecargaIntentada = "";


/*
 * Valida YYYY-MM-DD con calendario real (sin objetos Date,
 * sin zonas horarias). Devuelve la cadena o null.
 */
function fechaServidorValidaRutas(valor) {

    if (typeof valor !== "string") {

        return null;
    }


    const coincidencia =
        /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);


    if (!coincidencia) {

        return null;
    }


    const anio = Number(coincidencia[1]);

    const mes = Number(coincidencia[2]);

    const dia = Number(coincidencia[3]);


    if (
        mes < 1 ||
        mes > 12 ||
        dia < 1
    ) {

        return null;
    }


    const bisiesto =
        (anio % 4 === 0 && anio % 100 !== 0) ||
        anio % 400 === 0;

    const diasPorMes = [
        31, bisiesto ? 29 : 28, 31, 30, 31, 30,
        31, 31, 30, 31, 30, 31
    ];


    if (dia > diasPorMes[mes - 1]) {

        return null;
    }


    return valor;
}


function establecerFechaServidor(valor) {

    const nuevo =
        fechaServidorValidaRutas(valor) || null;


    /*
     * FASE 3F.6.6-B3 · una fecha efectiva distinta invalida
     * decisiones y errores anteriores: el estado arranca limpio.
     */
    if (nuevo !== fechaServidor) {

        resolucionCambioDia = null;

        falloRecargaDia = null;
    }


    fechaServidor = nuevo;


    return fechaServidor;
}


function obtenerInfoDiaPlanificacion() {

    return {

        fechaServidor:
            fechaServidor,

        pausa:
            pausaCambioDia
                ? {
                    fechaPlan:
                        pausaCambioDia.fechaPlan,
                    fechaNueva:
                        pausaCambioDia.fechaNueva
                }
                : null
    };
}


function fechaPertenenciaPlan(plan) {

    if (!plan) {

        return null;
    }


    return fechaServidorValidaRutas(plan.fecha);
}


/*
 * Motivo por el que un guardado no puede emitirse, o null si
 * puede intentarse. No altera ningún estado: solo informa.
 */
function motivoBloqueoGuardado(plan) {

    /*
     * FASE 3F.6.7-C4-B · bloqueo global por registro de
     * borrados ilegible: precede a cualquier otro motivo.
     */
    if (bloqueoGlobalMarcas) {

        return (
            bloqueoGlobalMarcas.mensaje ||
            "Guardados bloqueados por registro de borrados ilegible."
        );
    }


    if (pausaCambioDia) {

        return (
            "Guardado en pausa por cambio de día " +
            "(plan del " + pausaCambioDia.fechaPlan +
            ", hoy " + pausaCambioDia.fechaNueva + ")."
        );
    }


    /*
     * FASE 3F.6.7-C2 · borrado en curso para este vehículo:
     * ningún guardado (manual, auto, retry o recuperado)
     * puede emitirse ni rearmarse mientras dure.
     */
    if (bloqueoBorradoActivo(plan.vehiculoId)) {

        return (
            "Borrado en curso: guardado bloqueado para este vehículo."
        );
    }


    if (!fechaPertenenciaPlan(plan)) {

        return (
            "Fecha de la planificación desconocida: " +
            "guardado bloqueado."
        );
    }


    /*
     * FASE 3F.6.6-B3 · recarga del día nuevo fallida: no se
     * permite guardar con la fecha antigua sin que el error
     * sea visible (el banner lo muestra y permite reintentar).
     */
    if (falloRecargaDia) {

        return (
            "No se pudo cargar el día " +
            falloRecargaDia.fechaIntentada +
            ": guardado bloqueado hasta reintentar."
        );
    }


    return null;
}


function recuperacionLimpia() {

    return Object.keys(
        estadoRecuperacionAutosave || {}
    ).every(
        function(vehiculoId) {

            const estado =
                estadoRecuperacionAutosave[vehiculoId];


            return (
                !estado ||
                (
                    estado.timerReintento === null &&
                    estado.esperandoRecuperacion !== true
                )
            );
        }
    );
}


/*
 * Evalúa si el día local sigue coincidiendo con la fecha de
 * pertenencia. Barata e idempotente: pensada para llamarse en
 * cada tick del reloj y en cada vía de envío.
 */
function evaluarCambioDia() {

    let hoy = "";

    try {

        hoy = fechaLocalYYYYMMDD();

    } catch (error) {

        return "error-reloj";
    }


    if (!fechaServidor) {

        return "sin-referencia";
    }


    if (pausaCambioDia) {

        if (pausaCambioDia.fechaNueva !== hoy) {

            pausaCambioDia.fechaNueva = hoy;

            renderizarPlanificacion();

            if (
                typeof actualizarFechaPlanificacion ===
                    "function"
            ) {

                try {

                    actualizarFechaPlanificacion();

                } catch (error) {
                    /* solo presentación: no interrumpe */
                }
            }
        }


        return "en-pausa";
    }


    if (hoy === fechaServidor) {

        return "coherente";
    }


    /*
     * BLOQUE 8 · una respuesta de borrado pendiente puede
     * llegar después de reconstruir los planes. No se recarga
     * el día mientras el borrado siga en vuelo: el siguiente
     * tick decidirá con el estado final.
     */
    if (hayBorradoEnCurso()) {

        return "en-vuelo";
    }


    /*
     * FASE 3F.6.6-B3 · CR-1: si el usuario autorizó guardar en
     * el día original y sigue habiendo trabajo de ese día, el
     * control periódico no vuelve a pausar ni cancela el
     * autosave autorizado. Al drenar, cae al camino limpio.
     */
    if (
        resolucionCambioDia &&
        resolucionCambioDia.fechaPlan === fechaServidor &&
        hayPlanificacionModificadaSinGuardar()
    ) {

        return "resuelto-guardar-D";
    }


    /*
     * FASE 3F.6.6-B3 · AL-1: con petición en curso no se pausa
     * ni se dialoga: el vuelo termina intacto y el siguiente
     * tick decidirá (pausa o recarga) con el estado final.
     */
    if (carrilAutosaveOcupado()) {

        return "en-vuelo";
    }


    const limpio =
        !hayPlanificacionModificadaSinGuardar() &&
        !carrilAutosaveOcupado() &&
        recuperacionLimpia();


    if (limpio) {

        recargarPlanificacionLimpia(hoy);

        return "recargando";
    }


    activarPausaCambioDia(fechaServidor, hoy);


    return "pausado";
}


function activarPausaCambioDia(fechaPlan, fechaNueva) {

    pausaCambioDia = {

        fechaPlan:
            fechaPlan,

        fechaNueva:
            fechaNueva,

        dialogoMostrado:
            false
    };


    /*
     * Solo temporizadores: las modificaciones, versiones y
     * recuperación pendiente se conservan intactas. El POST
     * en vuelo (si lo hay) sigue su curso con su payload.
     */

    Object.keys(planificacionDia || {}).forEach(
        function(vehiculoId) {

            const plan =
                planificacionDia[vehiculoId];


            if (
                plan &&
                plan.modificado === true
            ) {

                cancelarEsperasAutosave(vehiculoId);
            }
        }
    );


    colaAutosave = [];


    renderizarPlanificacion();


    if (
        typeof actualizarFechaPlanificacion ===
            "function"
    ) {

        try {

            actualizarFechaPlanificacion();

        } catch (error) {
            /* solo presentación: no interrumpe */
        }
    }


    mostrarDialogoCambioDia();
}


function reanudarGuardadoPausado() {

    if (!pausaCambioDia) {

        return;
    }


    const fechaAutorizada =
        pausaCambioDia.fechaPlan;


    pausaCambioDia = null;

    cerrarDialogoCambioDia();

    renderizarPlanificacion();


    /*
     * FASE 3F.6.6-B3 · CR-1: la decisión explícita autoriza
     * drenar el trabajo pendiente del día original. Mientras
     * siga habiendo ese trabajo, evaluarCambioDia no vuelve
     * a pausar ni cancela el autosave autorizado.
     */
    resolucionCambioDia = {

        fechaPlan:
            fechaAutorizada
    };


    if (
        typeof actualizarFechaPlanificacion ===
            "function"
    ) {

        try {

            actualizarFechaPlanificacion();

        } catch (error) {
            /* solo presentación: no interrumpe */
        }
    }


    /*
     * Los planes conservan su fecha de pertenencia: los
     * payloads que se construyan ahora guardarán en el día
     * original, nunca en el nuevo.
     */

    Object.keys(planificacionDia || {}).forEach(
        function(vehiculoId) {

            const plan =
                planificacionDia[vehiculoId];


            if (
                plan &&
                plan.modificado === true
            ) {

                programarAutosave(plan);
            }
        }
    );
}


/*
 * FASE 3F.6.6-B3 · AL-2: vuelve al diálogo sin descartar nada.
 * El estado pendiente queda íntegro para una nueva decisión.
 */
function volverADialogoPausa() {

    if (pausaCambioDia) {

        pausaCambioDia.dialogoMostrado = false;

        mostrarDialogoCambioDia();
    }
}


async function descartarCambiosYCargarDiaNuevo() {

    cerrarDialogoCambioDia();


    /*
     * FASE 3F.6.6-B3 · AL-2: la confirmación cubre el estado
     * exacto de este instante. Si aparece una edición nueva
     * durante las esperas, no se descarta silenciosamente.
     */
    const versionesConfirmadas = {};

    Object.keys(planificacionDia || {}).forEach(
        function(vehiculoId) {

            const plan =
                planificacionDia[vehiculoId];


            versionesConfirmadas[vehiculoId] =
                plan
                    ? Number(plan.versionModificacion) || 0
                    : -1;
        }
    );


    function huboEdicionIntermedia() {

        const actuales =
            Object.keys(planificacionDia || {});


        if (
            actuales.length !==
            Object.keys(versionesConfirmadas).length
        ) {

            return true;
        }


        return actuales.some(
            function(vehiculoId) {

                const plan =
                    planificacionDia[vehiculoId];


                return (
                    !plan ||
                    (
                        Number(plan.versionModificacion) ||
                        0
                    ) !== versionesConfirmadas[vehiculoId]
                );
            }
        );
    }


    /*
     * BLOQUE 8 · con una operación en vuelo no se inicia el
     * descarte: su respuesta podría llegar después de sustituir
     * los planes y escribir sobre el estado equivocado.
     */
    if (
        carrilAutosaveOcupado() ||
        hayBorradoEnCurso()
    ) {

        volverADialogoPausa();

        return;
    }


    let datos = null;

    try {

        datos =
            await API.obtenerDatos();

    } catch (error) {

        console.error(
            "No se pudo cargar la planificación del nuevo día:",
            error
        );


        volverADialogoPausa();


        return;
    }


    /*
     * BLOQUE 8 · la espera de la lectura también puede solaparse
     * con un guardado o un borrado iniciado después del clic.
     */
    if (
        carrilAutosaveOcupado() ||
        hayBorradoEnCurso()
    ) {

        console.error(
            "Descarte anulado: hay una operación de guardado o borrado en curso."
        );


        volverADialogoPausa();


        return;
    }


    /*
     * FASE 3F.6.6-B3 · AL-2: edición nueva durante la espera →
     * la confirmación anterior ya no cubre el estado actual:
     * se vuelve al diálogo sin descartar nada.
     */

    if (huboEdicionIntermedia()) {

        console.error(
            "Descarte anulado: hay ediciones posteriores a la confirmación."
        );


        volverADialogoPausa();


        return;
    }


    /*
     * Solo se descarta DESPUÉS de tener datos nuevos válidos:
     * si la normalización falla, el estado pendiente sigue
     * intacto y se vuelve al diálogo.
     */

    let normalizados = null;

    try {

        normalizados =
            normalizarDatosAplicacion(datos);

    } catch (error) {

        console.error(
            "Datos del nuevo día no válidos:",
            error
        );


        volverADialogoPausa();


        return;
    }


    /*
     * FASE 3F.6.6-B3 · AL-2: validar la fecha del servidor
     * antes de descartar y comprobar de nuevo que no haya
     * ediciones intermedias (también durante la
     * normalización, aunque sea síncrona).
     */

    if (huboEdicionIntermedia()) {

        console.error(
            "Descarte anulado: hay ediciones posteriores a la confirmación."
        );


        volverADialogoPausa();


        return;
    }


    let diaActual = "";

    try {

        diaActual = fechaLocalYYYYMMDD();

    } catch (error) {

        diaActual = "";
    }


    if (
        !fechaServidorValidaRutas(
            normalizados.FECHA_SERVIDOR
        ) ||
        normalizados.FECHA_SERVIDOR !== diaActual
    ) {

        console.error(
            "Descarte anulado: los datos no pertenecen al día actual."
        );


        volverADialogoPausa();


        return;
    }


    window.DATOS_MOCK = normalizados;

    cargarPlanificacionDesdeDatos();

    renderizarPlanificacion();

    /*
     * BLOQUE 7 · al sustituir la planificación por otro día,
     * el mapa no puede conservar el recorrido del día anterior.
     */
    refrescarMapaPlanificacion();


    if (
        typeof actualizarFechaPlanificacion ===
            "function"
    ) {

        try {

            actualizarFechaPlanificacion();

        } catch (error) {
            /* solo presentación: no interrumpe */
        }
    }
}


async function recargarPlanificacionLimpia(nuevoDia) {

    const diaSolicitado =
        fechaServidorValidaRutas(nuevoDia);


    if (!diaSolicitado) {

        return;
    }


    if (
        recargaLimpiaEnCurso ||
        ultimoDiaRecargaIntentada === diaSolicitado
    ) {

        return;
    }


    /*
     * BLOQUE 8 · no se inicia una lectura que podría competir
     * con un borrado en vuelo.
     */
    if (hayBorradoEnCurso()) {

        return;
    }


    /*
     * BLOQUE 8 · el intento de recarga ya no representa el
     * estado confirmado del plan mostrado. Se retira cualquier
     * confirmación anterior aunque la lectura acabe fallando.
     */
    limpiarFeedbackGuardadoPlanificacion();


    recargaLimpiaEnCurso = true;

    ultimoDiaRecargaIntentada = diaSolicitado;


    try {

        const datos =
            await API.obtenerDatos();


        /*
         * Si el usuario modificó algo durante la lectura, no
         * se reconstruye encima: el siguiente tick detectará
         * el día cambiado con trabajo pendiente y pausará.
         *
         * BLOQUE 8 · un intento abortado no es un intento
         * fallido: se libera la marca para que, una vez
         * resuelto el trabajo pendiente, el día pueda
         * recargarse de verdad.
         */

        if (
            hayPlanificacionModificadaSinGuardar() ||
            carrilAutosaveOcupado() ||
            !recuperacionLimpia() ||
            hayBorradoEnCurso()
        ) {

            ultimoDiaRecargaIntentada = "";

            return;
        }


        /*
         * BLOQUE 8 · si el reloj ya ha pasado a otro día
         * mientras se leía, esta respuesta pertenece a un día
         * anterior y no debe sustituir el estado actual.
         */
        let diaActual = "";

        try {

            diaActual = fechaLocalYYYYMMDD();

        } catch (error) {

            diaActual = "";
        }


        if (diaActual !== diaSolicitado) {

            ultimoDiaRecargaIntentada = "";

            return;
        }


        const normalizados =
            normalizarDatosAplicacion(datos);


        /*
         * BLOQUE 8 · la respuesta debe pertenecer exactamente
         * al día solicitado. Si el servidor devuelve otro día,
         * no se aplica y el fallo queda visible para reintentar.
         */
        if (
            normalizados.FECHA_SERVIDOR !==
            diaSolicitado
        ) {

            falloRecargaDia = {

                fechaIntentada:
                    diaSolicitado,

                mensaje:
                    "No se pudo cargar la planificación del día " +
                    diaSolicitado +
                    ": el servidor devolvió otra fecha."
            };

            renderizarPlanificacion();

            return;
        }


        window.DATOS_MOCK =
            normalizados;

        cargarPlanificacionDesdeDatos();

        renderizarPlanificacion();

        /*
         * BLOQUE 7 · recarga limpia de otro día: se retira el
         * recorrido calculado que ya no corresponde.
         */
        refrescarMapaPlanificacion();


        if (
            typeof actualizarFechaPlanificacion ===
                "function"
        ) {

            actualizarFechaPlanificacion();
        }

    } catch (error) {

        console.error(
            "No se pudo recargar la planificación del nuevo día:",
            error
        );


        /*
         * FASE 3F.6.6-B3 · ME-1: el fallo queda visible y
         * bloquea envíos con la fecha antigua hasta un
         * reintento explícito (clic en el aviso). No se
         * descarta nada ni se reintenta en bucle.
         */
        falloRecargaDia = {

            fechaIntentada:
                diaSolicitado,

            mensaje:
                "No se pudo cargar la planificación del día " +
                diaSolicitado + "."
        };

        renderizarPlanificacion();

    } finally {

        recargaLimpiaEnCurso = false;
    }
}


function cerrarDialogoCambioDia() {

    const existente =
        document.getElementById(
            "dialogo-cambio-dia"
        );


    if (
        existente &&
        existente.parentNode
    ) {

        existente.parentNode.removeChild(existente);
    }


    const confirmacion =
        document.getElementById(
            "dialogo-confirmar-descarte"
        );


    if (
        confirmacion &&
        confirmacion.parentNode
    ) {

        confirmacion.parentNode.removeChild(confirmacion);
    }
}


function mostrarDialogoCambioDia() {

    if (
        !pausaCambioDia ||
        pausaCambioDia.dialogoMostrado
    ) {

        return;
    }


    if (
        typeof document === "undefined" ||
        !document.body
    ) {

        return;
    }


    cerrarDialogoCambioDia();


    const afectados =
        Object.keys(planificacionDia || {})
            .filter(
                function(vehiculoId) {

                    const plan =
                        planificacionDia[vehiculoId];


                    return (
                        !!plan &&
                        plan.modificado === true
                    );
                }
            )
            .map(
                function(vehiculoId) {

                    return (
                        obtenerNombreVehiculo(vehiculoId) +
                        " (" + vehiculoId + ")"
                    );
                }
            );


    const fondo =
        document.createElement("div");

    fondo.id = "dialogo-cambio-dia";

    fondo.setAttribute("role", "dialog");

    fondo.setAttribute("aria-modal", "true");

    fondo.style.cssText =
        "position:fixed;inset:0;z-index:9999;" +
        "background:rgba(0,0,0,0.55);display:flex;" +
        "align-items:center;justify-content:center;padding:16px;";


    const panel =
        document.createElement("div");

    panel.style.cssText =
        "background:#fff;color:#222;max-width:520px;width:100%;" +
        "border-radius:12px;padding:20px 22px;" +
        "font-family:inherit;box-shadow:0 12px 40px rgba(0,0,0,0.35);";


    const titulo =
        document.createElement("h2");

    titulo.textContent = "Ha cambiado el día";

    titulo.style.cssText =
        "margin:0 0 8px;font-size:20px;";


    const cuerpo =
        document.createElement("p");

    cuerpo.textContent =
        "Estás editando la planificación del " +
        pausaCambioDia.fechaPlan + " y hoy ya es " +
        pausaCambioDia.fechaNueva + ". " +
        "El guardado está en pausa: no se ha enviado nada " +
        "al día nuevo ni se ha perdido ningún cambio." +
        (
            afectados.length
                ? " Pendientes: " + afectados.join(", ") + "."
                : ""
        );

    cuerpo.style.cssText =
        "margin:0 0 16px;line-height:1.5;";


    function crearBoton(texto, estilos) {

        const boton =
            document.createElement("button");

        boton.type = "button";

        boton.textContent = texto;

        boton.style.cssText =
            "display:block;width:100%;margin:8px 0 0;" +
            "padding:10px 12px;border-radius:8px;cursor:pointer;" +
            "font-size:15px;" + estilos;


        return boton;
    }


    const botonGuardar =
        crearBoton(
            "Guardar cambios en el " + pausaCambioDia.fechaPlan,
            "background:#1976d2;color:#fff;border:1px solid #1976d2;"
        );

    botonGuardar.addEventListener(
        "click",
        function() {

            reanudarGuardadoPausado();
        }
    );


    const botonDescartar =
        crearBoton(
            "Descartar cambios y cargar el " + pausaCambioDia.fechaNueva,
            "background:#fff;color:#c62828;border:1px solid #c62828;"
        );

    botonDescartar.addEventListener(
        "click",
        function() {

            mostrarConfirmacionDescarte();
        }
    );


    const botonPausa =
        crearBoton(
            "Seguir en pausa (recomendado)",
            "background:#eee;color:#222;border:1px solid #bbb;"
        );

    botonPausa.addEventListener(
        "click",
        function() {

            cerrarDialogoCambioDia();
        }
    );


    fondo.addEventListener(
        "keydown",
        function(evento) {

            if (
                evento &&
                evento.key === "Escape"
            ) {

                cerrarDialogoCambioDia();
            }
        }
    );


    panel.appendChild(titulo);

    panel.appendChild(cuerpo);

    panel.appendChild(botonGuardar);

    panel.appendChild(botonDescartar);

    panel.appendChild(botonPausa);

    fondo.appendChild(panel);

    document.body.appendChild(fondo);


    /*
     * FASE 3F.6.6-B3 · la marca solo se activa cuando el
     * diálogo ya existe en el DOM: si algo anterior fallara,
     * el siguiente tick puede reintentarlo.
     */
    pausaCambioDia.dialogoMostrado = true;


    try {

        botonPausa.focus();

    } catch (error) {
        /* foco opcional: no interrumpe */
    }
}


function mostrarConfirmacionDescarte() {

    if (!pausaCambioDia) {

        return;
    }


    cerrarDialogoCambioDia();


    const pendientes =
        Object.keys(planificacionDia || {}).filter(
            function(vehiculoId) {

                const plan =
                    planificacionDia[vehiculoId];


                return (
                    !!plan &&
                    plan.modificado === true
                );
            }
        );


    const fondo =
        document.createElement("div");

    fondo.id = "dialogo-confirmar-descarte";

    fondo.setAttribute("role", "alertdialog");

    fondo.setAttribute("aria-modal", "true");

    fondo.style.cssText =
        "position:fixed;inset:0;z-index:10000;" +
        "background:rgba(0,0,0,0.65);display:flex;" +
        "align-items:center;justify-content:center;padding:16px;";


    const panel =
        document.createElement("div");

    panel.style.cssText =
        "background:#fff;color:#222;max-width:520px;width:100%;" +
        "border-radius:12px;padding:20px 22px;" +
        "font-family:inherit;box-shadow:0 12px 40px rgba(0,0,0,0.4);";


    const titulo =
        document.createElement("h2");

    titulo.textContent = "Confirmar descarte";

    titulo.style.cssText =
        "margin:0 0 8px;font-size:20px;color:#c62828;";


    const cuerpo =
        document.createElement("p");

    cuerpo.textContent =
        "Esta acción es destructiva: se perderán los cambios " +
        "pendientes (" + pendientes.length + " planificaciones) " +
        "y se cargará la planificación del " +
        pausaCambioDia.fechaNueva + ".";

    cuerpo.style.cssText =
        "margin:0 0 12px;line-height:1.5;";


    const etiqueta =
        document.createElement("label");

    etiqueta.style.cssText =
        "display:flex;gap:8px;align-items:flex-start;" +
        "margin:0 0 12px;line-height:1.4;cursor:pointer;";


    const casilla =
        document.createElement("input");

    casilla.type = "checkbox";


    const textoCasilla =
        document.createElement("span");

    textoCasilla.textContent =
        "Entiendo que los cambios pendientes se perderán.";


    etiqueta.appendChild(casilla);

    etiqueta.appendChild(textoCasilla);


    const botonConfirmar =
        document.createElement("button");

    botonConfirmar.type = "button";

    botonConfirmar.textContent =
        "Descartar definitivamente";

    botonConfirmar.disabled = true;

    botonConfirmar.style.cssText =
        "display:block;width:100%;margin:8px 0 0;" +
        "padding:10px 12px;border-radius:8px;cursor:pointer;" +
        "font-size:15px;background:#c62828;color:#fff;" +
        "border:1px solid #c62828;";


    casilla.addEventListener(
        "change",
        function() {

            botonConfirmar.disabled = !casilla.checked;
        }
    );

    botonConfirmar.addEventListener(
        "click",
        function() {

            if (!casilla.checked) {

                return;
            }


            descartarCambiosYCargarDiaNuevo();
        }
    );


    const botonVolver =
        document.createElement("button");

    botonVolver.type = "button";

    botonVolver.textContent = "Volver (seguir en pausa)";

    botonVolver.style.cssText =
        "display:block;width:100%;margin:8px 0 0;" +
        "padding:10px 12px;border-radius:8px;cursor:pointer;" +
        "font-size:15px;background:#eee;color:#222;" +
        "border:1px solid #bbb;";

    botonVolver.addEventListener(
        "click",
        function() {

            cerrarDialogoCambioDia();

            mostrarDialogoCambioDia();
        }
    );


    fondo.addEventListener(
        "keydown",
        function(evento) {

            if (
                evento &&
                evento.key === "Escape"
            ) {

                cerrarDialogoCambioDia();

                mostrarDialogoCambioDia();
            }
        }
    );


    panel.appendChild(titulo);

    panel.appendChild(cuerpo);

    panel.appendChild(etiqueta);

    panel.appendChild(botonConfirmar);

    panel.appendChild(botonVolver);

    fondo.appendChild(panel);

    document.body.appendChild(fondo);


    /*
     * FASE 3F.6.6-B3 · igual que en el diálogo principal: la
     * marca solo se activa con el diálogo ya en el DOM.
     */
    if (pausaCambioDia) {

        pausaCambioDia.dialogoMostrado = true;
    }


    try {

        botonVolver.focus();

    } catch (error) {
        /* foco opcional: no interrumpe */
    }
}


function actualizarBannerCambioDia(contenedor) {

    let texto = null;

    let estilos = "";


    if (bloqueoGlobalMarcas) {

        texto =
            (
                bloqueoGlobalMarcas.mensaje ||
                "Registro de borrados ilegible."
            ) +
            " Guardados bloqueados: pulsa este aviso " +
            "para descartarlo explícitamente.";

        estilos =
            "background:#ffebee;border:1px solid #c62828;" +
            "color:#7f1d1d;";

    } else if (pausaCambioDia) {

        texto =
            "Cambio de día: estás editando el plan del " +
            pausaCambioDia.fechaPlan + " (hoy es " +
            pausaCambioDia.fechaNueva + "). " +
            "Guardado en pausa hasta tu decisión.";

        estilos =
            "background:#fff4df;border:1px solid #e6a817;" +
            "color:#7a5200;";

    } else if (falloRecargaDia) {

        texto =
            falloRecargaDia.mensaje + " " +
            "Guardado bloqueado hasta reintentar: " +
            "pulsa este aviso.";

        estilos =
            "background:#ffebee;border:1px solid #c62828;" +
            "color:#7f1d1d;";

    } else if (!fechaServidor) {

        texto =
            "Fecha del servidor desconocida: " +
            "el guardado está bloqueado.";

        estilos =
            "background:#ffebee;border:1px solid #c62828;" +
            "color:#7f1d1d;";
    }


    const existente =
        document.getElementById(
            "bloqueo-cambio-dia"
        );


    if (!texto) {

        if (
            existente &&
            existente.parentNode
        ) {

            existente.parentNode.removeChild(existente);
        }


        return;
    }


    const elemento =
        existente ||
        document.createElement("div");


    elemento.id = "bloqueo-cambio-dia";

    elemento.setAttribute("role", "alert");

    elemento.textContent = texto;

    elemento.style.cssText =
        "margin:8px 0;padding:10px 12px;border-radius:8px;" +
        "font-weight:600;" + estilos;


    if (!existente) {

        /*
         * FASE 3F.6.6-B2 · el aviso es la vía para retomar la
         * decisión: al pulsarlo se reabre el diálogo. El
         * elemento persiste entre renders: el listener se
         * registra una sola vez.
         */

        elemento.style.cursor = "pointer";

        elemento.title =
            "Pulsar para retomar la decisión";

        elemento.addEventListener(
            "click",
            function() {

                if (bloqueoGlobalMarcas) {

                    /*
                     * FASE 3F.6.7-C4-B · descarte explícito del
                     * bloqueo global (única vía de salida; no
                     * hay reconstrucción automática posible).
                     */
                    descartarBloqueoGlobalMarcas();

                } else if (pausaCambioDia) {

                    pausaCambioDia.dialogoMostrado =
                        false;

                    mostrarDialogoCambioDia();

                } else if (falloRecargaDia) {

                    /*
                     * FASE 3F.6.6-B3 · ME-1: reintento explícito
                     * del usuario. Se levanta el veto de "ya
                     * intentado hoy" una sola vez por clic: sin
                     * bucles automáticos. Después se rearma lo
                     * pendiente (si la evaluación no pausó) y se
                     * repinta, para no dejar avisos obsoletos.
                     */
                    falloRecargaDia = null;

                    ultimoDiaRecargaIntentada = "";

                    evaluarCambioDia();

                    renderizarPlanificacion();

                    Object.keys(planificacionDia || {}).forEach(
                        function(vehiculoId) {

                            const plan =
                                planificacionDia[vehiculoId];


                            if (
                                plan &&
                                plan.modificado === true
                            ) {

                                programarAutosave(plan);
                            }
                        }
                    );
                }
            }
        );


        if (
            contenedor &&
            contenedor.parentNode
        ) {

            contenedor.parentNode.insertBefore(
                elemento,
                contenedor
            );
        }
    }
}



/* ============================================================
   FASE 3F.6.7-C2 · BORRADO EXPLICITO DE PLANIFICACION
   ------------------------------------------------------------
   - Estado por vehiculo: solicitado / enviado / confirmado /
     error / desconocido. Solo el usuario lo crea y lo cierra.
   - Mientras haya bloqueo activo, NINGUNA via de guardado
     (debounce, cola, retry, recuperacion, manual) emite para
     ese vehiculo: todas las guardas lo comprueban.
   - Las respuestas tardias de guardado se invalidan por
     generacion: un POST iniciado antes del borrado nunca
     declara limpio ni rearma nada.
   - El borrado usa fecha congelada (la de pertenencia del
     plan) y confirmacion explicita del servidor.
============================================================ */

let bloqueosBorrado = {};

let generacionEnvioPorVehiculo = {};


function bloqueoBorradoActivo(vehiculoId) {

    /*
     * FASE 3F.6.7-C4-B · el bloqueo global por marcas
     * ilegibles cubre todos los vehículos: punto único por
     * el que pasan las 11 guardas de envío.
     */
    if (bloqueoGlobalMarcas) {

        return bloqueoGlobalMarcas;
    }


    const bloqueo =
        bloqueosBorrado[String(vehiculoId)];


    if (!bloqueo) {

        return null;
    }


    if (
        bloqueo.fase === "solicitado" ||
        bloqueo.fase === "enviado" ||
        bloqueo.fase === "desconocido" ||
        bloqueo.fase === "error"
    ) {

        return bloqueo;
    }


    return null;
}


/*
 * BLOQUE 8 · un borrado solicitado, enviado o pendiente de
 * reconciliación todavía puede recibir una respuesta y modificar
 * el estado local. Mientras exista uno, no se reconstruye la
 * planificación por una recarga de día ni por un descarte.
 */
function hayBorradoEnCurso() {

    return Object.keys(
        bloqueosBorrado || {}
    ).some(
        function(vehiculoId) {

            const bloqueo =
                bloqueosBorrado[vehiculoId];


            return (
                !!bloqueo &&
                (
                    bloqueo.fase === "solicitado" ||
                    bloqueo.fase === "enviado" ||
                    bloqueo.fase === "desconocido"
                )
            );
        }
    );
}


function obtenerEstadoBorrado(vehiculoId) {

    const bloqueo =
        bloqueosBorrado[String(vehiculoId)];


    if (!bloqueo) {

        return {
            fase: "ninguno"
        };
    }


    return {
        fase: bloqueo.fase,
        fecha: bloqueo.fecha,
        vehiculoId: bloqueo.vehiculoId,
        eliminadas:
            bloqueo.eliminadas === undefined
                ? null
                : bloqueo.eliminadas,
        mensaje: bloqueo.mensaje || "",
        cambiosPosteriores:
            bloqueo.cambiosPosteriores === true,
        envioIniciado:
            bloqueo.envioIniciado === true
    };
}


function descartarBloqueoBorrado(vehiculoId) {

    /*
     * Descarte EXPLICITO por el usuario (botón de la UI):
     * cierra el estado sin tocar datos. No se usa nunca de
     * forma automática.
     */

    const id = String(vehiculoId);

    if (bloqueosBorrado[id]) {

        delete bloqueosBorrado[id];
    }


    renderizarPlanificacion();


    if (
        typeof actualizarZonaBorrado ===
            "function"
    ) {

        try {

            actualizarZonaBorrado();

        } catch (error) {
            /* solo presentación: no interrumpe */
        }
    }
}


/* ============================================================
   FASE 3F.6.7-C4-C · DESCARTE DIFERENCIADO DEL BLOQUEO
   ------------------------------------------------------------
   - evaluarDescarteBloqueo decide, SIN efectos, si basta el
     descarte ordinario o se exige confirmación reforzada.
   - Solo el descarte ordinario (sin envío posible) usa
     descartarBloqueoBorrado directamente.
   - La confirmación reforzada revalida el estado en el
     momento del clic, limpia la marca persistida ANTES de
     liberar el bloqueo en memoria, y nunca se ejecuta dos
     veces (guardia anti-doble-clic).
============================================================ */

let dialogoDescarteAbiertoPor = null;

let confirmacionDescarteEnCurso = false;


function evaluarDescarteBloqueo(vehiculoId) {

    /*
     * Lectura pura: no crea, modifica ni cierra nada. Devuelve
     * si el descarte necesita la confirmación reforzada y una
     * instantánea para el diálogo.
     */

    const id = String(vehiculoId);

    const bloqueo =
        bloqueosBorrado[id];


    if (!bloqueo) {

        return {
            ok: false,
            error: "Sin bloqueo para este vehículo."
        };
    }


    const contexto = {

        fase: bloqueo.fase,

        fecha: bloqueo.fecha,

        vehiculoId: id,

        mensaje: bloqueo.mensaje || ""
    };


    if (bloqueo.fase === "confirmado") {

        return {
            ok: true,
            requiereConfirmacion: false,
            contexto: contexto
        };
    }


    if (
        bloqueo.fase === "error" &&
        bloqueo.envioIniciado !== true
    ) {

        return {
            ok: true,
            requiereConfirmacion: false,
            contexto: contexto
        };
    }


    if (
        bloqueo.fase === "desconocido" ||
        bloqueo.fase === "error" ||
        bloqueo.fase === "solicitado" ||
        bloqueo.fase === "enviado"
    ) {

        return {
            ok: true,
            requiereConfirmacion: true,
            contexto: contexto
        };
    }


    return {
        ok: false,
        error: "Estado no descartable."
    };
}


function cerrarDialogoDescarteBorrado() {

    const existente =
        document.getElementById(
            "dialogo-descarte-borrado"
        );


    if (
        existente &&
        existente.parentNode
    ) {

        existente.parentNode.removeChild(existente);
    }


    if (
        dialogoDescarteAbiertoPor !== null &&
        !document.getElementById(
            "dialogo-descarte-borrado"
        )
    ) {

        dialogoDescarteAbiertoPor = null;
    }
}


function mostrarDialogoDescarteBorrado(vehiculoId) {

    const evaluacion =
        evaluarDescarteBloqueo(vehiculoId);


    if (
        !evaluacion.ok ||
        evaluacion.requiereConfirmacion !== true
    ) {

        return evaluacion;
    }


    if (
        typeof document === "undefined" ||
        !document.body
    ) {

        return {
            ok: false,
            error: "Sin documento para mostrar el diálogo."
        };
    }


    if (dialogoDescarteAbiertoPor !== null) {

        return {
            ok: false,
            error: "Ya hay un diálogo de descarte abierto."
        };
    }


    const contexto =
        evaluacion.contexto;

    const id =
        contexto.vehiculoId;


    const fondo =
        document.createElement("div");

    fondo.id = "dialogo-descarte-borrado";

    fondo.setAttribute("role", "alertdialog");

    fondo.setAttribute("aria-modal", "true");

    fondo.style.cssText =
        "position:fixed;inset:0;z-index:10003;" +
        "background:rgba(0,0,0,0.65);display:flex;" +
        "align-items:center;justify-content:center;padding:16px;";


    const panel =
        document.createElement("div");

    panel.style.cssText =
        "background:#fff;color:#222;max-width:520px;width:100%;" +
        "border-radius:12px;padding:20px 22px;" +
        "font-family:inherit;box-shadow:0 12px 40px rgba(0,0,0,0.4);";


    const titulo =
        document.createElement("h2");

    titulo.textContent =
        "Liberar el bloqueo con resultado desconocido";

    titulo.style.cssText =
        "margin:0 0 8px;font-size:20px;color:#c62828;";


    const cuerpo =
        document.createElement("p");

    cuerpo.textContent =
        "El resultado del borrado sigue siendo desconocido. " +
        "El servidor podría haberlo ejecutado, y una petición " +
        "anterior podría terminar más tarde. Si liberas el " +
        "bloqueo, los guardados podrían volver a crear o " +
        "sobrescribir la planificación. Esta acción no " +
        "comprueba ni garantiza el estado del servidor.";

    cuerpo.style.cssText =
        "margin:0 0 12px;line-height:1.5;";


    const detalle =
        document.createElement("p");

    detalle.textContent =
        "Vehículo " + id +
        " · fecha " + contexto.fecha + ".";

    detalle.style.cssText =
        "margin:0 0 12px;line-height:1.4;font-weight:600;";


    const etiqueta =
        document.createElement("label");

    etiqueta.style.cssText =
        "display:flex;gap:8px;align-items:flex-start;" +
        "margin:0 0 12px;line-height:1.4;cursor:pointer;";


    const casilla =
        document.createElement("input");

    casilla.type = "checkbox";


    const textoCasilla =
        document.createElement("span");

    textoCasilla.textContent =
        "Entiendo el riesgo y libero el bloqueo bajo mi responsabilidad.";


    etiqueta.appendChild(casilla);

    etiqueta.appendChild(textoCasilla);


    const botonConfirmar =
        document.createElement("button");

    botonConfirmar.type = "button";

    botonConfirmar.textContent =
        "Liberar el bloqueo, acepto el riesgo";

    botonConfirmar.disabled = true;

    botonConfirmar.style.cssText =
        "display:block;width:100%;margin:8px 0 0;" +
        "padding:10px 12px;border-radius:8px;cursor:pointer;" +
        "font-size:15px;background:#c62828;color:#fff;" +
        "border:1px solid #c62828;";


    casilla.addEventListener(
        "change",
        function() {

            botonConfirmar.disabled = !casilla.checked;
        }
    );

    botonConfirmar.addEventListener(
        "click",
        function() {

            if (!casilla.checked) {

                return;
            }


            botonConfirmar.disabled = true;


            confirmarDescarteBorrado(id);
        }
    );


    const botonCancelar =
        document.createElement("button");

    botonCancelar.type = "button";

    botonCancelar.textContent =
        "Cancelar (mantener el bloqueo)";

    botonCancelar.style.cssText =
        "display:block;width:100%;margin:8px 0 0;" +
        "padding:10px 12px;border-radius:8px;cursor:pointer;" +
        "font-size:15px;background:#eee;color:#222;" +
        "border:1px solid #bbb;";

    botonCancelar.addEventListener(
        "click",
        function() {

            cerrarDialogoDescarteBorrado();
        }
    );


    fondo.addEventListener(
        "click",
        function(evento) {

            if (
                evento &&
                evento.target === fondo
            ) {

                cerrarDialogoDescarteBorrado();
            }
        }
    );


    fondo.addEventListener(
        "keydown",
        function(evento) {

            if (
                evento &&
                evento.key === "Escape"
            ) {

                cerrarDialogoDescarteBorrado();
            }
        }
    );


    panel.appendChild(titulo);

    panel.appendChild(cuerpo);

    panel.appendChild(detalle);

    panel.appendChild(etiqueta);

    panel.appendChild(botonConfirmar);

    panel.appendChild(botonCancelar);

    fondo.appendChild(panel);

    document.body.appendChild(fondo);

    dialogoDescarteAbiertoPor = id;


    try {

        botonCancelar.focus();

    } catch (error) {
        /* foco opcional */
    }


    return {
        ok: true,
        abierto: true
    };
}


function confirmarDescarteBorrado(vehiculoId) {

    const id = String(vehiculoId);


    /*
     * Guardia anti-doble-clic y anti-doble-envío: una sola
     * confirmación en curso en toda la sesión.
     */
    if (confirmacionDescarteEnCurso) {

        return {
            ok: false,
            error: "Confirmación ya en curso."
        };
    }


    confirmacionDescarteEnCurso = true;


    try {

        /*
         * Revalidación en el momento del clic: si el estado
         * ya no exige confirmación reforzada (p. ej. una
         * respuesta tardía resolvió mientras el diálogo
         * estaba abierto), no se libera nada ambiguo.
         */
        const evaluacion =
            evaluarDescarteBloqueo(id);


        if (
            !evaluacion.ok ||
            evaluacion.requiereConfirmacion !== true
        ) {

            cerrarDialogoDescarteBorrado();

            renderizarPlanificacion();

            if (
                typeof actualizarZonaBorrado ===
                    "function"
            ) {

                try {

                    actualizarZonaBorrado();

                } catch (error) {
                    /* solo presentación */
                }
            }


            return {
                ok: false,
                error:
                    evaluacion.error ||
                    "El estado cambió: revise antes de liberar."
            };
        }


        /*
         * La marca persistida se elimina ANTES de liberar el
         * bloqueo en memoria: si falla, todo sigue bloqueado
         * (comportamiento seguro).
         */
        if (!limpiarMarcaBorrado(id)) {

            return {
                ok: false,
                error: "No se pudo actualizar el registro: bloqueo conservado."
            };
        }


        descartarBloqueoBorrado(id);

        cerrarDialogoDescarteBorrado();


        return {
            ok: true,
            liberado: true
        };

    } finally {

        confirmacionDescarteEnCurso = false;
    }
}



function buscarBloqueEnDatos(datos, fecha, vehiculoId) {

    /*
     * ¿Existe el bloque fecha+vehículo en una respuesta tipo
     * accion=todo? Los grupos del backend no siempre traen
     * fecha propia: si la traen se exige coincidencia; si no,
     * solo se comprueba el vehículo (la respuesta ya viene
     * filtrada por el día efectivo del servidor).
     */

    if (
        !datos ||
        typeof datos !== "object" ||
        !Array.isArray(datos.planificacion)
    ) {

        return null;
    }


    const id = String(vehiculoId);

    const encontrado =
        datos.planificacion.some(
            function(grupo) {

                if (!grupo || typeof grupo !== "object") {

                    return false;
                }


                const coincideVehiculo =
                    String(
                        grupo.vehiculo_id !== undefined &&
                        grupo.vehiculo_id !== null
                            ? grupo.vehiculo_id
                            : grupo.vehiculo !== undefined &&
                              grupo.vehiculo !== null
                                ? grupo.vehiculo
                                : ""
                    ) === id;


                if (!coincideVehiculo) {

                    return false;
                }


                if (
                    grupo.fecha !== undefined &&
                    grupo.fecha !== null &&
                    grupo.fecha !== ""
                ) {

                    return String(grupo.fecha) === String(fecha);
                }


                return true;
            }
        );


    return encontrado;
}


function carrilLibreParaVehiculo(vehiculoId) {

    const id = String(vehiculoId);


    if (vehiculoAutosaveEnCurso === id) {

        return false;
    }


    if (
        guardandoPlanificacion === true &&
        String(vehiculoGuardandoPlanificacion) === id
    ) {

        return false;
    }


    return true;
}


async function esperarCarrilLibreVehiculo(vehiculoId, maxMs) {

    const limite =
        typeof maxMs === "number" && maxMs > 0
            ? maxMs
            : 20000;

    const inicio = Date.now();


    while (!carrilLibreParaVehiculo(vehiculoId)) {

        if (Date.now() - inicio > limite) {

            return false;
        }


        await new Promise(
            function(resolver) {
                window.setTimeout(resolver, 200);
            }
        );
    }


    return true;
}


function limpiarEstadoLocalTrasBorrado(id, conservarEdiciones) {

    const plan =
        planificacionDia[id];


    if (plan) {

        /*
         * BLOQUE 6 · el servidor ya no tiene este plan. Nunca
         * debe conservarse un estado visual de "guardado",
         * aunque las paradas locales se mantengan por ediciones
         * posteriores.
         */
        plan.tienePlanGuardado =
            false;


        /*
         * BLOQUE 7 · el trazado calculado pertenece al plan que
         * acaba de borrarse. No puede sobrevivir como si siguiera
         * vigente.
         */
        invalidarCalculosPlanificacion(
            plan
        );


        /*
         * B4 · una ruta confirmada nunca se vacía por un borrado:
         * su contenido solo puede cambiar desconfirmándola.
         */
        if (
            conservarEdiciones !== true &&
            !planConContenidoBloqueado(plan)
        ) {

            plan.paradas = [];

            plan.modificado = false;
        }
    }


    /*
     * BLOQUE 6 · un feedback "Planificación guardada" anterior
     * no puede sobrevivir al borrado confirmado del plan.
     */
    if (
        String(
            estadoFeedbackGuardadoPlanificacion.vehiculoId
        ) === String(id)
    ) {

        limpiarFeedbackGuardadoPlanificacion();
    }


    if (estadoVersionesAutosave[id]) {

        delete estadoVersionesAutosave[id];
    }


    reiniciarRecuperacionVehiculo(id);


    colaAutosave =
        colaAutosave.filter(
            function(entrada) {
                return String(entrada) !== String(id);
            }
        );
}


function refrescarTrasBorrado() {

    renderizarPlanificacion();


    /*
     * BLOQUE 7 · tras un borrado confirmado no debe quedar el
     * recorrido calculado del plan eliminado.
     */
    refrescarMapaPlanificacion();


    if (
        typeof dibujarAvisos ===
        "function"
    ) {

        dibujarAvisos();
    }


    if (
        typeof actualizarZonaBorrado ===
            "function"
    ) {

        try {

            actualizarZonaBorrado();

        } catch (error) {
            /* solo presentación: no interrumpe */
        }
    }
}


async function solicitarBorradoPlanificacion(vehiculoId) {

    const id = String(vehiculoId);

    const plan =
        planificacionDia[id];


    if (!plan) {

        return {
            ok: false,
            error: "Planificación no encontrada"
        };
    }


    /*
     * B4 · eliminar_planificacion borra el contenido confirmado.
     * Se bloquea en cliente (el backend responde además
     * RUTA_CONFIRMADA): la única salida es desconfirmar.
     */
    if (
        bloquearModificacionPlan(
            plan,
            "eliminar_planificacion"
        )
    ) {

        return {
            ok: false,
            motivo: "BLOQUEO_CONFIRMADA",
            error: motivoBloqueoModificacionPlan(plan)
        };
    }


    const fecha =
        fechaPertenenciaPlan(plan);


    if (!fecha) {

        return {
            ok: false,
            error: "Fecha de la planificación desconocida: borrado bloqueado."
        };
    }


    if (bloqueoBorradoActivo(id)) {

        return {
            ok: false,
            error: "Ya hay un borrado en curso para este vehículo."
        };
    }


    /*
     * Instantánea para detectar ediciones concurrentes: toda
     * mutación pasa por marcarPlanificacionModificada y sube
     * versionModificacion; la identidad del objeto detecta
     * reconstrucciones (recargas) intermedias.
     */
    const versionBase =
        Number(plan.versionModificacion) || 0;


    bloqueosBorrado[id] = {

        fase: "solicitado",

        fecha:
            fecha,

        vehiculoId:
            id,

        generacionEnvioAlSolicitar:
            Number(generacionEnvioPorVehiculo[id]) || 0,

        versionBase:
            versionBase,

        mensaje: "",

        eliminadas: null,

        cambiosPosteriores: false
    };


    /*
     * FASE 3F.6.7-C4-B · la marca se escribe ANTES de
     * cualquier espera o envío: si el almacenamiento falla,
     * el borrado no se envía y queda un error persistente.
     */
    if (!persistirMarcaBorrado(id)) {

        bloqueosBorrado[id].fase = "error";

        bloqueosBorrado[id].mensaje =
            "No se pudo registrar el borrado de forma " +
            "segura: no enviado. Vuelva a intentarlo.";


        refrescarTrasBorrado();


        return {
            ok: false,
            error: bloqueosBorrado[id].mensaje
        };
    }


    cancelarEsperasAutosave(id);

    colaAutosave =
        colaAutosave.filter(
            function(entrada) {
                return String(entrada) !== String(id);
            }
        );


    refrescarTrasBorrado();


    /*
     * Un temporizador cancelado no cancela una petición ya
     * enviada: si hay un POST de guardado en curso para este
     * vehículo, se espera a que termine (con tope) antes de
     * enviar el borrado.
     */
    const carrilLibre =
        await esperarCarrilLibreVehiculo(id, 20000);


    if (!carrilLibre) {

        bloqueosBorrado[id].fase = "error";

        bloqueosBorrado[id].mensaje =
            "Hay un guardado en curso que no termina; " +
            "vuelva a intentarlo.";


        refrescarTrasBorrado();


        return {
            ok: false,
            error: bloqueosBorrado[id].mensaje
        };
    }


    /*
     * Si el estado cambió durante la espera (el vuelo
     * anterior o el usuario), la confirmación previa ya no
     * cubre la situación: se exige nueva confirmación.
     */
    const planTrasEspera =
        planificacionDia[id];


    if (
        !planTrasEspera ||
        planTrasEspera !== plan ||
        (
            Number(planTrasEspera.versionModificacion) || 0
        ) !== versionBase
    ) {

        refrescarTrasBorrado();


        return {
            ok: false,
            necesitaReconfirmacion: true,
            error: "La planificación ha cambiado durante la espera: confirme de nuevo."
        };
    }


    /*
     * Envío con fecha y vehículo congelados: nunca se
     * recalculan ni se toman del re loj local.
     */
    bloqueosBorrado[id].fase = "enviado";

    refrescarTrasBorrado();


    /*
     * FASE 3F.6.7-C4-B · la marca acompaña cada transición:
     * si no puede persistirse el envío, no se envía.
     */
    if (!persistirMarcaBorrado(id)) {

        bloqueosBorrado[id].fase = "error";

        bloqueosBorrado[id].mensaje =
            "No se pudo registrar el borrado de forma " +
            "segura: no enviado. Vuelva a intentarlo.";


        refrescarTrasBorrado();


        return {
            ok: false,
            error: bloqueosBorrado[id].mensaje
        };
    }


    const payload = {

        accion: "eliminar_planificacion",

        fecha:
            bloqueosBorrado[id].fecha,

        vehiculo_id:
            id,

        confirmar_borrado:
            true
    };


    /*
     * FASE 3F.6.7-C4-C · a partir de aquí la petición puede
     * llegar al servidor aunque la respuesta se pierda: los
     * errores posteriores a este punto se tratan como
     * potencialmente ejecutados.
     */
    bloqueosBorrado[id].envioIniciado = true;


    let resultado = null;

    try {

        resultado =
            await API.eliminarPlanificacion(payload);

    } catch (error) {

        resultado = {
            ok: false,
            error:
                String(
                    (error && error.message) || error
                )
        };
    }


    const bloqueo =
        bloqueosBorrado[id];


    if (!bloqueo) {

        return {
            ok: false,
            error: "Borrado descartado durante el envío."
        };
    }


    if (
        resultado &&
        resultado.ok === true &&
        resultado.accion === "eliminar_planificacion" &&
        typeof resultado.eliminadas === "number"
    ) {

        /*
         * Ediciones durante el vuelo: el servidor ya borró
         * por clave; las ediciones nuevas se CONSERVAN
         * pendientes y se exige decisión explícita. Nunca
         * se limpian silenciosamente.
         */
        const planFinal =
            planificacionDia[id];

        const versionFinal =
            planFinal
                ? Number(planFinal.versionModificacion) || 0
                : -1;


        if (
            !planFinal ||
            planFinal !== plan ||
            versionFinal !== versionBase
        ) {

            /*
             * BLOQUE 6 · el servidor borró el plan; las
             * ediciones locales se conservan, pero ya no son
             * una planificación persistida.
             */
            if (planFinal) {

                planFinal.tienePlanGuardado =
                    false;
            }


            if (
                String(
                    estadoFeedbackGuardadoPlanificacion.vehiculoId
                ) === String(id)
            ) {

                limpiarFeedbackGuardadoPlanificacion();
            }


            bloqueo.fase = "confirmado";

            bloqueo.eliminadas = resultado.eliminadas;

            bloqueo.cambiosPosteriores = true;

            bloqueo.mensaje =
                "Borrado confirmado en el servidor, pero hay " +
                "cambios posteriores sin guardar: consérvelos " +
                "o descártelos explícitamente.";


            limpiarMarcaBorrado(id);


            refrescarTrasBorrado();


            return {
                ok: true,
                confirmado: true,
                cambiosPosteriores: true,
                eliminadas: resultado.eliminadas
            };
        }


        limpiarEstadoLocalTrasBorrado(id, false);

        bloqueo.fase = "confirmado";

        bloqueo.eliminadas = resultado.eliminadas;

        bloqueo.mensaje =
            resultado.eliminadas > 0
                ? "Planificación eliminada correctamente."
                : "No había planificación para esa fecha y vehículo (sin cambios).";


        limpiarMarcaBorrado(id);


        refrescarTrasBorrado();


        return {
            ok: true,
            confirmado: true,
            cambiosPosteriores: false,
            eliminadas: resultado.eliminadas
        };
    }


    if (
        resultado &&
        resultado.timeout === true
    ) {

        bloqueo.fase = "desconocido";

        bloqueo.mensaje =
            "El borrado puede haberse ejecutado (sin respuesta " +
            "del servidor). Reconciliando con el servidor…";


        refrescarTrasBorrado();


        const reconciliado =
            await reconciliarBorrado(id);


        return {
            ok: Boolean(
                reconciliado &&
                reconciliado.resuelto === true
            ),
            desconocido: true,
            reconciliacion: reconciliado
        };
    }


    bloqueo.fase = "error";

    bloqueo.mensaje =
        (
            resultado &&
            resultado.error
        ) ||
        "Error eliminando la planificación.";


    refrescarTrasBorrado();


    return {
        ok: false,
        error: bloqueo.mensaje
    };
}


async function reconciliarBorrado(vehiculoId) {

    const id = String(vehiculoId);

    const bloqueo =
        bloqueosBorrado[id];


    if (
        !bloqueo ||
        bloqueo.fase !== "desconocido"
    ) {

        return {
            ok: false,
            error: "No hay reconciliación pendiente."
        };
    }


    /*
     * Sin carril libre para este vehículo no se puede
     * afirmar nada: una petición antigua aún podría estar
     * en vuelo y recrear el plan después de leer.
     */
    if (!carrilLibreParaVehiculo(id)) {

        return {
            ok: false,
            resuelto: false,
            error: "Hay operaciones en curso; reintente la reconciliación."
        };
    }


    cancelarEsperasAutosave(id);


    const generacionAntes =
        Number(generacionEnvioPorVehiculo[id]) || 0;

    const planAntes =
        planificacionDia[id];

    const versionAntes =
        planAntes
            ? Number(planAntes.versionModificacion) || 0
            : -1;


    /*
     * La respuesta de todo viene filtrada por el día
     * efectivo del servidor: solo es concluyente si la
     * fecha del borrado coincide con la fecha efectiva.
     */
    const fechaHoy =
        fechaServidor;


    if (
        !fechaHoy ||
        fechaHoy !== bloqueo.fecha
    ) {

        bloqueo.mensaje =
            "No se puede reconciliar: la fecha del borrado " +
            "(" + bloqueo.fecha + ") no es el día efectivo " +
            "del servidor. Se requiere intervención explícita.";


        refrescarTrasBorrado();


        return {
            ok: false,
            resuelto: false,
            error: bloqueo.mensaje
        };
    }


    let datosPrimera = null;

    try {

        datosPrimera =
            await API.obtenerDatos();

    } catch (error) {

        return {
            ok: false,
            resuelto: false,
            error: "No se pudo leer el servidor para reconciliar."
        };
    }


    const ausentePrimera =
        !buscarBloqueEnDatos(
            datosPrimera,
            bloqueo.fecha,
            id
        );


    await new Promise(
        function(resolver) {
            window.setTimeout(resolver, 3000);
        }
    );


    /*
     * Si durante la espera se envió algo para este vehículo
     * o cambió el plan, la lectura anterior ya no vale.
     */
    const planDespues =
        planificacionDia[id];

    const versionDespues =
        planDespues
            ? Number(planDespues.versionModificacion) || 0
            : -2;


    if (
        (
            Number(generacionEnvioPorVehiculo[id]) || 0
        ) !== generacionAntes ||
        planDespues !== planAntes ||
        versionDespues !== versionAntes
    ) {

        return {
            ok: false,
            resuelto: false,
            error: "Hubo actividad durante la reconciliación; se mantiene desconocido."
        };
    }


    let datosSegunda = null;

    try {

        datosSegunda =
            await API.obtenerDatos();

    } catch (error) {

        return {
            ok: false,
            resuelto: false,
            error: "No se pudo leer el servidor para reconciliar."
        };
    }


    const ausenteSegunda =
        !buscarBloqueEnDatos(
            datosSegunda,
            bloqueo.fecha,
            id
        );


    if (ausentePrimera && ausenteSegunda) {

        limpiarEstadoLocalTrasBorrado(id, false);

        bloqueo.fase = "confirmado";

        bloqueo.eliminadas = null;

        bloqueo.mensaje =
            "Reconciliación: la planificación ya no existe " +
            "en el servidor.";


        limpiarMarcaBorrado(id);


        refrescarTrasBorrado();


        return {
            ok: true,
            resuelto: true
        };
    }


    bloqueo.fase = "error";

    bloqueo.mensaje =
        "La planificación sigue existiendo en el servidor. " +
        "Puede reintentar el borrado o descartar el bloqueo.";


    refrescarTrasBorrado();


    return {
        ok: false,
        resuelto: false,
        error: bloqueo.mensaje
    };
}



/* ============================================================
   FASE 3F.6.7-C4-B · PERSISTENCIA DEL BLOQUEO DE BORRADO
   ------------------------------------------------------------
   - La marca vive en localStorage (clave versionada) y solo
     guarda fecha, vehiculo, fase y marca temporal: nunca
     payloads ni datos personales.
   - Se escribe ANTES de enviar; si no puede escribirse, el
     borrado no se envia.
   - Solo se elimina tras resolucion segura (confirmado) o
     nunca en automatico: el descarte explicito del usuario
     la deja (fail-closed documentado).
   - Al arrancar se recuperan los bloqueos ANTES de que
     cualquier via de guardado pueda emitir.
============================================================ */

const CLAVE_MARCAS_BORRADO = "crf-borrado-v1";

const ANTIGUEDAD_MAX_MARCA_MS =
    24 * 60 * 60 * 1000;

let bloqueoGlobalMarcas = null;

let recuperacionInicialBorradoHecha = false;


function leerRegistroMarcasBorrado() {

    let texto = null;

    try {

        texto =
            window.localStorage.getItem(
                CLAVE_MARCAS_BORRADO
            );

    } catch (error) {

        return {
            ok: false,
            error:
                String(
                    (error && error.message) || error
                )
        };
    }


    if (!texto) {

        return {
            ok: true,
            registro: null
        };
    }


    let registro = null;

    try {

        registro = JSON.parse(texto);

    } catch (error) {

        return {
            ok: false,
            error: "Registro ilegible."
        };
    }


    return {
        ok: true,
        registro: registro
    };
}


function validarMarcaBorrado(marca) {

    if (
        !marca ||
        typeof marca !== "object"
    ) {

        return {
            valida: false,
            motivo: "forma"
        };
    }


    if (marca.version !== 1) {

        return {
            valida: false,
            motivo: "version"
        };
    }


    if (
        typeof marca.fecha !== "string" ||
        !fechaServidorValidaRutas(marca.fecha)
    ) {

        return {
            valida: false,
            motivo: "fecha"
        };
    }


    if (
        typeof marca.vehiculoId !== "string" ||
        marca.vehiculoId.trim() === ""
    ) {

        return {
            valida: false,
            motivo: "vehiculo"
        };
    }


    if (
        marca.fase !== "solicitado" &&
        marca.fase !== "enviado" &&
        marca.fase !== "desconocido"
    ) {

        return {
            valida: false,
            motivo: "fase"
        };
    }


    if (
        typeof marca.ts !== "number" ||
        !(marca.ts > 0)
    ) {

        return {
            valida: false,
            motivo: "ts"
        };
    }


    return {
        valida: true,
        antigua:
            (Date.now() - marca.ts) >
            ANTIGUEDAD_MAX_MARCA_MS
    };
}


function persistirMarcaBorrado(vehiculoId) {

    const id = String(vehiculoId);

    const bloqueo =
        bloqueosBorrado[id];


    if (!bloqueo) {

        return true;
    }


    try {

        let registro = null;

        try {

            const texto =
                window.localStorage.getItem(
                    CLAVE_MARCAS_BORRADO
                );


            registro =
                texto
                    ? JSON.parse(texto)
                    : null;

        } catch (error) {

            registro = null;
        }


        if (
            !registro ||
            typeof registro !== "object" ||
            registro.version !== 1 ||
            !registro.marcas ||
            typeof registro.marcas !== "object"
        ) {

            registro = {
                version: 1,
                marcas: {}
            };
        }


        registro.marcas[id] = {

            version: 1,

            fase:
                bloqueo.fase === "desconocido" ||
                bloqueo.fase === "enviado"
                    ? bloqueo.fase
                    : "solicitado",

            fecha:
                bloqueo.fecha,

            vehiculoId:
                id,

            ts:
                Date.now()
        };


        window.localStorage.setItem(
            CLAVE_MARCAS_BORRADO,
            JSON.stringify(registro)
        );


        return true;

    } catch (error) {

        return false;
    }
}


function limpiarMarcaBorrado(vehiculoId) {

    const id = String(vehiculoId);


    try {

        const texto =
            window.localStorage.getItem(
                CLAVE_MARCAS_BORRADO
            );


        if (!texto) {

            return true;
        }


        const registro =
            JSON.parse(texto);


        if (
            registro &&
            registro.marcas &&
            registro.marcas[id]
        ) {

            delete registro.marcas[id];

            window.localStorage.setItem(
                CLAVE_MARCAS_BORRADO,
                JSON.stringify(registro)
            );
        }


        return true;

    } catch (error) {

        return false;
    }
}


function descartarBloqueoGlobalMarcas() {

    /*
     * Descarte EXPLICITO (aviso persistente): solo para el
     * bloqueo global por marcas ilegibles. Los bloqueos por
     * vehiculo usan descartarBloqueoBorrado.
     */

    bloqueoGlobalMarcas = null;

    renderizarPlanificacion();
}


function recuperarMarcasBorradoAlIniciar() {

    if (recuperacionInicialBorradoHecha) {

        return {
            recuperadas: 0,
            repetida: true
        };
    }


    recuperacionInicialBorradoHecha = true;


    const lectura =
        leerRegistroMarcasBorrado();


    if (!lectura.ok) {

        bloqueoGlobalMarcas = {

            motivo: "lectura",

            mensaje:
                "No se pudo leer el registro de borrados: " +
                "guardados bloqueados hasta resolver."
        };

        renderizarPlanificacion();


        return {
            recuperadas: 0,
            global: true
        };
    }


    const registro =
        lectura.registro;


    if (!registro) {

        return {
            recuperadas: 0
        };
    }


    if (
        !registro ||
        registro.version !== 1 ||
        !registro.marcas ||
        typeof registro.marcas !== "object"
    ) {

        bloqueoGlobalMarcas = {

            motivo: "version",

            mensaje:
                "Registro de borrados con formato desconocido: " +
                "guardados bloqueados hasta resolver."
        };

        renderizarPlanificacion();


        return {
            recuperadas: 0,
            global: true
        };
    }


    let recuperadas = 0;

    const pendientesReconciliar = [];


    Object.keys(registro.marcas).forEach(
        function(id) {

            const validacion =
                validarMarcaBorrado(
                    registro.marcas[id]
                );


            if (!validacion.valida) {

                bloqueoGlobalMarcas = {

                    motivo: "corrupta",

                    mensaje:
                        "Marca de borrado ilegible (" +
                        validacion.motivo + "): guardados " +
                        "bloqueados hasta resolver."
                };

                return;
            }


            const marca =
                registro.marcas[id];


            bloqueosBorrado[id] = {

                fase: "desconocido",

                fecha:
                    marca.fecha,

                vehiculoId:
                    id,

                generacionEnvioAlSolicitar:
                    Number(
                        generacionEnvioPorVehiculo[id]
                    ) || 0,

                versionBase: 0,

                mensaje:
                    "Borrado pendiente recuperado tras " +
                    "recarga (sin confirmación previa)." +
                    (
                        validacion.antigua
                            ? " Marca antigua: requiere " +
                              "intervención explícita."
                            : ""
                    ),

                eliminadas: null,

                cambiosPosteriores: false,

                recuperada: true
            };

            recuperadas++;


            if (
                fechaServidor &&
                marca.fecha === fechaServidor
            ) {

                pendientesReconciliar.push(id);
            }
        }
    );


    renderizarPlanificacion();


    pendientesReconciliar.forEach(
        function(id) {

            try {

                const resultado =
                    reconciliarBorrado(id);


                Promise.resolve(resultado).then(
                    function() {

                        refrescarTrasBorrado();
                    },
                    function() {

                        refrescarTrasBorrado();
                    }
                );

            } catch (error) {

                console.error(
                    "No se pudo iniciar la reconciliación de " +
                    id + ":",
                    error
                );
            }
        }
    );


    return {
        recuperadas: recuperadas,
        global: bloqueoGlobalMarcas !== null
    };
}



/* ============================================================
   FASE 3F.2.1 · MOTOR DE AUTOSAVE + DEBOUNCE
============================================================ */

/*
 * Duración del debounce. Se mide desde el ÚLTIMO cambio:
 * cualquier modificación cancela el temporizador anterior y
 * programa uno nuevo, de modo que una ráfaga de cambios
 * produce un único POST.
 */
const DURACION_DEBOUNCE_AUTOSAVE_MS = 3000;


/*
 * Estado interno del motor, SIEMPRE indexado por vehiculoId.
 * Separado del estado del guardado manual (guardandoPlanificacion,
 * vehiculoGuardandoPlanificacion, estadoFeedback...).
 *
 * - temporizadoresAutosave: debounce pendiente por vehículo.
 *   Como máximo uno por vehículo: nunca coexisten dos.
 * - colaAutosave: vehículos con guardado pendiente de carril.
 *   Sin duplicados: una única entrada lógica por vehículo.
 * - vehiculoAutosaveEnCurso: vehículo con el POST en vuelo
 *   (null = carril libre). UN SOLO POST de planificación a la
 *   vez, aunque haya varios temporizadores corriendo.
 */
const temporizadoresAutosave = {};


let colaAutosave = [];


let vehiculoAutosaveEnCurso = null;


/* ============================================================
   FASE 3F.2.3 · RECUPERACIÓN DEL AUTOSAVE
   (reintentos + backoff + online + visibilitychange)
=========================================================== */

/*
 * Nº máximo de intentos AUTOMÁTICOS consecutivos para un
 * mismo trabajo pendiente:
 *   intento 1 (inmediato) + 2 reintentos = 3 POSTs como máximo.
 */
const MAX_INTENTOS_AUTOSAVE = 3;


/*
 * Retraso (ms) centralizado programado ANTES de cada intento:
 *   intento 1 → 0 ms    (lo disparan el debounce / el guardado
 *                        manual / la cola; nunca este backoff)
 *   intento 2 → 3000 ms
 *   intento 3 → 10000 ms
 * Marco temporal desde el primer intento: t=0 → t=3000 → t=13000.
 * Ninguna otra función usa un setTimeout "disperso" para
 * reintentar: TODO pasa por aquí para poder cancelarse de
 * forma unificada.
 */
const RETRASOS_REINTENTO_AUTOSAVE_MS = [0, 3000, 10000];


/*
 * Estado de RECUPERACIÓN por vehículo. Índice estricto por
 * vehiculoId. NO almacena versiones (la fuente de verdad sigue
 * siendo estadoVersionesAutosave) ni payloads antiguos:
 *
 * - intento: nº del último intento automático iniciado.
 * - timerReintento: espera de backoff pendiente (null = no hay).
 * - esperandoRecuperacion: true mientras exista retry pendiente.
 * - pendienteDuranteVuelo: se activa cuando el debounce vence
 *   mientras el POST de ESE vehículo sigue en vuelo (§7 de la
 *   auditoría 3F.2.3): representación EXPLÍCITA de trabajo
 *   pendiente; nunca se pierde.
 * - origenReintento: el próximo arranque del vehículo contará
 *   como reintento (se conserva si acaba esperando en cola).
 */
const estadoRecuperacionAutosave = {};


function obtenerOCrearEstadoRecuperacion(vehiculoId) {

    const id = String(vehiculoId);

    if (!estadoRecuperacionAutosave[id]) {

        estadoRecuperacionAutosave[id] = {
            intento: 0,
            timerReintento: null,
            esperandoRecuperacion: false,
            pendienteDuranteVuelo: false,
            origenReintento: false
        };
    }

    return estadoRecuperacionAutosave[id];
}


/*
 * Cancela (si existe) la espera de backoff/retry de un vehículo.
 * Segura si se repite; nunca deja timers huérfanos.
 */
function cancelarReintentoAutosave(vehiculoId) {

    const id = String(vehiculoId);
    const estado = estadoRecuperacionAutosave[id];

    if (!estado) {
        return;
    }

    if (estado.timerReintento !== null) {

        window.clearTimeout(estado.timerReintento);
    }

    estado.timerReintento = null;
    estado.esperandoRecuperacion = false;
}


/*
 * Cancelación CENTRALIZADA de esperas por vehículo (§18):
 * debounce + retry/backoff. Idempotente.
 */
function cancelarEsperasAutosave(vehiculoId) {

    cancelarDebounceAutosave(vehiculoId);
    cancelarReintentoAutosave(vehiculoId);
}


/*
 * Reinicia el ciclo de recuperación de un vehículo: cancela
 * TODAS sus esperas (debounce y retry) y pone a cero sus
 * contadores. Empleada cuando el trabajo deja de estar
 * pendiente o cuando un guardado MANUAL toma el control.
 */
function reiniciarRecuperacionVehiculo(vehiculoId) {

    const id = String(vehiculoId);

    cancelarEsperasAutosave(id);

    const estado = estadoRecuperacionAutosave[id];

    if (!estado) {
        return;
    }

    estado.intento = 0;
    estado.pendienteDuranteVuelo = false;
    estado.origenReintento = false;
}


/*
 * Programa el SIGUIENTE intento automático tras un fallo
 * (error o timeout de 15 s), con el backoff centralizado.
 *
 * - Un SOLO retry pendiente por vehículo: jamás se duplica.
 * - Cancela el debounce del vehículo: la espera de backoff es
 *   la ÚNICA espera del vehículo mientras dure la recuperación.
 * - No programa nada si se agotaron los intentos (§15): el
 *   trabajo queda visible y recuperable con el botón manual.
 *
 * NO guarda payloads: el snapshot se reconstruye en cada
 * intento, justo antes del POST (§8).
 */
function programarReintentoAutosave(vehiculoId) {

    const id = String(vehiculoId);


    /*
     * FASE 3F.6.6-B2 · sin reintentos en pausa ni sin fecha
     * de pertenencia: el trabajo sigue pendiente y visible.
     */
    const planReintento = planificacionDia[id];

    /*
     * B4 · sin reintentos para una ruta confirmada: el trabajo
     * pendiente no puede ser contenido confirmado.
     */
    if (planConContenidoBloqueado(planReintento)) {

        cancelarReintentoAutosave(id);

        return false;
    }

    if (
        pausaCambioDia ||
        !planReintento ||
        !fechaPertenenciaPlan(planReintento) ||
        bloqueoBorradoActivo(id)
    ) {

        return false;
    }

    const estado = obtenerOCrearEstadoRecuperacion(id);

    if (
        estado.esperandoRecuperacion &&
        estado.timerReintento !== null
    ) {
        return false;
    }

    if (estado.intento >= MAX_INTENTOS_AUTOSAVE) {

        estado.esperandoRecuperacion = false;
        estado.timerReintento = null;

        return false;
    }

    cancelarDebounceAutosave(id);

    const retraso =
        RETRASOS_REINTENTO_AUTOSAVE_MS[estado.intento] || 0;

    estado.esperandoRecuperacion = true;

    estado.timerReintento = window.setTimeout(
        function() {

            estado.timerReintento = null;
            estado.esperandoRecuperacion = false;

            dispararAutosaveVehiculo(id, true);

        },
        retraso
    );

    return true;
}


/*
 * Disparador COMÚN del motor (lo usan el debounce y el retry).
 * Respeta siempre: plan.modificado, carril único y cola.
 *
 * - vehículo en vuelo → trabajo pendiente EXPLÍCITO (§7 de la
 *   auditoría): se marca pendienteDuranteVuelo y NO se pierde.
 * - esReintento → el arranque contará como intento N+1.
 */
function dispararAutosaveVehiculo(vehiculoId, esReintento) {

    const id = String(vehiculoId);
    const estado = obtenerOCrearEstadoRecuperacion(id);
    const plan = planificacionDia[id];


    if (!plan || plan.modificado !== true) {

        reiniciarRecuperacionVehiculo(id);
        return;
    }


    /*
     * B4 · un debounce o retry que vence después de confirmar la
     * ruta no puede emitir POST ni reintentos.
     */
    if (planConContenidoBloqueado(plan)) {

        reiniciarRecuperacionVehiculo(id);
        return;
    }


    /*
     * FASE 3F.6.6-B2 · el disparo (debounce o retry) no emite
     * si el envío está bloqueado. No se altera el estado de
     * recuperación: el trabajo sigue pendiente.
     */
    if (
        pausaCambioDia ||
        !fechaPertenenciaPlan(plan) ||
        bloqueoBorradoActivo(id)
    ) {

        return;
    }


    if (vehiculoAutosaveEnCurso === id) {

        estado.pendienteDuranteVuelo = true;

        if (esReintento) {

            estado.esperandoRecuperacion = false;
            estado.timerReintento = null;

            programarReintentoAutosave(id);
        }

        return;
    }


    if (esReintento) {
        estado.origenReintento = true;
    }

    encolarAutosave(id);

    procesarColaAutosave();
}


/*
 * Vista de inspección (pruebas / diagnóstico).
 * NO crea estados ni toca versiones (§19/§23).
 */
function obtenerEstadoRecuperacionAutosave() {

    const vista = {};


    Object.keys(planificacionDia).forEach(
        function(vehiculoId) {

            const estado =
                estadoRecuperacionAutosave[vehiculoId];

            vista[vehiculoId] = estado
                ? {
                    intento: estado.intento,
                    retryPendiente:
                        estado.esperandoRecuperacion === true,
                    timerReintento:
                        estado.timerReintento !== null,
                    pendienteDuranteVuelo:
                        estado.pendienteDuranteVuelo === true
                }
                : {
                    intento: 0,
                    retryPendiente: false,
                    timerReintento: false,
                    pendienteDuranteVuelo: false
                };
        }
    );


    return vista;
}


/*
 * RECUPERACIÓN compartida por `online` y `visibilitychange`.
 *
 * Reutiliza el motor existente (cola + carril único + dedup):
 * NO crea un sistema paralelo ni un POST inmediato
 * indiscriminado. La ÚNICA condición funcional es
 * plan.modificado === true (§22); navigator.onLine y
 * document.visibilityState solo SON SEÑALES de oportunidad.
 *
 * @param {string} origen  "online" | "visibilitychange"
 * @returns {number} nº de vehículos introducidos en el motor
 */
function recuperarAutosavePendiente(origen) {

    let recuperados = 0;


    /*
     * FASE 3F.6.6-B2 · en pausa por cambio de día no se
     * reencola nada: los pendientes esperan la decisión.
     */
    if (pausaCambioDia) {

        return 0;
    }


    Object.keys(planificacionDia).forEach(
        function(vehiculoId) {

            const plan =
                planificacionDia[vehiculoId];


            if (!plan || plan.modificado !== true) {
                return;
            }


            /*
             * B4 · ni online ni visibility reencolan una ruta
             * confirmada.
             */
            if (planConContenidoBloqueado(plan)) {
                return;
            }


            /*
             * FASE 3F.6.7-C2 · vehículo con borrado en curso:
             * ni online ni visibility pueden reencolarlo.
             */
            if (bloqueoBorradoActivo(vehiculoId)) {
                return;
            }


            /*
             * POST en vuelo → ese propio POST decidirá con las
             * versiones; aquí no se duplica nada.
             */
            if (vehiculoAutosaveEnCurso === vehiculoId) {
                return;
            }


            /*
             * Ya está en la cola → deduplicación entre
             * autosave / retry / online / visibility / manual.
             */
            if (colaAutosave.indexOf(vehiculoId) !== -1) {
                return;
            }


            /*
             * Se reemplaza ÚNICAMENTE la espera de
             * recuperación de este vehículo (retry o debounce),
             * nunca la de los demás, y se abre un ciclo nuevo
             * de intentos: esta señal da una nueva
             * oportunidad de guardado.
             */
            reiniciarRecuperacionVehiculo(vehiculoId);

            encolarAutosave(vehiculoId);

            recuperados++;
        }
    );


    if (recuperados > 0) {
        procesarColaAutosave();
    }

    return recuperados;
}


window.addEventListener(
    "online",
    function() {

        recuperarAutosavePendiente("online");
    }
);


document.addEventListener(
    "visibilitychange",
    function() {

        if (document.visibilityState !== "visible") {
            return;
        }

        recuperarAutosavePendiente("visibilitychange");
    }
);


/* ============================================================
   FASE 3F.2.2 · ESTADO DE VERSIONES POR VEHÍCULO
=========================================================== */

/*
 * versionActual / versionEnviada / versionGuardada por
 * vehiculoId, EXCLUSIVAMENTE en memoria (nunca viajan al
 * backend ni entran en construirPayloadPlanificacion).
 *
 * - versionActual: último estado de mutaciones. Es espejo de
 *   plan.versionModificacion (se sincroniza en
 *   marcarPlanificacionModificada y en cada captura/respuesta
 *   de guardarPlanificacionVehiculo).
 * - versionEnviada: versión capturada justo antes del POST
 *   en vuelo (0 si nunca se ha enviado).
 * - versionGuardada: versión que el servidor tiene
 *   confirmada. Solo avanza tras un OK sin cambios durante
 *   el POST (versionActual === versionEnviada).
 *
 * Invariante §2:
 *   plan.modificado === true  ⇔  versionActual !== versionGuardada
 *
 * Un único estado por vehículo; no se crean estados para
 * vehículos inexistentes (la vista solo recorre
 * planificacionDia).
 */
const estadoVersionesAutosave = {};


/*
 * Obtiene (creando si no existía) el estado de versiones de
 * un plan. Al crearlo, las tres versiones arrancan iguales:
 * estado local = estado confirmado por el servidor.
 */
function obtenerOCrearEstadoVersiones(plan) {

    if (!plan || !plan.vehiculoId) {

        return {
            versionActual: 0,
            versionEnviada: 0,
            versionGuardada: 0
        };
    }


    const id = String(plan.vehiculoId);

    if (!estadoVersionesAutosave[id]) {

        const base =
            Number(plan.versionModificacion) || 0;

        estadoVersionesAutosave[id] = {
            versionActual: base,
            versionEnviada: base,
            versionGuardada: base
        };
    }


    return estadoVersionesAutosave[id];
}


/*
 * Vista de inspección (pruebas / diagnóstico).
 * NO crea estados: un vehículo nunca tocado aparece como
 * 0/0/0 (o con la versión vigente de su plan), y nunca se
 * generan entradas para vehículos inexistentes.
 */
function obtenerEstadoVersionesAutosave() {

    const vista = {};


    Object.keys(planificacionDia).forEach(
        function(vehiculoId) {

            const plan =
                planificacionDia[vehiculoId];

            const estado =
                estadoVersionesAutosave[vehiculoId];

            const base =
                Number(plan.versionModificacion) || 0;

            const versionActual =
                estado ? estado.versionActual : base;

            const versionEnviada =
                estado ? estado.versionEnviada : base;

            const versionGuardada =
                estado ? estado.versionGuardada : base;

            const modificado =
                plan.modificado === true;

            vista[vehiculoId] = {
                versionActual: versionActual,
                versionEnviada: versionEnviada,
                versionGuardada: versionGuardada,
                modificado: modificado,
                coherente:
                    modificado ===
                    (versionActual !== versionGuardada)
            };
        }
    );


    return vista;
}


/*
 * Cancela (si existe) el temporizador de debounce de un vehículo.
 */
function cancelarDebounceAutosave(vehiculoId) {

    const id = String(vehiculoId);

    if (
        temporizadoresAutosave[id] !== undefined &&
        temporizadoresAutosave[id] !== null
    ) {

        window.clearTimeout(
            temporizadoresAutosave[id]
        );
    }

    delete temporizadoresAutosave[id];
}


/*
 * Programa (o REprograma) el autosave de un vehículo.
 *
 * Nunca quedan dos temporizadores para el mismo vehículo:
 * el anterior se cancela siempre. No usa
 * vehiculoPlanSeleccionado: cada vehículo tiene su propio
 * debounce y sigue funcionando aunque el usuario cambie de
 * vehículo seleccionado.
 */
function programarAutosave(plan) {

    if (!plan || !plan.vehiculoId) {
        return;
    }


    /*
     * B4 · una ruta confirmada no programa autosave: su contenido
     * no puede cambiar, así que no hay nada que guardar.
     */
    if (planConContenidoBloqueado(plan)) {

        cancelarEsperasAutosave(
            String(plan.vehiculoId)
        );

        return;
    }


    const vehiculoId =
        String(plan.vehiculoId);


    /*
     * FASE 3F.6.6-B2 · sin temporizador si el envío está
     * bloqueado (pausa por cambio de día o fecha
     * desconocida): el trabajo sigue pendiente y visible.
     */
    if (
        pausaCambioDia ||
        !fechaPertenenciaPlan(plan) ||
        bloqueoBorradoActivo(vehiculoId)
    ) {

        return;
    }


    /*
     * FASE 3F.2.3 · §5/§9: si ya existe una espera de backoff
     * para este vehículo, ESA espera es la única del vehículo y
     * re-capturará la versión más reciente cuando dispare → no
     * se arma un segundo temporizador (nunca coexisten
     * debounce + retry para el mismo vehículo).
     */
    const estadoRec =
        estadoRecuperacionAutosave[vehiculoId];


    if (estadoRec && estadoRec.esperandoRecuperacion) {
        return;
    }


    cancelarDebounceAutosave(vehiculoId);


    temporizadoresAutosave[vehiculoId] =
        window.setTimeout(
            function() {

                delete temporizadoresAutosave[vehiculoId];

                dispararAutosaveVehiculo(
                    vehiculoId,
                    false
                );

            },
            DURACION_DEBOUNCE_AUTOSAVE_MS
        );
}


/*
 * Añade un vehículo a la cola SIN duplicarlo.
 * El snapshot NO se congela aquí: se construirá justo antes
 * de que el vehículo inicie su POST.
 */
function encolarAutosave(vehiculoId) {

    const id = String(vehiculoId);


    /*
     * Si ya está en vuelo no se encola: cuando ese POST
     * termine, la comparación de versiones decidirá si
     * sigue pendiente y reabrirá el debounce.
     */

    if (vehiculoAutosaveEnCurso === id) {
        return;
    }


    if (colaAutosave.indexOf(id) === -1) {

        colaAutosave.push(id);
    }
}


/*
 * El carril está ocupado si el motor tiene un POST en vuelo
 * o si se lanzó un guardado directo (fuera del motor).
 */
function carrilAutosaveOcupado() {

    return (
        vehiculoAutosaveEnCurso !== null ||
        guardandoPlanificacion === true
    );
}


/*
 * Procesa el siguiente vehículo pendiente.
 * Solo hay UN POST en vuelo: si el carril está ocupado no
 * hace nada (se volverá a llamar al liberarse).
 */
function procesarColaAutosave() {

    /*
     * FASE 3F.6.6-B2 · en pausa no se consume la cola: los
     * pendientes se conservan por sus flags de modificado.
     */
    if (pausaCambioDia) {

        return;
    }


    if (vehiculoAutosaveEnCurso !== null) {
        return;
    }


    if (guardandoPlanificacion === true) {
        return;
    }


    while (colaAutosave.length > 0) {

        const vehiculoId =
            colaAutosave.shift();


        const plan =
            planificacionDia[vehiculoId];


        if (!plan || plan.modificado !== true) {
            continue;
        }


        /*
         * B4 · un vehículo confirmado nunca sale por la cola; los
         * demás siguen fluyendo con normalidad.
         */
        if (planConContenidoBloqueado(plan)) {
            continue;
        }


        if (!fechaPertenenciaPlan(plan)) {
            continue;
        }


        /*
         * FASE 3F.6.7-C2 · un vehículo con borrado en curso
         * nunca sale por la cola; los demás siguen fluyendo.
         */
        if (bloqueoBorradoActivo(vehiculoId)) {
            continue;
        }


        ejecutarAutosaveVehiculo(vehiculoId);

        return;
    }
}


/*
 * Ejecuta el guardado de un vehículo como dueño del carril.
 * La liberación va SIEMPRE en .finally: ok, error, timeout o
 * excepción inesperada no pueden dejar el motor bloqueado.
 */
function ejecutarAutosaveVehiculo(vehiculoId, opciones) {

    const id = String(vehiculoId);


    /*
     * B4 · tercera barrera del motor: aunque una entrada de la
     * cola sobreviva, no se ejecuta para una ruta confirmada.
     */
    if (planConContenidoBloqueado(planificacionDia[id])) {

        reiniciarRecuperacionVehiculo(id);

        return Promise.resolve({
            ok: false,
            bloqueado: true,
            motivo: "BLOQUEO_CONFIRMADA",
            error:
                "La ruta está confirmada: no se guardan " +
                "modificaciones de contenido."
        });
    }


    /*
     * FASE 3F.2.3 · contabilización de intentos:
     * - origen normal (debounce / manual / cola) → ciclo nuevo:
     *   este será el intento 1.
     * - origen reintento (o el vehículo llegó a cola con la
     *   marca de reintento) → intento anterior + 1, con el
     *   tope duro de MAX_INTENTOS_AUTOSAVE.
     */
    const estadoRecup =
        obtenerOCrearEstadoRecuperacion(id);


    if (estadoRecup.origenReintento) {

        estadoRecup.intento += 1;
        estadoRecup.origenReintento = false;

    } else {

        estadoRecup.intento = 1;
    }


    vehiculoAutosaveEnCurso = id;


    let guardado = null;


    try {

        guardado =
            guardarPlanificacionVehiculo(
                id,
                opciones || { automatico: true }
            );

    } catch (error) {

        vehiculoAutosaveEnCurso = null;

        procesarColaAutosave();

        throw error;
    }


    return Promise.resolve(guardado)
        .finally(
            function() {

                vehiculoAutosaveEnCurso = null;

                procesarColaAutosave();
            }
        );
}


/*
 * Estado del motor para inspección y pruebas.
 */
function obtenerEstadoAutosave() {

    return {
        debounce:
            Object.keys(temporizadoresAutosave),

        cola:
            colaAutosave.slice(),

        enCurso:
            vehiculoAutosaveEnCurso,

        duracionDebounceMs:
            DURACION_DEBOUNCE_AUTOSAVE_MS
    };
}


/*
 * Limpieza del estado del motor (pruebas / mantenimiento).
 * Si hay un POST real en vuelo, la marca de carril se
 * conserva: será el propio .finally quien la libere.
 */
function reiniciarMotorAutosave() {

    Object.keys(temporizadoresAutosave).forEach(
        function(vehiculoId) {

            window.clearTimeout(
                temporizadoresAutosave[vehiculoId]
            );

            delete temporizadoresAutosave[vehiculoId];
        }
    );


    colaAutosave = [];


    /*
     * FASE 3F.2.3 · §20: los reintentos y sus esperas de
     * backoff tampoco sobreviven al reinicio del motor.
     */
    Object.keys(estadoRecuperacionAutosave).forEach(
        function(vehiculoId) {

            cancelarReintentoAutosave(vehiculoId);

            delete estadoRecuperacionAutosave[vehiculoId];
        }
    );


    if (guardandoPlanificacion !== true) {

        vehiculoAutosaveEnCurso = null;
    }


    /*
     * FASE 3F.2.2 · reconstrucción coherente del estado de
     * versiones (pruebas / mantenimiento):
     * - plan NO modificado → las tres versiones = versión
     *   vigente (estado local = estado confirmado).
     * - plan modificado con estado existente → se CONSERVA,
     *   para no romper el invariante §2.
     */
    Object.keys(planificacionDia).forEach(
        function(vehiculoId) {

            const plan =
                planificacionDia[vehiculoId];

            if (
                plan.modificado === true &&
                estadoVersionesAutosave[vehiculoId]
            ) {
                return;
            }

            const base =
                Number(plan.versionModificacion) || 0;

            estadoVersionesAutosave[vehiculoId] = {
                versionActual: base,
                versionEnviada: base,
                versionGuardada: base
            };
        }
    );
}


/* ============================================================
   EXPORTAR FUNCIONES
============================================================ */

window.construirPayloadPlanificacion =
    construirPayloadPlanificacion;

window.guardarPlanificacionVehiculo =
    guardarPlanificacionVehiculo;

window.guardarPlanificacionVehiculoSeleccionado =
    guardarPlanificacionVehiculoSeleccionado;

window.hayPlanificacionModificadaSinGuardar =
    hayPlanificacionModificadaSinGuardar;

/*
 * FASE 3F.2.1 · motor de autosave.
 */
window.programarAutosave =
    programarAutosave;

/*
 * FASE 3F.6.6-B2 · fecha de pertenencia y cambio de día.
 */
window.evaluarCambioDia =
    evaluarCambioDia;

window.obtenerInfoDiaPlanificacion =
    obtenerInfoDiaPlanificacion;

window.establecerFechaServidor =
    establecerFechaServidor;

window.obtenerEstadoAutosave =
    obtenerEstadoAutosave;

window.reiniciarMotorAutosave =
    reiniciarMotorAutosave;

/*
 * FASE 3F.2.2 · estado de versiones por vehículo.
 */
window.obtenerEstadoVersionesAutosave =
    obtenerEstadoVersionesAutosave;

/*
 * FASE 3F.2.3 · recuperación del autosave.
 */
window.obtenerEstadoRecuperacionAutosave =
    obtenerEstadoRecuperacionAutosave;

/*
 * FASE 3F.6.7-C2 · borrado explícito.
 */
window.solicitarBorradoPlanificacion =
    solicitarBorradoPlanificacion;

window.obtenerEstadoBorrado =
    obtenerEstadoBorrado;

window.descartarBloqueoBorrado =
    descartarBloqueoBorrado;

window.reconciliarBorrado =
    reconciliarBorrado;

window.bloqueoBorradoActivo =
    bloqueoBorradoActivo;

/* ============================================================
   BLOQUE B5 · CONFIRMACIÓN DE RUTAS · ESTADO, ANÁLISIS Y BOTÓN
   ------------------------------------------------------------
   Flujo independiente por fecha + vehículo (D-11): cada ruta se
   valida, se guarda si hace falta y se confirma con su propia
   petición. Una ruta bloqueada no impide confirmar las demás.

   No se implementa aquí la desconfirmación (B6).

   TOKEN (D-9): el valor no se guarda ni se versiona. Se toma de
   window.CONFIG_CONFIRMACION_TOKEN (inyección en ejecución) o,
   si no existe, de una entrada manual de SESIÓN que solo vive en
   memoria (tokenConfirmacionSesion) y nunca se persiste.
============================================================ */

let confirmacionRutasEnCurso = false;

const vehiculosConfirmacionEnCurso = {};

let tokenConfirmacionSesion = "";

let ultimoResultadoConfirmacionRutas = null;

const TEXTO_TOKEN_CONFIRMACION_FALTANTE =
    "Falta el token compartido de confirmación: no se ha enviado " +
    "ninguna petición. Introduce el token de esta sesión para " +
    "poder confirmar.";


function obtenerUsuarioConfirmacionRutas() {

    if (
        typeof window !== "undefined" &&
        window &&
        typeof window.CONFIG_CONFIRMACION_USUARIO === "string"
    ) {

        return window.CONFIG_CONFIRMACION_USUARIO.trim();
    }


    /*
     * Sin identidad autenticada: el usuario es informativo (D-9)
     * y el backend lo admite vacío.
     */
    return "";
}


function obtenerTokenConfirmacionRutas() {

    if (tokenConfirmacionSesion !== "") {

        return tokenConfirmacionSesion;
    }


    if (
        typeof API !== "undefined" &&
        API &&
        typeof API.obtenerTokenConfirmacion === "function"
    ) {

        const token =
            API.obtenerTokenConfirmacion();


        if (typeof token === "string") {

            return token.trim();
        }
    }


    if (
        typeof window !== "undefined" &&
        window &&
        typeof window.CONFIG_CONFIRMACION_TOKEN === "string"
    ) {

        return window.CONFIG_CONFIRMACION_TOKEN.trim();
    }


    return "";
}


/*
 * Entrada manual de sesión: NO se escribe en el repositorio, ni en
 * localStorage, ni en logs. Solo memoria del navegador.
 */
function establecerTokenConfirmacionSesion(valor) {

    const limpio =
        typeof valor === "string"
            ? valor.trim()
            : "";


    if (limpio === "") {

        return false;
    }


    tokenConfirmacionSesion = limpio;

    return true;
}


function solicitarTokenConfirmacionSesion() {

    if (
        typeof window === "undefined" ||
        !window ||
        typeof window.prompt !== "function"
    ) {

        return false;
    }


    const valor =
        window.prompt(
            "Token compartido de confirmación (solo para esta sesión):",
            ""
        );


    return establecerTokenConfirmacionSesion(valor);
}


function textoEstadoConfirmacionRuta(plan) {

    const estado =
        estadoConfirmacionParaBloqueo(plan);


    if (estado === "CONFIRMADA") {

        return "Confirmada";
    }


    if (estado === "INVALIDA") {

        return "Confirmación inválida";
    }


    if (estado === "SIN_VERIFICAR") {

        return "Sin verificar";
    }


    return "Sin confirmar";
}


function bloquesDeValidacionRuta(validacion) {

    const lista = [];


    (
        validacion &&
        Array.isArray(validacion.errores)
            ? validacion.errores
            : []
    ).forEach(
        function(error) {

            if (!error) {
                return;
            }


            lista.push({
                codigo:
                    error.codigo || "BLOQUEO",
                texto:
                    error.motivo || "Bloqueo sin detalle."
            });
        }
    );


    return lista;
}


/*
 * Análisis de TODAS las rutas de la fecha cargada, cada una con
 * su estado de confirmación y sus bloqueos. Solo lectura.
 */
function analizarConfirmacionDia() {

    const fecha =
        normalizarFechaConfirmacionPlan(
            fechaServidor
        );

    const rutas = [];


    Object.keys(planificacionDia).forEach(
        function(vehiculoId) {

            const plan =
                planificacionDia[vehiculoId];


            if (!plan) {
                return;
            }


            const estado =
                estadoConfirmacionParaBloqueo(plan);

            const validacion =
                validarPlanParaConfirmar(
                    plan,
                    { avisos: obtenerTodosAvisos() }
                );


            const bloqueos =
                bloquesDeValidacionRuta(validacion);

            let motivoNoElegible = "";


            if (estado === "CONFIRMADA") {

                motivoNoElegible =
                    "La ruta ya está confirmada.";

            } else if (estado === "INVALIDA") {

                motivoNoElegible =
                    "Su confirmación no coincide con el contenido " +
                    "actual: requiere desconfirmación explícita.";

            } else if (!validacion.ok) {

                motivoNoElegible =
                    "La ruta tiene bloqueos pendientes de corregir.";
            }


            rutas.push({

                vehiculoId:
                    String(vehiculoId),

                plan:
                    plan,

                fecha:
                    normalizarFechaConfirmacionPlan(plan.fecha),

                estado:
                    estado,

                estadoTexto:
                    textoEstadoConfirmacionRuta(plan),

                confirmadaEn:
                    plan.confirmacion && plan.confirmacion.confirmadaEn
                        ? String(plan.confirmacion.confirmadaEn)
                        : "",

                rutaTexto:
                    obtenerTextoRutaPlan(plan.rutaActiva),

                horaSalida:
                    plan.horaSalida ? String(plan.horaSalida) : "",

                totalParadas:
                    Array.isArray(plan.paradas)
                        ? plan.paradas.length
                        : 0,

                validacion:
                    validacion,

                bloqueos:
                    bloqueos,

                avisos:
                    Array.isArray(validacion && validacion.avisosAfectados)
                        ? validacion.avisosAfectados
                        : [],

                elegible:
                    motivoNoElegible === "",

                motivoNoElegible:
                    motivoNoElegible
            });
        }
    );


    return {
        fecha: fecha,
        rutas: rutas,
        resumen: resumirConfirmacionRutas(rutas)
    };
}


function resumirConfirmacionRutas(rutas) {

    const resumen = {
        total: 0,
        confirmadas: 0,
        invalidas: 0,
        pendientes: 0,
        bloqueadas: 0,
        elegibles: 0
    };


    (Array.isArray(rutas) ? rutas : []).forEach(
        function(ruta) {

            resumen.total += 1;


            if (ruta.estado === "CONFIRMADA") {
                resumen.confirmadas += 1;
            } else if (ruta.estado === "INVALIDA") {
                resumen.invalidas += 1;
            } else {
                resumen.pendientes += 1;
            }


            if (ruta.elegible) {
                resumen.elegibles += 1;
            } else if (!ruta.bloqueos || ruta.bloqueos.length > 0) {
                resumen.bloqueadas += 1;
            }
        }
    );


    return resumen;
}


function resumirConfirmacionDia() {

    return resumirConfirmacionRutas(
        analizarConfirmacionDia().rutas
    );
}


function textoBotonConfirmarRutas(resumen) {

    if (confirmacionRutasEnCurso) {

        return "Validando la planificación…";
    }


    if (!resumen || resumen.total === 0) {

        return "Sin rutas para la fecha";
    }


    if (resumen.invalidas > 0) {

        return resumen.invalidas === 1
            ? "1 ruta con confirmación inválida"
            : resumen.invalidas + " rutas con confirmación inválida";
    }


    if (resumen.pendientes === 0) {

        return "Todas confirmadas (" +
            resumen.confirmadas + "/" + resumen.total + ")";
    }


    return resumen.pendientes + " de " + resumen.total +
        " sin confirmar";
}


/*
 * Mantiene el botón «Confirmar rutas» con el estado real. Nunca
 * cambia su texto principal (spec 10.1): solo el subtítulo y el
 * estado deshabilitado mientras hay una operación en curso.
 */
function actualizarBotonConfirmarRutas() {

    if (typeof document === "undefined" || !document) {

        return null;
    }


    const boton =
        document.getElementById(
            "accion-confirmar"
        );


    if (!boton) {

        return null;
    }


    const resumen =
        resumirConfirmacionDia();


    boton.disabled =
        confirmacionRutasEnCurso === true;

    boton.setAttribute(
        "aria-busy",
        confirmacionRutasEnCurso ? "true" : "false"
    );


    const detalle =
        typeof boton.querySelector === "function"
            ? boton.querySelector("small")
            : null;


    if (detalle) {

        detalle.textContent =
            textoBotonConfirmarRutas(resumen);
    }


    return resumen;
}


/* ============================================================
   B5 · DIÁLOGOS
   ------------------------------------------------------------
   Mismo patrón visual que el resto de diálogos de planificación
   (fondo oscuro + panel blanco + acciones alineadas a la
   derecha). Rol de diálogo, modal, Escape disponible cuando no
   hay una operación en curso y foco devuelto al cerrar.
============================================================ */

function crearMarcoDialogoConfirmacion(titulo, subtitulo, alEscape) {

    if (
        typeof document === "undefined" ||
        !document ||
        !document.body
    ) {

        return null;
    }


    const focoPrevio =
        document.activeElement || null;

    const fondo =
        document.createElement("div");

    fondo.id =
        "dialogo-confirmacion-rutas";

    fondo.setAttribute(
        "role",
        "dialog"
    );

    fondo.setAttribute(
        "aria-modal",
        "true"
    );

    fondo.setAttribute(
        "aria-label",
        titulo
    );

    fondo.style.cssText =
        "position:fixed;inset:0;z-index:10006;" +
        "background:rgba(0,0,0,0.65);display:flex;" +
        "align-items:center;justify-content:center;padding:16px;";


    const panel =
        document.createElement("div");

    panel.style.cssText =
        "background:#fff;color:#222;max-width:760px;width:100%;" +
        "max-height:85vh;overflow:auto;border-radius:12px;" +
        "padding:20px;box-shadow:0 10px 30px rgba(0,0,0,0.35);";


    const cabecera =
        document.createElement("h2");

    cabecera.textContent =
        titulo;

    cabecera.style.cssText =
        "margin:0 0 6px 0;font-size:1.25rem;";

    panel.appendChild(
        cabecera
    );


    if (subtitulo) {

        const sub =
            document.createElement("p");

        sub.textContent =
            subtitulo;

        sub.style.cssText =
            "margin:0 0 14px 0;line-height:1.45;opacity:0.85;";

        panel.appendChild(
            sub
        );
    }


    const contenido =
        document.createElement("div");

    panel.appendChild(
        contenido
    );


    const acciones =
        document.createElement("div");

    acciones.style.cssText =
        "display:flex;gap:10px;justify-content:flex-end;" +
        "flex-wrap:wrap;margin-top:16px;";

    panel.appendChild(
        acciones
    );


    fondo.appendChild(
        panel
    );

    document.body.appendChild(
        fondo
    );


    const overflowPrevio =
        document.body.style
            ? document.body.style.overflow
            : "";


    if (document.body.style) {

        document.body.style.overflow =
            "hidden";
    }


    let cerrado = false;


    function manejarTecla(evento) {

        if (!evento || evento.key !== "Escape") {
            return;
        }


        if (confirmacionRutasEnCurso) {

            return;
        }


        evento.preventDefault();


        if (typeof alEscape === "function") {

            alEscape();

            return;
        }
    }


    document.addEventListener(
        "keydown",
        manejarTecla
    );


    function cerrar() {

        if (cerrado) {
            return;
        }


        cerrado = true;


        try {

            document.removeEventListener(
                "keydown",
                manejarTecla
            );

        } catch (error) {

            /* la limpieza nunca puede romper el flujo */
        }


        if (fondo.parentNode) {

            fondo.parentNode.removeChild(
                fondo
            );
        }


        if (document.body.style) {

            document.body.style.overflow =
                overflowPrevio || "";
        }


        try {

            if (
                focoPrevio &&
                typeof focoPrevio.focus === "function"
            ) {

                focoPrevio.focus();
            }

        } catch (error) {

            /* el foco es una mejora, no un requisito del flujo */
        }
    }


    return {
        fondo: fondo,
        panel: panel,
        contenido: contenido,
        acciones: acciones,
        cerrar: cerrar
    };
}


function crearBotonDialogoConfirmacion(texto, primario, alPulsar) {

    const boton =
        document.createElement("button");

    boton.type =
        "button";

    boton.textContent =
        texto;

    boton.style.cssText = primario
        ? "background:#15803d;color:#fff;border:0;" +
          "border-radius:8px;padding:10px 14px;font-weight:600;" +
          "cursor:pointer;"
        : "background:#eef1f4;color:#263238;border:1px solid #c7ced4;" +
          "border-radius:8px;padding:10px 14px;font-weight:600;" +
          "cursor:pointer;";


    boton.addEventListener(
        "click",
        function() {

            alPulsar();
        }
    );


    return boton;
}


function crearBloqueTextoDialogoConfirmacion(texto, estilo) {

    const parrafo =
        document.createElement("p");

    parrafo.textContent =
        texto;

    parrafo.style.cssText =
        estilo || "margin:0 0 10px 0;line-height:1.45;";


    return parrafo;
}


function crearListaDialogoConfirmacion(elementos) {

    const lista =
        document.createElement("ul");

    lista.style.cssText =
        "margin:0 0 12px 0;padding-left:20px;line-height:1.5;";


    elementos.forEach(
        function(elemento) {

            const item =
                document.createElement("li");

            item.textContent =
                elemento;

            lista.appendChild(
                item
            );
        }
    );


    return lista;
}


/*
 * Diálogo 1 · resumen de la validación de cada ruta.
 * Resuelve "confirmar", "reintentar" o "cerrar".
 */
function mostrarDialogoResumenConfirmacionRutas(analisis) {

    return new Promise(
        function(resolve) {

            let terminado = false;


            function terminar(valor) {

                if (terminado) {
                    return;
                }


                terminado = true;

                marco.cerrar();

                resolve(valor);
            }


            const marco =
                crearMarcoDialogoConfirmacion(
                    "Confirmar rutas",
                    "Fecha de trabajo: " +
                        (analisis.fecha || "sin fecha") +
                        ". Cada vehículo se confirma de forma " +
                        "independiente.",
                    function() {
                        terminar("cerrar");
                    }
                );


            if (!marco) {

                resolve("cerrar");

                return;
            }


            const elegibles =
                analisis.rutas.filter(
                    function(ruta) {
                        return ruta.elegible;
                    }
                );


            if (analisis.rutas.length === 0) {

                marco.contenido.appendChild(
                    crearBloqueTextoDialogoConfirmacion(
                        "No hay ninguna ruta cargada para la fecha " +
                            (analisis.fecha || "seleccionada") + "."
                    )
                );
            }


            analisis.rutas.forEach(
                function(ruta) {

                    const bloque =
                        document.createElement("div");

                    bloque.style.cssText =
                        "border:1px solid #e1e5e9;border-radius:8px;" +
                        "padding:12px;margin:0 0 12px 0;";


                    const titulo =
                        document.createElement("p");

                    titulo.style.cssText =
                        "margin:0 0 6px 0;font-weight:700;";

                    titulo.textContent =
                        "Vehículo " + ruta.vehiculoId +
                        " · " + ruta.estadoTexto +
                        " · " + ruta.rutaTexto +
                        " · " + ruta.totalParadas + " paradas" +
                        (ruta.horaSalida
                            ? " · salida " + ruta.horaSalida
                            : "");

                    bloque.appendChild(
                        titulo
                    );


                    if (
                        ruta.estado === "CONFIRMADA" &&
                        ruta.confirmadaEn
                    ) {

                        bloque.appendChild(
                            crearBloqueTextoDialogoConfirmacion(
                                "Confirmada el " + ruta.confirmadaEn + ".",
                                "margin:0 0 6px 0;line-height:1.45;opacity:0.85;"
                            )
                        );
                    }


                    if (ruta.motivoNoElegible) {

                        bloque.appendChild(
                            crearBloqueTextoDialogoConfirmacion(
                                ruta.motivoNoElegible,
                                "margin:0 0 6px 0;line-height:1.45;"
                            )
                        );
                    }


                    if (ruta.bloqueos.length > 0) {

                        bloque.appendChild(
                            crearListaDialogoConfirmacion(
                                ruta.bloqueos.map(
                                    function(bloqueo) {
                                        return bloqueo.codigo + ": " + bloqueo.texto;
                                    }
                                )
                            )
                        );
                    }


                    if (ruta.avisos.length > 0) {

                        bloque.appendChild(
                            crearBloqueTextoDialogoConfirmacion(
                                "Avisos afectados:",
                                "margin:0 0 4px 0;font-weight:600;"
                            )
                        );


                        bloque.appendChild(
                            crearListaDialogoConfirmacion(
                                ruta.avisos.map(
                                    function(aviso) {

                                        return "Aviso " + aviso.avisoId +
                                            " (parada " + aviso.orden + ")" +
                                            ": " + aviso.motivo +
                                            (aviso.estado
                                                ? " · estado " + aviso.estado
                                                : "") +
                                            (aviso.vehiculoId
                                                ? " · vehículo " + aviso.vehiculoId
                                                : "");
                                    }
                                )
                            )
                        );
                    }


                    marco.contenido.appendChild(
                        bloque
                    );
                }
            );


            marco.acciones.appendChild(
                crearBotonDialogoConfirmacion(
                    "Volver",
                    false,
                    function() {
                        terminar("cerrar");
                    }
                )
            );


            if (analisis.rutas.length > 0) {

                marco.acciones.appendChild(
                    crearBotonDialogoConfirmacion(
                        "Reintentar validación",
                        false,
                        function() {
                            terminar("reintentar");
                        }
                    )
                );
            }


            if (elegibles.length > 0) {

                marco.acciones.appendChild(
                    crearBotonDialogoConfirmacion(
                        "Continuar con " + elegibles.length +
                            (elegibles.length === 1 ? " ruta" : " rutas"),
                        true,
                        function() {
                            terminar("confirmar");
                        }
                    )
                );
            }


            const enfocable =
                marco.acciones.lastChild;


            if (enfocable && typeof enfocable.focus === "function") {

                enfocable.focus();
            }
        }
    );
}


/*
 * Diálogo 2 · confirmación explícita del operador con las rutas
 * exactas que se van a confirmar.
 */
function mostrarDialogoConfirmacionFinalRutas(elegibles, fecha) {

    return new Promise(
        function(resolve) {

            let terminado = false;


            function terminar(valor) {

                if (terminado) {
                    return;
                }


                terminado = true;

                marco.cerrar();

                resolve(valor);
            }


            const marco =
                crearMarcoDialogoConfirmacion(
                    "Confirmar rutas",
                    "Fecha: " + (fecha || "sin fecha") + ".",
                    function() {
                        terminar(false);
                    }
                );


            if (!marco) {

                resolve(false);

                return;
            }


            marco.contenido.appendChild(
                crearBloqueTextoDialogoConfirmacion(
                    "Se van a confirmar estas rutas:"
                )
            );


            marco.contenido.appendChild(
                crearListaDialogoConfirmacion(
                    elegibles.map(
                        function(ruta) {

                            return "Vehículo " + ruta.vehiculoId +
                                " · " + ruta.rutaTexto +
                                " · " + ruta.totalParadas + " paradas" +
                                (ruta.horaSalida
                                    ? " · salida " + ruta.horaSalida
                                    : "");
                        }
                    )
                )
            );


            marco.contenido.appendChild(
                crearBloqueTextoDialogoConfirmacion(
                    "Al confirmar, el contenido de la ruta queda " +
                        "bloqueado para edición hasta su desconfirmación.",
                    "margin:0;line-height:1.45;opacity:0.85;"
                )
            );


            marco.acciones.appendChild(
                crearBotonDialogoConfirmacion(
                    "Cancelar",
                    false,
                    function() {
                        terminar(false);
                    }
                )
            );


            marco.acciones.appendChild(
                crearBotonDialogoConfirmacion(
                    "Confirmar",
                    true,
                    function() {
                        terminar(true);
                    }
                )
            );


            const enfocable =
                marco.acciones.lastChild;


            if (enfocable && typeof enfocable.focus === "function") {

                enfocable.focus();
            }
        }
    );
}


/*
 * Diálogo 3 · resultado: qué se ha confirmado, qué está
 * bloqueado y qué no se ha procesado. Nunca declara un éxito no
 * verificado (los resultados inciertos van en «no procesadas»).
 */
function mostrarDialogoResultadoConfirmacionRutas(resultado, fecha) {

    return new Promise(
        function(resolve) {

            let terminado = false;


            function terminar() {

                if (terminado) {
                    return;
                }


                terminado = true;

                marco.cerrar();

                resolve();
            }


            const marco =
                crearMarcoDialogoConfirmacion(
                    "Resultado de la confirmación",
                    "Fecha: " + (fecha || "sin fecha") + ".",
                    terminar
                );


            if (!marco) {

                resolve();

                return;
            }


            function agregarGrupo(titulo, elementos, vacio) {

                marco.contenido.appendChild(
                    crearBloqueTextoDialogoConfirmacion(
                        titulo,
                        "margin:0 0 4px 0;font-weight:700;"
                    )
                );


                marco.contenido.appendChild(
                    crearListaDialogoConfirmacion(
                        elementos.length > 0
                            ? elementos
                            : [vacio]
                    )
                );
            }


            agregarGrupo(
                "Confirmadas",
                resultado.confirmadas.map(
                    function(item) {

                        return "Vehículo " + item.vehiculoId +
                            (item.confirmadaEn
                                ? " · confirmada el " + item.confirmadaEn
                                : "") +
                            (item.nota ? " · " + item.nota : "");
                    }
                ),
                "Ninguna ruta confirmada."
            );


            agregarGrupo(
                "Bloqueadas",
                resultado.bloqueadas.map(
                    function(item) {

                        return "Vehículo " + item.vehiculoId +
                            " · " + (item.codigo || "BLOQUEO") +
                            ": " + (item.mensaje || "Bloqueo sin detalle.");
                    }
                ),
                "Ninguna ruta bloqueada."
            );


            agregarGrupo(
                "No procesadas",
                resultado.noProcesadas.map(
                    function(item) {

                        return "Vehículo " + item.vehiculoId +
                            " · " + (item.codigo || "NO_PROCESADA") +
                            ": " + (item.mensaje || "Sin detalle.");
                    }
                ),
                "Ninguna ruta pendiente."
            );


            const hayTokenPendiente =
                resultado.noProcesadas.some(
                    function(item) {
                        return item.codigo === "SIN_TOKEN";
                    }
                );


            if (hayTokenPendiente) {

                marco.contenido.appendChild(
                    crearBloqueTextoDialogoConfirmacion(
                        "El token solo se guarda en la memoria de la " +
                            "sesión actual: no se escribe en el proyecto.",
                        "margin:0;line-height:1.45;opacity:0.85;"
                    )
                );


                marco.acciones.appendChild(
                    crearBotonDialogoConfirmacion(
                        "Introducir token de sesión",
                        false,
                        function() {

                            if (solicitarTokenConfirmacionSesion()) {

                                terminar();

                                return;
                            }


                            terminar();
                        }
                    )
                );
            }


            marco.acciones.appendChild(
                crearBotonDialogoConfirmacion(
                    "Cerrar",
                    true,
                    terminar
                )
            );


            const cerrar =
                marco.acciones.lastChild;


            if (cerrar && typeof cerrar.focus === "function") {

                cerrar.focus();
            }
        }
    );
}


/*
 * Aviso simple (sin rutas que mostrar).
 */
function mostrarDialogoAvisoConfirmacionRutas(titulo, texto) {

    return new Promise(
        function(resolve) {

            let terminado = false;


            function terminar() {

                if (terminado) {
                    return;
                }


                terminado = true;

                marco.cerrar();

                resolve();
            }


            const marco =
                crearMarcoDialogoConfirmacion(
                    titulo,
                    "",
                    terminar
                );


            if (!marco) {

                resolve();

                return;
            }


            marco.contenido.appendChild(
                crearBloqueTextoDialogoConfirmacion(
                    texto,
                    "margin:0;line-height:1.45;"
                )
            );


            marco.acciones.appendChild(
                crearBotonDialogoConfirmacion(
                    "Cerrar",
                    true,
                    terminar
                )
            );


            const cerrar =
                marco.acciones.lastChild;


            if (cerrar && typeof cerrar.focus === "function") {

                cerrar.focus();
            }
        }
    );
}


/* ============================================================
   B5 · FLUJO DE CONFIRMACIÓN
============================================================ */

function resultadoRuta(estado, plan, extra) {

    return Object.assign(
        {
            estado: estado,
            vehiculoId:
                plan && plan.vehiculoId !== undefined
                    ? String(plan.vehiculoId)
                    : "",
            fecha:
                plan
                    ? normalizarFechaConfirmacionPlan(plan.fecha)
                    : "",
            codigo: "",
            mensaje: "",
            confirmadaEn: "",
            nota: ""
        },
        extra || {}
    );
}


/*
 * Aplica al modelo la confirmación que el BACKEND ha aceptado. Es
 * el único punto que cambia plan.confirmacion en el flujo.
 */
function aplicarConfirmacionBackendPlan(plan, respuesta) {

    const fila = {
        fecha: respuesta.fecha,
        vehiculo_id: respuesta.vehiculo_id,
        estado: "SI",
        confirmada_en: respuesta.confirmada_en,
        confirmada_por: respuesta.confirmada_por,
        ruta_id: respuesta.ruta_id,
        hora_salida: respuesta.hora_salida,
        paradas_hash: respuesta.paradas_hash,
        paradas_total: respuesta.paradas_total
    };


    const normalizada =
        normalizarConfirmacionRecibida(
            fila
        );


    if (!normalizada) {

        return plan.confirmacion || null;
    }


    plan.confirmacion =
        construirConfirmacionPlan(
            plan,
            normalizada,
            calcularHashPlan(plan)
        );


    plan.confirmacion.ciclo =
        Number.isFinite(Number(respuesta.ciclo))
            ? Number(respuesta.ciclo)
            : plan.confirmacion.ciclo;


    plan.confirmacion.eventoId =
        typeof respuesta.evento_id === "string" &&
        respuesta.evento_id !== ""
            ? respuesta.evento_id
            : plan.confirmacion.eventoId;


    plan.confirmacion.confirmacionIdRef =
        typeof respuesta.confirmacion_id_ref === "string"
            ? respuesta.confirmacion_id_ref
            : plan.confirmacion.confirmacionIdRef;


    plan.confirmacion.origenEstado = "HISTORIAL";


    return plan.confirmacion;
}


function esResultadoInciertoConfirmacion(respuesta) {

    if (!respuesta || typeof respuesta !== "object") {

        return true;
    }


    if (
        respuesta.timeout === true ||
        respuesta.incierto === true
    ) {

        return true;
    }


    const codigo =
        typeof respuesta.codigo === "string"
            ? respuesta.codigo.toUpperCase()
            : "";


    return (
        codigo === "RESULTADO_DESCONOCIDO" ||
        codigo === "RED" ||
        codigo === "RESPUESTA_INVALIDA" ||
        codigo.indexOf("HTTP_5") === 0
    );
}


/*
 * Tras un resultado incierto NO se supone nada: se consulta el
 * estado real de las confirmaciones antes de permitir otro
 * intento (spec 7.5 y punto 9 del flujo).
 */
async function verificarConfirmacionEnServidor(plan, hashEsperado) {

    let consulta = null;


    try {

        /*
         * B6.1 · se consulta la fecha CONCRETA del plan (no solo la
         * del servidor), también tras un resultado incierto.
         */
        consulta =
            await API.obtenerConfirmaciones(
                plan.fecha
            );

    } catch (error) {

        return {
            estado: "SIN_VERIFICAR",
            error:
                error && error.message
                    ? error.message
                    : "Error consultando las confirmaciones"
        };
    }


    if (!consulta || consulta.ok !== true) {

        return {
            estado: "SIN_VERIFICAR",
            error:
                consulta && consulta.error
                    ? consulta.error
                    : "El servidor no ha devuelto las confirmaciones"
        };
    }


    /*
     * B6.1 · la selección usa la política única (historial primero),
     * la misma que el backend.
     */
    const encontrada =
        seleccionarConfirmacionVigente(
            consulta.confirmaciones,
            plan.fecha,
            plan.vehiculoId
        );


    if (!encontrada || encontrada.estado !== "SI") {

        return { estado: "NO_CONFIRMADA" };
    }


    if (encontrada.paradasHash !== hashEsperado) {

        return {
            estado: "CONFLICTO",
            motivo:
                "El servidor tiene esta ruta confirmada con otro " +
                "contenido. Desconfírmala antes de volver a confirmar."
        };
    }


    plan.confirmacion =
        construirConfirmacionPlan(
            plan,
            encontrada,
            calcularHashPlan(plan)
        );


    return {
        estado: "CONFIRMADA",
        confirmacion: plan.confirmacion
    };
}


/*
 * Validación de CONTENIDO (sin exigir todavía el guardado): se usa
 * antes de guardar, porque un plan con cambios pendientes falla
 * legítimamente el validador de guardado y debe poder guardarse
 * primero (D-4).
 */
function validarContenidoPlanParaConfirmar(plan, opciones) {

    const errores = [];

    const avisosAfectados = [];


    function acumular(resultado) {

        if (!resultado || resultado.ok === true) {
            return;
        }


        errores.push({
            codigo: resultado.codigo,
            motivo: resultado.motivo,
            detalle: resultado.detalle
        });


        (resultado.avisos || []).forEach(
            function(aviso) {

                avisosAfectados.push(aviso);
            }
        );
    }


    acumular(
        validarParadasPlanParaConfirmar(
            plan
        )
    );


    if (plan) {

        acumular(
            validarIntegridadParadasPlanParaConfirmar(
                plan
            )
        );

        acumular(
            validarCalculoPlanParaConfirmar(
                plan
            )
        );

        acumular(
            validarAvisosPlanParaConfirmar(
                plan,
                opciones
            )
        );
    }


    return {
        ok: errores.length === 0,
        codigo: errores.length > 0
            ? errores[0].codigo
            : "OK",
        errores: errores,
        avisosAfectados: avisosAfectados
    };
}


/*
 * Confirma UNA ruta. Devuelve siempre un resultado estructurado;
 * nunca modifica paradas, orden, avisos ni el historial. El
 * modelo plan.confirmacion solo cambia con un éxito del backend
 * (o con la verificación posterior de un resultado incierto).
 */
async function confirmarRutaPlanificacion(vehiculoId) {

    const id =
        String(vehiculoId);

    const plan =
        planificacionDia[id];


    if (!plan) {

        return resultadoRuta(
            "NO_PROCESADA",
            null,
            {
                vehiculoId: id,
                codigo: "SIN_PLAN",
                mensaje: "No existe la planificación de este vehículo."
            }
        );
    }


    if (vehiculosConfirmacionEnCurso[id] === true) {

        return resultadoRuta(
            "NO_PROCESADA",
            plan,
            {
                codigo: "EN_CURSO",
                mensaje:
                    "Ya hay una confirmación en curso para esta ruta."
            }
        );
    }


    vehiculosConfirmacionEnCurso[id] = true;


    try {

        /*
         * 1. Estado de confirmación y validación de contenido con
         * los validadores de B3 (sin exigir aún el guardado).
         */
        const estado =
            estadoConfirmacionParaBloqueo(plan);


        if (estado === "CONFIRMADA") {

            return resultadoRuta(
                "YA_CONFIRMADA",
                plan,
                {
                    codigo: "CONFIRMADA",
                    mensaje: "La ruta ya estaba confirmada.",
                    nota: "ya estaba confirmada",
                    confirmadaEn:
                        plan.confirmacion && plan.confirmacion.confirmadaEn
                            ? String(plan.confirmacion.confirmadaEn)
                            : ""
                }
            );
        }


        if (estado === "INVALIDA") {

            return resultadoRuta(
                "BLOQUEADA",
                plan,
                {
                    codigo: "CONFIRMACION_INVALIDA",
                    mensaje:
                        motivoBloqueoModificacionPlan(plan)
                }
            );
        }


        let validacion =
            validarContenidoPlanParaConfirmar(
                plan,
                { avisos: obtenerTodosAvisos() }
            );


        if (!validacion.ok) {

            return resultadoRuta(
                "BLOQUEADA",
                plan,
                {
                    codigo: validacion.codigo,
                    mensaje: validacion.errores.length > 0
                        ? validacion.errores[0].motivo
                        : "La ruta no supera la validación previa.",
                    validacion: validacion
                }
            );
        }


        /*
         * Token antes de tocar nada: sin autorización no se emite
         * ninguna petición (D-9).
         */
        const token =
            obtenerTokenConfirmacionRutas();


        if (token === "") {

            return resultadoRuta(
                "NO_PROCESADA",
                plan,
                {
                    codigo: "SIN_TOKEN",
                    mensaje: TEXTO_TOKEN_CONFIRMACION_FALTANTE
                }
            );
        }


        /*
         * 3. D-4 · guardado previo y espera de la respuesta.
         */
        if (plan.modificado === true) {

            const contenidoAntes =
                capturarContenidoPlanificacion(
                    plan
                );


            let guardado = null;


            try {

                guardado =
                    await guardarPlanificacionVehiculo(
                        id,
                        {
                            automatico: false,
                            porConfirmacion: true
                        }
                    );

            } catch (error) {

                return resultadoRuta(
                    "NO_PROCESADA",
                    plan,
                    {
                        codigo: "GUARDADO_ERROR",
                        mensaje:
                            "No se ha podido guardar la planificación: " +
                            (error && error.message
                                ? error.message
                                : "error desconocido") +
                            ". No se ha confirmado la ruta."
                    }
                );
            }


            if (!guardado || guardado.ok !== true) {

                return resultadoRuta(
                    "NO_PROCESADA",
                    plan,
                    {
                        codigo: "GUARDADO_FALLIDO",
                        mensaje:
                            "No se ha podido guardar la planificación" +
                            (guardado && guardado.error
                                ? ": " + guardado.error
                                : "") +
                            ". No se ha confirmado la ruta."
                    }
                );
            }


            /*
             * 5. El contenido no puede haber cambiado mientras se
             * guardaba: si cambió, esta confirmación ya no vale.
             */
            const comparacion =
                compararContenidoPlanificacion(
                    contenidoAntes,
                    plan
                );


            if (
                comparacion.paradasCambiadas ||
                comparacion.rutaCambiada ||
                comparacion.horaCambiada
            ) {

                return resultadoRuta(
                    "NO_PROCESADA",
                    plan,
                    {
                        codigo: "CONTENIDO_CAMBIADO",
                        mensaje:
                            "La planificación cambió durante el " +
                            "guardado. No se ha confirmado: vuelve a " +
                            "intentar la confirmación."
                    }
                );
            }
        }


        /*
         * 5b. Revalidación tras el guardado y comprobación de que
         * la ruta sigue sin confirmar.
         */
        validacion =
            validarPlanParaConfirmar(
                plan,
                { avisos: obtenerTodosAvisos() }
            );


        if (!validacion.ok) {

            return resultadoRuta(
                "BLOQUEADA",
                plan,
                {
                    codigo: validacion.codigo,
                    mensaje: validacion.errores.length > 0
                        ? validacion.errores[0].motivo
                        : "La ruta ya no supera la validación.",
                    validacion: validacion
                }
            );
        }


        if (estadoConfirmacionParaBloqueo(plan) !== "SIN_CONFIRMAR") {

            return resultadoRuta(
                "BLOQUEADA",
                plan,
                {
                    codigo: "CONFIRMACION_EN_CURSO",
                    mensaje:
                        "La ruta cambió de estado de confirmación " +
                        "durante el proceso. No se ha confirmado."
                }
            );
        }


        /*
         * 6-7. Hash de B3 y petición con el contrato exacto.
         */
        let payload = null;


        try {

            payload =
                construirPayloadPlanificacion(
                    plan
                );

        } catch (error) {

            return resultadoRuta(
                "NO_PROCESADA",
                plan,
                {
                    codigo: "PAYLOAD",
                    mensaje:
                        (error && error.message
                            ? error.message
                            : "No se pudo preparar la petición") +
                        ". No se ha confirmado la ruta."
                }
            );
        }


        const paradasHash =
            calcularHashParadasPlanificacion(
                payload.paradas
            );


        const respuesta =
            await API.confirmarPlanificacion({
                token: token,
                fecha: payload.fecha,
                vehiculo_id: payload.vehiculo_id,
                ruta_id: payload.ruta_id,
                horaSalida: payload.horaSalida,
                paradas: payload.paradas,
                paradas_hash: paradasHash,
                usuario: obtenerUsuarioConfirmacionRutas()
            });


        /*
         * 8. Solo el éxito del backend actualiza el modelo.
         */
        if (respuesta && respuesta.ok === true) {

            const modelo =
                aplicarConfirmacionBackendPlan(
                    plan,
                    respuesta
                );


            return resultadoRuta(
                "CONFIRMADA",
                plan,
                {
                    codigo: "CONFIRMADA",
                    mensaje: "Ruta confirmada.",
                    confirmadaEn:
                        modelo && modelo.confirmadaEn
                            ? modelo.confirmadaEn
                            : "",
                    nota:
                        respuesta.repetida === true
                            ? "ya estaba confirmada con el mismo contenido"
                            : ""
                }
            );
        }


        /*
         * 9. Resultado incierto: se consulta el estado real.
         */
        if (esResultadoInciertoConfirmacion(respuesta)) {

            const verificacion =
                await verificarConfirmacionEnServidor(
                    plan,
                    paradasHash
                );


            if (verificacion.estado === "CONFIRMADA") {

                return resultadoRuta(
                    "CONFIRMADA",
                    plan,
                    {
                        codigo: "CONFIRMADA_VERIFICADA",
                        mensaje:
                            "La confirmación se ha verificado en el servidor.",
                        confirmadaEn:
                            plan.confirmacion && plan.confirmacion.confirmadaEn
                                ? plan.confirmacion.confirmadaEn
                                : "",
                        nota: "verificada tras un resultado incierto"
                    }
                );
            }


            if (verificacion.estado === "CONFLICTO") {

                return resultadoRuta(
                    "BLOQUEADA",
                    plan,
                    {
                        codigo: "CONFLICTO",
                        mensaje: verificacion.motivo
                    }
                );
            }


            if (verificacion.estado === "NO_CONFIRMADA") {

                return resultadoRuta(
                    "INCIERTA",
                    plan,
                    {
                        codigo: "RESULTADO_DESCONOCIDO",
                        mensaje:
                            "El servidor no registra la confirmación. " +
                            "No se ha confirmado la ruta: puedes " +
                            "reintentarlo."
                    }
                );
            }


            return resultadoRuta(
                "INCIERTA",
                plan,
                {
                    codigo: "SIN_VERIFICAR",
                    mensaje:
                        "No se ha podido verificar el resultado en el " +
                        "servidor. La ruta NO se marca como confirmada: " +
                        "actualiza las confirmaciones antes de reintentar."
                }
            );
        }


        /*
         * 10. Rechazo o conflicto del backend: se conservan los
         * datos y se muestra el motivo.
         */
        const codigoRespuesta =
            respuesta && typeof respuesta.codigo === "string"
                ? respuesta.codigo
                : "RECHAZADA";


        const mensajeRespuesta =
            respuesta && respuesta.error
                ? respuesta.error
                : "El servidor ha rechazado la confirmación.";


        if (codigoRespuesta === "CONFLICTO") {

            return resultadoRuta(
                "BLOQUEADA",
                plan,
                {
                    codigo: "CONFLICTO",
                    mensaje: mensajeRespuesta
                }
            );
        }


        if (codigoRespuesta === "SIN_TOKEN_CLIENTE") {

            return resultadoRuta(
                "NO_PROCESADA",
                plan,
                {
                    codigo: "SIN_TOKEN",
                    mensaje: TEXTO_TOKEN_CONFIRMACION_FALTANTE
                }
            );
        }


        return resultadoRuta(
            "RECHAZADA",
            plan,
            {
                codigo: codigoRespuesta,
                mensaje: mensajeRespuesta
            }
        );

    } finally {

        delete vehiculosConfirmacionEnCurso[id];
    }
}


/*
 * Procesa varias rutas, una detrás de otra y de forma
 * independiente. Una ruta bloqueada no detiene las siguientes.
 */
async function ejecutarConfirmacionRutas(vehiculoIds, fecha) {

    const resultado = {
        fecha:
            normalizarFechaConfirmacionPlan(fecha) ||
            normalizarFechaConfirmacionPlan(fechaServidor),
        confirmadas: [],
        bloqueadas: [],
        noProcesadas: []
    };


    if (confirmacionRutasEnCurso) {

        return resultado;
    }


    confirmacionRutasEnCurso = true;

    actualizarBotonConfirmarRutas();


    const lista =
        Array.isArray(vehiculoIds)
            ? vehiculoIds.slice()
            : [];


    try {

        for (let i = 0; i < lista.length; i++) {

            const item =
                await confirmarRutaPlanificacion(
                    lista[i]
                );


            if (item.estado === "CONFIRMADA" || item.estado === "YA_CONFIRMADA") {

                resultado.confirmadas.push(item);

            } else if (
                item.estado === "BLOQUEADA" ||
                item.estado === "CONFLICTO"
            ) {

                resultado.bloqueadas.push(item);

            } else {

                resultado.noProcesadas.push(item);
            }


            /*
             * Sin token no tiene sentido seguir: el resto queda
             * como no procesado y explícitamente sin intentar.
             */
            if (item.codigo === "SIN_TOKEN") {

                for (let j = i + 1; j < lista.length; j++) {

                    resultado.noProcesadas.push(
                        resultadoRuta(
                            "NO_PROCESADA",
                            planificacionDia[String(lista[j])] || null,
                            {
                                vehiculoId: String(lista[j]),
                                codigo: "NO_INTENTADO",
                                mensaje:
                                    "No se ha intentado: falta el token " +
                                    "de confirmación."
                            }
                        )
                    );
                }


                break;
            }
        }

    } finally {

        confirmacionRutasEnCurso = false;

        actualizarBotonConfirmarRutas();
    }


    /*
     * Solo se declaran confirmadas las que el backend (o su
     * verificación posterior) ha aceptado.
     */
    return resultado;
}


/*
 * Entrada del botón «Confirmar rutas».
 *
 * 1. analiza todas las rutas de la fecha;
 * 2. muestra el resumen con bloqueos y avisos afectados;
 * 3. pide confirmación explícita de las rutas elegibles;
 * 4. confirma cada una de forma independiente;
 * 5. muestra el resultado (confirmadas / bloqueadas / no
 *    procesadas).
 */
async function abrirConfirmacionRutas() {

    if (confirmacionRutasEnCurso) {

        return {
            ok: false,
            motivo: "EN_CURSO",
            mensaje:
                "Ya hay una confirmación de rutas en curso."
        };
    }


    let analisis =
        analizarConfirmacionDia();


    if (analisis.rutas.length === 0) {

        await mostrarDialogoAvisoConfirmacionRutas(
            "Confirmar rutas",
            "No hay ninguna ruta cargada para la fecha " +
                (analisis.fecha || "seleccionada") +
                ". Carga la planificación del día antes de confirmar."
        );


        return {
            ok: false,
            motivo: "SIN_RUTAS"
        };
    }


    let accion =
        await mostrarDialogoResumenConfirmacionRutas(
            analisis
        );


    while (accion === "reintentar") {

        analisis =
            analizarConfirmacionDia();

        accion =
            await mostrarDialogoResumenConfirmacionRutas(
                analisis
            );
    }


    if (accion !== "confirmar") {

        actualizarBotonConfirmarRutas();


        return {
            ok: false,
            motivo: "CANCELADO"
        };
    }


    const elegibles =
        analisis.rutas.filter(
            function(ruta) {
                return ruta.elegible;
            }
        );


    if (elegibles.length === 0) {

        await mostrarDialogoAvisoConfirmacionRutas(
            "No se puede confirmar",
            "Ninguna ruta de esta fecha se puede confirmar. " +
                "Corrige los bloqueos indicados y vuelve a intentarlo."
        );


        return {
            ok: false,
            motivo: "SIN_ELEGIBLES"
        };
    }


    const confirmado =
        await mostrarDialogoConfirmacionFinalRutas(
            elegibles,
            analisis.fecha
        );


    if (!confirmado) {

        return {
            ok: false,
            motivo: "CANCELADO"
        };
    }


    const resultado =
        await ejecutarConfirmacionRutas(
            elegibles.map(
                function(ruta) {
                    return ruta.vehiculoId;
                }
            ),
            analisis.fecha
        );


    ultimoResultadoConfirmacionRutas =
        resultado;


    await mostrarDialogoResultadoConfirmacionRutas(
        resultado,
        analisis.fecha
    );


    return {
        ok: true,
        resultado: resultado
    };
}


if (typeof window !== "undefined") {

    window.abrirConfirmacionRutas =
        abrirConfirmacionRutas;

    window.actualizarBotonConfirmarRutas =
        actualizarBotonConfirmarRutas;

    window.analizarConfirmacionDia =
        analizarConfirmacionDia;

    window.resumirConfirmacionDia =
        resumirConfirmacionDia;

    window.confirmarRutaPlanificacion =
        confirmarRutaPlanificacion;

    window.ejecutarConfirmacionRutas =
        ejecutarConfirmacionRutas;

    window.establecerTokenConfirmacionSesion =
        establecerTokenConfirmacionSesion;
}


/* ============================================================
   BLOQUE B6 · DESCONFIRMACIÓN EXPLÍCITA DE RUTAS
   ------------------------------------------------------------
   Única vía para volver a editar una ruta confirmada (spec 9.1).

   Reglas:
   - solo con acción explícita del usuario (nunca automática);
   - solo la combinación fecha + vehículo indicada;
   - motivo obligatorio;
   - token compartido de la sesión (D-9);
   - el modelo local cambia SOLO cuando el backend confirma el
     resultado (o lo verifica tras un resultado incierto);
   - no se borra el histórico: la fila conserva fecha, autor,
     ruta, hora y hash de la confirmación y añade fecha, usuario
     y motivo de la desconfirmación;
   - mientras no se verifica, la ruta sigue confirmada y, por
     tanto, B4 mantiene el contenido bloqueado.
============================================================ */

let desconfirmacionRutasEnCurso = false;

const vehiculosDesconfirmacionEnCurso = {};

let ultimoResultadoDesconfirmacionRuta = null;

const TEXTO_MOTIVO_DESCONFIRMACION_FALTANTE =
    "El motivo de la desconfirmación es obligatorio: escribe por " +
    "qué se desconfirma la ruta.";


function resultadoDesconfirmacion(estado, plan, extra) {

    return Object.assign(
        {
            estado: estado,
            vehiculoId:
                plan && plan.vehiculoId !== undefined
                    ? String(plan.vehiculoId)
                    : "",
            fecha:
                plan
                    ? normalizarFechaConfirmacionPlan(plan.fecha)
                    : "",
            codigo: "",
            mensaje: "",
            motivo: "",
            desconfirmadaEn: ""
        },
        extra || {}
    );
}


/*
 * ¿Se puede desconfirmar esta ruta? Solo si tiene una
 * confirmación activa (válida o inválida). Devuelve "" cuando se
 * puede y el motivo cuando no.
 */
function motivoNoDesconfirmablePlan(plan) {

    if (!plan) {

        return "No existe la planificación de este vehículo.";
    }


    const estado =
        estadoConfirmacionParaBloqueo(plan);


    if (estado === "CONFIRMADA" || estado === "INVALIDA") {

        return "";
    }


    return (
        "La ruta no está confirmada: no hay nada que desconfirmar."
    );
}


function planDesconfirmable(plan) {

    return motivoNoDesconfirmablePlan(plan) === "";
}


function textoMotivoDesconfirmacion(valor) {

    if (typeof valor !== "string") {

        return "";
    }


    return valor.trim();
}


/*
 * Aplica al modelo la desconfirmación aceptada por el backend.
 *
 * Conserva el histórico de la confirmación (fecha, autor, ruta,
 * hora, hash y total de paradas) y añade fecha, usuario y motivo
 * de la desconfirmación: el registro no se borra, cambia de
 * estado a "NO".
 */
function aplicarDesconfirmacionBackendPlan(plan, respuesta) {

    if (!plan || !respuesta || typeof respuesta !== "object") {

        return plan ? plan.confirmacion || null : null;
    }


    const confirmacionPrevia =
        plan.confirmacion &&
        typeof plan.confirmacion === "object"
            ? plan.confirmacion
            : null;


    const fila = {
        fecha: respuesta.fecha,
        vehiculo_id: respuesta.vehiculo_id,
        estado: "NO",
        confirmada_en:
            respuesta.confirmada_en !== undefined &&
            respuesta.confirmada_en !== ""
                ? respuesta.confirmada_en
                : confirmacionPrevia
                    ? confirmacionPrevia.confirmadaEn
                    : "",
        confirmada_por:
            respuesta.confirmada_por !== undefined
                ? respuesta.confirmada_por
                : confirmacionPrevia
                    ? confirmacionPrevia.confirmadaPor
                    : "",
        ruta_id: respuesta.ruta_id,
        hora_salida: respuesta.hora_salida,
        paradas_hash: respuesta.paradas_hash,
        paradas_total: respuesta.paradas_total,
        desconfirmada_en: respuesta.desconfirmada_en,
        desconfirmada_por: respuesta.desconfirmada_por,
        motivo: respuesta.motivo
    };


    const normalizada =
        normalizarConfirmacionRecibida(
            fila
        );


    if (!normalizada) {

        return confirmacionPrevia;
    }


    plan.confirmacion =
        construirConfirmacionPlan(
            plan,
            normalizada,
            calcularHashPlan(plan)
        );


    plan.confirmacion.ciclo =
        Number.isFinite(Number(respuesta.ciclo))
            ? Number(respuesta.ciclo)
            : plan.confirmacion.ciclo;


    plan.confirmacion.eventoId =
        typeof respuesta.evento_id === "string" &&
        respuesta.evento_id !== ""
            ? respuesta.evento_id
            : plan.confirmacion.eventoId;


    plan.confirmacion.confirmacionIdRef =
        typeof respuesta.confirmacion_id_ref === "string"
            ? respuesta.confirmacion_id_ref
            : plan.confirmacion.confirmacionIdRef;


    plan.confirmacion.origenEstado = "HISTORIAL";


    return plan.confirmacion;
}


/*
 * Tras un resultado incierto (timeout, red, respuesta inválida) no
 * se supone nada: se consulta el estado real y solo se actualiza
 * el modelo si el servidor confirma que la fila pasó a "NO".
 */
async function verificarDesconfirmacionEnServidor(plan) {

    let consulta = null;


    try {

        /*
         * B6.1 · se consulta la fecha CONCRETA del plan (no solo la
         * del servidor), también tras un resultado incierto.
         */
        consulta =
            await API.obtenerConfirmaciones(
                plan.fecha
            );

    } catch (error) {

        return {
            estado: "SIN_VERIFICAR",
            error:
                error && error.message
                    ? error.message
                    : "Error consultando las confirmaciones"
        };
    }


    if (!consulta || consulta.ok !== true) {

        return {
            estado: "SIN_VERIFICAR",
            error:
                consulta && consulta.error
                    ? consulta.error
                    : "El servidor no ha devuelto las confirmaciones"
        };
    }


    /*
     * B6.1 · la selección usa la política única (historial primero),
     * la misma que el backend.
     */
    const encontrada =
        seleccionarConfirmacionVigente(
            consulta.confirmaciones,
            plan.fecha,
            plan.vehiculoId
        );


    if (!encontrada) {

        return { estado: "SIN_VERIFICAR" };
    }


    if (encontrada.estado === "SI") {

        return { estado: "SIGUE_CONFIRMADA" };
    }


    plan.confirmacion =
        construirConfirmacionPlan(
            plan,
            encontrada,
            calcularHashPlan(plan)
        );


    return {
        estado: "DESCONFIRMADA",
        confirmacion: plan.confirmacion
    };
}


/*
 * Desconfirma UNA ruta (fecha + vehículo) de forma explícita.
 *
 * Devuelve siempre un resultado estructurado. Nunca borra el
 * histórico, nunca cambia paradas y nunca modifica el modelo si
 * el backend no confirma el resultado.
 */
async function desconfirmarRutaPlanificacion(vehiculoId, motivo) {

    const id =
        String(vehiculoId);

    const plan =
        planificacionDia[id];


    if (!plan) {

        return resultadoDesconfirmacion(
            "NO_PROCESADA",
            null,
            {
                vehiculoId: id,
                codigo: "SIN_PLAN",
                mensaje: "No existe la planificación de este vehículo."
            }
        );
    }


    if (
        vehiculosDesconfirmacionEnCurso[id] === true ||
        vehiculosConfirmacionEnCurso[id] === true
    ) {

        return resultadoDesconfirmacion(
            "NO_PROCESADA",
            plan,
            {
                codigo: "EN_CURSO",
                mensaje:
                    "Ya hay una operación de confirmación en curso " +
                    "para esta ruta."
            }
        );
    }


    /*
     * 2. Solo se desconfirma lo que está confirmado.
     */
    const motivoNoDesconfirmable =
        motivoNoDesconfirmablePlan(plan);


    if (motivoNoDesconfirmable !== "") {

        return resultadoDesconfirmacion(
            "NO_CONFIRMADA",
            plan,
            {
                codigo: "NO_CONFIRMADA",
                mensaje: motivoNoDesconfirmable
            }
        );
    }


    /*
     * 5. El motivo es obligatorio y no puede quedar vacío.
     */
    const motivoLimpio =
        textoMotivoDesconfirmacion(
            motivo
        );


    if (motivoLimpio === "") {

        return resultadoDesconfirmacion(
            "NO_PROCESADA",
            plan,
            {
                codigo: "MOTIVO_REQUERIDO",
                mensaje: TEXTO_MOTIVO_DESCONFIRMACION_FALTANTE
            }
        );
    }


    /*
     * 6. Token compartido (mismo mecanismo que B2/B5).
     */
    const token =
        obtenerTokenConfirmacionRutas();


    if (token === "") {

        return resultadoDesconfirmacion(
            "NO_PROCESADA",
            plan,
            {
                codigo: "SIN_TOKEN",
                motivo: motivoLimpio,
                mensaje:
                    "Falta el token compartido: no se ha enviado " +
                    "ninguna petición. Introduce el token de esta " +
                    "sesión para poder desconfirmar."
            }
        );
    }


    vehiculosDesconfirmacionEnCurso[id] = true;


    try {

        const fecha =
            normalizarFechaConfirmacionPlan(
                plan.fecha
            );


        /*
         * 7. Petición con el contrato del backend:
         *    accion, token, fecha, vehiculo_id, desconfirmar,
         *    motivo y usuario. Nada más (el backend rechaza
         *    campos extra).
         */
        const respuesta =
            await API.desconfirmarPlanificacion({
                token: token,
                fecha: fecha,
                vehiculo_id: id,
                desconfirmar: true,
                motivo: motivoLimpio,
                usuario: obtenerUsuarioConfirmacionRutas()
            });


        /*
         * 8. Solo el éxito del backend cambia el estado local, y
         * despúes de haber recibido su respuesta.
         */
        if (
            respuesta &&
            respuesta.ok === true &&
            respuesta.desconfirmada === true
        ) {

            const modelo =
                aplicarDesconfirmacionBackendPlan(
                    plan,
                    respuesta
                );


            return resultadoDesconfirmacion(
                "DESCONFIRMADA",
                plan,
                {
                    codigo: "DESCONFIRMADA",
                    motivo: motivoLimpio,
                    mensaje: "Ruta desconfirmada.",
                    desconfirmadaEn:
                        modelo && modelo.desconfirmadaEn
                            ? modelo.desconfirmadaEn
                            : ""
                }
            );
        }


        /*
         * Resultado incierto: se consulta el estado antes de
         * tocar el modelo.
         */
        if (esResultadoInciertoConfirmacion(respuesta)) {

            const verificacion =
                await verificarDesconfirmacionEnServidor(
                    plan
                );


            if (verificacion.estado === "DESCONFIRMADA") {

                return resultadoDesconfirmacion(
                    "DESCONFIRMADA",
                    plan,
                    {
                        codigo: "DESCONFIRMADA_VERIFICADA",
                        motivo: motivoLimpio,
                        mensaje:
                            "La desconfirmación se ha verificado en " +
                            "el servidor.",
                        desconfirmadaEn:
                            plan.confirmacion &&
                            plan.confirmacion.desconfirmadaEn
                                ? plan.confirmacion.desconfirmadaEn
                                : ""
                    }
                );
            }


            if (verificacion.estado === "SIGUE_CONFIRMADA") {

                return resultadoDesconfirmacion(
                    "SIGUE_CONFIRMADA",
                    plan,
                    {
                        codigo: "DESCONFIRMACION_NO_APLICADA",
                        motivo: motivoLimpio,
                        mensaje:
                            "El servidor sigue registrando la ruta " +
                            "como confirmada: no se ha desconfirmado. " +
                            "Puedes volver a intentarlo."
                    }
                );
            }


            /*
             * 9. Sin verificar: estado seguro. La ruta sigue
             * tomada como confirmada (bloqueada para edición) y
             * NO se da la operación por hecha.
             */
            return resultadoDesconfirmacion(
                "SIN_VERIFICAR",
                plan,
                {
                    codigo: "SIN_VERIFICAR",
                    motivo: motivoLimpio,
                    mensaje:
                        "No se ha podido verificar si el servidor ha " +
                        "desconfirmado la ruta. La ruta sigue contando " +
                        "como confirmada: actualiza las confirmaciones " +
                        "antes de editar o reintentar."
                }
            );
        }


        const codigoRespuesta =
            respuesta && typeof respuesta.codigo === "string"
                ? respuesta.codigo
                : "RECHAZADA";


        const mensajeRespuesta =
            respuesta && respuesta.error
                ? respuesta.error
                : "El servidor ha rechazado la desconfirmación.";


        if (codigoRespuesta === "SIN_CONFIRMACION") {

            return resultadoDesconfirmacion(
                "NO_CONFIRMADA",
                plan,
                {
                    codigo: "SIN_CONFIRMACION",
                    motivo: motivoLimpio,
                    mensaje: mensajeRespuesta
                }
            );
        }


        if (codigoRespuesta === "SIN_TOKEN_CLIENTE") {

            return resultadoDesconfirmacion(
                "NO_PROCESADA",
                plan,
                {
                    codigo: "SIN_TOKEN",
                    motivo: motivoLimpio,
                    mensaje: mensajeRespuesta
                }
            );
        }


        return resultadoDesconfirmacion(
            "RECHAZADA",
            plan,
            {
                codigo: codigoRespuesta,
                motivo: motivoLimpio,
                mensaje: mensajeRespuesta
            }
        );

    } finally {

        delete vehiculosDesconfirmacionEnCurso[id];
    }
}


/*
 * B6.1 · texto del último acontecimiento del historial que el
 * modelo conoce (el backend devuelve el estado vigente).
 */
function textoUltimoEventoConfirmacion(plan) {

    const confirmacion =
        plan && plan.confirmacion && typeof plan.confirmacion === "object"
            ? plan.confirmacion
            : null;


    if (!confirmacion) {
        return "";
    }


    const estado =
        estadoConfirmacionParaBloqueo(plan);


    if (
        estado === "CONFIRMADA" ||
        estado === "INVALIDA"
    ) {

        return confirmacion.confirmadaEn
            ? "CONFIRMA · " + confirmacion.confirmadaEn
            : "CONFIRMA";
    }


    if (confirmacion.desconfirmadaEn) {

        return "DESCONFIRMA · " + confirmacion.desconfirmadaEn;
    }


    return "Sin acontecimientos";
}


/*
 * Bloque de la ruta confirmada: estado, fecha y hora de
 * confirmación y la acción explícita de desconfirmar. La acción
 * solo existe para rutas con confirmación activa (spec 10.4) y su
 * etiqueta la distingue de editar o borrar.
 */
function crearBloqueConfirmacionPlan(plan) {

    if (
        !plan ||
        !plan.confirmacion ||
        typeof plan.confirmacion !== "object"
    ) {

        return "";
    }


    const confirmacion =
        plan.confirmacion;

    const estado =
        estadoConfirmacionParaBloqueo(plan);

    const desconfirmable =
        motivoNoDesconfirmablePlan(plan) === "";

    const vehiculoId =
        escaparHTML(
            String(
                plan.vehiculoId
            )
        );


    const datos = [];


    if (confirmacion.ciclo > 0) {

        datos.push(
            "<div><span>Ciclo</span><strong>" +
            escaparHTML(String(confirmacion.ciclo)) +
            "</strong></div>"
        );
    }


    const ultimoAcontecimiento =
        textoUltimoEventoConfirmacion(plan);


    if (ultimoAcontecimiento !== "") {

        datos.push(
            "<div><span>Último acontecimiento</span><strong>" +
            escaparHTML(ultimoAcontecimiento) +
            "</strong></div>"
        );
    }


    if (confirmacion.confirmadaEn) {

        datos.push(
            "<div><span>Confirmada el</span><strong>" +
            escaparHTML(String(confirmacion.confirmadaEn)) +
            "</strong></div>"
        );
    }


    if (confirmacion.confirmadaPor) {

        datos.push(
            "<div><span>Por</span><strong>" +
            escaparHTML(String(confirmacion.confirmadaPor)) +
            "</strong></div>"
        );
    }


    if (confirmacion.desconfirmadaEn) {

        datos.push(
            "<div><span>Última desconfirmación</span><strong>" +
            escaparHTML(String(confirmacion.desconfirmadaEn)) +
            "</strong></div>"
        );
    }


    if (confirmacion.motivo) {

        datos.push(
            "<div><span>Motivo</span><strong>" +
            escaparHTML(String(confirmacion.motivo)) +
            "</strong></div>"
        );
    }


        const nota = desconfirmable ? "El contenido no se puede modificar mientras la ruta " + "sigue confirmada. Para editarla, desconfírmala." : "La ruta no está confirmada: su contenido se puede " + "editar y confirmar de nuevo.";


    /*
     * B7.4 · acceso al historial del vehículo. Se envía la fecha y
     * el identificador reales del plan mostrado; el botón nunca
     * inventa datos: si faltan, la vista Historial avisa.
     */
    const vehiculoHistorial =
        plan.vehiculoId === undefined || plan.vehiculoId === null
            ? ""
            : String(plan.vehiculoId).trim();

    const fechaHistorial =
        normalizarFechaConfirmacionPlan(plan.fecha) ||
        normalizarFechaConfirmacionPlan(confirmacion.fecha);


    const enlaceHistorial = `
                            <button
                                type="button"
                                class="boton-secundario boton-historial-vehiculo"
                                data-accion="ver-historial"
                                data-fecha="${escaparHTML(fechaHistorial)}"
                                data-vehiculo-id="${escaparHTML(vehiculoHistorial)}"
                                onclick="verHistorialVehiculoPlan(this)"
                                title="Consultar el historial de confirmaciones y desconfirmaciones de este vehículo"
                            >
                                Ver historial
                            </button>
    `;


    const boton = desconfirmable
        ? `
                            <button
                                type="button"
                                class="boton-secundario"
                                data-accion="desconfirmar"
                                data-vehiculo-id="${vehiculoId}"
                                onclick="solicitarDesconfirmacionRuta('${vehiculoId}')"
                                title="Desconfirmar esta ruta para poder editarla"
                            >
                                Desconfirmar ruta
                            </button>
        `
        : "";


    return `

                    <div
                        class="plan-bloque bloque-confirmacion-plan"
                        data-estado-confirmacion="${escaparHTML(estado)}"
                    >

                        <div class="titulo-bloque-plan">
                            <span>
                                CONFIRMACIÓN DE LA RUTA
                            </span>
                        </div>

                        <div class="datos-vehiculo-plan">

                            <div>
                                <span>Estado</span>
                                <strong>
                                    ${escaparHTML(
                                        textoEstadoConfirmacionRuta(
                                            plan
                                        )
                                    )}
                                </strong>
                            </div>

                            ${datos.join("")}

                        </div>

                        <p
                            class="ayuda-plan-confirmacion"
                            style="margin:8px 0 10px 0;line-height:1.45;opacity:0.85;"
                        >
                            ${escaparHTML(nota)}
                        </p>

                        <div class="acciones-bloque-confirmacion">

                            ${boton}

                            ${enlaceHistorial}

                        </div>

                    </div>

    `;
}


/*
 * B7.4 · abre la sección Historial con la fecha y el vehículo del
 * plan mostrado. Solo lectura: delega en la vista Historial y, si
 * no está disponible, avisa sin navegar.
 */
function verHistorialVehiculoPlan(boton) {

    const elemento =
        boton && typeof boton.getAttribute === "function"
            ? boton
            : null;


    const fecha =
        elemento
            ? String(
                elemento.getAttribute("data-fecha") || ""
            ).trim()
            : "";

    const vehiculoId =
        elemento
            ? String(
                elemento.getAttribute("data-vehiculo-id") || ""
            ).trim()
            : "";


    const historial =
        typeof HistorialRutas !== "undefined" && HistorialRutas
            ? HistorialRutas
            : (
                typeof window !== "undefined" &&
                window.HistorialRutas
                    ? window.HistorialRutas
                    : null
            );


    if (
        !historial ||
        typeof historial.abrirDesdeVehiculo !== "function"
    ) {

        if (typeof mostrarNotificacionAviso === "function") {

            mostrarNotificacionAviso(
                "error",
                "El historial no está disponible en este momento."
            );
        }


        return false;
    }


    return historial.abrirDesdeVehiculo(fecha, vehiculoId);
}


/*
 * Diálogo 1 · información de la ruta que se va a desconfirmar.
 * Resuelve "continuar" o "cerrar".
 */
function mostrarDialogoDesconfirmacionRuta(plan) {

    return new Promise(
        function(resolve) {

            let terminado = false;


            function terminar(valor) {

                if (terminado) {
                    return;
                }


                terminado = true;

                marco.cerrar();

                resolve(valor);
            }


            const marco =
                crearMarcoDialogoConfirmacion(
                    "Desconfirmar ruta",
                    "Vehículo " +
                        (plan.vehiculoId !== undefined
                            ? String(plan.vehiculoId)
                            : "") +
                        " · fecha " +
                        (normalizarFechaConfirmacionPlan(plan.fecha) ||
                            "sin fecha") +
                        (
                            obtenerNombreVehiculo
                                ? " · " + obtenerNombreVehiculo(plan.vehiculoId)
                                : ""
                        ),
                    function() {

                        if (desconfirmacionRutasEnCurso) {
                            return;
                        }


                        terminar("cerrar");
                    }
                );


            if (!marco) {

                resolve("cerrar");

                return;
            }


            const confirmacion =
                plan.confirmacion || {};


            const filas = [

                "Estado actual: " +
                    textoEstadoConfirmacionRuta(plan),

                "Fecha: " +
                    (confirmacion.fecha ||
                        normalizarFechaConfirmacionPlan(plan.fecha) ||
                        "sin fecha"),

                "Vehículo: " +
                    String(plan.vehiculoId)
            ];


            if (confirmacion.confirmadaEn) {

                filas.push(
                    "Confirmada el " +
                    confirmacion.confirmadaEn +
                    (
                        confirmacion.confirmadaPor
                            ? " por " + confirmacion.confirmadaPor
                            : ""
                    )
                );
            }


            if (confirmacion.rutaId || plan.rutaActiva) {

                filas.push(
                    "Ruta: " +
                    String(
                        confirmacion.rutaId ||
                        plan.rutaActiva
                    )
                );
            }


            if (confirmacion.horaSalida) {

                filas.push(
                    "Hora de salida confirmada: " +
                    String(confirmacion.horaSalida)
                );
            }


            filas.push(
                "Paradas confirmadas: " +
                String(
                    confirmacion.paradasTotal ||
                    (plan.paradas || []).length
                )
            );


            marco.contenido.appendChild(
                crearListaDialogoConfirmacion(
                    filas
                )
            );


            const avisosRecogidos =
                (plan.paradas || []).filter(
                    function(parada) {

                        return String(parada.tipo).toUpperCase() ===
                            "AVISO" &&
                            String(parada.estado || "").toUpperCase() ===
                            "RECOGIDO";
                    }
                );


            if (avisosRecogidos.length > 0) {

                marco.contenido.appendChild(
                    crearBloqueTextoDialogoConfirmacion(
                        "La ruta contiene avisos ya recogidos: " +
                            avisosRecogidos.map(
                                function(parada) {
                                    return String(parada.avisoId || parada.id);
                                }
                            ).join(", ") +
                            ". Desconfirmar no cambia su estado ni los " +
                            "reasigna.",
                        "margin:0 0 12px 0;line-height:1.45;"
                    )
                );
            }


            marco.contenido.appendChild(
                crearBloqueTextoDialogoConfirmacion(
                    "Al desconfirmar, la ruta vuelve a ser editable. El " +
                        "registro de la confirmación no se borra: se " +
                        "conserva con su fecha, autor y contenido junto " +
                        "a la fecha y el motivo de la desconfirmación.",
                    "margin:0;line-height:1.45;opacity:0.85;"
                )
            );


            marco.acciones.appendChild(
                crearBotonDialogoConfirmacion(
                    "Cancelar",
                    false,
                    function() {

                        terminar("cerrar");
                    }
                )
            );


            marco.acciones.appendChild(
                crearBotonDialogoConfirmacion(
                    "Continuar",
                    true,
                    function() {

                        terminar("continuar");
                    }
                )
            );
        }
    );
}


/*
 * Diálogo 2 · motivo obligatorio. Resuelve el texto o null.
 */
function mostrarDialogoMotivoDesconfirmacion(plan) {

    return new Promise(
        function(resolve) {

            let terminado = false;


            function terminar(valor) {

                if (terminado) {
                    return;
                }


                terminado = true;

                marco.cerrar();

                resolve(valor);
            }


            const marco =
                crearMarcoDialogoConfirmacion(
                    "Motivo de la desconfirmación",
                    "Vehículo " + String(plan.vehiculoId) +
                        " · fecha " +
                        (normalizarFechaConfirmacionPlan(plan.fecha) ||
                            "sin fecha"),
                    function() {

                        if (desconfirmacionRutasEnCurso) {
                            return;
                        }


                        terminar(null);
                    }
                );


            if (!marco) {

                resolve(null);

                return;
            }


            const etiqueta =
                document.createElement("label");

            etiqueta.textContent =
                "Motivo (obligatorio)";

            etiqueta.style.cssText =
                "display:block;font-weight:600;margin:0 0 6px 0;";


            const campo =
                document.createElement("textarea");

            campo.rows = 3;

            campo.maxLength = 500;

            campo.value = plan.motivoDesconfirmacion || "";

            campo.style.cssText =
                "width:100%;box-sizing:border-box;padding:10px;" +
                "border:1px solid #c7ced4;border-radius:8px;" +
                "font:inherit;resize:vertical;";


            const error =
                crearBloqueTextoDialogoConfirmacion(
                    "",
                    "margin:6px 0 0 0;color:#b3261e;font-weight:600;display:none;"
                );


            marco.contenido.appendChild(
                etiqueta
            );

            marco.contenido.appendChild(
                campo
            );

            marco.contenido.appendChild(
                error
            );

            marco.contenido.appendChild(
                crearBloqueTextoDialogoConfirmacion(
                    "Se guardará junto a la fecha y el usuario de la " +
                        "desconfirmación. El mecanismo de " +
                        "autenticación no cambia: el usuario es informativo.",
                    "margin:10px 0 0 0;line-height:1.45;opacity:0.85;"
                )
            );


            marco.acciones.appendChild(
                crearBotonDialogoConfirmacion(
                    "Volver",
                    false,
                    function() {

                        terminar(null);
                    }
                )
            );


            const botonDesconfirmar =
                crearBotonDialogoConfirmacion(
                    "Desconfirmar ruta",
                    true,
                    function() {

                        const motivo =
                            textoMotivoDesconfirmacion(
                                campo && typeof campo.value === "string"
                                    ? campo.value
                                    : ""
                            );


                        if (motivo === "") {

                            error.textContent =
                                TEXTO_MOTIVO_DESCONFIRMACION_FALTANTE;

                            error.style.display =
                                "block";


                            if (campo && typeof campo.focus === "function") {
                                campo.focus();
                            }


                            return;
                        }


                        terminar(motivo);
                    }
                );


            marco.acciones.appendChild(
                botonDesconfirmar
            );


            if (campo && typeof campo.focus === "function") {
                campo.focus();
            }
        }
    );
}


/*
 * Diálogo 3 · resultado de la desconfirmación.
 */
function mostrarDialogoResultadoDesconfirmacionRuta(resultado, plan) {

    return new Promise(
        function(resolve) {

            let terminado = false;


            function terminar() {

                if (terminado) {
                    return;
                }


                terminado = true;

                marco.cerrar();

                resolve();
            }


            const marco =
                crearMarcoDialogoConfirmacion(
                    resultado && resultado.estado === "DESCONFIRMADA"
                        ? "Ruta desconfirmada"
                        : "Desconfirmación no completada",
                    "Vehículo " +
                        (plan && plan.vehiculoId !== undefined
                            ? String(plan.vehiculoId)
                            : String(resultado.vehiculoId || "")) +
                        " · fecha " +
                        (normalizarFechaConfirmacionPlan(
                            plan ? plan.fecha : resultado.fecha
                        ) || "sin fecha"),
                    terminar
                );


            if (!marco) {

                resolve();

                return;
            }


            marco.contenido.appendChild(
                crearBloqueTextoDialogoConfirmacion(
                    resultado.mensaje || "",
                    "margin:0 0 10px 0;line-height:1.45;font-weight:600;"
                )
            );


            const detalles = [];


            if (resultado.codigo) {
                detalles.push("Resultado: " + resultado.codigo);
            }


            if (
                resultado.estado === "DESCONFIRMADA" &&
                resultado.desconfirmadaEn
            ) {

                detalles.push(
                    "Desconfirmada el " +
                        resultado.desconfirmadaEn
                );
            }


            if (resultado.motivo) {
                detalles.push("Motivo: " + resultado.motivo);
            }


            if (resultado.estado === "DESCONFIRMADA") {

                detalles.push(
                    "La ruta se puede volver a editar, guardar y " +
                        "confirmar cuando esté lista."
                );

                detalles.push(
                    "El histórico de la confirmación se conserva."
                );

            } else {

                detalles.push(
                    "La ruta conserva el estado que tenía antes de " +
                        "esta operación."
                );
            }


            marco.contenido.appendChild(
                crearListaDialogoConfirmacion(
                    detalles
                )
            );


            marco.acciones.appendChild(
                crearBotonDialogoConfirmacion(
                    "Cerrar",
                    true,
                    terminar
                )
            );


            const cerrar =
                marco.acciones.lastChild;


            if (cerrar && typeof cerrar.focus === "function") {
                cerrar.focus();
            }
        }
    );
}


/*
 * Entrada de la acción «Desconfirmar ruta».
 */
async function solicitarDesconfirmacionRuta(vehiculoId) {

    if (desconfirmacionRutasEnCurso) {

        return {
            ok: false,
            motivo: "EN_CURSO",
            mensaje:
                "Ya hay una desconfirmación en curso."
        };
    }


    const id =
        String(vehiculoId);

    const plan =
        planificacionDia[id];


    const motivoNoDesconfirmable =
        motivoNoDesconfirmablePlan(plan);


    if (motivoNoDesconfirmable !== "") {

        await mostrarDialogoAvisoConfirmacionRutas(
            "No se puede desconfirmar",
            motivoNoDesconfirmable
        );


        return {
            ok: false,
            motivo: "NO_CONFIRMADA"
        };
    }


    const accion =
        await mostrarDialogoDesconfirmacionRuta(
            plan
        );


    if (accion !== "continuar") {

        return {
            ok: false,
            motivo: "CANCELADO"
        };
    }


    const motivo =
        await mostrarDialogoMotivoDesconfirmacion(
            plan
        );


    if (textoMotivoDesconfirmacion(motivo) === "") {

        return {
            ok: false,
            motivo: "CANCELADO"
        };
    }


    desconfirmacionRutasEnCurso = true;


    let resultado = null;


    try {

        resultado =
            await desconfirmarRutaPlanificacion(
                id,
                motivo
            );

    } finally {

        desconfirmacionRutasEnCurso = false;
    }


    ultimoResultadoDesconfirmacionRuta =
        resultado;


    if (resultado.estado === "DESCONFIRMADA") {

        actualizarBotonConfirmarRutas();


        if (typeof renderizarPlanificacion === "function") {
            renderizarPlanificacion();
        }
    }


    await mostrarDialogoResultadoDesconfirmacionRuta(
        resultado,
        plan
    );


    return {
        ok: resultado.estado === "DESCONFIRMADA",
        resultado: resultado
    };
}


if (typeof window !== "undefined") {

    window.solicitarDesconfirmacionRuta =
        solicitarDesconfirmacionRuta;

    window.desconfirmarRutaPlanificacion =
        desconfirmarRutaPlanificacion;

    window.crearBloqueConfirmacionPlan =
        crearBloqueConfirmacionPlan;

    window.motivoNoDesconfirmablePlan =
        motivoNoDesconfirmablePlan;

    window.seleccionarConfirmacionVigente =
        seleccionarConfirmacionVigente;

    window.textoUltimoEventoConfirmacion =
        textoUltimoEventoConfirmacion;
}


/*
 * FASE 3F.6.7-C4-C · descarte diferenciado.
 */
window.evaluarDescarteBloqueo =
    evaluarDescarteBloqueo;

window.confirmarDescarteBorrado =
    confirmarDescarteBorrado;

window.mostrarDialogoDescarteBorrado =
    mostrarDialogoDescarteBorrado;

window.cerrarDialogoDescarteBorrado =
    cerrarDialogoDescarteBorrado;

/*
 * FASE 3F.6.7-C4-B · persistencia y recuperación del bloqueo.
 */
window.recuperarMarcasBorradoAlIniciar =
    recuperarMarcasBorradoAlIniciar;

window.descartarBloqueoGlobalMarcas =
    descartarBloqueoGlobalMarcas;

window.recuperarAutosavePendiente =
    recuperarAutosavePendiente;

window.cancelarEsperasAutosave =
    cancelarEsperasAutosave;

window.reiniciarRecuperacionVehiculo =
    reiniciarRecuperacionVehiculo;

window.MAX_INTENTOS_AUTOSAVE =
    MAX_INTENTOS_AUTOSAVE;

window.RETRASOS_REINTENTO_AUTOSAVE_MS =
    RETRASOS_REINTENTO_AUTOSAVE_MS.slice();

window.inicializarPlanificacion =
    inicializarPlanificacion;

window.renderizarPlanificacion =
    renderizarPlanificacion;

window.renderizarAvisosPendientes =
    renderizarAvisosPendientes;

window.obtenerAvisosPendientes =
    obtenerAvisosPendientes;

window.obtenerTodosAvisos =
    obtenerTodosAvisos;

window.obtenerAvisosFiltrados =
    obtenerAvisosFiltrados;

window.filtrarAvisosPendientes =
    filtrarAvisosPendientes;

window.cambiarFiltroAvisosPendientes =
    cambiarFiltroAvisosPendientes;

window.mostrarTodosAvisos =
    mostrarTodosAvisos;

window.asignarAvisoAVehiculo =
    asignarAvisoAVehiculo;

window.seleccionarVehiculoPlan =
    seleccionarVehiculoPlan;

window.mostrarMenuAnadirParada =
    mostrarMenuAnadirParada;

window.cerrarMenusAnadirParada =
    cerrarMenusAnadirParada;

window.mostrarOpcionesAvisosParada =
    mostrarOpcionesAvisosParada;

window.mostrarOpcionesPuntosParada =
    mostrarOpcionesPuntosParada;

window.prepararNuevoPuntoEnMapa =
    prepararNuevoPuntoEnMapa;

window.buscarDireccionParaParada =
    buscarDireccionParaParada;

window.anadirParadaSeleccionada =
    anadirParadaSeleccionada;

window.crearParadaDesdeMapa =
    crearParadaDesdeMapa;

/*
 * FASE 6 · exposición controlada de la función común de alta
 * por coordenadas para el buscador de direcciones.
 * No sobrescribe ninguna propiedad ya existente en window.
 */

if (
    typeof window.crearParadaDesdeCoordenadas !==
    "function"
) {

    window.crearParadaDesdeCoordenadas =
        crearParadaDesdeCoordenadas;
}

window.eliminarParada =
    eliminarParada;

window.editarNombreParada =
    editarNombreParada;

window.subirParada =
    subirParada;

window.bajarParada =
    bajarParada;

window.reordenarParadas =
    reordenarParadas;

window.optimizarRutaVehiculo =
    optimizarRutaVehiculo;

window.mostrarAlternativasRuta =
    mostrarAlternativasRuta;

window.mostrarDialogoAlternativasRuta =
    mostrarDialogoAlternativasRuta;

window.aplicarAlternativaRuta =
    aplicarAlternativaRuta;

window.construirAlternativasRutaDesdeOSRM =
    construirAlternativasRutaDesdeOSRM;

window.actualizarOrdenes =
    actualizarOrdenes;

window.cambiarRutaPlanificada =
    cambiarRutaPlanificada;

window.cambiarHoraPlanificacion =
    cambiarHoraPlanificacion;

window.seleccionarParadaEnMapa =
    seleccionarParadaEnMapa;

window.centrarVehiculoDesdePlan =
    centrarVehiculoDesdePlan;

window.mostrarDetallePlanificacion =
    mostrarDetallePlanificacion;

window.obtenerVehiculoRecomendado =
    obtenerVehiculoRecomendado;

window.evaluarVehiculoParaAviso =
    evaluarVehiculoParaAviso;

window.obtenerMunicipioAviso =
    obtenerMunicipioAviso;

window.obtenerColaboradorAviso =
    obtenerColaboradorAviso;

window.obtenerTelefonoAviso =
    obtenerTelefonoAviso;

window.obtenerEspecieAviso =
    obtenerEspecieAviso;

window.obtenerCantidadAviso =
    obtenerCantidadAviso;

window.obtenerPuntoAviso =
    obtenerPuntoAviso;

window.obtenerRutaAviso =
    obtenerRutaAviso;


/* ============================================================
   PUNTO CRF CENTRALIZADO
============================================================ */

function obtenerConfiguracionCRF() {
    if (typeof window !== "undefined" && window.CONFIG && typeof window.CONFIG === "object") {
        return window.CONFIG;
    }

    if (typeof globalThis !== "undefined" && globalThis.CONFIG && typeof globalThis.CONFIG === "object") {
        return globalThis.CONFIG;
    }

    if (typeof CONFIG !== "undefined" && CONFIG && typeof CONFIG === "object") {
        return CONFIG;
    }

    return null;
}

function normalizarTipoPuntoCRF(tipo) {
    const texto = String(tipo === undefined || tipo === null ? "" : tipo)
        .trim()
        .toLowerCase();

    if (texto === "salida" || texto === "salida_crf" || texto === "salidacrf" || texto === "out") {
        return "salida";
    }

    if (texto === "regreso" || texto === "regreso_crf" || texto === "regresocrf" || texto === "return" || texto === "vuelta") {
        return "regreso";
    }

    return texto;
}

function obtenerMapaPuntosCRF(config) {
    if (!config || typeof config !== "object") {
        return null;
    }

    const candidatos = [
        config.crf && config.crf.puntos,
        config.crf && config.crf.PUNTOS,
        config.CRF && config.CRF.puntos,
        config.CRF && config.CRF.PUNTOS,
        config.crfPuntos,
        config.CRF_PUNTOS,
        config.puntosCRF,
        config.PUNTOS_CRF,
        config.puntos && config.puntos.CRF,
        config.puntos
    ];

    for (let i = 0; i < candidatos.length; i++) {
        const mapa = candidatos[i];
        if (mapa && typeof mapa === "object") {
            return mapa;
        }
    }

    return null;
}

function obtenerClavePuntoCRF(config, tipoNormalizado) {
    if (!config || typeof config !== "object") {
        return null;
    }

    const crf = (config.crf && typeof config.crf === "object") ? config.crf : null;
    const CRF = (config.CRF && typeof config.CRF === "object") ? config.CRF : null;

    const candidatosClave = [];

    if (tipoNormalizado === "salida") {
        candidatosClave.push(
            crf && crf.salida,
            crf && crf.SALIDA,
            crf && crf.salidaCRF,
            crf && crf.SALIDA_CRF,
            config.salidaCRF,
            config.SALIDA_CRF,
            config.salida_crf,
            config.salida,
            config.SALIDA,
            config.ruta && config.ruta.salida,
            config.rutas && config.rutas.salida,
            CRF && CRF.salida,
            CRF && CRF.SALIDA
        );
    } else if (tipoNormalizado === "regreso") {
        candidatosClave.push(
            crf && crf.regreso,
            crf && crf.REGRESO,
            crf && crf.regresoCRF,
            crf && crf.REGRESO_CRF,
            config.regresoCRF,
            config.REGRESO_CRF,
            config.regreso_crf,
            config.regreso,
            config.REGRESO,
            config.ruta && config.ruta.regreso,
            config.rutas && config.rutas.regreso,
            CRF && CRF.regreso,
            CRF && CRF.REGRESO
        );
    } else {
        candidatosClave.push(tipo);
    }

    for (let i = 0; i < candidatosClave.length; i++) {
        const valor = candidatosClave[i];
        if (valor !== undefined && valor !== null && String(valor).trim() !== "") {
            return valor;
        }
    }

    return null;
}

function obtenerPuntoCRF(tipo) {

    const config = obtenerConfiguracionCRF();

    if (!config) {
        throw new Error("CONFIG no está disponible para resolver el punto CRF.");
    }

    const tipoNormalizado = normalizarTipoPuntoCRF(tipo);

    const mapaPuntos = obtenerMapaPuntosCRF(config);

    if (!mapaPuntos) {
        throw new Error("La configuración del punto CRF no existe (falta el mapa de puntos).");
    }

    let clave = null;

    if (tipoNormalizado === "salida" || tipoNormalizado === "regreso") {
        clave = obtenerClavePuntoCRF(config, tipoNormalizado);
    } else {
        clave = tipo;
    }

    if (clave === null || clave === undefined || String(clave).trim() === "") {
        throw new Error("La configuración de salida/regreso del punto CRF no existe.");
    }

    let punto = null;

    if (typeof clave === "string") {
        punto = mapaPuntos[clave];
        if (punto === undefined) {
            const claveUpper = clave.toUpperCase();
            if (Object.prototype.hasOwnProperty.call(mapaPuntos, claveUpper)) {
                punto = mapaPuntos[claveUpper];
            } else {
                const encontrada = Object.keys(mapaPuntos).find(function(k) {
                    return String(k).toUpperCase() === claveUpper;
                });
                if (encontrada) {
                    punto = mapaPuntos[encontrada];
                }
            }
        }
    } else if (clave && typeof clave === "object") {
        punto = clave;
    }

    if (!punto || typeof punto !== "object") {
        throw new Error("El punto CRF configurado no existe: " + String(clave) + ".");
    }

    const lat = punto.lat !== undefined ? punto.lat : punto.latitud;
    const lng = punto.lng !== undefined ? punto.lng : (punto.longitud !== undefined ? punto.longitud : punto.lon);

    if (!coordenadasValidas(lat, lng)) {
        throw new Error("Las coordenadas del punto CRF no son válidas.");
    }

    return { lat: Number(lat), lng: Number(lng) };
}

if (typeof window !== "undefined") {
    window.obtenerPuntoCRF = obtenerPuntoCRF;
    window.obtenerConfiguracionCRF = obtenerConfiguracionCRF;
}

if (typeof globalThis !== "undefined") {
    globalThis.obtenerPuntoCRF = obtenerPuntoCRF;
    globalThis.obtenerConfiguracionCRF = obtenerConfiguracionCRF;
}
