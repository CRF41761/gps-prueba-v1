var ServicioPhoton = (function () {
  'use strict';

  var Photon_URL = 'https://photon.komoot.io/api/';
  var SESGO_DEFECTO = { latitud: 39.4699, longitud: -0.3763 };
  var TIEMPO_ESPERA_MS = 10000;
  var CACHE_TIEMPO_MS = 5 * 60 * 1000;

  var solicitudActual = null;
  var secuencia = 0;
  var cache = Object.create(null);
  var generacionCache = 0;

  var CODIGOS = {
    CONSULTA_REQUERIDA: 'CONSULTA_REQUERIDA',
    COORDENADAS_INVALIDAS: 'COORDENADAS_INVALIDAS',
    SERVICIO_GEOGRAFICO_NO_DISPONIBLE: 'SERVICIO_GEOGRAFICO_NO_DISPONIBLE',
    TIMEOUT: 'TIMEOUT',
    CANCELADA_VOLUNTARIA: 'CANCELADA_VOLUNTARIA',
    CANCELADA_POR_NUEVA_BUSQUEDA: 'CANCELADA_POR_NUEVA_BUSQUEDA',
    RED: 'RED',
    HTTP: 'HTTP',
    JSON_INVALIDO: 'JSON_INVALIDO',
    RESPUESTA_VACIA: 'RESPUESTA_VACIA',
    RESPUESTA_INVALIDA: 'RESPUESTA_INVALIDA',
    SIN_RESULTADOS: 'SIN_RESULTADOS',
    ERROR_DESCONOCIDO: 'ERROR_DESCONOCIDO'
  };

  var TIPOS_VIA = {
    calle: true,
    avenida: true,
    plaza: true,
    plazoleta: true,
    paseo: true,
    camino: true,
    carretera: true,
    via: true,
    travesia: true,
    ronda: true,
    glorieta: true,
    pasaje: true,
    urbanizacion: true,
    poligono: true,
    rambla: true,
    senda: true,
    callejon: true,
    alameda: true,
    barrio: true,
    distrito: true,
    residencial: true,
    parque: true,
    zona: true,
    sector: true,
    jardin: true
  };

  var TIPOS_NOMBRE_LUGAR = {
    urbanizacion: true,
    poligono: true,
    barrio: true,
    distrito: true,
    residencial: true,
    parque: true,
    zona: true,
    sector: true,
    jardin: true
  };

  var CODIGOS_CARRETERA = {
    cv: true,
    a: true,
    ap: true,
    n: true,
    e: true,
    v: true,
    cm: true,
    cl: true,
    ct: true,
    c: true,
    cr: true
  };

  var PALABRAS_CARRETERA = {
    carretera: true,
    autovia: true,
    autopista: true,
    nacional: true,
    acceso: true,
    salida: true,
    enlace: true
  };

  var ALIAS_VIA = {
    calle: 'calle',
    carrer: 'calle',
    c: 'calle',
    cl: 'calle',
    avenida: 'avenida',
    avinguda: 'avenida',
    avda: 'avenida',
    avd: 'avenida',
    av: 'avenida',
    plaza: 'plaza',
    placa: 'plaza',
    pl: 'plaza',
    pza: 'plaza',
    plazoleta: 'plazoleta',
    paseo: 'paseo',
    passeig: 'paseo',
    pso: 'paseo',
    camino: 'camino',
    cami: 'camino',
    cno: 'camino',
    carretera: 'carretera',
    ctra: 'carretera',
    crta: 'carretera',
    via: 'via',
    travesia: 'travesia',
    travessia: 'travesia',
    trav: 'travesia',
    ronda: 'ronda',
    glorieta: 'glorieta',
    gta: 'glorieta',
    pasaje: 'pasaje',
    passatge: 'pasaje',
    urbanizacion: 'urbanizacion',
    urbanitzacio: 'urbanizacion',
    urb: 'urbanizacion',
    poligono: 'poligono',
    poligon: 'poligono',
    pol: 'poligono',
    rambla: 'rambla',
    senda: 'senda',
    callejon: 'callejon',
    callejo: 'callejon',
    alameda: 'alameda',
    barrio: 'barrio',
    barri: 'barrio',
    bario: 'barrio',
    distrito: 'distrito',
    districte: 'distrito',
    residencial: 'residencial',
    parque: 'parque',
    parc: 'parque',
    zona: 'zona',
    sector: 'sector',
    jardin: 'jardin',
    jardi: 'jardin'
  };

  var STOPWORDS_VIA = {
    de: true,
    del: true,
    dels: true,
    la: true,
    el: true,
    els: true,
    les: true,
    l: true,
    d: true,
    en: true,
    y: true,
    i: true,
    e: true,
    al: true,
    als: true,
    los: true,
    las: true,
    lo: true
  };

  var STOPWORDS_LOCALIDAD = {
    de: true,
    del: true,
    dels: true,
    la: true,
    el: true,
    els: true,
    les: true,
    l: true,
    d: true,
    en: true,
    y: true,
    i: true,
    e: true,
    al: true,
    als: true,
    los: true,
    las: true,
    lo: true
  };

  var ALIAS_LOCALIDAD = {
    valencia: 'valencia',
    alboraya: 'alboraia',
    alboraia: 'alboraia',
    betera: 'betera',
    xativa: 'xativa',
    jativa: 'xativa',
    sagunto: 'sagunto',
    sagunt: 'sagunto',
    xirivella: 'xirivella',
    chirivella: 'xirivella',
    lliria: 'lliria',
    liria: 'lliria',
    'pobla vallbona': 'pobla vallbona',
    'puebla vallbona': 'pobla vallbona',
    'sant antoni benageber': 'sant antoni benageber',
    'san antonio benageber': 'sant antoni benageber',
    eliana: 'eliana',
    alcudia: 'alcudia'
  };

  var GENERICOS_LOCALIDAD = {
    espana: true,
    spain: true,
    'comunitat valenciana': true,
    'comunidad valenciana': true,
    'valencian community': true,
    'reino de espana': true
  };

  function crearError(codigo, mensaje, causa) {
    var error = new Error(mensaje);
    error.codigo = codigo;
    if (causa) {
      error.causa = causa;
    }
    return error;
  }

  function mensajeCancelacion(codigo) {
    if (codigo === CODIGOS.TIMEOUT) {
      return 'Tiempo de espera agotado (10 s)';
    }
    if (codigo === CODIGOS.CANCELADA_POR_NUEVA_BUSQUEDA) {
      return 'Petición cancelada por una búsqueda posterior';
    }
    if (codigo === CODIGOS.CANCELADA_VOLUNTARIA) {
      return 'Petición cancelada voluntariamente';
    }
    return 'Petición cancelada';
  }

  function normalizarBase(texto) {
    if (texto == null) return '';
    return String(texto)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’'`´]/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function tokensVia(texto) {
    return normalizarBase(texto)
      .split(' ')
      .filter(Boolean)
      .map(function (token) {
        return ALIAS_VIA[token] || token;
      })
      .filter(function (token) {
        return !STOPWORDS_VIA[token];
      });
  }

  function tokensViaSinTipo(texto) {
    return tokensVia(texto).filter(function (token) {
      return !TIPOS_VIA[token];
    });
  }

  function normalizarLocalidad(texto) {
    var base = normalizarBase(texto)
      .split(' ')
      .filter(function (token) {
        return token && !STOPWORDS_LOCALIDAD[token];
      })
      .join(' ');
    return ALIAS_LOCALIDAD[base] || base;
  }

  function normalizarContexto(texto) {
    var tokens = normalizarBase(texto).split(' ').filter(Boolean);

    while (tokens.length > 1) {
      var primero = ALIAS_VIA[tokens[0]] || tokens[0];
      if (TIPOS_NOMBRE_LUGAR[primero] !== true) break;
      tokens.shift();
    }

    var base = tokens
      .filter(function (token) {
        return token && !STOPWORDS_LOCALIDAD[token];
      })
      .join(' ');

    return ALIAS_LOCALIDAD[base] || base;
  }

  function normalizarNumero(valor) {
    if (valor == null) return '';
    var numero = String(valor).toLowerCase().trim();
    if (!numero) return '';
    numero = numero.replace(
      /^(?:nro\.?|n[uú]m(?:ero)?\.?|n(?:[ºo°.]\s*)*)\s*/,
      ''
    );
    numero = numero
      .replace(/\s*[-–]\s*/g, '-')
      .replace(/\s+/g, '')
      .replace(/[.,;]/g, '');
    if (/^\d+$/.test(numero)) {
      return String(parseInt(numero, 10));
    }
    return numero;
  }

  function arraysIguales(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function esSubsecuencia(corta, larga) {
    if (!corta.length || corta.length > larga.length) return false;
    for (var inicio = 0; inicio <= larga.length - corta.length; inicio++) {
      var coincide = true;
      for (var i = 0; i < corta.length; i++) {
        if (larga[inicio + i] !== corta[i]) {
          coincide = false;
          break;
        }
      }
      if (coincide) return true;
    }
    return false;
  }

  function compararCalles(solicitada, devuelta) {
    var resultado = {
      solicitada: solicitada || null,
      devuelta: devuelta || null,
      exacta: false,
      parcial: false,
      coincide: null
    };

    if (!solicitada) return resultado;

    resultado.coincide = false;
    if (!devuelta) return resultado;

    var a = tokensVia(solicitada);
    var b = tokensVia(devuelta);

    if (!a.length || !b.length) return resultado;

    resultado.exacta = arraysIguales(a, b);
    if (resultado.exacta) {
      resultado.coincide = true;
      return resultado;
    }

    var parcial = esSubsecuencia(a, b) || esSubsecuencia(b, a);
    if (!parcial) {
      var aSinTipo = tokensViaSinTipo(solicitada);
      var bSinTipo = tokensViaSinTipo(devuelta);
      parcial = aSinTipo.length > 0 &&
        bSinTipo.length > 0 &&
        arraysIguales(aSinTipo, bSinTipo);
    }

    resultado.parcial = parcial;
    resultado.coincide = parcial;
    return resultado;
  }

  function tokensNombre(texto) {
    return normalizarBase(texto)
      .split(' ')
      .filter(Boolean);
  }

  function compararNombres(solicitado, devuelto) {
    var resultado = {
      solicitado: solicitado || null,
      devuelto: devuelto || null,
      exacto: false,
      parcial: false,
      coincide: null
    };

    if (!solicitado) return resultado;

    resultado.coincide = false;
    if (!devuelto) return resultado;

    var a = tokensNombre(solicitado);
    var b = tokensNombre(devuelto);

    if (!a.length || !b.length) return resultado;

    resultado.exacto = arraysIguales(a, b);
    if (resultado.exacto) {
      resultado.coincide = true;
      return resultado;
    }

    resultado.parcial = esSubsecuencia(a, b) || esSubsecuencia(b, a);
    resultado.coincide = resultado.parcial;
    return resultado;
  }

  function compararNumeros(solicitado, devuelto) {
    var resultado = {
      solicitado: solicitado || null,
      devuelto: devuelto == null ? null : String(devuelto),
      coincide: null,
      confirmado: false
    };

    if (!solicitado) return resultado;

    resultado.coincide = false;
    if (devuelto == null || String(devuelto).trim() === '') {
      return resultado;
    }

    var a = normalizarNumero(solicitado);
    var b = normalizarNumero(devuelto);
    var coincide = a !== '' && a === b;

    resultado.coincide = coincide;
    resultado.confirmado = coincide;
    return resultado;
  }

  function normalizarCodigoPostal(valor) {
    if (valor == null) return '';
    var coincidencia = String(valor).match(/\d{5}/);
    if (coincidencia) return coincidencia[0];
    return String(valor).replace(/\D/g, '').trim();
  }

  function compararCodigosPostales(solicitado, devuelto) {
    var resultado = {
      solicitado: solicitado || null,
      devuelto: devuelto == null ? null : String(devuelto),
      coincide: null,
      confirmado: false
    };

    if (!solicitado) return resultado;

    resultado.coincide = false;

    var a = normalizarCodigoPostal(solicitado);
    var b = normalizarCodigoPostal(devuelto);

    if (!a || !b) return resultado;

    resultado.coincide = a === b;
    resultado.confirmado = resultado.coincide;
    return resultado;
  }

  function compararLocalidades(solicitadas, localidadInfo) {
    var info = localidadInfo || {};
    var resultado = {
      solicitadas: Array.isArray(solicitadas) ? solicitadas.slice() : [],
      solicitada: null,
      devuelta: info.valor ? info.valor : null,
      campo: null,
      coincide: null,
      fiable: info.fiable === true,
      municipio: info.municipio && info.municipio.valor
        ? info.municipio.valor
        : null,
      municipio_campo: info.municipio && info.municipio.campo
        ? info.municipio.campo
        : null,
      municipio_coincide: null,
      conflicto: info.conflicto === true
    };

    if (!resultado.solicitadas.length) return resultado;

    resultado.coincide = false;

    var municipio = info.municipio;

    if (municipio && municipio.valor) {
      var normalizadoMunicipio = normalizarLocalidad(municipio.valor);

      for (var i = resultado.solicitadas.length - 1; i >= 0; i--) {
        var solicitadaMunicipio = resultado.solicitadas[i];
        var normalizadaMunicipio = normalizarLocalidad(solicitadaMunicipio);

        if (
          normalizadaMunicipio &&
          normalizadoMunicipio &&
          normalizadaMunicipio === normalizadoMunicipio
        ) {
          resultado.solicitada = solicitadaMunicipio;
          resultado.devuelta = municipio.valor;
          resultado.campo = municipio.campo || 'municipality';
          resultado.fiable = true;
          resultado.municipio_coincide = true;
          resultado.coincide = true;
          return resultado;
        }
      }

      resultado.devuelta = municipio.valor;
      resultado.campo = municipio.campo || 'municipality';
      resultado.fiable = false;
      resultado.municipio_coincide = false;
      resultado.conflicto = true;
      return resultado;
    }

    var candidatos = Array.isArray(info.candidatos)
      ? info.candidatos
      : [];

    if (!candidatos.length) return resultado;

    if (resultado.conflicto) {
      resultado.fiable = false;
      return resultado;
    }

    for (var k = resultado.solicitadas.length - 1; k >= 0; k--) {
      var solicitada = resultado.solicitadas[k];
      var normalizada = normalizarLocalidad(solicitada);
      if (!normalizada) continue;

      for (var j = 0; j < candidatos.length; j++) {
        var candidato = candidatos[j];
        var devuelta = normalizarLocalidad(candidato.valor);
        if (!devuelta || normalizada !== devuelta) continue;

        resultado.solicitada = solicitada;
        resultado.devuelta = candidato.valor;
        resultado.campo = candidato.campo;
        resultado.fiable = candidato.fiable === true;
        resultado.coincide = true;
        return resultado;
      }
    }

    return resultado;
  }

  function normalizarEntradaContexto(entrada) {
    var valor = entrada && typeof entrada === 'object'
      ? entrada.valor
      : entrada;

    valor = valor == null ? '' : String(valor);

    var tipo = entrada && typeof entrada === 'object' && entrada.tipo
      ? entrada.tipo
      : categoriaContexto(valor);

    return {
      tipo: tipo || null,
      valor: valor
    };
  }

  function contextosDevueltos(resultado) {
    var devueltas = [];

    if (resultado.barrio) {
      devueltas.push({ tipo: 'barrio', valor: resultado.barrio });
    }
    if (resultado.distrito) {
      devueltas.push({ tipo: 'distrito', valor: resultado.distrito });
    }
    if (resultado.urbanizacion) {
      devueltas.push({
        tipo: 'urbanizacion',
        valor: resultado.urbanizacion
      });
    }

    return devueltas;
  }

  function compararContexto(solicitadas, resultado) {
    var solicitadasTodas = [];

    (Array.isArray(solicitadas) ? solicitadas : []).forEach(function (entrada) {
      var normalizada = normalizarEntradaContexto(entrada);
      if (normalizarContexto(normalizada.valor)) {
        solicitadasTodas.push(normalizada);
      }
    });

    var solicitadasComparables = solicitadasTodas.filter(function (item) {
      return !!item.tipo;
    });

    var devueltasDetalle = contextosDevueltos(resultado);
    var salida = {
      solicitadas: solicitadasTodas.map(function (item) {
        return item.valor;
      }),
      solicitadas_detalle: solicitadasTodas,
      devueltas: devueltasDetalle.map(function (item) {
        return item.valor;
      }),
      devueltas_detalle: devueltasDetalle,
      coincide: null
    };

    if (!solicitadasComparables.length || !devueltasDetalle.length) {
      return salida;
    }

    salida.coincide = false;

    for (var i = 0; i < solicitadasComparables.length; i++) {
      var solicitada = normalizarContexto(solicitadasComparables[i].valor);
      if (!solicitada) continue;

      for (var j = 0; j < devueltasDetalle.length; j++) {
        if (devueltasDetalle[j].tipo !== solicitadasComparables[i].tipo) {
          continue;
        }

        var devuelta = normalizarContexto(devueltasDetalle[j].valor);
        if (devuelta && solicitada === devuelta) {
          salida.coincide = true;
          return salida;
        }
      }
    }

    return salida;
  }

  function candidatosContexto(analisis) {
    var candidatos = [];
    var vistos = Object.create(null);

    function agregar(entrada) {
      var item = normalizarEntradaContexto(entrada);
      var normalizada = normalizarContexto(item.valor);
      if (!normalizada) return;

      var clave = (item.tipo || 'otro') + '|' + normalizada;
      if (vistos[clave]) return;

      vistos[clave] = true;
      candidatos.push(item);
    }

    (analisis.contexto_localidades || []).forEach(agregar);

    return candidatos;
  }

  function evaluarComponentes(resultado, analisis, localidadInfo) {
    var calleDevuelta = resultado.calle;

    if (
      !calleDevuelta &&
      analisis.calle &&
      esCodigoCarreteraTexto(analisis.calle)
    ) {
      calleDevuelta = resultado.nombre;
    }

    var calle = compararCalles(analisis.calle, calleDevuelta);
    var numero = compararNumeros(analisis.numero, resultado.numero);
    var localidad = compararLocalidades(analisis.localidades, localidadInfo);
    var codigoPostal = compararCodigosPostales(
      analisis.codigo_postal,
      resultado.codigo_postal
    );
    var contexto = compararContexto(
      candidatosContexto(analisis),
      resultado
    );

    return {
      calle: calle,
      numero: numero,
      localidad: localidad,
      codigo_postal: codigoPostal,
      contexto: contexto
    };
  }

  function evaluarDireccion(resultado, analisis, localidadInfo) {
    var componentes = evaluarComponentes(resultado, analisis, localidadInfo);
    var calleRequerida = !!analisis.calle;
    var localidadRequerida = analisis.localidades.length > 0;
    var numeroRequerido = !!analisis.numero;
    var codigoPostalRequerido = !!analisis.codigo_postal;
    var contextoRequerido = analisis.contexto_localidades.length > 0;

    var localidadOk = !localidadRequerida ||
      (componentes.localidad.coincide === true &&
        componentes.localidad.fiable === true);
    var numeroOk = !numeroRequerido ||
      componentes.numero.confirmado === true;
    var codigoPostalOk = !codigoPostalRequerido ||
      componentes.codigo_postal.confirmado === true;
    var contextoOk = componentes.contexto.coincide !== false &&
      (!contextoRequerido || componentes.contexto.coincide === true);

    var nivel = 'sin_coincidencia';

    if (
      calleRequerida &&
      componentes.calle.exacta === true &&
      localidadOk &&
      numeroOk &&
      codigoPostalOk &&
      contextoOk
    ) {
      nivel = 'exacto';
    } else if (
      (!calleRequerida || componentes.calle.coincide === true) &&
      localidadOk
    ) {
      nivel = 'parcial';
    }

    return {
      tipo: 'direccion',
      nivel: nivel,
      calle: componentes.calle,
      numero: componentes.numero,
      localidad: componentes.localidad,
      codigo_postal: componentes.codigo_postal,
      contexto: componentes.contexto
    };
  }

  function evaluarEstablecimiento(resultado, analisis, localidadInfo) {
    var nombre = compararNombres(analisis.nombre, resultado.nombre);
    var fuenteNombre = 'nombre';

    if (!nombre.coincide && !resultado.nombre && analisis.nombre) {
      var alternativas = [
        { valor: resultado.calle, fuente: 'calle' },
        { valor: resultado.barrio, fuente: 'barrio' },
        { valor: resultado.urbanizacion, fuente: 'urbanizacion' },
        { valor: resultado.distrito, fuente: 'distrito' }
      ];

      var parcialAlternativo = null;
      var fuenteParcial = null;

      for (var i = 0; i < alternativas.length; i++) {
        if (!alternativas[i].valor) continue;
        var comparacion = compararNombres(
          analisis.nombre,
          alternativas[i].valor
        );
        if (comparacion.exacto) {
          nombre = comparacion;
          fuenteNombre = alternativas[i].fuente;
          break;
        }
        if (!parcialAlternativo && comparacion.parcial) {
          parcialAlternativo = comparacion;
          fuenteParcial = alternativas[i].fuente;
        }
      }

      if (!nombre.coincide && parcialAlternativo) {
        nombre = parcialAlternativo;
        fuenteNombre = fuenteParcial;
      }
    }

    var componentes = evaluarComponentes(resultado, analisis, localidadInfo);
    var nombreRequerido = !!analisis.nombre;
    var calleRequerida = !!analisis.calle;
    var numeroRequerido = !!analisis.numero;
    var localidadRequerida = analisis.localidades.length > 0;
    var codigoPostalRequerido = !!analisis.codigo_postal;
    var contextoRequerido = analisis.contexto_localidades.length > 0;

    var calleOk = !calleRequerida ||
      componentes.calle.exacta === true;
    var numeroOk = !numeroRequerido ||
      componentes.numero.confirmado === true;
    var localidadOk = !localidadRequerida ||
      (componentes.localidad.coincide === true &&
        componentes.localidad.fiable === true);
    var codigoPostalOk = !codigoPostalRequerido ||
      componentes.codigo_postal.confirmado === true;
    var contextoOk = componentes.contexto.coincide !== false &&
      (!contextoRequerido || componentes.contexto.coincide === true);

    var nivel = 'sin_coincidencia';

    if (
      nombreRequerido &&
      nombre.exacto === true &&
      calleOk &&
      numeroOk &&
      localidadOk &&
      codigoPostalOk &&
      contextoOk
    ) {
      nivel = 'exacto';
    } else if (nombre.coincide === true) {
      nivel = 'parcial';
    }

    return {
      tipo: 'establecimiento',
      nivel: nivel,
      nombre: nombre,
      nombre_fuente: fuenteNombre,
      calle: componentes.calle,
      numero: componentes.numero,
      localidad: componentes.localidad,
      codigo_postal: componentes.codigo_postal,
      contexto: componentes.contexto
    };
  }

  function clasificarCoincidencia(resultado, analisis, localidadInfo) {
    var direccion = evaluarDireccion(resultado, analisis, localidadInfo);
    var establecimiento = evaluarEstablecimiento(
      resultado,
      analisis,
      localidadInfo
    );
    var tipoConsulta = analisis.tipo_consulta || 'establecimiento';
    var elegida;

    if (tipoConsulta === 'direccion') {
      elegida = direccion;
    } else if (establecimiento.nivel === 'exacto') {
      elegida = establecimiento;
  } else if (
    !analisis.nombre &&
    !resultado.nombre &&
    direccion.nivel === 'exacto' &&
    esTipoVia(resultado.tipo)
  ) {
    elegida = direccion;
  } else if (establecimiento.nombre.coincide === true) {
      elegida = establecimiento;
  } else if (
    !analisis.nombre &&
    !resultado.nombre &&
    direccion.nivel !== 'sin_coincidencia' &&
    esTipoVia(resultado.tipo)
  ) {
    elegida = direccion;
  } else {
    elegida = establecimiento;
  }

    return {
      nivel: elegida.nivel,
      tipo_coincidencia: elegida.tipo,
      tipo_consulta: tipoConsulta,
      calle_solicitada: direccion.calle.solicitada,
      calle_devuelta: direccion.calle.devuelta,
      calle_exacta: direccion.calle.exacta,
      calle_parcial: direccion.calle.parcial,
      calle_coincide: direccion.calle.coincide,
      nombre_solicitado: establecimiento.nombre.solicitado,
      nombre_devuelto: establecimiento.nombre.devuelto,
      nombre_exacto: establecimiento.nombre.exacto,
      nombre_parcial: establecimiento.nombre.parcial,
      nombre_coincide: establecimiento.nombre.coincide,
      nombre_fuente: establecimiento.nombre_fuente,
      numero_solicitado: direccion.numero.solicitado,
      numero_devuelto: direccion.numero.devuelto,
      numero_coincide: direccion.numero.coincide,
      numero_confirmado: direccion.numero.confirmado,
      localidad_solicitada: elegida.localidad.solicitada,
      localidad_devuelta: elegida.localidad.devuelta,
      localidad_coincide: elegida.localidad.coincide,
      localidad_fiable: elegida.localidad.fiable,
      localidad_campo: elegida.localidad.campo,
      localidad_municipio: elegida.localidad.municipio,
      localidad_municipio_campo: elegida.localidad.municipio_campo,
      localidad_municipio_coincide: elegida.localidad.municipio_coincide,
      localidad_conflicto: elegida.localidad.conflicto,
      localidades_solicitadas: elegida.localidad.solicitadas,
      codigo_postal_solicitado: elegida.codigo_postal.solicitado,
      codigo_postal_devuelto: elegida.codigo_postal.devuelto,
      codigo_postal_coincide: elegida.codigo_postal.coincide,
      codigo_postal_confirmado: elegida.codigo_postal.confirmado,
      contexto_solicitado: elegida.contexto.solicitadas,
      contexto_solicitado_detalle: elegida.contexto.solicitadas_detalle,
      contexto_devuelto: elegida.contexto.devueltas,
      contexto_devuelto_detalle: elegida.contexto.devueltas_detalle,
      contexto_coincide: elegida.contexto.coincide
    };
  }

  function numeroEsCodigoCarretera(prefijo) {
    var tokens = normalizarBase(prefijo).split(' ').filter(Boolean);
    if (!tokens.length) return false;

    var ultimo = tokens[tokens.length - 1];
    if (!CODIGOS_CARRETERA[ultimo]) return false;

    var anteriores = tokens.slice(0, -1);
    var i;

    for (i = 0; i < anteriores.length; i++) {
      if (PALABRAS_CARRETERA[anteriores[i]]) return true;
    }

    for (i = 0; i < anteriores.length; i++) {
      var token = ALIAS_VIA[anteriores[i]] || anteriores[i];
      if (TIPOS_VIA[token] === true) return false;
    }

    return true;
  }

  function esCodigoCarreteraTexto(texto) {
    var base = normalizarBase(texto);
    var coincidencia = base.match(
      /(?:^|\s)(cv|ap|cm|cl|ct|cr|a|n|e|v|c)\s*(\d{1,4})(?=\s|$)/
    );

    if (!coincidencia) return false;

    var antes = base.slice(0, coincidencia.index).trim();
    if (!antes) return true;

    var tokensAntes = antes.split(' ').filter(Boolean);
    var i;

    for (i = 0; i < tokensAntes.length; i++) {
      if (PALABRAS_CARRETERA[tokensAntes[i]]) return true;
    }

    for (i = 0; i < tokensAntes.length; i++) {
      var token = ALIAS_VIA[tokensAntes[i]] || tokensAntes[i];
      if (TIPOS_VIA[token] === true) return false;
    }

    return true;
  }

  function esCodigoCarreteraCompleto(texto) {
    var limpio = String(texto == null ? '' : texto).trim();
    if (!limpio) return false;

    // Nº, N.º, N°, Nro y Número son prefijos de portal, no carreteras.
    if (/^n\s*(?:[ºo°.]|ro\.?|um(?:ero)?\.?)/i.test(limpio)) {
      return false;
    }

    if (!/^(?:cv|ap|cm|cl|ct|cr|a|n|e|v|c)\s*[-–]?\s*\d{1,4}$/i.test(limpio)) {
      return false;
    }

    return esCodigoCarreteraTexto(limpio);
  }

  function extraerCodigoPostal(segmento) {
    var texto = String(segmento).trim();
    var coincidencia = texto.match(/(?:^|\s)(\d{5})(?=\s|$)/);

    if (!coincidencia) {
      return { segmento: texto, codigoPostal: null };
    }

    var inicio = coincidencia.index;
    var fin = inicio + coincidencia[0].length;
    var resto = (texto.slice(0, inicio) + ' ' + texto.slice(fin))
      .replace(/\s+/g, ' ')
      .replace(/^[,;]+|[,;]+$/g, '')
      .trim();

    return {
      segmento: resto,
      codigoPostal: coincidencia[1]
    };
  }

  function extraerCodigoPostalPrimero(segmento) {
    var texto = String(segmento).trim();

    if (!texto) {
      return {
        segmento: '',
        codigoPostal: null,
        segmentosExtra: [],
        codigoPostalAlInicio: false
      };
    }

    var solo = texto.match(/^(\d{5})$/);
    if (solo) {
      return {
        segmento: '',
        codigoPostal: solo[1],
        segmentosExtra: [],
        codigoPostalAlInicio: true
      };
    }

    var alInicio = texto.match(/^(\d{5})\s+(.+)$/);
    if (alInicio) {
      return {
        segmento: alInicio[2].trim(),
        codigoPostal: alInicio[1],
        segmentosExtra: [],
        codigoPostalAlInicio: true
      };
    }

    var regex = /\b(\d{5})\b/g;
    var coincidencia;

    while ((coincidencia = regex.exec(texto)) !== null) {
      var antes = texto.slice(0, coincidencia.index).trim();
      var despues = texto
        .slice(coincidencia.index + coincidencia[0].length)
        .trim();

      if (!antes) continue;

      var portal = extraerNumeroPortalDeSegmento(antes);
      if (
        (!portal || soloTipoVia(portal.resto)) &&
        !esCodigoCarreteraCompleto(antes)
      ) {
        continue;
      }
      if (despues && primerTipoViaDireccion(despues)) continue;

      return {
        segmento: antes,
        codigoPostal: coincidencia[1],
        segmentosExtra: despues ? [despues] : [],
        codigoPostalAlInicio: false
      };
    }

    return {
      segmento: texto,
      codigoPostal: null,
      segmentosExtra: [],
      codigoPostalAlInicio: false
    };
  }

  function extraerNumeroPortalDeSegmento(segmento) {
    var texto = String(segmento).trim();
    var sinNumero = texto.match(
      /(?:^|\s)(s\s*\/\s*n|s\.n\.?|sin\s+n[uú]mero)\s*$/i
    );

    if (sinNumero) {
      var restoSinNumero = (
        texto.slice(0, sinNumero.index) +
        texto.slice(sinNumero.index + sinNumero[0].length)
      )
        .replace(/\s+/g, ' ')
        .replace(/^[,;]+|[,;]+$/g, '')
        .trim();

      return {
        numero: 's/n',
        resto: restoSinNumero
      };
    }

    if (esCodigoCarreteraCompleto(texto)) return null;

    var coincidencia = texto.match(
      /(?:^|\s)(?:(?:nro\.?|n[uú]m(?:ero)?\.?|n(?:[ºo°.]\s*)*)\s*)?(\d{1,5})(?:\s*[-–]\s*(\d{1,5}))?\s*(bis|b|a|izq|dcha|izquierda|derecha)?\s*$/i
    );

    if (!coincidencia) return null;

    var prefijo = texto.slice(0, coincidencia.index).trim();
    if (numeroEsCodigoCarretera(prefijo)) return null;

    var numero = coincidencia[1];

    if (coincidencia[2]) {
      numero += '-' + coincidencia[2];
    }
    if (coincidencia[3]) {
      numero += ' ' + coincidencia[3].toLowerCase();
    }

    var resto = (
      texto.slice(0, coincidencia.index) +
      texto.slice(coincidencia.index + coincidencia[0].length)
    )
      .replace(/\s+/g, ' ')
      .replace(/^[,;]+|[,;]+$/g, '')
      .trim();

    return {
      numero: numero,
      resto: resto
    };
  }

  function esGenericoLocalidad(texto) {
    return GENERICOS_LOCALIDAD[normalizarBase(texto)] === true;
  }

  function tieneTipoVia(texto) {
    var tokens = normalizarBase(texto).split(' ').filter(Boolean);

    for (var i = 0; i < tokens.length; i++) {
      var token = ALIAS_VIA[tokens[i]] || tokens[i];
      if (TIPOS_VIA[token] === true) return true;
    }

    return false;
  }

  function soloTipoVia(texto) {
    var tokens = tokensVia(texto);

    if (!tokens.length) return false;

    return tokens.every(function (token) {
      return TIPOS_VIA[token] === true;
    });
  }

  function primerTipoVia(texto) {
    var tokens = normalizarBase(texto).split(' ').filter(Boolean);
    if (!tokens.length) return null;

    var primero = ALIAS_VIA[tokens[0]] || tokens[0];
    return TIPOS_VIA[primero] === true ? primero : null;
  }

  function primerTipoViaDireccion(texto) {
    var tipo = primerTipoVia(texto);
    if (!tipo) return null;
    return TIPOS_NOMBRE_LUGAR[tipo] === true ? null : tipo;
  }

  function permitePortalEnPrimerSegmento(texto) {
    if (!texto) return false;
    return primerTipoVia(texto) !== null || esCodigoCarreteraTexto(texto);
  }

  function esSegmentoContexto(texto) {
    var tipo = primerTipoVia(texto);
    return tipo !== null && TIPOS_NOMBRE_LUGAR[tipo] === true;
  }

  function categoriaContexto(texto) {
    var tipo = primerTipoVia(texto);

    if (tipo === 'barrio') return 'barrio';
    if (tipo === 'distrito') return 'distrito';
    if (tipo === 'urbanizacion' || tipo === 'residencial') {
      return 'urbanizacion';
    }

    return null;
  }

  function separarLocalidades(segmentos) {
    var municipios = [];
    var contexto = [];

    segmentos.forEach(function (segmento) {
      if (esSegmentoContexto(segmento)) {
        contexto.push({
          tipo: categoriaContexto(segmento),
          valor: segmento
        });
      } else {
        municipios.push(segmento);
      }
    });

    return {
      municipios: municipios,
      contexto: contexto
    };
  }

  function analizarConsulta(consulta) {
    var original = String(consulta);
    var segmentos = original
      .trim()
      .split(',')
      .map(function (segmento) {
        return segmento.trim();
      })
      .filter(Boolean);

    var codigoPostal = null;
    var consultaEmpiezaPorCodigoPostal = false;

    if (segmentos.length > 0) {
      var codigoPrimero = extraerCodigoPostalPrimero(segmentos[0]);
      var resto = segmentos.slice(1);
      var extras = codigoPrimero.segmentosExtra || [];

      if (codigoPrimero.codigoPostal) {
        codigoPostal = codigoPrimero.codigoPostal;
        consultaEmpiezaPorCodigoPostal = codigoPrimero.codigoPostalAlInicio;
      }

      segmentos = extras.concat(resto);

      if (codigoPrimero.segmento) {
        segmentos.unshift(codigoPrimero.segmento);
      }
    }

    var segmentosLimpios = [];

    for (var i = 0; i < segmentos.length; i++) {
      var segmento = segmentos[i];

      if (i > 0) {
        var extraido = extraerCodigoPostal(segmento);
        if (extraido.codigoPostal && !codigoPostal) {
          codigoPostal = extraido.codigoPostal;
        }
        segmento = extraido.segmento;
      }

      if (segmento && !esGenericoLocalidad(segmento)) {
        segmentosLimpios.push(segmento);
      }
    }

    segmentos = segmentosLimpios;

    var numero = null;
    var primerSegmento = segmentos.length > 0 ? segmentos[0] : null;
    var primerEsDireccion = !!primerSegmento && (
      primerTipoViaDireccion(primerSegmento) !== null ||
      esCodigoCarreteraTexto(primerSegmento)
    );
    var indiceDireccion = primerEsDireccion ? 0 : -1;

    if (!primerEsDireccion) {
      for (var d = 1; d < segmentos.length; d++) {
        if (
          primerTipoViaDireccion(segmentos[d]) !== null ||
          esCodigoCarreteraTexto(segmentos[d])
        ) {
          indiceDireccion = d;
          break;
        }
      }
    }

    if (indiceDireccion > 0) {
      var direccionExtraida = extraerNumeroPortalDeSegmento(
        segmentos[indiceDireccion]
      );

      if (direccionExtraida && !soloTipoVia(direccionExtraida.resto)) {
        numero = direccionExtraida.numero;
        segmentos[indiceDireccion] = direccionExtraida.resto;
      }

      if (!numero && indiceDireccion + 1 < segmentos.length) {
        var numeroSeparado = extraerNumeroPortalDeSegmento(
          segmentos[indiceDireccion + 1]
        );

        if (numeroSeparado && numeroSeparado.resto === '') {
          numero = numeroSeparado.numero;
          segmentos.splice(indiceDireccion + 1, 1);
        }
      }
    }

    if (
      segmentos.length > 0 &&
      permitePortalEnPrimerSegmento(segmentos[0])
    ) {
      var numeroPrimero = extraerNumeroPortalDeSegmento(segmentos[0]);
      if (numeroPrimero && !soloTipoVia(numeroPrimero.resto)) {
        numero = numeroPrimero.numero;
        segmentos[0] = numeroPrimero.resto;
        if (segmentos[0] === '') {
          segmentos.shift();
        }
      }
    }

    if (
      !numero &&
      segmentos.length > 1 &&
      permitePortalEnPrimerSegmento(segmentos[0])
    ) {
      var numeroSegundo = extraerNumeroPortalDeSegmento(segmentos[1]);
      if (numeroSegundo && numeroSegundo.resto === '') {
        numero = numeroSegundo.numero;
        segmentos.splice(1, 1);
      }
    }

    primerSegmento = segmentos.length > 0 ? segmentos[0] : null;

    var calle = null;
    var nombre = null;
    var localidades = [];
    var tipoConsulta = 'establecimiento';
    var localidadSoloPorCodigoPostal = consultaEmpiezaPorCodigoPostal &&
      segmentos.length === 1 &&
      !!primerSegmento &&
      !tieneTipoVia(primerSegmento) &&
      !numero &&
      !esCodigoCarreteraTexto(primerSegmento);

    var segmentosLocalidad = segmentos.slice(1);
    if (indiceDireccion > 0) {
      segmentosLocalidad.splice(indiceDireccion - 1, 1);
    }

    if (localidadSoloPorCodigoPostal) {
      localidades = segmentos.slice();
      tipoConsulta = 'direccion';
    } else if (primerSegmento) {
      var esDireccion = primerEsDireccion;

      if (esDireccion) {
        tipoConsulta = 'direccion';
        calle = primerSegmento;
      } else {
        tipoConsulta = 'establecimiento';
        nombre = primerSegmento;
        if (indiceDireccion > 0) {
          calle = segmentos[indiceDireccion];
        }
      }

      localidades = segmentosLocalidad;
    }

    var localidadesSeparadas = separarLocalidades(localidades);

    return {
      original: original,
      tipo_consulta: tipoConsulta,
      calle: calle,
      nombre: nombre,
      localidad: localidadesSeparadas.municipios.length
        ? localidadesSeparadas.municipios[
          localidadesSeparadas.municipios.length - 1
        ]
        : null,
      localidades: localidadesSeparadas.municipios,
      contexto_localidades: localidadesSeparadas.contexto,
      numero: numero,
      codigo_postal: codigoPostal
    };
  }

  function obtenerLocalidad(props) {
    var campos = ['municipality', 'city', 'town', 'village'];
    var candidatos = [];
    var municipio = null;

    for (var i = 0; i < campos.length; i++) {
      var valor = props[campos[i]];
      if (typeof valor === 'string' && valor.trim() !== '') {
        var candidato = {
          valor: valor.trim(),
          campo: campos[i],
          fiable: true
        };
        candidatos.push(candidato);
        if (campos[i] === 'municipality') {
          municipio = candidato;
        }
      }
    }

    if (candidatos.length) {
      var fiable = true;
      var conflicto = false;

      if (!municipio && candidatos.length > 1) {
        var referencia = normalizarLocalidad(candidatos[0].valor);

        for (var j = 1; j < candidatos.length; j++) {
          if (normalizarLocalidad(candidatos[j].valor) !== referencia) {
            conflicto = true;
            fiable = false;
            break;
          }
        }
      }

      return {
        valor: candidatos[0].valor,
        campo: candidatos[0].campo,
        fiable: fiable,
        municipio: municipio,
        conflicto: conflicto,
        candidatos: candidatos
      };
    }

    if (typeof props.locality === 'string' && props.locality.trim() !== '') {
      return {
        valor: props.locality.trim(),
        campo: 'locality',
        fiable: false,
        municipio: null,
        conflicto: false,
        candidatos: [
          {
            valor: props.locality.trim(),
            campo: 'locality',
            fiable: false
          }
        ]
      };
    }

    return {
      valor: null,
      campo: null,
      fiable: false,
      municipio: null,
      conflicto: false,
      candidatos: []
    };
  }

  function esCoordenadaValida(latitud, longitud) {
    return typeof latitud === 'number' &&
      isFinite(latitud) &&
      typeof longitud === 'number' &&
      isFinite(longitud) &&
      latitud >= -90 &&
      latitud <= 90 &&
      longitud >= -180 &&
      longitud <= 180;
  }

  function esTipoVia(tipo) {
    return tipo === 'street';
  }

  function normalizarResultado(feature, analisis) {
    if (!feature || typeof feature !== 'object') return null;

    var props = feature.properties || {};
    var geom = feature.geometry || {};

    if (geom.type && geom.type !== 'Point') return null;

    var coords = geom.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return null;

    var longitud = coords[0];
    var latitud = coords[1];

    if (!esCoordenadaValida(latitud, longitud)) return null;

    var localidadInfo = obtenerLocalidad(props);

    var resultado = {
      latitud: latitud,
      longitud: longitud,
      nombre: props.name || null,
      localidad: localidadInfo.valor,
      barrio: props.suburb || props.quarter || props.neighbourhood ||
        props.borough || props.barrio || null,
      distrito: props.district || props.city_district ||
        props.distrito || null,
      urbanizacion: props.urbanisation || props.urbanization ||
        props.residential || props.urbanizacion || null,
      calle: props.street ||
        (props.type === 'street' ? props.name : null) ||
        null,
      numero: props.housenumber == null ? null : String(props.housenumber),
      codigo_postal: props.postcode == null ? null : String(props.postcode),
      tipo: props.type || props.osm_value || props.category || null,
      clasificacion_geografica: null,
      coincidencia: null
    };

    resultado.coincidencia = clasificarCoincidencia(
      resultado,
      analisis,
      localidadInfo
    );

    return resultado;
  }

  function obtenerServicioGeografico() {
    if (
      typeof ServicioGeografico === 'undefined' ||
      !ServicioGeografico ||
      typeof ServicioGeografico.perteneceProvinciaValencia !== 'function'
    ) {
      throw crearError(
        CODIGOS.SERVICIO_GEOGRAFICO_NO_DISPONIBLE,
        'ServicioGeografico no disponible o sin perteneceProvinciaValencia'
      );
    }

    return ServicioGeografico;
  }

  function clasificarGeograficamente(latitud, longitud) {
    return obtenerServicioGeografico().perteneceProvinciaValencia(
      latitud,
      longitud
    );
  }

  function resolverCoordenadas(opciones) {
    var tieneLatitud = opciones.latitud !== undefined && opciones.latitud !== null;
    var tieneLongitud = opciones.longitud !== undefined && opciones.longitud !== null;

    if (!tieneLatitud && !tieneLongitud) {
      return {
        latitud: SESGO_DEFECTO.latitud,
        longitud: SESGO_DEFECTO.longitud
      };
    }

    if (!tieneLatitud || !tieneLongitud) {
      throw crearError(
        CODIGOS.COORDENADAS_INVALIDAS,
        'Deben indicarse latitud y longitud juntas'
      );
    }

    if (!esCoordenadaValida(opciones.latitud, opciones.longitud)) {
      throw crearError(
        CODIGOS.COORDENADAS_INVALIDAS,
        'Coordenadas fuera de rango geográfico'
      );
    }

    return {
      latitud: opciones.latitud,
      longitud: opciones.longitud
    };
  }

  function claveCache(consulta, latitud, longitud, modo) {
    return JSON.stringify([consulta, latitud, longitud, modo]);
  }

  function limpiarCacheExpirado() {
    var ahora = Date.now();

    Object.keys(cache).forEach(function (clave) {
      var entrada = cache[clave];
      if (!entrada || !(ahora - entrada.tiempo < CACHE_TIEMPO_MS)) {
        delete cache[clave];
      }
    });
  }

  function construirUrlPhoton(consulta, latitud, longitud) {
    var url = new URL(Photon_URL);
    url.searchParams.set('q', consulta);
    url.searchParams.set('lat', String(latitud));
    url.searchParams.set('lon', String(longitud));
    return url.toString();
  }

  function esErrorDeRed(error) {
    if (!error) return false;
    var mensaje = String(error.message || '');
    return error.name === 'TypeError' ||
      /failed to fetch|fetch failed|network\s*error|networkerror|load failed/i.test(mensaje);
  }

  function errorDesdeExcepcion(error) {
    if (error && error.codigo) return error;

    if (
      error &&
      (
        error.name === 'AbortError' ||
        /aborted|abort/i.test(String(error.message || ''))
      )
    ) {
      return crearError(
        CODIGOS.CANCELADA_VOLUNTARIA,
        mensajeCancelacion(CODIGOS.CANCELADA_VOLUNTARIA),
        error
      );
    }

    if (esErrorDeRed(error)) {
      return crearError(CODIGOS.RED, 'Error de red', error);
    }

    return crearError(
      CODIGOS.ERROR_DESCONOCIDO,
      error && error.message ? error.message : 'Error desconocido',
      error
    );
  }

  function esSolicitudActual(solicitud) {
    return !!solicitud &&
      solicitud.id === secuencia &&
      solicitud.cancelada !== true &&
      solicitud.finalizada !== true;
  }

  function finalizarOk(solicitud, resultado) {
    if (!solicitud || solicitud.finalizada) return;

    solicitud.finalizada = true;
    if (solicitud.temporizador) {
      clearTimeout(solicitud.temporizador);
      solicitud.temporizador = null;
    }
    if (solicitudActual === solicitud) {
      solicitudActual = null;
    }
    solicitud.resolve(resultado);
  }

  function finalizarError(solicitud, error) {
    if (!solicitud || solicitud.finalizada) return;

    solicitud.finalizada = true;
    if (solicitud.temporizador) {
      clearTimeout(solicitud.temporizador);
      solicitud.temporizador = null;
    }
    if (solicitudActual === solicitud) {
      solicitudActual = null;
    }
    solicitud.reject(error);
  }

  function cancelarSolicitudActual(motivo) {
    var solicitud = solicitudActual;

    if (!solicitud || solicitud.finalizada) {
      solicitudActual = null;
      return;
    }

    solicitud.cancelada = true;
    solicitud.timeout = false;
    solicitud.motivoCancelacion = motivo;

    try {
      solicitud.controlador.abort();
    } catch (error) {
      // El aborto no debe impedir que la promesa quede rechazada.
    }

    finalizarError(
      solicitud,
      crearError(motivo, mensajeCancelacion(motivo))
    );
  }

  function procesarFeatures(solicitud, features, analisis, opciones, clave) {
    if (!esSolicitudActual(solicitud)) {
      throw crearError(
        CODIGOS.CANCELADA_POR_NUEVA_BUSQUEDA,
        mensajeCancelacion(CODIGOS.CANCELADA_POR_NUEVA_BUSQUEDA)
      );
    }

    var servicio = obtenerServicioGeografico();
    var modoAmpliado = opciones && opciones.ampliarTerritorial === true;
    var resultados = [];
    var totalValidos = 0;
    var descartadosPorFiltro = 0;

    features.forEach(function (feature) {
      var resultado = normalizarResultado(feature, analisis);
      if (!resultado) return;

      totalValidos += 1;

      var clasificacion = servicio.perteneceProvinciaValencia(
        resultado.latitud,
        resultado.longitud
      );

      resultado.clasificacion_geografica = clasificacion;

      if (!modoAmpliado && clasificacion !== 'DENTRO') {
        descartadosPorFiltro += 1;
        return;
      }

      resultados.push(resultado);
    });

    if (analisis.tipo_consulta === 'direccion') {
      resultados = resultados.filter(function (resultado) {
        return resultado.coincidencia &&
          resultado.coincidencia.nivel !== 'sin_coincidencia';
      });

      resultados.sort(function (a, b) {
        var ca = a.coincidencia || {};
        var cb = b.coincidencia || {};
        var numeroA = ca.numero_devuelto;
        var numeroB = cb.numero_devuelto;
        var sinNumeroA = numeroA == null || String(numeroA).trim() === '';
        var sinNumeroB = numeroB == null || String(numeroB).trim() === '';
        var prioridadA = ca.nivel === 'exacto' ? 0 : (sinNumeroA ? 1 : 2);
        var prioridadB = cb.nivel === 'exacto' ? 0 : (sinNumeroB ? 1 : 2);

        return prioridadA - prioridadB;
      });
    }

    var motivoSinResultados = null;

    if (!resultados.length) {
      if (descartadosPorFiltro > 0) {
        motivoSinResultados = 'FILTRADO_TERRITORIAL';
      } else if (totalValidos === 0) {
        motivoSinResultados = 'RESULTADOS_INVALIDOS';
      }
    }

    var salida = {
      consulta: analisis.original,
      resultados: resultados,
      total: resultados.length,
      total_photon: features.length,
      total_validos: totalValidos,
      descartados_por_filtro: descartadosPorFiltro,
      motivo_sin_resultados: motivoSinResultados
    };

    if (
      esSolicitudActual(solicitud) &&
      solicitud.generacionCache === generacionCache
    ) {
      cache[clave] = {
        resultado: salida,
        tiempo: Date.now()
      };
    }

    return salida;
  }

  function ejecutarSolicitud(solicitud, url, analisis, opciones, clave) {
    return new Promise(function (resolve, reject) {
      solicitud.resolve = resolve;
      solicitud.reject = reject;

      solicitud.temporizador = setTimeout(function () {
        if (solicitud.finalizada) return;

        solicitud.timeout = true;
        solicitud.motivoCancelacion = CODIGOS.TIMEOUT;

        try {
          solicitud.controlador.abort();
        } catch (error) {
          // El timeout se cierra igualmente con finalizarError.
        }

        finalizarError(
          solicitud,
          crearError(CODIGOS.TIMEOUT, mensajeCancelacion(CODIGOS.TIMEOUT))
        );
      }, TIEMPO_ESPERA_MS);

      solicitud.controlador.signal.addEventListener('abort', function () {
        if (solicitud.finalizada) return;

        var codigo = solicitud.timeout
          ? CODIGOS.TIMEOUT
          : (solicitud.motivoCancelacion || CODIGOS.CANCELADA_VOLUNTARIA);

        finalizarError(solicitud, crearError(codigo, mensajeCancelacion(codigo)));
      }, { once: true });

      var promesaFetch;

      try {
        promesaFetch = fetch(url, {
          method: 'GET',
          headers: {
            Accept: 'application/json'
          },
          credentials: 'omit',
          signal: solicitud.controlador.signal
        });
      } catch (error) {
        finalizarError(solicitud, errorDesdeExcepcion(error));
        return;
      }

      Promise.resolve(promesaFetch)
        .then(function (respuesta) {
          if (solicitud.finalizada) return;

          if (!respuesta || typeof respuesta.ok !== 'boolean') {
            finalizarError(
              solicitud,
              crearError(
                CODIGOS.RESPUESTA_INVALIDA,
                'Respuesta HTTP no válida'
              )
            );
            return;
          }

          if (!respuesta.ok) {
            finalizarError(
              solicitud,
              crearError(
                CODIGOS.HTTP,
                'Error HTTP ' + respuesta.status
              )
            );
            return;
          }

          if (typeof respuesta.text !== 'function') {
            finalizarError(
              solicitud,
              crearError(
                CODIGOS.RESPUESTA_INVALIDA,
                'La respuesta no permite leer el cuerpo'
              )
            );
            return;
          }

          return Promise.resolve(respuesta.text()).then(function (texto) {
            if (solicitud.finalizada) return;

            if (!texto || String(texto).trim() === '') {
              finalizarError(
                solicitud,
                crearError(CODIGOS.RESPUESTA_VACIA, 'Respuesta vacía')
              );
              return;
            }

            var datos;

            try {
              datos = JSON.parse(texto);
            } catch (error) {
              finalizarError(
                solicitud,
                crearError(CODIGOS.JSON_INVALIDO, 'JSON inválido', error)
              );
              return;
            }

            if (!datos || !Array.isArray(datos.features)) {
              finalizarError(
                solicitud,
                crearError(
                  CODIGOS.RESPUESTA_INVALIDA,
                  'La respuesta no contiene una lista de resultados'
                )
              );
              return;
            }

            if (datos.features.length === 0) {
              finalizarError(
                solicitud,
                crearError(CODIGOS.SIN_RESULTADOS, 'Sin resultados')
              );
              return;
            }

            var salida;

            try {
              salida = procesarFeatures(
                solicitud,
                datos.features,
                analisis,
                opciones,
                clave
              );
            } catch (error) {
              finalizarError(solicitud, errorDesdeExcepcion(error));
              return;
            }

            finalizarOk(solicitud, salida);
          });
        })
        .catch(function (error) {
          if (solicitud.finalizada) return;
          finalizarError(solicitud, errorDesdeExcepcion(error));
        });
    });
  }

  function crearSolicitud(consulta, opciones) {
    return {
      id: secuencia,
      consulta: consulta,
      opciones: opciones,
      generacionCache: generacionCache,
      controlador: new AbortController(),
      temporizador: null,
      finalizada: false,
      cancelada: false,
      timeout: false,
      motivoCancelacion: null,
      resolve: null,
      reject: null
    };
  }

  return {
    buscar: function (consulta, opciones) {
      if (!consulta || typeof consulta !== 'string' || consulta.trim() === '') {
        return Promise.reject(
          crearError(CODIGOS.CONSULTA_REQUERIDA, 'Consulta requerida')
        );
      }

      opciones = opciones && typeof opciones === 'object' ? opciones : {};

      try {
        obtenerServicioGeografico();

        var coordenadas = resolverCoordenadas(opciones);
        var modo = opciones.ampliarTerritorial === true
          ? 'ampliado'
          : 'provincia';
        var clave = claveCache(
          consulta,
          coordenadas.latitud,
          coordenadas.longitud,
          modo
        );
        var analisis = analizarConsulta(consulta);

        limpiarCacheExpirado();

        secuencia += 1;
        cancelarSolicitudActual(CODIGOS.CANCELADA_POR_NUEVA_BUSQUEDA);

        if (
          cache[clave] &&
          Date.now() - cache[clave].tiempo < CACHE_TIEMPO_MS
        ) {
          return Promise.resolve(cache[clave].resultado);
        }

        var solicitud = crearSolicitud(consulta, opciones);
        solicitudActual = solicitud;

        var url = construirUrlPhoton(
          consulta,
          coordenadas.latitud,
          coordenadas.longitud
        );

        return ejecutarSolicitud(
          solicitud,
          url,
          analisis,
          opciones,
          clave
        );
      } catch (error) {
        return Promise.reject(errorDesdeExcepcion(error));
      }
    },

    esProvinciaValencia: function (latitud, longitud) {
      return obtenerServicioGeografico().perteneceProvinciaValencia(
        latitud,
        longitud
      );
    },

    limpiarCache: function () {
      cache = Object.create(null);
      generacionCache += 1;
    },

    cancelarBusqueda: function () {
      secuencia += 1;
      cancelarSolicitudActual(CODIGOS.CANCELADA_VOLUNTARIA);
    }
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ServicioPhoton;
}

if (typeof window !== 'undefined') {
  window.ServicioPhoton = ServicioPhoton;
  window.buscarPhoton = ServicioPhoton.buscar;
  window.esProvinciaValencia = ServicioPhoton.esProvinciaValencia;
}
