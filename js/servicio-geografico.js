var ServicioGeografico = (function () {
  function esNumeroFinito(valor) {
    return typeof valor === 'number' && isFinite(valor);
  }
  function coordenadasValidas(latitud, longitud) {
    if (!esNumeroFinito(latitud) || !esNumeroFinito(longitud)) {
      return false;
    }
    if (latitud < -90 || latitud > 90 || longitud < -180 || longitud > 180) {
      return false;
    }
    return true;
  }
  function puntoSobreSegmento(px, py, ax, ay, bx, by) {
    var cruz = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    if (Math.abs(cruz) > 1e-10) {
      return false;
    }
    var minX = Math.min(ax, bx);
    var maxX = Math.max(ax, bx);
    var minY = Math.min(ay, by);
    var maxY = Math.max(ay, by);
    if (px < minX - 1e-10 || px > maxX + 1e-10) {
      return false;
    }
    if (py < minY - 1e-10 || py > maxY + 1e-10) {
      return false;
    }
    return true;
  }
  function puntoEnAnillo(longitud, latitud, anillo) {
    var dentro = false;
    var n = anillo.length;
    var i;
    for (i = 0; i < n; i++) {
      var a = anillo[i];
      var b = anillo[(i + 1) % n];
      if (puntoSobreSegmento(longitud, latitud, a[0], a[1], b[0], b[1])) {
        return null;
      }
      if ((a[1] > latitud) !== (b[1] > latitud)) {
        var x = a[0] + (latitud - a[1]) * (b[0] - a[0]) / (b[1] - a[1]);
        if (longitud < x) {
          dentro = !dentro;
        }
      }
    }
    return dentro;
  }
  function puntoEnPoligono(longitud, latitud, poligono) {
    var anillos = poligono;
    var exterior = puntoEnAnillo(longitud, latitud, anillos[0]);
    if (exterior === null) {
      return null;
    }
    if (!exterior) {
      return false;
    }
    var h;
    for (h = 1; h < anillos.length; h++) {
      var agujero = puntoEnAnillo(longitud, latitud, anillos[h]);
      if (agujero === null) {
        return null;
      }
      if (agujero) {
        return false;
      }
    }
    return true;
  }
  function perteneceProvinciaValencia(latitud, longitud) {
    if (!coordenadasValidas(latitud, longitud)) {
      return 'INDETERMINADO';
    }
    var fc = typeof LIMITE_PROVINCIA_VALENCIA !== 'undefined' ? LIMITE_PROVINCIA_VALENCIA : null;
    if (!fc || !fc.features || fc.features.length === 0) {
      return 'INDETERMINADO';
    }
    var geom = fc.features[0].geometry;
    if (!geom || geom.type !== 'MultiPolygon') {
      return 'INDETERMINADO';
    }
    var poligonos = geom.coordinates;
    var p;
    for (p = 0; p < poligonos.length; p++) {
      var res = puntoEnPoligono(longitud, latitud, poligonos[p]);
      if (res === null) {
        return 'INDETERMINADO';
      }
      if (res === true) {
        return 'DENTRO';
      }
    }
    return 'FUERA';
  }
  return {
    perteneceProvinciaValencia: perteneceProvinciaValencia
  };
})();
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ServicioGeografico;
}
if (typeof window !== 'undefined') {
  window.ServicioGeografico = ServicioGeografico;
  window.perteneceProvinciaValencia = ServicioGeografico.perteneceProvinciaValencia;
}
