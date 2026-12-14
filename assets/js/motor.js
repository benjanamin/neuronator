/* Motor comun de todas las rejillas.
   Trabaja con indices de valor (0..k-1), no con digitos. Asi el mismo codigo
   sirve para sudoku (1..9) y para binairo (0 y 1), donde el cero es un valor
   valido y no puede significar "vacia". Una celda vacia es -1.

   Expone:
     Motor.preparar(def)              completa indices derivados
     Motor.contar(def, dadas, limite) cuenta soluciones, corta en limite
     Motor.resolver(def, dadas)       devuelve una solucion o null
     Motor.resolverLogico(def, dadas) resuelve solo con tecnicas humanas
     Motor.rellenar(def, rng)         rejilla completa valida al azar
     Motor.quitarPistas(...)          deja el puzzle con solucion unica
     Motor.conflictos(def, celdas)    para marcar errores en pantalla
     Motor.pista(def, celdas)         la pista que nombra la tecnica
*/
var Motor = (function () {
  'use strict';

  var VACIA = -1;

  // ---------------------------------------------------------------- bits ---

  function cuentaBits(m) {
    var n = 0;
    while (m) {
      m &= m - 1;
      n++;
    }
    return n;
  }

  function primerBit(m) {
    var i = 0;
    while (m) {
      if (m & 1) return i;
      m >>>= 1;
      i++;
    }
    return -1;
  }

  function ultimoBit(m) {
    return 31 - Math.clz32(m);
  }

  function bitsDe(m) {
    var r = [];
    var i = 0;
    while (m) {
      if (m & 1) r.push(i);
      m >>>= 1;
      i++;
    }
    return r;
  }

  // ------------------------------------------------------------ preparar ---

  /* Rellena los indices que el solver necesita. Idempotente. */
  function preparar(def) {
    if (def._listo) return def;
    // Casi siempre la rejilla es cuadrada, pero el cubo de picross 3D trae su
    // propio total (lado al cubo). Si ya viene puesto, se respeta.
    if (!def.total) def.total = def.lado * def.lado;
    var total = def.total;
    def.k = def.valores.length;
    def.TODOS = (1 << def.k) - 1;
    if (!def.bloqueadas) def.bloqueadas = new Uint8Array(total);
    def.grupos = def.grupos || [];
    def.jaulas = def.jaulas || [];
    def.termos = def.termos || [];
    def.menores = def.menores || [];
    def.lineas = def.lineas || [];
    def.pistas = def.pistas || [];

    var i, j;
    var gruposDe = [];
    var vecinos = [];
    for (i = 0; i < total; i++) {
      gruposDe.push([]);
      vecinos.push([]);
    }
    // Un grupo "completo" tiene tantas celdas como valores, asi que cada valor
    // aparece exactamente una vez. Una fila de sudoku lo es; una serie de
    // kakuro no. Varias tecnicas solo valen en los completos.
    def.completos = [];
    for (i = 0; i < def.grupos.length; i++) {
      var g = def.grupos[i];
      def.completos.push(g.length === def.k);
      for (j = 0; j < g.length; j++) gruposDe[g[j]].push(i);
    }
    // Vecinos: celdas que comparten algun grupo de "todos distintos".
    for (i = 0; i < total; i++) {
      var vistos = Object.create(null);
      var lista = [];
      var gs = gruposDe[i];
      for (j = 0; j < gs.length; j++) {
        var grupo = def.grupos[gs[j]];
        for (var x = 0; x < grupo.length; x++) {
          var c = grupo[x];
          if (c !== i && !vistos[c]) {
            vistos[c] = 1;
            lista.push(c);
          }
        }
      }
      vecinos[i] = lista;
    }

    // Matriz "se ven": true si dos celdas comparten algun grupo. Las tecnicas
    // de cadena la consultan muchas veces, asi que conviene tenerla hecha.
    var ve = [];
    for (i = 0; i < total; i++) ve.push(new Uint8Array(total));
    for (i = 0; i < total; i++) {
      for (j = 0; j < vecinos[i].length; j++) ve[i][vecinos[i][j]] = 1;
    }
    def.ve = ve;

    var jaulasDe = [];
    for (i = 0; i < total; i++) jaulasDe.push([]);
    for (i = 0; i < def.jaulas.length; i++) {
      var ja = def.jaulas[i];
      for (j = 0; j < ja.celdas.length; j++) jaulasDe[ja.celdas[j]].push(i);
    }

    def.gruposDe = gruposDe;
    def.vecinos = vecinos;
    def.jaulasDe = jaulasDe;
    def._listo = true;
    return def;
  }

  // ------------------------------------------------------------- tablero ---

  function nuevoTablero(def, dadas) {
    var total = def.total;
    var t = {
      def: def,
      cand: new Int32Array(total),
      fijo: new Int8Array(total),
      porFijar: [],
      vacias: 0,
      roto: false,
    };
    for (var i = 0; i < total; i++) {
      t.fijo[i] = VACIA;
      if (def.bloqueadas[i]) {
        t.cand[i] = 0;
        continue;
      }
      t.cand[i] = def.TODOS;
      t.vacias++;
    }
    if (dadas) {
      for (var j = 0; j < total; j++) {
        if (def.bloqueadas[j]) continue;
        var v = dadas[j];
        if (v !== VACIA && v !== undefined && v !== null) {
          if (!asignar(t, j, v)) {
            t.roto = true;
            return t;
          }
        }
      }
    }
    return t;
  }

  function clonar(t) {
    return {
      def: t.def,
      cand: new Int32Array(t.cand),
      fijo: new Int8Array(t.fijo),
      porFijar: [],
      vacias: t.vacias,
      roto: t.roto,
    };
  }

  /* Marca la celda con el valor. No propaga todavia: solo encola. */
  function asignar(t, i, v) {
    var bit = 1 << v;
    if (!(t.cand[i] & bit)) return false;
    if (t.fijo[i] === v) return true;
    t.cand[i] = bit;
    t.porFijar.push(i);
    return true;
  }

  /* Devuelve 1 si cambio, 0 si no, -1 si dejo la celda sin candidatos. */
  function quitarCand(t, i, mascara) {
    var antes = t.cand[i];
    var ahora = antes & ~mascara;
    if (ahora === antes) return 0;
    if (ahora === 0) {
      t.roto = true;
      return -1;
    }
    t.cand[i] = ahora;
    if (ahora & (ahora - 1)) return 1; // sigue con varios candidatos
    if (t.fijo[i] === VACIA) t.porFijar.push(i);
    return 1;
  }

  /* Consume la cola de celdas que quedaron con un unico candidato. */
  function vaciarCola(t) {
    var def = t.def;
    while (t.porFijar.length) {
      var i = t.porFijar.pop();
      if (t.fijo[i] !== VACIA) continue;
      var m = t.cand[i];
      if (m === 0) {
        t.roto = true;
        return false;
      }
      if (m & (m - 1)) continue; // ya no es unico
      var v = primerBit(m);
      t.fijo[i] = v;
      t.vacias--;
      var vec = def.vecinos[i];
      for (var x = 0; x < vec.length; x++) {
        if (quitarCand(t, vec[x], m) < 0) return false;
      }
    }
    return true;
  }

  // -------------------------------------------------------- propagadores ---

  /* Unico lugar: en un grupo, un valor que solo cabe en una celda. */
  function unicoLugar(t) {
    var def = t.def;
    var cambio = false;
    for (var g = 0; g < def.grupos.length; g++) {
      if (!def.completos[g]) continue;
      var grupo = def.grupos[g];
      for (var v = 0; v < def.k; v++) {
        var bit = 1 << v;
        var donde = -1;
        var cuantos = 0;
        for (var x = 0; x < grupo.length; x++) {
          var c = grupo[x];
          if (t.fijo[c] === v) {
            cuantos = -1;
            break;
          }
          if (t.cand[c] & bit) {
            cuantos++;
            donde = c;
            if (cuantos > 1) break;
          }
        }
        if (cuantos === 0) {
          t.roto = true;
          return false;
        }
        if (cuantos === 1 && t.fijo[donde] === VACIA) {
          t.cand[donde] = bit;
          t.porFijar.push(donde);
          cambio = true;
        }
      }
    }
    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  /* Termometros: los valores crecen estrictamente desde el bulbo. */
  function propagarTermos(t) {
    var def = t.def;
    var cambio = false;
    for (var i = 0; i < def.termos.length; i++) {
      var tm = def.termos[i];
      var j, m, r;
      // Hacia adelante: cada celda supera a la anterior.
      var minimo = -1;
      for (j = 0; j < tm.length; j++) {
        m = t.cand[tm[j]];
        if (!m) {
          t.roto = true;
          return false;
        }
        if (primerBit(m) <= minimo) {
          r = quitarCand(t, tm[j], (1 << (minimo + 1)) - 1);
          if (r < 0) return false;
          if (r > 0) cambio = true;
          m = t.cand[tm[j]];
        }
        minimo = primerBit(m);
      }
      // Hacia atras: cada celda queda por debajo de la siguiente.
      var maximo = def.k;
      for (j = tm.length - 1; j >= 0; j--) {
        m = t.cand[tm[j]];
        if (!m) {
          t.roto = true;
          return false;
        }
        if (ultimoBit(m) >= maximo) {
          r = quitarCand(t, tm[j], ~((1 << maximo) - 1) & def.TODOS);
          if (r < 0) return false;
          if (r > 0) cambio = true;
          m = t.cand[tm[j]];
        }
        maximo = ultimoBit(m);
      }
    }
    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  /* Desigualdades: valor(a) < valor(b). */
  function propagarMenores(t) {
    var def = t.def;
    var cambio = false;
    for (var i = 0; i < def.menores.length; i++) {
      var a = def.menores[i][0];
      var b = def.menores[i][1];
      var ma = t.cand[a];
      var mb = t.cand[b];
      if (!ma || !mb) {
        t.roto = true;
        return false;
      }
      // a tiene que ser menor que el mayor posible de b.
      var r = quitarCand(t, a, ~((1 << ultimoBit(mb)) - 1) & def.TODOS);
      if (r < 0) return false;
      if (r > 0) cambio = true;
      // b tiene que superar al menor posible de a.
      r = quitarCand(t, b, (1 << (primerBit(ma) + 1)) - 1);
      if (r < 0) return false;
      if (r > 0) cambio = true;
    }
    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  // Tope de nodos por jaula. Por encima solo se poda por rango.
  var TOPE_JAULA = 60000;

  /* Tabla de combinaciones de suma sin repetir: para n celdas y suma S,
     que conjuntos de digitos distintos valen. Se calcula una vez por juego.
     Es lo que en killer y kakuro se llama "tabla de combinaciones", y evita
     volver a explorar lo mismo en cada paso del solver. */
  var cacheTablas = Object.create(null);

  function tablaSumas(valores) {
    var clave = valores.join(',');
    if (cacheTablas[clave]) return cacheTablas[clave];
    var n = valores.length;
    var tabla = [];
    for (var t = 0; t <= n; t++) tabla.push(Object.create(null));
    // Recorre todos los subconjuntos una sola vez.
    for (var m = 0; m < 1 << n; m++) {
      var suma = 0;
      var cuantos = 0;
      for (var b = 0; b < n; b++) {
        if (m & (1 << b)) {
          suma += valores[b];
          cuantos++;
        }
      }
      if (!cuantos) continue;
      if (!tabla[cuantos][suma]) tabla[cuantos][suma] = [];
      tabla[cuantos][suma].push(m);
    }
    cacheTablas[clave] = tabla;
    return tabla;
  }

  /* Dado un conjunto de digitos y unas celdas, reparte los digitos entre las
     celdas respetando los candidatos y marca que valor puede ir en cada una.
     Devuelve true si el reparto es posible. */
  function repartir(t, celdas, mascara, permitidos, pos, usados) {
    if (pos === celdas.length) return true;
    var libres = mascara & ~usados & t.cand[celdas[pos]];
    var hallo = false;
    while (libres) {
      var bit = libres & -libres;
      libres ^= bit;
      if (repartir(t, celdas, mascara, permitidos, pos + 1, usados | bit)) {
        permitidos[pos] |= bit;
        hallo = true;
      }
    }
    return hallo;
  }

  /* Jaulas: suma, resta, producto o division sobre un grupo de celdas.
     Enumera las combinaciones compatibles con los candidatos actuales y se
     queda con la union. Es lo que la gente llama "trabajar combinaciones". */
  function propagarJaula(t, ja) {
    var def = t.def;
    var celdas = ja.celdas;
    var n = celdas.length;
    var valores = def.valores;
    var i;

    if (n === 1) {
      var soloBit = 0;
      for (i = 0; i < def.k; i++) if (valores[i] === ja.valor) soloBit |= 1 << i;
      return quitarCand(t, celdas[0], ~soloBit & def.TODOS);
    }

    // Resta y division se definen sobre dos celdas, en cualquier orden.
    if (ja.op === '-' || ja.op === '/') {
      var a = celdas[0];
      var b = celdas[1];
      var okA = 0;
      var okB = 0;
      for (var ia = 0; ia < def.k; ia++) {
        if (!(t.cand[a] & (1 << ia))) continue;
        for (var ib = 0; ib < def.k; ib++) {
          if (!(t.cand[b] & (1 << ib))) continue;
          if (ja.sinRepetir && ia === ib) continue;
          var va = valores[ia];
          var vb = valores[ib];
          var bien =
            ja.op === '-'
              ? Math.abs(va - vb) === ja.valor
              : (vb !== 0 && va / vb === ja.valor) || (va !== 0 && vb / va === ja.valor);
          if (bien) {
            okA |= 1 << ia;
            okB |= 1 << ib;
          }
        }
      }
      var r1 = quitarCand(t, a, ~okA & def.TODOS);
      if (r1 < 0) return -1;
      var r2 = quitarCand(t, b, ~okB & def.TODOS);
      if (r2 < 0) return -1;
      return r1 || r2;
    }

    var suma = ja.op === '+';

    // Camino rapido: suma sin repetir. Se consulta la tabla de combinaciones
    // en vez de volver a explorar digito por digito.
    if (suma && ja.sinRepetir && n <= def.k) {
      var tabla = tablaSumas(def.valores);
      var candidatas = tabla[n][ja.valor];
      if (!candidatas) {
        t.roto = true;
        return -1;
      }
      var permitidosT = new Int32Array(n);
      var alguna = false;
      for (var ci = 0; ci < candidatas.length; ci++) {
        var mascara = candidatas[ci];
        // Descarte barato antes de repartir.
        var sirve = true;
        for (var cj = 0; cj < n; cj++) {
          if (!(t.cand[celdas[cj]] & mascara)) {
            sirve = false;
            break;
          }
        }
        if (!sirve) continue;
        if (repartir(t, celdas, mascara, permitidosT, 0, 0)) alguna = true;
      }
      if (!alguna) {
        t.roto = true;
        return -1;
      }
      var cambioT = 0;
      for (var ck = 0; ck < n; ck++) {
        var rt = quitarCand(t, celdas[ck], ~permitidosT[ck] & def.TODOS);
        if (rt < 0) return -1;
        if (rt > 0) cambioT = 1;
      }
      return cambioT;
    }

    // Poda rapida por rango antes de enumerar.
    var minTotal = suma ? 0 : 1;
    var maxTotal = suma ? 0 : 1;
    for (var q = 0; q < n; q++) {
      var mq = t.cand[celdas[q]];
      if (!mq) {
        t.roto = true;
        return -1;
      }
      var lo = valores[primerBit(mq)];
      var hi = valores[ultimoBit(mq)];
      if (suma) {
        minTotal += lo;
        maxTotal += hi;
      } else {
        minTotal *= lo;
        maxTotal *= hi;
      }
    }
    if (ja.valor < minTotal || ja.valor > maxTotal) {
      t.roto = true;
      return -1;
    }

    // Minimos y maximos del resto de la jaula, para podar en profundidad.
    var minResto = new Array(n + 1);
    var maxResto = new Array(n + 1);
    minResto[n] = suma ? 0 : 1;
    maxResto[n] = suma ? 0 : 1;
    for (var p = n - 1; p >= 0; p--) {
      var mp = t.cand[celdas[p]];
      var loP = valores[primerBit(mp)];
      var hiP = valores[ultimoBit(mp)];
      minResto[p] = suma ? minResto[p + 1] + loP : minResto[p + 1] * loP;
      maxResto[p] = suma ? maxResto[p + 1] + hiP : maxResto[p + 1] * hiP;
    }

    var permitidos = new Int32Array(n);
    var nodos = 0;
    var desbordo = false;

    function explorar(pos, acum, usados) {
      if (desbordo) return false;
      if (++nodos > TOPE_JAULA) {
        desbordo = true;
        return false;
      }
      if (pos === n) return acum === ja.valor;
      var m = t.cand[celdas[pos]];
      var hallo = false;
      while (m) {
        var bit = m & -m;
        var idx = primerBit(bit);
        m ^= bit;
        if (ja.sinRepetir && usados & bit) continue;
        var val = valores[idx];
        var sig = suma ? acum + val : acum * val;
        // Con lo que queda, el objetivo sigue siendo alcanzable?
        if (suma) {
          if (sig + minResto[pos + 1] > ja.valor) continue;
          if (sig + maxResto[pos + 1] < ja.valor) continue;
        } else {
          if (val === 0 || ja.valor % sig !== 0) continue;
          if (sig * minResto[pos + 1] > ja.valor) continue;
          if (sig * maxResto[pos + 1] < ja.valor) continue;
        }
        if (explorar(pos + 1, sig, usados | bit)) {
          permitidos[pos] |= bit;
          hallo = true;
        }
      }
      return hallo;
    }

    explorar(0, suma ? 0 : 1, 0);
    if (desbordo) return 0; // solo quedo la poda por rango

    var cambio = 0;
    for (var z = 0; z < n; z++) {
      var rr = quitarCand(t, celdas[z], ~permitidos[z] & def.TODOS);
      if (rr < 0) return -1;
      if (rr > 0) cambio = 1;
    }
    return cambio;
  }

  function propagarJaulas(t) {
    var def = t.def;
    var cambio = false;
    for (var i = 0; i < def.jaulas.length; i++) {
      var r = propagarJaula(t, def.jaulas[i]);
      if (r < 0 || t.roto) return false;
      if (r > 0) cambio = true;
    }
    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  /* Binairo: por cada linea se enumeran todas las terminaciones legales.
     La linea es corta, asi que la enumeracion es barata y deja la propagacion
     casi completa. */
  function propagarLineas(t) {
    var def = t.def;
    var cambio = false;
    var mitad = def.lado / 2;

    for (var l = 0; l < def.lineas.length; l++) {
      var linea = def.lineas[l];
      var n = linea.length;
      var permitidos = new Int32Array(n);
      var hubo = false;
      var parcial = new Int8Array(n);

      (function explorar(pos, ceros, unos) {
        if (ceros > mitad || unos > mitad) return;
        if (pos === n) {
          hubo = true;
          for (var z = 0; z < n; z++) permitidos[z] |= 1 << parcial[z];
          return;
        }
        var m = t.cand[linea[pos]];
        while (m) {
          var bit = m & -m;
          var idx = primerBit(bit);
          m ^= bit;
          // Nunca tres iguales seguidos.
          if (pos >= 2 && parcial[pos - 1] === idx && parcial[pos - 2] === idx) continue;
          parcial[pos] = idx;
          explorar(pos + 1, ceros + (idx === 0 ? 1 : 0), unos + (idx === 1 ? 1 : 0));
        }
      })(0, 0, 0);

      if (!hubo) {
        t.roto = true;
        return false;
      }
      for (var c = 0; c < n; c++) {
        var r = quitarCand(t, linea[c], ~permitidos[c] & def.TODOS);
        if (r < 0) return false;
        if (r > 0) cambio = true;
      }
    }

    // Dos filas iguales, o dos columnas iguales, no se permiten.
    if (def.sinLineasRepetidas) {
      var mitadL = def.lineas.length / 2;
      for (var bloque = 0; bloque < 2; bloque++) {
        var desde = bloque * mitadL;
        for (var a = desde; a < desde + mitadL; a++) {
          if (!lineaCompleta(t, def.lineas[a])) continue;
          for (var b = desde; b < desde + mitadL; b++) {
            if (a === b) continue;
            var res = separarLineas(t, def.lineas[a], def.lineas[b]);
            if (res < 0) return false;
            if (res > 0) cambio = true;
          }
        }
      }
    }

    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  function lineaCompleta(t, linea) {
    for (var i = 0; i < linea.length; i++) if (t.fijo[linea[i]] === VACIA) return false;
    return true;
  }

  /* Si la linea A esta completa y a B solo le falta una celda, esa celda no
     puede tomar el valor que haria a B identica a A. */
  function separarLineas(t, llena, otra) {
    var libre = -1;
    var iguales = true;
    for (var i = 0; i < otra.length; i++) {
      if (t.fijo[otra[i]] === VACIA) {
        if (libre !== -1) return 0;
        libre = i;
      } else if (t.fijo[otra[i]] !== t.fijo[llena[i]]) {
        iguales = false;
      }
    }
    if (libre === -1) {
      if (iguales) {
        t.roto = true;
        return -1;
      }
      return 0;
    }
    if (!iguales) return 0;
    return quitarCand(t, otra[libre], 1 << t.fijo[llena[libre]]);
  }


  /* ------------------------------------------- pistas de linea (nonograma) ---

     Una pista describe una linea entera de celdas que solo pueden estar
     vacias (valor 0) o llenas (valor 1):

       { celdas: [...], runs: [3, 1, 2] }   nonograma: grupos en ese orden
       { celdas: [...], n: 4, grupos: 2 }   picross 3D: cuantas y en cuantos
                                            trozos (3 significa "3 o mas")

     La tecnica es la misma que usa una persona: se enumeran todas las formas
     legales de rellenar la linea que encajan con lo que ya se sabe, y se deja
     en cada celda solo lo que aparece en alguna de ellas. Si una celda sale
     llena en todas, es que va llena. */

  var VACIO = 1; // bit del valor 0
  var LLENO = 2; // bit del valor 1

  /* Nonograma: coloca los grupos en orden, separados por al menos un hueco. */
  function enumerarRuns(t, celdas, runs) {
    var n = celdas.length;
    var permitidos = new Int32Array(n);
    var buf = new Int8Array(n);
    var hubo = false;

    // Espacio minimo que necesitan los grupos que quedan, con sus huecos.
    var minDesde = new Array(runs.length + 1);
    minDesde[runs.length] = 0;
    for (var k = runs.length - 1; k >= 0; k--) {
      minDesde[k] = runs[k] + (k + 1 < runs.length ? 1 + minDesde[k + 1] : 0);
    }

    function colocar(k, pos) {
      var i;
      if (k === runs.length) {
        for (i = pos; i < n; i++) {
          if (!(t.cand[celdas[i]] & VACIO)) return;
          buf[i] = 0;
        }
        hubo = true;
        for (i = 0; i < n; i++) permitidos[i] |= 1 << buf[i];
        return;
      }
      var largo = runs[k];
      for (var inicio = pos; inicio + minDesde[k] <= n; inicio++) {
        // Todo lo anterior al grupo tiene que poder quedar vacio.
        var corta = false;
        for (i = pos; i < inicio; i++) {
          if (!(t.cand[celdas[i]] & VACIO)) {
            corta = true;
            break;
          }
          buf[i] = 0;
        }
        if (corta) break; // mas a la derecha tampoco cabe
        var sirve = true;
        for (i = inicio; i < inicio + largo; i++) {
          if (!(t.cand[celdas[i]] & LLENO)) {
            sirve = false;
            break;
          }
          buf[i] = 1;
        }
        if (!sirve) continue;
        var sig = inicio + largo;
        if (sig < n) {
          if (!(t.cand[celdas[sig]] & VACIO)) continue;
          buf[sig] = 0;
        }
        colocar(k + 1, sig + 1);
      }
    }

    colocar(0, 0);
    return hubo ? permitidos : null;
  }

  function cuadranGrupos(vistos, marcador) {
    if (marcador >= 3) return vistos >= 3;
    return vistos === marcador;
  }

  /* Picross 3D: cuantas celdas llenas y en cuantos trozos. Las lineas son
     cortas, asi que se recorren enteras. */
  function enumerarGrupos(t, celdas, cuantas, marcador) {
    var n = celdas.length;
    var permitidos = new Int32Array(n);
    var buf = new Int8Array(n);
    var hubo = false;

    function rec(pos, usados, grupos, veniaLleno) {
      if (usados > cuantas) return;
      if (n - pos < cuantas - usados) return;
      if (marcador && grupos > (marcador >= 3 ? n : marcador)) return;
      if (pos === n) {
        if (usados !== cuantas) return;
        if (cuantas === 0 ? grupos !== 0 : !cuadranGrupos(grupos, marcador)) return;
        hubo = true;
        for (var i = 0; i < n; i++) permitidos[i] |= 1 << buf[i];
        return;
      }
      if (t.cand[celdas[pos]] & VACIO) {
        buf[pos] = 0;
        rec(pos + 1, usados, grupos, false);
      }
      if (t.cand[celdas[pos]] & LLENO) {
        buf[pos] = 1;
        rec(pos + 1, usados + 1, grupos + (veniaLleno ? 0 : 1), true);
      }
    }

    rec(0, 0, 0, false);
    return hubo ? permitidos : null;
  }

  function propagarPistas(t) {
    var def = t.def;
    var cambio = false;
    for (var i = 0; i < def.pistas.length; i++) {
      var p = def.pistas[i];
      var permitidos = p.runs
        ? enumerarRuns(t, p.celdas, p.runs)
        : enumerarGrupos(t, p.celdas, p.n, p.grupos);
      if (!permitidos) {
        t.roto = true;
        return false;
      }
      for (var c = 0; c < p.celdas.length; c++) {
        var r = quitarCand(t, p.celdas[c], ~permitidos[c] & def.TODOS);
        if (r < 0) return false;
        if (r > 0) cambio = true;
      }
    }
    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  /* El solape clasico: se empujan los grupos todo a la izquierda y todo a la
     derecha, y lo que coincide esta forzado. Es la primera tecnica que
     aprende cualquiera, y sirve para medir si un nonograma es facil. */
  function solapeSimple(t) {
    var def = t.def;
    var cambio = false;
    for (var i = 0; i < def.pistas.length; i++) {
      var p = def.pistas[i];
      if (!p.runs || !p.runs.length) continue;
      var n = p.celdas.length;
      var izq = [];
      var pos = 0;
      var k;
      for (k = 0; k < p.runs.length; k++) {
        izq.push(pos);
        pos += p.runs[k] + 1;
      }
      var der = [];
      pos = n;
      for (k = p.runs.length - 1; k >= 0; k--) {
        pos -= p.runs[k];
        der[k] = pos;
        pos -= 1;
      }
      for (k = 0; k < p.runs.length; k++) {
        for (var c = der[k]; c < izq[k] + p.runs[k]; c++) {
          var r = quitarCand(t, p.celdas[c], VACIO);
          if (r < 0) return false;
          if (r > 0) cambio = true;
        }
      }
    }
    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  /* Propagacion base: la que sale directo de las reglas del juego. */
  function propagarBase(t) {
    if (!vaciarCola(t)) return false;
    var vueltas = 0;
    while (!t.roto) {
      if (++vueltas > 200) break;
      var cambio = false;
      if (t.def.grupos.length) {
        if (unicoLugar(t)) cambio = true;
        if (t.roto) return false;
      }
      if (t.def.jaulas.length) {
        if (propagarJaulas(t)) cambio = true;
        if (t.roto) return false;
      }
      if (t.def.termos.length) {
        if (propagarTermos(t)) cambio = true;
        if (t.roto) return false;
      }
      if (t.def.menores.length) {
        if (propagarMenores(t)) cambio = true;
        if (t.roto) return false;
      }
      if (t.def.lineas.length) {
        if (propagarLineas(t)) cambio = true;
        if (t.roto) return false;
      }
      if (t.def.pistas.length) {
        // Con soloSolape puesto se usa unicamente la tecnica mas simple. Sirve
        // para medir si un nonograma se resuelve con lo basico.
        if (t.def.soloSolape ? solapeSimple(t) : propagarPistas(t)) cambio = true;
        if (t.roto) return false;
      }
      if (!cambio) break;
    }
    return !t.roto;
  }

  // ------------------------------------------ busqueda con vuelta atras ---

  function elegirCelda(t) {
    var mejor = -1;
    var mejorN = 99;
    for (var i = 0; i < t.def.total; i++) {
      if (t.fijo[i] !== VACIA || t.def.bloqueadas[i]) continue;
      var n = cuentaBits(t.cand[i]);
      if (n < mejorN) {
        mejorN = n;
        mejor = i;
        if (n === 2) break;
      }
    }
    return mejor;
  }

  function buscar(t, limite, salida, rng) {
    if (!propagarBase(t)) return 0;
    if (t.vacias === 0) {
      if (salida && !salida.length) salida.push(leer(t));
      return 1;
    }
    var i = elegirCelda(t);
    if (i < 0) return 0;
    var opciones = bitsDe(t.cand[i]);
    if (rng) rng.mezclar(opciones);
    var total = 0;
    for (var x = 0; x < opciones.length; x++) {
      var hijo = clonar(t);
      if (!asignar(hijo, i, opciones[x])) continue;
      total += buscar(hijo, limite - total, salida, rng);
      if (total >= limite) return total;
    }
    return total;
  }

  function leer(t) {
    return Array.prototype.slice.call(t.fijo);
  }

  /* Cuenta soluciones hasta el limite. Con limite 2 basta para la unicidad. */
  function contar(def, dadas, limite) {
    preparar(def);
    var t = nuevoTablero(def, dadas);
    if (t.roto) return 0;
    return buscar(t, limite || 2, null, null);
  }

  function resolver(def, dadas, rng) {
    preparar(def);
    var t = nuevoTablero(def, dadas);
    if (t.roto) return null;
    var salida = [];
    buscar(t, 1, salida, rng || null);
    return salida.length ? salida[0] : null;
  }

  // ---------------------------------------------------- tecnicas humanas ---

  var cacheCombos = {};
  function combinaciones(n, k) {
    var clave = n + ':' + k;
    if (cacheCombos[clave]) return cacheCombos[clave];
    var out = [];
    var actual = [];
    (function rec(desde) {
      if (actual.length === k) {
        out.push(actual.slice());
        return;
      }
      for (var i = desde; i < n; i++) {
        actual.push(i);
        rec(i + 1);
        actual.pop();
      }
    })(0);
    cacheCombos[clave] = out;
    return out;
  }

  /* Parejas y trios desnudos: n celdas de un grupo que entre todas solo usan
     n candidatos. Esos valores salen del resto del grupo. */
  function conjuntoDesnudo(t, tam) {
    var def = t.def;
    var cambio = false;
    for (var g = 0; g < def.grupos.length; g++) {
      var grupo = def.grupos[g];
      var libres = [];
      for (var x = 0; x < grupo.length; x++) {
        if (t.fijo[grupo[x]] === VACIA) libres.push(grupo[x]);
      }
      if (libres.length <= tam) continue;
      var combos = combinaciones(libres.length, tam);
      for (var c = 0; c < combos.length; c++) {
        var union = 0;
        var y;
        for (y = 0; y < tam; y++) union |= t.cand[libres[combos[c][y]]];
        if (cuentaBits(union) !== tam) continue;
        var dentro = Object.create(null);
        for (y = 0; y < tam; y++) dentro[libres[combos[c][y]]] = 1;
        for (y = 0; y < libres.length; y++) {
          if (dentro[libres[y]]) continue;
          var r = quitarCand(t, libres[y], union);
          if (r < 0) return false;
          if (r > 0) cambio = true;
        }
      }
    }
    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  /* Pareja oculta: dos valores que en el grupo solo caben en las mismas dos
     celdas. Esas celdas se quedan solo con esos dos valores. */
  function parejaOculta(t) {
    var def = t.def;
    var cambio = false;
    for (var g = 0; g < def.grupos.length; g++) {
      if (!def.completos[g]) continue;
      var grupo = def.grupos[g];
      var donde = [];
      for (var v = 0; v < def.k; v++) {
        var m = 0;
        for (var x = 0; x < grupo.length; x++) {
          if (t.fijo[grupo[x]] === VACIA && t.cand[grupo[x]] & (1 << v)) m |= 1 << x;
        }
        donde.push(m);
      }
      for (var a = 0; a < def.k; a++) {
        if (cuentaBits(donde[a]) !== 2) continue;
        for (var b = a + 1; b < def.k; b++) {
          if (donde[b] !== donde[a]) continue;
          var mascara = (1 << a) | (1 << b);
          var celdas = bitsDe(donde[a]);
          for (var y = 0; y < celdas.length; y++) {
            var r = quitarCand(t, grupo[celdas[y]], ~mascara & def.TODOS);
            if (r < 0) return false;
            if (r > 0) cambio = true;
          }
        }
      }
    }
    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  /* Par apuntador y caja-linea: un valor que dentro de un grupo solo cabe en
     celdas que ademas comparten otro grupo. Sale del resto de ese otro. */
  function interseccion(t) {
    var def = t.def;
    var cambio = false;
    for (var g = 0; g < def.grupos.length; g++) {
      if (!def.completos[g]) continue;
      var grupo = def.grupos[g];
      for (var v = 0; v < def.k; v++) {
        var bit = 1 << v;
        var celdas = [];
        var yaEsta = false;
        for (var x = 0; x < grupo.length; x++) {
          if (t.fijo[grupo[x]] === v) {
            yaEsta = true;
            break;
          }
          if (t.fijo[grupo[x]] === VACIA && t.cand[grupo[x]] & bit) celdas.push(grupo[x]);
        }
        if (yaEsta || celdas.length < 2 || celdas.length > 3) continue;
        // Grupos que contienen a todas esas celdas.
        var comunes = def.gruposDe[celdas[0]].slice();
        for (var y = 1; y < celdas.length && comunes.length; y++) {
          var otrosGrupos = def.gruposDe[celdas[y]];
          var filtrados = [];
          for (var f = 0; f < comunes.length; f++) {
            if (otrosGrupos.indexOf(comunes[f]) >= 0) filtrados.push(comunes[f]);
          }
          comunes = filtrados;
        }
        for (var z = 0; z < comunes.length; z++) {
          var otro = comunes[z];
          if (otro === g) continue;
          var lista = def.grupos[otro];
          for (var w = 0; w < lista.length; w++) {
            if (celdas.indexOf(lista[w]) >= 0) continue;
            var r = quitarCand(t, lista[w], bit);
            if (r < 0) return false;
            if (r > 0) cambio = true;
          }
        }
      }
    }
    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  /* X-Wing sobre filas y columnas. Necesita def.filas y def.columnas. */
  function xWing(t) {
    var def = t.def;
    if (!def.filas || !def.columnas) return false;
    var cambio = false;
    var pares = [
      [def.filas, def.columnas],
      [def.columnas, def.filas],
    ];
    for (var p = 0; p < 2; p++) {
      var base = pares[p][0];
      var cruza = pares[p][1];
      for (var v = 0; v < def.k; v++) {
        var bit = 1 << v;
        var posiciones = [];
        for (var i = 0; i < base.length; i++) {
          var m = 0;
          for (var j = 0; j < base[i].length; j++) {
            var cel = base[i][j];
            if (t.fijo[cel] === v) {
              m = 0;
              break;
            }
            if (t.fijo[cel] === VACIA && t.cand[cel] & bit) m |= 1 << j;
          }
          posiciones.push(m);
        }
        for (var a = 0; a < base.length; a++) {
          if (cuentaBits(posiciones[a]) !== 2) continue;
          for (var b = a + 1; b < base.length; b++) {
            if (posiciones[b] !== posiciones[a]) continue;
            var cols = bitsDe(posiciones[a]);
            for (var c = 0; c < cols.length; c++) {
              var linea = cruza[cols[c]];
              for (var x = 0; x < linea.length; x++) {
                if (x === a || x === b) continue;
                var r = quitarCand(t, linea[x], bit);
                if (r < 0) return false;
                if (r > 0) cambio = true;
              }
            }
          }
        }
      }
    }
    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  /* XY-Wing. Un pivote con dos candidatos {X,Y} y dos pinzas que lo ven, una
     con {X,Z} y otra con {Y,Z}. Pase lo que pase, Z acaba en una de las dos
     pinzas, asi que Z sale de toda celda que vea a las dos. */
  function xyWing(t) {
    var def = t.def;
    var cambio = false;
    var dobles = [];
    var i;
    for (i = 0; i < def.total; i++) {
      if (def.bloqueadas[i] || t.fijo[i] !== VACIA) continue;
      if (cuentaBits(t.cand[i]) === 2) dobles.push(i);
    }

    for (var p = 0; p < dobles.length; p++) {
      var pivote = dobles[p];
      var mp = t.cand[pivote];
      for (var a = 0; a < dobles.length; a++) {
        var ca = dobles[a];
        if (ca === pivote || !def.ve[pivote][ca]) continue;
        var comunA = mp & t.cand[ca];
        if (cuentaBits(comunA) !== 1) continue; // comparte exactamente un valor
        var zA = t.cand[ca] & ~comunA; // el otro candidato de la pinza
        for (var b = a + 1; b < dobles.length; b++) {
          var cb = dobles[b];
          if (cb === pivote || !def.ve[pivote][cb]) continue;
          var comunB = mp & t.cand[cb];
          if (cuentaBits(comunB) !== 1 || comunB === comunA) continue;
          if ((t.cand[cb] & ~comunB) !== zA) continue; // las dos pinzas acaban en Z
          for (var c = 0; c < def.total; c++) {
            if (def.bloqueadas[c] || t.fijo[c] !== VACIA) continue;
            if (c === ca || c === cb || c === pivote) continue;
            if (!def.ve[ca][c] || !def.ve[cb][c]) continue;
            var r = quitarCand(t, c, zA);
            if (r < 0) return false;
            if (r > 0) cambio = true;
          }
        }
      }
    }
    if (cambio && !vaciarCola(t)) return false;
    return cambio;
  }

  var NIVELES = [
    { nivel: 1, nombre: 'facil', tecnicas: [] },
    {
      nivel: 2,
      nombre: 'medio',
      tecnicas: [
        {
          id: 'pareja-desnuda',
          fn: function (t) {
            return conjuntoDesnudo(t, 2);
          },
        },
        { id: 'pareja-oculta', fn: parejaOculta },
        { id: 'interseccion', fn: interseccion },
      ],
    },
    {
      nivel: 3,
      nombre: 'dificil',
      tecnicas: [
        {
          id: 'trio-desnudo',
          fn: function (t) {
            return conjuntoDesnudo(t, 3);
          },
        },
        { id: 'x-wing', fn: xWing },
        { id: 'xy-wing', fn: xyWing },
      ],
    },
  ];

  var EXPLICA = {
    'unico-candidato':
      'En esta celda ya solo cabe un valor. Mira su fila, su columna y su bloque: todo lo demas esta descartado.',
    'unico-lugar': 'Dentro de este grupo, ese valor solo cabe en una celda.',
    'pareja-desnuda':
      'Hay dos celdas de un mismo grupo que comparten exactamente los mismos dos candidatos. Esos dos valores salen del resto del grupo.',
    'pareja-oculta':
      'Hay dos valores que en un grupo solo caben en las mismas dos celdas. Esas celdas se quedan solo con esos dos valores.',
    interseccion:
      'Hay un valor que dentro de un bloque solo cabe en una misma fila o columna. Entonces sale del resto de esa fila o columna.',
    'trio-desnudo':
      'Hay tres celdas de un grupo que entre las tres solo usan tres candidatos. Esos tres valores salen del resto del grupo.',
    'x-wing':
      'Un valor aparece en solo dos columnas, y en las mismas dos, dentro de dos filas distintas. Sale del resto de esas columnas.',
    'xy-wing':
      'Hay una celda con dos candidatos que ve a otras dos, cada una con uno de esos dos mas un tercer valor comun. Ese tercer valor cae si o si en una de las dos, asi que sale de toda celda que vea a las dos.',
  };

  var NOMBRES = {
    'unico-candidato': 'Unico candidato',
    'unico-lugar': 'Unico lugar',
    'pareja-desnuda': 'Pareja desnuda',
    'pareja-oculta': 'Pareja oculta',
    interseccion: 'Par apuntador',
    'trio-desnudo': 'Trio desnudo',
    'x-wing': 'X-Wing',
    'xy-wing': 'XY-Wing',
  };

  function nombreTecnica(id) {
    return NOMBRES[id] || id;
  }

  /* Resuelve usando solo tecnicas humanas, sin suponer. Devuelve el nivel mas
     alto que hizo falta. Nivel 4 significa que hubo que adivinar. */
  function resolverLogico(def, dadas, maxNivel) {
    preparar(def);
    var tope = maxNivel || 3;
    var t = nuevoTablero(def, dadas);
    if (t.roto) return { resuelto: false, nivel: 0, tecnicas: [], roto: true };
    var usadas = Object.create(null);
    var nivelMax = 1;

    for (;;) {
      if (!propagarBase(t)) {
        return { resuelto: false, nivel: nivelMax, tecnicas: Object.keys(usadas), roto: true };
      }
      if (t.vacias === 0) break;
      var avanzo = false;
      for (var n = 1; n < NIVELES.length && !avanzo; n++) {
        if (NIVELES[n].nivel > tope) break;
        var tecs = NIVELES[n].tecnicas;
        for (var i = 0; i < tecs.length; i++) {
          var r = tecs[i].fn(t);
          if (t.roto) {
            return { resuelto: false, nivel: nivelMax, tecnicas: Object.keys(usadas), roto: true };
          }
          if (r) {
            usadas[tecs[i].id] = 1;
            if (NIVELES[n].nivel > nivelMax) nivelMax = NIVELES[n].nivel;
            avanzo = true;
            break;
          }
        }
      }
      if (!avanzo) break;
    }

    return {
      resuelto: t.vacias === 0,
      nivel: t.vacias === 0 ? nivelMax : 4,
      tecnicas: Object.keys(usadas),
      restantes: t.vacias,
      // Hasta donde llego. Sirve para saber en que celdas se atasco.
      fijo: leer(t),
    };
  }

  /* La pista que ensena: nombra la tecnica y senala donde mirar, en vez de
     regalar el numero. Solo revela el valor en el ultimo paso. */
  function pista(def, celdas) {
    preparar(def);
    var t = nuevoTablero(def, celdas);
    if (t.roto || !propagarBase(t)) {
      return {
        tipo: 'error',
        titulo: 'Hay un error',
        texto: 'Con lo que hay puesto, el puzzle ya no tiene solucion. Usa Comprobar o deshace.',
      };
    }
    // Ojo: aqui no sirve mirar t.vacias, porque propagarBase ya dedujo por su
    // cuenta. Lo que importa es si el tablero del jugador esta lleno.
    var lleno = true;
    for (var w = 0; w < def.total; w++) {
      if (!def.bloqueadas[w] && vacia(celdas[w])) {
        lleno = false;
        break;
      }
    }
    if (lleno) {
      return { tipo: 'nada', titulo: 'Ya esta', texto: 'El tablero esta completo.' };
    }

    // Reconstruye el estado sin las deducciones, para no adelantar trabajo.
    var base = nuevoTablero(def, celdas);
    vaciarCola(base);

    var i, v, g, x;

    // Unico candidato.
    for (i = 0; i < def.total; i++) {
      if (def.bloqueadas[i] || base.fijo[i] !== VACIA) continue;
      if (cuentaBits(base.cand[i]) === 1) {
        return {
          tipo: 'unico-candidato',
          titulo: NOMBRES['unico-candidato'],
          texto: EXPLICA['unico-candidato'],
          celdas: [i],
          celda: i,
          valor: primerBit(base.cand[i]),
        };
      }
    }

    // Unico lugar.
    for (g = 0; g < def.grupos.length; g++) {
      if (!def.completos[g]) continue;
      var grupo = def.grupos[g];
      for (v = 0; v < def.k; v++) {
        var bit = 1 << v;
        var donde = -1;
        var cuantos = 0;
        for (x = 0; x < grupo.length; x++) {
          if (base.fijo[grupo[x]] === v) {
            cuantos = -1;
            break;
          }
          if (base.fijo[grupo[x]] === VACIA && base.cand[grupo[x]] & bit) {
            cuantos++;
            donde = grupo[x];
          }
        }
        if (cuantos === 1) {
          return {
            tipo: 'unico-lugar',
            titulo: NOMBRES['unico-lugar'],
            texto:
              'Dentro del grupo marcado, el valor ' + def.valores[v] + ' solo cabe en una celda.',
            celdas: grupo.slice(),
            celda: donde,
            valor: v,
          };
        }
      }
    }

    // Tecnicas avanzadas: se nombra la primera que desbloquea algo.
    for (var n = 1; n < NIVELES.length; n++) {
      var tecs = NIVELES[n].tecnicas;
      for (var k = 0; k < tecs.length; k++) {
        var copia = clonar(base);
        if (tecs[k].fn(copia) && !copia.roto) {
          return {
            tipo: tecs[k].id,
            titulo: NOMBRES[tecs[k].id],
            texto: EXPLICA[tecs[k].id],
            celdas: [],
          };
        }
      }
    }

    return {
      tipo: 'nada',
      titulo: 'Aqui toca probar',
      texto: 'Desde este punto no hay deduccion directa. Elige una celda con dos candidatos y mira cual de los dos choca.',
    };
  }

  // ---------------------------------------------------------- generacion ---

  /* Rejilla completa valida, al azar pero reproducible con la semilla. */
  function rellenar(def, rng) {
    preparar(def);
    var vacio = new Int8Array(def.total).fill(VACIA);
    return resolver(def, vacio, rng);
  }

  /* Quita pistas mientras el puzzle siga con solucion unica.
     Devuelve un Int8Array de pistas, con VACIA donde se quito. */
  function quitarPistas(def, solucion, rng, opciones) {
    preparar(def);
    opciones = opciones || {};
    var minimoDadas = opciones.minimoDadas || 0;
    var protegidas = opciones.protegidas || null;
    var dadas = new Int8Array(def.total);
    var i;
    for (i = 0; i < def.total; i++) {
      dadas[i] = def.bloqueadas[i] ? VACIA : solucion[i];
    }
    var orden = [];
    for (i = 0; i < def.total; i++) {
      if (def.bloqueadas[i]) continue;
      if (protegidas && protegidas[i]) continue;
      orden.push(i);
    }
    rng.mezclar(orden);

    var puestas = orden.length;
    for (var x = 0; x < orden.length; x++) {
      if (puestas <= minimoDadas) break;
      var c = orden[x];
      var guardado = dadas[c];
      if (guardado === VACIA) continue;
      dadas[c] = VACIA;
      if (contar(def, dadas, 2) === 1) {
        puestas--;
      } else {
        dadas[c] = guardado;
      }
    }
    return dadas;
  }

  // -------------------------------------------------------- comprobacion ---

  function vacia(v) {
    return v === VACIA || v === undefined || v === null;
  }

  /* Celdas en conflicto, para marcarlas en pantalla. No usa la solucion:
     solo las reglas. Asi un camino distinto al previsto no se marca mal. */
  function conflictos(def, celdas) {
    preparar(def);
    var malas = Object.create(null);
    var i, j, z;

    for (var g = 0; g < def.grupos.length; g++) {
      var grupo = def.grupos[g];
      var visto = Object.create(null);
      for (i = 0; i < grupo.length; i++) {
        var v = celdas[grupo[i]];
        if (vacia(v)) continue;
        if (visto[v] !== undefined) {
          malas[grupo[i]] = 1;
          malas[visto[v]] = 1;
        } else {
          visto[v] = grupo[i];
        }
      }
    }

    for (i = 0; i < def.jaulas.length; i++) {
      var ja = def.jaulas[i];
      var llena = true;
      var vals = [];
      for (j = 0; j < ja.celdas.length; j++) {
        var cv = celdas[ja.celdas[j]];
        if (vacia(cv)) {
          llena = false;
          continue;
        }
        vals.push(def.valores[cv]);
      }
      if (ja.sinRepetir) {
        var rep = Object.create(null);
        for (j = 0; j < vals.length; j++) {
          if (rep[vals[j]]) {
            for (z = 0; z < ja.celdas.length; z++) malas[ja.celdas[z]] = 1;
          }
          rep[vals[j]] = 1;
        }
      }
      if (!llena) continue;
      if (!cuadraJaula(ja, vals)) {
        for (j = 0; j < ja.celdas.length; j++) malas[ja.celdas[j]] = 1;
      }
    }

    for (i = 0; i < def.termos.length; i++) {
      var tm = def.termos[i];
      for (j = 1; j < tm.length; j++) {
        var a = celdas[tm[j - 1]];
        var b = celdas[tm[j]];
        if (vacia(a) || vacia(b)) continue;
        if (a >= b) {
          malas[tm[j - 1]] = 1;
          malas[tm[j]] = 1;
        }
      }
    }

    for (i = 0; i < def.menores.length; i++) {
      var ma = celdas[def.menores[i][0]];
      var mb = celdas[def.menores[i][1]];
      if (vacia(ma) || vacia(mb)) continue;
      if (ma >= mb) {
        malas[def.menores[i][0]] = 1;
        malas[def.menores[i][1]] = 1;
      }
    }

    for (i = 0; i < def.lineas.length; i++) {
      var linea = def.lineas[i];
      var seguidos = 1;
      for (j = 1; j < linea.length; j++) {
        var p = celdas[linea[j - 1]];
        var q = celdas[linea[j]];
        if (!vacia(p) && p === q) {
          seguidos++;
          if (seguidos >= 3) {
            malas[linea[j]] = 1;
            malas[linea[j - 1]] = 1;
            malas[linea[j - 2]] = 1;
          }
        } else {
          seguidos = 1;
        }
      }
      var cuenta = [0, 0];
      var completaLinea = true;
      for (j = 0; j < linea.length; j++) {
        var val = celdas[linea[j]];
        if (vacia(val)) {
          completaLinea = false;
          break;
        }
        cuenta[val]++;
      }
      if (completaLinea && cuenta[0] !== cuenta[1]) {
        for (j = 0; j < linea.length; j++) malas[linea[j]] = 1;
      }
    }

    // Pistas de linea: se avisa si ya hay mas llenas de la cuenta, y si la
    // linea esta completa pero no cuadra con lo que pedia.
    for (i = 0; i < def.pistas.length; i++) {
      var pl = def.pistas[i];
      var llenas = 0;
      var completaL = true;
      var patron = [];
      for (j = 0; j < pl.celdas.length; j++) {
        var cel = celdas[pl.celdas[j]];
        if (vacia(cel)) {
          completaL = false;
          patron.push(0);
        } else {
          patron.push(def.valores[cel]);
          if (def.valores[cel] === 1) llenas++;
        }
      }
      var objetivo = pl.runs ? sumaLista(pl.runs) : pl.n;
      var mal = llenas > objetivo;
      if (!mal && completaL) {
        var reales = gruposDeLinea(patron);
        if (pl.runs) {
          mal = reales.join(',') !== pl.runs.join(',');
        } else {
          mal = llenas !== pl.n || !cuadranGrupos(reales.length, pl.grupos);
        }
      }
      if (mal) for (j = 0; j < pl.celdas.length; j++) malas[pl.celdas[j]] = 1;
    }

    if (def.sinLineasRepetidas && def.lineas.length) {
      var mitadL = def.lineas.length / 2;
      for (var bloque = 0; bloque < 2; bloque++) {
        var desde = bloque * mitadL;
        for (var aa = desde; aa < desde + mitadL; aa++) {
          if (!completaIdx(celdas, def.lineas[aa])) continue;
          for (var bb = aa + 1; bb < desde + mitadL; bb++) {
            if (!completaIdx(celdas, def.lineas[bb])) continue;
            if (igualIdx(celdas, def.lineas[aa], def.lineas[bb])) {
              for (z = 0; z < def.lineas[aa].length; z++) {
                malas[def.lineas[aa][z]] = 1;
                malas[def.lineas[bb][z]] = 1;
              }
            }
          }
        }
      }
    }

    return Object.keys(malas).map(Number);
  }

  function sumaLista(l) {
    var s = 0;
    for (var i = 0; i < l.length; i++) s += l[i];
    return s;
  }

  /* Los largos de los trozos llenos seguidos de una linea: [1,1,0,1] -> [2,1] */
  function gruposDeLinea(patron) {
    var out = [];
    var actual = 0;
    for (var i = 0; i < patron.length; i++) {
      if (patron[i] === 1) actual++;
      else if (actual) {
        out.push(actual);
        actual = 0;
      }
    }
    if (actual) out.push(actual);
    return out;
  }

  function completaIdx(celdas, linea) {
    for (var i = 0; i < linea.length; i++) if (vacia(celdas[linea[i]])) return false;
    return true;
  }

  function igualIdx(celdas, a, b) {
    for (var i = 0; i < a.length; i++) if (celdas[a[i]] !== celdas[b[i]]) return false;
    return true;
  }

  function cuadraJaula(ja, vals) {
    var i;
    if (ja.op === '+') {
      var s = 0;
      for (i = 0; i < vals.length; i++) s += vals[i];
      return s === ja.valor;
    }
    if (ja.op === 'x') {
      var p = 1;
      for (i = 0; i < vals.length; i++) p *= vals[i];
      return p === ja.valor;
    }
    if (ja.op === '-') return Math.abs(vals[0] - vals[1]) === ja.valor;
    if (ja.op === '/') {
      return (
        (vals[1] !== 0 && vals[0] / vals[1] === ja.valor) ||
        (vals[0] !== 0 && vals[1] / vals[0] === ja.valor)
      );
    }
    return vals[0] === ja.valor;
  }

  /* El tablero esta lleno y sin ninguna regla rota. */
  function completo(def, celdas) {
    preparar(def);
    for (var i = 0; i < def.total; i++) {
      if (def.bloqueadas[i]) continue;
      if (vacia(celdas[i])) return false;
    }
    return conflictos(def, celdas).length === 0;
  }

  return {
    VACIA: VACIA,
    preparar: preparar,
    contar: contar,
    resolver: resolver,
    resolverLogico: resolverLogico,
    rellenar: rellenar,
    quitarPistas: quitarPistas,
    conflictos: conflictos,
    completo: completo,
    pista: pista,
    nombreTecnica: nombreTecnica,
    cuadraJaula: cuadraJaula,
    solapeSimple: solapeSimple,
    gruposDeLinea: gruposDeLinea,
    // Cuantos conjuntos de n digitos distintos suman S. Cuanto mas bajo, mas
    // manda esa pista: sirve para elegir las sumas mas restrictivas.
    combinacionesSuma: function (valores, n, suma) {
      var tabla = tablaSumas(valores);
      if (n < 0 || n >= tabla.length) return 0;
      var lista = tabla[n][suma];
      return lista ? lista.length : 0;
    },
    _bits: { cuentaBits: cuentaBits, primerBit: primerBit, bitsDe: bitsDe },
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Motor;
