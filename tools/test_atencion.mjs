/* Prueba los siete juegos de atencion sobre la pagina real.
   Uso: node tools/test_atencion.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { abrirPagina, esperar, contador } from './_dom.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const { check, seccion, fin, estado } = contador();

/* La maquinaria de la rotacion es pura cuenta, sin DOM: se prueba aparte, en
   su propio contexto, que es mas rapido y aisla mejor el fallo. */
const sandbox = { console, Math, Date, JSON, Object, Array };
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of ['assets/js/rng.js', 'assets/js/rotacion.js']) {
  vm.runInContext(readFileSync(join(root, f), 'utf-8'), sandbox, { filename: f });
}

/* Lee el marcador como {pie: valor}. */
function cifras(doc) {
  const out = {};
  for (const d of doc.querySelectorAll('#marcador div')) {
    out[d.querySelector('small').textContent] = d.querySelector('strong').textContent;
  }
  return out;
}


seccion('Datos de lectura');
const lecturas = JSON.parse(readFileSync(join(root, 'data/lecturas.json'), 'utf-8'));
{
  let malos = 0;
  const ids = new Set();
  for (const t of lecturas.textos) {
    if (ids.has(t.id)) malos++;
    ids.add(t.id);
    const palabras = t.texto.split(/\s+/).length;
    if (palabras < 100) {
      malos++;
      console.log('   texto corto:', t.id, palabras);
    }
    if (!t.titulo) malos++;
    if (!t.preguntas || t.preguntas.length < 3) malos++;
    for (const q of t.preguntas || []) {
      if (!q.q || !q.q.trim()) malos++;
      if (!q.opciones || q.opciones.length < 3) malos++;
      if (!(q.correcta >= 0 && q.correcta < q.opciones.length)) malos++;
      if (new Set(q.opciones).size !== q.opciones.length) {
        malos++;
        console.log('   opciones repetidas en:', t.id);
      }
    }
  }
  check('las lecturas estan bien formadas', malos === 0, String(malos));
  check('hay al menos 10 textos', lecturas.textos.length >= 10, String(lecturas.textos.length));
  const preguntas = lecturas.textos.reduce((n, t) => n + t.preguntas.length, 0);
  check('hay al menos 30 preguntas', preguntas >= 30, String(preguntas));
}

seccion('N-back');
const nb = await abrirPagina(root, 'juegos/atencion.html', '?juego=nback', () => estado.fallos++);
{
  const { doc, window } = nb;
  await esperar(() => doc.querySelector('.nback-rejilla'));
  check('pinta una rejilla de 3x3', doc.querySelectorAll('.nback-casilla').length === 9);
  check('hay un boton para marcar', /Igual que hace/.test(doc.getElementById('acciones').textContent));
  // Ya no hay fila de juegos: estan en el menu. Se comprueba que esten los
  // siete y que se pueda llegar a ellos, que es lo que importaba.
  doc.querySelector('.topbar button.volver').click();
  await esperar(() => doc.querySelector('.panel'));
  Array.from(doc.querySelectorAll('.panel button'))
    .find((b) => /Cambiar de juego/.test(b.textContent))
    .click();
  await esperar(() =>
    Array.from(doc.querySelectorAll('.panel button')).some((b) => /N-back/.test(b.textContent))
  );
  const enMenu = Array.from(doc.querySelectorAll('.panel button')).filter(
    (b) => b.querySelector('small')
  );
  check('el menu lista los siete juegos', enMenu.length === 7, String(enMenu.length));
  doc.querySelector('.panel .botonera button').click();
  await esperar(() => doc.querySelector('.nback-casilla.viva'), 5000);
  check('enciende una casilla', !!doc.querySelector('.nback-casilla.viva'));
  check('solo una casilla a la vez', doc.querySelectorAll('.nback-casilla.viva').length === 1);
  check('el marcador muestra el nivel N', /N =/.test(doc.getElementById('marcador').textContent));
  window.close();
}

seccion('Stroop');
const st = await abrirPagina(root, 'juegos/atencion.html', '?juego=stroop', () => estado.fallos++);
{
  const { doc, window } = st;
  await esperar(() => doc.querySelector('.stroop-palabra').textContent.trim());
  const palabra = doc.querySelector('.stroop-palabra');
  check('muestra una palabra de color', /ROJO|VERDE|AZUL|AMARILLO/.test(palabra.textContent));
  check('la tinta tiene color propio', !!palabra.style.color, palabra.style.color);
  check('hay cuatro botones de color', doc.querySelectorAll('.stroop-botones button').length === 4);

  // Responde quince veces y comprueba que lleva la cuenta.
  for (let i = 0; i < 15; i++) {
    const botones = Array.from(doc.querySelectorAll('.stroop-botones button'));
    botones[i % 4].click();
    await new Promise((r) => setTimeout(r, 220));
  }
  const marcador = doc.getElementById('marcador').textContent;
  check('el marcador cuenta aciertos y fallos', /aciertos/.test(marcador) && /fallos/.test(marcador));
  check('mide el tiempo de reaccion', /reaccion/.test(marcador));
  window.close();
}

seccion('Calculo en cadena');
const ca = await abrirPagina(root, 'juegos/atencion.html', '?juego=calculo', () => estado.fallos++);
{
  const { doc, window } = ca;
  await esperar(() => doc.querySelector('.calculo-pantalla').textContent.trim());
  check('muestra el primer numero', /^\d+$/.test(doc.querySelector('.calculo-pantalla').textContent.trim()));
  // Espera a que termine la cadena y pida el resultado.
  await esperar(() => !doc.querySelector('.calculo-respuesta').classList.contains('oculto'), 30000);
  check('al final pide el resultado', doc.querySelector('.calculo-pantalla').textContent === '?');
  check('ofrece un campo numerico', doc.querySelector('.calculo-campo').type === 'number');
  check('el campo usa teclado numerico', doc.querySelector('.calculo-campo').getAttribute('inputmode') === 'numeric');
  window.close();
}

seccion('Lectura y retencion');
const le = await abrirPagina(root, 'juegos/atencion.html', '?juego=lectura', () => estado.fallos++);
{
  const { doc, window } = le;
  await esperar(() => doc.querySelector('.lectura h2'));
  const titulo = doc.querySelector('.lectura h2').textContent;
  check('muestra un texto con titulo', !!titulo, titulo);
  check('el texto tiene varios parrafos', doc.querySelectorAll('.lectura p').length >= 2);
  check('ofrece pasar a las preguntas', /preguntas/.test(doc.getElementById('acciones').textContent));

  doc.getElementById('acciones').querySelector('button').click();
  await esperar(() => doc.querySelector('.enunciado-pregunta'));
  check('el texto desaparece al preguntar', !doc.querySelector('.lectura p'));
  check('muestra la pregunta', !!doc.querySelector('.enunciado-pregunta'));
  check('ofrece varias opciones', doc.querySelectorAll('.lectura-opciones .boton').length >= 3);

  // Responde todo y comprueba que llega al resumen.
  const total = lecturas.textos.find((t) => t.titulo === titulo).preguntas.length;
  for (let i = 0; i < total; i++) {
    const op = doc.querySelectorAll('.lectura-opciones .boton');
    if (!op.length) break;
    op[0].click();
    await new Promise((r) => setTimeout(r, 1700));
  }
  await esperar(() => doc.querySelector('.remate'), 8000);
  check('al terminar muestra el resultado', !!doc.querySelector('.remate'));
  check('anota la partida', window.Neuro.historial('lectura').length > 0);
  window.close();
}

seccion('Ruta alternante');
const ru = await abrirPagina(root, 'juegos/atencion.html', '?juego=ruta', () => estado.fallos++);
{
  const { doc, window } = ru;
  await esperar(() => doc.querySelector('.ruta-nodo'));
  const nodos = Array.from(doc.querySelectorAll('.ruta-nodo'));
  check('reparte nodos por la pantalla', nodos.length >= 8, String(nodos.length));
  const etiquetas = nodos.map((n) => n.textContent).sort();
  check('mezcla numeros y letras',
    etiquetas.some((e) => /\d/.test(e)) && etiquetas.some((e) => /[A-Z]/.test(e)));
  check('hay tantos numeros como letras',
    etiquetas.filter((e) => /\d/.test(e)).length === etiquetas.filter((e) => /[A-Z]/.test(e)).length);

  const porEtiqueta = {};
  nodos.forEach((n) => (porEtiqueta[n.textContent] = n));
  // Tocar fuera de orden marca error y no avanza.
  porEtiqueta['B'].click();
  check('tocar fuera de orden cuenta error', /1\s*errores|errores/.test(doc.getElementById('marcador').textContent));
  check('tocar fuera de orden no lo marca hecho', !porEtiqueta['B'].classList.contains('hecho'));

  porEtiqueta['1'].click();
  check('tocar el 1 lo marca hecho', porEtiqueta['1'].classList.contains('hecho'));
  check('luego pide la A', /Ahora el A/.test(doc.getElementById('ruta-pie').textContent));

  // Completa la ruta entera.
  const pares = nodos.length / 2;
  for (let i = 0; i < pares; i++) {
    if (i > 0 && porEtiqueta[String(i + 1)]) porEtiqueta[String(i + 1)].click();
    const letra = String.fromCharCode(65 + i);
    if (porEtiqueta[letra]) porEtiqueta[letra].click();
  }
  await esperar(() => doc.querySelector('.remate'), 8000);
  check('al completar la ruta muestra el resultado', !!doc.querySelector('.remate'));
  check('informa del tiempo por nodo', /por nodo/.test(doc.querySelector('.remate').textContent));
  window.close();
}

seccion('Secuencia espacial');
const se = await abrirPagina(root, 'juegos/atencion.html', '?juego=secuencia', () => estado.fallos++);
{
  const { doc, window } = se;
  await esperar(() => doc.querySelector('.corsi-casilla'));
  check('pinta una rejilla de 4x4', doc.querySelectorAll('.corsi-casilla').length === 16);
  await esperar(() => doc.querySelector('.corsi-casilla.viva'), 5000);
  check('enciende casillas en orden', !!doc.querySelector('.corsi-casilla.viva'));
  check('el marcador muestra el largo', /largo/.test(doc.getElementById('marcador').textContent));
  check('muestra tres intentos', /♥♥♥/.test(doc.getElementById('marcador').textContent));
  await esperar(() => /repitelo/i.test(doc.querySelector('.pie-juego').textContent), 10000);
  check('despues pide repetir', /repitelo/i.test(doc.querySelector('.pie-juego').textContent));
  window.close();
}

seccion('Adaptacion de nivel');
{
  // Cada juego guarda su nivel y lo recupera. jsdom no comparte almacenamiento
  // entre ventanas, asi que se comprueba dentro de la misma: se fija el nivel,
  // se cambia de juego y se vuelve.
  const { window, doc } = await abrirPagina(root, 'juegos/atencion.html', '?juego=nback', () => estado.fallos++);
  await esperar(() => doc.querySelector('.nback-rejilla'));

  const e = window.Neuro.cargar();
  e.niveles = { nback: 4, calculo: 7, ruta: 9, secuencia: 6 };
  window.Neuro.guardar();

  /* Cambiar de juego ya no es una fila de botones: con siete no cabia en una
     pantalla de 360px, asi que vive en el menu. */
  const ir = async (nombre, selector, clave) => {
    doc.querySelector('.topbar button.volver').click();
    await esperar(() => doc.querySelector('.panel'));
    Array.from(doc.querySelectorAll('.panel button'))
      .find((b) => /Cambiar de juego/.test(b.textContent))
      .click();
    await esperar(() =>
      Array.from(doc.querySelectorAll('.panel button')).some((b) =>
        b.textContent.startsWith(nombre)
      )
    );
    Array.from(doc.querySelectorAll('.panel button'))
      .find((b) => b.textContent.startsWith(nombre))
      .click();
    await esperar(() => doc.querySelector(selector));
    if (clave) await esperar(() => cifras(doc)[clave]);
  };

  await ir('Stroop', '.stroop-palabra');
  await ir('N-back', '.nback-rejilla', 'nivel');
  check('n-back recupera su nivel', cifras(doc).nivel === 'N = 4', cifras(doc).nivel);

  await ir('Calculo', '.calculo-pantalla', 'pasos');
  check('calculo recupera su largo de cadena', cifras(doc).pasos === '7', cifras(doc).pasos);

  await ir('Ruta', '.ruta-nodo');
  check('ruta recupera su numero de nodos',
    doc.querySelectorAll('.ruta-nodo').length === 18,
    String(doc.querySelectorAll('.ruta-nodo').length));

  await ir('Secuencia', '.corsi-casilla', 'largo');
  check('secuencia recupera su largo', cifras(doc).largo === '6', cifras(doc).largo);

  window.close();
}

seccion('Rotacion mental: la maquinaria de girar');
{
  const rot = sandbox.Rotacion;
  const rng = sandbox.Rng.crear('rota');
  check('hay veinticuatro giros', rot.GIROS.length === 24, String(rot.GIROS.length));

  const f = rot.figura(8, rng);
  check('la figura trae los cubos pedidos', f.length === 8, String(f.length));
  check('la figura es de una pieza', rot.conexa(f));

  // Los 24 giros de una figura asimetrica dan 24 posiciones distintas, y las
  // 24 siguen siendo la misma figura. Eso es lo que sostiene todo el juego.
  const posiciones = new Set();
  let todasIguales = true;
  for (let i = 0; i < 24; i++) {
    const g = rot.girar(f, i);
    posiciones.add(g.map((p) => p.join(',')).sort().join(' '));
    if (!rot.iguales(g, f)) todasIguales = false;
  }
  check('girar no cambia la figura', todasIguales);
  check('salen posiciones distintas', posiciones.size > 8, String(posiciones.size));

  // El reflejo NO es un giro: es el senuelo dificil y tiene que ser otra.
  let espejosDistintos = 0;
  let mirados = 0;
  for (let i = 0; i < 20; i++) {
    const g = rot.figura(8, sandbox.Rng.crear('esp' + i));
    const e = rot.reflejar(g);
    mirados++;
    if (!rot.iguales(e, g)) espejosDistintos++;
  }
  check('el reflejo casi nunca es la misma figura', espejosDistintos >= mirados * 0.7,
    espejosDistintos + '/' + mirados);

  // Las rondas: una sola buena, y ningun senuelo igual a la buena.
  for (let i = 0; i < 25; i++) {
    const r = rot.ronda(7, 4, true, sandbox.Rng.crear('rd' + i));
    const buenas = r.opciones.filter((o) => o.bien).length;
    if (buenas !== 1) check('una sola opcion buena', false, String(buenas));
    if (r.opciones.length !== 4) check('cuatro opciones', false, String(r.opciones.length));
    const buena = r.opciones[r.correcta].fig;
    if (!rot.iguales(buena, r.base)) check('la buena es la figura girada', false, 'ronda ' + i);
    for (let k = 0; k < r.opciones.length; k++) {
      if (k === r.correcta) continue;
      if (rot.iguales(r.opciones[k].fig, buena)) {
        check('ningun senuelo es la misma figura', false, 'ronda ' + i);
      }
    }
  }
  check('25 rondas bien formadas', true);

  // La buena no cae siempre en el mismo sitio.
  const sitios = new Set();
  for (let i = 0; i < 20; i++) sitios.add(rot.ronda(6, 4, true, sandbox.Rng.crear('s' + i)).correcta);
  check('la respuesta cambia de sitio', sitios.size >= 3, [...sitios].join(','));
}

fin();
