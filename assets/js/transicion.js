/* Transiciones entre pantallas.

   Cada pantalla es su propio HTML, asi que cambiar de pantalla es cargar una
   pagina nueva. Sin nada mas, eso es un corte en seco: la pantalla se pone en
   blanco y aparece la otra.

   Donde el navegador sabe hacer transiciones entre documentos (Chrome y
   Edge 126 o mas, Safari 18.2 o mas), las hace el: @view-transition en
   app.css. Este script solo le dice el sentido:
     - adelante: del catalogo a un juego. El juego entra por la derecha.
     - atras: de un juego al catalogo. El catalogo entra por la izquierda.
     - lado: entre Hoy, Juegos y Progreso. Fundido, y la barra de abajo no
       se mueve.
   Donde no sabe, se hace un fundido corto a mano: la pagina se apaga al
   salir y se enciende al entrar.

   Va en el <head>, antes que nada: el sentido tiene que estar puesto antes
   del primer pintado de la pagina nueva. Si el sistema pide menos
   movimiento, no hace nada. */
(function () {
  'use strict';

  var raiz = document.documentElement;

  function calma() {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return false;
    }
  }
  if (calma()) return;
  // Las pruebas de interfaz corren en jsdom, que no navega: alli sobra.
  if (/jsdom/i.test(navigator.userAgent || '')) return;

  // Las pantallas de juego son juegos/*.html, menos el catalogo y el progreso.
  function esJuego(url) {
    var ruta;
    try {
      ruta = new URL(url, location.href).pathname;
    } catch (e) {
      return false;
    }
    return /\/juegos\/[^/]+\.html$/.test(ruta) && !/\/juegos\/(todos|progreso)\.html$/.test(ruta);
  }

  function sentido(desde, hasta) {
    var a = esJuego(desde);
    var b = esJuego(hasta);
    if (!a && b) return 'adelante';
    if (a && !b) return 'atras';
    return 'lado';
  }

  // --------------------------------------------- transicion del navegador ---

  if ('onpageswap' in window && 'onpagereveal' in window) {
    // La pagina que se va.
    window.addEventListener('pageswap', function (ev) {
      if (!ev.viewTransition || !ev.activation || !ev.activation.entry) return;
      ev.viewTransition.types.add(sentido(location.href, ev.activation.entry.url));
    });
    // La pagina que llega.
    window.addEventListener('pagereveal', function (ev) {
      if (!ev.viewTransition) return;
      var act = window.navigation && window.navigation.activation;
      if (!act || !act.from || !act.entry) return;
      ev.viewTransition.types.add(sentido(act.from.url, act.entry.url));
    });
    return;
  }

  // ------------------------------------------------------- a mano: fundido ---

  raiz.classList.add('entra');
  setTimeout(function () {
    raiz.classList.remove('entra');
  }, 400);

  document.addEventListener('click', function (ev) {
    if (ev.defaultPrevented || ev.button !== 0) return;
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a || a.target || a.hasAttribute('download')) return;
    var destino;
    try {
      destino = new URL(a.getAttribute('href'), location.href);
    } catch (e) {
      return;
    }
    if (destino.origin !== location.origin) return;
    if (destino.pathname === location.pathname && destino.hash) return;
    ev.preventDefault();
    raiz.classList.add('sale');
    setTimeout(function () {
      location.href = destino.href;
    }, 140);
  });

  // Al volver con el boton de atras, la pagina sale de la cache tal como se
  // fue, apagada. Se enciende otra vez.
  window.addEventListener('pageshow', function (ev) {
    if (ev.persisted) raiz.classList.remove('sale');
  });
})();
