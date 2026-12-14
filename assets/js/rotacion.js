/* Figuras de cubos y las veinticuatro formas de girarlas.

   Es la maquinaria del juego de rotacion mental: generar una figura de
   cubos pegados, girarla, reflejarla y saber si dos figuras son la misma.

   Lo unico fino aqui es como se compara. Dos listas de coordenadas pueden
   describir la misma figura y no parecerse en nada, asi que de cada figura
   se saca una FORMA CANONICA: se prueban los veinticuatro giros, cada uno
   se pega a la esquina y se ordena, y se guarda el texto mas pequeno de los
   veinticuatro. Dos figuras son la misma si su forma canonica coincide.

   Veinticuatro son los giros de un cubo que no lo deforman. La reflexion no
   esta entre ellos: una figura y su reflejo pueden ser distintas por mucho
   que se giren, y de ahi sale el senuelo mas dificil del juego. */
var Rotacion = (function () {
  'use strict';

  /* Los 24 giros, como funciones sobre un punto. Salen de componer un cuarto
     de vuelta en Z (cuatro posiciones) con las seis caras que pueden mirar
     hacia arriba. */
  var GIROS = (function () {
    var caras = [
      function (p) { return [p[0], p[1], p[2]]; },
      function (p) { return [p[0], -p[1], -p[2]]; },
      function (p) { return [p[0], -p[2], p[1]]; },
      function (p) { return [p[0], p[2], -p[1]]; },
      function (p) { return [-p[2], p[1], p[0]]; },
      function (p) { return [p[2], p[1], -p[0]]; },
    ];
    var vueltas = [
      function (p) { return [p[0], p[1], p[2]]; },
      function (p) { return [-p[1], p[0], p[2]]; },
      function (p) { return [-p[0], -p[1], p[2]]; },
      function (p) { return [p[1], -p[0], p[2]]; },
    ];
    var fuera = [];
    for (var c = 0; c < caras.length; c++) {
      for (var v = 0; v < vueltas.length; v++) {
        (function (cara, vuelta) {
          fuera.push(function (p) {
            return vuelta(cara(p));
          });
        })(caras[c], vueltas[v]);
      }
    }
    return fuera;
  })();

  function girar(figura, n) {
    var g = GIROS[((n % GIROS.length) + GIROS.length) % GIROS.length];
    var fuera = [];
    for (var i = 0; i < figura.length; i++) fuera.push(g(figura[i]));
    return pegar(fuera);
  }

  function reflejar(figura) {
    var fuera = [];
    for (var i = 0; i < figura.length; i++) {
      fuera.push([-figura[i][0], figura[i][1], figura[i][2]]);
    }
    return pegar(fuera);
  }

  /* Mueve la figura a la esquina, para que comparar no dependa de donde
     estaba flotando. */
  function pegar(figura) {
    var mx = Infinity;
    var my = Infinity;
    var mz = Infinity;
    var i;
    for (i = 0; i < figura.length; i++) {
      mx = Math.min(mx, figura[i][0]);
      my = Math.min(my, figura[i][1]);
      mz = Math.min(mz, figura[i][2]);
    }
    var fuera = [];
    for (i = 0; i < figura.length; i++) {
      fuera.push([figura[i][0] - mx, figura[i][1] - my, figura[i][2] - mz]);
    }
    return fuera;
  }

  function texto(figura) {
    var lista = [];
    for (var i = 0; i < figura.length; i++) lista.push(figura[i].join(','));
    lista.sort();
    return lista.join(' ');
  }

  function canonica(figura) {
    var mejor = null;
    for (var n = 0; n < GIROS.length; n++) {
      var t = texto(girar(figura, n));
      if (mejor === null || t < mejor) mejor = t;
    }
    return mejor;
  }

  function iguales(a, b) {
    return canonica(a) === canonica(b);
  }

  /* Una figura de n cubos pegados, creciendo desde el origen. Se prefieren
     los cubos que ya tienen vecinos pocos: asi sale una figura con brazos,
     que es la que obliga a girar de verdad. Un bloque macizo se reconoce
     sin pensar. */
  function figura(n, rng) {
    var puestos = [[0, 0, 0]];
    var dentro = Object.create(null);
    dentro['0,0,0'] = 1;

    while (puestos.length < n) {
      var opciones = [];
      for (var i = 0; i < puestos.length; i++) {
        var p = puestos[i];
        var vecinos = [
          [p[0] + 1, p[1], p[2]], [p[0] - 1, p[1], p[2]],
          [p[0], p[1] + 1, p[2]], [p[0], p[1] - 1, p[2]],
          [p[0], p[1], p[2] + 1], [p[0], p[1], p[2] - 1],
        ];
        for (var v = 0; v < vecinos.length; v++) {
          var k = vecinos[v].join(',');
          if (dentro[k]) continue;
          opciones.push({ p: vecinos[v], k: k, pegado: contarVecinos(vecinos[v], dentro) });
        }
      }
      if (!opciones.length) break;
      // Menos pegado es mejor: da brazos en vez de un ladrillo.
      opciones.sort(function (a, b) {
        return a.pegado - b.pegado;
      });
      var corte = Math.max(1, Math.ceil(opciones.length * 0.45));
      var elegido = opciones[Math.floor(rng.real() * corte)];
      dentro[elegido.k] = 1;
      puestos.push(elegido.p);
    }
    return pegar(puestos);
  }

  function contarVecinos(p, dentro) {
    var vecinos = [
      [p[0] + 1, p[1], p[2]], [p[0] - 1, p[1], p[2]],
      [p[0], p[1] + 1, p[2]], [p[0], p[1] - 1, p[2]],
      [p[0], p[1], p[2] + 1], [p[0], p[1], p[2] - 1],
    ];
    var n = 0;
    for (var i = 0; i < vecinos.length; i++) if (dentro[vecinos[i].join(',')]) n++;
    return n;
  }

  /* Cambia un cubo de sitio. Sirve de senuelo facil: se ve que es otra
     figura en cuanto la cuentas. Devuelve null si no logra cambiarla. */
  function mover(fig, rng) {
    for (var intento = 0; intento < 40; intento++) {
      var copia = [];
      for (var i = 0; i < fig.length; i++) copia.push(fig[i].slice());
      var quita = Math.floor(rng.real() * copia.length);
      copia.splice(quita, 1);
      if (!conexa(copia)) continue;
      var dentro = Object.create(null);
      for (i = 0; i < copia.length; i++) dentro[copia[i].join(',')] = 1;
      var huecos = [];
      for (i = 0; i < copia.length; i++) {
        var p = copia[i];
        var vecinos = [
          [p[0] + 1, p[1], p[2]], [p[0] - 1, p[1], p[2]],
          [p[0], p[1] + 1, p[2]], [p[0], p[1] - 1, p[2]],
          [p[0], p[1], p[2] + 1], [p[0], p[1], p[2] - 1],
        ];
        for (var v = 0; v < vecinos.length; v++) {
          if (!dentro[vecinos[v].join(',')]) huecos.push(vecinos[v]);
        }
      }
      if (!huecos.length) continue;
      copia.push(huecos[Math.floor(rng.real() * huecos.length)]);
      var nueva = pegar(copia);
      if (!iguales(nueva, fig)) return nueva;
    }
    return null;
  }

  function conexa(fig) {
    if (!fig.length) return false;
    var dentro = Object.create(null);
    for (var i = 0; i < fig.length; i++) dentro[fig[i].join(',')] = 1;
    var cola = [fig[0]];
    var vistos = Object.create(null);
    vistos[fig[0].join(',')] = 1;
    var n = 1;
    while (cola.length) {
      var p = cola.pop();
      var vecinos = [
        [p[0] + 1, p[1], p[2]], [p[0] - 1, p[1], p[2]],
        [p[0], p[1] + 1, p[2]], [p[0], p[1] - 1, p[2]],
        [p[0], p[1], p[2] + 1], [p[0], p[1], p[2] - 1],
      ];
      for (var v = 0; v < vecinos.length; v++) {
        var k = vecinos[v].join(',');
        if (!dentro[k] || vistos[k]) continue;
        vistos[k] = 1;
        n++;
        cola.push(vecinos[v]);
      }
    }
    return n === fig.length;
  }

  /* Una ronda: la figura de referencia, las opciones y cual es la buena.
     conEspejo manda el senuelo dificil, el reflejo. */
  function ronda(n, opciones, conEspejo, rng) {
    var base = figura(n, rng);
    var buena = girar(base, 1 + Math.floor(rng.real() * 23));
    var lista = [{ fig: buena, bien: true }];
    var vistas = [canonica(buena)];

    var vueltas = 0;
    while (lista.length < opciones && vueltas < 60) {
      vueltas++;
      var cand = null;
      if (conEspejo && lista.length === 1) {
        cand = reflejar(base);
        // Una figura simetrica es su propio reflejo: entonces no vale.
        if (iguales(cand, base)) cand = null;
      }
      if (!cand) cand = mover(base, rng);
      if (!cand) continue;
      cand = girar(cand, Math.floor(rng.real() * 24));
      var c = canonica(cand);
      if (vistas.indexOf(c) >= 0) continue;
      vistas.push(c);
      lista.push({ fig: cand, bien: false });
    }

    // Baraja, para que la buena no caiga siempre en el mismo sitio.
    for (var i = lista.length - 1; i > 0; i--) {
      var j = Math.floor(rng.real() * (i + 1));
      var t = lista[i];
      lista[i] = lista[j];
      lista[j] = t;
    }
    var correcta = 0;
    for (i = 0; i < lista.length; i++) if (lista[i].bien) correcta = i;
    return { base: base, opciones: lista, correcta: correcta };
  }

  return {
    GIROS: GIROS,
    girar: girar,
    reflejar: reflejar,
    pegar: pegar,
    canonica: canonica,
    iguales: iguales,
    figura: figura,
    mover: mover,
    conexa: conexa,
    ronda: ronda,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Rotacion;
