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
       direccional que queda solo marca el canto de cada cubo. Las dos luces
       suman 1 en la cara de delante, asi el cubo tiene el mismo color que su
       caja. Con ambiente 1 la cara salia un 20 % mas clara, y la crema se
       confundia con el blanco. */
    escena.add(new THREE.AmbientLight(0xffffff, 0.8));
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

    /* Una hormiga vista desde arriba: abdomen, cintura, torso y cabeza
       redondos, seis patas que se mueven al andar y dos antenas. El abdomen
       lleva el color de su caja: asi se ve de que caja es cada hormiga.
       La camara mira de frente, asi que la hormiga vive en el plano x-y y
       "delante" es +y. */
    var piel = new THREE.MeshPhongMaterial({ color: 0x2b1d16, shininess: 60, specular: 0x554433 });
    var brillo = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
    var sombra = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 });
    var pielColor = Hormigas.COLORES.map(function (c) {
      return new THREE.MeshPhongMaterial({
        color: new THREE.Color(c.css).multiplyScalar(0.85),
        shininess: 50,
        specular: 0x333333,
      });
    });
    var geoBola = new THREE.SphereGeometry(1, 14, 10);
    // Gruesas a proposito: a 13 px por casilla una pata fina no se ve.
    var geoPata = new THREE.CylinderGeometry(0.038, 0.028, 1, 6);
    var geoSombra = new THREE.CircleGeometry(1, 16);
    var geoCarga = new THREE.BoxGeometry(0.3, 0.3, 0.3);

    function bola(material, rx, ry, rz, x, y, z) {
      var m = new THREE.Mesh(geoBola, material);
      m.scale.set(rx, ry, rz);
      m.position.set(x, y, z);
      return m;
    }

    /* Un palito de A a B: el cilindro va a lo largo de y, asi que se pone en
       el punto medio, se estira al largo y se gira hacia B. */
    function segmento(ax, ay, bx, by) {
      var m = new THREE.Mesh(geoPata, piel);
      var dx = bx - ax;
      var dy = by - ay;
      m.scale.y = Math.sqrt(dx * dx + dy * dy);
      m.position.set((ax + bx) / 2, (ay + by) / 2, 0.02);
      m.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
      return m;
    }

    /* Una pata: muslo hasta la rodilla y tibia hasta el pie. El grupo es la
       articulacion en el torso, y es lo que se balancea al andar. "haciaY"
       es +1 para la delantera, 0 para la del medio y -1 para la trasera. */
    function pata(lado, y0, haciaY) {
      var raiz = new THREE.Group();
      raiz.position.set(0, y0, 0);
      var rx = lado * 0.17;
      var ry = 0.05 + haciaY * 0.06;
      var px = lado * 0.26;
      var py = haciaY * 0.2 - 0.02;
      raiz.add(segmento(lado * 0.04, 0, rx, ry));
      raiz.add(segmento(rx, ry, px, py));
      return raiz;
    }

    function nuevaHormiga(color) {
      var g = new THREE.Group();
      var cuerpo = new THREE.Group();
      g.add(cuerpo);

      var sombraM = new THREE.Mesh(geoSombra, sombra);
      sombraM.scale.set(0.2, 0.42, 1);
      sombraM.position.set(0.04, -0.06, -0.2);
      cuerpo.add(sombraM);

      // Las patas van debajo del cuerpo: se anaden primero.
      var patas = [];
      [-1, 1].forEach(function (lado) {
        [1, 0, -1].forEach(function (haciaY, k) {
          var p = pata(lado, 0.06 + haciaY * 0.03, haciaY);
          // Tripode: delantera y trasera de un lado van con la del medio del otro.
          p.userData.fase = (k % 2 === 0 ? 0 : Math.PI) + (lado > 0 ? Math.PI : 0);
          cuerpo.add(p);
          patas.push(p);
        });
      });

      // El abdomen lleva un borde oscuro: una bola algo mayor detras. Sin el,
      // una hormiga de caja blanca se perdia sobre los cubos claros.
      cuerpo.add(bola(piel, 0.165, 0.215, 0.1, 0, -0.2, 0)); // borde
      cuerpo.add(bola(pielColor[color] || piel, 0.14, 0.19, 0.11, 0, -0.2, 0.05)); // abdomen
      cuerpo.add(bola(piel, 0.04, 0.05, 0.04, 0, -0.03, 0.05)); // cintura
      cuerpo.add(bola(piel, 0.085, 0.11, 0.07, 0, 0.06, 0.05)); // torso
      cuerpo.add(bola(piel, 0.115, 0.1, 0.08, 0, 0.22, 0.05)); // cabeza
      cuerpo.add(bola(brillo, 0.035, 0.05, 0.01, -0.05, -0.15, 0.17)); // reflejo
      cuerpo.add(bola(brillo, 0.025, 0.02, 0.01, -0.03, 0.24, 0.14));

      // Antenas: dos tramos, abiertas hacia delante.
      [-1, 1].forEach(function (lado) {
        cuerpo.add(segmento(lado * 0.04, 0.28, lado * 0.1, 0.4));
        cuerpo.add(segmento(lado * 0.1, 0.4, lado * 0.17, 0.44));
      });
      g.userData.patas = patas;
      g.userData.cuerpo = cuerpo;
      // Algo mas grandes que una casilla de verdad: si no, en el telefono
      // eran puntos y no se veia que van a buscar los cubos.
      g.scale.set(1.6, 1.6, 1.6);
      return g;
    }

    /* El paso: las patas se balancean en tripode y el cuerpo se mece un poco. */
    function andar(h, d) {
      var t = d * 3.2;
      var patas = h.userData.patas || [];
      for (var k = 0; k < patas.length; k++) {
        patas[k].rotation.z = Math.sin(t + patas[k].userData.fase) * 0.35;
      }
      if (h.userData.cuerpo) h.userData.cuerpo.rotation.z = Math.sin(t) * 0.05;
    }

    /* Manda una hormiga por cada cubo, en fila. alSalir se llama cada vez
       que una hormiga sale de su caja: la bandeja descuenta de a una.
       alTerminar se llama cuando todas han cogido su cubo: la vuelta al
       hormiguero ya no hace esperar. */
    function llevarse(indices, color, alTerminar, alSalir) {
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
          if (alSalir) alSalir();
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
        var h = nuevaHormiga(color);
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
          alSalir: alSalir,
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
        if (!a.grupo.visible) {
          a.grupo.visible = true;
          if (a.alSalir) a.alSalir();
        }
        andar(a.grupo, a.d);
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
            mini.position.set(0, 0.36, 0.2);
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
        pielColor.forEach(function (m) {
          m.dispose();
        });
        [piel, brillo, sombra, geoBola, geoPata, geoSombra, geoCarga].forEach(function (m) {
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
