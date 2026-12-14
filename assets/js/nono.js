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
  var TAMANOS_2D = { 1: 5, 2: 8, 3: 10, 4: 12 };

  /* En 3D no se juega en un cubo, se juega en una CAJA.

     Es lo que hace el Picross 3D de verdad, y se nota al mirar sus medidas:
     Boxer 3x2x4, Teckel 7x3x4, Uvas 5x3x7, Tucan 9x4x8, Piano 7x7x6, y en la
     segunda entrega hasta 10x4x10. Muchas tienen un eje muy fino a proposito
     (Camello 5x1x5, Trebol 7x1x7, Planeador 7x7x2): son relieves, y se
     reconocen mejor que un cubo macizo del mismo volumen.

     El tope de 10 por eje tampoco es un capricho: mas alla de ahi no se
     acierta a tocar el cubo que uno quiere.

     Antes esto era un cubo de lado 3 a 6. Un cubo de lado 3 son 27 celdas y
     no cabe ninguna figura reconocible. */
  var CAJAS_3D = {
    1: { min: 4, max: 5 },
    2: { min: 5, max: 6 },
    3: { min: 6, max: 7 },
    4: { min: 7, max: 8 },
  };

  function comoCaja(c) {
    if (typeof c === 'number') return { x: c, y: c, z: c };
    return c;
  }

  function celdasDe(caja) {
    return caja.x * caja.y * caja.z;
  }

  function idx3(x, y, z, caja) {
    if (typeof caja === 'number') return (z * caja + y) * caja + x;
    return (z * caja.y + y) * caja.x + x;
  }

  function minimoCeldas(objetivo) {
    var m = (CAJAS_3D[objetivo] || CAJAS_3D[2]).min;
    return Math.round(m * m * m * 0.55);
  }

  function cajaAzar(objetivo, rng) {
    var r = CAJAS_3D[objetivo] || CAJAS_3D[2];
    function eje() {
      return r.min + Math.floor(rng.real() * (r.max - r.min + 1));
    }
    var minCeldas = minimoCeldas(objetivo);
    var c;
    // Se reparte hasta que la caja tenga cubos de sobra para el nivel.
    for (var intento = 0; intento < 12; intento++) {
      c = { x: eje(), y: eje(), z: eje() };
      // Un eje fino de vez en cuando: da relieves, como en el original.
      if (rng.real() < 0.3) {
        var cual = ['x', 'y', 'z'][Math.floor(rng.real() * 3)];
        c[cual] = Math.max(2, Math.floor(r.min / 2) + Math.floor(rng.real() * 2));
      }
      if (celdasDe(c) >= minCeldas) return c;
    }
    return { x: r.max, y: r.max, z: Math.max(2, r.min) };
  }

  /* Este modulo corre en la pagina y tambien dentro de un worker, donde no
     existe window. Pedir los datos asi funciona en los dos sitios. */
  function cuadros() {
    if (typeof Datos === 'undefined' || !Datos.figuras) return [];
    return Datos.figuras.cuadros || [];
  }

  // ------------------------------------------------------- dibujos reales ---

  /* Un nonograma de ruido es un nonograma valido y una figura que no dice
     nada. Lo que da gusto es que al terminar aparezca algo reconocible, asi
     que primero se tira de la misma biblioteca de pixeles que usa Hormigas:
     aqui solo importa la silueta, no el color. */
  function siluetas(lado) {
    var lista = cuadros();
    var out = [];
    for (var i = 0; i < lista.length; i++) {
      var filas = lista[i].filas;
      var alto = filas.length;
      var ancho = 0;
      var y, x;
      for (y = 0; y < alto; y++) ancho = Math.max(ancho, filas[y].length);
      if (ancho > lado || alto > lado) continue;

      // Centrada dentro de la rejilla del nivel.
      var dx = Math.floor((lado - ancho) / 2);
      var dy = Math.floor((lado - alto) / 2);
      var figura = new Uint8Array(lado * lado);
      var llenas = 0;
      for (y = 0; y < alto; y++) {
        for (x = 0; x < filas[y].length; x++) {
          var ch = filas[y].charAt(x);
          if (ch === '.' || ch === ' ') continue;
          figura[(y + dy) * lado + (x + dx)] = 1;
          llenas++;
        }
      }
      if (llenas < lado * 2) continue;
      out.push({ figura: figura, nombre: lista[i].nombre, id: lista[i].id });
    }
    return out;
  }

  /* Un dibujo plano, puesto en relieve dentro del cubo.

     Modelar voxeles a mano con lado 4 o 5 da figuras que no se reconocen: no
     hay sitio. Extruir una silueta si: la parte de dentro sobresale mas que
     el borde, asi que queda un relieve con volumen de verdad, y al girarlo se
     ve que es una fresa y no un ladrillo. */
  function relieve(cuadro, tope) {
    var filas = cuadro.filas;
    var alto = filas.length;
    var ancho = 0;
    var x, y, z;
    for (y = 0; y < alto; y++) ancho = Math.max(ancho, filas[y].length);
    if (ancho > tope || alto > tope) return null;

    // La caja se ajusta al dibujo, no al reves: asi salen 7x5x3 y no 8x8x8.
    var caja = { x: ancho, y: alto, z: 0 };
    var plano = new Uint8Array(ancho * alto);
    for (y = 0; y < alto; y++) {
      for (x = 0; x < filas[y].length; x++) {
        var ch = filas[y].charAt(x);
        if (ch !== '.' && ch !== ' ') plano[y * ancho + x] = 1;
      }
    }

    // Cuanto se aleja cada celda del borde de la silueta: eso marca el grosor.
    var hondura = new Int16Array(ancho * alto).fill(-1);
    var cola = [];
    for (var i = 0; i < plano.length; i++) {
      if (plano[i]) continue;
      hondura[i] = 0;
      cola.push(i);
    }
    // Si la silueta llena la rejilla entera, el borde es el borde de la caja.
    for (i = 0; i < ancho; i++) {
      var bordes = [i, (alto - 1) * ancho + i];
      for (var b = 0; b < bordes.length; b++) {
        if (hondura[bordes[b]] === -1) {
          hondura[bordes[b]] = 0;
          cola.push(bordes[b]);
        }
      }
    }
    for (i = 0; i < alto; i++) {
      var lados = [i * ancho, i * ancho + ancho - 1];
      for (var lb = 0; lb < lados.length; lb++) {
        if (hondura[lados[lb]] === -1) {
          hondura[lados[lb]] = 0;
          cola.push(lados[lb]);
        }
      }
    }
    for (var c = 0; c < cola.length; c++) {
      var idx = cola[c];
      var px = idx % ancho;
      var py = Math.floor(idx / ancho);
      var vec = [];
      if (px > 0) vec.push(idx - 1);
      if (px < ancho - 1) vec.push(idx + 1);
      if (py > 0) vec.push(idx - ancho);
      if (py < alto - 1) vec.push(idx + ancho);
      for (var v = 0; v < vec.length; v++) {
        if (hondura[vec[v]] !== -1) continue;
        hondura[vec[v]] = hondura[idx] + 1;
        cola.push(vec[v]);
      }
    }

    // El fondo sale del propio dibujo: lo gordo que es su punto mas interior.
    var maxHondura = 0;
    for (i = 0; i < plano.length; i++) {
      if (plano[i] && hondura[i] > maxHondura) maxHondura = hondura[i];
    }
    caja.z = Math.min(tope, Math.max(2, 2 * maxHondura + 1));

    var figura = new Uint8Array(celdasDe(caja));
    var llenas = 0;
    for (y = 0; y < alto; y++) {
      for (x = 0; x < ancho; x++) {
        var celda = y * ancho + x;
        if (!plano[celda]) continue;
        var grosor = Math.min(caja.z, Math.max(2, 2 * hondura[celda] + 1));
        var desde = Math.floor((caja.z - grosor) / 2);
        for (z = desde; z < desde + grosor && z < caja.z; z++) {
          figura[idx3(x, y, z, caja)] = 1;
          llenas++;
        }
      }
    }
    if (llenas < figura.length * 0.12 || llenas > figura.length * 0.82) return null;
    return { figura: figura, caja: caja, nombre: cuadro.nombre, id: cuadro.id };
  }

  /* Los modelos de volumen de verdad, escritos capa a capa en modelos.json.
     Un relieve se reconoce bien de frente, pero al girarlo sigue siendo un
     dibujo extruido. Estos no: tienen forma por los tres lados. */
  function volumenes(tope) {
    var lista = (typeof Datos !== 'undefined' && Datos.modelos && Datos.modelos.piezas) || [];
    var out = [];
    for (var i = 0; i < lista.length; i++) {
      var m = lista[i];
      var capas = m.capas;
      var caja = { x: 0, y: capas[0].length, z: capas.length };
      var z, y, x;
      for (z = 0; z < capas.length; z++) {
        for (y = 0; y < capas[z].length; y++) caja.x = Math.max(caja.x, capas[z][y].length);
      }
      if (caja.x > tope || caja.y > tope || caja.z > tope) continue;
      var figura = new Uint8Array(celdasDe(caja));
      var llenas = 0;
      for (z = 0; z < caja.z; z++) {
        for (y = 0; y < caja.y; y++) {
          var fila = capas[z][y] || '';
          for (x = 0; x < fila.length; x++) {
            var ch = fila.charAt(x);
            if (ch === '.' || ch === ' ') continue;
            figura[idx3(x, y, z, caja)] = 1;
            llenas++;
          }
        }
      }
      if (!llenas) continue;
      out.push({ figura: figura, caja: caja, nombre: m.nombre, id: m.id });
    }
    return out;
  }

  function relieves(tope) {
    var lista = cuadros();
    var out = volumenes(tope);
    for (var i = 0; i < lista.length; i++) {
      var r = relieve(lista[i], tope);
      if (r) out.push(r);
    }
    return out;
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

  function dibujar3D(caja, rng, densidad) {
    caja = comoCaja(caja);
    var total = celdasDe(caja);
    var a = new Uint8Array(total);
    var i;
    for (i = 0; i < total; i++) a[i] = rng.real() < densidad ? 1 : 0;

    var menor = Math.min(caja.x, caja.y, caja.z);
    var manos = menor <= 4 ? 1 : 2;
    for (var mano = 0; mano < manos; mano++) {
      var b = new Uint8Array(total);
      for (var x = 0; x < caja.x; x++) {
        for (var y = 0; y < caja.y; y++) {
          for (var z = 0; z < caja.z; z++) {
            var suma = 0;
            var cuenta = 0;
            for (var dx = -1; dx <= 1; dx++) {
              for (var dy = -1; dy <= 1; dy++) {
                for (var dz = -1; dz <= 1; dz++) {
                  var xx = x + dx;
                  var yy = y + dy;
                  var zz = z + dz;
                  if (xx < 0 || yy < 0 || zz < 0) continue;
                  if (xx >= caja.x || yy >= caja.y || zz >= caja.z) continue;
                  cuenta++;
                  suma += a[idx3(xx, yy, zz, caja)];
                }
              }
            }
            b[idx3(x, y, z, caja)] = suma * 2 > cuenta ? 1 : 0;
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
  function tieneForma(figura, lineas, dims, medida) {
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
    if (dims === 2) return trozos >= medida * 2;
    if (trozos < lineas.length * 0.78) return false;
    return Math.min(medida.x, medida.y, medida.z) < 4 || partidas >= 1;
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
  function lineasDe3D(caja) {
    caja = comoCaja(caja);
    var fuera = [];
    var x, y, z, linea;
    for (y = 0; y < caja.y; y++) {
      for (z = 0; z < caja.z; z++) {
        linea = [];
        for (x = 0; x < caja.x; x++) linea.push(idx3(x, y, z, caja));
        fuera.push({ celdas: linea, eje: 'x', a: y, b: z });
      }
    }
    for (x = 0; x < caja.x; x++) {
      for (z = 0; z < caja.z; z++) {
        linea = [];
        for (y = 0; y < caja.y; y++) linea.push(idx3(x, y, z, caja));
        fuera.push({ celdas: linea, eje: 'y', a: x, b: z });
      }
    }
    for (x = 0; x < caja.x; x++) {
      for (y = 0; y < caja.y; y++) {
        linea = [];
        for (z = 0; z < caja.z; z++) linea.push(idx3(x, y, z, caja));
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

  function montar(figura, lineas, dims, medida) {
    var def = {
      lado: dims === 2 ? medida : null,
      caja: dims === 2 ? null : medida,
      total: figura.length, // el motor respeta el total si ya viene puesto
      valores: [0, 1],
      grupos: [],
      pistas: [],
      nono: { dims: dims, lado: dims === 2 ? medida : null, caja: dims === 2 ? null : medida },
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
    var lado = dims === 2 ? TAMANOS_2D[objetivo] : null;
    var tope = dims === 2 ? lado : CAJAS_3D[objetivo].max;
    var lineas = dims === 2 ? lineasDe2D(lado) : null;
    var mejor = null;
    var mejorPuntos = Infinity;

    var maxIntentos = dims === 2 ? 30 : 60;
    // En 2D se prueban primero las siluetas de la biblioteca: terminar un
    // nonograma y que aparezca una fresa es la mitad de la gracia. En 3D
    // igual, con los modelos de volumen y los relieves.
    var dibujos = dims === 2 ? siluetas(lado) : relieves(tope);
    if (dims === 3) {
      // Que el nivel se note tambien en el tamano: en dificil no deberia
      // tocarte una caja de las de facil solo porque el modelo sea chico.
      // Se mide en celdas, no en el eje mas largo: lo que hace grande a un
      // puzzle es cuantos cubos tiene, y un 7x5x3 son 105, menos que un
      // 5x5x5. Antes colaba y en experto tocaban puzzles de los de facil.
      var minCeldas = minimoCeldas(objetivo);
      var grandes = dibujos.filter(function (d) {
        return celdasDe(d.caja) >= minCeldas;
      });
      if (grandes.length) dibujos = grandes;
    }
    rng.mezclar(dibujos);
    // Cara o cruz una sola vez: o este puzzle es un dibujo de la biblioteca,
    // o es una figura generada. Asi salen las dos clases de verdad.
    var deBiblioteca = dibujos.length > 0 && rng.real() < 0.5;

    for (var intento = 0; intento < maxIntentos; intento++) {
      if (mejor && limite && limite.vencido()) break;
      var sub = rng.rama('n' + intento);
      var figura;
      var nombre = null;
      var idFigura = null;
      // En 3D cada figura trae su propia caja, asi que las lineas tambien.
      var medida = lado;
      var lineasAqui = lineas;

      if (deBiblioteca && intento >= dibujos.length) break;
      if (deBiblioteca) {
        figura = dibujos[intento].figura;
        nombre = dibujos[intento].nombre;
        idFigura = dibujos[intento].id;
        if (dims === 3) {
          medida = dibujos[intento].caja;
          lineasAqui = lineasDe3D(medida);
        }
      } else {
        if (dims === 3) {
          medida = cajaAzar(objetivo, sub);
          lineasAqui = lineasDe3D(medida);
        }
        var densidad = 0.42 + sub.real() * 0.2;
        figura = dims === 2 ? dibujar2D(lado, sub, densidad) : dibujar3D(medida, sub, densidad);
        if (!figura) continue;
        // Un ladrillo macizo cumple las reglas pero no da juego.
        if (!tieneForma(figura, lineasAqui, dims, medida)) continue;
      }

      var def = montar(figura, lineasAqui, dims, medida);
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
        lado: dims === 2 ? lado : null,
        caja: dims === 2 ? null : medida,
        dims: dims,
        nombre: nombre,
        idFigura: idFigura,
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
    siluetas: siluetas,
    relieve: relieve,
    relieves: relieves,
    volumenes: volumenes,
    tieneForma: tieneForma,
    comoCaja: comoCaja,
    celdasDe: celdasDe,
    cajaAzar: cajaAzar,
    TAMANOS_2D: TAMANOS_2D,
    CAJAS_3D: CAJAS_3D,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Nono;
