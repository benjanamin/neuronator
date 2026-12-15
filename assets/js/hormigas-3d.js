/* El cuadro de Hormigas en 3D, con three.js.

   Tres decisiones de camara:

     - Camara ORTOGRAFICA, no en perspectiva. Todos los cubos salen del mismo
       tamano en pantalla, miren donde miren. Con perspectiva los de atras
       encogen y fallar el toque se vuelve facil, que es justo la queja que
       arrastran los juegos de cubos en movil.
     - Camara DE FRENTE, no en isometrica. El cuadro es un dibujo y tiene que
       leerse como un dibujo: de lado, un pez queda en un bulto verdoso del
       que hay que leer el nombre debajo para saber que era. Mirandolo de
       frente, los cubos del mismo color se juntan y aparece la figura, que
       es justo lo que hace el juego de telefono en el que se basa.
     - La camara no se mueve ni gira sola. Nada de sacudidas ni de zoom
       automatico: la pantalla solo cambia cuando cambia el juego.

   Los cubos no caen: se los llevan. Una hormiga sale del hormiguero, sube
   hasta su cubo, lo carga y baja con el. Eso no es adorno, es la unica pista
   visual de QUE se esta llevando cada caja y por donde entra.

   Si no hay WebGL, este modulo dice que no y la interfaz se queda con la
   rejilla plana de siempre. La app no depende de esto para funcionar. */
var Hormigas3D = (function () {
  'use strict';

  var VACIO = -1;

  function hayWebGL() {
    if (typeof THREE === 'undefined') return false;
    try {
      var lienzo = document.createElement('canvas');
      return !!(
        window.WebGLRenderingContext &&
        (lienzo.getContext('webgl') || lienzo.getContext('experimental-webgl'))
      );
    } catch (e) {
      return false;
    }
  }

  function calma() {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return false;
    }
  }

  function crear(contenedor, est) {
    if (!hayWebGL()) return null;

    var LADO = 1;
    var ALTO_CUBO = 1;
    var ancho = est.ancho;
    var alto = est.alto;

    var escena = new THREE.Scene();
    var renderizador;
    try {
      renderizador = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (e) {
      return null;
    }
    renderizador.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    contenedor.appendChild(renderizador.domElement);
    renderizador.domElement.className = 'lienzo3d';

    // Ortografica y de frente: el cuadro se lee como el dibujo que es.
    var camara = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    camara.position.set(0, 0, Math.max(ancho, alto) * 2);
    camara.up.set(0, 1, 0);
    camara.lookAt(new THREE.Vector3(0, 0, 0));

    /* Luz casi plana. Con sombras marcadas los colores pierden fuerza y el
       dibujo se apaga; aqui interesa el color limpio, como en el pixel art
       del juego original. El poco de direccional que queda solo marca el
       canto de cada cubo. */
    escena.add(new THREE.AmbientLight(0xffffff, 1));
    var sol = new THREE.DirectionalLight(0xffffff, 0.22);
    sol.position.set(-ancho * 0.4, alto * 0.6, alto * 2);
    escena.add(sol);

    var geometria = new THREE.BoxGeometry(LADO * 0.94, LADO * 0.94, ALTO_CUBO * 0.94);
    var materiales = Hormigas.COLORES.map(function (c) {
      return new THREE.MeshLambertMaterial({ color: new THREE.Color(c.css) });
    });
    var materialTapiado = new THREE.MeshLambertMaterial({ color: 0x55607a });
    /* Los cubos a los que las hormigas todavia no llegan se marcan, pero sin
       matarles el color: a 0.32 de opacidad el dibujo desaparecia y el
       cuadro volvia a ser un bulto. Lo justo para que se note cual esta
       fuera de alcance. */
    var materialLejos = Hormigas.COLORES.map(function (c) {
      var m = new THREE.MeshLambertMaterial({ color: new THREE.Color(c.css) });
      m.transparent = true;
      m.opacity = 0.74;
      return m;
    });

    var grupo = new THREE.Group();
    escena.add(grupo);
    var cubos = new Array(ancho * alto).fill(null);

    // El hormiguero: una loma oscura en el borde de abajo.
    var hormiguero = new THREE.Mesh(
      new THREE.BoxGeometry(ancho * 0.26, 0.5, 0.35),
      new THREE.MeshLambertMaterial({ color: 0x6b4a2f })
    );
    hormiguero.position.set(0, posY(alto - 1) - 1.1, 0.18);
    escena.add(hormiguero);

    var hormigas = [];
    var animando = false;

    function posX(x) {
      return (x - (ancho - 1) / 2) * LADO;
    }
    function posY(y) {
      return ((alto - 1) / 2 - y) * LADO;
    }

    function medir() {
      var w = contenedor.clientWidth || 320;
      var h = contenedor.clientHeight || 320;
      if (h < 80) h = Math.round(w * 0.95);
      renderizador.setSize(w, h, false);
      // El cuadro entero tiene que caber, con aire para el hormiguero.
      var mundoAncho = ancho + 0.8;
      var mundoAlto = alto + 2;
      var escala = Math.max(mundoAncho / w, mundoAlto / h);
      camara.left = (-w * escala) / 2;
      camara.right = (w * escala) / 2;
      camara.top = (h * escala) / 2;
      camara.bottom = (-h * escala) / 2;
      camara.updateProjectionMatrix();
      dibujar();
    }

    /* Pone el tablero al dia: crea los cubos que falten y quita los que ya
       no estan. No anima nada: eso lo hace llevarse(). */
    function pintar(nuevoEst, alcanzables) {
      est = nuevoEst || est;
      var marcados = Object.create(null);
      var i;
      if (alcanzables) for (i = 0; i < alcanzables.length; i++) marcados[alcanzables[i]] = 1;

      for (i = 0; i < est.tablero.length; i++) {
        var v = est.tablero[i];
        if (v === VACIO) {
          if (cubos[i]) {
            grupo.remove(cubos[i]);
            cubos[i] = null;
          }
          continue;
        }
        if (!cubos[i]) {
          var malla = new THREE.Mesh(geometria, materiales[v]);
          malla.position.set(posX(i % ancho), posY(Math.floor(i / ancho)), 0);
          grupo.add(malla);
          cubos[i] = malla;
        }
        var lejos = alcanzables && !marcados[i];
        if (est.pared[i]) cubos[i].material = materialTapiado;
        else cubos[i].material = lejos ? materialLejos[v] : materiales[v];
      }
      dibujar();
    }

    /* Una hormiga: cuerpo y cabeza, nada mas. A este tamano no hace falta mas
       detalle y cuesta la mitad. */
    function nuevaHormiga() {
      var g = new THREE.Group();
      var piel = new THREE.MeshLambertMaterial({ color: 0x2b2118 });
      var cuerpo = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.22), piel);
      var cabeza = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.2), piel);
      cabeza.position.y = 0.33;
      g.add(cuerpo);
      g.add(cabeza);
      g.position.z = 0.6;
      return g;
    }

    /* Manda una hormiga por cada cubo. Devuelve una promesa simple: llama a
       alTerminar cuando todas han vuelto al hormiguero. */
    function llevarse(indices, color, alTerminar) {
      if (!indices.length) {
        if (alTerminar) alTerminar();
        return;
      }
      if (calma()) {
        // Con movimiento reducido no se anima: se quitan y ya.
        for (var k = 0; k < indices.length; k++) {
          if (cubos[indices[k]]) {
            grupo.remove(cubos[indices[k]]);
            cubos[indices[k]] = null;
          }
        }
        dibujar();
        if (alTerminar) alTerminar();
        return;
      }

      var entrada = new THREE.Vector3(0, posY(alto - 1) - 1.1, 0.6);
      var pendientes = indices.length;

      indices.forEach(function (i, orden) {
        var h = nuevaHormiga();
        h.position.copy(entrada);
        escena.add(h);
        var destino = new THREE.Vector3(posX(i % ancho), posY(Math.floor(i / ancho)), 0.6);
        var carga = null;
        hormigas.push({
          grupo: h,
          indice: i,
          color: color,
          destino: destino,
          entrada: entrada.clone(),
          fase: 'ida',
          t: -orden * 0.22, // salen en fila, no todas de golpe
          carga: carga,
          alLlegar: function () {
            pendientes--;
            if (pendientes <= 0 && alTerminar) alTerminar();
          },
        });
      });
      arrancarBucle();
    }

    function suave(t) {
      return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
    }

    var ultimo = 0;
    function paso(ahora) {
      if (!animando) return;
      var dt = ultimo ? Math.min(0.05, (ahora - ultimo) / 1000) : 0.016;
      ultimo = ahora;
      var vivos = 0;

      for (var k = hormigas.length - 1; k >= 0; k--) {
        var a = hormigas[k];
        a.t += dt * 1.5;
        if (a.t < 0) {
          vivos++;
          continue;
        }
        var t = Math.min(1, a.t);
        if (a.fase === 'ida') {
          a.grupo.position.lerpVectors(a.entrada, a.destino, suave(t));
          mirarHacia(a.grupo, a.destino, a.entrada);
          if (t >= 1) {
            // Carga el cubo: desaparece del tablero y viaja con la hormiga.
            if (cubos[a.indice]) {
              grupo.remove(cubos[a.indice]);
              cubos[a.indice] = null;
            }
            var mini = new THREE.Mesh(
              new THREE.BoxGeometry(0.5, 0.5, 0.5),
              materiales[a.color] || materiales[0]
            );
            mini.position.z = 0.45;
            a.grupo.add(mini);
            a.carga = mini;
            a.fase = 'vuelta';
            a.t = 0;
          }
          vivos++;
        } else {
          a.grupo.position.lerpVectors(a.destino, a.entrada, suave(t));
          mirarHacia(a.grupo, a.entrada, a.destino);
          if (t >= 1) {
            escena.remove(a.grupo);
            hormigas.splice(k, 1);
            a.alLlegar();
          } else {
            vivos++;
          }
        }
      }

      dibujar();
      if (vivos > 0) {
        requestAnimationFrame(paso);
      } else {
        animando = false;
        ultimo = 0;
      }
    }

    function mirarHacia(g, hacia, desde) {
      var dx = hacia.x - desde.x;
      var dy = hacia.y - desde.y;
      if (dx === 0 && dy === 0) return;
      g.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
    }

    function arrancarBucle() {
      if (animando) return;
      animando = true;
      ultimo = 0;
      requestAnimationFrame(paso);
    }

    function dibujar() {
      renderizador.render(escena, camara);
    }

    /* De un toque en pantalla al indice de su cubo. Solo para resaltar: en
       Hormigas no se toca el tablero, se tocan las cajas. */
    function cuboEn(clientX, clientY) {
      var caja = renderizador.domElement.getBoundingClientRect();
      var raton = new THREE.Vector2(
        ((clientX - caja.left) / caja.width) * 2 - 1,
        -((clientY - caja.top) / caja.height) * 2 + 1
      );
      var rayo = new THREE.Raycaster();
      rayo.setFromCamera(raton, camara);
      var tocados = rayo.intersectObjects(grupo.children, false);
      if (!tocados.length) return -1;
      for (var i = 0; i < cubos.length; i++) if (cubos[i] === tocados[0].object) return i;
      return -1;
    }

    var alCambiarTamano = function () {
      medir();
    };
    window.addEventListener('resize', alCambiarTamano);

    medir();

    return {
      pintar: pintar,
      llevarse: llevarse,
      cuboEn: cuboEn,
      medir: medir,
      animando: function () {
        return animando;
      },
      destruir: function () {
        window.removeEventListener('resize', alCambiarTamano);
        animando = false;
        geometria.dispose();
        materiales.forEach(function (m) {
          m.dispose();
        });
        materialLejos.forEach(function (m) {
          m.dispose();
        });
        renderizador.dispose();
        if (renderizador.domElement.parentNode) {
          renderizador.domElement.parentNode.removeChild(renderizador.domElement);
        }
      },
    };
  }

  return { crear: crear, hayWebGL: hayWebGL };
})();
