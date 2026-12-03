/* ============================================================
   B7.1 · HISTORIAL DE CONFIRMACIONES
   ------------------------------------------------------------
   Vista de solo lectura para consultar los acontecimientos de
   confirmación y desconfirmación agrupados por vehículo y ciclo.

   Límites de este bloque:
   - Solo consume API.obtenerHistorialConfirmaciones().
   - No confirma, desconfirma, guarda ni modifica ningún plan.
   - No conoce ni altera los contratos del backend.
   ============================================================ */


const LIMITE_HISTORIAL_B71 = 50;


const CATEGORIAS_INCONSISTENCIA_HISTORIAL = [
    {
        clave: "duplicados",
        etiqueta: "Duplicados",
        tipo: "bloqueante"
    },
    {
        clave: "desajustes",
        etiqueta: "Desajustes",
        tipo: "bloqueante"
    },
    {
        clave: "huerfanos",
        etiqueta: "Eventos huérfanos",
        tipo: "bloqueante"
    },
    {
        clave: "referencias",
        etiqueta: "Referencias incorrectas",
        tipo: "bloqueante"
    },
    {
        clave: "ciclos",
        etiqueta: "Ciclos incoherentes",
        tipo: "bloqueante"
    },
    {
        clave: "eventos_duplicados",
        etiqueta: "Eventos duplicados",
        tipo: "bloqueante"
    },
    {
        clave: "informativos",
        etiqueta: "Avisos informativos",
        tipo: "informativo"
    }
];


const ETIQUETAS_MOTIVO_INCONSISTENCIA_HISTORIAL = {
    ESTADO: "Desajuste de estado",
    HASH: "Desajuste de hash",
    CAMPO: "Desajuste de campo",
    SIN_REFERENCIA: "Referencia ausente",
    REFERENCIA_INEXISTENTE: "Referencia inexistente",
    CICLO_DISTINTO: "Ciclo distinto",
    CLAVE_DISTINTA: "Clave distinta",
    CONFIRMA_DUPLICADA: "CONFIRMA duplicada",
    DESCONFIRMA_DUPLICADA: "DESCONFIRMA duplicada",
    DESCONFIRMA_SIN_CONFIRMA: "DESCONFIRMA sin CONFIRMA",
    CICLO_NO_SECUENCIAL: "Ciclo no secuencial",
    PERMITIDO_VACIO: "Campo vacío permitido",
    NO_APLICA: "Campo no aplicable"
};


const ETIQUETAS_CAMPO_INCONSISTENCIA_HISTORIAL = {
    confirmada_en: "Fecha de confirmación",
    confirmada_por: "Usuario de confirmación",
    ruta_id: "Ruta",
    hora_salida: "Hora de salida",
    paradas_hash: "Hash de paradas",
    paradas_total: "Número de paradas",
    desconfirmada_en: "Fecha de desconfirmación",
    desconfirmada_por: "Usuario de desconfirmación",
    motivo: "Motivo",
    clase: "Clase"
};


const ETIQUETAS_CLASE_INCONSISTENCIA_HISTORIAL = {
    DESAJUSTE: "Desajuste",
    PERMITIDO_VACIO: "Campo vacío permitido",
    NO_APLICA: "Campo no aplicable",
    INFORMATIVO: "Informativo",
    AVISO: "Aviso"
};


const estadoHistorial = {

    inicializado: false,

    eventosConectados: false,

    cargado: false,

    tokenConsulta: 0,

    fecha: "",

    vehiculoId: "",

    eventos: [],

    total: 0,

    siguiente: null,

    hayMas: false,

    cargando: false,

    cargandoMas: false,

    error: "",

    detalle: null,

    detalleEvento: null,

    detalleDisparador: null,

    estadoActualCargando: false,

    estadoActualCargado: false,

    estadoActualError: "",

    confirmaciones: [],

    consistenciaCargando: false,

    consistenciaCargada: false,

    consistenciaError: "",

    consistencia: null,

    panelesContexto: null,

    avisoContexto: "",

    filtrosPendientes: null
};


/* ============================================================
   UTILIDADES
============================================================ */

function textoHistorial(valor) {

    return String(
        valor === null || valor === undefined
            ? ""
            : valor
    ).trim();
}


function fechaLocalHistorial() {

    if (
        typeof fechaLocalYYYYMMDD ===
        "function"
    ) {

        return fechaLocalYYYYMMDD();

    }


    const ahora =
        new Date();

    const anio =
        ahora.getFullYear();

    const mes =
        String(
            ahora.getMonth() + 1
        ).padStart(2, "0");

    const dia =
        String(
            ahora.getDate()
        ).padStart(2, "0");


    return anio + "-" + mes + "-" + dia;
}


function escaparHTMLHistorial(valor) {

    if (
        typeof escaparHTML ===
        "function"
    ) {

        return escaparHTML(valor);

    }


    return textoHistorial(valor)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}


function formatearHoraHistorial(valor) {

    const texto =
        textoHistorial(valor);


    if (texto === "") {

        return "—";

    }


    const conFecha =
        /(?:T|\s)(\d{1,2}):(\d{2})/.exec(
            texto
        );


    if (conFecha) {

        return (
            String(conFecha[1]).padStart(2, "0") +
            ":" +
            conFecha[2]
        );

    }


    const soloHora =
        /^(\d{1,2}):(\d{2})/.exec(
            texto
        );


    if (soloHora) {

        return (
            String(soloHora[1]).padStart(2, "0") +
            ":" +
            soloHora[2]
        );

    }


    return texto;
}


function formatearParadasHistorial(valor) {

    const numero =
        Number(valor);


    return Number.isFinite(numero)
        ? String(numero)
        : "0";
}


function valorDetalleHistorial(valor) {

    if (
        valor === null ||
        valor === undefined
    ) {

        return "No disponible";

    }


    if (
        typeof valor === "string" &&
        valor.trim() === ""
    ) {

        return "No disponible";

    }


    return String(valor);
}


function etiquetaEventoHistorial(evento) {

    const etiqueta =
        textoHistorial(
            evento && evento.evento
        ).toUpperCase();


    return etiqueta !== ""
        ? etiqueta
        : "ACONTECIMIENTO";
}


function prioridadEventoHistorial(evento) {

    const etiqueta =
        etiquetaEventoHistorial(evento);


    if (etiqueta === "CONFIRMA") {

        return 0;

    }


    if (etiqueta === "DESCONFIRMA") {

        return 1;

    }


    return 2;
}


function esEventoMigracion(evento) {

    if (!evento || typeof evento !== "object") {

        return false;

    }


    if (
        evento.migracion === true ||
        evento.es_migracion === true
    ) {

        return true;

    }


    return (
        textoHistorial(evento.origen).toUpperCase() ===
        "MIGRACION"
    );
}


function momentoOrdenableHistorial(valor) {

    const texto =
        textoHistorial(valor);


    if (texto === "") {

        return null;

    }


    const milisegundos =
        Date.parse(texto);


    return Number.isFinite(milisegundos)
        ? milisegundos
        : null;
}


function compararEventosHistorial(a, b) {

    const momentoA =
        momentoOrdenableHistorial(
            a.evento && a.evento.momento
        );

    const momentoB =
        momentoOrdenableHistorial(
            b.evento && b.evento.momento
        );


    if (
        momentoA !== null &&
        momentoB !== null &&
        momentoA !== momentoB
    ) {

        return momentoA - momentoB;

    }


    if (
        momentoA === null &&
        momentoB !== null
    ) {

        return 1;

    }


    if (
        momentoA !== null &&
        momentoB === null
    ) {

        return -1;

    }


    const prioridadA =
        prioridadEventoHistorial(a.evento);

    const prioridadB =
        prioridadEventoHistorial(b.evento);


    if (prioridadA !== prioridadB) {

        return prioridadA - prioridadB;

    }


    return a.indice - b.indice;
}


function claveEventoHistorial(evento) {

    if (!evento || typeof evento !== "object") {

        return "";

    }


    const id =
        textoHistorial(evento.evento_id);


    if (id !== "") {

        return "id:" + id;

    }


    return [
        textoHistorial(evento.fecha),
        textoHistorial(evento.vehiculo_id),
        textoHistorial(evento.ciclo),
        textoHistorial(evento.evento),
        textoHistorial(evento.momento),
        textoHistorial(evento.fila),
        textoHistorial(evento.ruta_id),
        textoHistorial(evento.usuario)
    ].join("|");
}


function buscarEventoHistorialPorClave(clave) {

    const buscada =
        textoHistorial(clave);


    if (buscada === "") {

        return null;

    }


    return estadoHistorial.eventos.find(
        function(evento) {

            return (
                claveEventoHistorial(evento) ===
                buscada
            );

        }
    ) || null;
}


function buscarConfirmacionReferenciada(evento) {

    const referencia =
        textoHistorial(
            evento &&
            evento.confirmacion_id_ref
        );


    if (referencia === "") {

        return null;

    }


    return estadoHistorial.eventos.find(
        function(candidato) {

            return (
                textoHistorial(
                    candidato &&
                    candidato.evento_id
                ) === referencia &&
                etiquetaEventoHistorial(
                    candidato
                ) === "CONFIRMA"
            );

        }
    ) || null;
}


function construirCampoDetalleHistorial(
    etiqueta,
    valor,
    clase
) {

    return (
        '<div class="historial-detalle-campo' +
            (
                clase
                    ? " " + clase
                    : ""
            ) +
        '">' +
            "<dt>" +
                escaparHTMLHistorial(etiqueta) +
            "</dt>" +
            "<dd>" +
                escaparHTMLHistorial(
                    valorDetalleHistorial(valor)
                ) +
            "</dd>" +
        "</div>"
    );
}


function construirHTMLDetalleHistorial(evento) {

    const tipoBruto =
        textoHistorial(
            evento &&
            evento.evento
        ).toUpperCase();

    const tipo =
        tipoBruto === ""
            ? "No disponible"
            : tipoBruto;

    const claseTipo =
        tipoBruto === "CONFIRMA"
            ? " historial-tipo-confirma"
            : (
                tipoBruto === "DESCONFIRMA"
                    ? " historial-tipo-desconfirma"
                    : ""
            );

    const migracion =
        esEventoMigracion(evento);

    const referencia =
        textoHistorial(
            evento &&
            evento.confirmacion_id_ref
        );

    const confirmacion =
        buscarConfirmacionReferenciada(evento);

    const referenciaHTML =
        referencia === ""
            ? escaparHTMLHistorial("No disponible")
            : (
                '<code class="historial-detalle-referencia">' +
                    escaparHTMLHistorial(referencia) +
                "</code>" +
                (
                    confirmacion
                        ? (
                            ' <button type="button" class="historial-detalle-enlace" ' +
                                'data-confirmacion-ref="' +
                                    escaparHTMLHistorial(referencia) +
                                '">' +
                                    "Localizar CONFIRMA" +
                            "</button>"
                        )
                        : ""
                )
            );


    return (
        '<div class="historial-detalle-resumen">' +
            '<span class="historial-tipo' +
                claseTipo +
            '">' +
                escaparHTMLHistorial(tipo) +
            "</span>" +
            (
                migracion
                    ? (
                        '<span class="historial-marca-migracion">' +
                            "MIGRACIÓN" +
                        "</span>"
                    )
                    : ""
            ) +
            '<strong class="historial-detalle-vehiculo">' +
                escaparHTMLHistorial(
                    valorDetalleHistorial(
                        evento && evento.vehiculo_id
                    )
                ) +
            "</strong>" +
            '<span class="historial-detalle-ciclo">' +
                "Ciclo " +
                escaparHTMLHistorial(
                    valorDetalleHistorial(
                        evento && evento.ciclo
                    )
                ) +
            "</span>" +
            '<span class="historial-detalle-fecha">' +
                escaparHTMLHistorial(
                    valorDetalleHistorial(
                        evento && evento.fecha
                    )
                ) +
            "</span>" +
        "</div>" +
        '<dl class="historial-detalle-lista">' +
            construirCampoDetalleHistorial(
                "ID del evento",
                evento && evento.evento_id
            ) +
            construirCampoDetalleHistorial(
                "Hash de paradas",
                evento && evento.paradas_hash,
                "historial-detalle-campo-hash"
            ) +
            construirCampoDetalleHistorial(
                "Motivo",
                evento && evento.motivo,
                "historial-detalle-campo-motivo"
            ) +
            '<div class="historial-detalle-campo">' +
                "<dt>" +
                    "Referencia a la confirmación" +
                "</dt>" +
                "<dd>" +
                    referenciaHTML +
                "</dd>" +
            "</div>" +
            '<div class="historial-detalle-campo">' +
                "<dt>" +
                    "Origen" +
                "</dt>" +
                "<dd>" +
                    escaparHTMLHistorial(
                        valorDetalleHistorial(
                            evento && evento.origen
                        )
                    ) +
                "</dd>" +
            "</div>" +
            construirCampoDetalleHistorial(
                "Número de fila",
                evento && evento.fila
            ) +
            construirCampoDetalleHistorial(
                "Fila de origen",
                evento && evento.fila_origen
            ) +
        "</dl>"
    );
}


function obtenerClaveEventoDesdeElemento(elemento) {

    let actual =
        elemento;


    while (actual) {

        if (
            typeof actual.getAttribute ===
            "function"
        ) {

            const clave =
                actual.getAttribute(
                    "data-evento-clave"
                );


            if (clave) {

                return {
                    clave: clave,
                    elemento: actual
                };

            }

        }


        actual =
            actual.parentNode || null;

    }


    return null;
}


function buscarFilaHistorialPorClave(clave) {

    const resultados =
        document.getElementById(
            "historial-resultados"
        );


    if (
        !resultados ||
        typeof resultados.querySelectorAll !==
        "function"
    ) {

        return null;

    }


    const filas =
        resultados.querySelectorAll(
            "tr[data-evento-clave]"
        );


    for (let i = 0; i < filas.length; i++) {

        if (
            filas[i] &&
            typeof filas[i].getAttribute ===
            "function" &&
            filas[i].getAttribute(
                "data-evento-clave"
            ) === clave
        ) {

            return filas[i];

        }

    }


    return null;
}


function localizarConfirmacionHistorial(referencia) {

    const buscada =
        textoHistorial(referencia);


    if (buscada === "") {

        return false;

    }


    const objetivo =
        estadoHistorial.eventos.find(
            function(evento) {

                return (
                    textoHistorial(
                        evento &&
                        evento.evento_id
                    ) === buscada &&
                    etiquetaEventoHistorial(
                        evento
                    ) === "CONFIRMA"
                );

            }
        ) || null;


    if (!objetivo) {

        return false;

    }


    cerrarDetalleHistorial(false);


    const fila =
        buscarFilaHistorialPorClave(
            claveEventoHistorial(objetivo)
        );


    if (fila) {

        if (
            fila.classList &&
            typeof fila.classList.add ===
            "function"
        ) {

            fila.classList.add(
                "historial-fila-resaltada"
            );

        }


        if (
            typeof fila.scrollIntoView ===
            "function"
        ) {

            fila.scrollIntoView({
                block: "center",
                behavior: "smooth"
            });

        }


        if (
            typeof fila.focus ===
            "function"
        ) {

            fila.focus();

        }

    }


    return true;
}


function concatenarSinDuplicadosHistorial(
    actuales,
    nuevos
) {

    const vistos =
        new Set();

    const resultado = [];


    const lista =
        (
            Array.isArray(actuales)
                ? actuales
                : []
        ).concat(
            Array.isArray(nuevos)
                ? nuevos
                : []
        );


    lista.forEach(
        function(evento) {

            const clave =
                claveEventoHistorial(
                    evento
                );


            if (
                clave === "" ||
                vistos.has(clave)
            ) {

                return;

            }


            vistos.add(clave);

            resultado.push(evento);

        }
    );


    return resultado;
}


function serializarCursorHistorial(cursor) {

    if (cursor === null || cursor === undefined) {

        return "";

    }


    if (typeof cursor === "string") {

        return cursor.trim();

    }


    if (typeof cursor !== "object") {

        return "";

    }


    const momento =
        textoHistorial(cursor.momento);

    const fila =
        Number(cursor.fila);


    if (
        momento !== "" &&
        Number.isFinite(fila)
    ) {

        return momento + "|" + fila;

    }


    if (typeof cursor.desde === "string") {

        return cursor.desde.trim();

    }


    return "";
}


function agruparEventosHistorial(eventos) {

    const lista =
        Array.isArray(eventos)
            ? eventos
            : [];

    const grupos = [];

    const indicePorClave = Object.create(null);


    lista.forEach(
        function(evento, indice) {

            if (!evento || typeof evento !== "object") {

                return;

            }


            const vehiculoId =
                textoHistorial(
                    evento.vehiculo_id
                ) || "SIN VEHÍCULO";

            const cicloNumero =
                Number(evento.ciclo);

            const ciclo =
                Number.isFinite(cicloNumero)
                    ? cicloNumero
                    : 0;

            const clave =
                vehiculoId + "|" + ciclo;


            if (!indicePorClave[clave]) {

                indicePorClave[clave] = {
                    vehiculoId: vehiculoId,
                    ciclo: ciclo,
                    eventos: [],
                    primerIndice: indice
                };

                grupos.push(
                    indicePorClave[clave]
                );

            }


            indicePorClave[clave].eventos.push({
                evento: evento,
                indice: indice
            });

        }
    );


    grupos.forEach(
        function(grupo) {

            grupo.eventos.sort(
                compararEventosHistorial
            );

            grupo.eventos =
                grupo.eventos.map(
                    function(entrada) {

                        return entrada.evento;

                    }
                );

        }
    );


    grupos.sort(
        function(a, b) {

            const momentoA =
                momentoOrdenableHistorial(
                    a.eventos[0] &&
                    a.eventos[0].momento
                );

            const momentoB =
                momentoOrdenableHistorial(
                    b.eventos[0] &&
                    b.eventos[0].momento
                );


            if (
                momentoA !== null &&
                momentoB !== null &&
                momentoA !== momentoB
            ) {

                return momentoA - momentoB;

            }


            if (
                momentoA === null &&
                momentoB !== null
            ) {

                return 1;

            }


            if (
                momentoA !== null &&
                momentoB === null
            ) {

                return -1;

            }


            if (a.vehiculoId !== b.vehiculoId) {

                return a.vehiculoId.localeCompare(
                    b.vehiculoId,
                    "es"
                );

            }


            return a.ciclo - b.ciclo;

        }
    );


    return grupos;
}


function construirHTMLHistorial(grupos) {

    const lista =
        Array.isArray(grupos)
            ? grupos
            : [];


    if (lista.length === 0) {

        return (
            '<div class="historial-vacio">' +
                "No hay acontecimientos para los filtros seleccionados." +
            "</div>"
        );

    }


    return lista.map(
        function(grupo) {

            const eventos =
                Array.isArray(grupo.eventos)
                    ? grupo.eventos
                    : [];


            const filas =
                eventos.map(
                    function(evento) {

                        const etiqueta =
                            etiquetaEventoHistorial(
                                evento
                            );

                        const claseTipo =
                            etiqueta === "CONFIRMA"
                                ? " historial-tipo-confirma"
                                : (
                                    etiqueta === "DESCONFIRMA"
                                        ? " historial-tipo-desconfirma"
                                        : ""
                                );

                        const marcaMigracion =
                            esEventoMigracion(evento)
                                ? (
                                    '<span class="historial-marca-migracion">' +
                                        "MIGRACIÓN" +
                                    "</span>"
                                )
                                : "";

                        const clave =
                            claveEventoHistorial(evento);

                        const etiquetaDetalle =
                            "Ver detalle del acontecimiento " +
                            etiqueta +
                            " del vehículo " +
                            valorDetalleHistorial(
                                evento.vehiculo_id
                            ) +
                            ", ciclo " +
                            valorDetalleHistorial(
                                grupo.ciclo
                            ) +
                            ", " +
                            formatearHoraHistorial(
                                evento.momento
                            );


                        return (
                            '<tr class="historial-fila-evento" ' +
                                'tabindex="-1" ' +
                                'data-evento-clave="' +
                                    escaparHTMLHistorial(clave) +
                                '">' +
                                "<td>" +
                                    escaparHTMLHistorial(
                                        formatearHoraHistorial(
                                            evento.momento
                                        )
                                    ) +
                                "</td>" +
                                "<td>" +
                                    '<span class="historial-tipo' +
                                        claseTipo +
                                    '">' +
                                        escaparHTMLHistorial(
                                            etiqueta
                                        ) +
                                    "</span>" +
                                    marcaMigracion +
                                "</td>" +
                                "<td>" +
                                    escaparHTMLHistorial(
                                        grupo.ciclo
                                    ) +
                                "</td>" +
                                "<td>" +
                                    escaparHTMLHistorial(
                                        evento.usuario || "—"
                                    ) +
                                "</td>" +
                                "<td>" +
                                    escaparHTMLHistorial(
                                        evento.ruta_id || "—"
                                    ) +
                                "</td>" +
                                "<td>" +
                                    escaparHTMLHistorial(
                                        formatearHoraHistorial(
                                            evento.hora_salida
                                        )
                                    ) +
                                "</td>" +
                                "<td>" +
                                    escaparHTMLHistorial(
                                        formatearParadasHistorial(
                                            evento.paradas_total
                                        )
                                    ) +
                                "</td>" +
                                "<td>" +
                                    '<button type="button" ' +
                                        'class="historial-boton-detalle" ' +
                                        'data-evento-clave="' +
                                            escaparHTMLHistorial(clave) +
                                        '" ' +
                                        'aria-label="' +
                                            escaparHTMLHistorial(
                                                etiquetaDetalle
                                            ) +
                                        '">' +
                                        "Ver detalle" +
                                    "</button>" +
                                "</td>" +
                            "</tr>"
                        );

                    }
                ).join("");


            const cantidad =
                eventos.length;

            const textoCantidad =
                cantidad === 1
                    ? "1 acontecimiento"
                    : cantidad + " acontecimientos";


            return (
                '<article class="historial-grupo">' +
                    '<header class="historial-grupo-cabecera">' +
                        "<div>" +
                            '<strong class="historial-vehiculo">' +
                                escaparHTMLHistorial(
                                    grupo.vehiculoId
                                ) +
                            "</strong>" +
                            '<span class="historial-ciclo">' +
                                "Ciclo " +
                                escaparHTMLHistorial(
                                    grupo.ciclo
                                ) +
                            "</span>" +
                        "</div>" +
                        '<span class="historial-grupo-meta">' +
                            escaparHTMLHistorial(
                                textoCantidad
                            ) +
                        "</span>" +
                    "</header>" +
                    '<div class="historial-tabla-wrapper">' +
                        '<table class="historial-tabla">' +
                            "<thead>" +
                                "<tr>" +
                                    "<th>Hora</th>" +
                                    "<th>Acontecimiento</th>" +
                                    "<th>Ciclo</th>" +
                                    "<th>Usuario</th>" +
                                    "<th>Ruta</th>" +
                                    "<th>Salida</th>" +
                                    "<th>Paradas</th>" +
                                    "<th>Detalle</th>" +
                                "</tr>" +
                            "</thead>" +
                            "<tbody>" +
                                filas +
                            "</tbody>" +
                        "</table>" +
                    "</div>" +
                "</article>"
            );

        }
    ).join("");
}


/* ============================================================
   VEHÍCULOS DISPONIBLES
============================================================ */

function obtenerVehiculosHistorial() {

    const datos =
        window.DATOS_MOCK || {};

    const origen =
        Array.isArray(datos.VEHICULOS)
            ? datos.VEHICULOS
            : (
                Array.isArray(datos.vehiculos)
                    ? datos.vehiculos
                    : []
            );

    const vistos =
        Object.create(null);

    const vehiculos = [];


    origen.forEach(
        function(vehiculo) {

            if (!vehiculo || typeof vehiculo !== "object") {

                return;

            }


            const id =
                textoHistorial(
                    vehiculo.id !== undefined
                        ? vehiculo.id
                        : (
                            vehiculo.id_vehiculo !== undefined
                                ? vehiculo.id_vehiculo
                                : vehiculo.vehiculo_id
                        )
                );

            const nombre =
                textoHistorial(
                    vehiculo.nombre ||
                    vehiculo.name ||
                    id
                );


            if (
                id === "" ||
                vistos[id]
            ) {

                return;

            }


            vistos[id] = true;

            vehiculos.push({
                id: id,
                nombre: nombre || id
            });

        }
    );


    return vehiculos;
}


function construirOpcionesVehiculoHistorial() {

    const opciones = [
        '<option value="">Todos</option>'
    ];


    obtenerVehiculosHistorial().forEach(
        function(vehiculo) {

            opciones.push(
                '<option value="' +
                    escaparHTMLHistorial(vehiculo.id) +
                '">' +
                    escaparHTMLHistorial(vehiculo.nombre) +
                "</option>"
            );

        }
    );


    return opciones.join("");
}


/* ============================================================
   DETALLE DEL ACONTECIMIENTO · B7.2
============================================================ */

function obtenerFocusablesDetalleHistorial() {

    const detalle =
        estadoHistorial.detalle;


    if (!detalle || !detalle.panel) {

        return [];

    }


    if (
        typeof detalle.panel.querySelectorAll ===
        "function"
    ) {

        const encontrados =
            detalle.panel.querySelectorAll(
                'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
            );

        const focusables = [];


        for (let i = 0; i < encontrados.length; i++) {

            const elemento =
                encontrados[i];


            if (
                elemento &&
                elemento.disabled !== true &&
                elemento.hidden !== true
            ) {

                focusables.push(elemento);

            }

        }


        if (focusables.length > 0) {

            return focusables;

        }

    }


    return detalle.cerrar
        ? [detalle.cerrar]
        : [];
}


function manejarTecladoDetalleHistorial(evento) {

    if (evento.key === "Escape") {

        if (typeof evento.preventDefault === "function") {

            evento.preventDefault();

        }


        cerrarDetalleHistorial(true);

        return;

    }


    if (evento.key !== "Tab") {

        return;

    }


    const focusables =
        obtenerFocusablesDetalleHistorial();


    if (focusables.length === 0) {

        if (typeof evento.preventDefault === "function") {

            evento.preventDefault();

        }

        return;

    }


    const primero =
        focusables[0];

    const ultimo =
        focusables[focusables.length - 1];

    const activo =
        document.activeElement;


    if (
        evento.shiftKey &&
        activo === primero
    ) {

        if (typeof evento.preventDefault === "function") {

            evento.preventDefault();

        }

        ultimo.focus();

        return;

    }


    if (
        !evento.shiftKey &&
        activo === ultimo
    ) {

        if (typeof evento.preventDefault === "function") {

            evento.preventDefault();

        }

        primero.focus();

    }
}


function manejarClickDetalleHistorial(evento) {

    const objetivo =
        evento.target;


    if (
        !objetivo ||
        typeof objetivo.getAttribute !==
        "function"
    ) {

        return;

    }


    const referencia =
        objetivo.getAttribute(
            "data-confirmacion-ref"
        );


    if (!referencia) {

        return;

    }


    if (typeof evento.preventDefault === "function") {

        evento.preventDefault();

    }


    localizarConfirmacionHistorial(referencia);
}


function crearDetalleHistorial() {

    if (estadoHistorial.detalle) {

        return estadoHistorial.detalle;

    }


    const overlay =
        document.createElement("div");

    overlay.id = "historial-detalle";

    overlay.className = "historial-detalle-overlay";

    overlay.hidden = true;

    overlay.setAttribute("role", "dialog");

    overlay.setAttribute("aria-modal", "true");

    overlay.setAttribute(
        "aria-labelledby",
        "historial-detalle-titulo"
    );

    overlay.setAttribute("aria-hidden", "true");


    const panel =
        document.createElement("div");

    panel.className = "historial-detalle-panel";

    panel.setAttribute("role", "document");


    const cabecera =
        document.createElement("header");

    cabecera.className = "historial-detalle-cabecera";


    const bloqueTitulo =
        document.createElement("div");


    const eyebrow =
        document.createElement("div");

    eyebrow.className = "eyebrow";

    eyebrow.textContent =
        "DETALLE DEL ACONTECIMIENTO";


    const titulo =
        document.createElement("h2");

    titulo.id =
        "historial-detalle-titulo";

    titulo.textContent =
        "Detalle del acontecimiento";


    bloqueTitulo.appendChild(eyebrow);

    bloqueTitulo.appendChild(titulo);


    const cerrar =
        document.createElement("button");

    cerrar.type = "button";

    cerrar.id =
        "historial-detalle-cerrar";

    cerrar.className =
        "historial-detalle-cerrar";

    cerrar.setAttribute(
        "aria-label",
        "Cerrar detalle del acontecimiento"
    );

    cerrar.textContent = "×";


    cabecera.appendChild(bloqueTitulo);

    cabecera.appendChild(cerrar);


    const contenido =
        document.createElement("div");

    contenido.id =
        "historial-detalle-contenido";

    contenido.className =
        "historial-detalle-contenido";


    panel.appendChild(cabecera);

    panel.appendChild(contenido);

    overlay.appendChild(panel);


    const contenedor =
        document.body ||
        document.getElementById(
            "historial-resultados"
        );


    if (contenedor) {

        contenedor.appendChild(overlay);

    }


    cerrar.addEventListener(
        "click",
        function() {

            cerrarDetalleHistorial(true);

        }
    );


    overlay.addEventListener(
        "click",
        function(evento) {

            if (evento.target === overlay) {

                cerrarDetalleHistorial(true);

            }

        }
    );


    overlay.addEventListener(
        "keydown",
        manejarTecladoDetalleHistorial
    );


    contenido.addEventListener(
        "click",
        manejarClickDetalleHistorial
    );


    estadoHistorial.detalle = {
        overlay: overlay,
        panel: panel,
        cabecera: cabecera,
        titulo: titulo,
        cerrar: cerrar,
        contenido: contenido
    };


    return estadoHistorial.detalle;
}


function abrirDetalleHistorial(evento, disparador) {

    if (!evento || typeof evento !== "object") {

        return false;

    }


    const detalle =
        crearDetalleHistorial();


    if (!detalle) {

        return false;

    }


    estadoHistorial.detalleEvento =
        evento;

    estadoHistorial.detalleDisparador =
        disparador ||
        document.activeElement ||
        null;


    detalle.contenido.innerHTML =
        construirHTMLDetalleHistorial(
            evento
        );

    detalle.overlay.hidden = false;

    detalle.overlay.setAttribute(
        "aria-hidden",
        "false"
    );


    if (
        detalle.overlay.classList &&
        typeof detalle.overlay.classList.add ===
        "function"
    ) {

        detalle.overlay.classList.add(
            "activo"
        );

    }


    if (
        detalle.cerrar &&
        typeof detalle.cerrar.focus ===
        "function"
    ) {

        detalle.cerrar.focus();

    }


    return true;
}


function abrirDetallePorClave(clave, disparador) {

    const evento =
        buscarEventoHistorialPorClave(clave);


    if (!evento) {

        return false;

    }


    return abrirDetalleHistorial(
        evento,
        disparador
    );
}


function cerrarDetalleHistorial(restaurarFoco) {

    const detalle =
        estadoHistorial.detalle;

    const disparador =
        estadoHistorial.detalleDisparador;


    estadoHistorial.detalleEvento = null;

    estadoHistorial.detalleDisparador = null;


    if (!detalle) {

        return;

    }


    detalle.overlay.hidden = true;

    detalle.overlay.setAttribute(
        "aria-hidden",
        "true"
    );


    if (
        detalle.overlay.classList &&
        typeof detalle.overlay.classList.remove ===
        "function"
    ) {

        detalle.overlay.classList.remove(
            "activo"
        );

    }


    if (
        restaurarFoco &&
        disparador &&
        typeof disparador.focus ===
        "function"
    ) {

        disparador.focus();

    }
}


function manejarClickResultadosHistorial(evento) {

    const encontrado =
        obtenerClaveEventoDesdeElemento(
            evento.target
        );


    if (!encontrado) {

        return;

    }


    abrirDetallePorClave(
        encontrado.clave,
        encontrado.elemento
    );
}


/* ============================================================
   B7.3 · ESTADO ACTUAL E INCONSISTENCIAS
============================================================ */

function crearElementoHistorial(tag, id, clase) {

    const elemento =
        document.createElement(tag);


    if (id) {

        elemento.id = id;

    }


    if (clase) {

        elemento.className = clase;

    }


    return elemento;
}


function insertarPanelesContextoHistorial(wrapper) {

    const ancla =
        document.getElementById(
            "historial-filtros"
        );

    const padre =
        ancla && ancla.parentNode;


    if (padre) {

        if (
            typeof padre.insertBefore ===
            "function" &&
            ancla.nextSibling
        ) {

            padre.insertBefore(
                wrapper,
                ancla.nextSibling
            );

            return;

        }


        if (
            typeof padre.appendChild ===
            "function"
        ) {

            padre.appendChild(wrapper);

            return;

        }

    }


    if (
        document.body &&
        typeof document.body.appendChild ===
        "function"
    ) {

        document.body.appendChild(wrapper);

    }
}


function crearPanelesContextoHistorial() {

    if (estadoHistorial.panelesContexto) {

        return estadoHistorial.panelesContexto;

    }


    let wrapper =
        document.getElementById(
            "historial-contexto"
        );


    if (!wrapper) {

        wrapper =
            crearElementoHistorial(
                "div",
                "historial-contexto",
                "historial-contexto"
            );


        const estado =
            crearElementoHistorial(
                "section",
                "historial-estado-actual",
                "historial-estado-actual"
            );

        estado.setAttribute(
            "aria-labelledby",
            "historial-estado-titulo"
        );


        const cabeceraEstado =
            crearElementoHistorial(
                "div",
                "",
                "historial-seccion-cabecera"
            );


        const bloqueTituloEstado =
            crearElementoHistorial(
                "div",
                "",
                ""
            );


        const eyebrowEstado =
            crearElementoHistorial(
                "div",
                "",
                "eyebrow"
            );

        eyebrowEstado.textContent =
            "ESTADO ACTUAL";


        const tituloEstado =
            crearElementoHistorial(
                "h3",
                "historial-estado-titulo",
                ""
            );

        tituloEstado.textContent =
            "Estado por vehículo";


        bloqueTituloEstado.appendChild(
            eyebrowEstado
        );

        bloqueTituloEstado.appendChild(
            tituloEstado
        );


        const fechaEstado =
            crearElementoHistorial(
                "span",
                "historial-estado-fecha",
                "historial-seccion-meta"
            );


        cabeceraEstado.appendChild(
            bloqueTituloEstado
        );

        cabeceraEstado.appendChild(
            fechaEstado
        );


        const contenidoEstado =
            crearElementoHistorial(
                "div",
                "historial-estado-contenido",
                "historial-estado-contenido"
            );


        const notaEstado =
            crearElementoHistorial(
                "p",
                "historial-estado-nota",
                "historial-nota-ciclos"
            );

        notaEstado.textContent =
            "El historial completo de ciclos se muestra más abajo. " +
            "Los ciclos anteriores no representan el estado vigente.";


        estado.appendChild(
            cabeceraEstado
        );

        estado.appendChild(
            contenidoEstado
        );

        estado.appendChild(
            notaEstado
        );


        const inconsistencias =
            crearElementoHistorial(
                "div",
                "historial-inconsistencias",
                "historial-inconsistencias"
            );

        inconsistencias.hidden = true;

        inconsistencias.setAttribute(
            "aria-live",
            "polite"
        );


        const cabeceraInconsistencias =
            crearElementoHistorial(
                "div",
                "",
                "historial-inconsistencias-cabecera"
            );


        const tituloInconsistencias =
            crearElementoHistorial(
                "strong",
                "",
                "historial-inconsistencias-titulo"
            );

        tituloInconsistencias.textContent =
            "Inconsistencias detectadas";


        const resumenInconsistencias =
            crearElementoHistorial(
                "span",
                "historial-inconsistencias-resumen",
                "historial-inconsistencias-resumen"
            );


        cabeceraInconsistencias.appendChild(
            tituloInconsistencias
        );

        cabeceraInconsistencias.appendChild(
            resumenInconsistencias
        );


        const contenidoInconsistencias =
            crearElementoHistorial(
                "div",
                "historial-inconsistencias-contenido",
                "historial-inconsistencias-contenido"
            );


        inconsistencias.appendChild(
            cabeceraInconsistencias
        );

        inconsistencias.appendChild(
            contenidoInconsistencias
        );


        wrapper.appendChild(estado);

        wrapper.appendChild(inconsistencias);

        insertarPanelesContextoHistorial(
            wrapper
        );

    }


    const estado =
        document.getElementById(
            "historial-estado-actual"
        );

    const contenidoEstado =
        document.getElementById(
            "historial-estado-contenido"
        );

    const fechaEstado =
        document.getElementById(
            "historial-estado-fecha"
        );

    const inconsistencias =
        document.getElementById(
            "historial-inconsistencias"
        );

    const contenidoInconsistencias =
        document.getElementById(
            "historial-inconsistencias-contenido"
        );

    const resumenInconsistencias =
        document.getElementById(
            "historial-inconsistencias-resumen"
        );


    estadoHistorial.panelesContexto = {
        wrapper: wrapper,
        estado: estado,
        contenidoEstado: contenidoEstado,
        fechaEstado: fechaEstado,
        inconsistencias: inconsistencias,
        contenidoInconsistencias:
            contenidoInconsistencias,
        resumenInconsistencias:
            resumenInconsistencias
    };


    return estadoHistorial.panelesContexto;
}


function clasificarEstadoConfirmacionHistorial(
    confirmacion
) {

    const valor =
        textoHistorial(
            confirmacion &&
            confirmacion.estado
        );

    const normalizado =
        valor
            .toUpperCase()
            .replace(/\s+/g, "_");


    if (
        [
            "SI",
            "CONFIRMADA",
            "CONFIRMADO",
            "CONFIRMA"
        ].indexOf(normalizado) !== -1
    ) {

        return {
            etiqueta: "CONFIRMADA",
            clase: "confirmada",
            original: valor
        };

    }


    if (
        [
            "NO",
            "SIN_CONFIRMAR",
            "SIN_CONFIRMADA",
            "NO_CONFIRMADA",
            "PENDIENTE"
        ].indexOf(normalizado) !== -1
    ) {

        return {
            etiqueta: "SIN CONFIRMAR",
            clase: "sin-confirmar",
            original: valor
        };

    }


    return {
        etiqueta: "INVALIDA",
        clase: "invalida",
        original: valor
    };
}


function formatearMomentoHistorial(valor) {

    const texto =
        textoHistorial(valor);


    if (texto === "") {

        return "No disponible";

    }


    const coincidencia =
        /^(\d{4}-\d{2}-\d{2})[T\s](\d{1,2}):(\d{2})/.exec(
            texto
        );


    if (coincidencia) {

        return (
            coincidencia[1] +
            " " +
            String(
                coincidencia[2]
            ).padStart(2, "0") +
            ":" +
            coincidencia[3]
        );

    }


    return texto;
}


function formatearHoraEstadoHistorial(valor) {

    const texto =
        textoHistorial(valor);


    if (texto === "") {

        return "No disponible";

    }


    return formatearHoraHistorial(texto);
}


function buscarEventoHistorialPorId(eventoId) {

    const buscado =
        textoHistorial(eventoId);


    if (buscado === "") {

        return null;

    }


    return estadoHistorial.eventos.find(
        function(evento) {

            return (
                textoHistorial(
                    evento &&
                    evento.evento_id
                ) === buscado
            );

        }
    ) || null;
}


function obtenerUltimoEventoEstadoHistorial(
    confirmacion
) {

    if (!confirmacion || typeof confirmacion !== "object") {

        return null;

    }


    const encontrado =
        buscarEventoHistorialPorId(
            confirmacion.evento_id
        );


    if (encontrado) {

        return encontrado;

    }


    const clasificacion =
        clasificarEstadoConfirmacionHistorial(
            confirmacion
        );


    if (
        clasificacion.clase === "confirmada" &&
        textoHistorial(
            confirmacion.confirmada_en
        ) !== ""
    ) {

        return {
            evento: "CONFIRMA",
            momento:
                confirmacion.confirmada_en,
            usuario:
                confirmacion.confirmada_por,
            origen:
                confirmacion.origen_estado
        };

    }


    if (
        clasificacion.clase === "sin-confirmar" &&
        textoHistorial(
            confirmacion.desconfirmada_en
        ) !== ""
    ) {

        return {
            evento: "DESCONFIRMA",
            momento:
                confirmacion.desconfirmada_en,
            usuario:
                confirmacion.desconfirmada_por,
            motivo:
                confirmacion.motivo,
            origen:
                confirmacion.origen_estado
        };

    }


    return null;
}


function construirTextoUltimoEventoHistorial(
    confirmacion
) {

    const evento =
        obtenerUltimoEventoEstadoHistorial(
            confirmacion
        );


    if (!evento) {

        return "No disponible";

    }


    const partes = [
        etiquetaEventoHistorial(evento),
        formatearMomentoHistorial(
            evento.momento
        )
    ];

    const usuario =
        textoHistorial(evento.usuario);


    if (usuario !== "") {

        partes.push(usuario);

    }


    return partes.join(" · ");
}


function construirCampoEstadoHistorial(
    etiqueta,
    valor,
    clase
) {

    return (
        '<div class="historial-estado-campo' +
            (
                clase
                    ? " " + clase
                    : ""
            ) +
        '">' +
            "<dt>" +
                escaparHTMLHistorial(etiqueta) +
            "</dt>" +
            "<dd>" +
                escaparHTMLHistorial(
                    valorDetalleHistorial(valor)
                ) +
            "</dd>" +
        "</div>"
    );
}


function construirHTMLTarjetaEstadoHistorial(
    confirmacion
) {

    const clasificacion =
        clasificarEstadoConfirmacionHistorial(
            confirmacion
        );

    const vehiculo =
        valorDetalleHistorial(
            confirmacion &&
            confirmacion.vehiculo_id
        );

    const ciclo =
        valorDetalleHistorial(
            confirmacion &&
            confirmacion.ciclo
        );

    const usuario =
        textoHistorial(
            confirmacion &&
            confirmacion.confirmada_por
        ) ||
        textoHistorial(
            confirmacion &&
            confirmacion.desconfirmada_por
        );

    const ruta =
        valorDetalleHistorial(
            confirmacion &&
            confirmacion.ruta_id
        );

    const horaSalida =
        formatearHoraEstadoHistorial(
            confirmacion &&
            confirmacion.hora_salida
        );

    const paradas =
        valorDetalleHistorial(
            confirmacion &&
            confirmacion.paradas_total
        );

    const confirmadaEn =
        formatearMomentoHistorial(
            confirmacion &&
            confirmacion.confirmada_en
        );

    const origenEstado =
        textoHistorial(
            confirmacion &&
            confirmacion.origen_estado
        );

    const filasDuplicadas =
        Number(
            confirmacion &&
            confirmacion.filas_duplicadas
        );

    const tieneDuplicados =
        Boolean(
            confirmacion &&
            confirmacion.duplicados
        ) ||
        (
            Number.isFinite(filasDuplicadas) &&
            filasDuplicadas > 0
        );


    const avisoDuplicados =
        tieneDuplicados
            ? (
                '<div class="historial-estado-aviso" role="status">' +
                    "El estado de este vehículo tiene filas duplicadas en la hoja." +
                    (
                        Number.isFinite(filasDuplicadas) &&
                        filasDuplicadas > 0
                            ? (
                                " Filas duplicadas: " +
                                escaparHTMLHistorial(
                                    filasDuplicadas
                                ) +
                                "."
                            )
                            : ""
                    ) +
                "</div>"
            )
            : "";


    return (
        '<article class="historial-estado-vehiculo historial-estado-' +
            escaparHTMLHistorial(
                clasificacion.clase
            ) +
        '" data-vehiculo-id="' +
            escaparHTMLHistorial(vehiculo) +
        '" data-ciclo-actual="' +
            escaparHTMLHistorial(ciclo) +
        '">' +
            '<header class="historial-estado-cabecera">' +
                '<div class="historial-estado-identidad">' +
                    '<strong class="historial-estado-vehiculo-id">' +
                        escaparHTMLHistorial(vehiculo) +
                    "</strong>" +
                    '<span class="historial-estado-ciclo">' +
                        "Ciclo " +
                        escaparHTMLHistorial(ciclo) +
                    "</span>" +
                "</div>" +
                '<span class="historial-estado-badge historial-estado-badge-' +
                    escaparHTMLHistorial(
                        clasificacion.clase
                    ) +
                '">' +
                    escaparHTMLHistorial(
                        clasificacion.etiqueta
                    ) +
                "</span>" +
            "</header>" +
            '<dl class="historial-estado-datos">' +
                construirCampoEstadoHistorial(
                    "Ciclo actual",
                    ciclo
                ) +
                construirCampoEstadoHistorial(
                    "Último acontecimiento",
                    construirTextoUltimoEventoHistorial(
                        confirmacion
                    ),
                    "historial-estado-campo-ultimo"
                ) +
                construirCampoEstadoHistorial(
                    "Fecha y hora de confirmación",
                    confirmadaEn
                ) +
                construirCampoEstadoHistorial(
                    "Usuario informativo",
                    usuario
                ) +
                construirCampoEstadoHistorial(
                    "Ruta",
                    ruta
                ) +
                construirCampoEstadoHistorial(
                    "Hora de salida",
                    horaSalida
                ) +
                construirCampoEstadoHistorial(
                    "Número de paradas",
                    paradas
                ) +
                (
                    origenEstado !== ""
                        ? construirCampoEstadoHistorial(
                            "Origen del estado",
                            origenEstado
                        )
                        : ""
                ) +
            "</dl>" +
            avisoDuplicados +
        "</article>"
    );
}


function filtrarConfirmacionesEstadoHistorial(
    confirmaciones,
    vehiculoId
) {

    const lista =
        Array.isArray(confirmaciones)
            ? confirmaciones
            : [];

    const filtro =
        textoHistorial(vehiculoId);


    if (filtro === "") {

        return lista.slice();

    }


    return lista.filter(
        function(confirmacion) {

            return (
                textoHistorial(
                    confirmacion &&
                    confirmacion.vehiculo_id
                ) === filtro
            );

        }
    );
}


function construirHTMLEstadoActualHistorial(
    confirmaciones,
    vehiculoId
) {

    const visibles =
        filtrarConfirmacionesEstadoHistorial(
            confirmaciones,
            vehiculoId
        );


    if (visibles.length === 0) {

        return (
            '<div class="historial-vacio">' +
                (
                    textoHistorial(vehiculoId) !== ""
                        ? "No hay confirmaciones para el vehículo seleccionado."
                        : "No hay confirmaciones registradas para esta fecha."
                ) +
            "</div>"
        );

    }


    return visibles.map(
        construirHTMLTarjetaEstadoHistorial
    ).join("");
}


function esEntradaInformativaHistorial(entrada) {

    if (!entrada || typeof entrada !== "object") {

        return false;

    }


    const clase =
        textoHistorial(
            entrada.clase
        ).toUpperCase();

    const tipo =
        textoHistorial(
            entrada.tipo
        ).toUpperCase();


    return (
        clase === "PERMITIDO_VACIO" ||
        clase === "NO_APLICA" ||
        clase === "INFORMATIVO" ||
        clase === "AVISO" ||
        tipo === "INFORMATIVO" ||
        tipo === "AVISO"
    );
}


function obtenerListaInconsistenciaHistorial(valor) {

    if (Array.isArray(valor)) {

        return valor;

    }


    if (valor && typeof valor === "object") {

        return [valor];

    }


    return [];
}


function construirModeloInconsistenciasHistorial(
    respuesta
) {

    const datos =
        respuesta && typeof respuesta === "object"
            ? respuesta
            : {};

    const modelo = {
        bloqueantes: [],
        informativos: [],
        otras: [],
        total: 0
    };

    const categoriasConocidas =
        Object.create(null);


    CATEGORIAS_INCONSISTENCIA_HISTORIAL.forEach(
        function(categoria) {

            categoriasConocidas[
                categoria.clave
            ] = true;


            obtenerListaInconsistenciaHistorial(
                datos[categoria.clave]
            ).forEach(
                function(entrada) {

                    const destino =
                        categoria.tipo === "informativo" ||
                        esEntradaInformativaHistorial(
                            entrada
                        )
                            ? "informativos"
                            : "bloqueantes";


                    modelo[destino].push({
                        categoria: categoria.clave,
                        etiqueta: categoria.etiqueta,
                        entrada: entrada
                    });

                    modelo.total += 1;

                }
            );

        }
    );


    const totales =
        datos.totales &&
        typeof datos.totales === "object"
            ? datos.totales
            : {};


    Object.keys(totales).forEach(
        function(clave) {

            const total =
                Number(totales[clave]);


            if (
                !Number.isFinite(total) ||
                total <= 0
            ) {

                return;

            }


            const categoria =
                CATEGORIAS_INCONSISTENCIA_HISTORIAL.find(
                    function(candidata) {

                        return (
                            candidata.clave ===
                            clave
                        );

                    }
                ) || null;

            const detalladas =
                obtenerListaInconsistenciaHistorial(
                    datos[
                        categoria
                            ? categoria.clave
                            : clave
                    ]
                ).length;

            const sinDetalle =
                total - detalladas;


            if (sinDetalle <= 0) {

                return;

            }


            const entrada = {
                sin_detalle: true,
                total: sinDetalle
            };

            const destino =
                categoria
                    ? (
                        categoria.tipo === "informativo"
                            ? "informativos"
                            : "bloqueantes"
                    )
                    : "otras";


            modelo[destino].push({
                categoria: clave,
                etiqueta: categoria
                    ? categoria.etiqueta
                    : clave,
                entrada: entrada
            });

            modelo.total += 1;

        }
    );


    Object.keys(datos).forEach(
        function(clave) {

            if (categoriasConocidas[clave]) {

                return;

            }


            if (
                [
                    "ok",
                    "fecha",
                    "totales",
                    "error",
                    "mock"
                ].indexOf(clave) !== -1
            ) {

                return;

            }


            const valor =
                datos[clave];


            if (Array.isArray(valor)) {

                valor.forEach(
                    function(entrada) {

                        const destino =
                            esEntradaInformativaHistorial(
                                entrada
                            )
                                ? "informativos"
                                : "otras";


                        modelo[destino].push({
                            categoria: clave,
                            etiqueta: clave,
                            entrada: entrada
                        });

                        modelo.total += 1;

                    }
                );

                return;

            }


            if (
                valor &&
                typeof valor === "object"
            ) {

                modelo.otras.push({
                    categoria: clave,
                    etiqueta: clave,
                    entrada: valor
                });

                modelo.total += 1;

            }

        }
    );


    return modelo;
}


function entradaCoincideVehiculoHistorial(
    entrada,
    vehiculoId
) {

    const filtro =
        textoHistorial(vehiculoId);


    if (filtro === "") {

        return true;

    }


    if (!entrada || typeof entrada !== "object") {

        return true;

    }


    const vehiculo =
        textoHistorial(
            entrada.vehiculo_id
        );


    if (vehiculo === "") {

        return true;

    }


    return vehiculo === filtro;
}


function filtrarModeloInconsistenciasHistorial(
    modelo,
    vehiculoId
) {

    const base =
        modelo && typeof modelo === "object"
            ? modelo
            : {
                bloqueantes: [],
                informativos: [],
                otras: [],
                total: 0
            };

    const filtro =
        textoHistorial(vehiculoId);


    if (filtro === "") {

        return base;

    }


    function filtrar(lista) {

        return (
            Array.isArray(lista)
                ? lista
                : []
        ).filter(
            function(item) {

                return entradaCoincideVehiculoHistorial(
                    item && item.entrada,
                    filtro
                );

            }
        );

    }


    const bloqueantes =
        filtrar(base.bloqueantes);

    const informativos =
        filtrar(base.informativos);

    const otras =
        filtrar(base.otras);


    return {
        bloqueantes: bloqueantes,
        informativos: informativos,
        otras: otras,
        total:
            bloqueantes.length +
            informativos.length +
            otras.length
    };
}


function etiquetaMotivoInconsistenciaHistorial(
    motivo
) {

    const clave =
        textoHistorial(motivo).toUpperCase();


    if (
        ETIQUETAS_MOTIVO_INCONSISTENCIA_HISTORIAL[
            clave
        ]
    ) {

        return ETIQUETAS_MOTIVO_INCONSISTENCIA_HISTORIAL[
            clave
        ];

    }


    return textoHistorial(motivo) || "Sin motivo";
}


function etiquetaCampoInconsistenciaHistorial(
    campo
) {

    const clave =
        textoHistorial(campo);


    if (
        ETIQUETAS_CAMPO_INCONSISTENCIA_HISTORIAL[
            clave
        ]
    ) {

        return ETIQUETAS_CAMPO_INCONSISTENCIA_HISTORIAL[
            clave
        ];

    }


    return clave || "Campo";
}


function formatearValorInconsistenciaHistorial(
    valor
) {

    if (
        valor === null ||
        valor === undefined
    ) {

        return "No disponible";

    }


    if (Array.isArray(valor)) {

        return valor.map(
            formatearValorInconsistenciaHistorial
        ).join(", ");

    }


    if (typeof valor === "object") {

        try {

            return JSON.stringify(valor);

        } catch (error) {

            return String(valor);

        }

    }


    const texto =
        String(valor).trim();


    return texto === ""
        ? "No disponible"
        : texto;
}


function formatearCampoInconsistenciaHistorial(
    clave,
    valor
) {

    const nombre =
        textoHistorial(clave);


    if (nombre === "clase") {

        const clase =
            textoHistorial(valor).toUpperCase();


        if (
            ETIQUETAS_CLASE_INCONSISTENCIA_HISTORIAL[
                clase
            ]
        ) {

            return ETIQUETAS_CLASE_INCONSISTENCIA_HISTORIAL[
                clase
            ];

        }

    }


    if (nombre === "motivo") {

        return etiquetaMotivoInconsistenciaHistorial(
            valor
        );

    }


    return formatearValorInconsistenciaHistorial(
        valor
    );
}


function resumenInconsistenciaHistorial(entrada) {

    if (!entrada || typeof entrada !== "object") {

        return escaparHTMLHistorial(
            formatearValorInconsistenciaHistorial(
                entrada
            )
        );

    }


    if (entrada.sin_detalle) {

        return escaparHTMLHistorial(
            "El servidor declara " +
            formatearValorInconsistenciaHistorial(
                entrada.total
            ) +
            " caso(s) sin detalle."
        );

    }


    const partes = [];

    const vehiculo =
        textoHistorial(entrada.vehiculo_id);

    const fecha =
        textoHistorial(entrada.fecha);

    const motivo =
        textoHistorial(entrada.motivo);

    const campo =
        textoHistorial(entrada.campo);

    const eventoId =
        textoHistorial(entrada.evento_id);

    const fila =
        textoHistorial(entrada.fila);

    const ciclo =
        textoHistorial(entrada.ciclo);

    const referencia =
        textoHistorial(entrada.referencia);


    if (vehiculo !== "") {

        partes.push("Vehículo " + vehiculo);

    }


    if (fecha !== "") {

        partes.push(fecha);

    }


    if (motivo !== "") {

        partes.push(
            etiquetaMotivoInconsistenciaHistorial(
                motivo
            )
        );

    }


    if (campo !== "") {

        partes.push(
            "Campo " +
            etiquetaCampoInconsistenciaHistorial(
                campo
            )
        );

    }


    if (ciclo !== "") {

        partes.push("Ciclo " + ciclo);

    }


    if (referencia !== "") {

        partes.push("Referencia " + referencia);

    }


    if (eventoId !== "") {

        partes.push("Evento " + eventoId);

    }


    if (fila !== "") {

        partes.push("Fila " + fila);

    }


    if (
        Array.isArray(entrada.filas) &&
        entrada.filas.length > 0
    ) {

        partes.push(
            "Filas " +
            entrada.filas.join(", ")
        );

    }


    if (partes.length === 0) {

        return "Sin datos de identificación";

    }


    return escaparHTMLHistorial(
        partes.join(" · ")
    );
}


function detalleInconsistenciaHistorial(entrada) {

    if (!entrada || typeof entrada !== "object") {

        return (
            "<p>" +
                escaparHTMLHistorial(
                    formatearValorInconsistenciaHistorial(
                        entrada
                    )
                ) +
            "</p>"
        );

    }


    if (entrada.sin_detalle) {

        return (
            "<p>" +
                "La respuesta no incluye el detalle de estos casos." +
            "</p>"
        );

    }


    const claves =
        Object.keys(entrada);


    if (claves.length === 0) {

        return (
            "<p>" +
                "No disponible" +
            "</p>"
        );

    }


    const campos =
        claves.map(
            function(clave) {

                return (
                    '<div class="historial-inconsistencia-campo">' +
                        "<dt>" +
                            escaparHTMLHistorial(
                                etiquetaCampoInconsistenciaHistorial(
                                    clave
                                )
                            ) +
                        "</dt>" +
                        "<dd>" +
                            escaparHTMLHistorial(
                                formatearCampoInconsistenciaHistorial(
                                    clave,
                                    entrada[clave]
                                )
                            ) +
                        "</dd>" +
                    "</div>"
                );

            }
        ).join("");


    return (
        '<dl class="historial-inconsistencia-lista">' +
            campos +
        "</dl>"
    );
}


function construirEntradaInconsistenciaHistorial(
    item
) {

    const etiqueta =
        item && item.etiqueta
            ? item.etiqueta
            : "Sin clasificar";

    const categoria =
        item && item.categoria
            ? item.categoria
            : "otras";

    const entrada =
        item
            ? item.entrada
            : null;


    return (
        '<details class="historial-inconsistencia" data-categoria="' +
            escaparHTMLHistorial(categoria) +
        '">' +
            '<summary class="historial-inconsistencia-resumen">' +
                '<span class="historial-inconsistencia-categoria">' +
                    escaparHTMLHistorial(etiqueta) +
                "</span>" +
                '<span class="historial-inconsistencia-texto">' +
                    resumenInconsistenciaHistorial(
                        entrada
                    ) +
                "</span>" +
            "</summary>" +
            '<div class="historial-inconsistencia-detalle">' +
                detalleInconsistenciaHistorial(
                    entrada
                ) +
            "</div>" +
        "</details>"
    );
}


function construirSeccionInconsistenciasHistorial(
    clave,
    titulo,
    lista
) {

    const entradas =
        Array.isArray(lista)
            ? lista
            : [];


    if (entradas.length === 0) {

        return "";

    }


    return (
        '<section class="historial-inconsistencias-bloque historial-inconsistencias-' +
            escaparHTMLHistorial(clave) +
        '">' +
            "<h4>" +
                escaparHTMLHistorial(titulo) +
                ' <span class="historial-inconsistencias-cuenta">' +
                    escaparHTMLHistorial(
                        entradas.length
                    ) +
                "</span>" +
            "</h4>" +
            '<div class="historial-inconsistencias-lista">' +
                entradas.map(
                    construirEntradaInconsistenciaHistorial
                ).join("") +
            "</div>" +
        "</section>"
    );
}


function construirHTMLInconsistenciasHistorial(modelo) {

    const base =
        modelo && typeof modelo === "object"
            ? modelo
            : {
                bloqueantes: [],
                informativos: [],
                otras: []
            };


    return (
        construirSeccionInconsistenciasHistorial(
            "bloqueantes",
            "Bloqueantes",
            base.bloqueantes
        ) +
        construirSeccionInconsistenciasHistorial(
            "informativos",
            "Avisos informativos",
            base.informativos
        ) +
        construirSeccionInconsistenciasHistorial(
            "otras",
            "Sin clasificar (no se ocultan)",
            base.otras
        )
    );
}


function renderizarEstadoActualHistorial() {

    const paneles =
        crearPanelesContextoHistorial();


    if (
        !paneles ||
        !paneles.contenidoEstado
    ) {

        return;

    }


    if (paneles.fechaEstado) {

        paneles.fechaEstado.textContent =
            estadoHistorial.fecha ||
            "Sin fecha";

    }


    if (estadoHistorial.estadoActualCargando) {

        paneles.contenidoEstado.innerHTML =
            '<div class="historial-mensaje historial-cargando">' +
                "Cargando estado actual..." +
            "</div>";

        return;

    }


    if (estadoHistorial.estadoActualError !== "") {

        paneles.contenidoEstado.innerHTML =
            '<div class="historial-mensaje historial-error-local" role="alert">' +
                escaparHTMLHistorial(
                    estadoHistorial.estadoActualError
                ) +
            "</div>";

        return;

    }


    if (!estadoHistorial.estadoActualCargado) {

        paneles.contenidoEstado.innerHTML =
            '<div class="historial-vacio">' +
                "Estado actual pendiente de consulta." +
            "</div>";

        return;

    }


    paneles.contenidoEstado.innerHTML =
        construirHTMLEstadoActualHistorial(
            estadoHistorial.confirmaciones,
            estadoHistorial.vehiculoId
        );
}


function renderizarInconsistenciasHistorial() {

    const paneles =
        crearPanelesContextoHistorial();


    if (
        !paneles ||
        !paneles.inconsistencias ||
        !paneles.contenidoInconsistencias
    ) {

        return;

    }


    const banda =
        paneles.inconsistencias;

    const contenido =
        paneles.contenidoInconsistencias;

    const resumen =
        paneles.resumenInconsistencias;


    if (estadoHistorial.consistenciaCargando) {

        banda.hidden = true;

        contenido.innerHTML = "";

        if (resumen) {

            resumen.textContent =
                "Comprobando consistencia...";

        }

        return;

    }


    if (estadoHistorial.consistenciaError !== "") {

        banda.hidden = false;

        if (resumen) {

            resumen.textContent =
                "No se pudo comprobar";

        }

        contenido.innerHTML =
            '<div class="historial-inconsistencias-error" role="alert">' +
                escaparHTMLHistorial(
                    estadoHistorial.consistenciaError
                ) +
            "</div>";

        return;

    }


    if (!estadoHistorial.consistenciaCargada) {

        banda.hidden = true;

        contenido.innerHTML = "";

        if (resumen) {

            resumen.textContent = "";

        }

        return;

    }


    const modelo =
        filtrarModeloInconsistenciasHistorial(
            construirModeloInconsistenciasHistorial(
                estadoHistorial.consistencia
            ),
            estadoHistorial.vehiculoId
        );


    if (!modelo || modelo.total === 0) {

        banda.hidden = true;

        contenido.innerHTML = "";

        if (resumen) {

            resumen.textContent = "";

        }

        return;

    }


    banda.hidden = false;


    if (resumen) {

        const partes = [];

        if (modelo.bloqueantes.length > 0) {

            partes.push(
                modelo.bloqueantes.length +
                (
                    modelo.bloqueantes.length === 1
                        ? " bloqueante"
                        : " bloqueantes"
                )
            );

        }

        if (modelo.informativos.length > 0) {

            partes.push(
                modelo.informativos.length +
                (
                    modelo.informativos.length === 1
                        ? " aviso informativo"
                        : " avisos informativos"
                )
            );

        }

        if (modelo.otras.length > 0) {

            partes.push(
                modelo.otras.length +
                (
                    modelo.otras.length === 1
                        ? " sin clasificar"
                        : " sin clasificar"
                )
            );

        }

        resumen.textContent =
            partes.join(" · ");

    }


    contenido.innerHTML =
        construirHTMLInconsistenciasHistorial(
            modelo
        );
}


function mensajeErrorConsultaHistorial(
    error,
    porDefecto
) {

    if (
        error &&
        typeof error.message === "string" &&
        error.message.trim() !== ""
    ) {

        return error.message.trim();

    }


    return porDefecto;
}


async function cargarEstadoActualHistorial(token) {

    estadoHistorial.estadoActualCargando = true;

    estadoHistorial.estadoActualCargado = false;

    estadoHistorial.estadoActualError = "";

    estadoHistorial.confirmaciones = [];


    renderizarEstadoActualHistorial();


    try {

        const api =
            typeof API !== "undefined"
                ? API
                : window.API;


        if (
            !api ||
            typeof api.obtenerConfirmaciones !==
            "function"
        ) {

            throw new Error(
                "La API de confirmaciones no está disponible."
            );

        }


        const respuesta =
            await api.obtenerConfirmaciones({
                fecha: estadoHistorial.fecha
            });


        if (
            token !==
            estadoHistorial.tokenConsulta
        ) {

            return;

        }


        if (
            !respuesta ||
            respuesta.ok !== true
        ) {

            estadoHistorial.estadoActualError =
                (
                    respuesta &&
                    (
                        respuesta.error ||
                        respuesta.mensaje
                    )
                ) ||
                "No se ha podido cargar el estado actual.";

            estadoHistorial.estadoActualCargando = false;

            estadoHistorial.estadoActualCargado = false;

            renderizarEstadoActualHistorial();

            return;

        }


        estadoHistorial.confirmaciones =
            Array.isArray(respuesta.confirmaciones)
                ? respuesta.confirmaciones.slice()
                : [];

        estadoHistorial.estadoActualCargando = false;

        estadoHistorial.estadoActualCargado = true;

        renderizarEstadoActualHistorial();

    } catch (error) {

        if (
            token !==
            estadoHistorial.tokenConsulta
        ) {

            return;

        }


        estadoHistorial.estadoActualError =
            mensajeErrorConsultaHistorial(
                error,
                "No se ha podido cargar el estado actual."
            );

        estadoHistorial.estadoActualCargando = false;

        estadoHistorial.estadoActualCargado = false;

        renderizarEstadoActualHistorial();

    }

}


async function cargarConsistenciaHistorial(token) {

    estadoHistorial.consistenciaCargando = true;

    estadoHistorial.consistenciaCargada = false;

    estadoHistorial.consistenciaError = "";

    estadoHistorial.consistencia = null;


    renderizarInconsistenciasHistorial();


    try {

        const api =
            typeof API !== "undefined"
                ? API
                : window.API;


        if (
            !api ||
            typeof api.obtenerConsistenciaConfirmaciones !==
            "function"
        ) {

            throw new Error(
                "La API de consistencia no está disponible."
            );

        }


        const respuesta =
            await api.obtenerConsistenciaConfirmaciones(
                estadoHistorial.fecha
            );


        if (
            token !==
            estadoHistorial.tokenConsulta
        ) {

            return;

        }


        if (
            !respuesta ||
            respuesta.ok !== true
        ) {

            estadoHistorial.consistenciaError =
                (
                    respuesta &&
                    (
                        respuesta.error ||
                        respuesta.mensaje
                    )
                ) ||
                "No se ha podido comprobar la consistencia.";

            estadoHistorial.consistenciaCargando = false;

            estadoHistorial.consistenciaCargada = false;

            renderizarInconsistenciasHistorial();

            return;

        }


        estadoHistorial.consistencia =
            respuesta;

        estadoHistorial.consistenciaCargando = false;

        estadoHistorial.consistenciaCargada = true;

        renderizarInconsistenciasHistorial();

    } catch (error) {

        if (
            token !==
            estadoHistorial.tokenConsulta
        ) {

            return;

        }


        estadoHistorial.consistenciaError =
            mensajeErrorConsultaHistorial(
                error,
                "No se ha podido comprobar la consistencia."
            );

        estadoHistorial.consistenciaCargando = false;

        estadoHistorial.consistenciaCargada = false;

        renderizarInconsistenciasHistorial();

    }

}


/* ============================================================
   RENDERIZADO
============================================================ */

function renderizarHistorial() {

    const resultados =
        document.getElementById(
            "historial-resultados"
        );

    const resumen =
        document.getElementById(
            "historial-resumen"
        );

    const cargando =
        document.getElementById(
            "historial-cargando"
        );

    const error =
        document.getElementById(
            "historial-error"
        );

    const cargarMas =
        document.getElementById(
            "historial-cargar-mas"
        );


    if (error) {

        error.textContent =
            estadoHistorial.error;

        error.hidden =
            estadoHistorial.error === "";

    }


    if (cargando) {

        cargando.hidden =
            !(
                estadoHistorial.cargando &&
                !estadoHistorial.cargandoMas
            );

    }


    if (resultados) {

        if (
            estadoHistorial.cargando &&
            estadoHistorial.eventos.length === 0
        ) {

            resultados.innerHTML = "";

        } else {

            resultados.innerHTML =
                construirHTMLHistorial(
                    agruparEventosHistorial(
                        estadoHistorial.eventos
                    )
                );

        }

    }


    if (resumen) {

        if (estadoHistorial.error !== "") {

            resumen.textContent =
                "No se ha podido cargar el historial";

        } else if (
            estadoHistorial.cargando &&
            estadoHistorial.eventos.length === 0
        ) {

            resumen.textContent =
                "Cargando historial...";

        } else if (estadoHistorial.eventos.length === 0) {

            resumen.textContent =
                "0 acontecimientos";

        } else {

            resumen.textContent =
                estadoHistorial.eventos.length +
                " de " +
                estadoHistorial.total +
                " acontecimientos";

        }

    }


    if (cargarMas) {

        cargarMas.hidden =
            !estadoHistorial.hayMas ||
            estadoHistorial.cargando;

        cargarMas.disabled =
            estadoHistorial.cargandoMas;

        cargarMas.textContent =
            estadoHistorial.cargandoMas
                ? "Cargando..."
                : "Cargar más";

    }


    renderizarEstadoActualHistorial();

    renderizarInconsistenciasHistorial();

}


/* ============================================================
   CARGA
============================================================ */

function mensajeErrorHistorial(error) {

    if (
        error &&
        typeof error.message === "string" &&
        error.message.trim() !== ""
    ) {

        return error.message.trim();

    }


    return "No se ha podido cargar el historial.";
}


async function cargarHistorial() {

    const fechaInput =
        document.getElementById(
            "historial-fecha"
        );

    const vehiculoSelect =
        document.getElementById(
            "historial-vehiculo"
        );


    estadoHistorial.fecha =
        fechaInput
            ? fechaInput.value
            : estadoHistorial.fecha;

    estadoHistorial.vehiculoId =
        vehiculoSelect
            ? vehiculoSelect.value
            : estadoHistorial.vehiculoId;


    if (estadoHistorial.detalleEvento) {

        cerrarDetalleHistorial(false);

    }


    estadoHistorial.tokenConsulta += 1;

    const token =
        estadoHistorial.tokenConsulta;


    estadoHistorial.eventos = [];

    estadoHistorial.total = 0;

    estadoHistorial.siguiente = null;

    estadoHistorial.hayMas = false;

    estadoHistorial.cargando = true;

    estadoHistorial.cargandoMas = false;

    estadoHistorial.error = "";

    estadoHistorial.cargado = false;


    const cargaEstadoActual =
        cargarEstadoActualHistorial(token);

    const cargaConsistencia =
        cargarConsistenciaHistorial(token);


    renderizarHistorial();


    try {

        const api =
            typeof API !== "undefined"
                ? API
                : window.API;


        if (
            !api ||
            typeof api.obtenerHistorialConfirmaciones !==
            "function"
        ) {

            throw new Error(
                "La API de historial no está disponible."
            );

        }


        const respuesta =
            await api.obtenerHistorialConfirmaciones({
                fecha: estadoHistorial.fecha,
                vehiculoId: estadoHistorial.vehiculoId,
                desde: "",
                limite: LIMITE_HISTORIAL_B71
            });


        if (
            token !==
            estadoHistorial.tokenConsulta
        ) {

            return;

        }


        if (
            !respuesta ||
            respuesta.ok !== true
        ) {

            estadoHistorial.error =
                (
                    respuesta &&
                    (
                        respuesta.error ||
                        respuesta.mensaje
                    )
                ) ||
                "No se ha podido cargar el historial.";

            estadoHistorial.cargando = false;

            estadoHistorial.cargado = false;

            renderizarHistorial();

            return;

        }


        estadoHistorial.eventos =
            Array.isArray(respuesta.eventos)
                ? respuesta.eventos.slice()
                : [];

        estadoHistorial.total =
            Number.isFinite(
                Number(respuesta.total)
            )
                ? Number(respuesta.total)
                : estadoHistorial.eventos.length;

        estadoHistorial.siguiente =
            respuesta.siguiente &&
            typeof respuesta.siguiente === "object"
                ? respuesta.siguiente
                : null;

        estadoHistorial.hayMas =
            respuesta.hayMas === true &&
            Boolean(estadoHistorial.siguiente);

        estadoHistorial.cargando = false;

        estadoHistorial.cargado = true;

        renderizarHistorial();

    } catch (error) {

        if (
            token !==
            estadoHistorial.tokenConsulta
        ) {

            return;

        }


        estadoHistorial.error =
            mensajeErrorHistorial(
                error
            );

        estadoHistorial.cargando = false;

        estadoHistorial.cargado = false;

        renderizarHistorial();

    } finally {

        await Promise.all([
            cargaEstadoActual,
            cargaConsistencia
        ]);

    }

}


async function cargarMasHistorial() {

    if (
        estadoHistorial.cargando ||
        estadoHistorial.cargandoMas ||
        !estadoHistorial.siguiente
    ) {

        return;

    }


    const token =
        estadoHistorial.tokenConsulta;

    const desde =
        serializarCursorHistorial(
            estadoHistorial.siguiente
        );


    if (desde === "") {

        return;

    }


    estadoHistorial.cargandoMas = true;

    estadoHistorial.error = "";


    renderizarHistorial();


    try {

        const api =
            typeof API !== "undefined"
                ? API
                : window.API;


        if (
            !api ||
            typeof api.obtenerHistorialConfirmaciones !==
            "function"
        ) {

            throw new Error(
                "La API de historial no está disponible."
            );

        }


        const respuesta =
            await api.obtenerHistorialConfirmaciones({
                fecha: estadoHistorial.fecha,
                vehiculoId: estadoHistorial.vehiculoId,
                desde: desde,
                limite: LIMITE_HISTORIAL_B71
            });


        if (
            token !==
            estadoHistorial.tokenConsulta
        ) {

            return;

        }


        if (
            !respuesta ||
            respuesta.ok !== true
        ) {

            estadoHistorial.error =
                (
                    respuesta &&
                    (
                        respuesta.error ||
                        respuesta.mensaje
                    )
                ) ||
                "No se ha podido cargar el historial.";

            estadoHistorial.cargandoMas = false;

            renderizarHistorial();

            return;

        }


        const nuevos =
            Array.isArray(respuesta.eventos)
                ? respuesta.eventos
                : [];


        estadoHistorial.eventos =
            concatenarSinDuplicadosHistorial(
                estadoHistorial.eventos,
                nuevos
            );

        estadoHistorial.total =
            Number.isFinite(
                Number(respuesta.total)
            )
                ? Number(respuesta.total)
                : estadoHistorial.total;

        estadoHistorial.siguiente =
            respuesta.siguiente &&
            typeof respuesta.siguiente === "object"
                ? respuesta.siguiente
                : null;

        estadoHistorial.hayMas =
            respuesta.hayMas === true &&
            Boolean(estadoHistorial.siguiente);

        estadoHistorial.cargandoMas = false;

        renderizarHistorial();

    } catch (error) {

        if (
            token !==
            estadoHistorial.tokenConsulta
        ) {

            return;

        }


        estadoHistorial.error =
            mensajeErrorHistorial(
                error
            );

        estadoHistorial.cargandoMas = false;

        renderizarHistorial();

    }

}


/* ============================================================
   INICIALIZACIÓN
============================================================ */

function conectarEventosHistorial() {

    if (estadoHistorial.eventosConectados) {

        return;

    }


    const fecha =
        document.getElementById(
            "historial-fecha"
        );

    const vehiculo =
        document.getElementById(
            "historial-vehiculo"
        );

    const hoy =
        document.getElementById(
            "historial-hoy"
        );

    const cargarMas =
        document.getElementById(
            "historial-cargar-mas"
        );

    const formulario =
        document.getElementById(
            "historial-filtros"
        );

    const resultados =
        document.getElementById(
            "historial-resultados"
        );


    if (
        !fecha &&
        !vehiculo &&
        !hoy &&
        !cargarMas &&
        !formulario &&
        !resultados
    ) {

        return;

    }


    if (fecha) {

        fecha.addEventListener(
            "change",
            function() {

                cargarHistorial();

            }
        );

    }


    if (vehiculo) {

        vehiculo.addEventListener(
            "change",
            function() {

                cargarHistorial();

            }
        );

    }


    if (hoy) {

        hoy.addEventListener(
            "click",
            function() {

                if (fecha) {

                    fecha.value =
                        fechaLocalHistorial();

                }


                cargarHistorial();

            }
        );

    }


    if (cargarMas) {

        cargarMas.addEventListener(
            "click",
            function() {

                cargarMasHistorial();

            }
        );

    }


    if (formulario) {

        formulario.addEventListener(
            "submit",
            function(evento) {

                evento.preventDefault();

                cargarHistorial();

            }
        );

    }


    if (resultados) {

        resultados.addEventListener(
            "click",
            manejarClickResultadosHistorial
        );

    }


    estadoHistorial.eventosConectados = true;
}


function inicializarHistorial() {

    const fecha =
        document.getElementById(
            "historial-fecha"
        );

    const vehiculo =
        document.getElementById(
            "historial-vehiculo"
        );


    if (
        fecha &&
        fecha.value === ""
    ) {

        fecha.value =
            fechaLocalHistorial();

    }


    if (vehiculo) {

        const seleccionado =
            vehiculo.value;


        vehiculo.innerHTML =
            construirOpcionesVehiculoHistorial();


        if (
            seleccionado !== "" &&
            seleccionado !== null &&
            seleccionado !== undefined
        ) {

            vehiculo.value =
                seleccionado;

        }

    }


    estadoHistorial.fecha =
        fecha
            ? fecha.value
            : fechaLocalHistorial();

    estadoHistorial.vehiculoId =
        vehiculo
            ? vehiculo.value
            : "";


    crearPanelesContextoHistorial();

    conectarEventosHistorial();

    crearDetalleHistorial();


    estadoHistorial.inicializado = true;
}


/* ============================================================
   B7.4 · APERTURA CONTEXTUAL DESDE UN VEHÍCULO
   ------------------------------------------------------------
   Abre la sección Historial con la fecha y el vehículo de un
   plan ya mostrado. Es solo lectura: no confirma, no desconfirma
   y no modifica el plan. Si falta la fecha o el identificador no
   se navega ni se consulta nada con datos inventados.
============================================================ */

const PATRON_FECHA_CONTEXTO_HISTORIAL = /^\d{4}-\d{2}-\d{2}$/;


function esFechaValidaContextoHistorial(texto) {

    if (!PATRON_FECHA_CONTEXTO_HISTORIAL.test(texto)) {

        return false;
    }


    const partes =
        texto.split("-");

    const anio =
        Number(partes[0]);

    const mes =
        Number(partes[1]);

    const dia =
        Number(partes[2]);


    if (mes < 1 || mes > 12 || dia < 1) {

        return false;
    }


    const bisiesto =
        (anio % 4 === 0 && anio % 100 !== 0) ||
        anio % 400 === 0;


    const diasPorMes = [
        31,
        bisiesto ? 29 : 28,
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31
    ];


    return dia <= diasPorMes[mes - 1];
}


function normalizarTextoContextoHistorial(valor) {

    if (valor === null || valor === undefined) {

        return "";
    }


    return String(valor).trim();
}


function describirProblemaContextoHistorial(fecha, vehiculoId) {

    const problemas = [];


    if (fecha === "") {

        problemas.push("la fecha");

    } else if (!esFechaValidaContextoHistorial(fecha)) {

        problemas.push("una fecha válida (AAAA-MM-DD)");
    }


    if (vehiculoId === "") {

        problemas.push("el vehículo");
    }


    if (problemas.length === 0) {

        return "";
    }


    return "No se puede abrir el historial: falta " +
        problemas.join(" y ") +
        ".";
}


function avisarContextoHistorial(mensaje) {

    const texto =
        normalizarTextoContextoHistorial(mensaje);


    estadoHistorial.avisoContexto = texto;


    if (typeof mostrarNotificacionAviso === "function") {

        mostrarNotificacionAviso(
            "error",
            texto
        );

        return;
    }


    const error =
        document.getElementById(
            "historial-error"
        );


    if (error) {

        error.textContent = texto;

        error.hidden = false;
    }
}


function navegarASeccionHistorial() {

    if (typeof navegarASeccion === "function") {

        navegarASeccion(
            "historial"
        );

        return true;
    }


    if (typeof mostrarVista === "function") {

        mostrarVista(
            "historial"
        );

        return true;
    }


    if (typeof mostrarVistaHistorial === "function") {

        mostrarVistaHistorial();

        return true;
    }


    return false;
}


function asegurarOpcionVehiculoHistorial(select, vehiculoId) {

    if (
        !select ||
        typeof document.createElement !== "function"
    ) {

        return;
    }


    const opcion =
        document.createElement(
            "option"
        );


    if (!opcion) {

        return;
    }


    let etiqueta =
        vehiculoId;


    obtenerVehiculosHistorial().forEach(
        function(vehiculo) {

            if (vehiculo.id === vehiculoId) {

                etiqueta = vehiculo.nombre;
            }
        }
    );


    opcion.value =
        vehiculoId;

    opcion.textContent =
        etiqueta;


    if (typeof select.appendChild === "function") {

        select.appendChild(
            opcion
        );
    }
}


function aplicarFiltrosContextoHistorial(fecha, vehiculoId) {

    const fechaInput =
        document.getElementById(
            "historial-fecha"
        );

    const vehiculoSelect =
        document.getElementById(
            "historial-vehiculo"
        );


    if (fechaInput) {

        fechaInput.value = fecha;
    }


    if (vehiculoSelect) {

        vehiculoSelect.value = vehiculoId;


        if (
            normalizarTextoContextoHistorial(
                vehiculoSelect.value
            ) !== vehiculoId
        ) {

            asegurarOpcionVehiculoHistorial(
                vehiculoSelect,
                vehiculoId
            );

            vehiculoSelect.value = vehiculoId;
        }
    }


    estadoHistorial.fecha = fecha;

    estadoHistorial.vehiculoId = vehiculoId;
}


function abrirDesdeVehiculo(fecha, vehiculoId) {

    const fechaLimpia =
        normalizarTextoContextoHistorial(
            fecha
        );

    const vehiculoLimpio =
        normalizarTextoContextoHistorial(
            vehiculoId
        );

    const problema =
        describirProblemaContextoHistorial(
            fechaLimpia,
            vehiculoLimpio
        );


    if (problema !== "") {

        avisarContextoHistorial(
            problema
        );

        return false;
    }


    estadoHistorial.avisoContexto = "";


    if (estadoHistorial.detalleEvento) {

        cerrarDetalleHistorial(false);
    }


    estadoHistorial.filtrosPendientes = {
        fecha: fechaLimpia,
        vehiculoId: vehiculoLimpio
    };


    if (!navegarASeccionHistorial()) {

        estadoHistorial.filtrosPendientes = null;

        avisarContextoHistorial(
            "No se ha podido abrir la sección Historial."
        );

        return false;
    }


    /*
     * Red de seguridad: si la navegación no ha llegado a pintar la
     * vista, se aplican aquí los filtros y se consulta una sola vez.
     */

    if (estadoHistorial.filtrosPendientes) {

        const pendientes =
            estadoHistorial.filtrosPendientes;


        estadoHistorial.filtrosPendientes = null;


        inicializarHistorial();

        aplicarFiltrosContextoHistorial(
            pendientes.fecha,
            pendientes.vehiculoId
        );

        cargarHistorial();
    }


    return true;
}


function mostrarVistaHistorial() {

    inicializarHistorial();


    const pendientes =
        estadoHistorial.filtrosPendientes;


    if (pendientes) {

        estadoHistorial.filtrosPendientes = null;


        aplicarFiltrosContextoHistorial(
            pendientes.fecha,
            pendientes.vehiculoId
        );


        return cargarHistorial();
    }


    if (
        !estadoHistorial.cargado &&
        !estadoHistorial.cargando
    ) {
        return cargarHistorial();
    }


    renderizarHistorial();

    return Promise.resolve();
}


/* ============================================================
   API PÚBLICA · B7.1 / B7.2
============================================================ */

window.HistorialRutas = {

    inicializar: inicializarHistorial,

    mostrarVista: mostrarVistaHistorial,

    abrirDesdeVehiculo: abrirDesdeVehiculo,

    cargar: cargarHistorial,

    cargarMas: cargarMasHistorial,

    abrirDetalle: abrirDetalleHistorial,

    abrirDetallePorClave: abrirDetallePorClave,

    cerrarDetalle: cerrarDetalleHistorial,

    construirDetalle: construirHTMLDetalleHistorial,

    buscarConfirmacionReferenciada:
        buscarConfirmacionReferenciada,

    localizarConfirmacion:
        localizarConfirmacionHistorial,

    agrupar: agruparEventosHistorial,

    construirHTML: construirHTMLHistorial,

    construirEstadoActual:
        construirHTMLEstadoActualHistorial,

    construirInconsistencias:
        construirHTMLInconsistenciasHistorial,

    clasificarEstado:
        clasificarEstadoConfirmacionHistorial,

    serializarCursor: serializarCursorHistorial,

    claveEvento: claveEventoHistorial,

    esMigracion: esEventoMigracion,

    estado: function() {

        return {
            inicializado: estadoHistorial.inicializado,
            cargado: estadoHistorial.cargado,
            fecha: estadoHistorial.fecha,
            vehiculoId: estadoHistorial.vehiculoId,
            eventos: estadoHistorial.eventos.slice(),
            total: estadoHistorial.total,
            siguiente: estadoHistorial.siguiente,
            hayMas: estadoHistorial.hayMas,
            cargando: estadoHistorial.cargando,
            cargandoMas: estadoHistorial.cargandoMas,
            error: estadoHistorial.error,
            detalleAbierto: Boolean(
                estadoHistorial.detalleEvento
            ),
            avisoContexto: estadoHistorial.avisoContexto,
            estadoActual: {
                cargando:
                    estadoHistorial.estadoActualCargando,
                cargado:
                    estadoHistorial.estadoActualCargado,
                error:
                    estadoHistorial.estadoActualError,
                confirmaciones:
                    estadoHistorial.confirmaciones.slice()
            },
            consistencia: {
                cargando:
                    estadoHistorial.consistenciaCargando,
                cargada:
                    estadoHistorial.consistenciaCargada,
                error:
                    estadoHistorial.consistenciaError,
                informe:
                    estadoHistorial.consistencia
            }
        };

    }
};
