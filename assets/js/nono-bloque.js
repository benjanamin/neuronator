/* Picross 3D jugado sobre el bloque, con three.js.

   Antes el bloque solo se miraba y se jugaba en una capa plana. Jugar en el
   bloque es lo que hace bueno al juego: cada cubo lleva en sus caras el
   numero de las tres lineas que pasan por el, y se rompe tocandolo.

     - Tocar un cubo lo rompe, o lo pinta, segun el modo.
     - Arrastrar gira el bloque. Rueda o pellizco acerca y aleja.
     - El corte quita capas desde fuera, por un eje, para ver el interior.

   Para que no se falle al tocar:
     - Un toque solo cuenta si el dedo casi no se movio. Si se movio, era un
       giro.
     - Con raton, el cubo bajo el puntero lleva un contorno antes de hacer
       clic.
     - Los numeros son grandes, en caras de cubo enteras, y el bloque se
       encaja al hueco que hay.

   Camara ortografica: sin perspectiva todos los cubos miden lo mismo, y un
   cubo del fondo se acierta igual que uno del frente. */
var NonoBloque = (function () {
  'use strict';

  var VACIA = -1;

  function hayWebGL() {
    if (typeof THREE === 'undefined') return false;
    try {
      var l = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (l.getContext('webgl') || l.getContext('experimental-webgl')));
    } catch (e) {
      return false;
    }
  }

  function css(nombre, porDefecto) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(nombre);
    return (v && v.trim()) || porDefecto;
  }

  /* opciones: { caja, pistas, alTocar(idx, alterno) } */
  function crear(contenedor, opciones) {
    if (!hayWebGL()) return null;
    var caja = opciones.caja;
    var mayorEje = Math.max(caja.x, caja.y, caja.z);

    var renderizador;
    try {
      renderizador = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (e) {
      return null;
    }
    renderizador.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderizador.domElement.className = 'lienzo-bloque';
    contenedor.appendChild(renderizador.domElement);

    var escena = new THREE.Scene();
    var camara = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    escena.add(new THREE.AmbientLight(0xffffff, 0.78));
    var sol = new THREE.DirectionalLight(0xffffff, 0.45);
    sol.position.set(3, 8, 6);
    escena.add(sol);
    var relleno = new THREE.DirectionalLight(0xffffff, 0.18);
    relleno.position.set(-6, -2, 3);
    escena.add(relleno);

    var pivote = new THREE.Group();
    escena.add(pivote);

    // --------------------------------------------------- pistas por cubo ---

    var porEje = { x: {}, y: {}, z: {} };
    for (var q = 0; q < opciones.pistas.length; q++) {
      var pi = opciones.pistas[q];
      porEje[pi.eje][pi.a + ':' + pi.b] = pi;
    }
    function lineaX(y, z) {
      return porEje.x[y + ':' + z];
    }
    function lineaY(x, z) {
      return porEje.y[x + ':' + z];
    }
    function lineaZ(x, y) {
      return porEje.z[x + ':' + y];
    }

    // -------------------------------------------------- caras con numero ---

    /* Una textura por combinacion de numero, marca y estado. Son pocas
       (numeros de 0 a 10, tres marcas, cuatro estados) y se comparten entre
       todos los cubos. */
    var COLORES = {
      normal: { fondo: '#d9dde6', borde: '#9aa2b4', texto: '#151a24' },
      pintado: { fondo: css('--accent', '#5ec8c0'), borde: '#2f8a84', texto: '#06201f' },
      mala: { fondo: '#e2615b', borde: '#a3302b', texto: '#ffffff' },
      resaltado: { fondo: '#e4b363', borde: '#a87a2a', texto: '#1d1406' },
    };
    var materiales = {};
    function material(pista, estado) {
      var n = pista ? pista.n : '';
      var g = pista ? pista.grupos : 1;
      var hecha = pista && pista._hecha ? 1 : 0;
      var clave = n + '|' + g + '|' + estado + '|' + hecha;
      if (materiales[clave]) return materiales[clave];
      var t = 128;
      var lienzo = document.createElement('canvas');
      lienzo.width = t;
      lienzo.height = t;
      var c = lienzo.getContext('2d');
      var col = COLORES[estado];
      c.fillStyle = col.fondo;
      c.fillRect(0, 0, t, t);
      c.strokeStyle = col.borde;
      c.lineWidth = 8;
      c.strokeRect(4, 4, t - 8, t - 8);
      if (pista) {
        c.globalAlpha = hecha ? 0.45 : 1;
        c.fillStyle = col.texto;
        c.strokeStyle = col.texto;
        c.font = '700 70px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(String(n), t / 2, t / 2 + 5);
        c.lineWidth = 6;
        if (g === 2) {
          c.beginPath();
          c.arc(t / 2, t / 2, 44, 0, Math.PI * 2);
          c.stroke();
        } else if (g >= 3) {
          c.strokeRect(t / 2 - 42, t / 2 - 42, 84, 84);
        }
      }
      var tex = new THREE.CanvasTexture(lienzo);
      tex.anisotropy = 4;
      materiales[clave] = new THREE.MeshLambertMaterial({ map: tex });
      return materiales[clave];
    }

    // ---------------------------------------------------------- cubos ---

    var geometria = new THREE.BoxGeometry(1, 1, 1);
    var mx = (caja.x - 1) / 2;
    var my = (caja.y - 1) / 2;
    var mz = (caja.z - 1) / 2;
    var cubos = []; // por indice de celda
    var visibles = [];
    for (var z = 0; z < caja.z; z++) {
      for (var y = 0; y < caja.y; y++) {
        for (var x = 0; x < caja.x; x++) {
          var idx = Nono.idx3(x, y, z, caja);
          var m = new THREE.Mesh(geometria, []);
          // y crece hacia abajo en el modelo: se invierte para que la figura
          // salga derecha.
          m.position.set(x - mx, my - y, z - mz);
          m.userData = { idx: idx, x: x, y: y, z: z };
          cubos[idx] = m;
          pivote.add(m);
        }
      }
    }

    // Contorno del cubo bajo el puntero, para el raton.
    var contorno = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.04, 1.04, 1.04)),
      new THREE.LineBasicMaterial({ color: 0xffffff })
    );
    contorno.visible = false;
    pivote.add(contorno);

    // ----------------------------------------------------------- pintar ---

    var ultimo = null;

    /* estado: { celdas, malas, resaltadas, corte: { eje, capas } } */
    function pintar(estado) {
      ultimo = estado;
      var celdas = estado.celdas;
      var malas = Object.create(null);
      var res = Object.create(null);
      var i;
      (estado.malas || []).forEach(function (k) {
        malas[k] = 1;
      });
      (estado.resaltadas || []).forEach(function (k) {
        res[k] = 1;
      });

      // Una linea esta hecha cuando lo que queda en pie ya cumple su pista:
      // su numero se apaga, como un tachon.
      for (i = 0; i < opciones.pistas.length; i++) {
        var p = opciones.pistas[i];
        var patron = [];
        for (var j = 0; j < p.celdas.length; j++) patron.push(celdas[p.celdas[j]] === 0 ? 0 : 1);
        var trozos = Motor.gruposDeLinea(patron);
        var enPie = 0;
        for (j = 0; j < trozos.length; j++) enPie += trozos[j];
        p._hecha = enPie === p.n && (p.grupos >= 3 ? trozos.length >= 3 : trozos.length === p.grupos || p.n === 0);
      }

      var corte = estado.corte || { eje: 'z', capas: 0 };
      visibles = [];
      for (i = 0; i < cubos.length; i++) {
        var cubo = cubos[i];
        var d = cubo.userData;
        var cortado =
          corte.capas > 0 &&
          ((corte.eje === 'x' && d.x >= caja.x - corte.capas) ||
            (corte.eje === 'y' && d.y < corte.capas) ||
            (corte.eje === 'z' && d.z >= caja.z - corte.capas));
        var v = celdas[i];
        cubo.visible = v !== 0 && !cortado;
        if (!cubo.visible) continue;
        visibles.push(cubo);
        var tono = res[i] ? 'resaltado' : malas[i] ? 'mala' : v === 1 ? 'pintado' : 'normal';
        var px = lineaX(d.y, d.z);
        var py = lineaY(d.x, d.z);
        var pz = lineaZ(d.x, d.y);
        // Orden de caras de BoxGeometry: +x, -x, +y, -y, +z, -z.
        cubo.material = [
          material(px, tono),
          material(px, tono),
          material(py, tono),
          material(py, tono),
          material(pz, tono),
          material(pz, tono),
        ];
      }
      if (contorno.visible && contorno.userData.idx !== undefined && !cubos[contorno.userData.idx].visible) {
        contorno.visible = false;
      }
      dibujar();
    }

    // ------------------------------------------------------- camara ---

    var giroY = -Math.PI * 0.22;
    var giroX = Math.PI * 0.16;
    var zoom = 1;

    function medir() {
      var w = contenedor.clientWidth || 300;
      var h = contenedor.clientHeight || 300;
      renderizador.setSize(w, h, false);
      // Casi la diagonal del bloque: cabe girado en casi cualquier angulo, y
      // si un giro raro roza el borde, se aleja con la rueda o el pellizco.
      var diag = Math.sqrt(caja.x * caja.x + caja.y * caja.y + caja.z * caja.z);
      var mundo = diag * 0.94;
      var escala = Math.max(mundo / w, mundo / h);
      camara.left = (-w * escala) / 2;
      camara.right = (w * escala) / 2;
      camara.top = (h * escala) / 2;
      camara.bottom = (-h * escala) / 2;
      camara.zoom = zoom;
      camara.position.set(0, 0, mayorEje * 6);
      camara.lookAt(0, 0, 0);
      camara.updateProjectionMatrix();
      aplicarGiro();
    }

    function aplicarGiro() {
      pivote.rotation.set(giroX, giroY, 0, 'XYZ');
      dibujar();
    }

    function girar(dx, dy) {
      giroY += dx;
      giroX = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, giroX + dy));
      aplicarGiro();
    }

    function enderezar() {
      giroY = -Math.PI * 0.22;
      giroX = Math.PI * 0.16;
      zoom = 1;
      medir();
    }

    function acercar(f) {
      zoom = Math.max(0.6, Math.min(3, zoom * f));
      camara.zoom = zoom;
      camara.updateProjectionMatrix();
      dibujar();
    }

    var pendiente = false;
    function dibujar() {
      if (pendiente) return;
      pendiente = true;
      var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
      raf(function () {
        pendiente = false;
        renderizador.render(escena, camara);
      });
    }

    // ------------------------------------------------------ tocar ---

    var rayo = new THREE.Raycaster();
    var puntero = new THREE.Vector2();
    function cuboEn(ev) {
      var r = renderizador.domElement.getBoundingClientRect();
      puntero.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
      puntero.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
      rayo.setFromCamera(puntero, camara);
      var golpes = rayo.intersectObjects(visibles, false);
      return golpes.length ? golpes[0].object : null;
    }

    function marcarContorno(cubo) {
      if (!cubo) {
        if (contorno.visible) {
          contorno.visible = false;
          dibujar();
        }
        return;
      }
      if (contorno.visible && contorno.userData.idx === cubo.userData.idx) return;
      contorno.position.copy(cubo.position);
      contorno.userData.idx = cubo.userData.idx;
      contorno.visible = true;
      dibujar();
    }

    var dedos = {};
    var inicio = null;
    var girando = false;
    var distPellizco = 0;
    var UMBRAL = 7; // px que se tolera mover el dedo sin que deje de ser un toque

    var lienzo = renderizador.domElement;
    lienzo.addEventListener('contextmenu', function (ev) {
      ev.preventDefault();
    });
    lienzo.addEventListener('pointerdown', function (ev) {
      dedos[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      var ids = Object.keys(dedos);
      if (ids.length === 2) {
        var a = dedos[ids[0]];
        var b = dedos[ids[1]];
        distPellizco = Math.hypot(a.x - b.x, a.y - b.y);
        inicio = null; // dos dedos: ni toque ni giro
        return;
      }
      inicio = { x: ev.clientX, y: ev.clientY, boton: ev.button, shift: ev.shiftKey };
      girando = false;
      try {
        lienzo.setPointerCapture(ev.pointerId);
      } catch (e) {
        /* da igual */
      }
    });
    lienzo.addEventListener('pointermove', function (ev) {
      var antes = dedos[ev.pointerId];
      if (!antes) {
        if (ev.pointerType === 'mouse') marcarContorno(cuboEn(ev));
        return;
      }
      dedos[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      var ids = Object.keys(dedos);
      if (ids.length === 2) {
        var a = dedos[ids[0]];
        var b = dedos[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        if (distPellizco > 0) acercar(d / distPellizco);
        distPellizco = d;
        return;
      }
      if (!inicio) return;
      if (!girando && Math.hypot(ev.clientX - inicio.x, ev.clientY - inicio.y) > UMBRAL) {
        girando = true;
        marcarContorno(null);
      }
      if (girando) {
        ev.preventDefault();
        girar((ev.clientX - antes.x) * 0.011, (ev.clientY - antes.y) * 0.011);
      }
    });
    function soltar(ev) {
      var eraToque = inicio && !girando && Object.keys(dedos).length === 1;
      delete dedos[ev.pointerId];
      if (eraToque && ev.type === 'pointerup') {
        var cubo = cuboEn(ev);
        if (cubo && opciones.alTocar) {
          opciones.alTocar(cubo.userData.idx, inicio.boton === 2 || inicio.shift);
        }
      }
      if (!Object.keys(dedos).length) {
        inicio = null;
        girando = false;
        distPellizco = 0;
      }
    }
    lienzo.addEventListener('pointerup', soltar);
    lienzo.addEventListener('pointercancel', soltar);
    lienzo.addEventListener('pointerleave', function (ev) {
      if (ev.pointerType === 'mouse') marcarContorno(null);
    });
    lienzo.addEventListener(
      'wheel',
      function (ev) {
        ev.preventDefault();
        acercar(ev.deltaY < 0 ? 1.1 : 1 / 1.1);
      },
      { passive: false }
    );

    /* Un cubo que no se puede romper parpadea en vez de romperse. */
    function destello(idx, tono) {
      var cubo = cubos[idx];
      if (!cubo || !cubo.visible || !ultimo) return;
      var copia = cubo.material;
      var d = cubo.userData;
      var px = lineaX(d.y, d.z);
      var py = lineaY(d.x, d.z);
      var pz = lineaZ(d.x, d.y);
      cubo.material = [
        material(px, tono),
        material(px, tono),
        material(py, tono),
        material(py, tono),
        material(pz, tono),
        material(pz, tono),
      ];
      dibujar();
      setTimeout(function () {
        if (cubo.material !== copia) {
          cubo.material = copia;
          dibujar();
        }
      }, 420);
    }

    var alCambiarTamano = function () {
      medir();
    };
    window.addEventListener('resize', alCambiarTamano);
    medir();

    return {
      pintar: pintar,
      medir: medir,
      enderezar: enderezar,
      acercar: acercar,
      girar: girar,
      destello: destello,
      destruir: function () {
        window.removeEventListener('resize', alCambiarTamano);
        geometria.dispose();
        Object.keys(materiales).forEach(function (k) {
          if (materiales[k].map) materiales[k].map.dispose();
          materiales[k].dispose();
        });
        renderizador.dispose();
        if (lienzo.parentNode) lienzo.parentNode.removeChild(lienzo);
      },
    };
  }

  return { crear: crear, hayWebGL: hayWebGL };
})();
