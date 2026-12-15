/* Interfaz de Hormigas.

   El cuadro se dibuja en 3D con three.js cuando se puede, y las hormigas
   salen del hormiguero a buscar cada cubo. Si no hay WebGL, la misma partida
   se juega sobre una rejilla plana: el juego no depende del adorno.

   Dos decisiones que la separan del juego del que viene:
     - Deshacer libre e ilimitado. En el original es una mejora que se compra.
       Aqui el juego es planificar, y para planificar hay que poder probar.
     - Se marca lo que esta al alcance. Calcular a mano que cubo toca el hueco
       de fuera no entrena nada: el trabajo que importa es decidir el orden. */
var HormigasUI = (function () {
  'use strict';

  var VACIO = -1;

  function crear(config) {
    var raiz = config.raiz;
    var est = null;
    var pila = [];
    var nivel = 'facil';
    var semilla = null;
    var crono = Neuro.cronometro(function (ms) {
      if (refs.reloj) refs.reloj.textContent = Neuro.ajuste('mostrarReloj') ? Neuro.reloj(ms) : '';
    });
    var refs = {};

    raiz.innerHTML = '';
    var barra = Neuro.el('div', { clase: 'barra-juego' });
    refs.nivel = Neuro.el('span', { clase: 'etiqueta-nivel' });
    refs.semilla = Neuro.el('span', { clase: 'marca' });
    refs.reloj = Neuro.el('span', { clase: 'reloj' });
    barra.appendChild(refs.nivel);
    barra.appendChild(refs.semilla);
    barra.appendChild(refs.reloj);

    refs.marcador = Neuro.el('div', { clase: 'marcador' });
    refs.zona = Neuro.el('div', { clase: 'cuadro-zona' });
    refs.aviso = Neuro.el('p', { clase: 'aviso-corto' });
    refs.controles = Neuro.el('div', { clase: 'controles' });
    var dentro = Neuro.el('div', { clase: 'controles-inner' });
    refs.bandeja = Neuro.el('div', { clase: 'bandeja' });
    refs.tituloEstante = Neuro.el('div', { clase: 'estante-titulo' });
    refs.estante = Neuro.el('div', { clase: 'estante' });
    refs.acciones = Neuro.el('div', { clase: 'acciones' });
    dentro.appendChild(refs.bandeja);
    dentro.appendChild(refs.tituloEstante);
    dentro.appendChild(refs.estante);
    dentro.appendChild(refs.acciones);
    refs.controles.appendChild(dentro);

    raiz.appendChild(
      Neuro.el('div', { clase: 'hormiguero' }, [
        barra,
        refs.marcador,
        refs.zona,
        refs.aviso,
        refs.controles,
      ])
    );
    construirAcciones();

    // ------------------------------------------------------------ carga ---

    function cargar(nuevoNivel, nuevaSemilla, opciones) {
      opciones = opciones || {};
      nivel = nuevoNivel;
      crono.pausar();
      crono.poner(0);

      if (!opciones.forzarNuevo) {
        var guardada = Neuro.leerPartida('hormigas');
        if (guardada && guardada.nivel === nivel && guardada.semilla) {
          var base = Hormigas.crear(nivel, guardada.semilla, 12000);
          if (base) {
            est = base;
            semilla = guardada.semilla;
            // Se rehace la partida repitiendo las cajas que ya se abrieron.
            pila = [];
            for (var k = 0; k < (guardada.abiertas || []).length; k++) {
              Hormigas.abrir(est, guardada.abiertas[k]);
            }
            est.abiertas = (guardada.abiertas || []).slice();
            crono.poner(guardada.ms || 0);
            arrancar();
            return;
          }
        }
      }

      semilla = nuevaSemilla || Rng.semillaAleatoria();
      est = Hormigas.crear(nivel, semilla, 12000);
      if (!est) {
        refs.zona.innerHTML = '';
        refs.zona.appendChild(Neuro.el('p', { clase: 'nota', texto: 'No se pudo armar el nivel.' }));
        return;
      }
      est.abiertas = [];
      pila = [];
      arrancar();
    }

    function arrancar() {
      construirCuadro();
      pintar();
      crono.iniciar();
      refs.nivel.textContent = est.nivel;
      refs.semilla.textContent = '#' + semilla;
      if (config.alCargar) config.alCargar(est);
    }

    // ----------------------------------------------------------- cuadro ---

    function construirCuadro() {
      if (refs.vista3d) {
        refs.vista3d.destruir();
        refs.vista3d = null;
      }
      refs.zona.innerHTML = '';

      // Primero se intenta en 3D. Si el telefono no tiene WebGL, se sigue con
      // la rejilla plana y no se pierde nada del juego.
      if (window.Hormigas3D) {
        var lienzo = Neuro.el('div', { clase: 'zona3d' });
        /* El marco toma la forma del cuadro. Con el marco cuadrado y una
           lamina de 10x6, la figura quedaba pequena en medio de un panel
           medio vacio. */
        lienzo.style.aspectRatio = est.ancho + ' / ' + (est.alto + 1.6);
        refs.zona.appendChild(lienzo);
        refs.vista3d = Hormigas3D.crear(lienzo, est);
        if (refs.vista3d) {
          refs.zona.appendChild(
            Neuro.el('div', {
              clase: 'hormiguero-borde',
              texto: est.nombreCuadro || 'las hormigas entran por abajo',
            })
          );
          return;
        }
        refs.zona.removeChild(lienzo);
      }

      var cuadro = Neuro.el('div', { clase: 'cuadro' });
      refs.cubos = [];
      for (var i = 0; i < est.tablero.length; i++) {
        var c = Neuro.el('div', { clase: 'cubo', 'data-i': String(i) });
        refs.cubos.push(c);
        cuadro.appendChild(c);
      }
      refs.cuadro = cuadro;
      var columna = Neuro.el('div', { clase: 'con-hormiguero' }, [
        cuadro,
        Neuro.el('div', {
          clase: 'hormiguero-borde',
          texto: est.nombreCuadro
            ? est.nombreCuadro + ' - las hormigas entran por aqui'
            : 'las hormigas entran por aqui',
        }),
      ]);
      refs.zona.appendChild(columna);
      ajustarCuadro();
    }

    /* El cuadro plano se mide contra el hueco real. Antes salia de un
       calculo con 100vh menos un numero fijo, y en pantallas cortas dejaba
       casillas de catorce pixeles. */
    function ajustarCuadro() {
      if (!refs.cuadro || !est) return;
      var hueco = refs.zona;
      var celda = Math.floor(
        Math.min(
          (hueco.clientWidth - 10) / est.ancho,
          (hueco.clientHeight - 28) / est.alto
        )
      );
      celda = Math.max(10, Math.min(celda, 30));
      refs.cuadro.style.gridTemplateColumns = 'repeat(' + est.ancho + ', ' + celda + 'px)';
      refs.cuadro.style.gridAutoRows = celda + 'px';
    }

    function pintar() {
      pintarTablero();
      pintarPaneles();
      if (est.terminado) terminar();
    }

    function pintarTablero() {
      var marcarAlcance = Neuro.ajuste('marcarAlcance') !== false;
      var lista = Hormigas.alcanzables(est.tablero, est.ancho, est.alto, est.soloAbajo);

      if (refs.vista3d) {
        refs.vista3d.pintar(est, marcarAlcance ? lista : null);
        return;
      }

      var acc = Object.create(null);
      for (var a = 0; a < lista.length; a++) acc[lista[a]] = 1;
      for (var i = 0; i < est.tablero.length; i++) {
        var c = refs.cubos[i];
        var v = est.tablero[i];
        c.className = 'cubo' + (v === VACIO ? ' vacio' : '');
        if (v === VACIO) {
          c.style.background = '';
          continue;
        }
        c.style.background = Hormigas.COLORES[v].css;
        if (est.pared[i]) c.classList.add('tapiado');
        if (est.pegado[i] !== -1 && est.tablero[est.pegado[i]] !== VACIO) c.classList.add('pegado');
        if (marcarAlcance && (!acc[i] || est.pared[i])) c.classList.add('lejos');
      }
    }

    function pintarPaneles() {
      pintarBandeja();
      pintarEstante();
      pintarMarcador();
      refs.btnDeshacer.disabled = !pila.length;
    }

    function pintarMarcador() {
      var quedan = 0;
      for (var i = 0; i < est.tablero.length; i++) if (est.tablero[i] !== VACIO) quedan++;
      var pendientes = 0;
      for (var k = 0; k < est.cajas.length; k++) if (!est.cajas[k].lista) pendientes++;
      refs.marcador.innerHTML = '';
      [
        { v: quedan, p: 'cubos' },
        { v: pendientes, p: 'cajas' },
        { v: Hormigas.ranurasLibres(est), p: 'ranuras' },
        { v: est.movimientos, p: 'jugadas' },
      ].forEach(function (x) {
        refs.marcador.appendChild(
          Neuro.el('div', {}, [
            Neuro.el('strong', { texto: String(x.v) }),
            Neuro.el('small', { texto: x.p }),
          ])
        );
      });
    }

    function pintarBandeja() {
      refs.bandeja.innerHTML = '';
      est.ranuras.forEach(function (r) {
        var caja = r.caja === null ? null : est.cajas[r.caja];
        var cerrada = r.abreEn > est.completadas;
        var d = Neuro.el('div', {
          clase: 'ranura' + (cerrada ? ' cerrada' : '') + (caja ? ' llena' : ''),
        });
        if (cerrada) {
          d.appendChild(Neuro.el('span', { html: '&#128274;' }));
          d.appendChild(Neuro.el('small', { texto: 'con ' + r.abreEn }));
        } else if (caja) {
          // La ranura llena toma el color de su caja, con lo que le queda
          // encima: asi se lee de un vistazo que esta cargando cada una.
          d.style.setProperty('--color', Hormigas.COLORES[caja.color].css);
          d.classList.add('de-color');
          d.appendChild(
            Neuro.el('span', { clase: 'resto', texto: String(caja.cuantas - caja.hechas) })
          );
          if (!Hormigas.puedeAvanzar(est, caja)) d.classList.add('parada');
        } else {
          d.appendChild(Neuro.el('small', { texto: 'libre' }));
        }
        refs.bandeja.appendChild(d);
      });
    }

    function pintarEstante() {
      var quedan = est.cajas.filter(function (c) {
        return !c.lista;
      }).length;
      refs.tituloEstante.innerHTML = '';
      refs.tituloEstante.appendChild(Neuro.el('span', { texto: 'Cajas (' + quedan + ')' }));

      refs.estante.innerHTML = '';
      est.cajas.forEach(function (caja) {
        if (caja.lista) return;
        var congelada = caja.congelada > est.completadas;
        var aMano = Hormigas.estaAMano(est, caja);
        var b = Neuro.el('button', {
          clase:
            'caja' +
            (aMano || caja.tomada ? '' : ' lejana') +
            (caja.tipo === 'doble' ? ' doble' : '') +
            (caja.tipo === 'martillo' ? ' martillo' : '') +
            (congelada ? ' congelada' : '') +
            (caja.tomada ? ' abierta' : ''),
          type: 'button',
          'data-id': String(caja.id),
          onclick: function () {
            tocar(caja.id);
          },
        });
        if (caja.tipo === 'martillo') {
          b.appendChild(Neuro.el('span', { html: '&#128296;', style: 'font-size:22px' }));
          b.appendChild(Neuro.el('span', { clase: 'cuantas', texto: 'romper' }));
        } else {
          /* La caja ENTERA lleva el color, con el numero grande encima. Antes
             era un cuadrito de color sobre un boton oscuro y a simple vista
             todas las cajas parecian iguales. */
          b.style.setProperty('--color', Hormigas.COLORES[caja.color].css);
          b.classList.add('de-color');
          b.appendChild(
            Neuro.el('span', {
              clase: 'cuantas',
              texto: caja.tomada ? caja.cuantas - caja.hechas + '/' + caja.cuantas : String(caja.cuantas),
            })
          );
        }
        if (caja.tipo === 'doble') b.appendChild(Neuro.el('span', { clase: 'sello', texto: 'x2' }));
        if (!aMano && !caja.tomada) {
          b.appendChild(Neuro.el('span', { clase: 'sello', texto: 'cola' }));
        }
        if (congelada) {
          b.appendChild(
            Neuro.el('span', {
              clase: 'sello',
              html: '&#10052;' + (caja.congelada - est.completadas),
            })
          );
        }
        refs.estante.appendChild(b);
      });
    }

    // ------------------------------------------------------------ jugar ---

    function tocar(id) {
      if (est.terminado) return;
      if (refs.vista3d && refs.vista3d.animando()) return; // una tanda cada vez
      var antes = Hormigas.copiar(est);
      var motivo = Hormigas.abrir(est, id);
      if (motivo) {
        refs.aviso.textContent = motivo.charAt(0).toUpperCase() + motivo.slice(1) + '.';
        return;
      }
      refs.aviso.textContent = '';
      pila.push(antes);
      if (pila.length > 120) pila.shift();
      est.abiertas.push(id);

      // El modelo ya esta al dia. La vista 3D va detras: manda una hormiga por
      // cada cubo y los va quitando segun llegan.
      var retirados = porColor(antes.tablero, est.tablero);
      pintarPaneles();
      guardar();

      if (refs.vista3d && retirados.total) {
        var tandas = retirados.grupos.length;
        retirados.grupos.forEach(function (g) {
          refs.vista3d.llevarse(g.indices, g.color, function () {
            tandas--;
            if (tandas <= 0) {
              pintarTablero();
              if (est.terminado) terminar();
            }
          });
        });
      } else {
        pintarTablero();
        if (est.terminado) terminar();
      }
    }

    /* Que cubos se llevo la jugada, agrupados por color. Puede haber mas de
       un color: abrir una caja destraba a las que ya estaban en la bandeja. */
    function porColor(antes, ahora) {
      var mapa = Object.create(null);
      var total = 0;
      for (var i = 0; i < antes.length; i++) {
        if (antes[i] === VACIO || ahora[i] !== VACIO) continue;
        if (!mapa[antes[i]]) mapa[antes[i]] = [];
        mapa[antes[i]].push(i);
        total++;
      }
      var grupos = [];
      for (var c in mapa) grupos.push({ color: Number(c), indices: mapa[c] });
      return { grupos: grupos, total: total };
    }

    function deshacer() {
      if (!pila.length) return;
      var abiertas = est.abiertas.slice(0, -1);
      est = pila.pop();
      est.abiertas = abiertas;
      refs.aviso.textContent = '';
      pintar();
      guardar();
    }

    function guardar() {
      if (est.terminado) return;
      Neuro.guardarPartida('hormigas', {
        nivel: nivel,
        semilla: semilla,
        abiertas: est.abiertas.slice(),
        ms: crono.ms(),
      });
    }

    // ---------------------------------------------------------- acciones ---

    function construirAcciones() {
      refs.acciones.innerHTML = '';
      refs.btnDeshacer = boton('Deshacer', '&#8630;', deshacer);
      refs.btnPista = boton('Pista', '&#128161;', pista);
      refs.btnReiniciar = boton('De cero', '&#8635;', reiniciar);
      refs.btnNuevo = boton('Otro cuadro', '&#10022;', function () {
        cargar(nivel, null, { forzarNuevo: true });
      });
      [refs.btnDeshacer, refs.btnPista, refs.btnReiniciar, refs.btnNuevo].forEach(function (b) {
        refs.acciones.appendChild(b);
      });
    }

    function boton(texto, icono, accion) {
      return Neuro.el('button', { clase: 'boton', type: 'button', onclick: accion }, [
        Neuro.el('span', { clase: 'icono', html: icono, 'aria-hidden': 'true' }),
        Neuro.el('span', { texto: texto }),
      ]);
    }

    function reiniciar() {
      cargar(nivel, semilla, { forzarNuevo: true });
    }

    /* La pista busca que caja abierta ahora deja el tablero en mejor sitio:
       se prueba cada una y se mira cuantos cubos se llevaria. No resuelve el
       nivel, solo senala una jugada que avanza. */
    function pista() {
      if (est.terminado) return;
      var mejor = null;
      for (var i = 0; i < est.cajas.length; i++) {
        var caja = est.cajas[i];
        if (caja.lista || caja.tomada) continue;
        if (!Hormigas.sePuedeAbrir(est, caja)) continue;
        var copia = Hormigas.copiar(est);
        if (Hormigas.abrir(copia, i)) continue;
        if (copia.perdido) continue;
        var quedan = 0;
        for (var k = 0; k < copia.tablero.length; k++) if (copia.tablero[k] !== VACIO) quedan++;
        var paradas = 0;
        for (var r = 0; r < copia.ranuras.length; r++) {
          var cid = copia.ranuras[r].caja;
          if (cid !== null && !Hormigas.puedeAvanzar(copia, copia.cajas[cid])) paradas++;
        }
        var puntos = quedan + paradas * 6;
        if (!mejor || puntos < mejor.puntos) mejor = { i: i, puntos: puntos, quedan: quedan };
      }

      if (!mejor) {
        return Neuro.panel({
          titulo: 'No queda jugada buena',
          texto: 'Todas las cajas que puedes abrir dejan la bandeja trabada. Deshaz un par de movimientos y prueba otro orden.',
        });
      }

      var caja = est.cajas[mejor.i];
      var cual =
        caja.tipo === 'martillo'
          ? 'el martillo'
          : 'la caja ' + Hormigas.COLORES[caja.color].nombre + ' de ' + caja.cuantas;
      Neuro.panel({
        titulo: 'Prueba con ' + cual,
        texto:
          'Es la que mas despeja ahora mismo y la que menos cajas deja paradas en la bandeja. Una caja parada es la que no encuentra ningun cubo suyo al alcance.',
        botones: [
          {
            texto: 'Abrirla',
            principal: true,
            accion: function () {
              tocar(mejor.i);
            },
          },
          { texto: 'Lo pienso yo' },
        ],
      });
    }

    // -------------------------------------------------------------- fin ---

    function terminar() {
      var ms = crono.parar();
      Neuro.borrarPartida('hormigas');
      if (est.perdido) {
        Neuro.registrar('hormigas', { acierto: 0, ms: ms, nivel: nivel, completado: 0 });
        return Neuro.panel({
          titulo: 'Atascado',
          texto:
            'Todas las ranuras tienen cajas que no encuentran cubos suyos al alcance. Este nivel si se puede terminar: hay un orden que gana. Deshaz y prueba otro.',
          cerrarFuera: false,
          botones: [
            { texto: 'Deshacer', principal: true, accion: deshacer },
            {
              texto: 'Este de cero',
              accion: reiniciar,
            },
          ],
        });
      }

      Neuro.registrar('hormigas', {
        acierto: 1,
        ms: ms,
        nivel: nivel,
        completado: 1,
        movimientos: est.movimientos,
      });
      var cifras = Neuro.el('div', { clase: 'cifras' }, [
        Neuro.el('div', {}, [
          Neuro.el('strong', { texto: Neuro.reloj(ms) }),
          Neuro.el('small', { texto: 'tiempo' }),
        ]),
        Neuro.el('div', {}, [
          Neuro.el('strong', { texto: String(est.movimientos) }),
          Neuro.el('small', { texto: 'cajas abiertas' }),
        ]),
      ]);
      Neuro.panel({
        titulo: 'Cuadro limpio',
        cuerpo: cifras,
        cerrarFuera: false,
        botones: [
          {
            texto: 'Otro cuadro',
            principal: true,
            accion: function () {
              cargar(nivel, null, { forzarNuevo: true });
            },
          },
          { texto: 'Cerrar' },
        ],
      });
    }

    Neuro.alRedimensionar(function () {
      ajustarCuadro();
      if (refs.vista3d) refs.vista3d.medir();
    });
    window.addEventListener('beforeunload', guardar);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        crono.pausar();
        guardar();
      } else if (est && !est.terminado) {
        crono.iniciar();
      }
    });

    return {
      cargar: cargar,
      estado: function () {
        return est;
      },
      repintar: pintar,
    };
  }

  return { crear: crear };
})();
