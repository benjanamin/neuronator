/* Hormigas: planificar con la bandeja llena.

   Un dibujo de pixeles de colores. Eliges una caja, salen sus hormigas y se
   llevan los cubos de ese color que estén al alcance, o sea los que tocan el
   borde o un hueco conectado con fuera. La caja ocupa una ranura de la bandeja
   hasta que termina su carga. Si todas las ranuras quedan con cajas que no
   pueden avanzar, se acabo.

   Aqui el juego no es emparejar colores. Es decidir el ORDEN con un buffer
   de cinco sitios, que es un problema de planificacion con anticipacion.

   LA GARANTIA. El nivel no se dibuja y luego se cruzan los dedos: se construye
   a partir de una partida ganada.
     1. Se dibuja el cuadro.
     2. Se juega solo, quitando cubos que esten al alcance, y se apunta cada
        tanda: ese es el testigo.
     3. Las cajas del nivel son exactamente las tandas de ese testigo.
   Como el testigo vacia el tablero usando una sola ranura, siempre existe al
   menos un orden que gana, por pocas ranuras que queden libres.
   Los estorbos se colocan despues, siempre respetando el testigo. */
var Hormigas = (function () {
  'use strict';

  var VACIO = -1;

  var COLORES = [
    { nombre: 'rojo', css: '#e2615b' },
    { nombre: 'verde', css: '#6bbf7a' },
    { nombre: 'azul', css: '#6aa6e8' },
    { nombre: 'amarillo', css: '#e4b363' },
    { nombre: 'morado', css: '#b08ae0' },
    { nombre: 'cian', css: '#5ec8c0' },
    { nombre: 'naranja', css: '#e08a4a' },
    { nombre: 'marron', css: '#9b7050' },
  ];

  var LETRAS = { R: 0, V: 1, A: 2, M: 3, P: 4, C: 5, N: 6, B: 7 };

  var NIVELES = {
    1: {
      ancho: 8, alto: 8, colores: 3, ranuras: 5, tamCaja: 5, ventana: 4,
      maxColoresCuadro: 3, estorbos: {},
    },
    2: {
      ancho: 10, alto: 10, colores: 4, ranuras: 5, tamCaja: 6, ventana: 4,
      estorbos: { bloqueadas: 1, dobles: 2 },
    },
    3: {
      ancho: 11, alto: 11, colores: 5, ranuras: 5, tamCaja: 7, ventana: 3,
      estorbos: { bloqueadas: 1, dobles: 3, congeladas: 2, pegamento: 2 },
    },
    4: {
      ancho: 12, alto: 12, colores: 6, ranuras: 5, tamCaja: 8, ventana: 3,
      estorbos: { bloqueadas: 2, dobles: 3, congeladas: 3, pegamento: 3, martillos: 1 },
    },
  };

  // ------------------------------------------------------------ alcance ---

  /* Un cubo esta al alcance si toca el borde del cuadro o un hueco que llega
     hasta fuera. Las hormigas entran por los huecos: comen de fuera adentro. */
  function alcanzables(tablero, ancho, alto, soloAbajo) {
    var total = ancho * alto;
    var fuera = new Uint8Array(total);
    var pila = [];
    var i, x, y;

    for (x = 0; x < ancho; x++) {
      var abajo = (alto - 1) * ancho + x;
      if (tablero[abajo] === VACIO) pila.push(abajo);
      if (soloAbajo) continue;
      if (tablero[x] === VACIO) pila.push(x);
    }
    if (!soloAbajo) {
      for (y = 0; y < alto; y++) {
        if (tablero[y * ancho] === VACIO) pila.push(y * ancho);
        var der = y * ancho + ancho - 1;
        if (tablero[der] === VACIO) pila.push(der);
      }
    }
    for (i = 0; i < pila.length; i++) fuera[pila[i]] = 1;

    while (pila.length) {
      var c = pila.pop();
      var vec = vecinos(c, ancho, alto);
      for (var v = 0; v < vec.length; v++) {
        var n = vec[v];
        if (fuera[n] || tablero[n] !== VACIO) continue;
        fuera[n] = 1;
        pila.push(n);
      }
    }

    var out = [];
    for (i = 0; i < total; i++) {
      if (tablero[i] === VACIO) continue;
      if (soloAbajo ? Math.floor(i / ancho) === alto - 1 : enBorde(i, ancho, alto)) {
        out.push(i);
        continue;
      }
      var vs = vecinos(i, ancho, alto);
      for (var k = 0; k < vs.length; k++) {
        if (fuera[vs[k]]) {
          out.push(i);
          break;
        }
      }
    }
    return out;
  }

  function vecinos(i, ancho, alto) {
    var x = i % ancho;
    var y = Math.floor(i / ancho);
    var out = [];
    if (x > 0) out.push(i - 1);
    if (x < ancho - 1) out.push(i + 1);
    if (y > 0) out.push(i - ancho);
    if (y < alto - 1) out.push(i + ancho);
    return out;
  }

  function enBorde(i, ancho, alto) {
    var x = i % ancho;
    var y = Math.floor(i / ancho);
    return x === 0 || y === 0 || x === ancho - 1 || y === alto - 1;
  }

  // ----------------------------------------------------------- dibujos ---

  function biblioteca() {
    // Sin nombrar window: asi tambien vale dentro de un worker.
    if (typeof Datos === 'undefined' || !Datos.figuras) return [];
    return Datos.figuras.cuadros || [];
  }

  /* Pasa un dibujo de la biblioteca a tablero. Devuelve tambien su nombre,
     para poder decir que estas limpiando. */
  function desdeDibujo(cuadro) {
    var alto = cuadro.filas.length;
    var ancho = 0;
    var i;
    for (i = 0; i < alto; i++) ancho = Math.max(ancho, cuadro.filas[i].length);
    var tablero = new Int8Array(ancho * alto).fill(VACIO);
    for (var y = 0; y < alto; y++) {
      var fila = cuadro.filas[y];
      for (var x = 0; x < fila.length; x++) {
        var letra = fila.charAt(x);
        if (letra === '.' || letra === ' ') continue;
        var color = LETRAS[letra];
        if (color === undefined) continue;
        tablero[y * ancho + x] = color;
      }
    }
    return { tablero: tablero, ancho: ancho, alto: alto, nombre: cuadro.nombre, id: cuadro.id };
  }

  /* Los dibujos que caben en este nivel, por tamano y por cuantos colores
     usan. Si no hay ninguno, el nivel cae al dibujo al azar de siempre. */
  function dibujosDe(cfg) {
    var out = [];
    var lista = biblioteca();
    for (var i = 0; i < lista.length; i++) {
      var d = desdeDibujo(lista[i]);
      var colores = Object.create(null);
      var cuantos = 0;
      for (var k = 0; k < d.tablero.length; k++) {
        if (d.tablero[k] === VACIO) continue;
        if (!colores[d.tablero[k]]) {
          colores[d.tablero[k]] = 1;
          cuantos++;
        }
      }
      if (cuantos > (cfg.maxColoresCuadro || 8)) continue;
      if (d.ancho > cfg.ancho + 2 || d.alto > cfg.alto + 2) continue;
      out.push(d);
    }
    return out;
  }

  // ------------------------------------------------------------- dibujo ---

  /* Manchas de color: se siembran semillas y cada cubo toma el color de la
     semilla mas cercana. Queda algo parecido a un dibujo de pixeles, con
     zonas de un color en vez de confeti. */
  function dibujar(ancho, alto, nColores, rng) {
    var total = ancho * alto;
    var tablero = new Int8Array(total).fill(VACIO);

    // Silueta: se recorta un poco por los bordes para que no sea un ladrillo.
    var mascara = new Uint8Array(total);
    for (var i = 0; i < total; i++) mascara[i] = rng.real() < 0.78 ? 1 : 0;
    for (var mano = 0; mano < 2; mano++) {
      var b = new Uint8Array(total);
      for (var y = 0; y < alto; y++) {
        for (var x = 0; x < ancho; x++) {
          var suma = 0;
          var cuenta = 0;
          for (var dy = -1; dy <= 1; dy++) {
            for (var dx = -1; dx <= 1; dx++) {
              var xx = x + dx;
              var yy = y + dy;
              if (xx < 0 || yy < 0 || xx >= ancho || yy >= alto) continue;
              cuenta++;
              suma += mascara[yy * ancho + xx];
            }
          }
          b[y * ancho + x] = suma * 2 > cuenta ? 1 : 0;
        }
      }
      mascara = b;
    }

    // Semillas repartidas por una rejilla gruesa, no al puro azar: asi no se
    // amontonan y ningun color se come el cuadro entero.
    var cuantas = nColores * 5;
    var lado = Math.ceil(Math.sqrt(cuantas));
    var sitios = [];
    for (var gy = 0; gy < lado; gy++) {
      for (var gx = 0; gx < lado; gx++) {
        sitios.push({
          x: Math.min(ancho - 1, Math.floor(((gx + 0.5) * ancho) / lado) + rng.entre(-1, 1)),
          y: Math.min(alto - 1, Math.floor(((gy + 0.5) * alto) / lado) + rng.entre(-1, 1)),
        });
      }
    }
    rng.mezclar(sitios);
    var semillas = [];
    for (var s = 0; s < cuantas && s < sitios.length; s++) {
      semillas.push({
        x: Math.max(0, sitios[s].x),
        y: Math.max(0, sitios[s].y),
        color: s % nColores,
      });
    }

    var llenas = 0;
    for (i = 0; i < total; i++) {
      if (!mascara[i]) continue;
      var px = i % ancho;
      var py = Math.floor(i / ancho);
      var mejor = 0;
      var mejorD = Infinity;
      for (var k = 0; k < semillas.length; k++) {
        var d = (semillas[k].x - px) * (semillas[k].x - px) + (semillas[k].y - py) * (semillas[k].y - py);
        if (d < mejorD) {
          mejorD = d;
          mejor = semillas[k].color;
        }
      }
      tablero[i] = mejor;
      llenas++;
    }

    if (llenas < total * 0.45) return null;
    // Que esten todos los colores y que ninguno acapare el cuadro.
    var cuenta = Object.create(null);
    for (i = 0; i < total; i++) {
      if (tablero[i] !== VACIO) cuenta[tablero[i]] = (cuenta[tablero[i]] || 0) + 1;
    }
    var claves = Object.keys(cuenta);
    if (claves.length < nColores) return null;
    for (i = 0; i < claves.length; i++) {
      if (cuenta[claves[i]] > llenas * 0.45) return null;
    }
    return tablero;
  }

  // ------------------------------------------------------------ testigo ---

  /* Juega el nivel de verdad, con sus cinco ranuras y cajas de tamano fijo.

     Que el tamano sea fijo y no "lo que hubiera a mano" es lo que da juego:
     una caja de seis se lleva los cuatro cubos que alcanza y se queda en la
     bandeja esperando los otros dos. Ahi aparece la decision.

     Devuelve las cajas y el ORDEN en que se abrieron. Ese orden es el
     testigo: repetirlo gana seguro. */
  function simularTestigo(tablero, ancho, alto, cfg, rng) {
    var copia = Int8Array.from(tablero);
    var ranuras = [];
    for (var r = 0; r < cfg.ranuras; r++) ranuras.push(null);
    var cajas = [];
    var orden = [];
    var completadas = 0;
    var quedanPorColor = Object.create(null);
    var i;
    for (i = 0; i < copia.length; i++) {
      if (copia[i] !== VACIO) quedanPorColor[copia[i]] = (quedanPorColor[copia[i]] || 0) + 1;
    }

    function servirSim() {
      var hubo = true;
      while (hubo) {
        hubo = false;
        for (var k = 0; k < ranuras.length; k++) {
          var id = ranuras[k];
          if (id === null) continue;
          var caja = cajas[id];
          var acc = alcanzables(copia, ancho, alto, true);
          for (var a = 0; a < acc.length && caja.hechas < caja.cuantas; a++) {
            if (copia[acc[a]] !== caja.color) continue;
            copia[acc[a]] = VACIO;
            caja.hechas++;
            quedanPorColor[caja.color]--;
            hubo = true;
          }
          if (caja.hechas >= caja.cuantas) {
            for (var m = 0; m < ranuras.length; m++) if (ranuras[m] === id) ranuras[m] = null;
            completadas++;
          }
        }
      }
    }

    var vueltas = 0;
    for (;;) {
      if (++vueltas > copia.length * 3) return null;
      servirSim();

      var quedan = 0;
      for (i = 0; i < copia.length; i++) if (copia[i] !== VACIO) quedan++;
      if (quedan === 0) break;

      var libre = ranuras.indexOf(null);
      if (libre < 0) return null; // bandeja llena y nadie avanza

      var libresAhora = 0;
      for (i = 0; i < ranuras.length; i++) if (ranuras[i] === null) libresAhora++;

      // Cuantos cubos de cada color hay a la vista ahora mismo.
      var acc = alcanzables(copia, ancho, alto, true);
      var porColor = Object.create(null);
      for (i = 0; i < acc.length; i++) {
        porColor[copia[acc[i]]] = (porColor[copia[acc[i]]] || 0) + 1;
      }
      var colores = Object.keys(porColor);
      if (!colores.length) return null;

      /* Se elige con cabeza, no a lo loco: primero los colores cuya caja se
         vacia de una, porque esos no ocupan bandeja. Solo cuando sobra sitio
         se abre una caja que va a tener que esperar, que es justo la jugada
         que da juego. Con una sola ranura libre no se arriesga. */
      var deUnaVez = [];
      var aMedias = [];
      for (i = 0; i < colores.length; i++) {
        var col = Number(colores[i]);
        var tam = Math.min(cfg.tamCaja, quedanPorColor[col]);
        if (porColor[col] >= tam) deUnaVez.push(col);
        else aMedias.push(col);
      }
      deUnaVez.sort(function (a, b) {
        return porColor[b] - porColor[a];
      });
      aMedias.sort(function (a, b) {
        return porColor[b] - porColor[a];
      });

      var elegido;
      if (libresAhora <= 1) {
        if (!deUnaVez.length) return null;
        elegido = deUnaVez[0];
      } else if (aMedias.length && rng.real() < 0.45) {
        elegido = aMedias[0];
      } else if (deUnaVez.length) {
        elegido = deUnaVez[rng.real() < 0.75 ? 0 : rng.entero(deUnaVez.length)];
      } else {
        elegido = aMedias[0];
      }

      var caja = {
        id: cajas.length,
        color: elegido,
        cuantas: Math.min(cfg.tamCaja, quedanPorColor[elegido]),
        hechas: 0,
        tipo: 'normal',
        ranurasQueOcupa: 1,
        congelada: 0,
        tomada: false,
        lista: false,
        completadasAlAbrir: completadas,
        libresAlAbrir: libresAhora,
        esperoAlAbrir: porColor[elegido] < Math.min(cfg.tamCaja, quedanPorColor[elegido]),
      };
      cajas.push(caja);
      ranuras[libre] = caja.id;
      orden.push(caja.id);
    }

    // Una partida sin cajas que esperen no tiene decisiones: se descarta.
    var esperaron = 0;
    for (i = 0; i < cajas.length; i++) if (cajas[i].esperoAlAbrir) esperaron++;
    if (cajas.length < 6 || esperaron < 2) return null;

    for (i = 0; i < cajas.length; i++) {
      cajas[i].hechas = 0;
      cajas[i].tomada = false;
      cajas[i].lista = false;
      cajas[i].orden = i;
    }
    return { cajas: cajas, orden: orden };
  }

  // -------------------------------------------------------- construccion ---

  function construir(nivelNumero, rng) {
    var cfg = NIVELES[nivelNumero] || NIVELES[1];
    // Primero se intenta con un dibujo de verdad de la biblioteca. Limpiar
    // una fresa se entiende; limpiar una mancha al azar, no. Si ninguno cabe
    // en este nivel, se cae al dibujo generado.
    var dibujos = dibujosDe(cfg);
    rng.mezclar(dibujos);

    for (var intento = 0; intento < 60; intento++) {
      var sub = rng.rama('h' + intento);
      var tablero;
      var anchoUso;
      var altoUso;
      var nombreCuadro = null;
      var idCuadro = null;

      if (intento < dibujos.length) {
        var d = dibujos[intento];
        tablero = Int8Array.from(d.tablero);
        anchoUso = d.ancho;
        altoUso = d.alto;
        nombreCuadro = d.nombre;
        idCuadro = d.id;
      } else {
        tablero = dibujar(cfg.ancho, cfg.alto, cfg.colores, sub);
        anchoUso = cfg.ancho;
        altoUso = cfg.alto;
      }
      if (!tablero) continue;
      var sim = simularTestigo(tablero, anchoUso, altoUso, cfg, sub);
      if (!sim) continue;

      var estado = {
        soloAbajo: true, // el hormiguero esta abajo
        ventana: cfg.ventana || 4,
        ancho: anchoUso,
        alto: altoUso,
        colores: cfg.colores,
        nombreCuadro: nombreCuadro,
        idCuadro: idCuadro,
        tablero: Int8Array.from(tablero),
        pared: new Uint8Array(tablero.length),
        pegado: new Int32Array(tablero.length).fill(-1),
        cajas: sim.cajas,
        orden: sim.orden.slice(),
        ranuras: [],
        completadas: 0,
        movimientos: 0,
        terminado: false,
        perdido: false,
      };
      for (var r = 0; r < cfg.ranuras; r++) estado.ranuras.push({ abreEn: 0, caja: null });

      ponerEstorbos(estado, cfg.estorbos || {}, sub);

      // Prueba de fuego: se repite el testigo sobre el nivel ya con estorbos.
      // Si no gana, el nivel no sale. Asi la garantia no depende de que el
      // razonamiento sobre cada estorbo sea perfecto: se comprueba.
      if (!seguirTestigo(copiar(estado))) continue;
      return estado;
    }
    return null;
  }

  /* Los estorbos se colocan siempre de forma que el testigo siga ganando.
     Esa es la regla que hace que el nivel no se pueda volver imposible. */
  function ponerEstorbos(est, cfg, rng) {
    var i;

    // Ranuras encadenadas: se abren tras N cajas completadas. El testigo gana
    // con una sola ranura, asi que encadenar nunca lo rompe.
    var bloq = Math.min(cfg.bloqueadas || 0, est.ranuras.length - 1);
    for (i = 0; i < bloq; i++) {
      est.ranuras[est.ranuras.length - 1 - i].abreEn = rng.entre(2, 5);
    }

    // Cajas dobles: ocupan dos ranuras. Nunca la primera, para que siempre se
    // pueda abrir algo al empezar.
    var dobles = cfg.dobles || 0;
    var candidatas = [];
    for (i = 1; i < est.cajas.length; i++) {
      var cajaD = est.cajas[i];
      // Cuando el testigo abrio esta caja tenia tantas ranuras libres: solo
      // se marca doble si alli sobraba sitio de verdad.
      if (cajaD.libresAlAbrir < 3) continue;
      var abiertas = 0;
      for (var r2 = 0; r2 < est.ranuras.length; r2++) {
        if (est.ranuras[r2].abreEn <= cajaD.completadasAlAbrir) abiertas++;
      }
      if (abiertas >= 2) candidatas.push(i);
    }
    rng.mezclar(candidatas);
    for (i = 0; i < dobles && i < candidatas.length; i++) {
      var c = est.cajas[candidatas[i]];
      c.tipo = 'doble';
      c.ranurasQueOcupa = 2;
    }

    // Congeladas: no se pueden abrir hasta que se completen N cajas. Se pone
    // N como mucho igual a su sitio en el testigo, asi que el testigo la
    // encuentra ya descongelada.
    var congeladas = cfg.congeladas || 0;
    var libres = [];
    for (i = 3; i < est.cajas.length; i++) {
      if (est.cajas[i].completadasAlAbrir >= 1) libres.push(i);
    }
    rng.mezclar(libres);
    for (i = 0; i < congeladas && i < libres.length; i++) {
      var idx = libres[i];
      // Como mucho, las cajas que ya estaban completadas cuando el testigo la
      // abrio: asi el testigo se la encuentra siempre descongelada.
      est.cajas[idx].congelada = rng.entre(1, est.cajas[idx].completadasAlAbrir);
    }

    // Pegamento: dos cubos vecinos del mismo color quedan pegados y hay que
    // llevarselos juntos, en la misma caja. Si algun par deja el nivel
    // imposible, la prueba final lo descarta.
    var pares = cfg.pegamento || 0;
    var sitios = [];
    for (i = 0; i < est.tablero.length; i++) {
      if (est.tablero[i] === VACIO) continue;
      var dcha = i + 1;
      if ((i % est.ancho) + 1 < est.ancho && est.tablero[dcha] === est.tablero[i]) {
        sitios.push([i, dcha]);
      }
      var abajo = i + est.ancho;
      if (abajo < est.tablero.length && est.tablero[abajo] === est.tablero[i]) {
        sitios.push([i, abajo]);
      }
    }
    rng.mezclar(sitios);
    var puestos = 0;
    for (i = 0; i < sitios.length && puestos < pares; i++) {
      var pa = sitios[i][0];
      var pb = sitios[i][1];
      if (est.pegado[pa] !== -1 || est.pegado[pb] !== -1) continue;
      est.pegado[pa] = pb;
      est.pegado[pb] = pa;
      puestos++;
    }

    // Martillos: una zona queda tapiada y no se puede tocar hasta romperla.
    // Se tapian cubos de colores que el testigo deja para el final, y el
    // martillo se coloca en la cola antes que ellos.
    var martillos = cfg.martillos || 0;
    for (var m = 0; m < martillos; m++) {
      var corte = Math.floor(est.cajas.length * 0.4);
      var coloresTarde = Object.create(null);
      for (i = corte; i < est.cajas.length; i++) coloresTarde[est.cajas[i].color] = 1;
      var tapiables = [];
      for (i = 0; i < est.tablero.length; i++) {
        if (est.tablero[i] === VACIO) continue;
        if (est.pared[i] || est.pegado[i] !== -1) continue;
        if (!coloresTarde[est.tablero[i]]) continue;
        if (enBorde(i, est.ancho, est.alto)) continue;
        tapiables.push(i);
      }
      if (tapiables.length < 3) break;
      rng.mezclar(tapiables);
      var cuantos = Math.min(5, Math.max(3, Math.round(tapiables.length * 0.15)));
      var seccion = tapiables.slice(0, cuantos);
      for (i = 0; i < seccion.length; i++) est.pared[seccion[i]] = m + 1;
      est.cajas.push({
        id: est.cajas.length,
        color: -1,
        cuantas: 0,
        hechas: 0,
        tipo: 'martillo',
        seccion: m + 1,
        ranurasQueOcupa: 1,
        congelada: 0,
        tomada: false,
        lista: false,
        completadasAlAbrir: 0,
        libresAlAbrir: est.ranuras.length,
        orden: Math.max(0, corte - 1) - 0.5,
      });
    }

    // Al meter martillos cambian las posiciones: se reasignan los ids y se
    // rehace el orden del testigo para que siga apuntando a las mismas cajas.
    est.cajas.sort(function (a, b) {
      return a.orden - b.orden;
    });
    var nuevoId = Object.create(null);
    for (i = 0; i < est.cajas.length; i++) nuevoId[est.cajas[i].id] = i;
    for (i = 0; i < est.cajas.length; i++) est.cajas[i].id = i;
    var ordenNuevo = [];
    for (i = 0; i < est.orden.length; i++) ordenNuevo.push(nuevoId[est.orden[i]]);
    // Cada martillo se abre justo antes de la primera caja que va detras suyo.
    for (i = 0; i < est.cajas.length; i++) {
      if (est.cajas[i].tipo !== 'martillo') continue;
      var donde = ordenNuevo.length;
      for (var q = 0; q < ordenNuevo.length; q++) {
        if (ordenNuevo[q] > i) {
          donde = q;
          break;
        }
      }
      ordenNuevo.splice(donde, 0, i);
    }
    est.orden = ordenNuevo;
  }

  // -------------------------------------------------------------- jugar ---

  function ranurasLibres(est) {
    var n = 0;
    for (var i = 0; i < est.ranuras.length; i++) {
      if (est.ranuras[i].abreEn <= est.completadas && est.ranuras[i].caja === null) n++;
    }
    return n;
  }

  /* Las cajas que tienes a mano: las primeras de la cola que siguen sin
     abrir. Las de mas atras se ven, pero todavia no se alcanzan. Esta es la
     restriccion que obliga a planificar: a veces ninguna de las que tienes
     delante encuentra color, y aun asi hay que decidir. */
  function aMano(est) {
    var out = [];
    for (var i = 0; i < est.cajas.length && out.length < est.ventana; i++) {
      var c = est.cajas[i];
      if (c.lista || c.tomada) continue;
      out.push(c);
    }
    return out;
  }

  function estaAMano(est, caja) {
    var lista = aMano(est);
    for (var i = 0; i < lista.length; i++) if (lista[i].id === caja.id) return true;
    return false;
  }

  function sePuedeAbrir(est, caja) {
    if (caja.tomada || caja.lista) return false;
    if (caja.congelada > est.completadas) return false;
    if (!estaAMano(est, caja)) return false;
    return ranurasLibres(est) >= caja.ranurasQueOcupa;
  }

  /* Cubos del color de la caja que estan al alcance y sin tapiar. */
  function alAlcanceDe(est, color) {
    var acc = alcanzables(est.tablero, est.ancho, est.alto, est.soloAbajo);
    var out = [];
    for (var i = 0; i < acc.length; i++) {
      if (est.pared[acc[i]]) continue;
      if (est.tablero[acc[i]] === color) out.push(acc[i]);
    }
    return out;
  }

  function puedeAvanzar(est, caja) {
    if (caja.lista) return false;
    var resto = caja.cuantas - caja.hechas;
    if (resto <= 0) return false;
    var puede = alAlcanceDe(est, caja.color);
    for (var i = 0; i < puede.length; i++) {
      var pareja = est.pegado[puede[i]];
      if (pareja !== -1 && est.tablero[pareja] !== VACIO) {
        if (resto >= 2 && puede.indexOf(pareja) >= 0) return true;
      } else {
        return true;
      }
    }
    return false;
  }

  /* Reparte lo que haya a las cajas que estan en la bandeja. Se repite hasta
     que nadie puede avanzar, porque sacar un cubo puede destapar otro. */
  function servir(est) {
    var hubo = true;
    while (hubo) {
      hubo = false;
      for (var r = 0; r < est.ranuras.length; r++) {
        var id = est.ranuras[r].caja;
        if (id === null) continue;
        var caja = est.cajas[id];
        if (caja.lista) continue;
        var puede = alAlcanceDe(est, caja.color);
        if (!puede.length) continue;

        for (var i = 0; i < puede.length && caja.hechas < caja.cuantas; i++) {
          var cubo = puede[i];
          if (est.tablero[cubo] === VACIO) continue;
          var pareja = est.pegado[cubo];
          if (pareja !== -1 && est.tablero[pareja] !== VACIO) {
            // Pegados: hacen falta los dos a la vez, y sitio para los dos.
            if (caja.cuantas - caja.hechas < 2) continue;
            if (puede.indexOf(pareja) < 0) continue;
            est.tablero[cubo] = VACIO;
            est.tablero[pareja] = VACIO;
            caja.hechas += 2;
          } else {
            est.tablero[cubo] = VACIO;
            caja.hechas++;
          }
          hubo = true;
        }
        if (caja.hechas >= caja.cuantas) cerrar(est, r, caja);
      }
    }
    revisarFinal(est);
  }

  function cerrar(est, r, caja) {
    caja.lista = true;
    for (var i = 0; i < est.ranuras.length; i++) {
      if (est.ranuras[i].caja === caja.id) est.ranuras[i].caja = null;
    }
    est.completadas++;
  }

  function quedanCubos(est) {
    for (var i = 0; i < est.tablero.length; i++) if (est.tablero[i] !== VACIO) return true;
    return false;
  }

  /* Atascado: ninguna caja de la bandeja puede avanzar y tampoco se puede
     abrir ninguna caja nueva. */
  function atascado(est) {
    if (!quedanCubos(est)) return false;
    for (var r = 0; r < est.ranuras.length; r++) {
      var id = est.ranuras[r].caja;
      if (id === null) continue;
      if (puedeAvanzar(est, est.cajas[id])) return false;
    }
    for (var i = 0; i < est.cajas.length; i++) {
      if (sePuedeAbrir(est, est.cajas[i])) return false;
    }
    return true;
  }

  function revisarFinal(est) {
    if (!quedanCubos(est)) {
      est.terminado = true;
      est.perdido = false;
      return;
    }
    if (atascado(est)) {
      est.terminado = true;
      est.perdido = true;
    }
  }

  /* Abre una caja. Devuelve por que no se pudo, o null si todo bien. */
  function abrir(est, cajaId) {
    if (est.terminado) return 'ya termino';
    var caja = est.cajas[cajaId];
    if (!caja) return 'esa caja no existe';
    if (caja.tomada || caja.lista) return 'esa caja ya esta abierta';
    if (caja.congelada > est.completadas) {
      return 'esta congelada: faltan ' + (caja.congelada - est.completadas) + ' cajas por completar';
    }
    if (!estaAMano(est, caja)) return 'esa caja todavia no esta a mano';
    if (ranurasLibres(est) < caja.ranurasQueOcupa) {
      return caja.ranurasQueOcupa > 1 ? 'una caja doble necesita dos ranuras libres' : 'no hay ranuras libres';
    }

    caja.tomada = true;
    est.movimientos++;

    if (caja.tipo === 'martillo') {
      // El martillo no ocupa bandeja: rompe la zona tapiada y se gasta.
      for (var i = 0; i < est.pared.length; i++) {
        if (est.pared[i] === caja.seccion) est.pared[i] = 0;
      }
      caja.lista = true;
      est.completadas++;
      servir(est);
      return null;
    }

    var puestas = 0;
    for (var r = 0; r < est.ranuras.length && puestas < caja.ranurasQueOcupa; r++) {
      if (est.ranuras[r].abreEn <= est.completadas && est.ranuras[r].caja === null) {
        est.ranuras[r].caja = caja.id;
        puestas++;
      }
    }
    servir(est);
    return null;
  }

  // -------------------------------------------------------------- crear ---

  function relojLimite(ms) {
    var fin = Date.now() + (ms || 15000);
    return {
      vencido: function () {
        return Date.now() > fin;
      },
    };
  }

  /* No devuelve null: reintenta con semillas derivadas. */
  function crear(nivel, semilla, ms) {
    var objetivo = Variantes.nivelNumero(nivel);
    var est = null;
    for (var vuelta = 0; vuelta < 8 && !est; vuelta++) {
      var usada = vuelta === 0 ? semilla : String(semilla) + ':r' + vuelta;
      est = construir(objetivo, Rng.crear(usada));
      if (est) est.semilla = String(usada);
    }
    if (!est) return null;
    est.juego = 'hormigas';
    est.nivelReal = objetivo;
    est.nivel = Variantes.nivelNombre(objetivo);
    est.porTamano = true;
    est.catalogo = Catalogo.rejillas.hormigas;
    return est;
  }

  /* Repite el orden guardado, caja por caja. Si ese orden gana, el nivel se
     puede terminar: es la prueba que se exige antes de dar un nivel por bueno
     y la que usan las pruebas automaticas. */
  function seguirTestigo(est) {
    for (var i = 0; i < est.orden.length && !est.terminado; i++) {
      var id = est.orden[i];
      if (est.cajas[id].lista || est.cajas[id].tomada) continue;
      var vueltas = 0;
      // Puede hacer falta esperar a que otras cajas liberen ranura. Servir es
      // lo unico que destraba, asi que se insiste un par de veces.
      while (!sePuedeAbrir(est, est.cajas[id]) && vueltas < 4) {
        vueltas++;
        servir(est);
        if (est.terminado) break;
      }
      if (est.terminado) break;
      if (abrir(est, id)) return false;
    }
    servir(est);
    return est.terminado && !est.perdido;
  }

  function copiar(est) {
    var c = {};
    for (var k in est) c[k] = est[k];
    c.tablero = Int8Array.from(est.tablero);
    c.pared = Uint8Array.from(est.pared);
    c.pegado = Int32Array.from(est.pegado);
    c.cajas = est.cajas.map(function (x) {
      var y = {};
      for (var j in x) y[j] = x[j];
      return y;
    });
    c.ranuras = est.ranuras.map(function (x) {
      return { abreEn: x.abreEn, caja: x.caja };
    });
    return c;
  }

  return {
    COLORES: COLORES,
    LETRAS: LETRAS,
    desdeDibujo: desdeDibujo,
    dibujosDe: dibujosDe,
    NIVELES: NIVELES,
    crear: crear,
    construir: construir,
    abrir: abrir,
    servir: servir,
    alcanzables: alcanzables,
    alAlcanceDe: alAlcanceDe,
    sePuedeAbrir: sePuedeAbrir,
    aMano: aMano,
    estaAMano: estaAMano,
    ranurasLibres: ranurasLibres,
    quedanCubos: quedanCubos,
    atascado: atascado,
    puedeAvanzar: puedeAvanzar,
    seguirTestigo: seguirTestigo,
    copiar: copiar,
    dibujar: dibujar,
    simularTestigo: simularTestigo,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Hormigas;
