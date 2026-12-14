/* La mesa de Shikaku.

   Se juega arrastrando: el dedo baja en una celda y sube en otra, y lo que
   queda entre las dos es el rectangulo. Tocar un rectangulo ya hecho lo
   quita. No hay mas gestos, porque en el telefono cada gesto extra es una
   cosa que se aprende mal y se hace sin querer. */
var ShikakuUI = (function () {
  'use strict';

  var el = function () {
    return Neuro.el.apply(null, arguments);
  };

  // Colores de relleno de los rectangulos. Se reparten en orden, no al azar,
  // para que dos vecinos no salgan casi iguales.
  var TONOS = 10;

  function crear(opciones) {
    var raiz = opciones.raiz;
    var refs = {};
    var est = {
      p: null,
      rects: [],
      pila: [],
      arrastre: null,
      jugadas: 0,
      resuelto: false,
    };

    montar();

    function montar() {
      raiz.innerHTML = '';
      refs.barra = el('div', { clase: 'barra-juego' });
      refs.zona = el('div', { clase: 'zona-rejilla' });
      refs.marcador = el('div', { clase: 'marcador' });
      refs.acciones = el('div', { clase: 'acciones' });
      var controles = el('div', { clase: 'controles' }, [
        el('div', { clase: 'controles-inner' }, [refs.marcador, refs.acciones]),
      ]);
      raiz.appendChild(refs.barra);
      raiz.appendChild(refs.zona);
      raiz.appendChild(controles);
      Neuro.alRedimensionar(ajustar);
    }

    // ---------------------------------------------------------- cargar ---

    function cargar(nivel, semilla, ops) {
      ops = ops || {};
      est.nivel = nivel;
      refs.zona.innerHTML = '';
      refs.zona.appendChild(el('p', { clase: 'pie-juego', texto: 'Generando...' }));

      var guardada = ops.forzarNuevo ? null : Neuro.leerPartida(clave(nivel));
      setTimeout(function () {
        var p;
        if (guardada && guardada.p) {
          p = guardada.p;
          p.catalogo = Catalogo.rejillas.shikaku;
        } else {
          p = Shikaku.crear(nivel, semilla || 'sk' + Date.now(), 8000);
        }
        est.p = p;
        est.rects = guardada && guardada.rects ? guardada.rects : [];
        est.pila = [];
        est.jugadas = guardada ? guardada.jugadas || 0 : 0;
        est.resuelto = false;
        construir();
        if (opciones.alCargar) opciones.alCargar(p);
      }, 10);
    }

    function clave(nivel) {
      return 'shikaku:' + nivel;
    }

    function guardar() {
      Neuro.guardarPartida(clave(est.nivel), {
        p: est.p,
        rects: est.rects,
        jugadas: est.jugadas,
      });
    }

    // --------------------------------------------------------- construir ---

    function construir() {
      var p = est.p;
      refs.zona.innerHTML = '';
      var rej = el('div', { clase: 'shikaku', role: 'grid' });
      rej.style.gridTemplateColumns = 'repeat(' + p.lado + ', var(--celda))';
      refs.celdas = [];
      for (var i = 0; i < p.lado * p.lado; i++) {
        var b = el('button', { clase: 'celda', type: 'button', 'data-i': String(i) });
        rej.appendChild(b);
        refs.celdas.push(b);
      }
      for (var k = 0; k < p.pistas.length; k++) {
        var c = refs.celdas[p.pistas[k].celda];
        c.classList.add('pista');
        c.textContent = String(p.pistas[k].area);
      }
      refs.rejilla = rej;
      refs.zona.appendChild(rej);
      gestos(rej);
      construirAcciones();
      ajustar();
      pintar();
    }

    function construirAcciones() {
      refs.acciones.innerHTML = '';
      refs.btnDeshacer = el('button', {
        clase: 'boton',
        type: 'button',
        texto: 'Deshacer',
        onclick: deshacer,
      });
      refs.acciones.appendChild(refs.btnDeshacer);
      refs.acciones.appendChild(
        el('button', { clase: 'boton', type: 'button', texto: 'Pista', onclick: pista })
      );
      refs.acciones.appendChild(
        el('button', { clase: 'boton', type: 'button', texto: 'Comprobar', onclick: comprobar })
      );
    }

    function ajustar() {
      if (!refs.rejilla || !est.p) return;
      Neuro.encajar(refs.rejilla, est.p.lado, est.p.lado, refs.zona, 44);
    }

    // ------------------------------------------------------------ gestos ---

    /* Arrastrar dibuja. Se usa pointer, que cubre dedo y raton con el mismo
       codigo, y se captura el puntero para que salirse de la rejilla no
       deje un rectangulo a medias. */
    function gestos(rej) {
      rej.addEventListener('pointerdown', function (ev) {
        var i = deEvento(ev);
        if (i < 0 || est.resuelto) return;
        ev.preventDefault();
        var puesto = rectEn(i);
        if (puesto >= 0) {
          // Tocar dentro de uno hecho lo quita.
          empujar();
          est.rects.splice(puesto, 1);
          est.jugadas++;
          pintar();
          guardar();
          return;
        }
        est.arrastre = { desde: i, hasta: i };
        try {
          rej.setPointerCapture(ev.pointerId);
        } catch (e) {
          /* algunos navegadores no lo permiten: se sigue igual */
        }
        pintar();
      });

      rej.addEventListener('pointermove', function (ev) {
        if (!est.arrastre) return;
        var i = deEvento(ev);
        if (i < 0 || i === est.arrastre.hasta) return;
        est.arrastre.hasta = i;
        pintar();
      });

      function soltar() {
        if (!est.arrastre) return;
        var r = normal(est.arrastre.desde, est.arrastre.hasta);
        est.arrastre = null;
        if (cabe(r)) {
          empujar();
          est.rects.push(r);
          est.jugadas++;
          guardar();
        }
        pintar();
        if (completo()) comprobar();
      }
      rej.addEventListener('pointerup', soltar);
      rej.addEventListener('pointercancel', soltar);
    }

    /* De un evento a la celda que hay debajo. Se mira por coordenadas y no
       por el destino del evento, porque con el puntero capturado el destino
       siempre es la rejilla. */
    function deEvento(ev) {
      var p = est.p;
      var caja = refs.rejilla.getBoundingClientRect();
      var celda = caja.width / p.lado;
      var x = Math.floor((ev.clientX - caja.left) / celda);
      var y = Math.floor((ev.clientY - caja.top) / celda);
      if (x < 0 || y < 0 || x >= p.lado || y >= p.lado) return -1;
      return Shikaku.idx(x, y, p.lado);
    }

    function normal(a, b) {
      var lado = est.p.lado;
      var ax = a % lado;
      var ay = Math.floor(a / lado);
      var bx = b % lado;
      var by = Math.floor(b / lado);
      return {
        x: Math.min(ax, bx),
        y: Math.min(ay, by),
        w: Math.abs(ax - bx) + 1,
        h: Math.abs(ay - by) + 1,
      };
    }

    function rectEn(celda) {
      var lado = est.p.lado;
      var x = celda % lado;
      var y = Math.floor(celda / lado);
      for (var i = 0; i < est.rects.length; i++) {
        var r = est.rects[i];
        if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return i;
      }
      return -1;
    }

    /* Un rectangulo nuevo no puede pisar a otro. Puede llevar cero pistas o
       una; con dos es un error seguro y no se deja poner. */
    function cabe(r) {
      var lado = est.p.lado;
      var pistas = 0;
      for (var y = r.y; y < r.y + r.h; y++) {
        for (var x = r.x; x < r.x + r.w; x++) {
          var c = Shikaku.idx(x, y, lado);
          if (rectEn(c) >= 0) return false;
          for (var k = 0; k < est.p.pistas.length; k++) {
            if (est.p.pistas[k].celda === c) pistas++;
          }
        }
      }
      return pistas <= 1;
    }

    function empujar() {
      est.pila.push(JSON.stringify(est.rects));
      if (est.pila.length > 60) est.pila.shift();
    }

    function deshacer() {
      if (!est.pila.length) return;
      est.rects = JSON.parse(est.pila.pop());
      pintar();
      guardar();
    }

    function completo() {
      var tapadas = 0;
      for (var i = 0; i < est.rects.length; i++) tapadas += est.rects[i].w * est.rects[i].h;
      return tapadas === est.p.lado * est.p.lado;
    }

    // ------------------------------------------------------------ pintar ---

    function pintar() {
      var p = est.p;
      var i;
      for (i = 0; i < refs.celdas.length; i++) {
        var b = refs.celdas[i];
        b.className = 'celda' + (b.classList.contains('pista') ? ' pista' : '');
        b.style.removeProperty('--tono');
      }
      for (i = 0; i < est.rects.length; i++) pintarRect(est.rects[i], i % TONOS, false);
      if (est.arrastre) {
        var r = normal(est.arrastre.desde, est.arrastre.hasta);
        pintarRect(r, -1, !cabe(r));
      }
      if (refs.btnDeshacer) refs.btnDeshacer.disabled = !est.pila.length;
      marcador();
    }

    function pintarRect(r, tono, malo) {
      var lado = est.p.lado;
      for (var y = r.y; y < r.y + r.h; y++) {
        for (var x = r.x; x < r.x + r.w; x++) {
          var b = refs.celdas[Shikaku.idx(x, y, lado)];
          if (!b) continue;
          if (tono >= 0) {
            b.classList.add('puesta');
            b.style.setProperty('--tono', String(tono));
          } else {
            b.classList.add(malo ? 'arrastre-mal' : 'arrastre');
          }
          if (y === r.y) b.classList.add('borde-arriba');
          if (y === r.y + r.h - 1) b.classList.add('borde-abajo');
          if (x === r.x) b.classList.add('borde-izq');
          if (x === r.x + r.w - 1) b.classList.add('borde-der');
        }
      }
    }

    function marcador() {
      var faltan = est.p.pistas.length - est.rects.length;
      refs.marcador.innerHTML = '';
      [
        { valor: String(est.rects.length), pie: 'hechos' },
        { valor: String(Math.max(0, faltan)), pie: 'faltan' },
        { valor: String(est.jugadas), pie: 'jugadas' },
      ].forEach(function (m) {
        refs.marcador.appendChild(
          el('div', { clase: 'dato' }, [
            el('strong', { texto: m.valor }),
            el('small', { texto: m.pie }),
          ])
        );
      });
    }

    // ------------------------------------------------------- pista y fin ---

    /* La pista no da el rectangulo entero: da una pista a la que solo le
       queda un sitio posible. Es la que se podia haber visto. */
    function pista() {
      var p = est.p;
      var libres = [];
      for (var k = 0; k < p.pistas.length; k++) {
        var yaEsta = false;
        for (var j = 0; j < est.rects.length; j++) {
          var r = est.rects[j];
          var px = p.pistas[k].celda % p.lado;
          var py = Math.floor(p.pistas[k].celda / p.lado);
          if (px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h) yaEsta = true;
        }
        if (!yaEsta) libres.push(p.pistas[k]);
      }
      if (!libres.length) {
        Neuro.panel({
          titulo: 'Ya estan todos',
          cuerpo: el('p', { texto: 'Cada numero tiene ya su rectangulo. Toca Comprobar.' }),
          botones: [{ texto: 'Vale' }],
        });
        return;
      }
      var elegida = null;
      var sitios = null;
      for (var i = 0; i < libres.length; i++) {
        var posibles = Shikaku.colocaciones(libres[i], p.lado, p.pistas).filter(function (r) {
          return cabe(r);
        });
        if (!elegida || posibles.length < sitios.length) {
          elegida = libres[i];
          sitios = posibles;
        }
      }
      var texto =
        sitios.length === 1
          ? 'Al ' + elegida.area + ' marcado solo le queda un sitio posible. Mira por donde no cabe.'
          : 'Empieza por el ' + elegida.area + ' marcado: es al que menos sitios le quedan (' +
            sitios.length + ').';
      refs.celdas[elegida.celda].classList.add('senalada');
      Neuro.panel({
        titulo: 'Por aqui',
        cuerpo: el('p', { texto: texto }),
        botones: [{ texto: 'Vale' }],
      });
    }

    function comprobar() {
      if (Shikaku.correcto(est.p, est.rects)) {
        est.resuelto = true;
        Neuro.registrar('shikaku', { nivel: est.p.nivel, jugadas: est.jugadas, acierto: 1, completado: 1 });
        Neuro.guardarPartida(clave(est.nivel), null);
        Neuro.panel({
          titulo: 'Resuelto',
          cuerpo: el('p', {
            texto: 'La rejilla queda partida en ' + est.rects.length + ' rectangulos, uno por numero.',
          }),
          botones: [
            { texto: 'Otro', fn: function () { cargar(est.nivel, null, { forzarNuevo: true }); } },
            { texto: 'Cerrar' },
          ],
        });
        return;
      }
      var falta = est.p.lado * est.p.lado;
      for (var i = 0; i < est.rects.length; i++) falta -= est.rects[i].w * est.rects[i].h;
      var texto = falta > 0
        ? 'Quedan ' + falta + ' celdas sin tapar.'
        : 'Estan todas tapadas, pero algun rectangulo no cuadra con su numero.';
      Neuro.panel({
        titulo: 'Todavia no',
        cuerpo: el('p', { texto: texto }),
        botones: [{ texto: 'Seguir' }],
      });
    }

    return {
      cargar: cargar,
      nuevo: function () {
        cargar(est.nivel, null, { forzarNuevo: true });
      },
      estado: function () {
        return est;
      },
    };
  }

  return { crear: crear };
})();
