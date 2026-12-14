/* Generador de numeros aleatorios con semilla.
   Con la misma semilla sale siempre la misma partida. Eso permite el reto
   diario y permite repetir un puzzle que fallo en las pruebas. */
var Rng = (function () {
  'use strict';

  // xmur3: convierte un texto en una semilla de 32 bits.
  function hash(texto) {
    var h = 1779033703 ^ texto.length;
    for (var i = 0; i < texto.length; i++) {
      h = Math.imul(h ^ texto.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }

  // mulberry32: rapido, suficiente para juegos, 32 bits de estado.
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function crear(semilla) {
    if (semilla === undefined || semilla === null || semilla === '') {
      semilla = String(Date.now()) + ':' + Math.random();
    }
    var texto = String(semilla);
    var siguiente = mulberry32(hash(texto));

    return {
      semilla: texto,
      real: siguiente,
      // Entero en [0, n).
      entero: function (n) {
        return Math.floor(siguiente() * n);
      },
      // Entero en [a, b], ambos incluidos.
      entre: function (a, b) {
        return a + Math.floor(siguiente() * (b - a + 1));
      },
      elegir: function (lista) {
        return lista[Math.floor(siguiente() * lista.length)];
      },
      // Fisher-Yates. Modifica la lista y la devuelve.
      mezclar: function (lista) {
        for (var i = lista.length - 1; i > 0; i--) {
          var j = Math.floor(siguiente() * (i + 1));
          var t = lista[i];
          lista[i] = lista[j];
          lista[j] = t;
        }
        return lista;
      },
      // Para derivar una semilla hija reproducible.
      rama: function (etiqueta) {
        return crear(texto + '/' + etiqueta);
      },
    };
  }

  // Semilla del reto diario: igual durante todo el dia, distinta por juego.
  function semillaDelDia(juego, fecha) {
    var d = fecha || new Date();
    var ymd =
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0');
    return 'dia:' + ymd + ':' + juego;
  }

  // Semilla legible que el usuario puede copiar y volver a jugar.
  function semillaAleatoria() {
    var n = Math.floor(Math.random() * 0xffffffff) >>> 0;
    return n.toString(36).toUpperCase().padStart(7, '0');
  }

  return {
    crear: crear,
    hash: hash,
    semillaDelDia: semillaDelDia,
    semillaAleatoria: semillaAleatoria,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Rng;
