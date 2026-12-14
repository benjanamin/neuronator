/* Nonograma (picross) en 2D y en 3D.

   Los dos juegos son lo mismo visto con mas o menos ejes: una rejilla de
   celdas que solo pueden estar llenas o vacias, y una pista por cada linea.
   Cambia lo que dice la pista:

     2D  los largos de los trozos llenos, en orden: 3 1 2
     3D  cuantas celdas llenas, y en cuantos trozos (uno, dos, o tres o mas)

   La garantia es la de siempre, por los mismos tres pasos:
     1. Se dibuja una figura cualquiera. Siempre existe.
     2. Las pistas se calculan DE esa figura, asi que esa figura las cumple:
        hay al menos una solucion.
     3. Se parte del tablero con todo destapado, que es unico, y se van
        tapando celdas mientras la unicidad aguante.
   De ahi sale "exactamente una", siempre. */
var Nono = (function () {
  'use strict';

  var VACIA = -1;

  // Tamano por nivel. Aqui la dificultad la marcan el tamano y si basta con
  // la tecnica mas simple, no una escalera de tecnicas como en sudoku.
  var TAMANOS_2D = { 1: 5, 2: 10, 3: 15, 4: 15 };
  var TAMANOS_3D = { 1: 3, 2: 4, 3: 5, 4: 6 };

  function idx3(x, y, z, lado) {
    return (z * lado + y) * lado + x;
  }

  // ------------------------------------------------------------- figura ---

  /* Ruido suavizado. El ruido puro da figuras feas y nonogramas que obligan a
     adivinar; pasarle dos manos de "manda la mayoria del vecindario" deja
     manchas con forma, que es lo que hace que la figura se reconozca y que
     las pistas salgan largas y utiles. */
  function dibujar2D(lado, rng, densidad) {
    var total = lado * lado;
    var a = new Uint8Array(total);
    var i;
    for (i = 0; i < total; i++) a[i] = rng.real() < densidad ? 1 : 0;

    var manos = lado <= 6 ? 1 : 2;
    for (var mano = 0; mano < manos; mano++) {
      var b = new Uint8Array(total);
      for (var r = 0; r < lado; r++) {
        for (var c = 0; c < lado; c++) {
          var suma = 0;
          var cuenta = 0;
          for (var dr = -1; dr <= 1; dr++) {
            for (var dc = -1; dc <= 1; dc++) {
              var rr = r + dr;
              var cc = c + dc;
              if (rr < 0 || cc < 0 || rr >= lado || cc >= lado) continue;
              cuenta++;
              suma += a[rr * lado + cc];
            }
          }
          b[r * lado + c] = suma * 2 > cuenta ? 1 : 0;
        }
      }
      a = b;
    }
    return bastanteLlena(a, 0.2, 0.8) ? a : null;
  }

  function dibujar3D(lado, rng, densidad) {
    var total = lado * lado * lado;
    var a = new Uint8Array(total);
    var i;
    for (i = 0; i < total; i++) a[i] = rng.real() < densidad ? 1 : 0;

    var manos = lado <= 4 ? 1 : 2;
    for (var mano = 0; mano < manos; mano++) {
      var b = new Uint8Array(total);
      for (var x = 0; x < lado; x++) {
        for (var y = 0; y < lado; y++) {
          for (var z = 0; z < lado; z++) {
            var suma = 0;
            var cuenta = 0;
            for (var dx = -1; dx <= 1; dx++) {
              for (var dy = -1; dy <= 1; dy++) {
                for (var dz = -1; dz <= 1; dz++) {
                  var xx = x + dx;
                  var yy = y + dy;
                  var zz = z + dz;
                  if (xx < 0 || yy < 0 || zz < 0) continue;
                  if (xx >= lado || yy >= lado || zz >= lado) continue;
                  cuenta++;
                  suma += a[idx3(xx, yy, zz, lado)];
                }
              }
            }
            b[idx3(x, y, z, lado)] = suma * 2 > cuenta ? 1 : 0;
          }
        }
      }
      a = b;
    }
    return bastanteLlena(a, 0.25, 0.75) ? a : null;
  }

  function bastanteLlena(a, min, max) {
    var llenas = 0;
    for (var i = 0; i < a.length; i++) llenas += a[i];
    return llenas >= a.length * min && llenas <= a.length * max;
  }

  /* Mide si la figura da juego. Pocos trozos por linea significa un ladrillo
     rectangular: cumple las reglas, pero se resuelve sin pensar.

     En 3D se pide ademas alguna linea partida en dos o mas trozos, que es lo
     que hace aparecer las pistas con circulo. Con lado 3 no se exige, porque
     en tres celdas un trozo partido casi no cabe. */
  function tieneForma(figura, lineas, dims, lado) {
    var trozos = 0;
    var partidas = 0;
    for (var i = 0; i < lineas.length; i++) {
      var g = Motor.gruposDeLinea(
        lineas[i].celdas.map(function (c) {
          return figura[c];
        })
      );
      trozos += g.length;
      if (g.length >= 2) partidas++;
    }
    if (dims === 2) return trozos >= lado * 2;
    if (trozos < lineas.length * 0.78) return false;
    return lado < 4 || partidas >= 1;
  }

  // -------------------------------------------------------------- lineas ---

  function lineasDe2D(lado) {
    var fuera = [];
    var r, c, linea;
    for (r = 0; r < lado; r++) {
      linea = [];
      for (c = 0; c < lado; c++) linea.push(r * lado + c);
      fuera.push({ celdas: linea, eje: 'fila', a: r });
    }
    for (c = 0; c < lado; c++) {
      linea = [];
      for (r = 0; r < lado; r++) linea.push(r * lado + c);
      fuera.push({ celdas: linea, eje: 'columna', a: c });
    }
    return fuera;
  }

  /* Las 3 * lado * lado lineas de un cubo, una por cada eje. */
  function lineasDe3D(lado) {
    var fuera = [];
    var x, y, z, linea;
    for (y = 0; y < lado; y++) {
      for (z = 0; z < lado; z++) {
        linea = [];
        for (x = 0; x < lado; x++) linea.push(idx3(x, y, z, lado));
        fuera.push({ celdas: linea, eje: 'x', a: y, b: z });
      }
    }
    for (x = 0; x < lado; x++) {
      for (z = 0; z < lado; z++) {
        linea = [];
        for (y = 0; y < lado; y++) linea.push(idx3(x, y, z, lado));
        fuera.push({ celdas: linea, eje: 'y', a: x, b: z });
      }
    }
    for (x = 0; x < lado; x++) {
      for (y = 0; y < lado; y++) {
        linea = [];
        for (z = 0; z < lado; z++) linea.push(idx3(x, y, z, lado));
        fuera.push({ celdas: linea, eje: 'z', a: x, b: y });
      }
    }
    return fuera;
  }

  function runsDe(figura, celdas) {
    var patron = [];
    for (var i = 0; i < celdas.length; i++) patron.push(figura[celdas[i]]);
    return Motor.gruposDeLinea(patron);
  }

  // ---------------------------------------------------------- definicion ---

  function montar(figura, lineas, dims, lado) {
    var def = {
      lado: lado,
      total: figura.length, // el motor respeta el total si ya viene puesto
      valores: [0, 1],
      grupos: [],
      pistas: [],
      nono: { dims: dims, lado: lado },
    };

    for (var i = 0; i < lineas.length; i++) {
      var l = lineas[i];
      var runs = runsDe(figura, l.celdas);
      if (dims === 2) {
        def.pistas.push({ celdas: l.celdas, runs: runs, eje: l.eje, a: l.a });
      } else {
        var n = 0;
        for (var k = 0; k < runs.length; k++) n += runs[k];
        def.pistas.push({
          celdas: l.celdas,
          n: n,
          grupos: Math.min(3, runs.length),
          eje: l.eje,
          a: l.a,
          b: l.b,
        });
      }
    }
    Motor.preparar(def);
    return def;
  }

  function comoCeldas(figura) {
    var a = new Int8Array(figura.length);
    for (var i = 0; i < figura.length; i++) a[i] = figura[i];
    return a;
  }

  /* Destapa celdas donde el solver se atasca, hasta que la logica basta.
     En el peor caso las destapa todas, asi que no puede fallar. */
  function destaparHastaQueSalga(def, solucion, dadas, rng) {
    var r = Motor.resolverLogico(def, dadas, 3);
    var vueltas = 0;
    while (!r.resuelto && vueltas < def.total) {
      vueltas++;
      var atascadas = [];
      var i;
      for (i = 0; i < def.total; i++) {
        if (dadas[i] === VACIA && (!r.fijo || r.fijo[i] === VACIA)) atascadas.push(i);
      }
      if (!atascadas.length) {
        for (i = 0; i < def.total; i++) if (dadas[i] === VACIA) atascadas.push(i);
      }
      if (!atascadas.length) break;
      var c = rng.elegir(atascadas);
      dadas[c] = solucion[c];
      r = Motor.resolverLogico(def, dadas, 3);
    }
    return r;
  }

  // ---------------------------------------------------------- generacion ---

  /* Menos celdas destapadas es mejor siempre. Despues, que el nivel encaje:
     en experto se busca uno que obligue a probar, en el resto uno que no. */
  function puntua(cand, objetivo) {
    var castigo = cand.reveladas * 10;
    if (objetivo === 4) castigo += cand.necesitaSuponer ? 0 : 5;
    else castigo += cand.necesitaSuponer ? 50 : 0;
    return castigo;
  }

  function generico(dims, nivel, rng, limite) {
    var objetivo = Variantes.nivelNumero(nivel);
    var lado = dims === 2 ? TAMANOS_2D[objetivo] : TAMANOS_3D[objetivo];
    var lineas = dims === 2 ? lineasDe2D(lado) : lineasDe3D(lado);
    var mejor = null;
    var mejorPuntos = Infinity;

    var maxIntentos = dims === 2 ? 30 : 60;
    for (var intento = 0; intento < maxIntentos; intento++) {
      if (mejor && limite && limite.vencido()) break;
      var sub = rng.rama('n' + intento);
      var densidad = 0.42 + sub.real() * 0.2;
      var figura = dims === 2 ? dibujar2D(lado, sub, densidad) : dibujar3D(lado, sub, densidad);
      if (!figura) continue;
      // Un ladrillo macizo cumple las reglas pero no da juego.
      if (!tieneForma(figura, lineas, dims, lado)) continue;

      var def = montar(figura, lineas, dims, lado);
      var solucion = comoCeldas(figura);
      var dadas = new Int8Array(def.total).fill(VACIA);

      // Lo normal es que las pistas solas basten. Si no, se destapan las
      // celdas justas, igual que en kakuro.
      if (Motor.contar(def, dadas, 2) !== 1) {
        dadas = Motor.quitarPistas(def, solucion, sub, { minimoDadas: 0 });
      }

      var r = Motor.resolverLogico(def, dadas, 3);
      var necesitaSuponer = !r.resuelto;
      if (necesitaSuponer && objetivo < 4) {
        r = destaparHastaQueSalga(def, solucion, dadas, sub);
        necesitaSuponer = false;
      }

      var reveladas = 0;
      for (var z = 0; z < def.total; z++) if (dadas[z] !== VACIA) reveladas++;

      var cand = {
        juego: dims === 2 ? 'nonograma' : 'picross3d',
        def: def,
        dadas: dadas,
        solucion: solucion,
        nivelReal: objetivo,
        porTamano: true,
        reveladas: reveladas,
        necesitaSuponer: necesitaSuponer,
        tecnicas: r.tecnicas || [],
        semilla: rng.semilla,
        lado: lado,
        dims: dims,
      };

      var puntos = puntua(cand, objetivo);
      if (puntos < mejorPuntos) {
        mejorPuntos = puntos;
        mejor = cand;
      }
      if (puntos === 0) return mejor;
    }
    return mejor;
  }

  function relojLimite(ms) {
    var fin = Date.now() + (ms || 15000);
    return {
      vencido: function () {
        return Date.now() > fin;
      },
    };
  }

  /* Igual que Variantes.crear: no devuelve null. */
  function crear(juego, nivel, semilla, ms) {
    var dims = juego === 'picross3d' ? 3 : 2;
    var limite = relojLimite(ms);
    var p = null;
    for (var vuelta = 0; vuelta < 6 && !p; vuelta++) {
      var usada = vuelta === 0 ? semilla : String(semilla) + ':r' + vuelta;
      p = generico(dims, nivel, Rng.crear(usada), vuelta === 0 ? limite : null);
      if (p) p.semilla = String(usada);
    }
    if (!p) return null;
    p.nivelPedido = Variantes.nivelNumero(nivel);
    p.nivel = Variantes.nivelNombre(p.nivelReal);
    p.catalogo = Catalogo.rejillas[p.juego];
    return p;
  }

  return {
    crear: crear,
    idx3: idx3,
    lineasDe2D: lineasDe2D,
    lineasDe3D: lineasDe3D,
    dibujar2D: dibujar2D,
    dibujar3D: dibujar3D,
    montar: montar,
    comoCeldas: comoCeldas,
    tieneForma: tieneForma,
    TAMANOS_2D: TAMANOS_2D,
    TAMANOS_3D: TAMANOS_3D,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Nono;
