/* Interfaz compartida de todas las rejillas.

   Decisiones de uso, tomadas de como se juega de verdad en un telefono:
     - Notas (candidatos). Sin esto no se puede jugar sudoku en serio.
     - Dos formas de escribir: celda primero, o numero primero.
     - Teclado abajo, al alcance del pulgar, con cuantos faltan de cada digito.
     - Marcar errores al instante viene apagado. Comprobar es a peticion.
     - La pista nombra la tecnica. Solo revela el numero si se insiste.
     - Autoguardado: la partida se retoma donde quedo. */
var RejillaUI = (function () {
  'use strict';

  var VACIA = -1;
  var SVG = 'http://www.w3.org/2000/svg';

  // ------------------------------------------------------------ generador ---

  /* Intenta generar en un worker. Si no se puede (por ejemplo al abrir con
     doble clic, donde el navegador bloquea los workers), lo hace aqui mismo. */
  function Generador() {
    var worker = null;
    var siguienteId = 1;
    var pendientes = {};
    var roto = false;

    function arrancar() {
      if (worker || roto) return;
      try {
        worker = new Worker('../assets/js/worker-motor.js');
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

    return {
      generar: function (juego, nivel, semilla, cb) {
        arrancar();
        if (worker && !roto) {
          var id = siguienteId++;
          // Si el worker se queda colgado, se rehace aqui mismo. Mas vale un
          // parpadeo que una pantalla de "generando" para siempre.
          var guardia = setTimeout(function () {
            if (!pendientes[id]) return;
            delete pendientes[id];
            enElSitio(juego, nivel, semilla, cb);
          }, 25000);
          pendientes[id] = function (err, p) {
            clearTimeout(guardia);
            if (err) {
              roto = true;
              worker = null;
              return enElSitio(juego, nivel, semilla, cb);
            }
            cb(err, p);
          };
          worker.postMessage({ tipo: 'generar', id: id, juego: juego, nivel: nivel, semilla: semilla });
          return;
        }
        enElSitio(juego, nivel, semilla, cb);
      },
    };

    function enElSitio(juego, nivel, semilla, cb) {
      // Sin worker toca bloquear un instante. Se deja pintar antes el aviso.
      setTimeout(function () {
        try {
          var p = Variantes.crear(juego, nivel, semilla, 12000);
          if (!p) cb(new Error('sin-resultado'), null);
          else cb(null, p);
        } catch (e) {
          cb(e, null);
        }
      }, 30);
    }
  }

  var generador = new Generador();

  // ------------------------------------------------------------ utilidades ---

  function fila(i, lado) {
    return Math.floor(i / lado);
  }
  function col(i, lado) {
    return i % lado;
  }

  /* Candidatos simples: lo que queda tras descartar lo que ya hay en fila,
     columna y bloque. Es lo que apunta a lapiz una persona. */
  function candidatosSimples(def, celdas, i) {
    if (def.bloqueadas[i]) return [];
    var usados = Object.create(null);
    var vec = def.vecinos[i];
    for (var x = 0; x < vec.length; x++) {
      var v = celdas[vec[x]];
      if (v !== VACIA) usados[v] = 1;
    }
    var out = [];
    for (var k = 0; k < def.k; k++) if (!usados[k]) out.push(k);
    return out;
  }

  function nuevoSVG(etiqueta, props) {
    var n = document.createElementNS(SVG, etiqueta);
    for (var k in props) n.setAttribute(k, props[k]);
    return n;
  }

  // ------------------------------------------------------------- la clase ---

  function crear(config) {
    var raiz = config.raiz;
    var est = {
      p: null,
      def: null,
      celdas: null,
      notas: null,
      pila: [],
      rehacer: [],
      elegida: -1,
      modoNotas: false,
      digitoActivo: VACIA,
      malas: [],
      resaltadas: [],
      terminado: false,
      juego: null,
      nivel: null,
      pistasUsadas: 0,
    };

    var crono = Neuro.cronometro(function (ms) {
      if (refs.reloj) {
        refs.reloj.textContent = Neuro.ajuste('mostrarReloj') ? Neuro.reloj(ms) : '';
      }
    });

    var refs = {};

    // ---------------------------------------------------------- armazon ---

    raiz.innerHTML = '';
    var barra = Neuro.el('div', { clase: 'barra-juego' });
    refs.nivel = Neuro.el('span', { clase: 'etiqueta-nivel', texto: '' });
    refs.semilla = Neuro.el('span', { clase: 'marca', texto: '' });
    refs.reloj = Neuro.el('span', { clase: 'reloj', texto: '' });
    barra.appendChild(refs.nivel);
    barra.appendChild(refs.semilla);
    barra.appendChild(refs.reloj);

    refs.zona = Neuro.el('div', { clase: 'zona-rejilla' });
    refs.leyenda = Neuro.el('p', { clase: 'leyenda' });
    refs.controles = Neuro.el('div', { clase: 'controles' });
    var dentro = Neuro.el('div', { clase: 'controles-inner' });
    refs.acciones = Neuro.el('div', { clase: 'acciones' });
    refs.teclado = Neuro.el('div', { clase: 'teclado' });
    dentro.appendChild(refs.acciones);
    dentro.appendChild(refs.teclado);
    refs.controles.appendChild(dentro);

    var caja = Neuro.el('div', { clase: 'juego' }, [barra, refs.zona, refs.leyenda, refs.controles]);
    raiz.appendChild(caja);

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

      // Partida a medias del mismo juego y nivel: se retoma sin preguntar.
      if (!opciones.forzarNuevo) {
        var guardada = Neuro.leerPartida(juego);
        if (guardada && guardada.nivel === nivel && (!semilla || guardada.semilla === semilla)) {
          generador.generar(juego, nivel, guardada.semilla, function (err, p) {
            if (err || !p) {
              pintarFallo(err);
              return;
            }
            instalar(p, guardada);
          });
          mostrarGenerando('Retomando la partida');
          return;
        }
      }

      var sem = semilla || Rng.semillaAleatoria();
      mostrarGenerando('Generando un puzzle nuevo');
      generador.generar(juego, nivel, sem, function (err, p) {
        if (err || !p) {
          pintarFallo(err);
          return;
        }
        instalar(p, null);
      });
    }

    function mostrarGenerando(texto) {
      refs.zona.innerHTML = '';
      refs.zona.appendChild(
        Neuro.el('div', { clase: 'generando' }, [
          Neuro.el('p', { texto: texto }),
          Neuro.el('div', {
            html: '<span class="punto"></span><span class="punto"></span><span class="punto"></span>',
          }),
          Neuro.el('p', {
            clase: 'nota',
            texto: 'Cada puzzle sale al azar, y no aparece hasta que el motor comprueba que tiene una sola solucion.',
          }),
        ])
      );
      refs.teclado.innerHTML = '';
      refs.leyenda.textContent = '';
    }

    /* El generador tiene la salida garantizada, asi que aqui no deberia
       llegarse nunca. Si llega (un fallo raro del worker, por ejemplo), se
       reintenta solo con otra semilla en vez de dejar la pantalla muerta. */
    var reintentos = 0;

    function pintarFallo(err) {
      if (err && window.console) console.warn('generacion:', err);
      if (reintentos < 3) {
        reintentos++;
        mostrarGenerando('Reintentando con otra semilla');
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
          Neuro.el('p', { texto: 'Algo fallo al generar el puzzle.' }),
          Neuro.el('button', {
            clase: 'boton principal',
            texto: 'Probar otra vez',
            type: 'button',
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
      est.notas = new Int32Array(p.def.total);
      est.pila = [];
      est.rehacer = [];
      est.elegida = -1;
      est.malas = [];
      est.digitoActivo = VACIA;

      for (var i = 0; i < p.def.total; i++) est.celdas[i] = p.dadas[i];

      if (guardada && guardada.celdas && guardada.celdas.length === p.def.total) {
        for (var j = 0; j < p.def.total; j++) {
          if (p.dadas[j] === VACIA) est.celdas[j] = guardada.celdas[j];
          est.notas[j] = guardada.notas ? guardada.notas[j] || 0 : 0;
        }
        crono.poner(guardada.ms || 0);
        est.pistasUsadas = guardada.pistas || 0;
      }

      construirRejilla();
      construirTeclado();
      pintar();
      actualizarCabecera();
      crono.iniciar();
      if (config.alCargar) config.alCargar(p);
    }

    // --------------------------------------------------------- cabecera ---

    function actualizarCabecera() {
      var p = est.p;
      refs.nivel.textContent = p.nivel || est.nivel;
      refs.semilla.textContent = '#' + p.semilla;
      refs.reloj.textContent = Neuro.ajuste('mostrarReloj') ? Neuro.reloj(crono.ms()) : '';

      var partes = [];
      if (p.catalogo) partes.push(p.catalogo.resumen);
      if (p.juego === 'desigualdad') partes.push('El signo apunta siempre al menor.');
      if (p.juego === 'termo') partes.push('El circulo es el bulbo: de ahi en adelante los numeros suben.');
      if (p.juego === 'kenken' && p.soloJaulas === false) {
        partes.push(
          'Las jaulas de una sola celda te dan ese numero directo: hacen falta para que la solucion sea unica.'
        );
      }
      if (p.juego === 'kakuro' && p.reveladas) {
        partes.push(
          'Este kakuro sale con ' +
            p.reveladas +
            ' digito' +
            (p.reveladas === 1 ? '' : 's') +
            ' a la vista. Hacen falta para que la solucion sea unica.'
        );
      }
      if (p.nivelReal === 4 && !p.porTamano) {
        partes.push('En experto llega un punto sin deduccion directa: toca probar.');
      }
      refs.leyenda.textContent = partes.join(' ');
    }

    // --------------------------------------------------------- rejilla ---

    function construirRejilla() {
      var def = est.def;
      var lado = def.lado;
      refs.zona.innerHTML = '';

      var rejilla = Neuro.el('div', {
        clase: 'rejilla' + (def.caja ? ' con-cajas' : '') + (def.lineas.length ? ' binairo' : ''),
        role: 'grid',
        'aria-label': est.p.catalogo ? est.p.catalogo.nombre : 'Rejilla',
      });
      rejilla.style.setProperty('--lado', String(lado));

      // Cabeceras de kakuro: que suma va en cada celda negra.
      var cabeceras = Object.create(null);
      for (var q = 0; q < def.jaulas.length; q++) {
        var ja = def.jaulas[q];
        if (ja.cabecera === undefined) continue;
        if (!cabeceras[ja.cabecera]) cabeceras[ja.cabecera] = {};
        cabeceras[ja.cabecera][ja.orientacion] = ja.valor;
      }

      refs.celdas = [];
      for (var i = 0; i < def.total; i++) {
        var esNegra = !!def.bloqueadas[i];
        var c = Neuro.el('button', {
          clase: 'celda' + (esNegra ? ' bloqueada' : ''),
          type: 'button',
          'data-i': String(i),
        });
        if (esNegra) {
          c.disabled = true;
          var cab = cabeceras[i];
          if (cab) {
            c.className += ' cabecera';
            c.appendChild(Neuro.el('span', { clase: 'barra' }));
            if (cab.v) c.appendChild(Neuro.el('span', { clase: 'sv', texto: String(cab.v) }));
            if (cab.h) c.appendChild(Neuro.el('span', { clase: 'sh', texto: String(cab.h) }));
          }
        }
        if (def.caja) {
          var r = fila(i, lado);
          var co = col(i, lado);
          if (co % def.caja.ancho === def.caja.ancho - 1 && co !== lado - 1) {
            c.setAttribute('data-borde-der', '1');
          }
          if (r % def.caja.alto === def.caja.alto - 1 && r !== lado - 1) {
            c.setAttribute('data-borde-abajo', '1');
          }
        }
        refs.celdas.push(c);
        rejilla.appendChild(c);
      }

      rejilla.addEventListener('click', function (ev) {
        var b = ev.target.closest ? ev.target.closest('.celda') : null;
        if (!b || b.disabled) return;
        elegir(Number(b.getAttribute('data-i')));
      });

      rejilla.appendChild(capaDibujo(def));
      refs.rejilla = rejilla;
      refs.zona.appendChild(rejilla);
      ajustar();
    }

    /* El tamano de celda sale del hueco real que queda entre la barra de
       arriba y los mandos de abajo, no de un calculo con vw. */
    function ajustar() {
      if (!refs.rejilla || !est.def) return;
      Neuro.encajar(refs.rejilla, est.def.lado, est.def.lado, refs.zona, 52);
    }

    /* Jaulas, termometros y signos. Se dibujan en unidades de celda, asi que
       escalan solos con la rejilla. */
    function capaDibujo(def) {
      var lado = def.lado;
      var svg = nuevoSVG('svg', {
        class: 'capa',
        viewBox: '0 0 ' + lado + ' ' + lado,
        preserveAspectRatio: 'none',
        'aria-hidden': 'true',
      });

      // --- jaulas con borde punteado y etiqueta ---
      var dentroDe = Object.create(null);
      for (var q = 0; q < def.jaulas.length; q++) {
        var ja = def.jaulas[q];
        if (ja.cabecera !== undefined) continue; // kakuro usa cabeceras, no jaulas
        for (var z = 0; z < ja.celdas.length; z++) dentroDe[ja.celdas[z]] = q;
      }
      for (q = 0; q < def.jaulas.length; q++) {
        var jaula = def.jaulas[q];
        if (jaula.cabecera !== undefined) continue;
        var d = 0.09;
        var trozos = [];
        var minimo = Math.min.apply(null, jaula.celdas);
        for (z = 0; z < jaula.celdas.length; z++) {
          var i = jaula.celdas[z];
          var r = fila(i, lado);
          var c = col(i, lado);
          var arriba = r > 0 && dentroDe[i - lado] === q;
          var abajo = r < lado - 1 && dentroDe[i + lado] === q;
          var izq = c > 0 && dentroDe[i - 1] === q;
          var der = c < lado - 1 && dentroDe[i + 1] === q;
          var x0 = c + (izq ? 0 : d);
          var x1 = c + 1 - (der ? 0 : d);
          var y0 = r + (arriba ? 0 : d);
          var y1 = r + 1 - (abajo ? 0 : d);
          if (!arriba) trozos.push('M' + x0 + ' ' + (r + d) + 'L' + x1 + ' ' + (r + d));
          if (!abajo) trozos.push('M' + x0 + ' ' + (r + 1 - d) + 'L' + x1 + ' ' + (r + 1 - d));
          if (!izq) trozos.push('M' + (c + d) + ' ' + y0 + 'L' + (c + d) + ' ' + y1);
          if (!der) trozos.push('M' + (c + 1 - d) + ' ' + y0 + 'L' + (c + 1 - d) + ' ' + y1);
        }
        svg.appendChild(nuevoSVG('path', { class: 'jaula', d: trozos.join(' ') }));

        var etiqueta = String(jaula.valor);
        if (jaula.op && jaula.op !== '+' && jaula.op !== '=') etiqueta += jaula.op;
        else if (jaula.op === '+' && def.lado !== 9) etiqueta += '+';
        svg.appendChild(
          nuevoSVG('text', {
            class: 'etiqueta',
            x: col(minimo, lado) + 0.14,
            y: fila(minimo, lado) + 0.33,
          })
        ).textContent = etiqueta;
      }

      // --- termometros ---
      for (var t = 0; t < def.termos.length; t++) {
        var tm = def.termos[t];
        var puntos = tm.map(function (i) {
          return col(i, lado) + 0.5 + ' ' + (fila(i, lado) + 0.5);
        });
        svg.appendChild(
          nuevoSVG('path', { class: 'termo', d: 'M' + puntos.join('L') })
        );
        svg.appendChild(
          nuevoSVG('circle', {
            class: 'bulbo',
            cx: col(tm[0], lado) + 0.5,
            cy: fila(tm[0], lado) + 0.5,
            r: 0.3,
          })
        );
      }

      // --- signos mayor/menor, siempre apuntando al menor ---
      for (var m = 0; m < def.menores.length; m++) {
        var a = def.menores[m][0];
        var b = def.menores[m][1];
        var horizontal = Math.abs(a - b) === 1;
        var primero = Math.min(a, b);
        var aEsPrimero = a === primero;
        var rr = fila(primero, lado);
        var cc = col(primero, lado);
        var glifo = horizontal ? (aEsPrimero ? '‹' : '›') : aEsPrimero ? '∧' : '∨';
        var texto = nuevoSVG('text', {
          class: 'signo',
          x: horizontal ? cc + 1 : cc + 0.5,
          y: horizontal ? rr + 0.5 : rr + 1,
        });
        texto.textContent = glifo;
        svg.appendChild(texto);
      }

      return svg;
    }

    // --------------------------------------------------------- teclado ---

    function construirTeclado() {
      var def = est.def;
      refs.teclado.innerHTML = '';
      var teclas = def.k + 1;
      refs.teclado.style.setProperty('--teclas', String(def.k <= 5 ? teclas : Math.ceil(teclas / 2)));

      refs.botonesDigito = [];
      for (var v = 0; v < def.k; v++) {
        (function (valor) {
          var b = Neuro.el('button', {
            type: 'button',
            'aria-pressed': 'false',
            'aria-label': 'Poner ' + def.valores[valor],
            onclick: function () {
              pulsarDigito(valor);
            },
          });
          b.appendChild(Neuro.el('span', { texto: String(def.valores[valor]) }));
          b.appendChild(Neuro.el('span', { clase: 'restan', texto: '' }));
          refs.botonesDigito.push(b);
          refs.teclado.appendChild(b);
        })(v);
      }

      var borrar = Neuro.el('button', {
        clase: 'borrar',
        type: 'button',
        'aria-label': 'Borrar',
        html: '&#9003;',
        onclick: function () {
          pulsarDigito(VACIA);
        },
      });
      refs.teclado.appendChild(borrar);
    }

    function construirAcciones() {
      refs.acciones.innerHTML = '';
      refs.btnNotas = boton('Notas', '&#9998;', function () {
        est.modoNotas = !est.modoNotas;
        refs.btnNotas.classList.toggle('activo', est.modoNotas);
        refs.btnNotas.setAttribute('aria-pressed', est.modoNotas ? 'true' : 'false');
      });
      refs.btnNotas.setAttribute('aria-pressed', 'false');
      refs.btnDeshacer = boton('Deshacer', '&#8630;', deshacer);
      refs.btnPista = boton('Pista', '&#128161;', pedirPista);
      refs.btnComprobar = boton('Comprobar', '&#10003;', comprobar);
      [refs.btnNotas, refs.btnDeshacer, refs.btnPista, refs.btnComprobar].forEach(function (b) {
        refs.acciones.appendChild(b);
      });
    }

    function boton(texto, icono, accion) {
      return Neuro.el('button', { clase: 'boton', type: 'button', onclick: accion }, [
        Neuro.el('span', { clase: 'icono', html: icono, 'aria-hidden': 'true' }),
        Neuro.el('span', { texto: texto }),
      ]);
    }

    // ----------------------------------------------------------- jugar ---

    function elegir(i) {
      if (est.terminado) return;
      // Con "numero primero" el toque en la celda escribe el digito activo.
      if (Neuro.ajuste('numeroPrimero') && est.digitoActivo !== VACIA) {
        est.elegida = i;
        escribir(i, est.digitoActivo);
        return;
      }
      // Volver a tocar la misma celda la deja elegida. Perder la seleccion por
      // un toque de mas obliga a repetir el gesto.
      est.elegida = i;
      pintar();
    }

    function pulsarDigito(valor) {
      if (est.terminado) return;
      if (Neuro.ajuste('numeroPrimero') && valor !== VACIA) {
        est.digitoActivo = est.digitoActivo === valor ? VACIA : valor;
        pintar();
        return;
      }
      if (est.elegida < 0) return;
      escribir(est.elegida, valor);
    }

    function escribir(i, valor) {
      if (i < 0 || est.def.bloqueadas[i]) return;
      if (est.p.dadas[i] !== VACIA) return; // las pistas de salida no se tocan

      var antes = { i: i, valor: est.celdas[i], notas: est.notas[i] };

      if (valor === VACIA) {
        est.celdas[i] = VACIA;
        est.notas[i] = 0;
      } else if (est.modoNotas) {
        if (est.celdas[i] !== VACIA) est.celdas[i] = VACIA;
        est.notas[i] ^= 1 << valor;
      } else if (est.celdas[i] === valor) {
        est.celdas[i] = VACIA; // volver a pulsar lo mismo borra
      } else {
        est.celdas[i] = valor;
        est.notas[i] = 0;
        limpiarNotasVecinas(i, valor);
      }

      est.pila.push(antes);
      if (est.pila.length > 300) est.pila.shift();
      est.rehacer = [];
      est.malas = [];
      despuesDeJugada();
    }

    /* Al poner un numero, esa nota sobra en fila, columna y bloque. */
    function limpiarNotasVecinas(i, valor) {
      var vec = est.def.vecinos[i];
      var bit = 1 << valor;
      for (var x = 0; x < vec.length; x++) est.notas[vec[x]] &= ~bit;
    }

    function deshacer() {
      if (!est.pila.length) return;
      var paso = est.pila.pop();
      est.rehacer.push({ i: paso.i, valor: est.celdas[paso.i], notas: est.notas[paso.i] });
      est.celdas[paso.i] = paso.valor;
      est.notas[paso.i] = paso.notas;
      est.malas = [];
      est.terminado = false;
      despuesDeJugada();
    }

    function despuesDeJugada() {
      if (Neuro.ajuste('marcarErrores')) {
        est.malas = celdasErroneas();
      }
      pintar();
      guardarPartida();
      if (Motor.completo(est.def, est.celdas)) ganar();
    }

    function celdasErroneas() {
      var malas = Motor.conflictos(est.def, est.celdas);
      var set = Object.create(null);
      for (var i = 0; i < malas.length; i++) set[malas[i]] = 1;
      // La solucion es unica, asi que cualquier numero distinto es un error.
      for (var j = 0; j < est.def.total; j++) {
        if (est.celdas[j] !== VACIA && est.celdas[j] !== est.p.solucion[j]) set[j] = 1;
      }
      return Object.keys(set).map(Number);
    }

    function guardarPartida() {
      if (est.terminado) return;
      Neuro.guardarPartida(est.juego, {
        nivel: est.nivel,
        semilla: est.p.semilla,
        celdas: Array.prototype.slice.call(est.celdas),
        notas: Array.prototype.slice.call(est.notas),
        ms: crono.ms(),
        pistas: est.pistasUsadas,
      });
    }

    // ---------------------------------------------------------- pintar ---

    function pintar() {
      var def = est.def;
      var lado = def.lado;
      var sel = est.elegida;
      var valorSel = sel >= 0 ? est.celdas[sel] : VACIA;
      var resaltarIguales = Neuro.ajuste('resaltarIguales');
      var malas = Object.create(null);
      for (var m = 0; m < est.malas.length; m++) malas[est.malas[m]] = 1;
      var parientes = Object.create(null);
      if (sel >= 0) {
        var vec = def.vecinos[sel];
        for (var x = 0; x < vec.length; x++) parientes[vec[x]] = 1;
      }

      for (var i = 0; i < def.total; i++) {
        var c = refs.celdas[i];
        if (def.bloqueadas[i]) continue;
        var v = est.celdas[i];
        var clases = ['celda'];
        if (est.p.dadas[i] !== VACIA) clases.push('dada');
        else if (v !== VACIA) clases.push('puesta');
        if (parientes[i]) clases.push('pariente');
        if (resaltarIguales && v !== VACIA && valorSel !== VACIA && v === valorSel) {
          clases.push('mismo-valor');
        }
        if (malas[i]) clases.push('mala');
        if (i === sel) clases.push('elegida');
        if (est.resaltadas.indexOf(i) >= 0) clases.push('pista');
        if (def.lineas.length && v !== VACIA) clases.push('valor-' + def.valores[v]);
        c.className = clases.join(' ');

        // Contenido: el numero, o las notas si esta vacia.
        if (v !== VACIA) {
          c.textContent = String(def.valores[v]);
        } else if (est.notas[i]) {
          c.textContent = '';
          var rej = Neuro.el('span', { clase: 'notas' });
          for (var n = 0; n < def.k; n++) {
            rej.appendChild(
              Neuro.el('b', { texto: est.notas[i] & (1 << n) ? String(def.valores[n]) : '' })
            );
          }
          c.appendChild(rej);
        } else {
          c.textContent = '';
        }
        c.setAttribute(
          'aria-label',
          'Fila ' +
            (fila(i, lado) + 1) +
            ', columna ' +
            (col(i, lado) + 1) +
            ', ' +
            (v === VACIA ? 'vacia' : String(def.valores[v]))
        );
      }

      pintarTeclado();
      refs.btnDeshacer.disabled = !est.pila.length;
    }

    /* Cada tecla dice cuantos faltan de ese digito. Ahorra contar a mano. */
    function pintarTeclado() {
      if (!refs.botonesDigito) return;
      var def = est.def;
      var objetivo = def.lineas.length ? (def.lado * def.lado) / 2 : def.lado;
      var cuenta = new Array(def.k).fill(0);
      var huecos = 0;
      for (var i = 0; i < def.total; i++) {
        if (def.bloqueadas[i]) continue;
        if (est.celdas[i] === VACIA) huecos++;
        else cuenta[est.celdas[i]]++;
      }
      for (var v = 0; v < def.k; v++) {
        var b = refs.botonesDigito[v];
        var faltan = objetivo - cuenta[v];
        var lleno = faltan <= 0;
        b.classList.toggle('lleno', lleno && !def.jaulas.length);
        b.setAttribute('aria-pressed', est.digitoActivo === v ? 'true' : 'false');
        var marca = b.querySelector('.restan');
        if (marca) marca.textContent = faltan > 0 && faltan < 10 ? String(faltan) : '';
      }
      if (refs.contador) refs.contador.textContent = huecos + ' por llenar';
    }

    // ----------------------------------------------------------- pista ---

    function pedirPista() {
      if (est.terminado) return;
      var p = Motor.pista(est.def, est.celdas);
      est.pistasUsadas++;
      est.resaltadas = p.celdas || [];
      pintar();

      var botones = [{ texto: 'Entendido' }];
      if (p.celda !== undefined && p.valor !== undefined) {
        botones.unshift({
          texto: 'Poner el numero',
          principal: true,
          accion: function () {
            escribir(p.celda, p.valor);
            est.resaltadas = [];
            pintar();
          },
        });
      }
      Neuro.panel({
        titulo: p.titulo,
        texto: p.texto,
        botones: botones,
      });
      setTimeout(function () {
        est.resaltadas = [];
        if (!est.terminado) pintar();
      }, 7000);
    }

    function comprobar() {
      var malas = celdasErroneas();
      est.malas = malas;
      pintar();
      var puestas = 0;
      for (var i = 0; i < est.def.total; i++) {
        if (!est.def.bloqueadas[i] && est.celdas[i] !== VACIA) puestas++;
      }
      Neuro.panel({
        titulo: malas.length ? 'Hay ' + malas.length + ' en rojo' : 'Sin errores',
        texto: malas.length
          ? 'Esas celdas no cuadran con la unica solucion. El resto de lo que llevas esta bien.'
          : 'Todo lo que llevas puesto esta bien. Van ' + puestas + ' celdas.',
      });
    }

    // ------------------------------------------------------------ fin ---

    function ganar() {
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
          Neuro.el('strong', { texto: est.p.nivel }),
          Neuro.el('small', { texto: 'nivel' }),
        ]),
      ]);

      var cuerpo = Neuro.el('div', {}, [cifras]);
      if (est.p.tecnicas && est.p.tecnicas.length) {
        cuerpo.appendChild(
          Neuro.el('p', {
            clase: 'nota',
            texto:
              'Tecnicas que hacian falta: ' +
              est.p.tecnicas
                .map(function (t) {
                  return Motor.nombreTecnica(t);
                })
                .join(', ') +
              '.',
          })
        );
      }

      Neuro.panel({
        titulo: 'Resuelto',
        cuerpo: cuerpo,
        cerrarFuera: false,
        botones: [
          {
            texto: 'Otro puzzle',
            principal: true,
            accion: function () {
              cargar(est.juego, est.nivel, null, { forzarNuevo: true });
            },
          },
          { texto: 'Cerrar' },
        ],
      });
    }

    // -------------------------------------------------------- teclado fisico ---

    document.addEventListener('keydown', function (ev) {
      if (!est.def || est.terminado) return;
      if (ev.target && /input|textarea/i.test(ev.target.tagName)) return;
      var lado = est.def.lado;
      var mapa = { ArrowUp: -lado, ArrowDown: lado, ArrowLeft: -1, ArrowRight: 1 };
      if (mapa[ev.key] !== undefined) {
        ev.preventDefault();
        var destino = (est.elegida < 0 ? 0 : est.elegida) + mapa[ev.key];
        if (destino >= 0 && destino < est.def.total && !est.def.bloqueadas[destino]) {
          est.elegida = destino;
          pintar();
        }
        return;
      }
      if (ev.key === 'Backspace' || ev.key === 'Delete' || ev.key === '0') {
        if (est.def.k > 2 || ev.key !== '0') {
          ev.preventDefault();
          pulsarDigito(VACIA);
          return;
        }
      }
      if (ev.key === 'n') {
        refs.btnNotas.click();
        return;
      }
      var n = Number(ev.key);
      if (!isNaN(n)) {
        var idx = est.def.valores.indexOf(n);
        if (idx >= 0) {
          ev.preventDefault();
          pulsarDigito(idx);
        }
      }
    });

    Neuro.alRedimensionar(ajustar);
    window.addEventListener('beforeunload', guardarPartida);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        crono.pausar();
        guardarPartida();
      } else if (!est.terminado && est.def) {
        crono.iniciar();
      }
    });

    return {
      cargar: cargar,
      nuevo: function () {
        cargar(est.juego, est.nivel, null, { forzarNuevo: true });
      },
      reiniciar: function () {
        if (!est.p) return;
        for (var i = 0; i < est.def.total; i++) {
          est.celdas[i] = est.p.dadas[i];
          est.notas[i] = 0;
        }
        est.pila = [];
        est.malas = [];
        est.terminado = false;
        crono.poner(0);
        crono.iniciar();
        pintar();
        guardarPartida();
      },
      rellenarNotas: function () {
        if (!est.p) return;
        for (var i = 0; i < est.def.total; i++) {
          if (est.def.bloqueadas[i] || est.celdas[i] !== VACIA) continue;
          var cand = candidatosSimples(est.def, est.celdas, i);
          var m = 0;
          for (var j = 0; j < cand.length; j++) m |= 1 << cand[j];
          est.notas[i] = m;
        }
        pintar();
        guardarPartida();
      },
      estado: function () {
        return est;
      },
      repintar: pintar,
    };
  }

  return { crear: crear, candidatosSimples: candidatosSimples };
})();
