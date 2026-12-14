/* El solido de Picross 3D en three.js.

   Esto reemplaza al dibujo isometrico en SVG. La regla no cambia: aqui se
   MIRA, no se juega. Tocar celdas sigue siendo cosa de la capa plana, que es
   donde todos los objetivos miden lo mismo y no se falla.

   Por que entonces dejar girar: porque girar servia para dos cosas en la DS,
   y solo una era leer numeros. Esa ya esta resuelta, porque la capa plana
   muestra los tres ejes a la vez. La otra era entender la forma, y eso no se
   sustituye con nada: hay que poder darle vueltas.

   Camara ortografica otra vez, por lo mismo de siempre: sin perspectiva los
   cubos no cambian de tamano y la figura se lee igual desde cualquier lado. */
var Nono3D = (function () {
  'use strict';

  var VACIA = -1;

  function hayWebGL() {
    if (typeof THREE === 'undefined') return false;
    try {
      var l = document.createElement('canvas');
      return !!(
        window.WebGLRenderingContext &&
        (l.getContext('webgl') || l.getContext('experimental-webgl'))
      );
    } catch (e) {
      return false;
    }
  }

  function crear(contenedor, caja) {
    if (!hayWebGL()) return null;
    // La caja no es cubica: viene {x,y,z}. Se acepta un numero por si acaso.
    if (typeof caja === 'number') caja = { x: caja, y: caja, z: caja };
    var mayorEje = Math.max(caja.x, caja.y, caja.z);

    var escena = new THREE.Scene();
    var renderizador;
    try {
      renderizador = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (e) {
      return null;
    }
    renderizador.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderizador.domElement.className = 'lienzo3d';
    contenedor.appendChild(renderizador.domElement);

    var camara = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    escena.add(new THREE.AmbientLight(0xffffff, 0.7));
    var sol = new THREE.DirectionalLight(0xffffff, 0.65);
    sol.position.set(4, 6, 8);
    escena.add(sol);
    var relleno = new THREE.DirectionalLight(0xffffff, 0.25);
    relleno.position.set(-6, -3, 2);
    escena.add(relleno);

    var pivote = new THREE.Group();
    escena.add(pivote);

    var geometria = new THREE.BoxGeometry(0.96, 0.96, 0.96);
    var matPintado = new THREE.MeshLambertMaterial({ color: 0x5ec8c0 });
    var matDuda = new THREE.MeshLambertMaterial({
      color: 0x3d465e,
      transparent: true,
      opacity: 0.45,
    });
    var matResaltado = new THREE.MeshLambertMaterial({ color: 0xe4b363 });

    var mallas = [];
    var giroY = Math.PI * 0.25;
    var giroX = -Math.PI * 0.18;

    function medir() {
      var w = contenedor.clientWidth || 200;
      var h = contenedor.clientHeight || 200;
      if (h < 60) h = w;
      renderizador.setSize(w, h, false);
      var mundo = mayorEje * 1.9;
      var escala = Math.max(mundo / w, mundo / h);
      camara.left = (-w * escala) / 2;
      camara.right = (w * escala) / 2;
      camara.top = (h * escala) / 2;
      camara.bottom = (-h * escala) / 2;
      camara.position.set(0, 0, mayorEje * 4);
      camara.lookAt(0, 0, 0);
      camara.updateProjectionMatrix();
      dibujar();
    }

    /* Redibuja el solido. capaViva, si viene, resalta la capa en la que se
       esta trabajando: asi se ve donde estas sin tener que adivinarlo. */
    function pintar(celdas, resaltadas) {
      var marcadas = Object.create(null);
      var i;
      if (resaltadas) for (i = 0; i < resaltadas.length; i++) marcadas[resaltadas[i]] = 1;

      for (i = 0; i < mallas.length; i++) pivote.remove(mallas[i]);
      mallas = [];

      // Cada eje se centra por su cuenta, que es lo que hace que una caja
      // de 9x4x8 salga centrada y no pegada a una esquina.
      var mx = (caja.x - 1) / 2;
      var my = (caja.y - 1) / 2;
      var mz = (caja.z - 1) / 2;
      for (var z = 0; z < caja.z; z++) {
        for (var y = 0; y < caja.y; y++) {
          for (var x = 0; x < caja.x; x++) {
            var idx = Nono.idx3(x, y, z, caja);
            var v = celdas[idx];
            if (v === 0) continue; // roto: ya no esta
            var material = marcadas[idx] ? matResaltado : v === 1 ? matPintado : matDuda;
            var m = new THREE.Mesh(geometria, material);
            // y crece hacia abajo en la capa, asi que se invierte para que la
            // figura se vea derecha.
            m.position.set(x - mx, my - y, z - mz);
            pivote.add(m);
            mallas.push(m);
          }
        }
      }
      pivote.rotation.set(giroX, giroY, 0);
      dibujar();
    }

    function girar(dx, dy) {
      giroY += dx;
      giroX = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, giroX + dy));
      pivote.rotation.set(giroX, giroY, 0);
      dibujar();
    }

    /* Vuelve a una de las cuatro vistas rectas. Util cuando uno se pierde. */
    function enderezar() {
      giroY = Math.round(giroY / (Math.PI / 2)) * (Math.PI / 2) + Math.PI * 0.25;
      giroX = -Math.PI * 0.18;
      pivote.rotation.set(giroX, giroY, 0);
      dibujar();
    }

    function dibujar() {
      renderizador.render(escena, camara);
    }

    /* Arrastrar gira. No escribe en el tablero: mirar no cambia el puzzle. */
    var desdeX = null;
    var desdeY = null;
    renderizador.domElement.addEventListener('pointerdown', function (ev) {
      desdeX = ev.clientX;
      desdeY = ev.clientY;
      try {
        ev.target.setPointerCapture(ev.pointerId);
      } catch (e) {
        /* da igual */
      }
    });
    renderizador.domElement.addEventListener('pointermove', function (ev) {
      if (desdeX === null) return;
      ev.preventDefault();
      girar((ev.clientX - desdeX) * 0.012, (ev.clientY - desdeY) * 0.012);
      desdeX = ev.clientX;
      desdeY = ev.clientY;
    });
    function soltar() {
      desdeX = null;
      desdeY = null;
    }
    renderizador.domElement.addEventListener('pointerup', soltar);
    renderizador.domElement.addEventListener('pointercancel', soltar);

    var alCambiarTamano = function () {
      medir();
    };
    window.addEventListener('resize', alCambiarTamano);
    medir();

    return {
      pintar: pintar,
      girar: girar,
      enderezar: enderezar,
      medir: medir,
      destruir: function () {
        window.removeEventListener('resize', alCambiarTamano);
        geometria.dispose();
        matPintado.dispose();
        matDuda.dispose();
        matResaltado.dispose();
        renderizador.dispose();
        if (renderizador.domElement.parentNode) {
          renderizador.domElement.parentNode.removeChild(renderizador.domElement);
        }
      },
    };
  }

  return { crear: crear, hayWebGL: hayWebGL };
})();
