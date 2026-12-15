/* El cuadro de Hormigas en 3D, con three.js.

   Tres decisiones de camara:

     - Camara ORTOGRAFICA, no en perspectiva. Todos los cubos salen del mismo
       tamano en pantalla, miren donde miren. Con perspectiva los de atras
       encogen y fallar el toque se vuelve facil, que es justo la queja que
       arrastran los juegos de cubos en movil.
     - Camara DE FRENTE, no en isometrica. La lamina es un dibujo y tiene que
       leerse como un dibujo.
     - La camara no se mueve ni gira sola. Nada de sacudidas ni de zoom
       automatico: la pantalla solo cambia cuando cambia el juego.

   Los cubos no caen: se los llevan. Alrededor del cuadro hay un camino. Cada
   hormiga sale del hormiguero, recorre el camino hasta quedar enfrente de su
   cubo, entra en linea recta, lo carga y vuelve por donde vino. Eso no es
   adorno: ensena la regla, que es que solo se come el primer cubo de cada
   fila o columna mirando desde fuera.

   Si no hay WebGL, este modulo dice que no y la interfaz se queda con la
   rejilla plana de siempre. La app no depende de esto para funcionar. */
var Hormigas3D = (function () {
  'use strict';

  var VACIO = -1;
  var VELOCIDAD = 18; // casillas por segundo
  var SEPARACION = 0.07; // segundos entre una hormiga y la siguiente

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

  /* Cuanto aire hay alrededor del cuadro, en casillas: el camino y, abajo,
     el hormiguero. La interfaz lo usa para dar forma al marco. */
  var AIRE_LADO = 1.7;
  var AIRE_ABAJO = 2.9;

  function crear(contenedor, est) {
    if (!hayWebGL()) return null;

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

    var camara = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    camara.position.set(0, 0, Math.max(ancho, alto) * 2);
    camara.up.set(0, 1, 0);
    camara.lookAt(new THREE.Vector3(0, 0, 0));

    /* Luz casi plana: interesa el color limpio del pixel art. El poco de
       direccional que queda solo marca el canto de cada cubo. */
    escena.add(new THREE.AmbientLight(0xffffff, 1));
    var sol = new THREE.DirectionalLight(0xffffff, 0.22);
    sol.position.set(-ancho * 0.4, alto * 0.6, alto * 2);
    escena.add(sol);

    var geometria = new THREE.BoxGeometry(0.94, 0.94, 0.94);
    var materiales = Hormigas.COLORES.map(function (c) {
      return new THREE.MeshLambertMaterial({ color: new THREE.Color(c.css) });
    });
    var materialTapiado = new THREE.MeshLambertMaterial({ color: 0x55607a });
    /* Lo que las hormigas todavia no alcanzan se oscurece un poco, sin
       transparencia: con la lamina llena, casi todo esta fuera de alcance al
       empezar, y apagarlo borraba el dibujo. */
    var materialLejos = Hormigas.COLORES.map(function (c) {
      return new THREE.MeshLambertMaterial({ color: new THREE.Color(c.css).multiplyScalar(0.8) });
    });

    var grupo = new THREE.Group();
    escena.add(grupo);
    var cubos = new Array(ancho * alto).fill(null);
    // Cubos que ya son de una hormiga en camino: no se quitan hasta que llega.
    var reservados = Object.create(null);

    function posX(x) {
      return x - (ancho - 1) / 2;
    }
    function posY(y) {
      return (alto - 1) / 2 - y;
    }

    // El camino: un rectangulo de tierra alrededor del cuadro.
    var xi = posX(0) - 1;
    var xd = posX(ancho - 1) + 1;
    var ya = posY(0) + 1;
    var yb = posY(alto - 1) - 1;
    var tierra = new THREE.MeshLambertMaterial({ color: 0x5b4030 });
    [
      [0, ya, ancho + 2.6, 0.7],
      [0, yb, ancho + 2.6, 0.7],
      [xi, 0, 0.7, alto + 2.6],
      [xd, 0, 0.7, alto + 2.6],
    ].forEach(function (t) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(t[2], t[3], 0.1), tierra);
      m.position.set(t[0], t[1], -0.5);
      escena.add(m);
    });

    // El hormiguero: una loma bajo el camino, en el centro.
    var hormiguero = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 1.3, 0.9, 20, 1, false, 0, Math.PI),
      new THREE.MeshLambertMaterial({ color: 0x3a2a1f })
    );
    hormiguero.rotation.x = Math.PI / 2;
    hormiguero.rotation.y = Math.PI / 2;
    hormiguero.position.set(0, yb - 1.25, 0);
    escena.add(hormiguero);
    var boca = new THREE.Vector3(0, yb - 1.1, 0.6);

    var hormigas = [];
    var animando = false;

    function medir() {
      var w = contenedor.clientWidth || 320;
      var h = contenedor.clientHeight || 320;
      if (h < 80) h = Math.round(w * 0.95);
      renderizador.setSize(w, h, false);
      var mundoAncho = ancho + AIRE_LADO * 2;
      var mundoAlto = alto + AIRE_LADO + AIRE_ABAJO;
      var escala = Math.max(mundoAncho / w, mundoAlto / h);
      var centroY = (AIRE_LADO - AIRE_ABAJO) / 2;
      camara.left = (-w * escala) / 2;
      camara.right = (w * escala) / 2;
      camara.top = (h * escala) / 2 + centroY;
      camara.bottom = (-h * escala) / 2 + centroY;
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
          if (cubos[i] && !reservados[i]) {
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

    // ----------------------------------------------------------- camino ---

    /* El rectangulo del camino como una linea cerrada: se mide en distancia
       recorrida desde la esquina de abajo a la izquierda, en sentido
       antihorario. */
    var esquinas = [
      new THREE.Vector3(xi, yb, 0.6),
      new THREE.Vector3(xd, yb, 0.6),
      new THREE.Vector3(xd, ya, 0.6),
      new THREE.Vector3(xi, ya, 0.6),
    ];
    var lados = [xd - xi, ya - yb, xd - xi, ya - yb];
    var perimetro = lados[0] + lados[1] + lados[2] + lados[3];
    var inicioLado = [0, lados[0], lados[0] + lados[1], lados[0] + lados[1] + lados[2]];

    function enCamino(p) {
      if (Math.abs(p.y - yb) < 1e-6) return p.x - xi;
      if (Math.abs(p.x - xd) < 1e-6) return inicioLado[1] + (p.y - yb);
      if (Math.abs(p.y - ya) < 1e-6) return inicioLado[2] + (xd - p.x);
      return inicioLado[3] + (ya - p.y);
    }

    /* Puntos del camino para ir de "desde" a "hasta" por el lado mas corto. */
    function porCamino(desde, hasta) {
      var a = enCamino(desde);
      var b = enCamino(hasta);
      var ida = (b - a + perimetro) % perimetro;
      var adelante = ida <= perimetro - ida;
      var puntos = [];
      var k;
      if (adelante) {
        for (k = 0; k < 4; k++) {
          var s = (inicioLado[k] - a + perimetro) % perimetro;
          if (s > 0 && s < ida) puntos.push({ s: s, p: esquinas[k] });
        }
      } else {
        var vuelta = perimetro - ida;
        for (k = 0; k < 4; k++) {
          var s2 = (a - inicioLado[k] + perimetro) % perimetro;
          if (s2 > 0 && s2 < vuelta) puntos.push({ s: s2, p: esquinas[k] });
        }
      }
      puntos.sort(function (m, n) {
        return m.s - n.s;
      });
      return puntos.map(function (m) {
        return m.p.clone();
      });
    }

    /* La ruta de una hormiga a su cubo: del hormiguero al camino, por el
       camino hasta quedar enfrente del cubo, y en linea recta hasta el. Se
       elige el lado con la linea despejada que deja la ruta mas corta. */
    function ruta(indice) {
      var x = indice % ancho;
      var y = Math.floor(indice / ancho);
      var tablero = est.tablero;
      function libre(desde, paso, cuantos) {
        for (var k = 0, j = desde; k < cuantos; k++, j += paso) {
          if (tablero[j] !== VACIO && j !== indice) return false;
        }
        return true;
      }
      var candidatos = [];
      if (libre((alto - 1) * ancho + x, -ancho, alto - 1 - y)) {
        candidatos.push(new THREE.Vector3(posX(x), yb, 0.6));
      }
      if (libre(x, ancho, y)) candidatos.push(new THREE.Vector3(posX(x), ya, 0.6));
      if (libre(y * ancho, 1, x)) candidatos.push(new THREE.Vector3(xi, posY(y), 0.6));
      if (libre(y * ancho + ancho - 1, -1, ancho - 1 - x)) {
        candidatos.push(new THREE.Vector3(xd, posY(y), 0.6));
      }
      // Si nada esta despejado (no deberia pasar), se entra por abajo.
      if (!candidatos.length) candidatos.push(new THREE.Vector3(posX(x), yb, 0.6));

      var entrada = new THREE.Vector3(0, yb, 0.6);
      var cubo = new THREE.Vector3(posX(x), posY(y), 0.6);
      var mejor = null;
      candidatos.forEach(function (salida) {
        var puntos = [boca.clone(), entrada.clone()]
          .concat(porCamino(entrada, salida))
          .concat([salida, cubo.clone()]);
        var largo = medirRuta(puntos);
        if (!mejor || largo < mejor.largo) mejor = { puntos: puntos, largo: largo };
      });
      return mejor;
    }

    function medirRuta(puntos) {
      var total = 0;
      for (var k = 1; k < puntos.length; k++) total += puntos[k].distanceTo(puntos[k - 1]);
      return total;
    }

    /* Donde esta y hacia donde mira una hormiga que lleva "d" recorrido. */
    function situar(h, puntos, d) {
      for (var k = 1; k < puntos.length; k++) {
        var tramo = puntos[k].distanceTo(puntos[k - 1]);
        if (d <= tramo || k === puntos.length - 1) {
          var t = tramo ? Math.min(1, d / tramo) : 1;
          h.position.lerpVectors(puntos[k - 1], puntos[k], t);
          var dx = puntos[k].x - puntos[k - 1].x;
          var dy = puntos[k].y - puntos[k - 1].y;
          if (dx || dy) h.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
          return;
        }
        d -= tramo;
      }
    }

    // ---------------------------------------------------------- hormigas ---

    /* Una hormiga: abdomen, torso y cabeza. A este tamano no hace falta mas. */
    var piel = new THREE.MeshLambertMaterial({ color: 0x1f1712 });
    var geoAbdomen = new THREE.BoxGeometry(0.34, 0.36, 0.22);
    var geoTorso = new THREE.BoxGeometry(0.2, 0.18, 0.18);
    var geoCabeza = new THREE.BoxGeometry(0.26, 0.22, 0.2);
    var geoCarga = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    function nuevaHormiga() {
      var g = new THREE.Group();
      var abdomen = new THREE.Mesh(geoAbdomen, piel);
      abdomen.position.y = -0.2;
      var torso = new THREE.Mesh(geoTorso, piel);
      var cabeza = new THREE.Mesh(geoCabeza, piel);
      cabeza.position.y = 0.2;
      g.add(abdomen);
      g.add(torso);
      g.add(cabeza);
      // Algo mas grandes que una casilla de verdad: si no, en el telefono
      // eran puntos y no se veia que van a buscar los cubos.
      g.scale.set(1.35, 1.35, 1.35);
      return g;
    }

    /* Manda una hormiga por cada cubo, en fila. alTerminar se llama cuando
       todas han cogido su cubo: la vuelta al hormiguero ya no hace esperar. */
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

      var pendientes = indices.length;
      // Las que van mas cerca salen primero: la fila no se adelanta a si misma.
      var rutas = indices.map(function (i) {
        reservados[i] = 1;
        return { indice: i, ruta: ruta(i) };
      });
      rutas.sort(function (a, b) {
        return a.ruta.largo - b.ruta.largo;
      });

      rutas.forEach(function (r, orden) {
        var h = nuevaHormiga();
        h.position.copy(boca);
        h.visible = false;
        escena.add(h);
        hormigas.push({
          grupo: h,
          indice: r.indice,
          color: color,
          puntos: r.ruta.puntos,
          largo: r.ruta.largo,
          fase: 'ida',
          d: -orden * SEPARACION * VELOCIDAD, // salen en fila, no todas de golpe
          alLlegar: function () {
            pendientes--;
            if (pendientes <= 0 && alTerminar) alTerminar();
          },
        });
      });
      arrancarBucle();
    }

    var ultimo = 0;
    function paso(ahora) {
      if (!animando) return;
      var dt = ultimo ? Math.min(0.05, (ahora - ultimo) / 1000) : 0.016;
      ultimo = ahora;

      for (var k = hormigas.length - 1; k >= 0; k--) {
        var a = hormigas[k];
        a.d += dt * VELOCIDAD;
        if (a.d < 0) continue;
        a.grupo.visible = true;
        if (a.fase === 'ida') {
          situar(a.grupo, a.puntos, a.d);
          if (a.d >= a.largo) {
            // Carga el cubo: desaparece del tablero y viaja con la hormiga.
            delete reservados[a.indice];
            if (cubos[a.indice] && est.tablero[a.indice] === VACIO) {
              grupo.remove(cubos[a.indice]);
              cubos[a.indice] = null;
            }
            var mini = new THREE.Mesh(geoCarga, materiales[a.color] || materiales[0]);
            mini.position.set(0, 0.42, 0.3);
            a.grupo.add(mini);
            a.fase = 'vuelta';
            a.puntos = a.puntos.slice().reverse();
            a.d = 0;
            a.alLlegar();
          }
        } else {
          situar(a.grupo, a.puntos, a.d);
          if (a.d >= a.largo) {
            escena.remove(a.grupo);
            hormigas.splice(k, 1);
          }
        }
      }

      dibujar();
      if (hormigas.length) {
        requestAnimationFrame(paso);
      } else {
        animando = false;
        ultimo = 0;
      }
    }

    function arrancarBucle() {
      if (animando) return;
      animando = true;
      ultimo = 0;
      requestAnimationFrame(paso);
    }

    /* Se recogen todas las hormigas de golpe: hace falta al deshacer, para
       que una hormiga en camino no se lleve un cubo que ha vuelto. */
    function cancelar() {
      hormigas.forEach(function (a) {
        escena.remove(a.grupo);
      });
      hormigas = [];
      reservados = Object.create(null);
      animando = false;
      ultimo = 0;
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
      cancelar: cancelar,
      cuboEn: cuboEn,
      medir: medir,
      animando: function () {
        return animando;
      },
      destruir: function () {
        window.removeEventListener('resize', alCambiarTamano);
        cancelar();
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

  return { crear: crear, hayWebGL: hayWebGL, AIRE_LADO: AIRE_LADO, AIRE_ABAJO: AIRE_ABAJO };
})();
