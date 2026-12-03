/* ============================================================
CRF - APLICACIÓN PRINCIPAL
==========================

Flujo de datos:

MOCK_DATA / API
↓
API.obtenerDatos()
↓
normalizarDatosAplicacion()
↓
window.DATOS_MOCK
↓
mapa / vehículos / avisos / rutas
============================================================ */


/* ============================================================
INICIO
============================================================ */

document.addEventListener(
    "DOMContentLoaded",
    iniciarAplicacion
);


async function iniciarAplicacion() {

    try {

        var datos =
            await API.obtenerDatos();


        window.DATOS_MOCK =
            normalizarDatosAplicacion(
                datos
            );


        console.log(
            "CRF - Datos cargados correctamente:",
            window.DATOS_MOCK
        );


        /* --------------------------------------------
           NAVEGACIÓN
        -------------------------------------------- */

        configurarNavegacion();


        /* --------------------------------------------
           HISTORIAL · B7.1
        -------------------------------------------- */

        if (
            typeof inicializarHistorial ===
            "function"
        ) {

            inicializarHistorial();

        }


        /* --------------------------------------------
           MAPA
        -------------------------------------------- */

        inicializarMapa();


        /* --------------------------------------------
           VEHÍCULOS
        -------------------------------------------- */

        renderizarVehiculos();


        /* --------------------------------------------
           AVISOS
        -------------------------------------------- */

        renderizarAvisos();


        /* --------------------------------------------
           RUTAS
        -------------------------------------------- */

        if (
            typeof inicializarPlanificacion ===
            "function"
        ) {

            inicializarPlanificacion();

        } else {

            if (
                typeof renderizarLeyendaRutas ===
                "function"
            ) {

                renderizarLeyendaRutas();

            }


            if (
                typeof renderizarPlanificacion ===
                "function"
            ) {

                renderizarPlanificacion();

            }

        }


        /* --------------------------------------------
           FECHA DE PLANIFICACIÓN · INDICADOR DE JORNADA
        -------------------------------------------- */

        actualizarFechaPlanificacion();


        /* --------------------------------------------
           ACCIONES
        -------------------------------------------- */

        configurarBotonesAcciones();


        /* --------------------------------------------
           PANELES REDIMENSIONABLES · FASE 1
        -------------------------------------------- */

        if (
            typeof configurarPanelesRedimensionables ===
            "function"
        ) {
            configurarPanelesRedimensionables();
        }


        if (
            typeof configurarRestauracionDistribucion ===
            "function"
        ) {
            configurarRestauracionDistribucion();
        }


        /* --------------------------------------------
           RELOJ
        -------------------------------------------- */

        iniciarReloj();


        /* --------------------------------------------
           ACTUALIZACIÓN
        -------------------------------------------- */

        actualizarHoraActualizacion();


        /* --------------------------------------------
           GPS SIMULADO
        -------------------------------------------- */

        iniciarSimulacionGPS();


        /* --------------------------------------------
           VISTA INICIAL
        -------------------------------------------- */

        mostrarVista(
            "inicio"
        );


        console.log(
            "CRF - Dashboard V2 iniciado correctamente."
        );


    } catch (error) {

        console.error(
            "Error iniciando el dashboard:",
            error
        );


        mostrarErrorAplicacion(
            error
        );

    }

}


/* ============================================================
NORMALIZACIÓN DE DATOS
============================================================ */

/*
 * FASE 3F.6.6-B2 · valida YYYY-MM-DD con calendario real, sin
 * objetos Date ni zonas horarias. Devuelve la cadena o null.
 */
function validarFechaServidor(valor) {

    if (typeof valor !== "string") {

        return null;
    }


    var coincidencia =
        /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);


    if (!coincidencia) {

        return null;
    }


    var anio = Number(coincidencia[1]);

    var mes = Number(coincidencia[2]);

    var dia = Number(coincidencia[3]);


    if (
        mes < 1 ||
        mes > 12 ||
        dia < 1
    ) {

        return null;
    }


    var bisiesto =
        (anio % 4 === 0 && anio % 100 !== 0) ||
        anio % 400 === 0;

    var diasPorMes = [
        31, bisiesto ? 29 : 28, 31, 30, 31, 30,
        31, 31, 30, 31, 30, 31
    ];


    if (dia > diasPorMes[mes - 1]) {

        return null;
    }


    return valor;
}


function clasificarActividadVehiculo(
    valor
) {

    if (valor === true) {

        return "ACTIVO";
    }


    if (valor === false) {

        return "INACTIVO";
    }


    if (typeof valor === "string") {

        var texto =
            valor.trim().toUpperCase();


        if (
            texto === "TRUE" ||
            texto === "ACTIVO" ||
            texto === "ACTIVA"
        ) {

            return "ACTIVO";
        }


        if (
            texto === "FALSE" ||
            texto === "INACTIVO" ||
            texto === "INACTIVA"
        ) {

            return "INACTIVO";
        }
    }


    return "DESCONOCIDO";
}


/* ============================================================
   ASIGNACIONES DE RUTA · NORMALIZACIÓN (BLOQUE 1)
   ------------------------------------------------------------
   El backend publica la hoja ASIGNACIONES_RUTA bajo la clave
   `asignaciones`; los mocks locales la publican como
   `asignacionesRuta`. Se aceptan ambas, sin concatenarlas:
   si `asignaciones` llega como array, es la fuente
   autoritativa del backend y el alias local se ignora
   (aunque venga vacío), para no duplicar ni mezclar filas.

   Solo se normalizan los alias respaldados por el código
   existente. No se elige ruta activa, no se descartan filas y
   no se generan identificadores sintéticos.
============================================================ */

function obtenerValorAsignacion(
    origen,
    claves
) {

    for (
        var i = 0;
        i < claves.length;
        i++
    ) {

        var valor =
            origen[claves[i]];


        if (
            valor !== undefined &&
            valor !== null &&
            String(valor).trim() !== ""
        ) {

            return valor;
        }
    }


    return undefined;
}


function normalizarOrdenAsignacion(
    valor
) {

    if (
        valor === undefined ||
        valor === null ||
        String(valor).trim() === ""
    ) {

        return null;
    }


    var numero =
        Number(valor);


    /*
     * Un orden no numérico no se sustituye por una posición
     * inventada: se conserva el valor recibido tal cual.
     */
    return isFinite(numero)
        ? numero
        : valor;
}


function normalizarActivaAsignacion(
    valor
) {

    if (valor === true) {

        return true;
    }


    if (valor === false) {

        return false;
    }


    if (typeof valor === "string") {

        var texto =
            valor.trim().toUpperCase();


        if (
            texto === "TRUE" ||
            texto === "ACTIVO" ||
            texto === "ACTIVA"
        ) {

            return true;
        }


        if (
            texto === "FALSE" ||
            texto === "INACTIVO" ||
            texto === "INACTIVA"
        ) {

            return false;
        }
    }


    return null;
}


function normalizarAsignacionRuta(
    fila
) {

    var origen =
        fila &&
        typeof fila === "object" &&
        !Array.isArray(fila)
            ? fila
            : {};


    var idVehiculo =
        obtenerValorAsignacion(
            origen,
            [
                "vehiculo_id",
                "id_vehiculo",
                "vehiculo"
            ]
        );


    var idRuta =
        obtenerValorAsignacion(
            origen,
            [
                "ruta_id",
                "id_ruta",
                "ruta"
            ]
        );


    var indicadorActiva =
        obtenerValorAsignacion(
            origen,
            [
                "activa",
                "activo"
            ]
        );


    /*
     * Se conservan las propiedades originales (incluidas las
     * columnas no reconocidas) y se añaden los nombres
     * canónicos. Así los datos incompletos no se descartan.
     */
    var normalizada =
        Object.assign(
            {},
            origen
        );


    normalizada.vehiculo_id =
        idVehiculo === undefined
            ? ""
            : String(idVehiculo).trim();


    normalizada.ruta_id =
        idRuta === undefined
            ? ""
            : String(idRuta).trim();


    normalizada.orden =
        normalizarOrdenAsignacion(
            origen.orden
        );


    normalizada.activa =
        normalizarActivaAsignacion(
            indicadorActiva
        );


    return normalizada;
}


function normalizarAsignacionesRuta(
    datos
) {

    var asignacionesBackend =
        Array.isArray(datos.asignaciones)
            ? datos.asignaciones
            : null;


    var asignacionesLocales =
        Array.isArray(datos.asignacionesRuta)
            ? datos.asignacionesRuta
            : null;


    var origen;


    if (asignacionesBackend) {

        origen =
            asignacionesBackend;


        if (
            asignacionesLocales &&
            asignacionesLocales.length > 0
        ) {

            console.warn(
                "CRF - Se han recibido 'asignaciones' y " +
                "'asignacionesRuta'. Se usa 'asignaciones' " +
                "(contrato del backend) y se ignora el alias local " +
                "para no duplicar filas."
            );
        }

    } else {

        origen =
            asignacionesLocales || [];
    }


    return origen.map(
        normalizarAsignacionRuta
    );
}


function normalizarDatosAplicacion(
    datos
) {

    if (
        !datos ||
        typeof datos !== "object"
    ) {

        throw new Error(
            "La API no ha devuelto un objeto de datos válido."
        );

    }


    /* ========================================================
       FECHA EFECTIVA DEL SERVIDOR (FASE 3F.6.6-B2)
       --------------------------------------------------------
       Referencia autoritativa del día. Si falta o es inválida
       se propaga null y el guardado queda bloqueado: nunca se
       sustituye por la fecha del dispositivo.
    ======================================================== */


    /* ========================================================
       VEHÍCULOS
    ======================================================== */

    var vehiculosOrigen =
        Array.isArray(datos.vehiculos)
            ? datos.vehiculos
            : [];


    var vehiculos =
        vehiculosOrigen.map(
            function(
                vehiculo,
                indice
            ) {

                var id =
                    vehiculo.id_vehiculo !== undefined
                        ? String(
                            vehiculo.id_vehiculo
                        )
                        : vehiculo.id !== undefined
                            ? String(
                                vehiculo.id
                            )
                            : "V" +
                              (
                                  indice + 1
                              );


                /*
                 * Ruta identificada realmente en el vehículo.
                 * Se guarda aparte porque ruta_id y rutaHabitual
                 * proceden de alias distintos. Ninguna ruta
                 * ausente se sustituye por un identificador
                 * sintético.
                 */
                var rutaHabitualIdentificada =
                    vehiculo.rutaHabitual ||
                    vehiculo.ruta_habitual ||
                    vehiculo.ruta_id ||
                    vehiculo.ruta ||
                    "";


                rutaHabitualIdentificada =
                    String(
                        rutaHabitualIdentificada
                    ).trim();


                /*
                 * BLOQUE 2 · un único criterio de actividad.
                 * `actividad` es la referencia; `activo` ya no
                 * convierte un valor desconocido en true.
                 * Conserva booleanos para los valores confirmados
                 * y null cuando no hay confirmación.
                 */
                var actividadVehiculo =
                    clasificarActividadVehiculo(
                        vehiculo.activo
                    );


                return {

                    id_vehiculo:
                        id,

                    id:
                        id,

                    nombre:
                        vehiculo.nombre ||
                        "Vehículo " +
                        (
                            indice + 1
                        ),

                    ruta_id:
                        vehiculo.ruta_id ||
                        vehiculo.rutaHabitual ||
                        vehiculo.ruta_habitual ||
                        vehiculo.ruta ||
                        "",

                    rutaHabitual:
                        vehiculo.rutaHabitual ||
                        vehiculo.ruta_habitual ||
                        vehiculo.ruta_id ||
                        vehiculo.ruta ||
                        "",

                    tablet:
                        vehiculo.tablet ||
                        vehiculo.tablet_id ||
                        vehiculo.id_tablet ||
                        "",

                    ruta_habitual_identificada:
                        rutaHabitualIdentificada,

                    /*
                     * `activo` y `actividad` comparten ahora el
                     * mismo criterio: true/false solo para valores
                     * confirmados; null para desconocido.
                     */
                    activo:
                        actividadVehiculo === "ACTIVO"
                            ? true
                            : actividadVehiculo === "INACTIVO"
                                ? false
                                : null,

                    actividad:
                        actividadVehiculo,

                    estado:
                        vehiculo.estado ||
                        "EN_RUTA"

                };

            }
        );


    /* ========================================================
       PUNTOS DE RECOGIDA
    ======================================================== */

    var puntosOrigen =
        Array.isArray(datos.puntos)
            ? datos.puntos
            : [];


    var puntos =
        puntosOrigen.map(
            function(
                punto,
                indice
            ) {

                var id =
                    punto.id_punto !== undefined
                        ? String(
                            punto.id_punto
                        )
                        : punto.id !== undefined
                            ? String(
                                punto.id
                            )
                            : "PR" +
                              String(
                                  indice + 1
                              ).padStart(
                                  3,
                                  "0"
                              );


                return {

                    id_punto:
                        id,

                    id:
                        id,

                    nombre:
                        punto.nombre ||
                        punto.nombre_punto ||
                        "Punto colaborador",

                    tipo:
                        punto.tipo ||
                        "OTRO",

                    municipio:
                        punto.municipio ||
                        "",

                    latitud:
                        Number(
                            punto.latitud !== undefined
                                ? punto.latitud
                                : punto.lat
                        ),

                    longitud:
                        Number(
                            punto.longitud !== undefined
                                ? punto.longitud
                                : punto.lng !== undefined
                                    ? punto.lng
                                    : punto.lon
                        ),

                    activo:
                        punto.activo !== false

                };

            }
        );


    /* ========================================================
       AVISOS
    ======================================================== */

    var avisosOrigen =
        Array.isArray(datos.avisos)
            ? datos.avisos
            : [];


    var avisos =
        avisosOrigen.map(
            function(
                aviso,
                indice
            ) {

                var id =
                    aviso.id_aviso !== undefined
                        ? String(
                            aviso.id_aviso
                        )
                        : aviso.id !== undefined
                            ? String(
                                aviso.id
                            )
                            : "AV" +
                              String(
                                  indice + 1
                              ).padStart(
                                  3,
                                  "0"
                              );


                var puntoId =
                    aviso.puntoId ||
                    aviso.id_punto ||
                    aviso.punto_id ||
                    "";


                var puntoAsociado =
                    puntoId
                        ? puntos.find(
                            function(punto) {

                                var idPunto =
                                    punto.id_punto ||
                                    punto.id ||
                                    punto.ID_PUNTO;


                                return (
                                    String(idPunto) ===
                                    String(puntoId)
                                );

                            }
                        )
                        : null;


                return {

                    id_aviso:
                        id,

                    id:
                        id,

                    puntoId:
                        puntoId,

                    punto:
                        aviso.punto ||
                        aviso.nombre_punto ||
                        (
                            puntoAsociado
                                ? puntoAsociado.nombre
                                : ""
                        ),

                    especie:
                        aviso.especie ||
                        aviso.especie_reportada ||
                        aviso.especie_indicada ||
                        "Especie no determinada",

                    especie_reportada:
                        aviso.especie_reportada ||
                        aviso.especie ||
                        aviso.especie_indicada ||
                        "Especie no determinada",

                    cantidad:
                        aviso.cantidad !== undefined
                            ? Number(
                                aviso.cantidad
                            )
                            : aviso.numero_animales !== undefined
                                ? Number(
                                    aviso.numero_animales
                                )
                                : 1,

                    telefono:
                        aviso.telefono ||
                        aviso.telefono_contacto ||
                        "",

                    /*
                     * informacion_colaborador no es necesariamente
                     * un teléfono. Se conserva como campo propio y
                     * no se presenta bajo la columna TELÉFONO.
                     */
                    informacion_colaborador:
                        aviso.informacion_colaborador ||
                        "",

                    observaciones:
                        aviso.observaciones ||
                        "",

                    ruta:
                        aviso.ruta ||
                        aviso.ruta_id ||
                        "",

                    ruta_id:
                        aviso.ruta_id ||
                        aviso.ruta ||
                        "",

                    vehiculo:
                        aviso.vehiculo ||
                        aviso.vehiculo_id ||
                        "",

                    vehiculo_id:
                        aviso.vehiculo_id ||
                        aviso.vehiculo ||
                        "",

                    estado:
                        aviso.estado ||
                        "PENDIENTE",

                    fecha_hora_aviso:
                        aviso.fecha_hora_aviso ||
                        "",

                    latitud:
                        Number(
                            aviso.latitud !== undefined
                                ? aviso.latitud
                                : aviso.lat
                        ),

                    longitud:
                        Number(
                            aviso.longitud !== undefined
                                ? aviso.longitud
                                : aviso.lng !== undefined
                                    ? aviso.lng
                                    : aviso.lon
                        )

                };

            }
        );


    /* ========================================================
       POSICIONES GPS
    ======================================================== */

    var posicionesOrigen =
        datos.posiciones &&
        typeof datos.posiciones === "object"
            ? datos.posiciones
            : {};


    var posiciones =
        Object.keys(
            posicionesOrigen
        ).map(
            function(
                idVehiculo
            ) {

                var posicion =
                    posicionesOrigen[
                        idVehiculo
                    ];


                return {

                    id_vehiculo:
                        String(
                            posicion.vehiculo ||
                            posicion.id_vehiculo ||
                            idVehiculo
                        ),

                    vehiculo_id:
                        String(
                            posicion.vehiculo ||
                            posicion.id_vehiculo ||
                            idVehiculo
                        ),

                    tablet:
                        posicion.tablet ||
                        "",

                    latitud:
                        Number(
                            posicion.latitud !== undefined
                                ? posicion.latitud
                                : posicion.lat
                        ),

                    longitud:
                        Number(
                            posicion.longitud !== undefined
                                ? posicion.longitud
                                : posicion.lng !== undefined
                                    ? posicion.lng
                                    : posicion.lon
                        ),

                    precision:
                        Number(
                            posicion.precision !== undefined
                                ? posicion.precision
                                : 0
                        ),

                    ultimaActualizacion:
                        posicion.ultimaActualizacion ||
                        null

                };

            }
        );


    /* ========================================================
       RUTAS
    ======================================================== */

    var rutasOrigen =
        Array.isArray(datos.rutas)
            ? datos.rutas
            : [];


    var rutas =
        rutasOrigen.map(
            function(ruta) {

                var id =
                    ruta.id_ruta ||
                    ruta.ruta_id ||
                    ruta.id ||
                    "";


                return {

                    ruta_id:
                        String(
                            id
                        ).toUpperCase(),

                    id:
                        String(
                            id
                        ).toUpperCase(),

                    nombre:
                        ruta.nombre ||
                        ruta.nombre_ruta ||
                        "",

                    color:
                        ruta.color ||
                        ""

                };

            }
        );


    /* ========================================================
       PLANIFICACIÓN
    ======================================================== */

    var planificacionOrigen =
        Array.isArray(datos.planificacion)
            ? datos.planificacion
            : [];


    var planificacion =
        planificacionOrigen.map(
            function(
                item,
                indice
            ) {

                return {

                    vehiculo_id:
                        item.vehiculo_id ||
                        item.vehiculo ||
                        "V" +
                        (
                            indice + 1
                        ),

                    ruta_id:
                        item.ruta_id ||
                        item.rutaActiva ||
                        item.ruta ||
                        "",

                    descripcion:
                        item.descripcion ||
                        (
                            item.rutaNombre
                                ? "Ruta " +
                                  item.rutaNombre
                                : "Ruta planificada para la jornada"
                        ),

                    horaSalida:
                        item.horaSalida ||
                        "",

                    horaEstimadaRegreso:
                        item.horaEstimadaRegreso ||
                        "",

                    paradas:
                        Array.isArray(
                            item.paradas
                        )
                            ? item.paradas
                            : []

                };

            }
        );


    /* ========================================================
       RESULTADO NORMALIZADO
    ======================================================== */

    return {

        FECHA_SERVIDOR:
            validarFechaServidor(datos.fecha),

        VEHICULOS:
            vehiculos,

        PUNTOS_RECOGIDA:
            puntos,

        AVISOS:
            avisos,

        POSICIONES:
            posiciones,

        RUTAS:
            rutas,

        PLANIFICACION:
            planificacion,

        /*
         * BLOQUE B2 · confirmaciones del día tal como las devuelve
         * el backend (accion=todo). Se copian sin transformar: la
         * asociación por fecha y vehículo se hace al rehidratar la
         * planificación. Si no llegan, la lista queda vacía.
         */
        CONFIRMACIONES_PLANIFICACION:
            Array.isArray(
                datos.confirmaciones
            )
                ? datos.confirmaciones
                : [],

        TABLETS:
            Array.isArray(
                datos.tablets
            )
                ? datos.tablets
                : [],

        ASIGNACIONES_RUTA:
            normalizarAsignacionesRuta(
                datos
            )

    };

}


/* ============================================================
NAVEGACIÓN
============================================================ */

function configurarNavegacion() {

    var elementos =
        document.querySelectorAll(
            ".nav-item"
        );


    elementos.forEach(
        function(item) {

            item.addEventListener(
                "click",
                function() {

                    elementos.forEach(
                        function(elemento) {

                            elemento.classList.remove(
                                "active"
                            );

                        }
                    );


                    item.classList.add(
                        "active"
                    );


                    manejarCambioSeccion(
                        item.dataset.section
                    );

                }
            );

        }
    );

}


/*
 * B7.4 · navegación programática a una sección. Reutiliza la misma
 * ruta que el clic del menú para no duplicar vistas ni dejar el
 * elemento activo desincronizado.
 */
function navegarASeccion(seccion) {

    var destino =
        String(seccion || "").trim();


    if (destino === "") {

        return false;
    }


    var elementos =
        document.querySelectorAll(
            ".nav-item"
        );

    var encontrado =
        null;


    if (
        elementos &&
        typeof elementos.forEach === "function"
    ) {

        elementos.forEach(
            function(item) {

                if (
                    item &&
                    item.dataset &&
                    item.dataset.section === destino
                ) {

                    encontrado = item;
                }
            }
        );


        elementos.forEach(
            function(item) {

                if (item && item.classList) {

                    item.classList.remove(
                        "active"
                    );
                }
            }
        );


        if (encontrado && encontrado.classList) {

            encontrado.classList.add(
                "active"
            );
        }
    }


    manejarCambioSeccion(
        destino
    );


    return true;
}


window.navegarASeccion = navegarASeccion;


/* ============================================================
CAMBIO DE SECCIÓN
============================================================ */

function manejarCambioSeccion(
    seccion
) {

    var mensajes = {

        inicio:
            "Vista general de la operación.",

        planificacion:
            "Planificación diaria de vehículos y avisos.",

        avisos:
            "Gestión de avisos de recogida.",

        vehiculos:
            "Estado y seguimiento de vehículos.",

        puntos:
            "Gestión de puntos colaboradores.",

        rutas:
            "Configuración de rutas y zonas.",

        historial:
            "Historial de confirmaciones y desconfirmaciones.",

        estadisticas:
            "Estadísticas operativas.",

        ajustes:
            "Configuración del sistema."

    };


    mostrarVista(
        seccion
    );


    actualizarEstadoMapa(
        mensajes[seccion] ||
        "Sección seleccionada."
    );

}


/* ============================================================
CAMBIO REAL DE VISTA
============================================================ */

function mostrarVista(
    seccion
) {

    var vistaInicio =
        document.getElementById(
            "vista-inicio"
        );


    var vistaPlanificacion =
        document.getElementById(
            "vista-planificacion"
        );


    var vistaHistorial =
        document.getElementById(
            "vista-historial"
        );


    var vistaPlaceholder =
        document.getElementById(
            "vista-placeholder"
        );


    /* --------------------------------------------
       Ocultar todas las vistas
    -------------------------------------------- */

    if (vistaInicio) {

        vistaInicio.style.display =
            "none";

    }


    if (vistaPlanificacion) {

        vistaPlanificacion.style.display =
            "none";

    }


    if (vistaHistorial) {

        vistaHistorial.style.display =
            "none";

    }


    if (vistaPlaceholder) {

        vistaPlaceholder.style.display =
            "none";

    }


    /* --------------------------------------------
       INICIO
    -------------------------------------------- */

    if (
        seccion ===
        "inicio"
    ) {

        if (vistaInicio) {

            vistaInicio.style.display =
                "";

        }

        return;

    }


    /* --------------------------------------------
       PLANIFICACIÓN
    -------------------------------------------- */

    if (
        seccion ===
        "planificacion"
    ) {

        if (vistaPlanificacion) {

            vistaPlanificacion.style.display =
                "";

        }


        actualizarFechaPlanificacion();


        if (
            typeof renderizarPlanificacion ===
            "function"
        ) {

            renderizarPlanificacion();

        }


        if (
            typeof actualizarZonaBorrado ===
                "function"
        ) {

            actualizarZonaBorrado();

        }


        return;

    }


    /* --------------------------------------------
       HISTORIAL · B7.1
    -------------------------------------------- */

    if (
        seccion ===
        "historial"
    ) {

        if (vistaHistorial) {

            vistaHistorial.style.display =
                "";

        }


        if (
            typeof mostrarVistaHistorial ===
            "function"
        ) {

            mostrarVistaHistorial();

        }


        return;

    }


    /* --------------------------------------------
       RESTO DE SECCIONES
    -------------------------------------------- */

    if (vistaPlaceholder) {

        vistaPlaceholder.style.display =
            "";

    }


    configurarPlaceholder(
        seccion
    );

}


/* ============================================================
PLACEHOLDER DE SECCIONES FUTURAS
============================================================ */

function configurarPlaceholder(
    seccion
) {

    var titulos = {

        avisos:
            "Avisos de recogida",

        vehiculos:
            "Vehículos",

        puntos:
            "Puntos colaboradores",

        rutas:
            "Rutas y zonas",

        historial:
            "Historial",

        estadisticas:
            "Estadísticas",

        ajustes:
            "Ajustes"

    };


    var descripciones = {

        avisos:
            "Aquí se gestionarán los avisos de recogida, su estado y su asignación a vehículos.",

        vehiculos:
            "Aquí se mostrará el estado detallado de los vehículos, tablets y posiciones GPS.",

        puntos:
            "Aquí se gestionarán los puntos colaboradores permanentes y sus datos.",

        rutas:
            "Aquí se configurarán las rutas habituales, zonas de trabajo y parámetros de planificación.",

        historial:
            "Consulta de confirmaciones y desconfirmaciones de rutas.",

        estadisticas:
            "Aquí se mostrarán indicadores y estadísticas de funcionamiento del servicio.",

        ajustes:
            "Aquí se configurarán los parámetros generales del sistema."

    };


    var titulo =
        document.getElementById(
            "placeholder-titulo"
        );


    var descripcion =
        document.getElementById(
            "placeholder-descripcion"
        );


    if (titulo) {

        titulo.textContent =
            titulos[seccion] ||
            "Sección";

    }


    if (descripcion) {

        descripcion.textContent =
            descripciones[seccion] ||
            "Esta sección estará disponible en una fase posterior.";

    }

}


/* ============================================================
FECHA DE PLANIFICACIÓN
============================================================ */

/*
 * FASE 3F.6.6-B2 · formatea YYYY-MM-DD validado a fecha larga
 * local solo para presentación. No se usa para decidir envíos.
 */
function formatearFechaLargaServidor(valor) {

    var partes =
        /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor || "");


    if (!partes) {

        return "";
    }


    var fecha =
        new Date(
            Number(partes[1]),
            Number(partes[2]) - 1,
            Number(partes[3])
        );

    var texto =
        fecha.toLocaleDateString(
            "es-ES",
            {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
            }
        );


    return (
        texto.charAt(0).toUpperCase() +
        texto.slice(1)
    );
}


function actualizarFechaPlanificacion() {

    var info = null;

    try {

        if (
            typeof obtenerInfoDiaPlanificacion ===
                "function"
        ) {

            info =
                obtenerInfoDiaPlanificacion();
        }

    } catch (error) {

        info = null;
    }


    var texto = "";


    if (
        info &&
        info.pausa
    ) {

        texto =
            "Plan del " + info.pausa.fechaPlan +
            " · hoy " + info.pausa.fechaNueva +
            " — en pausa";

    } else if (
        info &&
        info.fechaServidor
    ) {

        texto =
            formatearFechaLargaServidor(
                info.fechaServidor
            ) ||
            "Fecha desconocida — guardado bloqueado";

    } else {

        texto =
            "Fecha desconocida — guardado bloqueado";
    }


    /*
     * Indicador original (vista «Planificación») y nuevo
     * indicador de «Planificación del día». Si algún elemento
     * no existe en la vista actual, simplemente no se escribe
     * en él: nunca provoca errores.
     */

    var elementosFecha = [
        "fecha-planificacion",
        "fecha-planificacion-dia"
    ];


    elementosFecha.forEach(
        function(idElemento) {

            var elemento =
                document.getElementById(
                    idElemento
                );


            if (elemento) {

                elemento.textContent = texto;
            }

        }
    );

}


/* ============================================================
ESTADO MAPA
============================================================ */

function actualizarEstadoMapa(
    texto
) {

    var elemento =
        document.getElementById(
            "map-status-text"
        );


    if (!elemento) return;


    elemento.textContent =
        texto;


    window.clearTimeout(
        window._estadoMapaTimeout
    );


    window._estadoMapaTimeout =
        window.setTimeout(
            function() {

                elemento.textContent =
                    "GPS operativo · posiciones simuladas";

            },
            2500
        );

}


/* ============================================================
RELOJ
============================================================ */

function iniciarReloj() {

    actualizarReloj();


    window.setInterval(
        actualizarReloj,
        1000
    );

}


function actualizarReloj() {

    var reloj =
        document.getElementById(
            "reloj"
        );


    if (!reloj) return;


    var ahora =
        new Date();


    reloj.textContent =
        ahora.toLocaleTimeString(
            "es-ES",
            {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            }
        );


    /*
     * FASE 3F.6.6-B2 · detección del cambio de día en cada
     * tick. evaluarCambioDia es barata e idempotente y solo
     * actúa en transiciones (pausa, recarga limpia o aviso).
     */
    try {

        if (
            typeof evaluarCambioDia === "function"
        ) {

            evaluarCambioDia();
        }

    } catch (error) {
        /* el reloj nunca se interrumpe por el diagnóstico */
    }

}


/* ============================================================
ACTUALIZACIÓN
============================================================ */

function actualizarHoraActualizacion() {

    var elemento =
        document.getElementById(
            "ultima-actualizacion"
        );


    if (!elemento) return;


    elemento.textContent =
        "Datos actualizados · modo demostración";

}


/* ============================================================
SIMULACIÓN GPS
============================================================ */

function iniciarSimulacionGPS() {

    if (
        typeof actualizarPosicionVehiculo !==
        "function"
    ) {

        console.warn(
            "No se puede iniciar la simulación GPS."
        );

        return;

    }


    var velocidades = {

        V1: {
            lat: 0.00020,
            lng: 0.00030
        },

        V2: {
            lat: 0.00014,
            lng: -0.00024
        },

        V3: {
            lat: -0.00017,
            lng: 0.00022
        }

    };


    var sentido = {

        V1: 1,

        V2: 1,

        V3: 1

    };


    window.setInterval(
        function() {

            if (
                typeof window.POSICIONES_VEHICULOS !==
                "object"
            ) {

                return;

            }


            Object.keys(
                window.POSICIONES_VEHICULOS
            ).forEach(
                function(id) {

                    var posicion =
                        window.POSICIONES_VEHICULOS[
                            id
                        ];


                    if (!posicion) {

                        return;

                    }


                    var velocidad =
                        velocidades[id] ||
                        {
                            lat: 0.00012,
                            lng: 0.00012
                        };


                    posicion.lat +=
                        velocidad.lat *
                        sentido[id];


                    posicion.lng +=
                        velocidad.lng *
                        sentido[id];


                    if (
                        posicion.lat > 39.80 ||
                        posicion.lat < 39.10
                    ) {

                        sentido[id] *=
                            -1;

                    }


                    if (
                        posicion.lng > -0.15 ||
                        posicion.lng < -0.75
                    ) {

                        sentido[id] *=
                            -1;

                    }


                    actualizarPosicionVehiculo(
                        id,
                        posicion.lat,
                        posicion.lng
                    );

                }
            );

        },
        5000
    );

}


/* ============================================================
ACCIONES
============================================================ */

/* ============================================================
   RECÁLCULO REAL DE LA PLANIFICACIÓN SELECCIONADA
   ------------------------------------------------------------
   BLOQUE 23-B · El botón deja de ser una demostración y llama
   al motor existente. No cambia el contrato de datos ni el
   backend: solo orquesta la llamada y comunica el resultado.
============================================================ */

function obtenerMensajeErrorRecalculo(resultado) {

    if (!resultado || typeof resultado !== "object") {
        return "Error desconocido.";
    }


    if (
        resultado.osrm &&
        Array.isArray(resultado.osrm.tramos)
    ) {

        for (
            var indice = 0;
            indice < resultado.osrm.tramos.length;
            indice += 1
        ) {

            var tramo =
                resultado.osrm.tramos[indice];


            if (
                tramo &&
                tramo.estado === "ERROR" &&
                tramo.error
            ) {

                return String(tramo.error);

            }

        }

    }


    if (resultado.error) {
        return String(resultado.error);
    }


    return "Error desconocido.";
}


function acortarMensajeRecalculo(texto) {

    var mensaje =
        String(texto || "").trim();


    if (mensaje.length > 180) {

        mensaje =
            mensaje.slice(0, 177) + "…";

    }


    return mensaje;
}


var recalculoRutasEnCurso = null;


async function recalcularPlanificacionSeleccionada() {

    if (recalculoRutasEnCurso) {

        mostrarNotificacionAviso(
            "info",
            "Ya hay un recálculo de rutas en curso."
        );

        return false;

    }


    var boton =
        document.getElementById(
            "accion-recalcular"
        );


    var plan =
        typeof obtenerPlanSeleccionado === "function"
            ? obtenerPlanSeleccionado()
            : null;


    if (!plan) {

        mostrarNotificacionAviso(
            "info",
            "Selecciona un vehículo para recalcular la ruta."
        );

        return false;
    }


    var vehiculoId =
        String(plan.vehiculoId || "");


    var paradas =
        Array.isArray(plan.paradas)
            ? plan.paradas
            : [];


    if (!vehiculoId) {

        mostrarNotificacionAviso(
            "error",
            "No se ha podido identificar el vehículo seleccionado."
        );

        return false;
    }


    if (!paradas.length) {

        mostrarNotificacionAviso(
            "info",
            "Añade al menos una parada antes de recalcular la ruta."
        );

        return false;
    }


    if (
        typeof recalcularYActualizarPlanificacionVehiculo !==
        "function"
    ) {

        mostrarNotificacionAviso(
            "error",
            "El motor de rutas no está disponible."
        );

        return false;
    }


    var textoFuerte =
        boton
            ? boton.querySelector("strong")
            : null;


    var textoSecundario =
        boton
            ? boton.querySelector("small")
            : null;


    var textoFuerteOriginal =
        textoFuerte
            ? textoFuerte.textContent
            : "";


    var textoSecundarioOriginal =
        textoSecundario
            ? textoSecundario.textContent
            : "";


    var estabaDeshabilitado =
        boton
            ? boton.disabled === true
            : false;


    if (boton) {

        boton.disabled = true;

        boton.setAttribute(
            "aria-busy",
            "true"
        );

    }


    if (textoFuerte) {

        textoFuerte.textContent =
            "Calculando…";

    }


    if (textoSecundario) {

        textoSecundario.textContent =
            "Consultando el motor de rutas";

    }


    mostrarNotificacionAviso(
        "info",
        "Calculando la ruta de " + vehiculoId + "…"
    );


    var botonLote =
        document.getElementById(
            "accion-recalcular-todas"
        );


    var loteEstabaDeshabilitado =
        botonLote
            ? botonLote.disabled === true
            : false;


    if (botonLote) {
        botonLote.disabled = true;
    }


    recalculoRutasEnCurso = "individual";


    try {

        var resultado =
            await recalcularYActualizarPlanificacionVehiculo(
                vehiculoId
            );


        /*
         * A-1.3b.1 · una cancelación es un resultado normal: no es
         * un fallo de OSRM ni debe generar avisos de error. El
         * finally libera botones, textos y el bloqueo de recálculo.
         */
        if (
            resultado &&
            (
                resultado.estado === "CANCELADO" ||
                resultado.cancelado === true
            )
        ) {

            return false;
        }


        if (
            resultado &&
            resultado.estado === "DESCARTADO"
        ) {

            mostrarNotificacionAviso(
                "incierto",
                "Cálculo descartado: la planificación cambió durante el proceso."
            );

            return false;
        }


        var tiemposOk =
            !!(
                resultado &&
                resultado.estado === "OK" &&
                plan.calculosTemporales &&
                plan.calculosTemporales.estado === "OK"
            );


        var geometriaOk =
            !!(
                plan.calculosRuta &&
                plan.calculosRuta.estado === "OK" &&
                plan.calculosRuta.geometriaEstado === "OK"
            );


        if (tiemposOk && geometriaOk) {

            var totalParadas =
                Array.isArray(plan.paradas)
                    ? plan.paradas.length
                    : paradas.length;


            var regreso =
                plan.calculosTemporales.horaRegresoEstimada
                    ? " · regreso " +
                      plan.calculosTemporales.horaRegresoEstimada
                    : "";


            mostrarNotificacionAviso(
                "exito",
                "Ruta calculada para " +
                vehiculoId +
                " · " +
                totalParadas +
                (totalParadas === 1
                    ? " parada"
                    : " paradas") +
                regreso
            );

            return true;
        }


        if (tiemposOk) {

            mostrarNotificacionAviso(
                "incierto",
                "Horarios calculados, pero el motor no devolvió trazado para el mapa."
            );

            return false;
        }


        var detalle =
            acortarMensajeRecalculo(
                obtenerMensajeErrorRecalculo(
                    resultado
                )
            );


        mostrarNotificacionAviso(
            "error",
            "No se pudo recalcular la ruta de " +
            vehiculoId +
            ": " +
            detalle
        );

        return false;

    } catch (error) {

        /*
         * A-1.3b.1 · si la cancelación llega como excepción
         * (AbortError o error con codigo OSRM_CANCELADO), tampoco
         * es un fallo.
         */
        if (
            typeof esCancelacionOSRM === "function" &&
            esCancelacionOSRM(error)
        ) {

            return false;
        }


        mostrarNotificacionAviso(
            "error",
            "No se pudo recalcular la ruta de " +
            vehiculoId +
            ": " +
            acortarMensajeRecalculo(
                error && error.message
                    ? error.message
                    : "error desconocido"
            )
        );

        return false;

    } finally {

        if (boton) {

            boton.disabled =
                estabaDeshabilitado;

            boton.removeAttribute(
                "aria-busy"
            );

        }


        if (textoFuerte) {

            textoFuerte.textContent =
                textoFuerteOriginal;

        }


        if (textoSecundario) {

            textoSecundario.textContent =
                textoSecundarioOriginal;

        }


        if (botonLote) {

            botonLote.disabled =
                loteEstabaDeshabilitado;

        }


        recalculoRutasEnCurso = null;

    }
}


function obtenerIdsRecalculoTodos(lista) {

    return (
        Array.isArray(lista)
            ? lista
            : []
    )
        .map(
            function(item) {

                return (
                    item &&
                    item.vehiculoId
                )
                    ? String(item.vehiculoId)
                    : "";

            }
        )
        .filter(
            function(id) {

                return id !== "";

            }
        )
        .join(", ");

}


function construirMensajeFinalRecalculoTodos(resultado) {

    var texto =
        "Recálculo terminado · " +
        String(
            resultado &&
            resultado.resumen
                ? resultado.resumen
                : "sin resultado"
        ) +
        ".";


    var idsFallidos =
        obtenerIdsRecalculoTodos(
            resultado &&
            resultado.fallidos
        );


    var idsOmitidos =
        obtenerIdsRecalculoTodos(
            resultado &&
            resultado.omitidos
        );


    if (idsFallidos) {

        texto +=
            " Fallidas: " +
            idsFallidos +
            ".";

    }


    var idsCancelados =
        obtenerIdsRecalculoTodos(
            resultado &&
            resultado.cancelados
        );


    if (idsOmitidos) {

        texto +=
            " Omitidas: " +
            idsOmitidos +
            ".";

    }


    if (idsCancelados) {

        texto +=
            " Canceladas: " +
            idsCancelados +
            ".";

    }


    return acortarMensajeRecalculo(
        texto
    );

}


function actualizarEstadoRecalculoGlobal(texto) {

    var estado =
        document.getElementById(
            "estado-recalculo-global"
        );


    if (!estado) {
        return;
    }


    estado.textContent =
        texto || "";

    estado.hidden =
        !texto;
}


function solicitarCancelacionLoteDesdeUI() {

    var boton =
        document.getElementById(
            "accion-cancelar-recalculo"
        );


    if (!boton || boton.hidden || boton.disabled) {
        return false;
    }


    if (recalculoRutasEnCurso !== "lote") {

        boton.hidden = true;

        return false;
    }


    var solicitada =
        typeof solicitarCancelacionRecalculoTodos === "function"
            ? solicitarCancelacionRecalculoTodos()
            : false;


    if (!solicitada) {

        boton.hidden = true;

        return false;
    }


    boton.disabled = true;


    var textoFuerte =
        boton.querySelector("strong");

    var textoSecundario =
        boton.querySelector("small");


    if (textoFuerte) {

        textoFuerte.textContent =
            "Cancelando…";

    }


    if (textoSecundario) {

        textoSecundario.textContent =
            "Deteniendo el lote";

    }


    mostrarNotificacionAviso(
        "info",
        "Cancelación solicitada: el lote se detendrá al terminar el vehículo actual."
    );


    return true;
}


async function recalcularTodasLasRutas() {

    if (recalculoRutasEnCurso) {

        mostrarNotificacionAviso(
            "info",
            "Ya hay un recálculo de rutas en curso."
        );

        return false;

    }


    if (
        typeof recalcularPlanificacionTodosLosVehiculos !==
        "function"
    ) {

        mostrarNotificacionAviso(
            "error",
            "El motor de rutas no está disponible para calcular todas las rutas."
        );

        return false;

    }


    var boton =
        document.getElementById(
            "accion-recalcular-todas"
        );


    var botonIndividual =
        document.getElementById(
            "accion-recalcular"
        );


    var botonCancelar =
        document.getElementById(
            "accion-cancelar-recalculo"
        );


    var textoFuerte =
        boton
            ? boton.querySelector("strong")
            : null;


    var textoSecundario =
        boton
            ? boton.querySelector("small")
            : null;


    var textoFuerteOriginal =
        textoFuerte
            ? textoFuerte.textContent
            : "";


    var textoSecundarioOriginal =
        textoSecundario
            ? textoSecundario.textContent
            : "";


    var botonEstabaDeshabilitado =
        boton
            ? boton.disabled === true
            : false;


    var individualEstabaDeshabilitado =
        botonIndividual
            ? botonIndividual.disabled === true
            : false;


    recalculoRutasEnCurso = "lote";


    if (boton) {

        boton.disabled = true;

        boton.setAttribute(
            "aria-busy",
            "true"
        );

    }


    if (botonIndividual) {

        botonIndividual.disabled = true;

    }


    if (textoFuerte) {

        textoFuerte.textContent =
            "Calculando…";

    }


    if (textoSecundario) {

        textoSecundario.textContent =
            "Todas las rutas";

    }


    if (botonCancelar) {

        botonCancelar.hidden = false;
        botonCancelar.disabled = false;


        var fuerteCancelar =
            botonCancelar.querySelector("strong");

        var secundarioCancelar =
            botonCancelar.querySelector("small");


        if (fuerteCancelar) {

            fuerteCancelar.textContent =
                "Cancelar recálculo";

        }


        if (secundarioCancelar) {

            secundarioCancelar.textContent =
                "Detener el lote";

        }
    }


    actualizarEstadoRecalculoGlobal(
        "Calculando todas las rutas…"
    );


    try {

        mostrarNotificacionAviso(
            "info",
            "Calculando todas las rutas…"
        );


        var resultado =
            await recalcularPlanificacionTodosLosVehiculos({
                alProgreso: function(evento) {

                    if (!evento) {
                        return;
                    }


                    var indiceTexto =
                        evento.indice && evento.total
                            ? " (" +
                                evento.indice +
                                " de " +
                                evento.total +
                                ")"
                            : "";


                    if (evento.fase === "INICIO") {

                        actualizarEstadoRecalculoGlobal(
                            "Calculando " +
                            evento.vehiculoId +
                            indiceTexto +
                            "…"
                        );


                        mostrarNotificacionAviso(
                            "info",
                            "Calculando " +
                            evento.vehiculoId +
                            indiceTexto +
                            "…"
                        );

                        return;

                    }


                    if (evento.fase === "CALCULADO") {

                        var totalParadas =
                            evento.calculado &&
                            evento.calculado.paradas
                                ? Number(
                                    evento.calculado.paradas
                                )
                                : 0;


                        actualizarEstadoRecalculoGlobal(
                            evento.vehiculoId +
                            " completado" +
                            indiceTexto +
                            "."
                        );


                        mostrarNotificacionAviso(
                            "exito",
                            "Ruta calculada para " +
                            evento.vehiculoId +
                            " · " +
                            totalParadas +
                            (
                                totalParadas === 1
                                    ? " parada."
                                    : " paradas."
                            )
                        );

                        return;

                    }


                    if (evento.fase === "FALLIDO") {

                        actualizarEstadoRecalculoGlobal(
                            evento.vehiculoId +
                            " con error" +
                            indiceTexto +
                            "."
                        );


                        mostrarNotificacionAviso(
                            "error",
                            "No se pudo calcular la ruta de " +
                            evento.vehiculoId +
                            ": " +
                            acortarMensajeRecalculo(
                                evento.fallido &&
                                evento.fallido.error
                                    ? evento.fallido.error
                                    : "error desconocido"
                            )
                        );

                        return;

                    }


                    if (evento.fase === "OMITIDO") {

                        var motivoOmitido =
                            evento.omitido &&
                            evento.omitido.motivo
                                ? String(
                                    evento.omitido.motivo
                                ).toUpperCase()
                                : "";


                        actualizarEstadoRecalculoGlobal(
                            evento.vehiculoId +
                            " omitido" +
                            indiceTexto +
                            "."
                        );


                        if (motivoOmitido === "CANCELADO") {

                            mostrarNotificacionAviso(
                                "info",
                                evento.vehiculoId +
                                " omitido: cálculo cancelado."
                            );

                        } else if (motivoOmitido === "DESCARTADO") {

                            mostrarNotificacionAviso(
                                "info",
                                evento.vehiculoId +
                                " omitido: la planificación cambió durante el cálculo."
                            );

                        } else {

                            mostrarNotificacionAviso(
                                "info",
                                evento.vehiculoId +
                                " omitido: sin paradas."
                            );
                        }

                        return;

                    }


                    if (evento.fase === "CANCELADO") {

                        actualizarEstadoRecalculoGlobal(
                            evento.vehiculoId +
                            " cancelado" +
                            indiceTexto +
                            "."
                        );


                        mostrarNotificacionAviso(
                            "info",
                            evento.vehiculoId +
                            " cancelado."
                        );

                        return;

                    }


                    if (evento.fase === "CANCELADO_LOTE") {

                        actualizarEstadoRecalculoGlobal(
                            "Cancelación solicitada: " +
                            evento.cancelados +
                            " de " +
                            evento.total +
                            " vehículo(s) cancelado(s)."
                        );


                        mostrarNotificacionAviso(
                            "info",
                            "Cancelación solicitada: no se iniciarán los vehículos pendientes."
                        );

                        return;

                    }


                    if (evento.fase === "FIN") {

                        actualizarEstadoRecalculoGlobal(
                            "Recálculo terminado · " +
                            (
                                evento.resumen
                                    ? evento.resumen
                                    : "sin resultado"
                            ) +
                            "."
                        );
                    }

                }
            });


        if (!resultado) {

            mostrarNotificacionAviso(
                "error",
                "No se pudo obtener el resultado del recálculo conjunto."
            );

            return false;

        }


        if (resultado.estado === "EN_CURSO") {

            mostrarNotificacionAviso(
                "info",
                "El recálculo conjunto ya estaba en curso."
            );

            return false;

        }


        var tipo =
            "info";


        if (resultado.estado === "OK") {

            tipo = "exito";

        } else if (resultado.estado === "PARCIAL") {

            tipo = "incierto";

        } else if (resultado.estado === "ERROR") {

            tipo = "error";

        } else if (
            resultado.estado === "CANCELADO" ||
            resultado.estado === "CANCELADO_PARCIAL"
        ) {

            tipo = "info";

        }


        mostrarNotificacionAviso(
            tipo,
            construirMensajeFinalRecalculoTodos(
                resultado
            )
        );


        return resultado.estado === "OK";

    } catch (error) {

        actualizarEstadoRecalculoGlobal(
            "Recálculo interrumpido."
        );


        mostrarNotificacionAviso(
            "error",
            "No se pudo completar el recálculo conjunto: " +
            acortarMensajeRecalculo(
                error &&
                error.message
                    ? error.message
                    : "error desconocido"
            )
        );

        return false;

    } finally {

        if (boton) {

            boton.disabled =
                botonEstabaDeshabilitado;

            boton.removeAttribute(
                "aria-busy"
            );

        }


        if (botonIndividual) {

            botonIndividual.disabled =
                individualEstabaDeshabilitado;

        }


        if (textoFuerte) {

            textoFuerte.textContent =
                textoFuerteOriginal;

        }


        if (textoSecundario) {

            textoSecundario.textContent =
                textoSecundarioOriginal;

        }


        if (botonCancelar) {

            botonCancelar.hidden = true;
            botonCancelar.disabled = false;


            var fuerteCancelarFinal =
                botonCancelar.querySelector("strong");

            var secundarioCancelarFinal =
                botonCancelar.querySelector("small");


            if (fuerteCancelarFinal) {

                fuerteCancelarFinal.textContent =
                    "Cancelar recálculo";

            }


            if (secundarioCancelarFinal) {

                secundarioCancelarFinal.textContent =
                    "Detener el lote";

            }
        }


        recalculoRutasEnCurso = null;

    }
}


function configurarBotonesAcciones() {

    var confirmar =
        document.getElementById(
            "accion-confirmar"
        );


    if (confirmar) {

        confirmar.addEventListener(
            "click",
            function() {

                /*
                 * BLOQUE B5 · confirmación real de rutas, ruta a
                 * ruta y por fecha + vehículo.
                 */
                if (
                    typeof window.abrirConfirmacionRutas ===
                    "function"
                ) {

                    window.abrirConfirmacionRutas();

                    return;
                }


                alert(
                    "No se ha podido abrir la confirmación de rutas: " +
                    "la planificación no está cargada."
                );
            }
        );

    }


    var aviso =
        document.getElementById(
            "accion-aviso"
        );


    if (aviso) {

        aviso.addEventListener(
            "click",
            function() {

                abrirFormularioAviso();

            }
        );

    }


    configurarFormularioAviso();


    var recalcular =
        document.getElementById(
            "accion-recalcular"
        );


    if (recalcular) {

        recalcular.addEventListener(
            "click",
            function() {

                recalcularPlanificacionSeleccionada();

            }
        );

    }


    var recalcularTodas =
        document.getElementById(
            "accion-recalcular-todas"
        );


    if (recalcularTodas) {

        recalcularTodas.addEventListener(
            "click",
            function() {

                recalcularTodasLasRutas();

            }
        );

    }


    var cancelarRecalculo =
        document.getElementById(
            "accion-cancelar-recalculo"
        );


    if (cancelarRecalculo) {

        cancelarRecalculo.addEventListener(
            "click",
            function() {

                solicitarCancelacionLoteDesdeUI();

            }
        );

    }


    var exportar =
        document.getElementById(
            "accion-exportar"
        );


    if (exportar) {

        exportar.addEventListener(
            "click",
            function() {

                window.print();

            }
        );

    }


    var refresh =
        document.getElementById(
            "btn-refresh"
        );


    if (refresh) {

        refresh.addEventListener(
            "click",
            function() {

                refrescarVehiculos();

                renderizarAvisos();

                renderizarPlanificacion();

                actualizarHoraActualizacion();

            }
        );

    }


    var modificar =
        document.getElementById(
            "accion-modificar"
        );


    /*
     * La marca vive en el propio botón: si la función se inicializa
     * más de una vez, el listener no se duplica.
     */

    if (
        modificar &&
        !modificar.hasAttribute(
            "data-accion-modificar-conectada"
        )
    ) {

        modificar.setAttribute(
            "data-accion-modificar-conectada",
            "1"
        );


        modificar.addEventListener(
            "click",
            function() {

                abrirPlanificacionDelDia();

            }
        );

    }

}


/* ============================================================
   BOTÓN «MODIFICAR RUTAS» · GESTIÓN RÁPIDA
============================================================ */

/*
 * Lleva al panel real de planificación del día, que es donde se
 * edita la ruta: añadir, reordenar y quitar paradas.
 *
 * No cambia de vista: #vista-planificacion sigue siendo un
 * contenedor informativo, no el lugar donde se modifica la ruta.
 */

function abrirPlanificacionDelDia() {

    var panel =
        document.querySelector(
            ".panel-planificacion-dia"
        );


    if (
        !panel ||
        panel.offsetParent === null
    ) {

        mostrarNotificacionAviso(
            "info",
            "La planificación del día no está disponible en este " +
            "momento. Vuelve a la pantalla principal para modificarla."
        );


        return false;

    }


    if (
        typeof panel.scrollIntoView ===
        "function"
    ) {

        panel.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });

    }


    /*
     * #selector-vehiculos-planificacion está vacío en el HTML: el
     * selector real lo genera rutas.js dentro de #planificacion-dia
     * (.boton-selector-vehiculo-plan). Se usa ese contenedor solo si
     * fuese realmente enfocable; si no, se enfoca el vehículo activo.
     */

    var destino =
        document.getElementById(
            "selector-vehiculos-planificacion"
        );


    var contenedorEnfocable =
        destino &&
        typeof destino.focus ===
        "function" &&
        (
            destino.hasAttribute(
                "tabindex"
            ) ||
            /^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(
                destino.tagName
            )
        );


    if (!contenedorEnfocable) {

        destino =
            panel.querySelector(
                ".boton-selector-vehiculo-plan.active"
            ) ||
            panel.querySelector(
                ".boton-selector-vehiculo-plan"
            );

    }


    /*
     * Solo se enfoca: no se pulsa, así que la selección de vehículo
     * no cambia.
     */

    if (
        destino &&
        typeof destino.focus ===
        "function"
    ) {

        destino.focus({
            preventScroll: true
        });

    }


    return true;

}


/* ============================================================
   ALTA DE AVISOS
============================================================ */

var avisoEnvioEnCurso = false;

var avisoComprobacionEnCurso = false;

var avisoResultadoPendiente = false;

var avisoUltimoIntento = null;

var avisoHoraIntento = null;

var avisoEditandoId = null;

var avisoFocoOrigen = null;

var avisoEliminacionEnCurso = false;


/*
 * Margen temporal usado para no confundir un aviso histórico
 * idéntico con el alta que acaba de intentarse.
 */
var MARGEN_RELOJ_AVISO_INCIERTO_MS =
    5 * 60 * 1000;


function configurarFormularioAviso() {

    var formulario =
        document.getElementById(
            "formulario-aviso"
        );


    if (!formulario) {
        return;
    }


    formulario.addEventListener(
        "submit",
        enviarFormularioAviso
    );


    var cancelar =
        document.getElementById(
            "cancelar-aviso"
        );


    if (cancelar) {

        cancelar.addEventListener(
            "click",
            function() {

                cerrarFormularioAviso();

            }
        );

    }


    var cerrar =
        document.getElementById(
            "cerrar-modal-aviso"
        );


    if (cerrar) {

        cerrar.addEventListener(
            "click",
            function() {

                cerrarFormularioAviso();

            }
        );

    }


    var fondo =
        document.querySelector(
            "[data-cerrar-aviso='true']"
        );


    if (fondo) {

        fondo.addEventListener(
            "click",
            function() {

                cerrarFormularioAviso();

            }
        );

    }


    var comprobar =
        document.getElementById(
            "aviso-comprobar"
        );


    if (comprobar) {

        comprobar.addEventListener(
            "click",
            comprobarAvisoIncierto
        );

    }


    var punto =
        document.getElementById(
            "aviso-punto"
        );


    if (punto) {

        punto.addEventListener(
            "change",
            function() {

                actualizarInfoPuntoAviso();

                ocultarMensajeAviso();

            }
        );

    }


    var campos =
        [
            "aviso-especie",
            "aviso-cantidad",
            "aviso-colaborador",
            "aviso-observaciones"
        ];


    campos.forEach(
        function(id) {

            var campo =
                document.getElementById(
                    id
                );


            if (campo) {

                campo.addEventListener(
                    "input",
                    function() {

                        ocultarMensajeAviso();

                    }
                );

            }

        }
    );


    document.addEventListener(
        "keydown",
        function(evento) {

            if (evento.key !== "Escape") {
                return;
            }


            var modal =
                document.getElementById(
                    "modal-aviso"
                );


            if (
                modal &&
                !modal.classList.contains(
                    "oculto"
                )
            ) {

                cerrarFormularioAviso();

            }

        }
    );

}


function recordarFocoAviso() {

    var activo =
        document.activeElement;


    avisoFocoOrigen =
        activo &&
        activo !== document.body
            ? activo
            : null;

}


/*
 * Devuelve el foco ANTES de ocultar el diálogo. Si el botón que
 * lo abrió ya no existe (por ejemplo, tras refrescar la lista),
 * se usa la acción rápida de avisos como destino seguro.
 */
function devolverFocoAviso() {

    var destino =
        avisoFocoOrigen;


    avisoFocoOrigen = null;


    var modal =
        document.getElementById(
            "modal-aviso"
        );


    var raiz =
        document.documentElement ||
        document.body;


    if (
        destino &&
        raiz &&
        typeof raiz.contains === "function" &&
        raiz.contains(destino) &&
        (!modal || !modal.contains(destino)) &&
        !destino.disabled &&
        typeof destino.focus === "function"
    ) {

        destino.focus();

        return;

    }


    var alternativa =
        document.getElementById(
            "accion-aviso"
        );


    if (
        alternativa &&
        !alternativa.disabled &&
        typeof alternativa.focus === "function"
    ) {

        alternativa.focus();

    }

}


var avisoNotificacionTemporizador = null;


function mostrarNotificacionAviso(tipo, texto) {

    var elemento =
        document.getElementById(
            "notificacion-aviso"
        );


    if (!elemento) {

        elemento =
            document.createElement(
                "div"
            );

        elemento.id =
            "notificacion-aviso";

        elemento.setAttribute(
            "role",
            "status"
        );

        elemento.setAttribute(
            "aria-live",
            "polite"
        );


        document.body.appendChild(
            elemento
        );

    }


    elemento.className =
        "notificacion-aviso " +
        String(
            tipo || "info"
        );


    elemento.textContent =
        String(
            texto || ""
        );


    elemento.hidden =
        false;


    if (avisoNotificacionTemporizador) {

        window.clearTimeout(
            avisoNotificacionTemporizador
        );

    }


    avisoNotificacionTemporizador =
        window.setTimeout(
            function() {

                elemento.hidden =
                    true;

            },
            6000
        );

}


function enfocarBotonEdicionAviso(idAviso) {

    if (
        typeof document.querySelectorAll !==
        "function"
    ) {
        return;
    }


    var botones =
        document.querySelectorAll(
            ".boton-editar-aviso"
        );


    for (
        var indice = 0;
        indice < botones.length;
        indice += 1
    ) {

        if (
            String(
                botones[indice].dataset.avisoId
            ) ===
            String(idAviso)
        ) {

            botones[indice].focus();

            return;

        }

    }

}


function obtenerIdAvisoAplicacion(aviso) {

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


function buscarAvisoAplicacionPorId(idAviso) {

    var datos =
        window.DATOS_MOCK || {};


    var avisos =
        Array.isArray(datos.AVISOS)
            ? datos.AVISOS
            : [];


    return (
        avisos.find(
            function(aviso) {

                return (
                    String(
                        obtenerIdAvisoAplicacion(
                            aviso
                        )
                    ) ===
                    String(idAviso)
                );

            }
        ) ||
        null
    );

}


function obtenerPuntoIdAvisoAplicacion(aviso) {

    if (!aviso) {
        return "";
    }


    return String(
        aviso.punto_id ||
        aviso.puntoId ||
        aviso.id_punto ||
        ""
    ).trim();

}


function refrescarAvisosAplicacion() {

    if (
        typeof renderizarAvisos ===
        "function"
    ) {

        renderizarAvisos();

    }


    if (
        typeof renderizarAvisosPendientes ===
        "function"
    ) {

        renderizarAvisosPendientes();

    }


    if (
        typeof dibujarAvisos ===
        "function"
    ) {

        dibujarAvisos();

    }

}


function abrirFormularioAviso() {

    var modal =
        document.getElementById(
            "modal-aviso"
        );


    if (!modal) {
        return;
    }


    recordarFocoAviso();


    avisoEditandoId = null;

    avisoEnvioEnCurso = false;

    avisoComprobacionEnCurso = false;


    var formulario =
        document.getElementById(
            "formulario-aviso"
        );


    if (formulario) {

        formulario.reset();

    }


    var titulo =
        document.getElementById(
            "modal-aviso-titulo"
        );


    if (titulo) {

        titulo.textContent =
            "Nuevo aviso";

    }


    var botonGuardar =
        document.getElementById(
            "guardar-aviso"
        );


    if (botonGuardar) {

        botonGuardar.textContent =
            "Guardar aviso";

    }


    var botonCerrar =
        document.getElementById(
            "cerrar-modal-aviso"
        );


    if (botonCerrar) {

        botonCerrar.setAttribute(
            "aria-label",
            "Cerrar formulario de aviso"
        );

    }


    /*
     * Un resultado incierto debe sobrevivir al cierre y a la
     * reapertura del modal. No se borran avisoResultadoPendiente,
     * avisoUltimoIntento ni avisoHoraIntento.
     */
    if (avisoResultadoPendiente) {

        mostrarMensajeAviso(
            "incierto",
            "Hay un alta pendiente de comprobación. Pulsa " +
            "«Comprobar aviso» para consultar si llegó a guardarse."
        );


        if (avisoUltimoIntento) {

            mostrarBotonComprobarAviso();

        } else {

            ocultarBotonComprobarAviso();

        }

    } else {

        ocultarMensajeAviso();

        ocultarBotonComprobarAviso();

    }


    poblarPuntosAviso();

    restaurarIntentoAvisoPendiente();

    actualizarInfoPuntoAviso();


    modal.classList.remove(
        "oculto"
    );

    modal.setAttribute(
        "aria-hidden",
        "false"
    );


    document.body.classList.add(
        "modal-aviso-abierto"
    );


    var punto =
        document.getElementById(
            "aviso-punto"
        );


    if (
        punto &&
        !punto.disabled
    ) {

        punto.focus();

    }

}


function cerrarFormularioAviso(forzarCierre) {

    if (
        !forzarCierre &&
        (
            avisoEnvioEnCurso ||
            avisoComprobacionEnCurso
        )
    ) {
        return;
    }


    var modal =
        document.getElementById(
            "modal-aviso"
        );


    if (!modal) {
        return;
    }


    /*
     * El foco debe salir del diálogo antes de aplicar
     * aria-hidden="true". Si el botón de origen ya no existe,
     * devolverFocoAviso usa la acción rápida de avisos.
     */
    devolverFocoAviso();


    modal.classList.add(
        "oculto"
    );

    modal.setAttribute(
        "aria-hidden",
        "true"
    );


    document.body.classList.remove(
        "modal-aviso-abierto"
    );


    var formulario =
        document.getElementById(
            "formulario-aviso"
        );


    if (formulario) {

        formulario.reset();

    }


    avisoEditandoId = null;


    var titulo =
        document.getElementById(
            "modal-aviso-titulo"
        );


    if (titulo) {

        titulo.textContent =
            "Nuevo aviso";

    }


    var botonGuardar =
        document.getElementById(
            "guardar-aviso"
        );


    if (botonGuardar) {

        botonGuardar.textContent =
            "Guardar aviso";

    }


    var botonCerrar =
        document.getElementById(
            "cerrar-modal-aviso"
        );


    if (botonCerrar) {

        botonCerrar.setAttribute(
            "aria-label",
            "Cerrar formulario de aviso"
        );

    }


    /*
     * No se borran avisoResultadoPendiente, avisoUltimoIntento ni
     * avisoHoraIntento: el intento incierto debe seguir disponible
     * al reabrir el modal. Es estado en memoria y no se persiste.
     */
    ocultarMensajeAviso();

    ocultarBotonComprobarAviso();

    actualizarInfoPuntoAviso();

    actualizarBotonGuardarAviso();

}


function establecerValorCampoAviso(idCampo, valor) {

    var campo =
        document.getElementById(
            idCampo
        );


    if (!campo) {
        return;
    }


    campo.value =
        valor === null ||
        valor === undefined
            ? ""
            : String(valor);

}


function aplicarDatosAvisoEnMemoria(
    datos,
    avisoRespuesta,
    punto
) {

    var almacen =
        window.DATOS_MOCK;


    if (
        !almacen ||
        !Array.isArray(almacen.AVISOS) ||
        !datos ||
        !datos.punto_id
    ) {

        return null;

    }


    var id =
        avisoEditandoId;


    var indice =
        almacen.AVISOS.findIndex(
            function(elemento) {

                return (
                    String(
                        obtenerIdAvisoAplicacion(
                            elemento
                        )
                    ) ===
                    String(id)
                );

            }
        );


    if (indice < 0) {
        return null;
    }


    var actual =
        almacen.AVISOS[indice];


    var latitud =
        null;

    var longitud =
        null;

    var nombrePunto =
        String(
            datos.punto_id
        );


    var coordenadasPunto =
        obtenerCoordenadasPuntoAviso(
            punto
        );


    if (coordenadasPunto.valido) {

        latitud =
            coordenadasPunto.lat;


        longitud =
            coordenadasPunto.lng;

    }


    if (punto) {

        nombrePunto =
            String(
                punto.nombre ||
                punto.nombre_punto ||
                datos.punto_id
            ).trim();

    }


    var actualizado =
        Object.assign(
            {},
            actual,
            {
                id_aviso:
                    String(id),
                id:
                    String(id),
                punto_id:
                    datos.punto_id,
                puntoId:
                    datos.punto_id,
                punto:
                    nombrePunto,
                especie_indicada:
                    datos.especie_indicada,
                especie:
                    datos.especie_indicada,
                especie_reportada:
                    datos.especie_indicada,
                numero_animales:
                    datos.numero_animales,
                cantidad:
                    datos.numero_animales,
                informacion_colaborador:
                    datos.informacion_colaborador || "",
                observaciones:
                    datos.observaciones || "",
                latitud:
                    latitud,
                longitud:
                    longitud
            }
        );


    if (
        avisoRespuesta &&
        avisoRespuesta.estado !== undefined
    ) {

        actualizado.estado =
            avisoRespuesta.estado;

    }


    if (
        avisoRespuesta &&
        avisoRespuesta.fecha_hora_aviso !== undefined
    ) {

        actualizado.fecha_hora_aviso =
            avisoRespuesta.fecha_hora_aviso;

    }


    almacen.AVISOS[indice] =
        actualizado;


    return actualizado;

}


function abrirFormularioEdicionAviso(avisoId) {

    var aviso =
        buscarAvisoAplicacionPorId(
            avisoId
        );


    if (!aviso) {

        mostrarNotificacionAviso(
            "error",
            "No se ha encontrado el aviso seleccionado."
        );

        return;

    }


    var estado =
        String(
            aviso.estado || "PENDIENTE"
        )
            .trim()
            .toUpperCase();


    if (
        estado &&
        estado !== "PENDIENTE"
    ) {

        mostrarNotificacionAviso(
            "error",
            "Solo se pueden editar avisos pendientes."
        );

        return;

    }


    var id =
        String(
            obtenerIdAvisoAplicacion(
                aviso
            )
        );


    if (!id) {

        mostrarNotificacionAviso(
            "error",
            "El aviso no tiene un identificador válido."
        );

        return;

    }


    abrirFormularioAviso();


    avisoEditandoId =
        id;


    var puntoId =
        obtenerPuntoIdAvisoAplicacion(
            aviso
        );


    poblarPuntosAviso(
        puntoId
    );


    establecerValorCampoAviso(
        "aviso-punto",
        puntoId
    );


    establecerValorCampoAviso(
        "aviso-especie",
        aviso.especie_indicada ||
        aviso.especie_reportada ||
        aviso.especie ||
        ""
    );


    establecerValorCampoAviso(
        "aviso-cantidad",
        aviso.numero_animales !== undefined
            ? aviso.numero_animales
            : aviso.cantidad
    );


    establecerValorCampoAviso(
        "aviso-colaborador",
        aviso.informacion_colaborador ||
        ""
    );


    establecerValorCampoAviso(
        "aviso-observaciones",
        aviso.observaciones ||
        ""
    );


    var titulo =
        document.getElementById(
            "modal-aviso-titulo"
        );


    if (titulo) {

        titulo.textContent =
            "Editar aviso " +
            id;

    }


    var guardar =
        document.getElementById(
            "guardar-aviso"
        );


    if (guardar) {

        guardar.textContent =
            "Guardar cambios";

    }


    var cerrar =
        document.getElementById(
            "cerrar-modal-aviso"
        );


    if (cerrar) {

        cerrar.setAttribute(
            "aria-label",
            "Cerrar formulario de edición de aviso"
        );

    }


    ocultarMensajeAviso();

    ocultarBotonComprobarAviso();

    actualizarInfoPuntoAviso();

    actualizarBotonGuardarAviso();


    var especie =
        document.getElementById(
            "aviso-especie"
        );


    if (
        especie &&
        typeof especie.focus === "function"
    ) {

        especie.focus();

    }

}


async function eliminarAvisoAplicacion(avisoId) {

    var id =
        String(
            avisoId || ""
        ).trim();


    if (!id || avisoEliminacionEnCurso) {
        return;
    }


    var aviso =
        buscarAvisoAplicacionPorId(
            id
        );


    if (!aviso) {

        mostrarNotificacionAviso(
            "error",
            "No se ha encontrado el aviso seleccionado."
        );

        return;

    }


    var estado =
        String(
            aviso.estado || "PENDIENTE"
        )
            .trim()
            .toUpperCase();


    if (
        estado &&
        estado !== "PENDIENTE"
    ) {

        mostrarNotificacionAviso(
            "error",
            "Solo se pueden eliminar avisos pendientes."
        );

        return;

    }


    var punto =
        aviso.punto ||
        aviso.nombre_punto ||
        aviso.punto_id ||
        "sin punto";


    var confirmado =
        window.confirm(
            "¿Eliminar el aviso " +
            id +
            " (" +
            punto +
            ")?\n\n" +
            "Esta acción no se puede deshacer."
        );


    if (!confirmado) {
        return;
    }


    avisoEliminacionEnCurso =
        true;


    try {

        var respuesta =
            await API.eliminarAviso(
                id
            );


        if (
            respuesta &&
            respuesta.ok &&
            respuesta.eliminado === true
        ) {

            var almacen =
                window.DATOS_MOCK;


            if (
                almacen &&
                Array.isArray(
                    almacen.AVISOS
                )
            ) {

                almacen.AVISOS =
                    almacen.AVISOS.filter(
                        function(elemento) {

                            return (
                                String(
                                    obtenerIdAvisoAplicacion(
                                        elemento
                                    )
                                ) !==
                                id
                            );

                        }
                    );

            }


            refrescarAvisosAplicacion();


            mostrarNotificacionAviso(
                "exito",
                "Aviso " +
                id +
                " eliminado correctamente."
            );


            var accion =
                document.getElementById(
                    "accion-aviso"
                );


            if (accion) {

                accion.focus();

            }


            return;

        }


        mostrarNotificacionAviso(
            "error",
            (
                respuesta &&
                respuesta.error
            ) ||
            "No se ha podido eliminar el aviso."
        );

    } catch (error) {

        mostrarNotificacionAviso(
            "error",
            "No se ha podido confirmar la eliminación. " +
            "El aviso se mantiene en la lista."
        );

    } finally {

        avisoEliminacionEnCurso =
            false;

    }

}


function obtenerIdPuntoParaAviso(punto) {

    if (!punto) {
        return "";
    }


    if (punto.id_punto !== undefined) {
        return punto.id_punto;
    }


    if (punto.id !== undefined) {
        return punto.id;
    }


    if (punto.ID_PUNTO !== undefined) {
        return punto.ID_PUNTO;
    }


    return "";
}


function obtenerTodosPuntosAviso() {

    var datos =
        window.DATOS_MOCK || {};


    return Array.isArray(
        datos.PUNTOS_RECOGIDA
    )
        ? datos.PUNTOS_RECOGIDA
        : [];

}


function puntoAvisoEstaActivo(punto) {

    if (!punto) {
        return false;
    }


    var activo =
        punto.activo;


    if (activo === false || activo === 0) {
        return false;
    }


    if (typeof activo === "string") {

        var valor =
            activo.trim().toLowerCase();


        if (
            [
                "false",
                "0",
                "no",
                "n",
                "inactivo",
                "inactiva"
            ].indexOf(valor) !== -1
        ) {

            return false;

        }

    }


    return true;

}


function obtenerPuntosDisponiblesAviso() {

    return obtenerTodosPuntosAviso()
        .filter(
            function(punto) {

                var id =
                    String(
                        obtenerIdPuntoParaAviso(
                            punto
                        )
                    ).trim();


                if (!id) {
                    return false;
                }


                return puntoAvisoEstaActivo(
                    punto
                );

            }
        )
        .sort(
            function(a, b) {

                var nombreA =
                    String(
                        a.nombre ||
                        a.nombre_punto ||
                        ""
                    );


                var nombreB =
                    String(
                        b.nombre ||
                        b.nombre_punto ||
                        ""
                    );


                return nombreA.localeCompare(
                    nombreB,
                    "es"
                );

            }
        );

}


function buscarPuntoAvisoPorId(puntoId) {

    if (
        puntoId === null ||
        puntoId === undefined ||
        String(puntoId).trim() === ""
    ) {

        return null;

    }


    return (
        obtenerTodosPuntosAviso()
            .find(
                function(punto) {

                    return (
                        String(
                            obtenerIdPuntoParaAviso(
                                punto
                            )
                        ) ===
                        String(puntoId)
                    );

                }
            ) ||
        null
    );

}


function primerNumeroCoordenadaAviso(valores) {

    for (
        var indice = 0;
        indice < valores.length;
        indice += 1
    ) {

        var valor =
            valores[indice];


        if (
            valor === null ||
            valor === undefined ||
            (
                typeof valor === "string" &&
                valor.trim() === ""
            )
        ) {

            continue;

        }


        var numero =
            Number(
                String(valor)
                    .replace(",", ".")
                    .trim()
            );


        if (Number.isFinite(numero)) {

            return numero;

        }

    }


    return NaN;

}


function obtenerCoordenadasPuntoAviso(punto) {

    if (!punto) {

        return {
            lat: null,
            lng: null,
            valido: false
        };

    }


    var lat =
        primerNumeroCoordenadaAviso([
            punto.latitud,
            punto.lat,
            punto.latitude,
            punto.y
        ]);


    var lng =
        primerNumeroCoordenadaAviso([
            punto.longitud,
            punto.lng,
            punto.lon,
            punto.x
        ]);


    if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
    ) {

        return {
            lat: lat,
            lng: lng,
            valido: true
        };

    }


    return {
        lat: null,
        lng: null,
        valido: false
    };

}


function tieneCoordenadasPuntoAviso(punto) {

    return obtenerCoordenadasPuntoAviso(
        punto
    ).valido;

}


function obtenerPuntosFormularioAviso(puntoSeleccionadoId) {

    var puntos =
        obtenerPuntosDisponiblesAviso()
            .slice();


    var idSeleccionado =
        String(
            puntoSeleccionadoId || ""
        ).trim();


    if (!idSeleccionado) {

        return puntos;

    }


    var yaIncluido =
        puntos.some(
            function(punto) {

                return (
                    String(
                        obtenerIdPuntoParaAviso(
                            punto
                        )
                    ).trim() ===
                    idSeleccionado
                );

            }
        );


    if (!yaIncluido) {

        var puntoActual =
            buscarPuntoAvisoPorId(
                idSeleccionado
            );


        if (puntoActual) {

            puntos.push(
                puntoActual
            );

        }

    }


    return puntos;

}


function poblarPuntosAviso(puntoSeleccionadoId) {

    var select =
        document.getElementById(
            "aviso-punto"
        );


    var guardar =
        document.getElementById(
            "guardar-aviso"
        );


    if (!select) {
        return;
    }


    select.innerHTML = "";


    var marcador =
        document.createElement(
            "option"
        );


    marcador.value = "";

    marcador.textContent =
        "Seleccionar punto...";


    select.appendChild(
        marcador
    );


    var idSeleccionado =
        String(
            puntoSeleccionadoId || ""
        ).trim();


    var puntos =
        obtenerPuntosFormularioAviso(
            idSeleccionado
        );


    if (puntos.length === 0) {

        var sinPuntos =
            document.createElement(
                "option"
            );


        sinPuntos.value = "";

        sinPuntos.textContent =
            "No hay puntos disponibles";


        select.appendChild(
            sinPuntos
        );


        select.disabled = true;


        if (guardar) {

            guardar.disabled = true;

        }


        mostrarMensajeAviso(
            "error",
            "No hay puntos de recogida disponibles. No se puede crear un aviso."
        );


        return;

    }


    puntos.forEach(
        function(punto) {

            var opcion =
                document.createElement(
                    "option"
                );


            var id =
                String(
                    obtenerIdPuntoParaAviso(
                        punto
                    )
                );


            var nombre =
                String(
                    punto.nombre ||
                    punto.nombre_punto ||
                    id
                ).trim();


            var municipio =
                String(
                    punto.municipio ||
                    ""
                ).trim();


            var texto =
                nombre;


            if (municipio) {

                texto +=
                    " · " +
                    municipio;

            }


            if (!tieneCoordenadasPuntoAviso(punto)) {

                texto +=
                    " (sin coordenadas)";

            }


            if (!puntoAvisoEstaActivo(punto)) {

                texto +=
                    " (inactivo)";

            }


            opcion.value = id;

            opcion.textContent = texto;


            select.appendChild(
                opcion
            );

        }
    );


    if (idSeleccionado) {

        select.value =
            idSeleccionado;

    }


    select.disabled = false;


    actualizarBotonGuardarAviso();

}


function actualizarBotonGuardarAviso() {

    var guardar =
        document.getElementById(
            "guardar-aviso"
        );


    if (!guardar) {
        return;
    }


    var select =
        document.getElementById(
            "aviso-punto"
        );


    var idPuntoSeleccionado =
        avisoEditandoId
            ? obtenerPuntoIdAvisoAplicacion(
                buscarAvisoAplicacionPorId(
                    avisoEditandoId
                )
            )
            : (
                select
                    ? String(
                        select.value || ""
                    ).trim()
                    : ""
            );


    var sinPuntos =
        obtenerPuntosFormularioAviso(
            idPuntoSeleccionado
        ).length === 0;


    guardar.disabled =
        avisoEnvioEnCurso ||
        avisoComprobacionEnCurso ||
        (
            avisoResultadoPendiente &&
            !avisoEditandoId
        ) ||
        sinPuntos;


    actualizarIndicadorAvisoPendiente();

}


/*
 * Refleja en la acción rápida si existe un alta pendiente de
 * comprobación. El estado sigue viviendo solo en memoria.
 */
function actualizarIndicadorAvisoPendiente() {

    var boton =
        document.getElementById(
            "accion-aviso"
        );


    if (!boton) {
        return;
    }


    var texto =
        boton.querySelector(
            "small"
        );


    if (!texto) {
        return;
    }


    texto.textContent =
        avisoResultadoPendiente
            ? "Revisar alta pendiente"
            : "Registrar una nueva recogida";

}


/*
 * Restaura en el formulario los datos del intento incierto para
 * que el operador pueda revisarlos al reabrir el modal.
 */
function restaurarIntentoAvisoPendiente() {

    if (
        !avisoResultadoPendiente ||
        !avisoUltimoIntento
    ) {

        return;

    }


    var punto =
        document.getElementById(
            "aviso-punto"
        );


    if (
        punto &&
        avisoUltimoIntento.punto_id !== undefined
    ) {

        punto.value =
            String(
                avisoUltimoIntento.punto_id
            );

    }


    var especie =
        document.getElementById(
            "aviso-especie"
        );


    if (especie) {

        especie.value =
            avisoUltimoIntento.especie_indicada ||
            "";

    }


    var cantidad =
        document.getElementById(
            "aviso-cantidad"
        );


    if (
        cantidad &&
        avisoUltimoIntento.numero_animales !== undefined
    ) {

        cantidad.value =
            String(
                avisoUltimoIntento.numero_animales
            );

    }


    var colaborador =
        document.getElementById(
            "aviso-colaborador"
        );


    if (colaborador) {

        colaborador.value =
            avisoUltimoIntento.informacion_colaborador ||
            "";

    }


    var observaciones =
        document.getElementById(
            "aviso-observaciones"
        );


    if (observaciones) {

        observaciones.value =
            avisoUltimoIntento.observaciones ||
            "";

    }

}


function obtenerPuntoSeleccionadoAviso() {

    var select =
        document.getElementById(
            "aviso-punto"
        );


    if (
        !select ||
        !select.value
    ) {

        return null;

    }


    return buscarPuntoAvisoPorId(
        select.value
    );

}


function actualizarInfoPuntoAviso() {

    var info =
        document.getElementById(
            "aviso-punto-info"
        );


    if (!info) {
        return;
    }


    var punto =
        obtenerPuntoSeleccionadoAviso();


    if (!punto) {

        info.textContent =
            "Selecciona un punto existente.";

        return;

    }


    var partes = [];


    var municipio =
        String(
            punto.municipio ||
            ""
        ).trim();


    if (municipio) {

        partes.push(
            municipio
        );

    }


    var coordenadasPunto =
        obtenerCoordenadasPuntoAviso(
            punto
        );


    if (coordenadasPunto.valido) {

        partes.push(
            "Coordenadas: " +
            coordenadasPunto.lat +
            ", " +
            coordenadasPunto.lng
        );

    } else {

        partes.push(
            "Sin coordenadas registradas"
        );

    }


    info.textContent =
        partes.join(
            " · "
        );

}


function validarFormularioAviso() {

    var select =
        document.getElementById(
            "aviso-punto"
        );


    var especie =
        document.getElementById(
            "aviso-especie"
        );


    var cantidad =
        document.getElementById(
            "aviso-cantidad"
        );


    var puntoId =
        select
            ? String(
                select.value
            ).trim()
            : "";


    if (!puntoId) {

        return {
            ok: false,
            campo: select,
            error:
                "Selecciona un punto de recogida."
        };

    }


    var punto =
        buscarPuntoAvisoPorId(
            puntoId
        );


    if (!punto) {

        return {
            ok: false,
            campo: select,
            error:
                "El punto de recogida seleccionado no es válido."
        };

    }


    var especieIndicada =
        especie
            ? String(
                especie.value
            ).trim()
            : "";


    if (!especieIndicada) {

        return {
            ok: false,
            campo: especie,
            error:
                "Indica la especie."
        };

    }


    var numeroAnimales =
        cantidad
            ? Number(
                cantidad.value
            )
            : NaN;


    if (
        !Number.isInteger(
            numeroAnimales
        ) ||
        numeroAnimales <= 0
    ) {

        return {
            ok: false,
            campo: cantidad,
            error:
                "El número de animales debe ser un entero positivo."
        };

    }


    var colaborador =
        document.getElementById(
            "aviso-colaborador"
        );


    var observaciones =
        document.getElementById(
            "aviso-observaciones"
        );


    return {
        ok: true,
        punto: punto,
        datos: {
            punto_id:
                puntoId,
            especie_indicada:
                especieIndicada,
            numero_animales:
                numeroAnimales,
            informacion_colaborador:
                colaborador
                    ? String(
                        colaborador.value
                    ).trim()
                    : "",
            observaciones:
                observaciones
                    ? String(
                        observaciones.value
                    ).trim()
                    : ""
        }
    };

}


async function enviarEdicionAviso(validacion) {

    var idAviso =
        String(
            avisoEditandoId || ""
        );


    if (!idAviso) {
        return;
    }


    avisoEnvioEnCurso =
        true;


    var guardar =
        document.getElementById(
            "guardar-aviso"
        );


    var cancelar =
        document.getElementById(
            "cancelar-aviso"
        );


    var cerrar =
        document.getElementById(
            "cerrar-modal-aviso"
        );


    if (guardar) {

        guardar.disabled =
            true;

        guardar.textContent =
            "Guardando...";

    }


    if (cancelar) {

        cancelar.disabled =
            true;

    }


    if (cerrar) {

        cerrar.disabled =
            true;

    }


    mostrarMensajeAviso(
        "info",
        "Guardando cambios..."
    );


    try {

        var respuesta =
            await API.actualizarAviso(
                idAviso,
                validacion.datos
            );


        if (
            respuesta &&
            respuesta.ok &&
            respuesta.actualizado === true
        ) {

            aplicarDatosAvisoEnMemoria(
                validacion.datos,
                respuesta.aviso,
                validacion.punto
            );


            refrescarAvisosAplicacion();


            cerrarFormularioAviso(
                true
            );


            mostrarNotificacionAviso(
                "exito",
                "Aviso " +
                idAviso +
                " actualizado correctamente."
            );


            enfocarBotonEdicionAviso(
                idAviso
            );


            return;

        }


        if (
            respuesta &&
            respuesta.incierto
        ) {

            mostrarMensajeAviso(
                "incierto",
                respuesta.error ||
                "No se ha podido confirmar si el aviso se actualizó. " +
                "Revisa la lista antes de volver a intentarlo."
            );

            return;

        }


        mostrarMensajeAviso(
            "error",
            (
                respuesta &&
                respuesta.error
            ) ||
            "No se ha podido actualizar el aviso."
        );

    } catch (error) {

        mostrarMensajeAviso(
            "incierto",
            "No se ha podido confirmar si el aviso se actualizó. " +
            "Revisa la lista antes de volver a intentarlo."
        );

    } finally {

        avisoEnvioEnCurso =
            false;


        var modal =
            document.getElementById(
                "modal-aviso"
            );


        var modalAbierto =
            modal &&
            !modal.classList.contains(
                "oculto"
            );


        if (guardar && modalAbierto) {

            guardar.textContent =
                "Guardar cambios";

        }


        if (cancelar) {

            cancelar.disabled =
                false;

        }


        if (cerrar) {

            cerrar.disabled =
                false;

        }


        actualizarBotonGuardarAviso();

    }

}


async function enviarFormularioAviso(evento) {

    evento.preventDefault();


    /*
     * Mientras se comprueba un resultado incierto no se permite
     * reenviar la misma operación de forma inadvertida. La edición
     * de otro aviso usa su propio identificador y no se bloquea por
     * un alta pendiente.
     */
    if (
        avisoEnvioEnCurso ||
        avisoComprobacionEnCurso ||
        (
            avisoResultadoPendiente &&
            !avisoEditandoId
        )
    ) {

        return;

    }


    var validacion =
        validarFormularioAviso();


    if (!validacion.ok) {

        mostrarMensajeAviso(
            "error",
            validacion.error
        );


        if (
            validacion.campo &&
            typeof validacion.campo.focus ===
            "function"
        ) {

            validacion.campo.focus();

        }


        return;

    }


    if (avisoEditandoId) {

        await enviarEdicionAviso(
            validacion
        );

        return;

    }


    avisoEnvioEnCurso = true;

    avisoResultadoPendiente = false;

    avisoUltimoIntento = validacion.datos;

    avisoHoraIntento = Date.now();


    ocultarBotonComprobarAviso();


    var guardar =
        document.getElementById(
            "guardar-aviso"
        );


    var cancelar =
        document.getElementById(
            "cancelar-aviso"
        );


    var cerrar =
        document.getElementById(
            "cerrar-modal-aviso"
        );


    if (guardar) {

        guardar.disabled = true;

        guardar.textContent =
            "Guardando...";

    }


    if (cancelar) {

        cancelar.disabled = true;

    }


    if (cerrar) {

        cerrar.disabled = true;

    }


    mostrarMensajeAviso(
        "info",
        "Guardando aviso..."
    );


    try {

        var respuesta =
            await API.crearAviso(
                validacion.datos
            );


        if (
            respuesta &&
            respuesta.ok &&
            respuesta.aviso &&
            respuesta.aviso.id_aviso
        ) {

            var aviso =
                respuesta.aviso;


            var idAvisoCreado =
                String(
                    aviso.id_aviso
                );


            registrarAvisoCreado(
                aviso,
                validacion.punto
            );


            avisoResultadoPendiente = false;

            avisoUltimoIntento = null;

            avisoHoraIntento = null;

            ocultarBotonComprobarAviso();


            cerrarFormularioAviso(
                true
            );


            mostrarNotificacionAviso(
                "exito",
                "Aviso " +
                idAvisoCreado +
                " creado correctamente."
            );


            enfocarBotonEdicionAviso(
                idAvisoCreado
            );


        } else if (
            respuesta &&
            respuesta.incierto
        ) {

            /*
             * Si el backend confirma que la fila se escribió y
             * devuelve el identificador, se incorpora a la lista
             * en memoria, pero el mensaje sigue indicando que la
             * respuesta no llegó completa.
             */
            var mensajeIncierto =
                respuesta.error ||
                "No se ha podido confirmar si el aviso se guardó.";


            if (
                respuesta.guardado === true &&
                respuesta.aviso &&
                respuesta.aviso.id_aviso
            ) {

                registrarAvisoCreado(
                    respuesta.aviso,
                    validacion.punto
                );


                mensajeIncierto =
                    "El aviso " +
                    respuesta.aviso.id_aviso +
                    " se ha guardado, pero la respuesta no llegó " +
                    "completa. Comprueba que aparece en la lista " +
                    "antes de crear otro aviso.";

            } else {

                mensajeIncierto +=
                    " Comprueba si ya existe antes de volver a " +
                    "intentarlo.";

            }


            avisoResultadoPendiente = true;


            mostrarMensajeAviso(
                "incierto",
                mensajeIncierto
            );


            mostrarBotonComprobarAviso();


        } else if (
            respuesta &&
            respuesta.ok
        ) {

            avisoResultadoPendiente = true;


            mostrarMensajeAviso(
                "incierto",
                "El servidor no ha confirmado el identificador del aviso. " +
                "Comprueba si ya existe antes de volver a intentarlo."
            );


            mostrarBotonComprobarAviso();


        } else {

            mostrarMensajeAviso(
                "error",
                (
                    respuesta &&
                    respuesta.error
                ) ||
                "No se ha podido crear el aviso."
            );


            avisoResultadoPendiente = false;

            avisoUltimoIntento = null;

            avisoHoraIntento = null;

            ocultarBotonComprobarAviso();

        }

    } catch (error) {

        avisoResultadoPendiente = true;


        mostrarMensajeAviso(
            "incierto",
            "No se ha podido confirmar si el aviso se guardó. " +
            "Comprueba si ya existe antes de volver a intentarlo."
        );


        mostrarBotonComprobarAviso();

    } finally {

        avisoEnvioEnCurso = false;


        if (guardar) {

            guardar.textContent =
                "Guardar aviso";

        }


        if (cancelar) {

            cancelar.disabled = false;

        }


        if (cerrar) {

            cerrar.disabled = false;

        }


        actualizarBotonGuardarAviso();

    }

}


function crearAvisoParaMemoria(aviso, punto) {

    var id =
        aviso.id_aviso !== undefined
            ? String(
                aviso.id_aviso
            )
            : String(
                aviso.id || ""
            );


    var puntoId =
        aviso.punto_id ||
        aviso.puntoId ||
        aviso.id_punto ||
        "";


    var latitud = null;

    var longitud = null;


    var coordenadasPunto =
        obtenerCoordenadasPuntoAviso(
            punto
        );


    if (coordenadasPunto.valido) {

        latitud =
            coordenadasPunto.lat;


        longitud =
            coordenadasPunto.lng;

    }


    var cantidad =
        aviso.numero_animales !== undefined
            ? Number(
                aviso.numero_animales
            )
            : Number(
                aviso.cantidad
            );


    if (
        !Number.isFinite(
            cantidad
        ) ||
        cantidad <= 0
    ) {

        cantidad = 1;

    }


    return {

        id_aviso:
            id,

        id:
            id,

        puntoId:
            puntoId,

        punto_id:
            puntoId,

        punto:
            punto
                ? String(
                    punto.nombre ||
                    punto.nombre_punto ||
                    puntoId
                )
                : "",

        especie_indicada:
            aviso.especie_indicada ||
            aviso.especie ||
            aviso.especie_reportada ||
            "Especie no determinada",

        especie:
            aviso.especie_indicada ||
            aviso.especie ||
            aviso.especie_reportada ||
            "Especie no determinada",

        especie_reportada:
            aviso.especie_indicada ||
            aviso.especie_reportada ||
            aviso.especie ||
            "Especie no determinada",

        cantidad:
            cantidad,

        numero_animales:
            cantidad,

        telefono:
            aviso.telefono ||
            aviso.telefono_contacto ||
            "",

        informacion_colaborador:
            aviso.informacion_colaborador ||
            "",

        observaciones:
            aviso.observaciones ||
            "",

        ruta:
            "",

        ruta_id:
            "",

        vehiculo:
            "",

        vehiculo_id:
            "",

        estado:
            String(
                aviso.estado ||
                "PENDIENTE"
            ).trim().toUpperCase(),

        fecha_hora_aviso:
            aviso.fecha_hora_aviso ||
            "",

        latitud:
            latitud,

        longitud:
            longitud

    };

}


function registrarAvisoCreado(aviso, punto) {

    if (
        !aviso ||
        !aviso.id_aviso
    ) {

        return;

    }


    var datos =
        window.DATOS_MOCK;


    if (!datos) {
        return;
    }


    if (!Array.isArray(datos.AVISOS)) {

        datos.AVISOS = [];

    }


    var normalizado =
        crearAvisoParaMemoria(
            aviso,
            punto
        );


    var indice =
        datos.AVISOS.findIndex(
            function(elemento) {

                return (
                    String(
                        elemento.id_aviso ||
                        elemento.id
                    ) ===
                    String(
                        normalizado.id_aviso
                    )
                );

            }
        );


    if (indice >= 0) {

        datos.AVISOS[indice] =
            normalizado;

    } else {

        datos.AVISOS.push(
            normalizado
        );

    }


    refrescarAvisosAplicacion();

}


function normalizarTextoCotejoAviso(valor) {

    if (
        valor === null ||
        valor === undefined
    ) {

        return "";

    }


    return String(
        valor
    )
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();

}


/*
 * Lee un campo de un aviso tolerando diferencias de mayúsculas y
 * minúsculas en las claves, además de alias conocidos.
 */
function obtenerCampoAviso(aviso, claves) {

    if (
        !aviso ||
        typeof aviso !== "object"
    ) {

        return undefined;

    }


    var clavesAviso =
        Object.keys(aviso);


    for (
        var indice = 0;
        indice < claves.length;
        indice += 1
    ) {

        var claveBuscada =
            String(
                claves[indice]
            ).toLowerCase();


        for (
            var indiceAviso = 0;
            indiceAviso < clavesAviso.length;
            indiceAviso += 1
        ) {

            var claveAviso =
                clavesAviso[indiceAviso];


            if (
                String(claveAviso)
                    .toLowerCase() !==
                claveBuscada
            ) {

                continue;

            }


            if (
                aviso[claveAviso] !== undefined &&
                aviso[claveAviso] !== null
            ) {

                return aviso[claveAviso];

            }

        }

    }


    return undefined;

}


function horaAvisoEnMs(valor) {

    if (
        valor === null ||
        valor === undefined ||
        valor === ""
    ) {

        return null;

    }


    if (valor instanceof Date) {

        var tiempoFecha =
            valor.getTime();


        return Number.isFinite(tiempoFecha)
            ? tiempoFecha
            : null;

    }


    if (typeof valor === "number") {

        /*
         * Un número pequeño puede ser una fecha serial de Google
         * Sheets. Un número grande se interpreta como milisegundos.
         */
        if (
            Number.isFinite(valor) &&
            valor > 0 &&
            valor < 100000
        ) {

            return Math.round(
                (valor - 25569) *
                86400 *
                1000
            );

        }


        return Number.isFinite(valor)
            ? valor
            : null;

    }


    var texto =
        String(valor).trim();


    if (!texto) {
        return null;
    }


    if (/^\d+$/.test(texto)) {

        return horaAvisoEnMs(
            Number(texto)
        );

    }


    var fecha =
        new Date(texto);

    var tiempo =
        fecha.getTime();


    if (Number.isFinite(tiempo)) {
        return tiempo;
    }


    var partes =
        texto.match(
            /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/
        );


    if (!partes) {
        return null;
    }


    fecha =
        new Date(
            Number(partes[3]),
            Number(partes[2]) - 1,
            Number(partes[1]),
            Number(partes[4] || 0),
            Number(partes[5] || 0),
            Number(partes[6] || 0)
        );


    tiempo =
        fecha.getTime();


    return Number.isFinite(tiempo)
        ? tiempo
        : null;

}


function horaAvisoInciertoMs(aviso) {

    return horaAvisoEnMs(
        obtenerCampoAviso(
            aviso,
            [
                "fecha_hora_aviso",
                "fecha_hora",
                "fecha"
            ]
        )
    );

}


function coincideAvisoIncierto(aviso, intento) {

    if (!aviso || !intento) {
        return false;
    }


    /*
     * Sin un id_aviso válido el registro no se considera un aviso
     * existente identificable.
     */
    var idAviso =
        obtenerCampoAviso(
            aviso,
            [
                "id_aviso",
                "id"
            ]
        );


    if (
        normalizarTextoCotejoAviso(
            idAviso
        ) === ""
    ) {

        return false;

    }


    var puntoAviso =
        obtenerCampoAviso(
            aviso,
            [
                "punto_id",
                "puntoId",
                "id_punto"
            ]
        );


    var especieAviso =
        obtenerCampoAviso(
            aviso,
            [
                "especie_indicada",
                "especie",
                "especie_reportada"
            ]
        );


    var numeroAviso =
        obtenerCampoAviso(
            aviso,
            [
                "numero_animales",
                "cantidad"
            ]
        );


    var numeroIntento =
        Number(
            intento.numero_animales
        );


    if (!Number.isFinite(numeroIntento)) {
        return false;
    }


    return (
        normalizarTextoCotejoAviso(
            puntoAviso
        ) ===
        normalizarTextoCotejoAviso(
            intento.punto_id
        ) &&

        normalizarTextoCotejoAviso(
            especieAviso
        ) ===
        normalizarTextoCotejoAviso(
            intento.especie_indicada
        ) &&

        Number(numeroAviso) ===
        numeroIntento &&

        normalizarTextoCotejoAviso(
            obtenerCampoAviso(
                aviso,
                [
                    "informacion_colaborador"
                ]
            )
        ) ===
        normalizarTextoCotejoAviso(
            intento.informacion_colaborador
        ) &&

        normalizarTextoCotejoAviso(
            obtenerCampoAviso(
                aviso,
                [
                    "observaciones"
                ]
            )
        ) ===
        normalizarTextoCotejoAviso(
            intento.observaciones
        )
    );

}


/*
 * Separa las coincidencias en confirmadas dentro de la ventana
 * temporal del intento, coincidencias sin fecha fiable y
 * coincidencias históricas fuera de la ventana.
 */
function clasificarCoincidenciasAvisoIncierto(
    avisos,
    intento,
    horaIntentoMs
) {

    var clasificacion = {

        confirmadas: [],

        sinFecha: [],

        fueraVentana: []

    };


    if (!Array.isArray(avisos)) {
        return clasificacion;
    }


    avisos.forEach(
        function(aviso) {

            if (
                !coincideAvisoIncierto(
                    aviso,
                    intento
                )
            ) {

                return;

            }


            var horaAvisoMs =
                horaAvisoInciertoMs(
                    aviso
                );


            if (
                horaAvisoMs === null ||
                !Number.isFinite(horaIntentoMs)
            ) {

                clasificacion.sinFecha.push(
                    aviso
                );

                return;

            }


            var limiteInferior =
                horaIntentoMs -
                MARGEN_RELOJ_AVISO_INCIERTO_MS;


            /*
             * El límite superior se ancla al instante original del
             * intento y no a la hora de la consulta. Un aviso creado
             * después de la ventana no confirma el alta.
             */
            var limiteSuperior =
                horaIntentoMs +
                MARGEN_RELOJ_AVISO_INCIERTO_MS;


            if (
                horaAvisoMs >= limiteInferior &&
                horaAvisoMs <= limiteSuperior
            ) {

                clasificacion.confirmadas.push(
                    aviso
                );

            } else {

                clasificacion.fueraVentana.push(
                    aviso
                );

            }

        }
    );


    return clasificacion;

}


async function comprobarAvisoIncierto() {

    if (
        !avisoUltimoIntento ||
        avisoComprobacionEnCurso
    ) {

        return;

    }


    var boton =
        document.getElementById(
            "aviso-comprobar"
        );


    if (!boton) {
        return;
    }


    avisoComprobacionEnCurso = true;


    var textoOriginal =
        boton.textContent;


    boton.disabled = true;

    boton.textContent =
        "Comprobando...";


    actualizarBotonGuardarAviso();


    try {

        var resultado =
            await API.obtenerAvisos();


        if (
            !resultado ||
            !resultado.ok
        ) {

            avisoResultadoPendiente = true;


            mostrarMensajeAviso(
                "incierto",
                (
                    resultado &&
                    resultado.error
                ) ||
                "No se han podido consultar los avisos. " +
                "El resultado sigue siendo incierto."
            );


            mostrarBotonComprobarAviso();

            return;

        }


        if (!Array.isArray(resultado.avisos)) {

            avisoResultadoPendiente = true;


            mostrarMensajeAviso(
                "incierto",
                "La consulta no ha devuelto una lista válida de avisos. " +
                "El resultado sigue siendo incierto. Consulta la lista " +
                "de avisos antes de crear otro."
            );


            mostrarBotonComprobarAviso();

            return;

        }


        var clasificacion =
            clasificarCoincidenciasAvisoIncierto(
                resultado.avisos,
                avisoUltimoIntento,
                avisoHoraIntento
            );


        /*
         * Una coincidencia sin fecha fiable puede representar el aviso
         * buscado. Mientras exista, no se confirma el alta aunque haya
         * una única coincidencia fechada dentro de la ventana.
         */
        if (
            clasificacion.confirmadas.length === 1 &&
            clasificacion.sinFecha.length === 0
        ) {

            var encontrado =
                clasificacion.confirmadas[0];


            registrarAvisoCreado(
                encontrado,
                buscarPuntoAvisoPorId(
                    avisoUltimoIntento.punto_id
                )
            );


            mostrarMensajeAviso(
                "exito",
                "El aviso ya existe: " +
                (
                    encontrado.id_aviso ||
                    encontrado.id
                ) +
                ". Se ha añadido a la lista."
            );


            avisoResultadoPendiente = false;

            avisoUltimoIntento = null;

            avisoHoraIntento = null;

            ocultarBotonComprobarAviso();

            return;

        }


        if (
            clasificacion.confirmadas.length > 1
        ) {

            avisoResultadoPendiente = true;


            mostrarMensajeAviso(
                "incierto",
                "Se han encontrado varios avisos compatibles con el " +
                "intento. No se puede determinar cuál corresponde al " +
                "alta actual. El resultado sigue siendo incierto. " +
                "Consulta la lista de avisos antes de crear otro."
            );


            mostrarBotonComprobarAviso();

            return;

        }


        if (clasificacion.sinFecha.length > 0) {

            avisoResultadoPendiente = true;


            mostrarMensajeAviso(
                "incierto",
                "Se han encontrado avisos con esos datos, pero sin una " +
                "fecha fiable para confirmar que corresponden al intento " +
                "actual. No se ha podido determinar si el aviso se guardó. " +
                "El resultado sigue siendo incierto. Consulta la lista de " +
                "avisos antes de crear otro."
            );


            mostrarBotonComprobarAviso();

            return;

        }


        if (clasificacion.fueraVentana.length > 0) {

            avisoResultadoPendiente = true;


            mostrarMensajeAviso(
                "incierto",
                "Existe al menos un aviso histórico con esos datos, " +
                "anterior al intento actual. No se puede confirmar que " +
                "el alta se haya guardado. Consulta la lista de avisos " +
                "antes de crear otro."
            );


            mostrarBotonComprobarAviso();

            return;

        }


        avisoResultadoPendiente = true;


        mostrarMensajeAviso(
            "incierto",
            "No se ha encontrado ningún aviso con esos datos. La " +
            "consulta no confirma que el alta se haya guardado ni " +
            "que haya fallado. El intento sigue pendiente. Comprueba " +
            "manualmente la hoja AVISOS o repite la consulta de solo " +
            "lectura más tarde."
        );


        mostrarBotonComprobarAviso();

    } catch (error) {

        avisoResultadoPendiente = true;


        mostrarMensajeAviso(
            "incierto",
            "No se han podido consultar los avisos. El resultado sigue " +
            "siendo incierto. Comprueba si el aviso ya existe antes de " +
            "volver a intentarlo."
        );


        mostrarBotonComprobarAviso();

    } finally {

        avisoComprobacionEnCurso = false;


        boton.disabled = false;

        boton.textContent =
            textoOriginal;


        actualizarBotonGuardarAviso();

    }

}


function mostrarMensajeAviso(tipo, texto) {

    var mensaje =
        document.getElementById(
            "aviso-mensaje"
        );


    if (!mensaje) {
        return;
    }


    mensaje.className =
        "aviso-mensaje " +
        tipo;


    mensaje.textContent =
        texto;

}


function ocultarMensajeAviso() {

    var mensaje =
        document.getElementById(
            "aviso-mensaje"
        );


    if (!mensaje) {
        return;
    }


    mensaje.className =
        "aviso-mensaje oculto";

    mensaje.textContent =
        "";

}


function mostrarBotonComprobarAviso() {

    var boton =
        document.getElementById(
            "aviso-comprobar"
        );


    if (boton) {

        boton.classList.remove(
            "oculto"
        );

    }

}


function ocultarBotonComprobarAviso() {

    var boton =
        document.getElementById(
            "aviso-comprobar"
        );


    if (boton) {

        boton.classList.add(
            "oculto"
        );

    }

}


/* ============================================================
ERROR
============================================================ */

function mostrarErrorAplicacion(
    error
) {

    console.error(
        "Detalle del error:",
        error
    );


    var mensaje =
        document.createElement(
            "div"
        );


    mensaje.style.position =
        "fixed";

    mensaje.style.left =
        "20px";

    mensaje.style.right =
        "20px";

    mensaje.style.bottom =
        "20px";

    mensaje.style.zIndex =
        "99999";

    mensaje.style.padding =
        "15px";

    mensaje.style.background =
        "#b71c1c";

    mensaje.style.color =
        "white";

    mensaje.style.borderRadius =
        "8px";

    mensaje.style.fontFamily =
        "system-ui";


    mensaje.innerHTML =
        "<strong>" +
        "Error iniciando el dashboard." +
        "</strong><br>" +
        "<small>" +
        "Revisa la consola del navegador (F12)." +
        "</small>";


    document.body.appendChild(
        mensaje
    );

}


/* ============================================================
PANELES REDIMENSIONABLES · FASE 1
------------------------------------------------------------
Solo anchos laterales (.workspace en grid de 3 columnas).
Sin persistencia, sin separador horizontal.
Activo unicamente con (min-width: 1151px).
============================================================ */

var REDIMENSION_MIN_IZQ = 180;
var REDIMENSION_MAX_IZQ = 420;
var REDIMENSION_MIN_DER = 220;
var REDIMENSION_MAX_DER = 420;
var REDIMENSION_MIN_MAPA = 320;

var redimensionConfigurada = false;
var redimensionMedia = null;
var redimensionArrastre = null;
var redimensionRafPendiente = false;


function redimensionPermitida() {

    return typeof window.matchMedia === "function" &&
        window.matchMedia("(min-width: 1151px)").matches;
}


function obtenerWorkspace() {

    return document.querySelector(".workspace");
}


function configurarPanelesRedimensionables() {

    if (redimensionConfigurada) {
        return;
    }

    redimensionConfigurada = true;


    sincronizarAsiderosRedimension();


    if (typeof window.matchMedia === "function") {

        redimensionMedia =
            window.matchMedia("(min-width: 1151px)");

        if (typeof redimensionMedia.addEventListener === "function") {

            redimensionMedia.addEventListener(
                "change",
                sincronizarAsiderosRedimension
            );

        } else if (typeof redimensionMedia.addListener === "function") {

            redimensionMedia.addListener(
                sincronizarAsiderosRedimension
            );
        }
    }


    window.addEventListener(
        "resize",
        colocarAsiderosRedimension
    );


        /* --------------------------------------------
           FASE 2 · asidero horizontal
        -------------------------------------------- */

        if (
            typeof configurarAsideroHorizontal ===
            "function"
        ) {
            configurarAsideroHorizontal();
        }
}


function sincronizarAsiderosRedimension() {

    var workspace = obtenerWorkspace();

    if (!workspace) {
        return;
    }


    var existentes =
        workspace.querySelectorAll(
            ".resize-handle-vertical"
        );


    if (!redimensionPermitida()) {

        workspace.style.gridTemplateColumns = "";

        existentes.forEach(function (asidero) {
            asidero.remove();
        });

        return;
    }


    if (existentes.length !== 2) {

        existentes.forEach(function (asidero) {
            asidero.remove();
        });

        crearAsideroRedimension(
            workspace,
            "izq"
        );

        crearAsideroRedimension(
            workspace,
            "der"
        );
    }


    colocarAsiderosRedimension();

    aplicarAnchosGuardados();
}


function crearAsideroRedimension(
    workspace,
    lado
) {

    var asidero =
        document.createElement("div");

    asidero.className =
        "resize-handle resize-handle-vertical";

    asidero.setAttribute(
        "data-lado",
        lado
    );


    asidero.addEventListener(
        "pointerdown",
        function (evento) {
            iniciarArrastreRedimension(
                evento,
                lado
            );
        }
    );


    workspace.appendChild(
        asidero
    );
}


function colocarAsiderosRedimension() {

    var workspace = obtenerWorkspace();

    if (!workspace) {
        return;
    }


    var asideros =
        workspace.querySelectorAll(
            ".resize-handle-vertical"
        );

    if (!asideros.length) {
        return;
    }


    var panelIzq =
        workspace.querySelector(".left-panel");

    var panelDer =
        workspace.querySelector(".right-panel");

    if (!panelIzq || !panelDer) {
        return;
    }


    asideros.forEach(function (asidero) {

        if (
            asidero.getAttribute("data-lado") ===
            "izq"
        ) {
            asidero.style.left =
                panelIzq.offsetWidth + "px";
        } else {
            asidero.style.left =
                (workspace.clientWidth - panelDer.offsetWidth) +
                "px";
        }
    });
}


function limitarAnchoRedimension(
    valor,
    minimo,
    maximo
) {

    if (valor < minimo) {
        return minimo;
    }

    if (valor > maximo) {
        return maximo;
    }

    return Math.round(valor);
}


function iniciarArrastreRedimension(
    evento,
    lado
) {

    if (!redimensionPermitida()) {
        return;
    }


    if (redimensionArrastreH) {
        return;
    }


    var workspace = obtenerWorkspace();

    if (!workspace) {
        return;
    }


    var panelIzq =
        workspace.querySelector(".left-panel");

    var panelDer =
        workspace.querySelector(".right-panel");

    if (!panelIzq || !panelDer) {
        return;
    }


    evento.preventDefault();
    evento.stopPropagation();


    redimensionArrastre = {
        lado: lado,
        inicioX: evento.clientX,
        anchoIzq: panelIzq.offsetWidth,
        anchoDer: panelDer.offsetWidth,
        asidero: evento.currentTarget
    };


    try {
        evento.currentTarget.setPointerCapture(
            evento.pointerId
        );
    } catch (error) { }


    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    evento.currentTarget.classList.add(
        "activo"
    );


    window.addEventListener(
        "pointermove",
        moverArrastreRedimension
    );

    window.addEventListener(
        "pointerup",
        terminarArrastreRedimension
    );

    window.addEventListener(
        "pointercancel",
        terminarArrastreRedimension
    );
}


function moverArrastreRedimension(
    evento
) {

    if (!redimensionArrastre) {
        return;
    }


    var workspace = obtenerWorkspace();

    if (!workspace) {
        return;
    }


    var anchoWorkspace = workspace.clientWidth;

    var desplazamiento =
        evento.clientX -
        redimensionArrastre.inicioX;


    var anchoIzq = redimensionArrastre.anchoIzq;
    var anchoDer = redimensionArrastre.anchoDer;


    if (redimensionArrastre.lado === "izq") {

        var maxIzq = Math.min(
            REDIMENSION_MAX_IZQ,
            anchoWorkspace -
                anchoDer -
                REDIMENSION_MIN_MAPA
        );

        anchoIzq = limitarAnchoRedimension(
            redimensionArrastre.anchoIzq +
                desplazamiento,
            REDIMENSION_MIN_IZQ,
            Math.max(
                REDIMENSION_MIN_IZQ,
                maxIzq
            )
        );

    } else {

        var maxDer = Math.min(
            REDIMENSION_MAX_DER,
            anchoWorkspace -
                anchoIzq -
                REDIMENSION_MIN_MAPA
        );

        anchoDer = limitarAnchoRedimension(
            redimensionArrastre.anchoDer -
                desplazamiento,
            REDIMENSION_MIN_DER,
            Math.max(
                REDIMENSION_MIN_DER,
                maxDer
            )
        );
    }


    workspace.style.gridTemplateColumns =
        anchoIzq +
        "px minmax(0, 1fr) " +
        anchoDer +
        "px";


    colocarAsiderosRedimension();

    programarInvalidateSize();
}


function terminarArrastreRedimension() {

    window.removeEventListener(
        "pointermove",
        moverArrastreRedimension
    );

    window.removeEventListener(
        "pointerup",
        terminarArrastreRedimension
    );

    window.removeEventListener(
        "pointercancel",
        terminarArrastreRedimension
    );


    if (
        redimensionArrastre &&
        redimensionArrastre.asidero
    ) {
        redimensionArrastre.asidero.classList.remove(
            "activo"
        );
    }

    redimensionArrastre = null;

    document.body.style.userSelect = "";
    document.body.style.cursor = "";


    colocarAsiderosRedimension();
    programarInvalidateSize();

    guardarAnchosRedimension();
}


function programarInvalidateSize() {

    if (redimensionRafPendiente) {
        return;
    }

    redimensionRafPendiente = true;


    var ejecutar = function () {

        redimensionRafPendiente = false;

        if (
            typeof mapa !== "undefined" &&
            mapa &&
            typeof mapa.invalidateSize ===
                "function"
        ) {
            mapa.invalidateSize();
        }
    };


    if (
        typeof window.requestAnimationFrame ===
        "function"
    ) {
        window.requestAnimationFrame(ejecutar);
    } else {
        ejecutar();
    }
}


/* ============================================================
PANELES REDIMENSIONABLES · FASE 2
------------------------------------------------------------
Asidero horizontal (.workspace frente a .dashboard-lower).
Sin persistencia, sin boton de reset.
Activo unicamente con (min-width: 901px).
============================================================ */

var REDIMENSION_MIN_ALTURA_WORKSPACE = 560;
var REDIMENSION_MIN_ZONA_INFERIOR = 320;
var REDIMENSION_MARGEN_ALTURA = 448;

var redimensionHorizontalConfigurado = false;
var redimensionMediaHorizontal = null;
var redimensionArrastreH = null;


function redimensionHorizontalPermitida() {

    return typeof window.matchMedia === "function" &&
        window.matchMedia("(min-width: 901px)").matches;
}


function configurarAsideroHorizontal() {

    if (redimensionHorizontalConfigurado) {
        return;
    }

    redimensionHorizontalConfigurado = true;


    sincronizarAsideroHorizontal();


    if (typeof window.matchMedia === "function") {

        redimensionMediaHorizontal =
            window.matchMedia("(min-width: 901px)");

        if (typeof redimensionMediaHorizontal.addEventListener === "function") {

            redimensionMediaHorizontal.addEventListener(
                "change",
                sincronizarAsideroHorizontal
            );

        } else if (typeof redimensionMediaHorizontal.addListener === "function") {

            redimensionMediaHorizontal.addListener(
                sincronizarAsideroHorizontal
            );
        }
    }
}


function sincronizarAsideroHorizontal() {

    var workspace = obtenerWorkspace();

    if (!workspace) {
        return;
    }


    var existentes =
        workspace.querySelectorAll(
            ".resize-handle-horizontal"
        );


    if (!redimensionHorizontalPermitida()) {

        workspace.style.height = "";

        existentes.forEach(function (asidero) {
            asidero.remove();
        });

        return;
    }


    if (existentes.length !== 1) {

        existentes.forEach(function (asidero) {
            asidero.remove();
        });

        crearAsideroHorizontal(
            workspace
        );
    }


    aplicarAlturaGuardada();
}


function crearAsideroHorizontal(
    workspace
) {

    var asidero =
        document.createElement("div");

    asidero.className =
        "resize-handle resize-handle-horizontal";

    asidero.setAttribute(
        "data-lado",
        "horizontal"
    );


    asidero.addEventListener(
        "pointerdown",
        iniciarArrastreHorizontal
    );


    workspace.appendChild(
        asidero
    );
}


function limitarAlturaWorkspace(
    valor
) {

    var maximo =
        window.innerHeight -
        REDIMENSION_MARGEN_ALTURA;


    if (valor < REDIMENSION_MIN_ALTURA_WORKSPACE) {
        return REDIMENSION_MIN_ALTURA_WORKSPACE;
    }

    if (
        maximo >= REDIMENSION_MIN_ALTURA_WORKSPACE &&
        valor > maximo
    ) {
        return maximo;
    }

    return Math.round(valor);
}


function iniciarArrastreHorizontal(
    evento
) {

    if (!redimensionHorizontalPermitida()) {
        return;
    }


    if (redimensionArrastre) {
        return;
    }


    var workspace = obtenerWorkspace();

    if (!workspace) {
        return;
    }


    evento.preventDefault();
    evento.stopPropagation();


    redimensionArrastreH = {
        inicioY: evento.clientY,
        alturaInicial: workspace.offsetHeight,
        asidero: evento.currentTarget
    };


    try {
        evento.currentTarget.setPointerCapture(
            evento.pointerId
        );
    } catch (error) { }


    document.body.style.userSelect = "none";
    document.body.style.cursor = "row-resize";
    document.body.style.overflowAnchor = "none";

    evento.currentTarget.classList.add(
        "activo"
    );
    window.addEventListener(
        "pointermove",
        moverArrastreHorizontal
    );

    window.addEventListener(
        "pointerup",
        terminarArrastreHorizontal
    );

    window.addEventListener(
        "pointercancel",
        terminarArrastreHorizontal
    );
}


function moverArrastreHorizontal(
    evento
) {

    if (!redimensionArrastreH) {
        return;
    }


    var workspace = obtenerWorkspace();

    if (!workspace) {
        return;
    }


    var desplazamiento =
        evento.clientY -
        redimensionArrastreH.inicioY;


    workspace.style.height =
        limitarAlturaWorkspace(
            redimensionArrastreH.alturaInicial +
                desplazamiento
        ) + "px";


    programarInvalidateSize();
}


function terminarArrastreHorizontal() {

    window.removeEventListener(
        "pointermove",
        moverArrastreHorizontal
    );

    window.removeEventListener(
        "pointerup",
        terminarArrastreHorizontal
    );

    window.removeEventListener(
        "pointercancel",
        terminarArrastreHorizontal
    );


    if (
        redimensionArrastreH &&
        redimensionArrastreH.asidero
    ) {
        redimensionArrastreH.asidero.classList.remove(
            "activo"
        );
    }

    redimensionArrastreH = null;

    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    document.body.style.overflowAnchor = "";


    programarInvalidateSize();

    guardarAlturaRedimension();
}


/* ============================================================
PANELES REDIMENSIONABLES · FASE 3
------------------------------------------------------------
Persistencia en localStorage y restauracion de la
distribucion original. Sin cambios en Fase 1 ni Fase 2.
============================================================ */

var DISTRIBUCION_CLAVE = "crf-distribucion-v1";

var restauracionConfigurada = false;


function leerDistribucionGuardada() {

    var texto = null;

    try {
        texto =
            window.localStorage.getItem(
                DISTRIBUCION_CLAVE
            );
    } catch (error) {
        return null;
    }


    if (!texto) {
        return null;
    }


    var datos = null;

    try {
        datos = JSON.parse(texto);
    } catch (error) {
        return null;
    }


    if (
        !datos ||
        typeof datos !== "object" ||
        datos.v !== 1
    ) {
        return null;
    }


    var resultado = { v: 1 };


    if (
        typeof datos.left === "number" &&
        isFinite(datos.left)
    ) {
        resultado.left = datos.left;
    }

    if (
        typeof datos.right === "number" &&
        isFinite(datos.right)
    ) {
        resultado.right = datos.right;
    }

    if (
        typeof datos.wsHeight === "number" &&
        isFinite(datos.wsHeight)
    ) {
        resultado.wsHeight = datos.wsHeight;
    }


    if (
        resultado.left === undefined &&
        resultado.right === undefined &&
        resultado.wsHeight === undefined
    ) {
        return null;
    }


    return resultado;
}


function guardarDistribucion(
    parcial
) {

    var actual =
        leerDistribucionGuardada() || { v: 1 };


    if (
        parcial &&
        typeof parcial.left === "number" &&
        isFinite(parcial.left)
    ) {
        actual.left = parcial.left;
    }

    if (
        parcial &&
        typeof parcial.right === "number" &&
        isFinite(parcial.right)
    ) {
        actual.right = parcial.right;
    }

    if (
        parcial &&
        typeof parcial.wsHeight === "number" &&
        isFinite(parcial.wsHeight)
    ) {
        actual.wsHeight = parcial.wsHeight;
    }

    actual.v = 1;


    try {
        window.localStorage.setItem(
            DISTRIBUCION_CLAVE,
            JSON.stringify(actual)
        );
    } catch (error) { }
}


function guardarAnchosRedimension() {

    var workspace = obtenerWorkspace();

    if (!workspace) {
        return;
    }


    var texto =
        workspace.style.gridTemplateColumns ||
        "";

    var coincidencia =
        texto.match(
            /^\s*(\d+(?:\.\d+)?)px\s+minmax\([^)]*\)\s+(\d+(?:\.\d+)?)px\s*$/
        );

    if (!coincidencia) {
        return;
    }


    var izquierdo =
        Math.round(
            parseFloat(coincidencia[1])
        );

    var derecho =
        Math.round(
            parseFloat(coincidencia[2])
        );


    if (
        izquierdo < REDIMENSION_MIN_IZQ ||
        izquierdo > REDIMENSION_MAX_IZQ ||
        derecho < REDIMENSION_MIN_DER ||
        derecho > REDIMENSION_MAX_DER
    ) {
        return;
    }


    if (
        izquierdo + derecho + REDIMENSION_MIN_MAPA >
        workspace.clientWidth
    ) {
        return;
    }


    guardarDistribucion({
        left: izquierdo,
        right: derecho
    });
}


function guardarAlturaRedimension() {

    var workspace = obtenerWorkspace();

    if (!workspace) {
        return;
    }


    var altura =
        Math.round(
            parseFloat(
                workspace.style.height ||
                ""
            )
        );


    if (!isFinite(altura)) {
        return;
    }

    if (altura < REDIMENSION_MIN_ALTURA_WORKSPACE) {
        return;
    }


    guardarDistribucion({
        wsHeight: altura
    });
}


function aplicarAnchosGuardados() {

    if (!redimensionPermitida()) {
        return;
    }


    var guardada = leerDistribucionGuardada();

    if (
        !guardada ||
        guardada.left === undefined ||
        guardada.right === undefined
    ) {
        return;
    }


    var workspace = obtenerWorkspace();

    if (!workspace) {
        return;
    }


    var izquierdo = Math.round(guardada.left);
    var derecho = Math.round(guardada.right);


    if (
        izquierdo < REDIMENSION_MIN_IZQ ||
        izquierdo > REDIMENSION_MAX_IZQ ||
        derecho < REDIMENSION_MIN_DER ||
        derecho > REDIMENSION_MAX_DER
    ) {
        return;
    }


    if (
        izquierdo + derecho + REDIMENSION_MIN_MAPA >
        workspace.clientWidth
    ) {
        return;
    }


    workspace.style.gridTemplateColumns =
        izquierdo +
        "px minmax(0, 1fr) " +
        derecho +
        "px";


    colocarAsiderosRedimension();
    programarInvalidateSize();
}


function aplicarAlturaGuardada() {

    if (!redimensionHorizontalPermitida()) {
        return;
    }


    var guardada = leerDistribucionGuardada();

    if (
        !guardada ||
        guardada.wsHeight === undefined
    ) {
        return;
    }


    var workspace = obtenerWorkspace();

    if (!workspace) {
        return;
    }


    var altura =
        limitarAlturaWorkspace(
            Math.round(guardada.wsHeight)
        );


    if (altura < REDIMENSION_MIN_ALTURA_WORKSPACE) {
        return;
    }


    workspace.style.height =
        altura + "px";


    programarInvalidateSize();
}


function restaurarDistribucionOriginal() {

    try {
        window.localStorage.removeItem(
            DISTRIBUCION_CLAVE
        );
    } catch (error) { }


    var workspace = obtenerWorkspace();

    if (workspace) {
        workspace.style.gridTemplateColumns = "";
        workspace.style.height = "";
    }


    sincronizarAsiderosRedimension();
    sincronizarAsideroHorizontal();
    programarInvalidateSize();
}


function configurarRestauracionDistribucion() {

    if (restauracionConfigurada) {
        return;
    }

    restauracionConfigurada = true;


    var boton =
        document.getElementById(
            "btn-distribucion"
        );


    if (!boton) {
        return;
    }


    boton.addEventListener(
        "click",
        function () {
            restaurarDistribucionOriginal();
        }
    );
}



/* ============================================================
BORRADO EXPLÍCITO · FASE 3F.6.7-C2
------------------------------------------------------------
Zona de borrado inyectada dinámicamente en la vista de
planificación (index.html no se modifica). Botón + modal en
dos pasos + resultado persistente (nunca se autolimpia).
============================================================ */

function obtenerVehiculoSeleccionadoApp() {

    try {

        if (
            typeof obtenerPlanSeleccionado ===
                "function"
        ) {

            var plan =
                obtenerPlanSeleccionado();


            if (
                plan &&
                plan.vehiculoId
            ) {

                return String(plan.vehiculoId);
            }
        }

    } catch (error) {
        /* sin vehículo resoluble */
    }


    return "";
}


function obtenerPlanDeVehiculoApp(vehiculoId) {

    try {

        if (
            typeof planificacionDia !== "undefined" &&
            planificacionDia &&
            planificacionDia[vehiculoId]
        ) {

            return planificacionDia[vehiculoId];
        }

    } catch (error) {
        /* sin acceso al plan */
    }


    return null;
}


function nombreVehiculoApp(vehiculoId) {

    try {

        if (
            typeof obtenerNombreVehiculo ===
                "function"
        ) {

            return (
                obtenerNombreVehiculo(vehiculoId) +
                " (" + vehiculoId + ")"
            );
        }

    } catch (error) {
        /* nombre básico */
    }


    return String(vehiculoId);
}


function actualizarZonaBorrado() {

    var vista =
        document.getElementById(
            "vista-planificacion"
        );


    if (!vista) {

        return;
    }


    var zona =
        document.getElementById(
            "zona-borrado"
        );


    if (!zona) {

        zona =
            document.createElement("div");

        zona.id = "zona-borrado";

        vista.appendChild(zona);
    }


    var vehiculoId =
        obtenerVehiculoSeleccionadoApp();

    var plan =
        vehiculoId
            ? obtenerPlanDeVehiculoApp(vehiculoId)
            : null;

    var estado = null;

    try {

        if (
            typeof obtenerEstadoBorrado ===
                "function" &&
            vehiculoId
        ) {

            estado =
                obtenerEstadoBorrado(vehiculoId);
        }

    } catch (error) {

        estado = null;
    }


    var html = "";


    if (
        estado &&
        (
            estado.fase === "solicitado" ||
            estado.fase === "enviado"
        )
    ) {

        html +=
            '<div class="borrado-estado">' +
            "Borrado en curso… " +
            escaparBorrado(
                estado.mensaje ||
                estado.fase
            ) +
            "</div>";

    } else if (
        estado &&
        estado.fase === "confirmado"
    ) {

        html +=
            '<div class="borrado-ok" role="status">' +
            "✓ " +
            escaparBorrado(
                estado.mensaje ||
                "Planificación eliminada."
            );

        if (
            estado.cambiosPosteriores
        ) {

            html +=
                "<br>Hay cambios posteriores sin guardar: " +
                "consérvelos o descártelos explícitamente.";
        }

        html +=
            "</div>" +
            '<div class="borrado-acciones">' +
            '<button type="button" data-accion-borrado="guardar-nuevo">' +
            "Guardar cambios como planificación nueva" +
            "</button> " +
            '<button type="button" data-accion-borrado="descartar-bloqueo">' +
            "Descartar aviso" +
            "</button>" +
            "</div>";

    } else if (
        estado &&
        (
            estado.fase === "error" ||
            estado.fase === "desconocido"
        )
    ) {

        html +=
            '<div class="borrado-error" role="alert">' +
            "⚠ " +
            escaparBorrado(
                estado.mensaje ||
                "Error en el borrado."
            ) +
            "</div>" +
            '<div class="borrado-acciones">' +
            '<button type="button" data-accion-borrado="reintentar">' +
            (
                estado.fase === "desconocido"
                    ? "Reintentar reconciliación"
                    : "Reintentar borrado"
            ) +
            "</button> " +
            '<button type="button" data-accion-borrado="descartar-bloqueo">' +
            "Descartar aviso" +
            "</button>" +
            "</div>";

    } else {

        var puedeBorrar =
            !!plan &&
            !!plan.fecha &&
            !(
                estado &&
                estado.fase !== "ninguno"
            );

        var motivo =
            !vehiculoId
                ? "Seleccione un vehículo para eliminar su planificación."
                : !plan
                    ? "Sin planificación cargada."
                    : !plan.fecha
                        ? "Fecha desconocida: borrado bloqueado."
                        : "";

        html +=
            '<div class="borrado-acciones">' +
            '<button type="button" data-accion-borrado="abrir" ' +
            (puedeBorrar ? "" : "disabled") +
            ">Eliminar planificación del día</button>";

        if (motivo) {

            html +=
                '<div class="borrado-motivo">' +
                escaparBorrado(motivo) +
                "</div>";
        }

        html +=
            "</div>";
    }


    zona.innerHTML = html;


    function alPulsar(accion) {

        if (accion === "abrir") {

            mostrarDialogoBorrado(vehiculoId);

        } else if (accion === "guardar-nuevo") {

            try {

                var hecho =
                    guardarPlanificacionVehiculoSeleccionado();


                Promise.resolve(hecho).then(
                    function() {
                        actualizarZonaBorrado();
                    },
                    function() {
                        actualizarZonaBorrado();
                    }
                );

            } catch (error) {

                actualizarZonaBorrado();
            }

        } else if (accion === "reintentar") {

            if (
                estado &&
                estado.fase === "desconocido"
            ) {

                try {

                    var rec =
                        reconciliarBorrado(vehiculoId);


                    Promise.resolve(rec).then(
                        function() {
                            actualizarZonaBorrado();
                        },
                        function() {
                            actualizarZonaBorrado();
                        }
                    );

                } catch (error) {

                    actualizarZonaBorrado();
                }

            } else {

                mostrarDialogoBorrado(vehiculoId);
            }

        } else if (accion === "descartar-bloqueo") {

            /*
             * FASE 3F.6.7-C4-C · descarte diferenciado: solo
             * los estados sin envío posible se cierran
             * directamente; el resto exige el diálogo
             * reforzado (casilla + acción explícita).
             */
            var evaluacionDescarte = null;

            try {

                if (
                    typeof evaluarDescarteBloqueo ===
                        "function"
                ) {

                    evaluacionDescarte =
                        evaluarDescarteBloqueo(
                            vehiculoId
                        );
                }

            } catch (error) {

                evaluacionDescarte = null;
            }


            if (
                evaluacionDescarte &&
                evaluacionDescarte.ok === true &&
                evaluacionDescarte.requiereConfirmacion === true
            ) {

                try {

                    if (
                        typeof mostrarDialogoDescarteBorrado ===
                            "function"
                    ) {

                        mostrarDialogoDescarteBorrado(
                            vehiculoId
                        );
                    }

                } catch (error) {
                    /* sin diálogo no hay descarte */
                }

            } else {

                try {

                    if (
                        typeof descartarBloqueoBorrado ===
                            "function"
                    ) {

                        descartarBloqueoBorrado(
                            vehiculoId
                        );
                    }

                } catch (error) {
                    /* limpieza explícita: continuar */
                }
            }

            actualizarZonaBorrado();
        }
    }


    var botones =
        zona.querySelectorAll(
            "[data-accion-borrado]"
        );


    for (var i = 0; i < botones.length; i++) {

        (function(boton) {

            boton.addEventListener(
                "click",
                function() {

                    alPulsar(
                        boton.getAttribute(
                            "data-accion-borrado"
                        )
                    );
                }
            );

        })(botones[i]);
    }
}


function escaparBorrado(valor) {

    return String(
        valor === undefined ||
        valor === null
            ? ""
            : valor
    )
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}


function mostrarDialogoBorrado(vehiculoId) {

    var plan =
        obtenerPlanDeVehiculoApp(vehiculoId);


    if (
        !plan ||
        !plan.fecha
    ) {

        return;
    }


    cerrarDialogoBorrado();


    var fondo =
        document.createElement("div");

    fondo.id = "dialogo-borrado";

    fondo.setAttribute("role", "dialog");

    fondo.setAttribute("aria-modal", "true");

    fondo.style.cssText =
        "position:fixed;inset:0;z-index:10001;" +
        "background:rgba(0,0,0,0.6);display:flex;" +
        "align-items:center;justify-content:center;padding:16px;";


    var panel =
        document.createElement("div");

    panel.style.cssText =
        "background:#fff;color:#222;max-width:520px;width:100%;" +
        "border-radius:12px;padding:20px 22px;" +
        "font-family:inherit;box-shadow:0 12px 40px rgba(0,0,0,0.4);";


    var titulo =
        document.createElement("h2");

    titulo.textContent = "Eliminar planificación";

    titulo.style.cssText =
        "margin:0 0 8px;font-size:20px;color:#c62828;";


    var cuerpo =
        document.createElement("p");

    cuerpo.textContent =
        "Va a solicitar el borrado DEFINITIVO de la " +
        "planificación del día " + plan.fecha +
        " del vehículo " +
        nombreVehiculoApp(vehiculoId) + ". " +
        "Esta acción elimina las paradas guardadas en el " +
        "servidor y no se puede deshacer automáticamente.";

    cuerpo.style.cssText =
        "margin:0 0 16px;line-height:1.5;";


    function botonBase(texto, estilos) {

        var boton =
            document.createElement("button");

        boton.type = "button";

        boton.textContent = texto;

        boton.style.cssText =
            "display:block;width:100%;margin:8px 0 0;" +
            "padding:10px 12px;border-radius:8px;cursor:pointer;" +
            "font-size:15px;" + estilos;


        return boton;
    }


    var botonContinuar =
        botonBase(
            "Continuar",
            "background:#c62828;color:#fff;border:1px solid #c62828;"
        );

    botonContinuar.addEventListener(
        "click",
        function() {

            mostrarConfirmacionBorrado(
                vehiculoId,
                plan.fecha
            );
        }
    );


    var botonCancelar =
        botonBase(
            "Cancelar",
            "background:#eee;color:#222;border:1px solid #bbb;"
        );

    botonCancelar.addEventListener(
        "click",
        function() {

            cerrarDialogoBorrado();
        }
    );


    fondo.addEventListener(
        "keydown",
        function(evento) {

            if (
                evento &&
                evento.key === "Escape"
            ) {

                cerrarDialogoBorrado();
            }
        }
    );


    panel.appendChild(titulo);

    panel.appendChild(cuerpo);

    panel.appendChild(botonContinuar);

    panel.appendChild(botonCancelar);

    fondo.appendChild(panel);

    document.body.appendChild(fondo);


    try {

        botonCancelar.focus();

    } catch (error) {
        /* foco opcional */
    }
}


function mostrarConfirmacionBorrado(vehiculoId, fecha) {

    cerrarDialogoBorrado();


    var fondo =
        document.createElement("div");

    fondo.id = "dialogo-confirmar-borrado";

    fondo.setAttribute("role", "alertdialog");

    fondo.setAttribute("aria-modal", "true");

    fondo.style.cssText =
        "position:fixed;inset:0;z-index:10002;" +
        "background:rgba(0,0,0,0.65);display:flex;" +
        "align-items:center;justify-content:center;padding:16px;";


    var panel =
        document.createElement("div");

    panel.style.cssText =
        "background:#fff;color:#222;max-width:520px;width:100%;" +
        "border-radius:12px;padding:20px 22px;" +
        "font-family:inherit;box-shadow:0 12px 40px rgba(0,0,0,0.4);";


    var titulo =
        document.createElement("h2");

    titulo.textContent = "Confirmar borrado definitivo";

    titulo.style.cssText =
        "margin:0 0 8px;font-size:20px;color:#c62828;";


    var cuerpo =
        document.createElement("p");

    cuerpo.textContent =
        "Se borrará la planificación del día " + fecha +
        " del vehículo " +
        nombreVehiculoApp(vehiculoId) + ". " +
        "Confirme que ha comprendido que los datos " +
        "guardados se eliminarán.";

    cuerpo.style.cssText =
        "margin:0 0 12px;line-height:1.5;";


    var etiqueta =
        document.createElement("label");

    etiqueta.style.cssText =
        "display:flex;gap:8px;align-items:flex-start;" +
        "margin:0 0 12px;line-height:1.4;cursor:pointer;";


    var casilla =
        document.createElement("input");

    casilla.type = "checkbox";


    var textoCasilla =
        document.createElement("span");

    textoCasilla.textContent =
        "Entiendo que esta acción es definitiva.";


    etiqueta.appendChild(casilla);

    etiqueta.appendChild(textoCasilla);


    var botonConfirmar =
        botonBaseConfirmar("Eliminar definitivamente");

    botonConfirmar.disabled = true;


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


            cerrarDialogoBorrado();

            ejecutarBorradoConfirmado(vehiculoId);
        }
    );


    var botonVolver =
        botonBaseConfirmar("Volver");

    botonVolver.style.cssText +=
        "background:#eee;color:#222;border:1px solid #bbb;";

    botonVolver.addEventListener(
        "click",
        function() {

            mostrarDialogoBorrado(vehiculoId);
        }
    );


    fondo.addEventListener(
        "keydown",
        function(evento) {

            if (
                evento &&
                evento.key === "Escape"
            ) {

                mostrarDialogoBorrado(vehiculoId);
            }
        }
    );


    function botonBaseConfirmar(texto) {

        var boton =
            document.createElement("button");

        boton.type = "button";

        boton.textContent = texto;

        boton.style.cssText =
            "display:block;width:100%;margin:8px 0 0;" +
            "padding:10px 12px;border-radius:8px;cursor:pointer;" +
            "font-size:15px;background:#c62828;color:#fff;" +
            "border:1px solid #c62828;";


        return boton;
    }


    panel.appendChild(titulo);

    panel.appendChild(cuerpo);

    panel.appendChild(etiqueta);

    panel.appendChild(botonConfirmar);

    panel.appendChild(botonVolver);

    fondo.appendChild(panel);

    document.body.appendChild(fondo);


    try {

        botonVolver.focus();

    } catch (error) {
        /* foco opcional */
    }
}


async function ejecutarBorradoConfirmado(vehiculoId) {

    actualizarZonaBorrado();


    var resultado = null;

    try {

        resultado =
            await solicitarBorradoPlanificacion(
                vehiculoId
            );

    } catch (error) {

        resultado = {
            ok: false,
            error:
                String(
                    (error && error.message) || error
                )
        };
    }


    actualizarZonaBorrado();


    return resultado;
}


function cerrarDialogoBorrado() {

    var ids = [
        "dialogo-borrado",
        "dialogo-confirmar-borrado"
    ];


    for (var i = 0; i < ids.length; i++) {

        var elemento =
            document.getElementById(ids[i]);


        if (
            elemento &&
            elemento.parentNode
        ) {

            elemento.parentNode.removeChild(elemento);
        }
    }
}
