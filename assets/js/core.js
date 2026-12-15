/* Piezas comunes: guardado, ajustes, racha, historial, cronometro y paneles.

   Todo el estado vive en una sola clave de localStorage. Cada lectura y cada
   escritura va dentro de try/catch, porque en ventana privada el navegador
   lanza excepcion en vez de devolver vacio. */
var Neuro = (function () {
  'use strict';

  var CLAVE = 'neuronator.v1';
  var TOPE_HISTORIAL = 120;
  var TOPE_DIAS = 400;

  var cache = null;

  function base() {
    return {
      version: 1,
      ajustes: {
        marcarErrores: false, // la prisa y el castigo suben la carga mental
        mostrarReloj: true,
        numeroPrimero: false,
        autoNotas: false,
        resaltarIguales: true,
      },
      dias: [],
      historial: {},
      partidas: {},
      leitner: {},
      vistos: {},
    };
  }

  function cargar() {
    if (cache) return cache;
    try {
      var crudo = localStorage.getItem(CLAVE);
      cache = crudo ? JSON.parse(crudo) : base();
    } catch (e) {
      cache = base();
    }
    var b = base();
    for (var k in b) if (cache[k] === undefined) cache[k] = b[k];
    for (var a in b.ajustes) {
      if (cache.ajustes[a] === undefined) cache.ajustes[a] = b.ajustes[a];
    }
    return cache;
  }

  function guardar() {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(cargar()));
    } catch (e) {
      /* sin espacio o en privado: la partida sigue, solo no se recuerda */
    }
  }

  /* Elige uno de "ids" que no haya salido todavia en ese grupo. Cuando se
     agotan todos, empieza otra vuelta y evita repetir el ultimo.

     Hace falta para la lectura. Con azar puro y diez textos, a la cuarta
     sesion habia un cincuenta por ciento de repetir, y un texto repetido no
     solo aburre: lo contestas de memoria, asi que el ejercicio deja de medir
     comprension sin que te enteres. */
  function sinRepetir(grupo, ids) {
    if (!ids.length) return null;
    var e = cargar();
    if (!e.vistos[grupo]) e.vistos[grupo] = [];
    var vistos = e.vistos[grupo].filter(function (id) {
      return ids.indexOf(id) >= 0; // descarta lo que ya no existe
    });
    var quedan = ids.filter(function (id) {
      return vistos.indexOf(id) < 0;
    });
    if (!quedan.length) {
      var ultimo = vistos[vistos.length - 1];
      vistos = [];
      quedan = ids.filter(function (id) {
        return id !== ultimo;
      });
      if (!quedan.length) quedan = ids.slice();
    }
    var elegido = quedan[Math.floor(Math.random() * quedan.length)];
    vistos.push(elegido);
    e.vistos[grupo] = vistos;
    guardar();
    return elegido;
  }

  function ajuste(nombre, valor) {
    var e = cargar();
    if (valor === undefined) return e.ajustes[nombre];
    e.ajustes[nombre] = valor;
    guardar();
    return valor;
  }

  function olvidarTodo() {
    cache = base();
    guardar();
  }

  // ------------------------------------------------------------- fechas ---

  function hoy(d) {
    var f = d || new Date();
    return (
      f.getFullYear() +
      '-' +
      String(f.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(f.getDate()).padStart(2, '0')
    );
  }

  function diaMenos(n) {
    var f = new Date();
    f.setDate(f.getDate() - n);
    return hoy(f);
  }

  /* Marca el dia de hoy como jugado. No castiga: si se pierde un dia, la
     racha vuelve a empezar y ya esta. */
  function marcarDia() {
    var e = cargar();
    var h = hoy();
    if (e.dias[e.dias.length - 1] !== h) {
      e.dias.push(h);
      if (e.dias.length > TOPE_DIAS) e.dias = e.dias.slice(-TOPE_DIAS);
      guardar();
    }
  }

  function racha() {
    var e = cargar();
    var set = Object.create(null);
    for (var i = 0; i < e.dias.length; i++) set[e.dias[i]] = 1;
    var n = 0;
    // Si hoy todavia no se juega, la racha de ayer sigue viva.
    var desde = set[hoy()] ? 0 : 1;
    for (var d = desde; d < TOPE_DIAS; d++) {
      if (!set[diaMenos(d)]) break;
      n++;
    }
    return n;
  }

  /* Los siete dias de la semana en curso, para los puntos de la portada. */
  function semana() {
    var e = cargar();
    var set = Object.create(null);
    for (var i = 0; i < e.dias.length; i++) set[e.dias[i]] = 1;
    var out = [];
    for (var d = 6; d >= 0; d--) {
      var clave = diaMenos(d);
      out.push({ dia: clave, hecho: !!set[clave] });
    }
    return out;
  }

  // ---------------------------------------------------------- historial ---

  /* Guarda el resultado de una partida. datos lleva lo que cada juego mida:
     acierto (0 a 1), ms, nivel, completado. */
  function registrar(juego, datos) {
    var e = cargar();
    if (!e.historial[juego]) e.historial[juego] = [];
    var fila = { f: hoy(), t: Date.now() };
    for (var k in datos) fila[k] = datos[k];
    e.historial[juego].push(fila);
    if (e.historial[juego].length > TOPE_HISTORIAL) {
      e.historial[juego] = e.historial[juego].slice(-TOPE_HISTORIAL);
    }
    marcarDia();
    guardar();
  }

  function historial(juego) {
    var e = cargar();
    return (juego ? e.historial[juego] : e.historial) || (juego ? [] : {});
  }

  // --------------------------------------------- partida a medias ---------

  function guardarPartida(clave, datos) {
    var e = cargar();
    e.partidas[clave] = datos;
    guardar();
  }

  function leerPartida(clave) {
    return cargar().partidas[clave] || null;
  }

  function borrarPartida(clave) {
    var e = cargar();
    delete e.partidas[clave];
    guardar();
  }

  // ---------------------------------------------------------- utilidades ---

  function $(sel, raiz) {
    return (raiz || document).querySelector(sel);
  }

  function $$(sel, raiz) {
    return Array.prototype.slice.call((raiz || document).querySelectorAll(sel));
  }

  function el(etiqueta, props, hijos) {
    var n = document.createElement(etiqueta);
    if (props) {
      for (var k in props) {
        if (k === 'clase') n.className = props[k];
        else if (k === 'texto') n.textContent = props[k];
        else if (k === 'html') n.innerHTML = props[k];
        else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), props[k]);
        else if (props[k] !== null && props[k] !== undefined) n.setAttribute(k, props[k]);
      }
    }
    if (hijos) {
      for (var i = 0; i < hijos.length; i++) {
        if (hijos[i]) n.appendChild(hijos[i]);
      }
    }
    return n;
  }

  function reloj(ms) {
    var s = Math.floor(ms / 1000);
    var m = Math.floor(s / 60);
    var h = Math.floor(m / 60);
    var mm = String(m % 60).padStart(2, '0');
    var ss = String(s % 60).padStart(2, '0');
    return h ? h + ':' + mm + ':' + ss : mm + ':' + ss;
  }

  /* Cronometro con pausa. Se puede ocultar: nadie esta obligado a correr. */
  function cronometro(alCambiar) {
    var acumulado = 0;
    var desde = 0;
    var tic = null;

    function ms() {
      return acumulado + (desde ? Date.now() - desde : 0);
    }
    function latir() {
      if (alCambiar) alCambiar(ms());
    }
    return {
      ms: ms,
      corriendo: function () {
        return !!desde;
      },
      iniciar: function () {
        if (desde) return;
        desde = Date.now();
        tic = setInterval(latir, 500);
        latir();
      },
      pausar: function () {
        if (!desde) return;
        acumulado += Date.now() - desde;
        desde = 0;
        clearInterval(tic);
        tic = null;
        latir();
      },
      poner: function (valor) {
        acumulado = valor || 0;
      },
      parar: function () {
        this.pausar();
        return acumulado;
      },
    };
  }

  // -------------------------------------------------------------- panel ---

  function calmaPedida() {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return true;
    }
  }

  /* Hoja inferior. Se abre desde abajo porque es donde llega el pulgar. */
  function panel(opciones) {
    var caja = el('div', { clase: 'panel-caja', role: 'dialog', 'aria-modal': 'true' });
    if (opciones.titulo) caja.appendChild(el('h2', { texto: opciones.titulo }));
    if (opciones.texto) caja.appendChild(el('p', { texto: opciones.texto }));
    if (opciones.cuerpo) caja.appendChild(opciones.cuerpo);

    var fondo = el('div', { clase: 'panel' }, [caja]);

    function cerrar() {
      var padre = fondo.parentNode;
      document.removeEventListener('keydown', alTeclado);
      if (!padre) return;
      /* La hoja de verdad se quita ya: el juego sigue sin esperar a ninguna
         animacion. En su sitio queda una copia muda que baja y se va. */
      if (!calmaPedida()) {
        var copia = fondo.cloneNode(true);
        copia.className = 'panel-sale';
        copia.setAttribute('aria-hidden', 'true');
        copia.removeAttribute('role');
        padre.insertBefore(copia, fondo);
        setTimeout(function () {
          if (copia.parentNode) copia.parentNode.removeChild(copia);
        }, 220);
      }
      padre.removeChild(fondo);
    }
    function alTeclado(ev) {
      if (ev.key === 'Escape') cerrar();
    }

    var fila = el('div', { clase: 'botonera' });
    var botones = opciones.botones || [{ texto: 'Cerrar' }];
    botones.forEach(function (b) {
      fila.appendChild(
        el('button', {
          clase: 'boton' + (b.principal ? ' principal' : '') + (b.ancho ? ' ancho' : ''),
          texto: b.texto,
          type: 'button',
          onclick: function () {
            cerrar();
            if (b.accion) b.accion();
          },
        })
      );
    });
    caja.appendChild(fila);

    fondo.addEventListener('click', function (ev) {
      if (ev.target === fondo && opciones.cerrarFuera !== false) cerrar();
    });
    document.addEventListener('keydown', alTeclado);
    document.body.appendChild(fondo);
    return { cerrar: cerrar, caja: caja };
  }

  // ------------------------------------------------------------ grafico ---

  /* Linea simple del avance. Sin ejes ni leyenda: solo la tendencia. */
  function sparkline(valores, opciones) {
    opciones = opciones || {};
    var ancho = opciones.ancho || 280;
    var alto = opciones.alto || 48;
    if (!valores.length) return el('div', { clase: 'nota', texto: 'Aun no hay datos.' });

    var max = Math.max.apply(null, valores);
    var min = Math.min.apply(null, valores);
    if (max === min) {
      max = max + 1;
      min = min - 1;
    }
    var pasos = valores.length > 1 ? valores.length - 1 : 1;
    var puntos = valores.map(function (v, i) {
      var x = (i / pasos) * (ancho - 4) + 2;
      var y = alto - 4 - ((v - min) / (max - min)) * (alto - 8);
      return x.toFixed(1) + ',' + y.toFixed(1);
    });

    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + ancho + ' ' + alto);
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', String(alto));
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', opciones.titulo || 'Avance');

    var linea = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    linea.setAttribute('points', puntos.join(' '));
    linea.setAttribute('fill', 'none');
    linea.setAttribute('stroke', 'currentColor');
    linea.setAttribute('stroke-width', '2');
    linea.setAttribute('stroke-linejoin', 'round');
    linea.setAttribute('stroke-linecap', 'round');
    svg.appendChild(linea);

    var ultimo = puntos[puntos.length - 1].split(',');
    var punto = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    punto.setAttribute('cx', ultimo[0]);
    punto.setAttribute('cy', ultimo[1]);
    punto.setAttribute('r', '3');
    punto.setAttribute('fill', 'currentColor');
    svg.appendChild(punto);

    var caja = el('div', { style: 'color: var(--accent)' });
    caja.appendChild(svg);
    return caja;
  }

  // --------------------------------------------------------------- sw ----

  /* Guarda la eleccion en la barra de direcciones, para poder recargar o
     compartir el enlace. Con doble clic (file://) el navegador lo prohibe,
     asi que falla en silencio y la app sigue igual. */
  function urlEstado(consulta) {
    try {
      history.replaceState(null, '', consulta);
    } catch (e) {
      /* origen file://: no se puede, y no pasa nada */
    }
  }

  function registrarSW(ruta) {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol === 'file:') return; // con doble clic no hace falta
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(ruta).catch(function () {});
    });
  }

  /* Barra superior comun. Evita repetir el mismo HTML en cada pagina. */
  function barra(titulo, derecha) {
    var hueco = $('#topbar');
    if (!hueco) return;
    var atras = el('a', {
      clase: 'volver',
      href: hueco.getAttribute('data-volver') || '../index.html',
      'aria-label': 'Volver',
      html: '&#8592;',
    });
    var h = el('h1', { texto: titulo });
    var hijos = [atras, h];
    if (derecha) hijos.push(derecha);
    hueco.appendChild(el('div', { clase: 'topbar-inner' }, hijos));
    document.title = titulo + ' - Neuronator';
  }

  /* Ajusta el tamano de celda de un tablero al hueco que de verdad queda.

     Medir con vw y vh no sirve: hay barra de arriba, selectores, marcador,
     leyenda y mandos, y entre todos se comen un trozo distinto en cada juego
     y en cada telefono. Lo unico fiable es preguntarle al navegador cuanto
     espacio hay AHORA y repartirlo.

     Devuelve el tamano de celda en pixeles. */
  function encajar(rejilla, columnas, filas, hueco, maxCelda, margen) {
    if (!rejilla || !hueco) return 0;
    var m = margen === undefined ? 8 : margen;
    var ancho = hueco.clientWidth - m;
    var alto = hueco.clientHeight - m;
    if (alto <= 0) alto = ancho; // todavia sin medir: algo razonable
    var celda = Math.floor(Math.min(ancho / columnas, alto / filas));
    celda = Math.max(14, Math.min(celda, maxCelda || 52));
    rejilla.style.setProperty('--celda', celda + 'px');
    return celda;
  }

  /* Vuelve a medir cuando cambia el tamano o gira el telefono. Se agrupa para
     no recalcular treinta veces por segundo. */
  function alRedimensionar(fn) {
    var pendiente = null;
    function lanzar() {
      if (pendiente) clearTimeout(pendiente);
      pendiente = setTimeout(fn, 80);
    }
    window.addEventListener('resize', lanzar);
    window.addEventListener('orientationchange', lanzar);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', lanzar);
    return lanzar;
  }

  /* Barra de abajo, en las tres pantallas de siempre. En las de juego no se
     pone: alli manda el tablero y ya hay flecha de volver. */
  function nav(activa, raiz) {
    var prefijo = raiz || '';
    var sitios = [
      { id: 'hoy', texto: 'Hoy', icono: '&#9728;', href: prefijo + 'index.html' },
      { id: 'juegos', texto: 'Juegos', icono: '&#9638;', href: prefijo + 'juegos/todos.html' },
      { id: 'progreso', texto: 'Progreso', icono: '&#9680;', href: prefijo + 'juegos/progreso.html' },
    ];
    var barra = el('nav', { clase: 'nav-inferior', 'aria-label': 'Secciones' });
    sitios.forEach(function (s) {
      var a = el('a', { href: s.href }, [
        el('span', { clase: 'icono', html: s.icono, 'aria-hidden': 'true' }),
        el('span', { texto: s.texto }),
      ]);
      if (s.id === activa) a.setAttribute('aria-current', 'page');
      barra.appendChild(a);
    });
    document.body.appendChild(barra);
    return barra;
  }

  /* Baraja usando el generador con semilla si se le pasa uno. */
  function mezclar(lista, rng) {
    for (var i = lista.length - 1; i > 0; i--) {
      var j = rng ? rng.entero(i + 1) : Math.floor(Math.random() * (i + 1));
      var t = lista[i];
      lista[i] = lista[j];
      lista[j] = t;
    }
    return lista;
  }

  function porcentaje(x) {
    return Math.round(x * 100) + '%';
  }

  return {
    cargar: cargar,
    sinRepetir: sinRepetir,
    guardar: guardar,
    ajuste: ajuste,
    olvidarTodo: olvidarTodo,
    hoy: hoy,
    diaMenos: diaMenos,
    marcarDia: marcarDia,
    racha: racha,
    semana: semana,
    registrar: registrar,
    historial: historial,
    guardarPartida: guardarPartida,
    leerPartida: leerPartida,
    borrarPartida: borrarPartida,
    $: $,
    $$: $$,
    el: el,
    reloj: reloj,
    cronometro: cronometro,
    panel: panel,
    sparkline: sparkline,
    registrarSW: registrarSW,
    urlEstado: urlEstado,
    barra: barra,
    nav: nav,
    encajar: encajar,
    alRedimensionar: alRedimensionar,
    mezclar: mezclar,
    porcentaje: porcentaje,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Neuro;
