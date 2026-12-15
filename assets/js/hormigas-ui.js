/* Interfaz de Hormigas.

   El cuadro se dibuja en 3D con three.js cuando se puede, y las hormigas
   salen del hormiguero a buscar cada cubo. Si no hay WebGL, la misma partida
   se juega sobre una rejilla plana: el juego no depende del adorno.

   Dos decisiones que la separan del juego del que viene:
     - Deshacer libre e ilimitado. En el original es una mejora que se compra.
       Aqui el juego es planificar, y para planificar hay que poder probar.
     - Se marca lo que esta al alcance. Calcular a mano que cubo queda
       delante no entrena nada: el trabajo que importa es decidir el orden.

   Cada lamina limpia se desbloquea y pasa al album. La siguiente partida
   elige, si quedan, una lamina que todavia no tienes. */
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
    /* Lo que la bandeja ensena mientras las hormigas salen. El modelo
       resuelve la jugada de golpe; la bandeja va detras: cada caja sigue en
       su ranura y su numero baja con cada hormiga que sale. Clave: id de
       la caja. */
    var enCurso = Object.create(null);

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
          var base = Hormigas.crear(nivel, guardada.semilla, 12000, { cuadro: guardada.cuadro });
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
      est = Hormigas.crear(nivel, semilla, 12000, {
        cuadro: opciones.cuadro || siguienteLamina(nivel),
      });
      if (!est) {
        refs.zona.innerHTML = '';
        refs.zona.appendChild(Neuro.el('p', { clase: 'nota', texto: 'No se pudo armar el nivel.' }));
        return;
      }
      est.abiertas = [];
      pila = [];
      arrancar();
    }

    /* La lamina que toca: una de este nivel que todavia no este en el
       album. Si ya estan todas, cualquiera. En los dos casos, sin repetir
       hasta que hayan salido todas las demas: con azar puro salia la misma
       lamina dos y tres veces seguidas. */
    function siguienteLamina(n) {
      var ids = Hormigas.idsDeNivel(n);
      if (!ids.length) return null;
      var tengo = album();
      var faltan = ids.filter(function (id) {
        return !tengo[id];
      });
      return Neuro.sinRepetir('hormigas-laminas', faltan.length ? faltan : ids);
    }

    function arrancar() {
      refs.fin = false;
      construirCuadro();
      pintar();
      crono.iniciar();
      refs.nivel.textContent = est.nivel;
      refs.semilla.textContent = '#' + semilla;
      if (config.alCargar) config.alCargar(est);
    }

    // ----------------------------------------------------------- cuadro ---

    function construirCuadro() {
      enCurso = Object.create(null);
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
        lienzo.style.aspectRatio =
          est.ancho + Hormigas3D.AIRE_LADO * 2 + ' / ' + (est.alto + Hormigas3D.AIRE_LADO + Hormigas3D.AIRE_ABAJO);
        refs.zona.appendChild(lienzo);
        refs.vista3d = Hormigas3D.crear(lienzo, est);
        if (refs.vista3d) {
          refs.rotulo = Neuro.el('div', { clase: 'hormiguero-borde' });
          refs.zona.appendChild(refs.rotulo);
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
      refs.rotulo = Neuro.el('div', { clase: 'hormiguero-borde' });
      var columna = Neuro.el('div', { clase: 'con-hormiguero' }, [cuadro, refs.rotulo]);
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
      var hecho = Math.floor((100 * (est.tablero.length - quedan)) / est.tablero.length);
      if (refs.rotulo) {
        refs.rotulo.textContent =
          (est.nombreCuadro ? 'Desbloqueando: ' + est.nombreCuadro : 'Lámina al azar') +
          ' · ' + hecho + ' %';
        refs.rotulo.style.setProperty('--hecho', hecho + '%');
      }
      refs.marcador.innerHTML = '';
      [
        { v: hecho + '%', p: 'comido' },
        { v: quedan, p: 'cubos' },
        { v: pendientes, p: 'cajas' },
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

    /* La caja que la bandeja ensena en la ranura r: primero la que todavia
       esta soltando hormigas, despues la que dice el modelo. */
    function cajaEnRanura(r) {
      for (var id in enCurso) {
        if (enCurso[id].ranuras.indexOf(r) >= 0) return { caja: est.cajas[id], resto: enCurso[id].resto, viva: enCurso[id] };
      }
      var cid = est.ranuras[r].caja;
      if (cid === null) return null;
      var caja = est.cajas[cid];
      return { caja: caja, resto: caja.cuantas - caja.hechas, viva: null };
    }

    function pintarBandeja(latido) {
      refs.bandeja.innerHTML = '';
      /* Las cajas que ya se completaron en el modelo pero siguen soltando
         hormigas todavia no cuentan para abrir candados. */
      var completadas = est.completadas;
      for (var id in enCurso) if (est.cajas[id].lista) completadas--;

      est.ranuras.forEach(function (r, n) {
        var hay = cajaEnRanura(n);
        var caja = hay && hay.caja;
        var cerrada = !caja && r.abreEn > completadas;
        var d = Neuro.el('div', {
          clase: 'ranura' + (cerrada ? ' cerrada' : '') + (caja ? ' llena' : ''),
        });
        if (cerrada) {
          d.appendChild(Neuro.el('span', { html: '&#128274;' }));
          d.appendChild(Neuro.el('small', { texto: 'con ' + r.abreEn }));
        } else if (caja) {
          // La ranura llena lleva la misma caja que se toco en el estante,
          // con lo que le falta encima.
          var b = Neuro.el('div', { clase: 'caja de-color en-ranura' + (esClaro(caja.color) ? ' clara' : '') });
          b.style.setProperty('--color', Hormigas.COLORES[caja.color].css);
          b.appendChild(Neuro.el('span', { clase: 'cuantas', texto: String(hay.resto) }));
          if (latido && hay.viva === latido) b.classList.add('latido');
          d.appendChild(b);
          if (!hay.viva && !Hormigas.puedeAvanzar(est, caja)) d.classList.add('parada');
        } else {
          d.appendChild(Neuro.el('small', { texto: 'libre' }));
        }
        refs.bandeja.appendChild(d);
      });
    }

    /* El estante va en columnas. De cada columna solo se toca la caja de
       delante; las de detras se ven, para poder planificar, pero no se
       alcanzan hasta que se abre la de delante. */
    var VISIBLES = 3;

    function pintarEstante() {
      var quedan = est.cajas.filter(function (c) {
        return !c.lista && !c.tomada;
      }).length;
      refs.tituloEstante.innerHTML = '';
      refs.tituloEstante.appendChild(Neuro.el('span', { texto: 'Cajas (' + quedan + ')' }));

      refs.estante.innerHTML = '';
      refs.estante.style.setProperty('--columnas', String(est.ventana));
      Hormigas.columnas(est).forEach(function (lista) {
        var col = Neuro.el('div', { clase: 'columna-cajas' });
        lista.slice(0, VISIBLES).forEach(function (caja, fila) {
          col.appendChild(botonCaja(caja, fila === 0));
        });
        if (lista.length > VISIBLES) {
          col.appendChild(Neuro.el('small', { clase: 'mas-cajas', texto: '+' + (lista.length - VISIBLES) }));
        }
        if (!lista.length) col.appendChild(Neuro.el('div', { clase: 'columna-vacia' }));
        refs.estante.appendChild(col);
      });
    }

    function botonCaja(caja, delante) {
      var congelada = caja.congelada > est.completadas;
      var b = Neuro.el('button', {
        clase:
          'caja' +
          (delante ? '' : ' lejana') +
          (caja.tipo === 'doble' ? ' doble' : '') +
          (caja.tipo === 'martillo' ? ' martillo' : '') +
          (congelada ? ' congelada' : ''),
        type: 'button',
        'data-id': String(caja.id),
        onclick: function () {
          tocar(caja.id);
        },
      });
      if (caja.tipo === 'martillo') {
        b.appendChild(Neuro.el('span', { html: '&#128296;', style: 'font-size:20px' }));
        b.appendChild(Neuro.el('span', { clase: 'cuantas', texto: 'romper' }));
      } else {
        /* La caja ENTERA lleva el color, con el numero grande encima: asi
           se distinguen de un vistazo. */
        b.style.setProperty('--color', Hormigas.COLORES[caja.color].css);
        b.classList.add('de-color');
        if (esClaro(caja.color)) b.classList.add('clara');
        b.appendChild(Neuro.el('span', { clase: 'cuantas', texto: String(caja.cuantas) }));
      }
      if (caja.tipo === 'doble') b.appendChild(Neuro.el('span', { clase: 'sello', texto: 'x2' }));
      if (congelada) {
        b.appendChild(
          Neuro.el('span', {
            clase: 'sello',
            html: '&#10052;' + (caja.congelada - est.completadas),
          })
        );
      }
      return b;
    }

    /* Los colores oscuros llevan el numero en blanco; los claros, en tinta. */
    function esClaro(color) {
      var hex = Hormigas.COLORES[color].css.replace('#', '');
      var r = parseInt(hex.substr(0, 2), 16);
      var g = parseInt(hex.substr(2, 2), 16);
      var b = parseInt(hex.substr(4, 2), 16);
      return 0.299 * r + 0.587 * g + 0.114 * b > 110;
    }

    // ------------------------------------------------------------ jugar ---

    function tocar(id) {
      if (est.terminado) return;
      // Se puede seguir jugando mientras las hormigas caminan: el modelo ya
      // esta al dia y la vista va detras. Esperar a cada fila aburria.
      var antes = Hormigas.copiar(est);
      // Las ranuras que todavia sueltan hormigas se ven ocupadas: la caja
      // nueva va a otra. Antes caia siempre en la primera y tapaba la que
      // estaba saliendo, y parecia que solo cabia una caja.
      var ocupadas = [];
      for (var cid in enCurso) ocupadas = ocupadas.concat(enCurso[cid].ranuras);
      var motivo = Hormigas.abrir(est, id, ocupadas);
      if (motivo) {
        refs.aviso.textContent = motivo.charAt(0).toUpperCase() + motivo.slice(1) + '.';
        return;
      }
      refs.aviso.textContent = '';
      pila.push(antes);
      if (pila.length > 120) pila.shift();
      est.abiertas.push(id);

      // El modelo ya esta al dia. La vista 3D va detras: cada caja suelta una
      // hormiga por cubo, y la bandeja descuenta segun salen.
      var grupos = porCaja(est.reparto || []);
      if (refs.vista3d) seguirEnBandeja(antes, id, grupos);
      pintarPaneles();
      guardar();

      if (refs.vista3d && grupos.length) {
        var tandas = grupos.length;
        var mismo = est;
        grupos.forEach(function (g) {
          var viva = enCurso[g.caja];
          refs.vista3d.llevarse(
            g.indices,
            est.cajas[g.caja].color,
            function () {
              tandas--;
              if (tandas > 0 || est !== mismo) return;
              pintarTablero();
              if (est.terminado) terminar();
            },
            function () {
              if (enCurso[g.caja] !== viva) return;
              viva.resto--;
              viva.faltan--;
              if (viva.faltan <= 0) delete enCurso[g.caja];
              pintarBandeja(viva);
            }
          );
        });
        pintarTablero();
      } else {
        pintarTablero();
        if (est.terminado) terminar();
      }
    }

    /* Que cubos se llevo cada caja en la jugada. Puede haber mas de una
       caja: abrir una destraba a las que ya estaban en la bandeja. */
    function porCaja(reparto) {
      var mapa = Object.create(null);
      var grupos = [];
      reparto.forEach(function (x) {
        if (!mapa[x.caja]) {
          mapa[x.caja] = { caja: x.caja, indices: [] };
          grupos.push(mapa[x.caja]);
        }
        mapa[x.caja].indices.push(x.cubo);
      });
      return grupos;
    }

    /* Deja en la bandeja cada caja que suelta hormigas, con el numero que
       tenia antes de la jugada. Si la caja ya estaba soltando, sigue desde
       donde iba. */
    function seguirEnBandeja(antes, abierta, grupos) {
      var nueva = est.cajas[abierta];
      // La caja nueva entra en ranuras que el modelo ya libero: lo que
      // todavia se ensenaba ahi se quita.
      (nueva.ranurasUsadas || []).forEach(function (r) {
        for (var id in enCurso) if (enCurso[id].ranuras.indexOf(r) >= 0) delete enCurso[id];
      });
      grupos.forEach(function (g) {
        var viva = enCurso[g.caja];
        if (!viva) {
          var previa = antes.cajas[g.caja];
          viva = enCurso[g.caja] = {
            resto: previa.cuantas - previa.hechas,
            faltan: 0,
            ranuras: (est.cajas[g.caja].ranurasUsadas || []).slice(),
          };
        }
        viva.faltan += g.indices.length;
      });
    }

    function deshacer() {
      if (!pila.length) return;
      var abiertas = est.abiertas.slice(0, -1);
      if (refs.vista3d) refs.vista3d.cancelar();
      enCurso = Object.create(null);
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
        cuadro: est.idCuadro,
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
      cargar(nivel, semilla, { forzarNuevo: true, cuadro: est && est.idCuadro });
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
      if (refs.fin) return;
      refs.fin = true;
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
      var nueva = false;
      if (est.idCuadro) {
        var tengo = album();
        nueva = !tengo[est.idCuadro];
        if (nueva) {
          tengo[est.idCuadro] = Date.now();
          Neuro.guardar();
        }
      }
      var cuerpo = Neuro.el('div', { clase: 'desbloqueo' });
      if (est.idCuadro) {
        cuerpo.appendChild(miniatura(Hormigas.laminaPorId(est.idCuadro, 32), 168, false));
        var total = Hormigas.biblioteca().length;
        cuerpo.appendChild(
          Neuro.el('p', {
            clase: 'nota',
            texto:
              (nueva ? 'Nueva en el álbum: ' : 'Ya la tenías: ') +
              est.nombreCuadro + '. Llevas ' + Object.keys(album()).length + ' de ' + total + '.',
          })
        );
      }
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
      cuerpo.appendChild(cifras);
      Neuro.panel({
        titulo: est.idCuadro ? 'Lámina desbloqueada' : 'Cuadro limpio',
        cuerpo: cuerpo,
        cerrarFuera: false,
        botones: [
          {
            texto: 'Otro cuadro',
            principal: true,
            accion: function () {
              cargar(nivel, null, { forzarNuevo: true });
            },
          },
          { texto: 'Álbum', accion: abrirAlbum },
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

  // ------------------------------------------------------------ album ---

  function album() {
    var e = Neuro.cargar();
    if (!e.albumHormigas) e.albumHormigas = {};
    return e.albumHormigas;
  }

  /* Dibuja una lamina en SVG, con un trazo por color: unas pocas piezas en
     vez de cientos de casillas. Las que faltan salen como una sombra: se
     adivina la forma, no el color. */
  function miniatura(lam, tam, bloqueada) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'miniatura' + (bloqueada ? ' bloqueada' : ''));
    svg.setAttribute('width', String(tam));
    svg.setAttribute('height', String(tam));
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    if (!lam) return svg;
    svg.setAttribute('viewBox', '0 0 ' + lam.ancho + ' ' + lam.alto);
    var fondo = lam.tablero[0];
    var trazos = Object.create(null);
    for (var i = 0; i < lam.tablero.length; i++) {
      var v = lam.tablero[i];
      if (v < 0) continue;
      var color = bloqueada ? (v === fondo ? '#1c212b' : '#343b48') : Hormigas.COLORES[v].css;
      trazos[color] = (trazos[color] || '') +
        'M' + (i % lam.ancho) + ' ' + Math.floor(i / lam.ancho) + 'h1v1h-1z';
    }
    for (var c in trazos) {
      var path = document.createElementNS(NS, 'path');
      path.setAttribute('d', trazos[c]);
      path.setAttribute('fill', c);
      svg.appendChild(path);
    }
    return svg;
  }

  function abrirAlbum() {
    var tengo = album();
    var lista = Hormigas.biblioteca();
    var cuantas = lista.filter(function (l) {
      return tengo[l.id];
    }).length;
    var rejilla = Neuro.el('div', { clase: 'album' });
    lista.forEach(function (l) {
      var si = !!tengo[l.id];
      rejilla.appendChild(
        Neuro.el('figure', { clase: 'album-lamina' + (si ? '' : ' falta') }, [
          miniatura(Hormigas.laminaPorId(l.id, 20), 80, !si),
          Neuro.el('figcaption', { texto: si ? l.nombre : '?' }),
        ])
      );
    });
    Neuro.panel({
      titulo: 'Álbum · ' + cuantas + ' de ' + lista.length,
      texto: 'Cada lámina que dejas limpia se queda aquí. Las que faltan salen como una sombra.',
      cuerpo: rejilla,
      botones: [{ texto: 'Cerrar', principal: true }],
    });
  }

  return { crear: crear, abrirAlbum: abrirAlbum, album: album };
})();
