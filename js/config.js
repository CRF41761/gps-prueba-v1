/* =========================================================
   CONFIGURACIÓN
========================================================= */

const CONFIG = {

    modo: "osrm",

    mapa: {
        centro: [39.4699, -0.3763],
        zoom: 9
    },

    api: {

        url:
            "https://script.google.com/macros/s/AKfycbz9cowY8r7adCxP5eFFMCH9yaXTl1a5g5VpETQBXJuS_IFas--YpWgquuKBk4oiL9qw/exec"
    },

    osrm: {
        baseUrl: "https://crf-rutas.crf-granja-saler.workers.dev",
        rutaEndpoint: "/api/ruta"
    },

    refrescoGPS: 5000,

    coloresRutas: {

        R1: "#1976D2",
        R2: "#388E3C",
        R3: "#F57C00"
    },

    nombresRutas: {

        R1: "Norte",
        R2: "Interior",
        R3: "Sur"
    },

    crf: {

        puntos: {

            LA_GRANJA: {
                nombre: "CRF La Granja de El Saler",
                lat: 39.341839,
                lng: -0.320019
            }

        },

        salida: "LA_GRANJA",

        regreso: "LA_GRANJA"

    }

};

