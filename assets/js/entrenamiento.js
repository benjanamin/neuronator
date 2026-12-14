/* Los siete juegos de atencion y memoria.

   Todos comparten el mismo contrato: se montan en una zona, avisan del estado
   y al terminar devuelven un resultado. Todos se adaptan solos: si va bien
   suben, si va mal bajan. Nadie se queda atascado ni se aburre.

   Honestidad: cada juego entrena lo que entrena. La mejora se nota en la
   tarea entrenada; el salto a la vida diaria es mas limitado de lo que
   promete la publicidad del genero. */
var Entrenamiento = (function () {
  'use strict';

  function el(t, p, h) {
    return Neuro.el(t, p, h);
  }

  /* Reloj de cuenta atras compartido. Siempre se puede abandonar. */
  function temporizador(ms, alTerminar, alLatir) {
    var fin = Date.now() + ms;
    var tic = setInterval(function () {
      var queda = fin - Date.now();
      if (alLatir) alLatir(Math.max(0, queda));
      if (queda <= 0) {
        clearInterval(tic);
        alTerminar();
      }
    }, 100);
    return {
      parar: function () {
        clearInterval(tic);
      },
      queda: function () {
        return Math.max(0, fin - Date.now());
      },
    };
  }

  function media(lista) {
    if (!lista.length) return 0;
    var s = 0;
    for (var i = 0; i < lista.length; i++) s += lista[i];
    return s / lista.length;
  }

  // =========================================================== n-back ===

  var NBack = {
    nombre: 'N-back',
    resumen: 'Marca cuando lo de ahora coincide con lo de N pasos atras.',
    entrena: 'Memoria de trabajo',
    reglas:
      'Se van encendiendo casillas, una cada vez. Tienes que marcar cuando la casilla de ahora es la misma que la de N turnos atras. Con N igual a 2, comparas con la penultima. Suena facil y no lo es: hay que ir actualizando la lista mental en cada turno. Si aciertas mucho, N sube solo.',
    crear: function (ctx) {
      var N = ctx.cargarNivel('nback', 2);
      var PAUSA = 2400;
      var TURNOS = 20 + N;
      var historia = [];
      var turno = 0;
      var aciertos = 0;
      var fallos = 0;
      var perdidos = 0;
      var respondido = false;
      var tic = null;
      var vivo = true;

      var casillas = [];
      var rejilla = el('div', { clase: 'nback-rejilla' });
      for (var i = 0; i < 9; i++) {
        var c = el('div', { clase: 'nback-casilla' });
        casillas.push(c);
        rejilla.appendChild(c);
      }
      ctx.zona.appendChild(rejilla);
      ctx.zona.appendChild(
        el('p', { clase: 'pie-juego', texto: 'Marca si la casilla es la misma que hace ' + N + '.' })
      );

      var boton = el('button', {
        clase: 'boton principal ancho grande',
        type: 'button',
        texto: 'Igual que hace ' + N,
        onclick: marcar,
      });
      ctx.acciones.appendChild(boton);
      ctx.marcador(estadoTexto());

      function marcar() {
        if (respondido || turno === 0 || !vivo) return;
        respondido = true;
        var esIgual = historia.length > N && historia[historia.length - 1] === historia[historia.length - 1 - N];
        if (esIgual) {
          aciertos++;
          boton.classList.add('bien');
        } else {
          fallos++;
          boton.classList.add('mal');
        }
        ctx.marcador(estadoTexto());
      }

      function estadoTexto() {
        return [
          { valor: 'N = ' + N, pie: 'nivel' },
          { valor: turno + '/' + TURNOS, pie: 'turno' },
          { valor: String(aciertos), pie: 'aciertos' },
          { valor: String(fallos + perdidos), pie: 'fallos' },
        ];
      }

      function paso() {
        if (!vivo) return;
        // Cierra el turno anterior: si tocaba marcar y no se marco, es fallo.
        if (turno > 0 && !respondido) {
          var tocaba = historia.length > N && historia[historia.length - 1] === historia[historia.length - 1 - N];
          if (tocaba) perdidos++;
        }
        boton.classList.remove('bien', 'mal');
        casillas.forEach(function (c) {
          c.classList.remove('viva');
        });

        if (turno >= TURNOS) return fin();
        turno++;
        respondido = false;

        // Un tercio de las veces se fuerza la coincidencia, si no casi nunca sale.
        var siguiente;
        if (historia.length > N && Math.random() < 0.32) {
          siguiente = historia[historia.length - N];
        } else {
          siguiente = Math.floor(Math.random() * 9);
        }
        historia.push(siguiente);
        casillas[siguiente].classList.add('viva');
        ctx.marcador(estadoTexto());
        tic = setTimeout(paso, PAUSA);
      }

      function fin() {
        vivo = false;
        var posibles = aciertos + perdidos;
        var acierto = posibles ? aciertos / posibles : 1;
        // Se ajusta N para la proxima: ni aburrido ni imposible.
        var nuevoN = N;
        if (acierto >= 0.8 && fallos <= 2 && posibles >= 3) nuevoN = Math.min(5, N + 1);
        else if (acierto < 0.5 || fallos > 5) nuevoN = Math.max(1, N - 1);
        ctx.guardarNivel('nback', nuevoN);

        ctx.terminar({
          acierto: acierto,
          cifras: [
            { valor: String(aciertos), pie: 'marcadas bien' },
            { valor: String(perdidos), pie: 'se te pasaron' },
            { valor: String(fallos), pie: 'marcadas de mas' },
          ],
          nota:
            nuevoN > N
              ? 'Siguiente ronda con N = ' + nuevoN + '. Subiste de nivel.'
              : nuevoN < N
              ? 'Siguiente ronda con N = ' + nuevoN + ', para afianzar.'
              : 'Siguiente ronda otra vez con N = ' + N + '.',
          extra: { n: N },
        });
      }

      tic = setTimeout(paso, 900);
      return {
        parar: function () {
          vivo = false;
          clearTimeout(tic);
        },
      };
    },
  };

  // =========================================================== stroop ===

  var COLORES = [
    { nombre: 'ROJO', css: '#e2615b' },
    { nombre: 'VERDE', css: '#6bbf7a' },
    { nombre: 'AZUL', css: '#6aa6e8' },
    { nombre: 'AMARILLO', css: '#e4b363' },
  ];

  var Stroop = {
    nombre: 'Stroop',
    resumen: 'Responde el color de la tinta, no la palabra.',
    entrena: 'Control inhibitorio',
    reglas:
      'Aparece el nombre de un color escrito con tinta de otro color. Tienes que responder el color de la TINTA, no lo que pone. Leer es automatico, asi que hay que frenar esa respuesta antes de contestar. Ese freno es justo el musculo que cuesta con TDAH.',
    crear: function (ctx) {
      var DURACION = 75000;
      var aciertos = 0;
      var fallos = 0;
      var tiempos = [];
      var desde = 0;
      var actual = null;
      var vivo = true;

      var palabra = el('div', { clase: 'stroop-palabra' });
      ctx.zona.appendChild(palabra);
      ctx.zona.appendChild(
        el('p', { clase: 'pie-juego', texto: 'De que color esta escrita?' })
      );

      var fila = el('div', { clase: 'stroop-botones' });
      COLORES.forEach(function (c, i) {
        fila.appendChild(
          el('button', {
            type: 'button',
            texto: c.nombre.charAt(0) + c.nombre.slice(1).toLowerCase(),
            style: 'border-color:' + c.css + ';color:' + c.css,
            onclick: function () {
              responder(i);
            },
          })
        );
      });
      ctx.acciones.appendChild(fila);

      var reloj = temporizador(DURACION, fin, function (queda) {
        ctx.marcador([
          { valor: Math.ceil(queda / 1000) + 's', pie: 'queda' },
          { valor: String(aciertos), pie: 'aciertos' },
          { valor: String(fallos), pie: 'fallos' },
          { valor: tiempos.length ? Math.round(media(tiempos)) + 'ms' : '-', pie: 'reaccion' },
        ]);
      });

      function siguiente() {
        if (!vivo) return;
        var texto = Math.floor(Math.random() * COLORES.length);
        var tinta = Math.floor(Math.random() * COLORES.length);
        // Dos de cada tres veces no coinciden: ahi esta el conflicto.
        if (Math.random() < 0.66 && tinta === texto) tinta = (tinta + 1) % COLORES.length;
        actual = tinta;
        palabra.textContent = COLORES[texto].nombre;
        palabra.style.color = COLORES[tinta].css;
        desde = Date.now();
      }

      function responder(i) {
        if (!vivo || !desde) return;
        if (i === actual) {
          aciertos++;
          tiempos.push(Date.now() - desde);
        } else {
          fallos++;
        }
        desde = 0;
        palabra.textContent = '';
        setTimeout(siguiente, 180);
      }

      function fin() {
        if (!vivo) return;
        vivo = false;
        reloj.parar();
        var total = aciertos + fallos;
        ctx.terminar({
          acierto: total ? aciertos / total : 0,
          cifras: [
            { valor: String(aciertos), pie: 'aciertos' },
            { valor: String(fallos), pie: 'fallos' },
            { valor: tiempos.length ? Math.round(media(tiempos)) + ' ms' : '-', pie: 'reaccion media' },
          ],
          nota: 'La reaccion media baja con la practica. Mirala en Progreso.',
          extra: { ms_reaccion: Math.round(media(tiempos)) },
        });
      }

      siguiente();
      return {
        parar: function () {
          vivo = false;
          reloj.parar();
        },
      };
    },
  };

  // ========================================================== calculo ===

  var Calculo = {
    nombre: 'Calculo en cadena',
    resumen: 'Operaciones una tras otra, sin anotar nada.',
    entrena: 'Atencion sostenida',
    reglas:
      'Sale un numero y despues una operacion cada vez: mas tres, por dos, menos siete. Hay que ir llevando el total en la cabeza, sin escribir. Al final se escribe el resultado. La cadena se alarga cuando aciertas.',
    crear: function (ctx) {
      var largo = ctx.cargarNivel('calculo', 4);
      var RONDAS = 5;
      var ronda = 0;
      var aciertos = 0;
      var vivo = true;
      var tic = null;
      var resultado = 0;

      var pantalla = el('div', { clase: 'calculo-pantalla' });
      ctx.zona.appendChild(pantalla);
      var pie = el('p', { clase: 'pie-juego', texto: 'Sigue la cuenta de cabeza.' });
      ctx.zona.appendChild(pie);

      var caja = el('input', {
        clase: 'calculo-campo',
        type: 'number',
        inputmode: 'numeric',
        'aria-label': 'Resultado',
      });
      var enviar = el('button', {
        clase: 'boton principal grande',
        type: 'button',
        texto: 'Comprobar',
        onclick: comprobar,
      });
      var formulario = el('div', { clase: 'calculo-respuesta oculto' }, [caja, enviar]);
      ctx.acciones.appendChild(formulario);
      caja.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') comprobar();
      });

      function marcador() {
        ctx.marcador([
          { valor: ronda + '/' + RONDAS, pie: 'ronda' },
          { valor: String(largo), pie: 'pasos' },
          { valor: String(aciertos), pie: 'aciertos' },
        ]);
      }

      function nuevaCadena() {
        if (!vivo) return;
        if (ronda >= RONDAS) return fin();
        ronda++;
        marcador();
        formulario.classList.add('oculto');
        caja.value = '';

        var pasos = [];
        resultado = 2 + Math.floor(Math.random() * 18);
        pasos.push(String(resultado));
        for (var i = 0; i < largo; i++) {
          var op = Math.random();
          if (op < 0.4) {
            var a = 2 + Math.floor(Math.random() * 12);
            resultado += a;
            pasos.push('+ ' + a);
          } else if (op < 0.78) {
            var b = 2 + Math.floor(Math.random() * Math.max(2, Math.min(12, resultado - 1)));
            resultado -= b;
            pasos.push('- ' + b);
          } else if (op < 0.92) {
            resultado *= 2;
            pasos.push('x 2');
          } else {
            // Solo divide si parte exacta: nada de decimales de castigo.
            if (resultado % 2 === 0 && resultado > 3) {
              resultado /= 2;
              pasos.push(': 2');
            } else {
              resultado += 5;
              pasos.push('+ 5');
            }
          }
        }
        reproducir(pasos, 0);
      }

      function reproducir(pasos, i) {
        if (!vivo) return;
        if (i >= pasos.length) {
          pantalla.textContent = '?';
          pantalla.classList.add('pregunta');
          formulario.classList.remove('oculto');
          caja.focus();
          return;
        }
        pantalla.classList.remove('pregunta');
        pantalla.textContent = pasos[i];
        tic = setTimeout(function () {
          pantalla.textContent = '';
          tic = setTimeout(function () {
            reproducir(pasos, i + 1);
          }, 180);
        }, i === 0 ? 1300 : 1150);
      }

      function comprobar() {
        if (!vivo || formulario.classList.contains('oculto')) return;
        var valor = Number(caja.value);
        var bien = caja.value !== '' && valor === resultado;
        if (bien) aciertos++;
        pantalla.classList.remove('pregunta');
        pantalla.textContent = bien ? String(resultado) : resultado + ' (dijiste ' + (caja.value || '-') + ')';
        pantalla.style.color = bien ? 'var(--ok)' : 'var(--mal)';
        formulario.classList.add('oculto');
        tic = setTimeout(function () {
          pantalla.style.color = '';
          nuevaCadena();
        }, bien ? 900 : 2200);
      }

      function fin() {
        vivo = false;
        var acierto = aciertos / RONDAS;
        var nuevo = largo;
        if (acierto >= 0.8) nuevo = Math.min(10, largo + 1);
        else if (acierto < 0.4) nuevo = Math.max(2, largo - 1);
        ctx.guardarNivel('calculo', nuevo);
        ctx.terminar({
          acierto: acierto,
          cifras: [
            { valor: aciertos + '/' + RONDAS, pie: 'cadenas' },
            { valor: String(largo), pie: 'pasos por cadena' },
          ],
          nota:
            nuevo > largo
              ? 'La proxima vez la cadena sube a ' + nuevo + ' pasos.'
              : nuevo < largo
              ? 'La proxima baja a ' + nuevo + ' pasos.'
              : 'Siguiente ronda con los mismos ' + largo + ' pasos.',
          extra: { pasos: largo },
        });
      }

      nuevaCadena();
      return {
        parar: function () {
          vivo = false;
          clearTimeout(tic);
        },
      };
    },
  };

  // =========================================================== lectura ===

  var Lectura = {
    nombre: 'Lectura y retencion',
    resumen: 'Lee un texto, desaparece y luego vienen las preguntas.',
    entrena: 'Lectura larga',
    reglas:
      'Se muestra un texto de un par de parrafos. Cuando termines, el texto desaparece y empiezan las preguntas. No se puede volver atras: ese es el punto. El scroll corto entrena justo lo contrario, releer un trozo sin llegar a sostener la idea.',
    crear: function (ctx) {
      var textos = (window.Datos && Datos.lecturas && Datos.lecturas.textos) || [];
      if (!textos.length) {
        ctx.zona.appendChild(el('p', { clase: 'pie-juego', texto: 'No hay textos cargados.' }));
        return { parar: function () {} };
      }
      var elegido = Neuro.sinRepetir(
        'lectura',
        textos.map(function (t) {
          return t.id;
        })
      );
      var texto = textos[0];
      for (var ti = 0; ti < textos.length; ti++) {
        if (textos[ti].id === elegido) texto = textos[ti];
      }
      var fase = 'leyendo';
      var pregunta = 0;
      var aciertos = 0;
      var desde = Date.now();
      var vivo = true;

      var caja = el('div', { clase: 'lectura' });
      ctx.zona.appendChild(caja);

      function pintarTexto() {
        caja.innerHTML = '';
        caja.appendChild(el('h2', { texto: texto.titulo }));
        texto.texto.split('\n\n').forEach(function (p) {
          caja.appendChild(el('p', { texto: p.trim() }));
        });
        ctx.acciones.innerHTML = '';
        ctx.acciones.appendChild(
          el('button', {
            clase: 'boton principal ancho grande',
            type: 'button',
            texto: 'Ya lo lei, a las preguntas',
            onclick: empezarPreguntas,
          })
        );
        ctx.marcador([
          { valor: String(texto.texto.split(/\s+/).length), pie: 'palabras' },
          { valor: String(texto.preguntas.length), pie: 'preguntas despues' },
        ]);
      }

      function empezarPreguntas() {
        fase = 'preguntas';
        pregunta = 0;
        pintarPregunta();
      }

      function pintarPregunta() {
        if (!vivo) return;
        if (pregunta >= texto.preguntas.length) return fin();
        var original = texto.preguntas[pregunta];
        // Se barajan las opciones en cada partida. En el archivo la correcta
        // va primera, y asi no se puede acertar por la posicion.
        var orden = original.opciones.map(function (t, i) {
          return i;
        });
        Neuro.mezclar(orden);
        var q = {
          q: original.q,
          opciones: orden.map(function (i) {
            return original.opciones[i];
          }),
          correcta: orden.indexOf(original.correcta),
        };

        caja.innerHTML = '';
        caja.appendChild(el('h2', { clase: 'enunciado-pregunta', texto: q.q }));
        ctx.marcador([
          { valor: pregunta + 1 + '/' + texto.preguntas.length, pie: 'pregunta' },
          { valor: String(aciertos), pie: 'aciertos' },
        ]);

        ctx.acciones.innerHTML = '';
        var lista = el('div', { clase: 'lectura-opciones' });
        q.opciones.forEach(function (texto2, i) {
          lista.appendChild(
            el('button', {
              clase: 'boton ancho',
              type: 'button',
              texto: texto2,
              onclick: function () {
                responder(i, q, lista);
              },
            })
          );
        });
        ctx.acciones.appendChild(lista);
      }

      function responder(i, q, lista) {
        var botones = Array.prototype.slice.call(lista.querySelectorAll('button'));
        botones.forEach(function (b, k) {
          b.disabled = true;
          if (k === q.correcta) b.classList.add('bien');
          else if (k === i) b.classList.add('mal');
        });
        if (i === q.correcta) aciertos++;
        setTimeout(function () {
          pregunta++;
          pintarPregunta();
        }, i === q.correcta ? 600 : 1500);
      }

      function fin() {
        vivo = false;
        var total = texto.preguntas.length;
        ctx.terminar({
          acierto: aciertos / total,
          cifras: [
            { valor: aciertos + '/' + total, pie: 'respuestas' },
            { valor: Neuro.reloj(Date.now() - desde), pie: 'tiempo' },
          ],
          nota: 'El texto era: ' + texto.titulo + '.',
          extra: { texto: texto.id },
        });
      }

      pintarTexto();
      return {
        parar: function () {
          vivo = false;
        },
      };
    },
  };

  // ============================================================== ruta ===

  var Ruta = {
    nombre: 'Ruta alternante',
    resumen: 'Une 1, A, 2, B, 3, C... en ese orden.',
    entrena: 'Cambio de tarea',
    reglas:
      'Hay numeros y letras repartidos por la pantalla. Hay que tocarlos alternando: 1, A, 2, B, 3, C, y asi. Obliga a saltar entre dos series a la vez, que es lo que cuesta cuando la atencion esta hecha polvo. Es la version jugable del Trail Making B.',
    crear: function (ctx) {
      var pares = ctx.cargarNivel('ruta', 6);
      var orden = [];
      for (var i = 0; i < pares; i++) {
        orden.push(String(i + 1));
        orden.push(String.fromCharCode(65 + i));
      }
      var siguiente = 0;
      var errores = 0;
      var desde = Date.now();
      var vivo = true;

      var lienzo = el('div', { clase: 'ruta' });
      ctx.zona.appendChild(lienzo);
      ctx.zona.appendChild(
        el('p', { clase: 'pie-juego', id: 'ruta-pie', texto: 'Toca el 1 para empezar.' })
      );

      // Reparte los nodos sin que se encimen.
      var puestos = [];
      var nodos = {};
      Neuro.mezclar(orden.slice()).forEach(function (etiqueta) {
        var x, y, intentos = 0;
        do {
          x = 6 + Math.random() * 82;
          y = 6 + Math.random() * 82;
          intentos++;
        } while (intentos < 80 && puestos.some(function (p) {
          return Math.abs(p.x - x) < 16 && Math.abs(p.y - y) < 14;
        }));
        puestos.push({ x: x, y: y });
        var n = el('button', {
          clase: 'ruta-nodo',
          type: 'button',
          texto: etiqueta,
          style: 'left:' + x + '%;top:' + y + '%',
          onclick: function () {
            tocar(etiqueta, n);
          },
        });
        nodos[etiqueta] = n;
        lienzo.appendChild(n);
      });

      function marcador() {
        ctx.marcador([
          { valor: siguiente + '/' + orden.length, pie: 'tocados' },
          { valor: String(errores), pie: 'errores' },
          { valor: Neuro.reloj(Date.now() - desde), pie: 'tiempo' },
        ]);
      }
      var tic = setInterval(marcador, 500);

      function tocar(etiqueta, nodo) {
        if (!vivo) return;
        if (etiqueta === orden[siguiente]) {
          nodo.classList.add('hecho');
          nodo.disabled = true;
          siguiente++;
          var pie = document.getElementById('ruta-pie');
          if (pie) {
            pie.textContent = siguiente < orden.length ? 'Ahora el ' + orden[siguiente] + '.' : '';
          }
          marcador();
          if (siguiente >= orden.length) fin();
        } else {
          errores++;
          nodo.classList.add('error');
          setTimeout(function () {
            nodo.classList.remove('error');
          }, 350);
          marcador();
        }
      }

      function fin() {
        vivo = false;
        clearInterval(tic);
        var ms = Date.now() - desde;
        var nuevo = pares;
        var porNodo = ms / orden.length;
        if (errores <= 1 && porNodo < 1600) nuevo = Math.min(13, pares + 1);
        else if (errores > 5 || porNodo > 3200) nuevo = Math.max(4, pares - 1);
        ctx.guardarNivel('ruta', nuevo);
        ctx.terminar({
          acierto: orden.length / (orden.length + errores),
          ms: ms,
          cifras: [
            { valor: Neuro.reloj(ms), pie: 'tiempo' },
            { valor: String(errores), pie: 'errores' },
            { valor: Math.round(porNodo) + ' ms', pie: 'por nodo' },
          ],
          nota:
            nuevo > pares
              ? 'La proxima ruta sube a ' + nuevo * 2 + ' nodos.'
              : 'La proxima ruta tendra ' + nuevo * 2 + ' nodos.',
          extra: { nodos: orden.length },
        });
      }

      marcador();
      return {
        parar: function () {
          vivo = false;
          clearInterval(tic);
        },
      };
    },
  };

  // ========================================================= secuencia ===

  var Secuencia = {
    nombre: 'Secuencia espacial',
    resumen: 'Se encienden casillas en orden. Repitelo.',
    entrena: 'Amplitud de memoria',
    reglas:
      'Se encienden casillas una tras otra. Cuando termina, hay que tocarlas en el mismo orden. La secuencia crece con cada acierto y se acorta con cada fallo, asi que siempre juegas en tu limite. Mide cuantas cosas puedes sostener a la vez.',
    crear: function (ctx) {
      var LADO = 4;
      var largo = ctx.cargarNivel('secuencia', 3);
      var mejor = largo;
      var vidas = 3;
      var secuencia = [];
      var pos = 0;
      var fase = 'mostrando';
      var vivo = true;
      var tic = null;

      var casillas = [];
      var rejilla = el('div', { clase: 'corsi' });
      rejilla.style.setProperty('--lado', String(LADO));
      for (var i = 0; i < LADO * LADO; i++) {
        (function (idx) {
          var c = el('button', {
            clase: 'corsi-casilla',
            type: 'button',
            'aria-label': 'Casilla ' + (idx + 1),
            onclick: function () {
              tocar(idx, c);
            },
          });
          casillas.push(c);
          rejilla.appendChild(c);
        })(i);
      }
      ctx.zona.appendChild(rejilla);
      var pie = el('p', { clase: 'pie-juego', texto: 'Mira bien...' });
      ctx.zona.appendChild(pie);

      function marcador() {
        ctx.marcador([
          { valor: String(largo), pie: 'largo' },
          { valor: String(mejor), pie: 'mejor' },
          { valor: '♥'.repeat(vidas), pie: 'intentos' },
        ]);
      }

      function nueva() {
        if (!vivo) return;
        fase = 'mostrando';
        pos = 0;
        secuencia = [];
        var ultimo = -1;
        for (var i = 0; i < largo; i++) {
          var n;
          do {
            n = Math.floor(Math.random() * LADO * LADO);
          } while (n === ultimo);
          secuencia.push(n);
          ultimo = n;
        }
        pie.textContent = 'Mira bien...';
        marcador();
        mostrar(0);
      }

      function mostrar(i) {
        if (!vivo) return;
        if (i >= secuencia.length) {
          fase = 'repitiendo';
          pie.textContent = 'Ahora repitelo.';
          return;
        }
        var c = casillas[secuencia[i]];
        c.classList.add('viva');
        tic = setTimeout(function () {
          c.classList.remove('viva');
          tic = setTimeout(function () {
            mostrar(i + 1);
          }, 180);
        }, 520);
      }

      function tocar(idx, c) {
        if (!vivo || fase !== 'repitiendo') return;
        if (idx === secuencia[pos]) {
          c.classList.add('bien');
          setTimeout(function () {
            c.classList.remove('bien');
          }, 200);
          pos++;
          if (pos >= secuencia.length) {
            largo++;
            if (largo > mejor) mejor = largo;
            fase = 'esperando';
            pie.textContent = 'Bien. Ahora van ' + largo + '.';
            tic = setTimeout(nueva, 900);
          }
        } else {
          c.classList.add('mal');
          setTimeout(function () {
            c.classList.remove('mal');
          }, 350);
          vidas--;
          fase = 'esperando';
          marcador();
          if (vidas <= 0) return fin();
          largo = Math.max(2, largo - 1);
          pie.textContent = 'No era esa. Vamos con ' + largo + '.';
          tic = setTimeout(nueva, 1200);
        }
      }

      function fin() {
        vivo = false;
        clearTimeout(tic);
        ctx.guardarNivel('secuencia', Math.max(2, mejor - 1));
        ctx.terminar({
          acierto: Math.min(1, mejor / 9),
          cifras: [
            { valor: String(mejor), pie: 'secuencia mas larga' },
            { valor: String(largo), pie: 'donde quedaste' },
          ],
          nota:
            'Una amplitud de 5 a 7 es lo corriente en adultos. Lo que importa es tu propia linea en el tiempo, no el numero suelto.',
          extra: { span: mejor },
        });
      }

      marcador();
      tic = setTimeout(nueva, 700);
      return {
        parar: function () {
          vivo = false;
          clearTimeout(tic);
        },
      };
    },
  };

  // ========================================================= rotacion ===

  /* Dibuja una figura de cubos en isometrica. No hay WebGL aqui a proposito:
     la tarea es girar la figura en la cabeza, asi que poder girarla con el
     dedo la destruiria. Por eso tambien es una imagen quieta. */
  function pintarCubos(fig, lado) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'rot-svg');

    /* El viewBox se ajusta a la figura dibujada, no a la rejilla que la
       contiene. Si no, una figura con brazos sale diminuta en medio de un
       lienzo vacio: lo que ocupa en pantalla no es su caja, es su silueta. */
    var w = 20;
    var h = w * 0.58;
    var orden = fig.slice().sort(function (a, b) {
      return a[0] + a[1] - a[2] - (b[0] + b[1] - b[2]);
    });

    var puntos = [];
    var i;
    for (i = 0; i < orden.length; i++) {
      var p = orden[i];
      puntos.push({
        x: (p[0] - p[1]) * (w / 2),
        y: (p[0] + p[1]) * (h / 2) - p[2] * h * 1.05,
      });
    }
    var minX = Infinity;
    var maxX = -Infinity;
    var minY = Infinity;
    var maxY = -Infinity;
    for (i = 0; i < puntos.length; i++) {
      minX = Math.min(minX, puntos[i].x - w / 2);
      maxX = Math.max(maxX, puntos[i].x + w / 2);
      minY = Math.min(minY, puntos[i].y - h / 2);
      maxY = Math.max(maxY, puntos[i].y + h / 2 + h * 1.05);
    }
    var margen = w * 0.12;
    svg.setAttribute(
      'viewBox',
      [minX - margen, minY - margen, maxX - minX + margen * 2, maxY - minY + margen * 2].join(' ')
    );

    for (i = 0; i < puntos.length; i++) {
      svg.appendChild(caraCubo(ns, puntos[i].x, puntos[i].y, w, h));
    }
    if (lado) svg.setAttribute('aria-label', 'Figura de ' + fig.length + ' cubos');
    return svg;
  }

  function caraCubo(ns, px, py, w, h) {
    var g = document.createElementNS(ns, 'g');
    var mw = w / 2;
    var mh = h / 2;
    var alto = h * 1.05;
    function cara(puntos, clase) {
      var pol = document.createElementNS(ns, 'polygon');
      pol.setAttribute('points', puntos);
      pol.setAttribute('class', clase);
      g.appendChild(pol);
    }
    cara([px, py - mh, px + mw, py, px, py + mh, px - mw, py].join(' '), 'cara-sup');
    cara([px - mw, py, px, py + mh, px, py + mh + alto, px - mw, py + alto].join(' '), 'cara-izq');
    cara([px + mw, py, px, py + mh, px, py + mh + alto, px + mw, py + alto].join(' '), 'cara-der');
    return g;
  }

  var Rotacion3D = {
    nombre: 'Rotacion mental',
    resumen: 'Cual de las figuras es la misma, girada.',
    entrena: 'Memoria de trabajo espacial',
    reglas:
      'Arriba hay una figura hecha de cubos pegados. Abajo hay varias, y solo una es esa misma figura vista desde otro angulo. Las demas se le parecen: a una le han cambiado un cubo de sitio, y otra suele ser su imagen en un espejo, que por mucho que la gires nunca encaja. Hay que girarla en la cabeza, no con el dedo, y por eso las figuras no se pueden mover. Es la tarea clasica de rotacion mental, la que mide cuanta figura puedes sostener a la vez mientras la giras.',
    crear: function (ctx) {
      var RONDAS = 10;
      var nivel = ctx.cargarNivel('rotacion', 1);
      var cubos = Math.min(10, 5 + nivel);
      var cuantas = nivel >= 2 ? 4 : 3;
      var conEspejo = nivel >= 2;

      var ronda = 0;
      var aciertos = 0;
      var tiempos = [];
      var desde = 0;
      var vivo = true;
      var rng = Rng.crear('rot' + Date.now());

      var arriba = el('div', { clase: 'rot-modelo' });
      var abajo = el('div', { clase: 'rot-opciones' });
      var aviso = el('p', { clase: 'pie-juego', texto: 'Cual es la misma figura, girada?' });
      ctx.zona.appendChild(arriba);
      ctx.zona.appendChild(aviso);
      ctx.acciones.appendChild(abajo);

      function marcador() {
        ctx.marcador([
          { valor: ronda + 1 + '/' + RONDAS, pie: 'ronda' },
          { valor: String(aciertos), pie: 'aciertos' },
          { valor: String(cubos), pie: 'cubos' },
        ]);
      }

      function siguiente() {
        if (!vivo) return;
        if (ronda >= RONDAS) return acabar();
        var r = Rotacion.ronda(cubos, cuantas, conEspejo, rng);
        arriba.innerHTML = '';
        arriba.appendChild(pintarCubos(r.base, true));
        abajo.innerHTML = '';
        r.opciones.forEach(function (op, i) {
          var b = el('button', {
            clase: 'rot-opcion',
            type: 'button',
            'aria-label': 'Figura ' + (i + 1),
            onclick: function () {
              responder(i, r, b);
            },
          });
          b.appendChild(pintarCubos(op.fig, false));
          abajo.appendChild(b);
        });
        desde = Date.now();
        marcador();
      }

      function responder(i, r, boton) {
        if (!vivo) return;
        var botones = Array.prototype.slice.call(abajo.querySelectorAll('button'));
        botones.forEach(function (b) {
          b.disabled = true;
        });
        tiempos.push(Date.now() - desde);
        var bien = i === r.correcta;
        if (bien) aciertos++;
        boton.classList.add(bien ? 'bien' : 'mal');
        if (!bien) botones[r.correcta].classList.add('bien');
        aviso.textContent = bien ? 'Esa era.' : 'No: era la que queda marcada.';
        ronda++;
        setTimeout(function () {
          aviso.textContent = 'Cual es la misma figura, girada?';
          siguiente();
        }, bien ? 650 : 1500);
      }

      function acabar() {
        var acierto = aciertos / RONDAS;
        var nuevo = nivel;
        if (acierto >= 0.8) nuevo = Math.min(5, nivel + 1);
        else if (acierto < 0.5) nuevo = Math.max(1, nivel - 1);
        ctx.guardarNivel('rotacion', nuevo);
        ctx.terminar({
          acierto: acierto,
          ms: tiempos.reduce(function (a, b) {
            return a + b;
          }, 0),
          cifras: [
            { valor: aciertos + '/' + RONDAS, pie: 'aciertos' },
            { valor: Math.round(media(tiempos)) + ' ms', pie: 'por figura' },
            { valor: String(cubos), pie: 'cubos' },
          ],
          nota:
            nuevo > nivel
              ? 'Siguiente tanda con ' + Math.min(10, 5 + nuevo) + ' cubos.'
              : nuevo < nivel
              ? 'Siguiente tanda con ' + Math.min(10, 5 + nuevo) + ' cubos, para afianzar.'
              : 'Siguiente tanda otra vez con ' + cubos + ' cubos.',
          extra: { cubos: cubos, nivel: nivel },
        });
      }

      siguiente();
      return {
        parar: function () {
          vivo = false;
        },
      };
    },
  };

  var JUEGOS = {
    nback: NBack,
    stroop: Stroop,
    calculo: Calculo,
    lectura: Lectura,
    ruta: Ruta,
    secuencia: Secuencia,
    rotacion: Rotacion3D,
  };

  return { JUEGOS: JUEGOS, temporizador: temporizador, media: media };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Entrenamiento;
