/* Interfaz de nonograma 2D y picross 3D.

   Con WebGL, el 3D se juega sobre el bloque mismo (nono-bloque.js): los
   numeros van en las caras, se toca para romper y se arrastra para girar.
   Lo que sigue describe la capa plana, que queda de respaldo para los
   equipos sin WebGL.

   Sin WebGL, el 3D se juega sobre una capa plana. Cada celda de la capa muestra, dentro,
   la pista de la linea que entra en la pantalla (el eje perpendicular), y en
   los margenes las pistas de las dos lineas que van por la capa. Asi se ven
   los tres ejes sin rotar nada, y todos los objetivos tactiles son iguales de
   grandes.

   La vista del solido se puede girar con el dedo, pero solo se mira: ahi no
   se juega.
   Esa es la linea que no se cruza. El problema de los toques fallidos del
   Picross 3D original venia de TOCAR en 3D, no de MIRAR en 3D, asi que girar
   para ver la figura no cuesta nada y devuelve la sensacion espacial. */
var NonoUI = (function () {
  'use strict';

  var VACIA = -1;
  var SVG = 'http://www.w3.org/2000/svg';

  function svg(etiqueta, props) {
    var n = document.createElementNS(SVG, etiqueta);
    for (var k in props) n.setAttribute(k, props[k]);
    return n;
  }

  // ------------------------------------------------------------ generador ---

  function Generador() {
    var worker = null;
    var roto = false;
    var siguienteId = 1;
    var pendientes = {};

    function arrancar() {
      if (worker || roto) return;
      try {
        worker = new Worker('../assets/js/worker-nono.js');
        worker.onmessage = function (ev) {
          var m = ev.data;
          var cb = pendientes[m.id];
          if (!cb) return;
          delete pendientes[m.id];
          if (m.tipo === 'listo') cb(null, m.puzzle);
          else cb(new Error(m.motivo || 'fallo'), null);
        };
        worker.onerror = function () {
          roto = true;
          worker = null;
        };
      } catch (e) {
        roto = true;
      }
    }

    function aqui(juego, nivel, semilla, cb) {
      setTimeout(function () {
        try {
          var p = Nono.crear(juego, nivel, semilla, 12000);
          cb(p ? null : new Error('sin-resultado'), p);
        } catch (e) {
          cb(e, null);
        }
      }, 30);
    }

    return {
      aqui: aqui,
      generar: function (juego, nivel, semilla, cb) {
        arrancar();
        if (worker && !roto) {
          var id = siguienteId++;
          var guardia = setTimeout(function () {
            if (!pendientes[id]) return;
            delete pendientes[id];
            aqui(juego, nivel, semilla, cb);
          }, 25000);
          pendientes[id] = function (err, p) {
            clearTimeout(guardia);
            // Si el worker se queja, se rehace aqui en vez de insistir con el.
            if (err) {
              roto = true;
              worker = null;
              return aqui(juego, nivel, semilla, cb);
            }
            cb(err, p);
          };
          worker.postMessage({ tipo: 'generar', id: id, juego: juego, nivel: nivel, semilla: semilla });
          return;
        }
        aqui(juego, nivel, semilla, cb);
      },
    };
  }

  var generador = new Generador();

  // --------------------------------------------------------------- clase ---

  function crear(config) {
    var raiz = config.raiz;
    var est = {
      p: null,
      def: null,
      celdas: null,
      pila: [],
      modo: 1, // 1 = llenar o pintar, 0 = marcar vacia o romper
      malas: [],
      terminado: false,
      juego: null,
      nivel: null,
      pistasUsadas: 0,
      eje: 'z',
      capa: 0,
      giro: 0, // 0 a 3: cuartos de vuelta de la vista isometrica
      desdeAbajo: false,
      arrastrando: false,
      valorArrastre: null,
      enBloque: false, // picross 3D jugado sobre el bloque
      corte: { eje: 'y', capas: 0 },
      resaltadas: [],
      fallos: 0,
    };

    var crono = Neuro.cronometro(function (ms) {
      if (refs.reloj) refs.reloj.textContent = Neuro.ajuste('mostrarReloj') ? Neuro.reloj(ms) : '';
    });

    var refs = {};
    var reintentos = 0;

    raiz.innerHTML = '';
    // Si la pagina trae su propio reloj en la barra de arriba, no se pinta la
    // fila de nivel y semilla ni la leyenda: las reglas viven en el menu.
    var conBarra = !config.reloj;
    var barra = Neuro.el('div', { clase: 'barra-juego' });
    refs.nivel = Neuro.el('span', { clase: 'etiqueta-nivel' });
    refs.semilla = Neuro.el('span', { clase: 'marca' });
    refs.reloj = Neuro.el('span', { clase: 'reloj' });
    barra.appendChild(refs.nivel);
    barra.appendChild(refs.semilla);
    barra.appendChild(refs.reloj);

    refs.capas = Neuro.el('div', { clase: 'capas-caja oculto' });
    refs.zona = Neuro.el('div', { clase: 'nono-zona' });
    refs.leyenda = Neuro.el('p', { clase: 'leyenda' });
    refs.controles = Neuro.el('div', { clase: 'controles' });
    var dentro = Neuro.el('div', { clase: 'controles-inner' });
    refs.modos = Neuro.el('div', { clase: 'modo-pintar' });
    refs.acciones = Neuro.el('div', { clase: 'acciones' });
    dentro.appendChild(refs.modos);
    dentro.appendChild(refs.acciones);
    refs.controles.appendChild(dentro);

    if (!conBarra) refs.reloj = config.reloj;
    raiz.appendChild(
      Neuro.el(
        'div',
        { clase: 'juego' },
        conBarra
          ? [barra, refs.capas, refs.zona, refs.leyenda, refs.controles]
          : [refs.zona, refs.capas, refs.controles]
      )
    );

    construirAcciones();

    // ------------------------------------------------------------ carga ---

    function cargar(juego, nivel, semilla, opciones) {
      opciones = opciones || {};
      est.juego = juego;
      est.nivel = nivel;
      est.terminado = false;
      est.pistasUsadas = 0;
      crono.pausar();
      crono.poner(0);

      if (!opciones.forzarNuevo) {
        var guardada = Neuro.leerPartida(juego);
        if (guardada && guardada.nivel === nivel) {
          esperando('Retomando la partida');
          generador.generar(juego, nivel, guardada.semilla, function (err, p) {
            if (err || !p) return pintarFallo(err);
            instalar(p, guardada);
          });
          return;
        }
      }
      var sem = semilla || Rng.semillaAleatoria();
      esperando('Generando un puzzle nuevo');
      generador.generar(juego, nivel, sem, function (err, p) {
        if (err || !p) return pintarFallo(err);
        instalar(p, null);
      });
    }

    function esperando(texto) {
      refs.zona.innerHTML = '';
      refs.capas.classList.add('oculto');
      refs.modos.innerHTML = '';
      refs.leyenda.textContent = '';
      refs.zona.appendChild(
        Neuro.el('div', { clase: 'generando' }, [
          Neuro.el('p', { texto: texto }),
          Neuro.el('div', {
            html: '<span class="punto"></span><span class="punto"></span><span class="punto"></span>',
          }),
          Neuro.el('p', {
            clase: 'nota',
            texto: 'La figura sale al azar, y no aparece hasta que el motor comprueba que tiene una sola solucion.',
          }),
        ])
      );
    }

    function pintarFallo(err) {
      if (err && window.console) console.warn('nono:', err);
      if (reintentos < 3) {
        reintentos++;
        esperando('Reintentando con otra semilla');
        generador.generar(est.juego, est.nivel, Rng.semillaAleatoria(), function (e2, p2) {
          if (e2 || !p2) return pintarFallo(e2);
          reintentos = 0;
          instalar(p2, null);
        });
        return;
      }
      reintentos = 0;
      refs.zona.innerHTML = '';
      refs.zona.appendChild(
        Neuro.el('div', { clase: 'generando' }, [
          Neuro.el('p', { texto: 'Algo fallo al generar la figura.' }),
          Neuro.el('button', {
            clase: 'boton principal',
            type: 'button',
            texto: 'Probar otra vez',
            onclick: function () {
              cargar(est.juego, est.nivel, null, { forzarNuevo: true });
            },
          }),
        ])
      );
    }

    function instalar(p, guardada) {
      Motor.preparar(p.def);
      est.p = p;
      est.def = p.def;
      est.celdas = new Int8Array(p.def.total);
      est.pila = [];
      est.malas = [];
      est.eje = 'z';
      est.capa = 0;
      est.giro = 0;
      est.desdeAbajo = false;
      est.corte = { eje: 'y', capas: 0 };
      est.resaltadas = [];
      est.fallos = 0;
      est.zoom = null; // cada puzzle empieza con su zoom por defecto
      est.enBloque = p.dims === 3 && !!window.NonoBloque && NonoBloque.hayWebGL();
      // En picross 3D el verbo principal es romper: se empieza en ese modo.
      // En el nonograma 2D es llenar.
      est.modo = p.dims === 3 ? 0 : 1;

      for (var i = 0; i < p.def.total; i++) est.celdas[i] = p.dadas[i];
      if (guardada && guardada.celdas && guardada.celdas.length === p.def.total) {
        for (var j = 0; j < p.def.total; j++) {
          if (p.dadas[j] === VACIA) est.celdas[j] = guardada.celdas[j];
        }
        crono.poner(guardada.ms || 0);
        est.pistasUsadas = guardada.pistas || 0;
      }

      indexarPistas();
      construirModos();
      if (est.enBloque) construirCorte();
      else if (p.dims === 3) construirCapas();
      else refs.capas.classList.add('oculto');
      construirRejilla();
      pintar();
      cabecera();
      crono.iniciar();
      if (config.alCargar) config.alCargar(p);
    }

    /* Guarda, por celda, a que pista pertenece en cada direccion. */
    function indexarPistas() {
      var def = est.def;
      est.porEje = { fila: {}, columna: {}, x: {}, y: {}, z: {} };
      for (var i = 0; i < def.pistas.length; i++) {
        var pi = def.pistas[i];
        var clave = pi.eje;
        if (!est.porEje[clave]) est.porEje[clave] = {};
        est.porEje[clave][pi.a + ':' + (pi.b === undefined ? '' : pi.b)] = pi;
      }
    }

    function cabecera() {
      var p = est.p;
      refs.nivel.textContent = p.nivel;
      refs.semilla.textContent = '#' + p.semilla;
      var partes = [];
      if (p.dims === 2) {
        partes.push('Los numeros dicen los trozos llenos de esa fila o columna, en orden.');
      } else {
        partes.push(
          est.enBloque
            ? 'Cada numero dice cuantos cubos de esa linea son de la figura. Circulo: en dos trozos. Cuadrado: en tres o mas.'
            : 'El numero dentro de cada celda es su linea hacia el fondo. El circulo significa dos trozos; el cuadrado, tres o mas.'
        );
      }
      if (p.reveladas) {
        partes.push(p.reveladas + ' celdas vienen ya resueltas: hacen falta para que la solucion sea unica.');
      }
      if (p.necesitaSuponer) {
        partes.push('En experto llega un punto sin deduccion directa: toca probar.');
      }
      refs.leyenda.textContent = partes.join(' ');
    }

    // ------------------------------------------------------------ capas ---

    /* Cuantas capas hay y que forma tiene cada una, segun el eje por el que
       se mira. Con cajas rectangulares ya no vale un unico "lado": una caja
       de 9x4x8 vista de frente da capas de 9x4, y vista desde arriba, de
       9x8. */
    function geo() {
      var p = est.p;
      // El nonograma mide lo que mide su dibujo: puede ser rectangular.
      if (p.dims === 2) return { cols: p.ancho || p.lado, filas: p.alto || p.lado, capas: 1 };
      var c = p.caja;
      if (est.eje === 'z') return { cols: c.x, filas: c.y, capas: c.z };
      if (est.eje === 'y') return { cols: c.x, filas: c.z, capas: c.y };
      return { cols: c.y, filas: c.z, capas: c.x };
    }

    function construirCapas() {
      refs.capas.innerHTML = '';
      refs.capas.classList.remove('oculto');

      var ejes = Neuro.el('div', { clase: 'segmentos', style: 'flex:2' });
      [
        { v: 'z', t: 'Frente' },
        { v: 'y', t: 'Arriba' },
        { v: 'x', t: 'Lado' },
      ].forEach(function (e) {
        ejes.appendChild(
          Neuro.el('button', {
            type: 'button',
            texto: e.t,
            'aria-pressed': est.eje === e.v ? 'true' : 'false',
            onclick: function () {
              est.eje = e.v;
              est.capa = 0;
              construirCapas();
              construirRejilla();
              pintar();
            },
          })
        );
      });

      var menos = Neuro.el('button', {
        type: 'button',
        html: '&#8249;',
        'aria-label': 'Capa anterior',
        onclick: function () {
          moverCapa(-1);
        },
      });
      var mas = Neuro.el('button', {
        type: 'button',
        html: '&#8250;',
        'aria-label': 'Capa siguiente',
        onclick: function () {
          moverCapa(1);
        },
      });
      refs.donde = Neuro.el('span', {
        clase: 'donde',
        texto: est.capa + 1 + ' / ' + geo().capas,
      });

      var fila1 = Neuro.el('div', { clase: 'capas', style: 'margin-bottom:6px' }, [ejes]);
      var fila2 = Neuro.el('div', { clase: 'capas' }, [menos, refs.donde, mas]);
      refs.capas.appendChild(fila1);
      refs.capas.appendChild(fila2);
    }

    function moverCapa(d) {
      var capas = geo().capas;
      est.capa = Math.max(0, Math.min(capas - 1, est.capa + d));
      if (refs.donde) refs.donde.textContent = est.capa + 1 + ' / ' + capas;
      construirRejilla();
      pintar();
    }

    /* Indice real de la celda que se ve en (col, fil) de la capa actual. */
    function celdaDeCapa(col, fil) {
      var caja = est.p.caja;
      if (est.eje === 'z') return Nono.idx3(col, fil, est.capa, caja);
      if (est.eje === 'y') return Nono.idx3(col, est.capa, fil, caja);
      return Nono.idx3(est.capa, col, fil, caja);
    }

    /* La pista de la linea que entra en la pantalla desde esa celda. */
    function pistaDeFondo(col, fil) {
      if (est.eje === 'z') return est.porEje.z[col + ':' + fil];
      if (est.eje === 'y') return est.porEje.y[col + ':' + fil];
      return est.porEje.x[col + ':' + fil];
    }

    function pistaDeFila(fil) {
      if (est.eje === 'z') return est.porEje.x[fil + ':' + est.capa];
      if (est.eje === 'y') return est.porEje.x[est.capa + ':' + fil];
      return est.porEje.y[est.capa + ':' + fil];
    }

    function pistaDeColumna(col) {
      if (est.eje === 'z') return est.porEje.y[col + ':' + est.capa];
      if (est.eje === 'y') return est.porEje.z[col + ':' + est.capa];
      return est.porEje.z[est.capa + ':' + col];
    }

    // ----------------------------------------------------------- bloque ---

    /* El corte: se elige un eje y cuantas capas se quitan desde fuera. Es lo
       que deja ver y tocar los cubos de dentro. */
    function construirCorte() {
      refs.capas.innerHTML = '';
      refs.capas.classList.remove('oculto');
      var caja = est.p.caja;
      var maximo = { x: caja.x, y: caja.y, z: caja.z };

      var ejes = Neuro.el('div', { clase: 'segmentos corte-ejes', role: 'group', 'aria-label': 'Eje del corte' });
      [
        { v: 'y', t: 'Arriba' },
        { v: 'z', t: 'Frente' },
        { v: 'x', t: 'Lado' },
      ].forEach(function (e) {
        ejes.appendChild(
          Neuro.el('button', {
            type: 'button',
            texto: e.t,
            'aria-pressed': est.corte.eje === e.v ? 'true' : 'false',
            onclick: function () {
              est.corte = { eje: e.v, capas: 0 };
              construirCorte();
              pintar();
            },
          })
        );
      });
      var tope = maximo[est.corte.eje] - 1;
      var rango = Neuro.el('input', {
        type: 'range',
        min: '0',
        max: String(tope),
        step: '1',
        'aria-label': 'Capas que se quitan',
      });
      rango.value = String(est.corte.capas);
      refs.donde = Neuro.el('span', { clase: 'donde', texto: textoCorte() });
      rango.addEventListener('input', function () {
        est.corte.capas = Number(rango.value);
        refs.donde.textContent = textoCorte();
        pintar();
      });
      refs.capas.appendChild(
        Neuro.el('div', { clase: 'capas corte' }, [
          Neuro.el('span', { clase: 'corte-rotulo', texto: 'Cortar' }),
          ejes,
          rango,
        ])
      );
    }

    function textoCorte() {
      return est.corte.capas ? '-' + est.corte.capas : '0';
    }

    function construirBloque() {
      if (refs.bloque) {
        refs.bloque.destruir();
        refs.bloque = null;
      }
      if (refs.solido) {
        refs.solido.destruir();
        refs.solido = null;
      }
      refs.zona.innerHTML = '';
      refs.celdas = [];
      refs.columnasTotales = 0;
      var lienzo = Neuro.el('div', { clase: 'bloque3d' });
      var recto = Neuro.el('button', {
        clase: 'bloque-boton',
        type: 'button',
        'aria-label': 'Volver a la vista inicial',
        title: 'Volver a la vista inicial',
        html:
          '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
          'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>' +
          '<path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>',
        onclick: function () {
          if (refs.bloque) refs.bloque.enderezar();
        },
      });
      refs.rejilla = Neuro.el('div', { clase: 'bloque-caja' }, [lienzo, recto]);
      refs.zona.appendChild(refs.rejilla);
      refs.bloque = NonoBloque.crear(lienzo, {
        caja: est.p.caja,
        pistas: est.def.pistas,
        alTocar: tocarCubo,
      });
      if (!refs.bloque) {
        // WebGL fallo al arrancar: se vuelve a la capa plana.
        est.enBloque = false;
        construirCapas();
        construirRejilla();
      }
    }

    /* Tocar un cubo. Romper un cubo de la figura no se deja: parpadea en
       rojo y cuenta como fallo, igual que un golpe en falso. Un cubo pintado
       esta protegido. Con el boton derecho, o Mayus, se usa el otro modo. */
    function tocarCubo(i, alterno) {
      if (est.terminado) return;
      var modo = alterno ? 1 - est.modo : est.modo;
      if (modo === 0) {
        if (est.celdas[i] === 1) {
          refs.bloque.destello(i, 'pintado');
          return;
        }
        if (est.p.solucion[i] === 1) {
          est.fallos++;
          refs.bloque.destello(i, 'mala');
          if (navigator.vibrate) navigator.vibrate(60);
          return;
        }
        aplicar(i, 0);
      } else {
        aplicar(i, est.celdas[i] === 1 ? VACIA : 1);
      }
    }

    // ---------------------------------------------------------- rejilla ---

    function construirRejilla() {
      if (est.enBloque) return construirBloque();
      var p = est.p;
      var g = geo();
      var cols = g.cols;
      var filas = g.filas;
      if (refs.solido) {
        refs.solido.destruir();
        refs.solido = null;
      }
      refs.zona.innerHTML = '';

      var rej = Neuro.el('div', {
        clase: 'nono' + (p.dims === 3 ? ' cubo' : ''),
        role: 'grid',
      });
      rej.style.setProperty('--lado', String(Math.max(cols, filas)));

      // Ancho del margen de pistas: se mide del puzzle, no se adivina.
      var maxFila = 1;
      var maxCol = 1;
      for (var q = 0; q < Math.max(cols, filas); q++) {
        var pf = p.dims === 2 ? est.porEje.fila[q + ':'] : pistaDeFila(q);
        var pc = p.dims === 2 ? est.porEje.columna[q + ':'] : pistaDeColumna(q);
        if (pf && pf.runs) maxFila = Math.max(maxFila, pf.runs.length || 1);
        if (pc && pc.runs) maxCol = Math.max(maxCol, pc.runs.length || 1);
      }
      if (p.dims === 3) {
        maxFila = 1;
        maxCol = 1;
      }
      var columnasExtra = maxFila * 0.75 + 0.6;
      var filasExtra = maxCol * 0.75 + 0.6;
      refs.columnasTotales = cols + columnasExtra;
      refs.filasTotales = filas + filasExtra;
      rej.style.setProperty('--pista-tam', p.dims === 2 ? 'calc(var(--celda) * 0.44)' : '11px');
      rej.style.gridTemplateColumns =
        'calc(var(--celda) * ' + columnasExtra.toFixed(2) + ') repeat(' + cols + ', var(--celda))';
      rej.style.gridTemplateRows =
        'calc(var(--celda) * ' + filasExtra.toFixed(2) + ') repeat(' + filas + ', var(--celda))';

      rej.appendChild(Neuro.el('div', { clase: 'esquina' }));

      var c, f;
      for (c = 0; c < cols; c++) {
        rej.appendChild(cajaPista(p.dims === 2 ? est.porEje.columna[c + ':'] : pistaDeColumna(c), 'columna'));
      }
      refs.celdas = [];
      for (f = 0; f < filas; f++) {
        rej.appendChild(cajaPista(p.dims === 2 ? est.porEje.fila[f + ':'] : pistaDeFila(f), 'fila'));
        for (c = 0; c < cols; c++) {
          var idx = p.dims === 2 ? f * cols + c : celdaDeCapa(c, f);
          var b = Neuro.el('button', {
            clase: 'celda',
            type: 'button',
            'data-i': String(idx),
            'data-c': String(c),
            'data-f': String(f),
          });
          if ((c + 1) % 5 === 0 && c !== cols - 1) b.classList.add('corte-der');
          if ((f + 1) % 5 === 0 && f !== filas - 1) b.classList.add('corte-abajo');
          if (p.dims === 3) {
            var pf3 = pistaDeFondo(c, f);
            b.appendChild(Neuro.el('span', { clase: 'numero', texto: pf3 ? String(pf3.n) : '' }));
            if (pf3 && pf3.grupos >= 2) {
              b.appendChild(
                Neuro.el('span', { clase: 'marcador' + (pf3.grupos >= 3 ? ' tres' : '') })
              );
            }
          }
          refs.celdas.push(b);
          rej.appendChild(b);
        }
      }

      conectarGestos(rej);
      refs.rejilla = rej;

      if (p.dims === 3) {
        refs.iso = svg('svg', { class: 'iso', viewBox: '0 0 100 100' });
        /* Con cajas grandes la rejilla necesita el ancho entero. Antes el
           cubo era de lado 3 a 6 y la vista del solido cabia al lado; con una
           capa de 9 columnas, ponerla al lado deja celdas de 18px, que no se
           aciertan con el dedo. Entonces baja y se queda en una tira. */
        est.apilado = cols > 6 || filas > 6;
        refs.zona.appendChild(
          Neuro.el('div', { clase: 'lado-a-lado' + (est.apilado ? ' apilado' : '') }, [
            rej,
            cajaIso(),
          ])
        );
      } else {
        /* Con 20 o 25 columnas la rejilla entera no cabe en un telefono con
           celdas que se puedan tocar. Va dentro de una vista que se desplaza,
           con las pistas fijas arriba y a la izquierda, como en las apps de
           nonogramas grandes. Un dedo pinta; dos dedos acercan y mueven. */
        refs.vista = Neuro.el('div', { clase: 'nono-vista' }, [rej]);
        refs.btnZoom = Neuro.el('button', {
          clase: 'nono-zoom',
          type: 'button',
          onclick: function () {
            alternarZoom();
          },
        });
        conectarZoom(refs.vista);
        refs.zona.appendChild(Neuro.el('div', { clase: 'nono-marco' }, [refs.vista, refs.btnZoom]));
      }
      ajustar();
    }

    /* La vista isometrica con sus mandos. Gira en cuartos de vuelta, que es
       lo que mantiene el dibujo isometrico limpio: con angulos intermedios los
       cubos dejan de encajar y se ve sucio. */
    function cajaIso() {
      var mandos = Neuro.el('div', { clase: 'iso-mandos' }, [
        Neuro.el('button', {
          clase: 'iso-boton',
          type: 'button',
          html: '&#8630;',
          'aria-label': 'Girar a la izquierda',
          onclick: function () {
            girar(-1);
          },
        }),
        Neuro.el('button', {
          clase: 'iso-boton',
          type: 'button',
          html: '&#9633;',
          'aria-label': 'Ver la figura a pantalla completa',
          onclick: abrirVisor,
        }),
        Neuro.el('button', {
          clase: 'iso-boton',
          type: 'button',
          html: '&#8631;',
          'aria-label': 'Girar a la derecha',
          onclick: function () {
            girar(1);
          },
        }),
      ]);
      // Con WebGL se dibuja el solido de verdad y se gira con el dedo. Sin
      // WebGL queda el dibujo isometrico en SVG, que gira en cuartos de vuelta.
      var lienzo = Neuro.el('div', { clase: 'zona3d-chica' });
      refs.solido = window.Nono3D ? Nono3D.crear(lienzo, est.p.caja) : null;
      var caja;
      if (refs.solido) {
        caja = Neuro.el('div', { clase: 'iso-caja' }, [lienzo, mandos]);
      } else {
        caja = Neuro.el('div', { clase: 'iso-caja' }, [refs.iso, mandos]);
        arrastrarParaGirar(refs.iso);
      }
      return caja;
    }

    function girar(d) {
      if (refs.solido) {
        refs.solido.girar((d * Math.PI) / 2, 0);
      } else {
        est.giro = (est.giro + d + 4) % 4;
      }
      if (refs.solidoGrande) refs.solidoGrande.girar((d * Math.PI) / 2, 0);
      pintarIso();
    }

    function voltear() {
      if (refs.solido) refs.solido.girar(0, Math.PI * 0.45);
      else est.desdeAbajo = !est.desdeAbajo;
      if (refs.solidoGrande) refs.solidoGrande.girar(0, Math.PI * 0.45);
      pintarIso();
    }

    /* Arrastrar sobre la vista la gira. Nunca escribe en el tablero: mirar no
       puede cambiar el puzzle. */
    function arrastrarParaGirar(destino) {
      var desdeX = null;
      var desdeY = null;
      var acumulado = 0;

      destino.addEventListener('pointerdown', function (ev) {
        desdeX = ev.clientX;
        desdeY = ev.clientY;
        acumulado = 0;
        if (destino.setPointerCapture) {
          try {
            destino.setPointerCapture(ev.pointerId);
          } catch (e) {
            /* da igual */
          }
        }
      });
      destino.addEventListener('pointermove', function (ev) {
        if (desdeX === null) return;
        ev.preventDefault();
        var dx = ev.clientX - desdeX;
        if (Math.abs(dx - acumulado) >= 36) {
          girar(dx > acumulado ? 1 : -1);
          acumulado = dx;
        }
      });
      function soltar(ev) {
        if (desdeX === null) return;
        var dy = ev.clientY - desdeY;
        // Un arrastre claro hacia arriba o abajo cambia el punto de vista.
        if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(ev.clientX - desdeX)) voltear();
        desdeX = null;
        desdeY = null;
      }
      destino.addEventListener('pointerup', soltar);
      destino.addEventListener('pointercancel', function () {
        desdeX = null;
        desdeY = null;
      });
    }

    /* Pantalla completa para darle vueltas a la figura sin jugar. */
    function abrirVisor() {
      var grande = null;
      var lienzoGrande = null;
      if (window.Nono3D && Nono3D.hayWebGL()) {
        lienzoGrande = Neuro.el('div', { clase: 'zona3d-grande' });
      } else {
        grande = svg('svg', { class: 'iso grande', viewBox: '0 0 100 100' });
        refs.isoGrande = grande;
        arrastrarParaGirar(grande);
      }

      var mandos = Neuro.el('div', { clase: 'visor-mandos' }, [
        Neuro.el('button', {
          clase: 'boton',
          type: 'button',
          html: '&#8630;',
          'aria-label': 'Girar a la izquierda',
          onclick: function () {
            girar(-1);
          },
        }),
        Neuro.el('button', {
          clase: 'boton',
          type: 'button',
          texto: 'Dar la vuelta',
          onclick: voltear,
        }),
        Neuro.el('button', {
          clase: 'boton',
          type: 'button',
          html: '&#8631;',
          'aria-label': 'Girar a la derecha',
          onclick: function () {
            girar(1);
          },
        }),
      ]);

      var fondo = Neuro.el('div', { clase: 'visor' }, [
        Neuro.el('div', { clase: 'visor-caja' }, [
          lienzoGrande || grande,
          Neuro.el('p', {
            clase: 'nota',
            texto: 'Arrastra para girar, o desliza arriba y abajo para dar la vuelta. Aqui solo se mira: la figura no se toca.',
          }),
          mandos,
          Neuro.el('button', {
            clase: 'boton principal ancho',
            type: 'button',
            texto: 'Volver al puzzle',
            onclick: cerrarVisor,
          }),
        ]),
      ]);

      function cerrarVisor() {
        if (fondo.parentNode) fondo.parentNode.removeChild(fondo);
        if (refs.solidoGrande) {
          refs.solidoGrande.destruir();
          refs.solidoGrande = null;
        }
        refs.isoGrande = null;
        document.removeEventListener('keydown', alTeclado);
      }
      function alTeclado(ev) {
        if (ev.key === 'Escape') cerrarVisor();
        if (ev.key === 'ArrowLeft') girar(-1);
        if (ev.key === 'ArrowRight') girar(1);
      }
      fondo.addEventListener('click', function (ev) {
        if (ev.target === fondo) cerrarVisor();
      });
      document.addEventListener('keydown', alTeclado);
      document.body.appendChild(fondo);
      if (lienzoGrande) {
        refs.solidoGrande = Nono3D.crear(lienzoGrande, est.p.caja);
        if (refs.solidoGrande) refs.solidoGrande.pintar(est.celdas, null);
      } else {
        dibujarIso(grande, 160);
      }
    }

    /* El tamano de celda sale del hueco que queda de verdad. En 3D la vista
       isometrica va al lado, asi que la rejilla se queda con menos ancho. */
    function ajustar() {
      if (est.enBloque && refs.bloque) return refs.bloque.medir();
      if (!refs.rejilla || !refs.columnasTotales) return;
      var hueco = refs.zona;
      var anchoUtil = hueco.clientWidth;
      var altoUtil = hueco.clientHeight;
      if (est.p && est.p.dims === 3) {
        var vista = hueco.querySelector('.iso-caja');
        if (vista) {
          var r = vista.getBoundingClientRect();
          // Apilada quita alto; al lado quita ancho.
          if (est.apilado) altoUtil -= r.height + 12;
          else anchoUtil -= r.width + 12;
        }
      }
      if (est.p && est.p.dims === 2 && refs.vista) return ajustarVista();
      var celda = Math.floor(
        Math.min((anchoUtil - 8) / refs.columnasTotales, (altoUtil - 8) / refs.filasTotales)
      );
      /* 22px es el suelo. Antes era 13, y 13px no se aciertan con el dedo:
         con cajas grandes la rejilla se encogia hasta ahi sin avisar. Si no
         cabe, que se note en el tamano de la caja, no en el del dedo. */
      celda = Math.max(22, Math.min(celda, 34));
      refs.rejilla.style.setProperty('--celda', celda + 'px');
      if (refs.solido) refs.solido.medir();
    }

    // ------------------------------------------------------------- zoom ---

    var CELDA_MAX = 44;
    var CELDA_CERCA = 26; // lo que se toca bien con el dedo

    /* La celda que hace caber la rejilla entera en la vista. */
    function celdaQueCabe() {
      var v = refs.vista;
      var ancho = (v.clientWidth || 320) - 6;
      var alto = (v.clientHeight || 320) - 6;
      return Math.floor(Math.min(ancho / refs.columnasTotales, alto / refs.filasTotales));
    }

    /* Sin zoom elegido: si cabe con celdas que se tocan bien, se ve entera.
       Si no, se empieza de cerca y se desplaza. */
    function ajustarVista() {
      var cabe = celdaQueCabe();
      var celda = est.zoom ? est.zoom : cabe >= 22 ? Math.min(cabe, 34) : CELDA_CERCA;
      celda = Math.max(Math.min(cabe, 22), Math.min(celda, CELDA_MAX));
      ponerCelda(celda);
    }

    function ponerCelda(celda) {
      refs.celda = celda;
      refs.rejilla.style.setProperty('--celda', celda + 'px');
      var cabe = celdaQueCabe();
      var todo = celda <= cabe;
      refs.vista.classList.toggle('entera', todo);
      if (refs.btnZoom) {
        // Si cabe entera con celdas buenas, el boton sobra.
        refs.btnZoom.hidden = cabe >= CELDA_CERCA;
        refs.btnZoom.innerHTML = todo ? icono(ICONO_LUPA_MAS) : icono(ICONO_VER_TODO);
        refs.btnZoom.setAttribute('aria-label', todo ? 'Acercar' : 'Ver todo');
        refs.btnZoom.title = todo ? 'Acercar' : 'Ver todo';
      }
    }

    var ICONO_LUPA_MAS = '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M11 8v6M8 11h6"/>';
    var ICONO_VER_TODO = '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>';

    /* Cambia el zoom dejando quieto el punto de la rejilla que esta en
       (px, py) de la vista. Sin punto, se usa el centro. */
    function zoomA(celda, px, py) {
      var v = refs.vista;
      var antes = refs.celda || celda;
      var cabe = celdaQueCabe();
      celda = Math.max(Math.min(cabe, 22), Math.min(CELDA_MAX, celda));
      if (px === undefined) {
        px = v.clientWidth / 2;
        py = v.clientHeight / 2;
      }
      var cx = v.scrollLeft + px;
      var cy = v.scrollTop + py;
      est.zoom = celda;
      ponerCelda(celda);
      var k = celda / antes;
      v.scrollLeft = cx * k - px;
      v.scrollTop = cy * k - py;
    }

    function alternarZoom() {
      var cabe = celdaQueCabe();
      if (refs.celda > cabe) zoomA(cabe);
      else zoomA(Math.max(CELDA_CERCA, refs.celda + 1));
    }

    /* Dos dedos: pellizcar acerca o aleja, y mover los dos desplaza. Si el
       segundo dedo llega justo despues del primero, lo que pinto el primero
       se deshace: el gesto era un pellizco, no un trazo. Con raton, la rueda
       desplaza y con Ctrl acerca. */
    function conectarZoom(v) {
      var toques = Object.create(null);
      var pinza = null;

      function dos() {
        var ids = Object.keys(toques);
        if (ids.length < 2) return null;
        var a = toques[ids[0]];
        var b = toques[ids[1]];
        var caja = v.getBoundingClientRect();
        return {
          d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          x: (a.x + b.x) / 2 - caja.left,
          y: (a.y + b.y) / 2 - caja.top,
        };
      }

      v.addEventListener(
        'pointerdown',
        function (ev) {
          if (ev.pointerType === 'mouse') return;
          // El primer dedo de un gesto nuevo: se olvidan los de antes. Un dedo
          // que se solto fuera de la vista no avisa, y se quedaba contado.
          if (ev.isPrimary) {
            toques = Object.create(null);
            pinza = null;
          }
          toques[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
          if (Object.keys(toques).length < 2) return;
          ev.stopPropagation(); // el segundo dedo no pinta
          ev.preventDefault();
          if (est.arrastrando && est.trazo && Date.now() - est.trazo.t < 450) {
            var hubo = false;
            while (est.pila.length > est.trazo.pila) {
              var paso = est.pila.pop();
              est.celdas[paso.i] = paso.antes;
              hubo = true;
            }
            if (hubo) {
              pintar();
              guardar();
            }
          }
          est.arrastrando = false;
          var m = dos();
          pinza = {
            d0: m.d,
            celda0: refs.celda,
            sl: v.scrollLeft + m.x,
            st: v.scrollTop + m.y,
          };
        },
        true
      );

      v.addEventListener(
        'pointermove',
        function (ev) {
          if (!toques[ev.pointerId]) return;
          toques[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
          if (!pinza) return;
          ev.stopPropagation();
          ev.preventDefault();
          var m = dos();
          if (!m) return;
          var cabe = celdaQueCabe();
          var celda = Math.round(
            Math.max(Math.min(cabe, 22), Math.min(CELDA_MAX, (pinza.celda0 * m.d) / pinza.d0))
          );
          if (celda !== refs.celda) {
            est.zoom = celda;
            ponerCelda(celda);
          }
          var k = celda / pinza.celda0;
          v.scrollLeft = pinza.sl * k - m.x;
          v.scrollTop = pinza.st * k - m.y;
        },
        true
      );

      function fuera(ev) {
        delete toques[ev.pointerId];
        if (Object.keys(toques).length < 2) pinza = null;
      }
      v.addEventListener('pointerup', fuera, true);
      v.addEventListener('pointercancel', fuera, true);

      v.addEventListener(
        'wheel',
        function (ev) {
          if (!ev.ctrlKey) return;
          ev.preventDefault();
          var caja = v.getBoundingClientRect();
          zoomA(refs.celda * (ev.deltaY < 0 ? 1.12 : 0.89), ev.clientX - caja.left, ev.clientY - caja.top);
        },
        { passive: false }
      );
    }

    function cajaPista(pista, clase) {
      var caja = Neuro.el('div', { clase: 'pista ' + clase });
      if (!pista) return caja;
      if (pista.runs) {
        if (!pista.runs.length) caja.appendChild(Neuro.el('b', { texto: '0' }));
        else {
          pista.runs.forEach(function (n) {
            caja.appendChild(Neuro.el('b', { texto: String(n) }));
          });
        }
      } else {
        caja.appendChild(Neuro.el('b', { texto: String(pista.n) }));
        if (pista.grupos >= 2) {
          caja.appendChild(Neuro.el('span', { texto: pista.grupos >= 3 ? '□' : '○' }));
        }
      }
      caja._pista = pista;
      return caja;
    }

    // ----------------------------------------------------------- gestos ---

    /* Un toque cambia la celda. Arrastrar sigue pintando con el mismo valor
       que se decidio en la primera, que es como se pinta un nonograma de
       verdad y evita tener que dar toques uno a uno. */
    function conectarGestos(rej) {
      function celdaEn(ev) {
        var t = document.elementFromPoint(ev.clientX, ev.clientY);
        return t && t.classList && t.classList.contains('celda') ? t : null;
      }

      rej.addEventListener('pointerdown', function (ev) {
        if (est.terminado) return;
        var b = ev.target.closest ? ev.target.closest('.celda') : null;
        if (!b) return;
        ev.preventDefault();
        var i = Number(b.getAttribute('data-i'));
        est.valorArrastre = siguienteValor(i);
        est.arrastrando = true;
        est.trazo = { pila: est.pila.length, t: Date.now() };
        aplicar(i, est.valorArrastre);
      });

      rej.addEventListener('pointermove', function (ev) {
        if (!est.arrastrando || est.terminado) return;
        ev.preventDefault();
        var b = celdaEn(ev);
        if (!b) return;
        aplicar(Number(b.getAttribute('data-i')), est.valorArrastre);
      });

      function soltar() {
        est.arrastrando = false;
        est.valorArrastre = null;
      }
      rej.addEventListener('pointerup', soltar);
      rej.addEventListener('pointercancel', soltar);
      rej.addEventListener('pointerleave', soltar);
    }

    /* Al tocar: si la celda ya tiene el valor del modo, se borra. */
    function siguienteValor(i) {
      return est.celdas[i] === est.modo ? VACIA : est.modo;
    }

    function aplicar(i, valor) {
      if (est.p.dadas[i] !== VACIA) return;
      if (est.celdas[i] === valor) return;
      est.pila.push({ i: i, antes: est.celdas[i] });
      if (est.pila.length > 600) est.pila.shift();
      est.celdas[i] = valor;
      est.malas = [];
      pintar();
      guardar();
      if (gano()) terminar();
    }

    function deshacer() {
      if (!est.pila.length) return;
      var paso = est.pila.pop();
      est.celdas[paso.i] = paso.antes;
      est.malas = [];
      est.terminado = false;
      pintar();
      guardar();
    }

    // ----------------------------------------------------------- pintar ---

    function pintar() {
      var p = est.p;
      if (est.enBloque && refs.bloque) {
        refs.bloque.pintar({
          celdas: est.celdas,
          malas: est.malas,
          resaltadas: est.resaltadas,
          corte: est.corte,
        });
        if (refs.btnDeshacer) refs.btnDeshacer.disabled = !est.pila.length;
        return;
      }
      var malas = Object.create(null);
      for (var m = 0; m < est.malas.length; m++) malas[est.malas[m]] = 1;

      for (var k = 0; k < refs.celdas.length; k++) {
        var b = refs.celdas[k];
        var i = Number(b.getAttribute('data-i'));
        var v = est.celdas[i];
        b.classList.toggle('llena', v === 1);
        b.classList.toggle('marcada', p.dims === 2 && v === 0);
        b.classList.toggle('rota', p.dims === 3 && v === 0);
        b.classList.toggle('dada', p.dadas[i] !== VACIA);
        b.classList.toggle('mala', !!malas[i]);
        b.setAttribute('aria-pressed', v === 1 ? 'true' : 'false');
        // Resuelto: cada celda llena toma el color de su dibujo.
        var color = est.terminado && p.colores ? p.colores[i] : null;
        b.classList.toggle('revelada', !!(est.terminado && p.colores));
        b.style.background = color || '';
      }
      if (refs.rejilla) {
        refs.rejilla.classList.toggle('a-color', !!(est.terminado && p.colores));
        /* En el plano, "Marcar vacia" es el modo que no se espera: el marco
           de la rejilla lo dice, cerca de donde se toca. Sin esto, un toque
           ponia una X donde se queria llenar. */
        refs.rejilla.classList.toggle('modo-marcar', p.dims === 2 && est.modo === 0);
      }

      pintarEstadoPistas();
      if (p.dims === 3) pintarIso();
      if (refs.btnDeshacer) refs.btnDeshacer.disabled = !est.pila.length;
    }

    /* Apaga las pistas ya cumplidas y marca en rojo las imposibles. */
    function pintarEstadoPistas() {
      var cajas = refs.rejilla.querySelectorAll('.pista');
      for (var i = 0; i < cajas.length; i++) {
        var caja = cajas[i];
        var pista = caja._pista;
        if (!pista) continue;
        var llenas = 0;
        var completa = true;
        var patron = [];
        for (var j = 0; j < pista.celdas.length; j++) {
          var v = est.celdas[pista.celdas[j]];
          if (v === VACIA) {
            completa = false;
            patron.push(0);
          } else {
            patron.push(v);
            if (v === 1) llenas++;
          }
        }
        var objetivo = pista.runs ? pista.runs.reduce(sumar, 0) : pista.n;
        var reales = Motor.gruposDeLinea(patron);
        var lista =
          completa &&
          (pista.runs
            ? reales.join(',') === pista.runs.join(',')
            : llenas === pista.n && cuadraMarcador(reales.length, pista.grupos));
        caja.classList.toggle('lista', !!lista);
        caja.classList.toggle('rota', llenas > objetivo);
      }
    }

    function sumar(a, b) {
      return a + b;
    }

    function cuadraMarcador(vistos, marcador) {
      return marcador >= 3 ? vistos >= 3 : vistos === marcador;
    }

    /* Vista isometrica: cubos que siguen en pie, de atras hacia delante.
       El giro se hace en cuartos de vuelta remapeando las coordenadas, no con
       angulos intermedios: asi los cubos siguen encajando perfectos. */
    function giradas(x, y, z, caja) {
      var ax = x;
      var ay = y;
      var g = est.giro;
      if (g === 1) {
        ax = y;
        ay = caja.x - 1 - x;
      } else if (g === 2) {
        ax = caja.x - 1 - x;
        ay = caja.y - 1 - y;
      } else if (g === 3) {
        ax = caja.y - 1 - y;
        ay = x;
      }
      var az = est.desdeAbajo ? caja.z - 1 - z : z;
      return [ax, ay, az];
    }

    function pintarIso() {
      // La capa en la que se trabaja se resalta en el solido: es la unica
      // forma de saber donde estas sin contar capas a mano.
      var capaViva = [];
      if (est.p && est.p.dims === 3) {
        var gv = geo();
        for (var c = 0; c < gv.cols; c++) {
          for (var f = 0; f < gv.filas; f++) capaViva.push(celdaDeCapa(c, f));
        }
      }
      if (refs.solido) refs.solido.pintar(est.celdas, capaViva);
      else dibujarIso(refs.iso, 100);
      if (refs.solidoGrande) refs.solidoGrande.pintar(est.celdas, null);
      else if (refs.isoGrande) dibujarIso(refs.isoGrande, 160);
    }

    function dibujarIso(destino, escala) {
      if (!destino || !est.p) return;
      var caja = est.p.caja;
      destino.setAttribute('viewBox', '0 0 ' + escala + ' ' + escala);
      while (destino.firstChild) destino.removeChild(destino.firstChild);

      // La caja no es cubica: el dibujo se escala por el eje que mas ocupa.
      var mayor = Math.max(caja.x + caja.y, caja.z * 1.4);
      var w = escala / (mayor * 0.9);
      var h = w * 0.58;
      var cx = escala / 2;
      var cy = escala * 0.16 + ((caja.x + caja.y) * h) / 2;

      var orden = [];
      for (var z = 0; z < caja.z; z++) {
        for (var y = 0; y < caja.y; y++) {
          for (var x = 0; x < caja.x; x++) {
            if (est.celdas[Nono.idx3(x, y, z, caja)] === 0) continue; // roto
            var g = giradas(x, y, z, caja);
            orden.push({
              i: Nono.idx3(x, y, z, caja),
              x: g[0],
              y: g[1],
              z: g[2],
            });
          }
        }
      }
      // Pintor: lo de mas atras primero, ya con las coordenadas giradas.
      orden.sort(function (a, b) {
        return a.x + a.y - a.z - (b.x + b.y - b.z);
      });

      for (var k = 0; k < orden.length; k++) {
        var c = orden[k];
        var px = cx + (c.x - c.y) * (w / 2);
        var py = cy + (c.x + c.y) * (h / 2) - c.z * h * 1.05;
        destino.appendChild(cubo(px, py, w, h, est.celdas[c.i] === VACIA));
      }
    }

    function cubo(px, py, w, h, duda) {
      var g = svg('g', { class: duda ? 'duda' : '' });
      var mw = w / 2;
      var mh = h / 2;
      var alto = h * 1.05;
      g.appendChild(
        svg('polygon', {
          class: 'cara-sup borde',
          points: [px, py - mh, px + mw, py, px, py + mh, px - mw, py].join(' '),
        })
      );
      g.appendChild(
        svg('polygon', {
          class: 'cara-izq borde',
          points: [px - mw, py, px, py + mh, px, py + mh + alto, px - mw, py + alto].join(' '),
        })
      );
      g.appendChild(
        svg('polygon', {
          class: 'cara-der borde',
          points: [px + mw, py, px, py + mh, px, py + mh + alto, px + mw, py + alto].join(' '),
        })
      );
      return g;
    }

    // ------------------------------------------------------------- modos ---

    function construirModos() {
      refs.modos.innerHTML = '';
      var tresD = est.p.dims === 3;
      var opciones = tresD
        ? [
            { v: 0, t: 'Romper', solida: false },
            { v: 1, t: 'Pintar', solida: true },
          ]
        : [
            { v: 1, t: 'Llenar', solida: true },
            { v: 0, t: 'Marcar vacia', solida: false },
          ];
      refs.botonesModo = [];
      opciones.forEach(function (o) {
        var b = Neuro.el('button', {
          type: 'button',
          'aria-pressed': est.modo === o.v ? 'true' : 'false',
          'data-v': String(o.v),
          onclick: function () {
            est.modo = o.v;
            refs.botonesModo.forEach(function (x) {
              x.setAttribute('aria-pressed', Number(x.getAttribute('data-v')) === est.modo ? 'true' : 'false');
            });
            pintar();
          },
        });
        b.appendChild(Neuro.el('span', { clase: 'muestra' + (o.solida ? ' solida' : '') }));
        b.appendChild(Neuro.el('span', { texto: o.t }));
        refs.botonesModo.push(b);
        refs.modos.appendChild(b);
      });
    }

    function construirAcciones() {
      refs.acciones.innerHTML = '';
      refs.btnDeshacer = boton('Deshacer', icono('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'), deshacer);
      refs.btnPista = boton(
        'Pista',
        icono('<path d="M9.5 18h5"/><path d="M10.5 21h3"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>'),
        pedirPista
      );
      refs.btnComprobar = boton('Comprobar', icono('<path d="M5 12.5l4.5 4.5L19 7.5"/>'), comprobar);
      refs.btnLimpiar = boton('Vaciar', icono('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>'), limpiar);
      refs.acciones.appendChild(refs.btnDeshacer);
      refs.acciones.appendChild(refs.btnPista);
      refs.acciones.appendChild(refs.btnComprobar);
      refs.acciones.appendChild(refs.btnLimpiar);
    }

    function icono(trazos) {
      return (
        '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
        'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + trazos + '</svg>'
      );
    }

    function boton(texto, icono, accion) {
      return Neuro.el('button', { clase: 'boton', type: 'button', onclick: accion }, [
        Neuro.el('span', { clase: 'icono', html: icono, 'aria-hidden': 'true' }),
        Neuro.el('span', { texto: texto }),
      ]);
    }

    function limpiar() {
      Neuro.panel({
        titulo: 'Vaciar el tablero?',
        texto: 'Se borra todo lo que llevas, menos las celdas que venian resueltas.',
        botones: [
          {
            texto: 'Si, vaciar',
            accion: function () {
              for (var i = 0; i < est.def.total; i++) est.celdas[i] = est.p.dadas[i];
              est.pila = [];
              est.malas = [];
              est.terminado = false;
              pintar();
              guardar();
            },
          },
          { texto: 'Cancelar', principal: true },
        ],
      });
    }

    // ------------------------------------------------------------ pista ---

    /* La pista senala una linea donde todavia queda deduccion directa, y dice
       de cual se trata. No revela la figura. */
    function pedirPista() {
      if (est.terminado) return;
      var def = est.def;
      var errores = celdasErroneas();
      if (errores.length) {
        est.malas = errores;
        pintar();
        return Neuro.panel({
          titulo: 'Primero hay un error',
          texto: 'Hay ' + errores.length + ' celdas que no cuadran con la unica solucion. Estan en rojo.',
        });
      }

      // Se busca la linea mas facil de avanzar: la que mas celdas fija.
      var mejor = null;
      for (var i = 0; i < def.pistas.length; i++) {
        var p = def.pistas[i];
        var avance = cuantoAvanza(p);
        if (avance > 0 && (!mejor || avance > mejor.avance)) {
          mejor = { pista: p, avance: avance };
        }
      }
      est.pistasUsadas++;
      if (!mejor) {
        return Neuro.panel({
          titulo: 'Aqui toca probar',
          texto: 'No queda ninguna linea que se resuelva sola. Elige una celda dudosa, supon que va llena y mira si todo encaja.',
        });
      }

      var p2 = mejor.pista;
      var donde = nombreDeLinea(p2);
      if (est.enBloque) {
        // En el bloque, la linea se ilumina: nombrarla por coordenadas no
        // sirve de nada a quien mira cubos.
        est.resaltadas = p2.celdas.slice();
        pintar();
        setTimeout(function () {
          est.resaltadas = [];
          if (!est.terminado) pintar();
        }, 6000);
        donde = 'la linea en amarillo';
      }
      Neuro.panel({
        titulo: 'Mira ' + donde,
        texto:
          'Esa linea tiene ' +
          mejor.avance +
          (mejor.avance === 1 ? ' celda que ya se puede decidir' : ' celdas que ya se pueden decidir') +
          ' sin mirar nada mas. Compara lo que pide con lo que ya hay puesto.',
        botones: [
          {
            texto: 'Resolver esa linea',
            principal: true,
            accion: function () {
              resolverLinea(p2);
            },
          },
          { texto: 'Lo intento yo' },
        ],
      });
    }

    function nombreDeLinea(p) {
      if (p.eje === 'fila') return 'la fila ' + (p.a + 1);
      if (p.eje === 'columna') return 'la columna ' + (p.a + 1);
      return 'la linea ' + p.eje.toUpperCase() + ' en ' + (p.a + 1) + ', ' + (p.b + 1);
    }

    /* Cuantas celdas de esa linea quedan fijadas si se la mira sola. */
    function cuantoAvanza(pista) {
      var sub = { pistas: [pista] };
      var t = Motor.resolverLogico(unaLinea(pista), estadoDeLinea(pista), 1);
      if (!t.fijo) return 0;
      var n = 0;
      for (var i = 0; i < pista.celdas.length; i++) {
        if (est.celdas[pista.celdas[i]] === VACIA && t.fijo[i] !== VACIA) n++;
      }
      return n;
    }

    /* Una definicion de una sola linea, para razonar sobre ella aislada. */
    function unaLinea(pista) {
      var n = pista.celdas.length;
      var celdas = [];
      for (var i = 0; i < n; i++) celdas.push(i);
      var def = {
        lado: n,
        total: n,
        valores: [0, 1],
        grupos: [],
        pistas: [
          pista.runs
            ? { celdas: celdas, runs: pista.runs }
            : { celdas: celdas, n: pista.n, grupos: pista.grupos },
        ],
      };
      Motor.preparar(def);
      return def;
    }

    function estadoDeLinea(pista) {
      var a = new Int8Array(pista.celdas.length);
      for (var i = 0; i < pista.celdas.length; i++) a[i] = est.celdas[pista.celdas[i]];
      return a;
    }

    function resolverLinea(pista) {
      var def = unaLinea(pista);
      var r = Motor.resolverLogico(def, estadoDeLinea(pista), 1);
      if (!r.fijo) return;
      for (var i = 0; i < pista.celdas.length; i++) {
        if (est.celdas[pista.celdas[i]] === VACIA && r.fijo[i] !== VACIA) {
          aplicar(pista.celdas[i], r.fijo[i]);
        }
      }
    }

    // -------------------------------------------------------- comprobar ---

    function celdasErroneas() {
      var malas = [];
      for (var i = 0; i < est.def.total; i++) {
        var v = est.celdas[i];
        if (v === VACIA) continue;
        if (v !== est.p.solucion[i]) malas.push(i);
      }
      return malas;
    }

    function comprobar() {
      var malas = celdasErroneas();
      est.malas = malas;
      pintar();
      var puestas = 0;
      for (var i = 0; i < est.def.total; i++) if (est.celdas[i] === 1) puestas++;
      Neuro.panel({
        titulo: malas.length ? 'Hay ' + malas.length + ' en rojo' : 'Sin errores',
        texto: malas.length
          ? 'Esas celdas no cuadran con la unica solucion. El resto esta bien.'
          : 'Todo lo que llevas esta bien. Van ' + puestas + ' celdas llenas.',
      });
    }

    /* 2D: gana cuando las celdas llenas coinciden con la figura; las cruces
       son solo apuntes. 3D: cuando no queda ningun cubo de sobra en pie. */
    function gano() {
      var p = est.p;
      for (var i = 0; i < est.def.total; i++) {
        var debe = p.solucion[i];
        var hay = est.celdas[i];
        if (p.dims === 2) {
          if (debe === 1 && hay !== 1) return false;
          if (debe === 0 && hay === 1) return false;
        } else {
          if (debe === 0 && hay !== 0) return false;
          if (debe === 1 && hay === 0) return false;
        }
      }
      return true;
    }

    function guardar() {
      if (est.terminado) return;
      Neuro.guardarPartida(est.juego, {
        nivel: est.nivel,
        semilla: est.p.semilla,
        celdas: Array.prototype.slice.call(est.celdas),
        ms: crono.ms(),
        pistas: est.pistasUsadas,
      });
    }

    function terminar() {
      if (est.terminado) return;
      est.terminado = true;
      var ms = crono.parar();
      Neuro.borrarPartida(est.juego);
      Neuro.registrar(est.juego, {
        completado: 1,
        ms: ms,
        nivel: est.nivel,
        pistas: est.pistasUsadas,
      });
      // Al ganar se deja la figura limpia a la vista.
      for (var i = 0; i < est.def.total; i++) est.celdas[i] = est.p.solucion[i];
      est.malas = [];
      pintar();
      // Y entera: un dibujo de 25x25 visto de cerca no se reconoce.
      if (est.p.dims === 2 && refs.vista && refs.celda) zoomA(celdaQueCabe());

      var cifras = Neuro.el('div', { clase: 'cifras' }, [
        Neuro.el('div', {}, [
          Neuro.el('strong', { texto: Neuro.reloj(ms) }),
          Neuro.el('small', { texto: 'tiempo' }),
        ]),
        Neuro.el('div', {}, [
          Neuro.el('strong', { texto: String(est.pistasUsadas) }),
          Neuro.el('small', { texto: 'pistas' }),
        ]),
        Neuro.el('div', {}, [
          Neuro.el('strong', {
            texto:
              est.p.dims === 3
                ? est.p.caja.x + '×' + est.p.caja.y + '×' + est.p.caja.z
                : (est.p.ancho || est.p.lado) + '×' + (est.p.alto || est.p.lado),
          }),
          Neuro.el('small', { texto: 'tamaño' }),
        ]),
      ]);

      var cuerpo = Neuro.el('div', {}, [cifras]);
      if (est.p.nombre) {
        cuerpo.appendChild(
          Neuro.el('p', { clase: 'nota', texto: 'La figura era: ' + est.p.nombre + '.' })
        );
      }

      Neuro.panel({
        titulo: 'Resuelto',
        cuerpo: cuerpo,
        cerrarFuera: false,
        botones: [
          {
            texto: 'Otra figura',
            principal: true,
            accion: function () {
              cargar(est.juego, est.nivel, null, { forzarNuevo: true });
            },
          },
          { texto: 'Cerrar' },
        ],
      });
    }

    document.addEventListener('keydown', function (ev) {
      if (!est.def || est.terminado) return;
      if (ev.key === 'z' || ev.key === 'Z') deshacer();
      if (est.p && est.p.dims === 3 && est.enBloque && refs.bloque) {
        var giros = { ArrowLeft: [-0.3, 0], ArrowRight: [0.3, 0], ArrowUp: [0, -0.3], ArrowDown: [0, 0.3] };
        if (giros[ev.key]) {
          ev.preventDefault();
          refs.bloque.girar(giros[ev.key][0], giros[ev.key][1]);
        }
        if (ev.key === ' ') {
          ev.preventDefault();
          est.modo = 1 - est.modo;
          construirModos();
          pintar();
        }
      } else if (est.p && est.p.dims === 3) {
        if (ev.key === 'ArrowLeft') moverCapa(-1);
        if (ev.key === 'ArrowRight') moverCapa(1);
      }
    });

    Neuro.alRedimensionar(ajustar);
    window.addEventListener('beforeunload', guardar);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        crono.pausar();
        guardar();
      } else if (!est.terminado && est.def) {
        crono.iniciar();
      }
    });

    return {
      cargar: cargar,
      nuevo: function () {
        cargar(est.juego, est.nivel, null, { forzarNuevo: true });
      },
      estado: function () {
        return est;
      },
      comprobar: function () {
        if (est.p) comprobar();
      },
      vaciar: function () {
        if (est.p) limpiar();
      },
      leyenda: function () {
        return refs.leyenda.textContent;
      },
      semilla: function () {
        return est.p ? est.p.semilla : '';
      },
      repintar: pintar,
    };
  }

  return { crear: crear };
})();
