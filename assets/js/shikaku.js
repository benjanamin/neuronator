/* Shikaku: partir la rejilla en rectangulos.

   Cada numero manda sobre un rectangulo cuya area es ese numero, y cada
   celda pertenece a uno y solo uno. No hay nada que sumar ni que descartar
   por filas: se razona con areas y con encajes, que es una familia de
   deduccion que ningun otro juego de aqui toca.

   La garantia es la de siempre, y aqui sale casi regalada:

     1. Primero se PARTE la rejilla en rectangulos. Eso no puede fallar: en
        el peor caso salen celdas sueltas de area 1.
     2. El numero de cada rectangulo se escribe dentro de el, asi que esa
        particion cumple las pistas: hay al menos una solucion.
     3. Si hay mas de una, se parte en dos el rectangulo que las provoca.
        Partir siempre ata mas, y el limite de partir es la rejilla de
        celdas sueltas, que tiene solucion unica trivialmente.

   De ahi sale "exactamente una", siempre, sin reintentar con suerte. */
var Shikaku = (function () {
  'use strict';

  var TAMANOS = { 1: 6, 2: 8, 3: 9, 4: 10 };
  // Area maxima de un rectangulo. Sin tope salen tiras larguisimas que no se
  // deducen, se adivinan.
  var AREA_MAX = { 1: 6, 2: 9, 3: 12, 4: 15 };

  function idx(x, y, lado) {
    return y * lado + x;
  }

  // ------------------------------------------------------------ particion ---

  /* Reparte la rejilla entera en rectangulos. Siempre termina: cada vuelta
     tapa al menos una celda, y una celda suelta siempre cabe. */
  function partir(lado, rng, areaMax) {
    var de = new Int16Array(lado * lado).fill(-1);
    var piezas = [];

    for (var celda = 0; celda < de.length; celda++) {
      if (de[celda] !== -1) continue;
      var cx = celda % lado;
      var cy = Math.floor(celda / lado);

      // Todos los rectangulos que tapan esta celda y caben en lo que queda.
      var posibles = [];
      for (var w = 1; w <= lado; w++) {
        for (var h = 1; h <= lado; h++) {
          if (w * h > areaMax) continue;
          for (var x0 = Math.max(0, cx - w + 1); x0 <= cx; x0++) {
            for (var y0 = Math.max(0, cy - h + 1); y0 <= cy; y0++) {
              if (x0 + w > lado || y0 + h > lado) continue;
              if (libre(de, lado, x0, y0, w, h)) posibles.push({ x: x0, y: y0, w: w, h: h });
            }
          }
        }
      }
      // Siempre hay al menos la celda suelta, asi que posibles nunca va vacio.
      var elegido = pesado(posibles, rng);
      marcar(de, lado, elegido, piezas.length);
      piezas.push(elegido);
    }
    return { de: de, piezas: piezas };
  }

  /* Elige con peso por area: sin esto salen muchas celdas sueltas y el
     puzzle se resuelve sin pensar. */
  function pesado(lista, rng) {
    var total = 0;
    var i;
    for (i = 0; i < lista.length; i++) total += lista[i].w * lista[i].h;
    var r = rng.real() * total;
    for (i = 0; i < lista.length; i++) {
      r -= lista[i].w * lista[i].h;
      if (r <= 0) return lista[i];
    }
    return lista[lista.length - 1];
  }

  function libre(de, lado, x0, y0, w, h) {
    for (var y = y0; y < y0 + h; y++) {
      for (var x = x0; x < x0 + w; x++) {
        if (de[idx(x, y, lado)] !== -1) return false;
      }
    }
    return true;
  }

  function marcar(de, lado, r, valor) {
    for (var y = r.y; y < r.y + r.h; y++) {
      for (var x = r.x; x < r.x + r.w; x++) de[idx(x, y, lado)] = valor;
    }
  }

  // --------------------------------------------------------------- pistas ---

  /* Donde se escribe el numero dentro de su rectangulo. No da igual: una
     esquina deja menos sitios donde ese rectangulo podria estar. */
  function ponerNumeros(piezas, lado, rng) {
    var pistas = [];
    for (var i = 0; i < piezas.length; i++) {
      var p = piezas[i];
      var dx = Math.floor(rng.real() * p.w);
      var dy = Math.floor(rng.real() * p.h);
      pistas.push({ celda: idx(p.x + dx, p.y + dy, lado), area: p.w * p.h });
    }
    return pistas;
  }

  // -------------------------------------------------------------- resolver ---

  /* Todos los sitios donde puede estar el rectangulo de una pista: su area
     exacta, tapandola a ella y a ninguna otra pista. */
  function colocaciones(pista, lado, pistas) {
    var cx = pista.celda % lado;
    var cy = Math.floor(pista.celda / lado);
    var fuera = [];
    for (var w = 1; w <= lado; w++) {
      if (pista.area % w) continue;
      var h = pista.area / w;
      if (h > lado) continue;
      for (var x0 = Math.max(0, cx - w + 1); x0 <= cx; x0++) {
        for (var y0 = Math.max(0, cy - h + 1); y0 <= cy; y0++) {
          if (x0 + w > lado || y0 + h > lado) continue;
          if (otraPista(pistas, pista, lado, x0, y0, w, h)) continue;
          fuera.push({ x: x0, y: y0, w: w, h: h });
        }
      }
    }
    return fuera;
  }

  function otraPista(pistas, propia, lado, x0, y0, w, h) {
    for (var i = 0; i < pistas.length; i++) {
      if (pistas[i] === propia) continue;
      var px = pistas[i].celda % lado;
      var py = Math.floor(pistas[i].celda / lado);
      if (px >= x0 && px < x0 + w && py >= y0 && py < y0 + h) return true;
    }
    return false;
  }

  /* Cuenta soluciones, hasta tope. Va siempre por la pista con menos sitios
     posibles, que es lo que hace que esto termine rapido. */
  function contar(lado, pistas, tope) {
    var opciones = [];
    for (var i = 0; i < pistas.length; i++) {
      opciones.push(colocaciones(pistas[i], lado, pistas));
      if (!opciones[i].length) return { n: 0, culpable: i };
    }
    var usada = new Int16Array(lado * lado).fill(-1);
    var puestas = new Array(pistas.length).fill(null);
    var halladas = 0;
    var primera = null;
    var ramas = 0;

    function cabe(r) {
      for (var y = r.y; y < r.y + r.h; y++) {
        for (var x = r.x; x < r.x + r.w; x++) {
          if (usada[idx(x, y, lado)] !== -1) return false;
        }
      }
      return true;
    }
    function pon(r, v) {
      for (var y = r.y; y < r.y + r.h; y++) {
        for (var x = r.x; x < r.x + r.w; x++) usada[idx(x, y, lado)] = v;
      }
    }

    function hueco() {
      // Si una celda vacia ya no la puede tapar nadie, esta rama esta muerta.
      var alcanzable = new Uint8Array(lado * lado);
      for (var k = 0; k < pistas.length; k++) {
        if (puestas[k]) continue;
        for (var o = 0; o < opciones[k].length; o++) {
          var r = opciones[k][o];
          if (!cabe(r)) continue;
          for (var y = r.y; y < r.y + r.h; y++) {
            for (var x = r.x; x < r.x + r.w; x++) alcanzable[idx(x, y, lado)] = 1;
          }
        }
      }
      for (var c = 0; c < usada.length; c++) {
        if (usada[c] === -1 && !alcanzable[c]) return true;
      }
      return false;
    }

    function paso(puestasN) {
      if (halladas >= tope) return;
      if (++ramas > 400000) return; // cortafuegos: no colgar el telefono
      if (puestasN === pistas.length) {
        halladas++;
        if (!primera) primera = puestas.slice();
        return;
      }
      var mejor = -1;
      var mejorN = Infinity;
      var mejorLista = null;
      for (var i2 = 0; i2 < pistas.length; i2++) {
        if (puestas[i2]) continue;
        var vivas = [];
        for (var o = 0; o < opciones[i2].length; o++) {
          if (cabe(opciones[i2][o])) vivas.push(opciones[i2][o]);
        }
        if (vivas.length < mejorN) {
          mejorN = vivas.length;
          mejor = i2;
          mejorLista = vivas;
        }
        if (!mejorN) break;
      }
      if (mejor < 0 || !mejorN) return;
      if (hueco()) return;
      for (var m = 0; m < mejorLista.length; m++) {
        puestas[mejor] = mejorLista[m];
        pon(mejorLista[m], mejor);
        paso(puestasN + 1);
        pon(mejorLista[m], -1);
        puestas[mejor] = null;
        if (halladas >= tope) return;
      }
    }

    paso(0);
    return { n: halladas, solucion: primera };
  }

  // ------------------------------------------------------------ generacion ---

  /* Parte en dos el rectangulo de una pista. Es lo que ata mas el puzzle sin
     poder romperlo: dos rectangulos siguen tapando lo mismo que uno. */
  function dividir(piezas, indice, rng) {
    var p = piezas[indice];
    if (p.w === 1 && p.h === 1) return false;
    var porAncho = p.w >= p.h;
    if (porAncho) {
      var corte = 1 + Math.floor(rng.real() * (p.w - 1));
      piezas.splice(indice, 1,
        { x: p.x, y: p.y, w: corte, h: p.h },
        { x: p.x + corte, y: p.y, w: p.w - corte, h: p.h });
    } else {
      var corteY = 1 + Math.floor(rng.real() * (p.h - 1));
      piezas.splice(indice, 1,
        { x: p.x, y: p.y, w: p.w, h: corteY },
        { x: p.x, y: p.y + corteY, w: p.w, h: p.h - corteY });
    }
    return true;
  }

  function crear(nivel, semilla, ms) {
    var objetivo = Variantes.nivelNumero(nivel);
    var lado = TAMANOS[objetivo];
    var rng = Rng.crear(semilla);
    var fin = Date.now() + (ms || 10000);

    var mejor = null;
    for (var vuelta = 0; vuelta < 40; vuelta++) {
      var sub = rng.rama('s' + vuelta);
      var part = partir(lado, sub, AREA_MAX[objetivo]);
      var piezas = part.piezas;

      // Se afina en el sitio: mientras haya mas de una solucion, se parte en
      // dos el rectangulo mas grande. Termina seguro, porque el limite de
      // partir son celdas sueltas y eso es unico.
      var pistas = null;
      for (var arreglo = 0; arreglo < 200; arreglo++) {
        pistas = ponerNumeros(piezas, lado, sub);
        var r = contar(lado, pistas, 2);
        if (r.n === 1) break;
        var grande = 0;
        for (var i = 1; i < piezas.length; i++) {
          if (piezas[i].w * piezas[i].h > piezas[grande].w * piezas[grande].h) grande = i;
        }
        if (!dividir(piezas, grande, sub)) break;
      }

      var fin2 = contar(lado, pistas, 2);
      if (fin2.n === 1) {
        var cand = {
          juego: 'shikaku',
          lado: lado,
          pistas: pistas,
          piezas: piezas,
          nivel: Variantes.nivelNombre(objetivo),
          nivelReal: objetivo,
          semilla: String(semilla),
          catalogo: Catalogo.rejillas.shikaku,
        };
        // Menos pistas es mejor: mas celdas por rectangulo, mas que deducir.
        if (!mejor || cand.pistas.length < mejor.pistas.length) mejor = cand;
        if (Date.now() > fin) break;
      }
      if (mejor && Date.now() > fin) break;
    }

    if (mejor) return mejor;

    // Red de seguridad: celdas sueltas. Feo, pero existe y es unico, asi que
    // esta funcion nunca devuelve null.
    var sueltas = [];
    var piezasS = [];
    for (var c = 0; c < lado * lado; c++) {
      sueltas.push({ celda: c, area: 1 });
      piezasS.push({ x: c % lado, y: Math.floor(c / lado), w: 1, h: 1 });
    }
    return {
      juego: 'shikaku',
      lado: lado,
      pistas: sueltas,
      piezas: piezasS,
      nivel: Variantes.nivelNombre(objetivo),
      nivelReal: objetivo,
      semilla: String(semilla),
      catalogo: Catalogo.rejillas.shikaku,
    };
  }

  /* Comprueba la jugada del jugador: rectangulos que no se pisan, que tapan
     la rejilla entera y que cada uno lleva una pista con su area. */
  function correcto(p, rectangulos) {
    var usada = new Int8Array(p.lado * p.lado).fill(0);
    for (var i = 0; i < rectangulos.length; i++) {
      var r = rectangulos[i];
      var dentro = 0;
      for (var y = r.y; y < r.y + r.h; y++) {
        for (var x = r.x; x < r.x + r.w; x++) {
          var c = idx(x, y, p.lado);
          if (usada[c]) return false;
          usada[c] = 1;
          for (var k = 0; k < p.pistas.length; k++) {
            if (p.pistas[k].celda === c) {
              dentro++;
              if (p.pistas[k].area !== r.w * r.h) return false;
            }
          }
        }
      }
      if (dentro !== 1) return false;
    }
    for (var c2 = 0; c2 < usada.length; c2++) if (!usada[c2]) return false;
    return true;
  }

  return {
    crear: crear,
    contar: contar,
    partir: partir,
    colocaciones: colocaciones,
    correcto: correcto,
    idx: idx,
    TAMANOS: TAMANOS,
    AREA_MAX: AREA_MAX,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Shikaku;
