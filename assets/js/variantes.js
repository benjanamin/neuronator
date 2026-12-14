/* Cada juego arma su definicion y genera un puzzle aleatorio.
   Todo sale de una semilla, asi que la misma semilla da la misma partida.
   Ningun puzzle se devuelve sin antes probar que tiene solucion unica. */
var Variantes = (function () {
  'use strict';

  var VACIA = -1;

  var CATALOGO = Catalogo.rejillas;

  var NIVELES = ['facil', 'medio', 'dificil', 'experto'];

  function nivelNumero(nombre) {
    var i = NIVELES.indexOf(nombre);
    return i < 0 ? 1 : i + 1;
  }

  function nivelNombre(numero) {
    return NIVELES[Math.max(1, Math.min(4, numero)) - 1];
  }

  // ------------------------------------------------------ rejillas base ---

  function filasYColumnas(lado) {
    var filas = [];
    var columnas = [];
    for (var r = 0; r < lado; r++) {
      var f = [];
      var c = [];
      for (var x = 0; x < lado; x++) {
        f.push(r * lado + x);
        c.push(x * lado + r);
      }
      filas.push(f);
      columnas.push(c);
    }
    return { filas: filas, columnas: columnas };
  }

  /* Sudoku 9x9: filas, columnas y bloques de 3x3. */
  function defSudoku() {
    var fc = filasYColumnas(9);
    var cajas = [];
    for (var br = 0; br < 3; br++) {
      for (var bc = 0; bc < 3; bc++) {
        var caja = [];
        for (var r = 0; r < 3; r++) {
          for (var c = 0; c < 3; c++) {
            caja.push((br * 3 + r) * 9 + (bc * 3 + c));
          }
        }
        cajas.push(caja);
      }
    }
    return {
      lado: 9,
      valores: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      filas: fc.filas,
      columnas: fc.columnas,
      cajas: cajas,
      grupos: fc.filas.concat(fc.columnas, cajas),
      caja: { alto: 3, ancho: 3 },
    };
  }

  /* Cuadrado latino sin bloques, para KenKen. */
  function defLatino(lado) {
    var fc = filasYColumnas(lado);
    var valores = [];
    for (var v = 1; v <= lado; v++) valores.push(v);
    return {
      lado: lado,
      valores: valores,
      filas: fc.filas,
      columnas: fc.columnas,
      grupos: fc.filas.concat(fc.columnas),
    };
  }

  // -------------------------------------------------------- utilidades ---

  function vecinosOrto(i, lado, bloqueadas) {
    var r = Math.floor(i / lado);
    var c = i % lado;
    var out = [];
    if (r > 0) out.push(i - lado);
    if (r < lado - 1) out.push(i + lado);
    if (c > 0) out.push(i - 1);
    if (c < lado - 1) out.push(i + 1);
    if (bloqueadas) {
      out = out.filter(function (j) {
        return !bloqueadas[j];
      });
    }
    return out;
  }

  function nuevasDadas(total) {
    var a = new Int8Array(total);
    a.fill(VACIA);
    return a;
  }

  /* Anade una pista al azar hasta que el nivel pedido baste para resolverlo.
     Asi ningun puzzle por debajo de experto obliga a adivinar. */
  function subirPistas(def, solucion, dadas, objetivo, rng) {
    var tope = objetivo >= 4 ? 3 : objetivo;
    var r = Motor.resolverLogico(def, dadas, tope);
    var intentos = 0;
    while (!r.resuelto && intentos < def.total) {
      intentos++;
      // Se devuelve una pista justo donde el solver se atasco. Es el empujon
      // mas pequeno posible, asi el puzzle no se vuelve trivial de golpe.
      var atascadas = [];
      var libres = [];
      for (var i = 0; i < def.total; i++) {
        if (def.bloqueadas[i] || dadas[i] !== VACIA) continue;
        libres.push(i);
        if (r.fijo && r.fijo[i] === VACIA) atascadas.push(i);
      }
      var donde = atascadas.length ? atascadas : libres;
      if (!donde.length) break;
      var c = rng.elegir(donde);
      dadas[c] = solucion[c];
      r = Motor.resolverLogico(def, dadas, tope);
    }
    return r;
  }

  // ------------------------------------------------------ sudoku y afines ---

  /* Mide el nivel de verdad: la tecnica mas alta que hace falta, probando
     siempre primero las mas simples. Nivel 4 significa ensayo y error. */
  function medirNivel(def, dadas) {
    var r = Motor.resolverLogico(def, dadas, 3);
    return { nivel: r.resuelto ? r.nivel : 4, tecnicas: r.tecnicas, resuelto: r.resuelto };
  }

  /* Estrategia de punteria, igual para todas las rejillas con pistas:

     1. Se quita todo lo que se pueda sin perder la unicidad. Eso da el puzzle
        mas dificil posible sobre esa solucion.
     2. Para experto basta con que no se resuelva por tecnica: queda asi.
     3. Para el resto se devuelven pistas de una en una, y se para en la
        primera que lo hace resoluble dentro del nivel pedido. Una pista menos
        no bastaba, asi que el puzzle exige de verdad ese nivel.
     4. Se mide el nivel real y, si no coincide, se prueba otra semilla. */
  function generaConPistas(def, solucion, objetivo, rng) {
    var dadas = Motor.quitarPistas(def, solucion, rng, { minimoDadas: 0 });
    if (objetivo >= 4) return { dadas: dadas, medida: medirNivel(def, dadas) };
    var r = subirPistas(def, solucion, dadas, objetivo, rng);
    if (!r.resuelto) return null;
    return { dadas: dadas, medida: medirNivel(def, dadas) };
  }

  function generaSudoku(juego, nivel, rng, limite) {
    var objetivo = nivelNumero(nivel);
    var mejor = null;
    // Cada intento de killer cuesta mucho mas que uno de sudoku normal,
    // porque comprobar la unicidad con jaulas es caro. Se prueba menos veces
    // y se acepta el mas cercano, que se etiqueta con el nivel que midio.
    var maxIntentos = juego === 'killer' ? 10 : 40;

    for (var intento = 0; intento < maxIntentos; intento++) {
      if (limite && limite.vencido()) break;
      var sub = rng.rama('s' + intento);
      var base = defSudoku();
      Motor.preparar(base);
      var solucion = Motor.rellenar(base, sub);
      if (!solucion) continue;

      var def = defSudoku();
      if (juego === 'killer') {
        def.jaulas = armarJaulasKiller(def, solucion, sub).jaulas;
      } else if (juego === 'termo') {
        def.termos = armarTermos(def, solucion, sub);
      } else if (juego === 'desigualdad') {
        def.menores = armarMenores(def, solucion, sub, objetivo);
      }
      Motor.preparar(def);

      var res = generaConPistas(def, solucion, objetivo, sub);
      if (!res) continue;

      var cand = {
        juego: juego,
        def: def,
        dadas: res.dadas,
        solucion: solucion,
        nivelReal: res.medida.nivel,
        tecnicas: res.medida.tecnicas,
        semilla: rng.semilla,
      };
      if (cand.nivelReal === objetivo) return cand;
      if (!mejor || Math.abs(cand.nivelReal - objetivo) < Math.abs(mejor.nivelReal - objetivo)) {
        mejor = cand;
      }
    }
    return mejor;
  }

  /* Particiona la rejilla en jaulas conectadas sin digito repetido dentro. */
  function armarJaulasKiller(def, solucion, rng) {
    var total = 81;
    var deQuien = new Int32Array(total).fill(-1);
    var jaulas = [];
    var orden = [];
    for (var i = 0; i < total; i++) orden.push(i);
    rng.mezclar(orden);

    for (var x = 0; x < orden.length; x++) {
      var semillaCelda = orden[x];
      if (deQuien[semillaCelda] >= 0) continue;
      var objetivoTam = rng.entre(2, 5);
      var celdas = [semillaCelda];
      var usados = {};
      usados[solucion[semillaCelda]] = 1;
      deQuien[semillaCelda] = jaulas.length;

      while (celdas.length < objetivoTam) {
        var opciones = [];
        for (var c = 0; c < celdas.length; c++) {
          var vec = vecinosOrto(celdas[c], 9, null);
          for (var v = 0; v < vec.length; v++) {
            if (deQuien[vec[v]] < 0 && !usados[solucion[vec[v]]]) opciones.push(vec[v]);
          }
        }
        if (!opciones.length) break;
        var elegido = rng.elegir(opciones);
        celdas.push(elegido);
        usados[solucion[elegido]] = 1;
        deQuien[elegido] = jaulas.length;
      }
      jaulas.push({ celdas: celdas });
    }

    // Las jaulas de una sola celda regalan el digito: se funden con una vecina.
    for (var j = 0; j < jaulas.length; j++) {
      if (jaulas[j].celdas.length !== 1) continue;
      var sola = jaulas[j].celdas[0];
      var vecinas = vecinosOrto(sola, 9, null);
      rng.mezclar(vecinas);
      for (var k = 0; k < vecinas.length; k++) {
        var otra = jaulas[deQuien[vecinas[k]]];
        if (!otra || otra === jaulas[j] || otra.celdas.length >= 6) continue;
        var choca = false;
        for (var m = 0; m < otra.celdas.length; m++) {
          if (solucion[otra.celdas[m]] === solucion[sola]) choca = true;
        }
        if (choca) continue;
        otra.celdas.push(sola);
        deQuien[sola] = jaulas.indexOf(otra);
        jaulas[j].celdas = [];
        break;
      }
    }
    jaulas = jaulas.filter(function (ja) {
      return ja.celdas.length > 0;
    });

    for (var z = 0; z < jaulas.length; z++) {
      var suma = 0;
      for (var w = 0; w < jaulas[z].celdas.length; w++) {
        suma += def.valores[solucion[jaulas[z].celdas[w]]];
      }
      jaulas[z].op = '+';
      jaulas[z].valor = suma;
      jaulas[z].sinRepetir = true;
    }
    return { jaulas: jaulas };
  }

  /* Termometros: caminos donde el valor crece en cada paso. */
  function armarTermos(def, solucion, rng) {
    var usadas = {};
    var termos = [];
    var intentos = 0;
    var cuantos = rng.entre(7, 10);

    while (termos.length < cuantos && intentos < 300) {
      intentos++;
      var inicio = rng.entero(81);
      if (usadas[inicio]) continue;
      var camino = [inicio];
      var marca = {};
      marca[inicio] = 1;
      var largoObjetivo = rng.entre(3, 5);

      while (camino.length < largoObjetivo) {
        var actual = camino[camino.length - 1];
        var vec = vecinosOrto(actual, 9, null);
        var validos = vec.filter(function (n) {
          return !usadas[n] && !marca[n] && solucion[n] > solucion[actual];
        });
        if (!validos.length) break;
        var sig = rng.elegir(validos);
        camino.push(sig);
        marca[sig] = 1;
      }
      if (camino.length < 3) continue;
      for (var i = 0; i < camino.length; i++) usadas[camino[i]] = 1;
      termos.push(camino);
    }
    return termos;
  }

  /* Signos mayor/menor entre celdas vecinas. */
  function armarMenores(def, solucion, rng, objetivo) {
    var densidad = objetivo <= 2 ? 0.55 : 0.35;
    var menores = [];
    for (var r = 0; r < 9; r++) {
      for (var c = 0; c < 9; c++) {
        var i = r * 9 + c;
        if (c < 8 && rng.real() < densidad) {
          var d = i + 1;
          menores.push(solucion[i] < solucion[d] ? [i, d] : [d, i]);
        }
        if (r < 8 && rng.real() < densidad) {
          var b = i + 9;
          menores.push(solucion[i] < solucion[b] ? [i, b] : [b, i]);
        }
      }
    }
    return menores;
  }

  // ---------------------------------------------------------- kenken ---

  var LADO_KENKEN = { 1: 4, 2: 5, 3: 6, 4: 7 };

  function generaKenken(nivel, rng, limite) {
    var objetivo = nivelNumero(nivel);
    var lado = LADO_KENKEN[objetivo];

    for (var intento = 0; intento < 20; intento++) {
      if (limite && limite.vencido()) break;
      var sub = rng.rama('kk' + intento);
      var base = defLatino(lado);
      Motor.preparar(base);
      var solucion = Motor.rellenar(base, sub);
      if (!solucion) continue;

      var def = defLatino(lado);
      def.jaulas = armarJaulasKenken(def, solucion, sub, objetivo);
      Motor.preparar(def);

      var vacio = nuevasDadas(def.total);
      if (Motor.contar(def, vacio, 2) !== 1) continue;

      var r = Motor.resolverLogico(def, vacio, 3);
      if (!r.resuelto) continue;

      return {
        juego: 'kenken',
        def: def,
        dadas: vacio,
        solucion: solucion,
        // En KenKen la dificultad la marca el tamano de la rejilla y el de las
        // jaulas, no la escalera de tecnicas de sudoku.
        nivelReal: objetivo,
        porTamano: true,
        tecnicas: r.tecnicas,
        semilla: rng.semilla,
      };
    }
    return null;
  }

  function armarJaulasKenken(def, solucion, rng, objetivo) {
    var lado = def.lado;
    var total = lado * lado;
    var deQuien = new Int32Array(total).fill(-1);
    var jaulas = [];
    var orden = [];
    for (var i = 0; i < total; i++) orden.push(i);
    rng.mezclar(orden);
    var maxTam = objetivo <= 2 ? 3 : 4;

    for (var x = 0; x < orden.length; x++) {
      if (deQuien[orden[x]] >= 0) continue;
      var celdas = [orden[x]];
      deQuien[orden[x]] = jaulas.length;
      var objetivoTam = rng.entre(2, maxTam);
      while (celdas.length < objetivoTam) {
        var opciones = [];
        for (var c = 0; c < celdas.length; c++) {
          var vec = vecinosOrto(celdas[c], lado, null);
          for (var v = 0; v < vec.length; v++) {
            if (deQuien[vec[v]] < 0) opciones.push(vec[v]);
          }
        }
        if (!opciones.length) break;
        var elegido = rng.elegir(opciones);
        celdas.push(elegido);
        deQuien[elegido] = jaulas.length;
      }
      jaulas.push({ celdas: celdas });
    }

    for (var j = 0; j < jaulas.length; j++) {
      var ja = jaulas[j];
      var vals = ja.celdas.map(function (c) {
        return def.valores[solucion[c]];
      });
      ja.sinRepetir = false;

      if (vals.length === 1) {
        ja.op = '=';
        ja.valor = vals[0];
        continue;
      }
      if (vals.length === 2) {
        var a = Math.max(vals[0], vals[1]);
        var b = Math.min(vals[0], vals[1]);
        var posibles = [
          { op: '-', valor: a - b },
          { op: '+', valor: a + b },
        ];
        if (a % b === 0) posibles.push({ op: '/', valor: a / b });
        posibles.push({ op: 'x', valor: a * b });
        var elegida = rng.elegir(posibles);
        ja.op = elegida.op;
        ja.valor = elegida.valor;
        continue;
      }
      var suma = 0;
      var prod = 1;
      for (var k = 0; k < vals.length; k++) {
        suma += vals[k];
        prod *= vals[k];
      }
      if (prod <= 2000 && rng.real() < 0.4) {
        ja.op = 'x';
        ja.valor = prod;
      } else {
        ja.op = '+';
        ja.valor = suma;
      }
    }
    return jaulas;
  }

  // ----------------------------------------------------------- kakuro ---

  var LADO_KAKURO = { 1: 7, 2: 8, 3: 9, 4: 9 };
  var DIGITOS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

  /* Cuanto manda un relleno: cuantas combinaciones admite cada serie.
     Mas bajo es mejor, porque deja menos margen y hace falta menos pista. */
  function puntuaSumas(series, solucion, valores) {
    var p = 0;
    for (var i = 0; i < series.length; i++) {
      var suma = 0;
      for (var j = 0; j < series[i].length; j++) suma += valores[solucion[series[i][j]]];
      var n = Motor.combinacionesSuma(valores, series[i].length, suma);
      p += Math.log(n || 1);
    }
    return p;
  }

  function generaKakuro(nivel, rng, limite) {
    var objetivo = nivelNumero(nivel);
    var lado = LADO_KAKURO[objetivo];

    for (var intento = 0; intento < 25; intento++) {
      if (limite && limite.vencido()) break;
      var sub = rng.rama('ka' + intento);
      var mapa = armarKakuro(lado, sub, objetivo);
      if (!mapa) continue;

      var base = {
        lado: lado,
        valores: DIGITOS,
        bloqueadas: mapa.bloqueadas,
        grupos: mapa.series,
      };
      Motor.preparar(base);

      // Se prueban varios rellenos y se elige el de sumas mas restrictivas.
      // Un 17 en dos celdas solo admite 8+9; un 10 admite muchas.
      var solucion = null;
      var mejorPuntos = Infinity;
      for (var f = 0; f < 12; f++) {
        var intentoSol = Motor.rellenar(base, sub.rama('f' + f));
        if (!intentoSol) continue;
        var puntos = puntuaSumas(mapa.series, intentoSol, DIGITOS);
        if (puntos < mejorPuntos) {
          mejorPuntos = puntos;
          solucion = intentoSol;
        }
      }
      if (!solucion) continue;

      var jaulas = [];
      for (var s = 0; s < mapa.series.length; s++) {
        var suma = 0;
        for (var c = 0; c < mapa.series[s].length; c++) {
          suma += DIGITOS[solucion[mapa.series[s][c]]];
        }
        jaulas.push({
          celdas: mapa.series[s],
          op: '+',
          valor: suma,
          sinRepetir: true,
          orientacion: mapa.orientaciones[s],
          cabecera: mapa.cabeceras[s],
        });
      }

      var def = {
        lado: lado,
        valores: DIGITOS,
        bloqueadas: mapa.bloqueadas,
        grupos: mapa.series,
        jaulas: jaulas,
      };
      Motor.preparar(def);

      // Un kakuro de sumas al azar casi nunca es unico sin ayuda. Se deja el
      // minimo de digitos revelados que hace falta para que lo sea.
      var dadas = Motor.quitarPistas(def, solucion, sub, { minimoDadas: 0 });
      var r = Motor.resolverLogico(def, dadas, 3);
      if (!r.resuelto) continue;

      var reveladas = 0;
      for (var z = 0; z < def.total; z++) {
        if (!def.bloqueadas[z] && dadas[z] !== VACIA) reveladas++;
      }

      return {
        juego: 'kakuro',
        def: def,
        dadas: dadas,
        solucion: solucion,
        nivelReal: objetivo,
        porTamano: true,
        reveladas: reveladas,
        tecnicas: r.tecnicas,
        semilla: rng.semilla,
      };
    }
    return null;
  }

  /* Recorre una direccion y devuelve las series de 2 o mas celdas blancas,
     junto con la celda de cabecera donde va la suma. */
  function seriesDe(bloqueadas, lado, horizontal) {
    var series = [];
    var cabeceras = [];
    for (var a = 1; a < lado; a++) {
      var actual = [];
      var inicio = -1;
      for (var b = 1; b <= lado; b++) {
        var idx = b < lado ? (horizontal ? a * lado + b : b * lado + a) : -1;
        var negra = idx < 0 || bloqueadas[idx];
        if (!negra) {
          if (!actual.length) inicio = horizontal ? a * lado + (b - 1) : (b - 1) * lado + a;
          actual.push(idx);
        } else {
          if (actual.length >= 2) {
            series.push(actual);
            cabeceras.push(inicio);
          }
          actual = [];
        }
      }
    }
    return { series: series, cabeceras: cabeceras };
  }

  /* Dibuja el mapa de celdas negras y lista las series.
     Una celda blanca suelta no sirve: se pinta de negro y se vuelve a mirar,
     porque taparla puede dejar suelta a otra. */
  function armarKakuro(lado, rng, objetivo) {
    var total = lado * lado;
    var bloqueadas = new Uint8Array(total);
    var i, r, c;

    // La primera fila y la primera columna son siempre cabecera.
    for (i = 0; i < lado; i++) {
      bloqueadas[i] = 1;
      bloqueadas[i * lado] = 1;
    }
    var densidad = objetivo <= 2 ? 0.26 : 0.2;
    for (r = 1; r < lado; r++) {
      for (c = 1; c < lado; c++) {
        if (rng.real() < densidad) bloqueadas[r * lado + c] = 1;
      }
    }

    for (var vuelta = 0; vuelta < 30; vuelta++) {
      var h = seriesDe(bloqueadas, lado, true);
      var v = seriesDe(bloqueadas, lado, false);
      var enH = new Uint8Array(total);
      var enV = new Uint8Array(total);
      var j;
      for (i = 0; i < h.series.length; i++) {
        for (j = 0; j < h.series[i].length; j++) enH[h.series[i][j]] = 1;
      }
      for (i = 0; i < v.series.length; i++) {
        for (j = 0; j < v.series[i].length; j++) enV[v.series[i][j]] = 1;
      }
      var cambio = false;
      for (i = 0; i < total; i++) {
        if (bloqueadas[i]) continue;
        if (!enH[i] || !enV[i]) {
          bloqueadas[i] = 1;
          cambio = true;
        }
      }
      if (cambio) continue;

      // Mapa estable. Comprueba que quede juego de verdad.
      var blancas = 0;
      for (i = 0; i < total; i++) if (!bloqueadas[i]) blancas++;
      var interior = (lado - 1) * (lado - 1);
      if (blancas < interior * 0.55) return null;
      if (h.series.length < 3 || v.series.length < 3) return null;

      return {
        bloqueadas: bloqueadas,
        series: h.series.concat(v.series),
        orientaciones: h.series
          .map(function () {
            return 'h';
          })
          .concat(
            v.series.map(function () {
              return 'v';
            })
          ),
        cabeceras: h.cabeceras.concat(v.cabeceras),
      };
    }
    return null;
  }

  // ---------------------------------------------------------- binairo ---

  var LADO_BINAIRO = { 1: 8, 2: 10, 3: 10, 4: 12 };
  // Que parte de la rejilla queda revelada en cada nivel.
  var PISTAS_BINAIRO = { 1: 0.32, 2: 0.26, 3: 0, 4: 0 };

  function defBinairo(lado) {
    var fc = filasYColumnas(lado);
    return {
      lado: lado,
      valores: [0, 1],
      filas: fc.filas,
      columnas: fc.columnas,
      grupos: [],
      lineas: fc.filas.concat(fc.columnas),
      sinLineasRepetidas: true,
    };
  }

  function generaBinairo(nivel, rng, limite) {
    var objetivo = nivelNumero(nivel);
    var lado = LADO_BINAIRO[objetivo];

    for (var intento = 0; intento < 15; intento++) {
      if (limite && limite.vencido()) break;
      var sub = rng.rama('bi' + intento);
      var base = defBinairo(lado);
      Motor.preparar(base);
      var solucion = Motor.rellenar(base, sub);
      if (!solucion) continue;

      var def = defBinairo(lado);
      Motor.preparar(def);
      var minimo = Math.round(lado * lado * PISTAS_BINAIRO[objetivo]);
      var dadas = Motor.quitarPistas(def, solucion, sub, { minimoDadas: minimo });
      var r = Motor.resolverLogico(def, dadas, 3);
      if (!r.resuelto) {
        r = subirPistas(def, solucion, dadas, 3, sub);
        if (!r.resuelto) continue;
      }

      return {
        juego: 'binairo',
        def: def,
        dadas: dadas,
        solucion: solucion,
        // En binairo la dificultad la marcan el tamano y cuanto queda a la vista.
        nivelReal: objetivo,
        porTamano: true,
        tecnicas: r.tecnicas,
        semilla: rng.semilla,
      };
    }
    return null;
  }

  // ------------------------------------------------------------ fachada ---

  function relojLimite(ms) {
    var fin = Date.now() + (ms || 15000);
    return {
      vencido: function () {
        return Date.now() > fin;
      },
    };
  }

  /* Punto de entrada unico. Devuelve null si no logro generar a tiempo. */
  function crear(juego, nivel, semilla, ms) {
    var rng = Rng.crear(semilla);
    var limite = relojLimite(ms);
    var p;

    if (juego === 'kenken') p = generaKenken(nivel, rng, limite);
    else if (juego === 'kakuro') p = generaKakuro(nivel, rng, limite);
    else if (juego === 'binairo') p = generaBinairo(nivel, rng, limite);
    else p = generaSudoku(juego, nivel, rng, limite);

    if (!p) return null;
    p.nivelPedido = nivelNumero(nivel);
    p.nivel = nivelNombre(p.nivelReal);
    p.catalogo = CATALOGO[juego];
    p.semilla = String(semilla);
    return p;
  }

  return {
    CATALOGO: CATALOGO,
    NIVELES: NIVELES,
    crear: crear,
    defSudoku: defSudoku,
    defLatino: defLatino,
    defBinairo: defBinairo,
    nivelNombre: nivelNombre,
    nivelNumero: nivelNumero,
    // Expuesto para las pruebas del generador.
    _armarKakuro: armarKakuro,
    _armarJaulasKiller: armarJaulasKiller,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Variantes;
