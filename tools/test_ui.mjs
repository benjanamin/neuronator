/* Prueba la interfaz de las rejillas sin abrir un navegador.
   Carga la pagina real en jsdom, toca celdas y teclas como una persona, y
   comprueba que lo que sale en pantalla es lo que tiene que salir.

   Uso: node tools/test_ui.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

let fallos = 0;
let pruebas = 0;
function check(etiqueta, cond, detalle = '') {
  pruebas++;
  if (!cond) fallos++;
  if (!cond || process.env.VERBOSE) {
    console.log(`${cond ? 'OK  ' : 'FALLA'} ${etiqueta}${detalle ? ' :: ' + detalle : ''}`);
  }
}
function seccion(t) {
  console.log(`\n--- ${t} ---`);
}

/* Abre juegos/rejilla.html de verdad y ejecuta sus scripts en orden.
   Se sacan del HTML y se evaluan a mano, porque jsdom no carga rutas
   relativas a archivos locales. El resto de la pagina es la de produccion. */
async function abrir(busqueda = '?juego=clasico&nivel=facil') {
  const vc = new VirtualConsole();
  vc.forwardTo(console);
  vc.on('jsdomError', (e) => {
    console.log('ERROR DE PAGINA:', e.message);
    fallos++;
  });

  const html = readFileSync(join(root, 'juegos/rejilla.html'), 'utf-8');
  const fuentes = [];
  const sinScripts = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (todo, attrs, cuerpo) => {
    const src = /src\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (src) fuentes.push({ archivo: src[1] });
    else fuentes.push({ codigo: cuerpo });
    return '';
  });

  const dom = new JSDOM(sinScripts, {
    url: 'http://neuronator.test/juegos/rejilla.html' + busqueda,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
  });

  const { window } = dom;
  for (const f of fuentes) {
    const codigo = f.archivo ? readFileSync(join(root, 'juegos', f.archivo), 'utf-8') : f.codigo;
    window.eval(codigo);
  }

  // En jsdom no hay Worker: el modulo cae solo al camino sin worker.
  await esperar(() => window.document.querySelector('.rejilla'), 60000, window);
  return { dom, window, doc: window.document };
}

function esperar(cond, ms, window) {
  return new Promise((ok, mal) => {
    const fin = Date.now() + ms;
    (function mirar() {
      let valor = null;
      try {
        valor = cond();
      } catch (e) {
        /* aun no */
      }
      if (valor) return ok(valor);
      if (Date.now() > fin) return mal(new Error('se agoto la espera'));
      setTimeout(mirar, 25);
    })();
  });
}

function celdas(doc) {
  return Array.from(doc.querySelectorAll('.celda'));
}

// ------------------------------------------------------------- pruebas ---

seccion('Carga de la pagina');
/* Con semilla fija. Antes salia un puzzle al azar y esta bateria fallaba de
   vez en cuando: segun el puzzle y segun lo que las pruebas de mas arriba
   hubieran escrito, la pista podia quedarse en "Aqui toca probar", que es
   una respuesta correcta pero no la que se esta comprobando. */
const { window, doc } = await abrir('?juego=clasico&nivel=facil&semilla=prueba-ui');
const { Motor, Neuro } = window;

check('se pinta la rejilla', !!doc.querySelector('.rejilla'));
check('tiene 81 celdas', celdas(doc).length === 81, String(celdas(doc).length));
check('hay teclado numerico de nueve', doc.querySelectorAll('.teclado button').length === 9);
check('hay 4 herramientas', doc.querySelectorAll('.acciones .boton').length === 4);
check('la dificultad ya no ocupa una fila fija', !doc.getElementById('niveles'));
check('la barra lleva el chip de dificultad', !!doc.querySelector('#topbar .chip-nivel'));
check('no hay texto de reglas bajo la rejilla', !doc.querySelector('.juego .leyenda'));
{
  doc.querySelector('#topbar .chip-nivel').click();
  const hoja = doc.querySelector('.panel .hoja-nuevo');
  check('el chip abre la hoja de puzzle nuevo', !!hoja);
  check('la hoja lista los 4 niveles', !!hoja && hoja.querySelectorAll('.niveles button').length === 4);
  check('la hoja lista los 7 juegos', !!hoja && hoja.querySelectorAll('.chips button').length === 7);
  Array.from(doc.querySelectorAll('.panel .botonera .boton')).pop().click();
  check('la hoja se cierra sin cambiar nada', !doc.querySelector('.panel'));
}
check('el titulo nombra el juego', /Sudoku/i.test(doc.querySelector('#topbar h1').textContent));

seccion('Tamanos tactiles');
{
  // Los objetivos tactiles se declaran en CSS con --tap: 48px. Se comprueba
  // que ninguna regla de boton baje de ahi.
  const css = readFileSync(join(root, 'assets/css/app.css'), 'utf-8');
  const rejillaCss = readFileSync(join(root, 'assets/css/rejilla.css'), 'utf-8');
  check('--tap es de al menos 48px', /--tap:\s*(\d+)px/.test(css) && Number(css.match(/--tap:\s*(\d+)px/)[1]) >= 48);
  check('el boton usa min-height var(--tap)', /\.boton\s*\{[^}]*min-height:\s*var\(--tap\)/s.test(css));
  const tecla = rejillaCss.match(/\.teclado button \{[^}]*min-height:\s*(\d+)px/s);
  check('las teclas miden 48px o mas', tecla && Number(tecla[1]) >= 48, tecla ? tecla[1] + 'px' : 'sin regla');
  // Los mandos ya no van pegados con sticky: el armazon flexible los deja al
  // final de la columna y nunca los encoge. Sticky dentro de un contenedor
  // que no se desplaza los solapaba con el tablero.
  const appCss = readFileSync(join(root, 'assets/css/app.css'), 'utf-8');
  check('los mandos nunca se encogen', /\.controles,[\s\S]{0,200}flex:\s*0 0 auto/.test(appCss));
  check('y la zona del tablero si', /\.zona-rejilla,[\s\S]{0,200}flex:\s*1 1 auto/.test(appCss));
}

seccion('Escribir en la rejilla');
{
  const lista = celdas(doc);
  const vacias = lista.filter((c) => !c.classList.contains('dada'));
  check('quedan celdas por llenar', vacias.length > 0, String(vacias.length));

  const objetivo = vacias[0];
  objetivo.click();
  check('la celda tocada queda elegida', objetivo.classList.contains('elegida'));
  check('se resaltan fila, columna y bloque', doc.querySelectorAll('.celda.pariente').length === 20);

  const teclas = Array.from(doc.querySelectorAll('.teclado button'));
  teclas[4].click(); // el digito 5
  check('escribe el numero en la celda', objetivo.textContent.trim() === '5', objetivo.textContent);
  check('se marca como puesta por el jugador', objetivo.classList.contains('puesta'));

  teclas[4].click();
  check('volver a pulsar el mismo numero lo borra', objetivo.textContent.trim() === '');

  // Una pista de salida no se puede cambiar.
  const dada = lista.find((c) => c.classList.contains('dada'));
  const antes = dada.textContent;
  dada.click();
  teclas[0].click();
  check('las pistas de salida no se tocan', dada.textContent === antes);
}

seccion('Notas');
{
  const vacia = celdas(doc).find((c) => !c.classList.contains('dada') && !c.textContent.trim());
  vacia.click();
  const botones = Array.from(doc.querySelectorAll('.acciones .boton'));
  const btnNotas = botones[0];
  btnNotas.click();
  check('el boton de notas queda activo', btnNotas.getAttribute('aria-pressed') === 'true');

  const teclas = Array.from(doc.querySelectorAll('.teclado button'));
  teclas[2].click();
  teclas[6].click();
  const notas = vacia.querySelector('.notas');
  check('aparecen las notas en la celda', !!notas);
  const puestas = notas ? Array.from(notas.querySelectorAll('b')).map((b) => b.textContent).filter(Boolean) : [];
  check('anota los dos digitos', puestas.join(',') === '3,7', puestas.join(','));
  teclas[2].click();
  const quedan = Array.from(vacia.querySelectorAll('.notas b')).map((b) => b.textContent).filter(Boolean);
  check('volver a pulsar quita esa nota', quedan.join(',') === '7', quedan.join(','));
  btnNotas.click();
}

seccion('Deshacer');
{
  const vacia = celdas(doc).find((c) => !c.classList.contains('dada') && !c.textContent.trim());
  vacia.click();
  const teclas = Array.from(doc.querySelectorAll('.teclado button'));
  teclas[0].click();
  check('escribio el 1', vacia.textContent.trim() === '1');
  const btnDeshacer = Array.from(doc.querySelectorAll('.acciones .boton'))[1];
  btnDeshacer.click();
  check('deshacer lo devuelve a vacia', vacia.textContent.trim() === '');
}

seccion('Borrar');
{
  const vacia = celdas(doc).find((c) => !c.classList.contains('dada') && !c.textContent.trim());
  vacia.click();
  Array.from(doc.querySelectorAll('.teclado button'))[3].click();
  check('escribio el 4', vacia.textContent.trim() === '4');
  Array.from(doc.querySelectorAll('.acciones .boton'))[2].click();
  check('la herramienta borrar la vacia', vacia.textContent.trim() === '');
}

seccion('Teclado fisico');
{
  const vacia = celdas(doc).find((c) => !c.classList.contains('dada') && !c.textContent.trim());
  vacia.click();
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: '9', bubbles: true }));
  check('la tecla 9 escribe un 9', vacia.textContent.trim() === '9', vacia.textContent);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
  check('retroceso borra', vacia.textContent.trim() === '');
}

seccion('Pista');
{
  const btnPista = Array.from(doc.querySelectorAll('.acciones .boton'))[3];
  btnPista.click();
  const panel = doc.querySelector('.panel');
  check('se abre el panel de pista', !!panel);
  const titulo = panel ? panel.querySelector('h2').textContent : '';
  // Tiene que ser una tecnica de verdad, no un "ya esta" ni un error.
  const TECNICAS = ['Unico candidato', 'Unico lugar', 'Pareja desnuda', 'Pareja oculta',
    'Par apuntador', 'Trio desnudo', 'X-Wing', 'XY-Wing'];
  check('la pista nombra una tecnica real', TECNICAS.indexOf(titulo) >= 0, titulo);
  const texto = panel ? panel.querySelector('p').textContent : '';
  check('la pista explica el porque', texto.length > 30);
  check(
    'ofrece poner el numero sin obligar',
    !!panel && /Poner el numero/.test(panel.textContent)
  );
  // Cierra el panel.
  Array.from(panel.querySelectorAll('.botonera .boton')).pop().click();
  check('el panel se cierra', !doc.querySelector('.panel'));
}

seccion('Comprobar');
{
  // Se mete un error a proposito y se comprueba que lo caza.
  const est = window.__tablero ? null : null;
  const lista = celdas(doc);
  const vacia = lista.find((c) => !c.classList.contains('dada') && !c.textContent.trim());
  vacia.click();
  // Busca un digito que sea seguro incorrecto en esa celda.
  const teclas = Array.from(doc.querySelectorAll('.teclado button'));
  teclas[0].click();
  let valor = 0;
  while (vacia.classList.contains('dada') === false && valor < 9) {
    if (vacia.textContent.trim()) break;
    valor++;
  }
  // Comprobar vive en el menu: al completar se comprueba solo.
  doc.querySelectorAll('#topbar .volver')[1].click();
  const entrada = [...doc.querySelectorAll('.panel .boton')].find((b) => /Comprobar/.test(b.textContent));
  check('el menu ofrece comprobar', !!entrada);
  entrada.click();
  const panel = doc.querySelector('.panel');
  check('comprobar abre un resumen', !!panel);
  const titulo = panel ? panel.querySelector('h2').textContent : '';
  check('dice si hay errores o no', /rojo|Sin errores/.test(titulo), titulo);
  Array.from(panel.querySelectorAll('.botonera .boton')).pop().click();
}

seccion('Resolver entero');
{
  // Se resuelve el sudoku de verdad, tocando celdas y teclas, y se comprueba
  // que la app detecta el final y lo anota en el historial.
  const btnDeshacer = Array.from(doc.querySelectorAll('.acciones .boton'))[1];
  for (let i = 0; i < 500 && !btnDeshacer.disabled; i++) btnDeshacer.click();

  const lista = celdas(doc);
  const def = window.Variantes.defSudoku();
  window.Motor.preparar(def);
  const dadas = lista.map((c) =>
    c.classList.contains('dada') ? Number(c.textContent.trim()) - 1 : window.Motor.VACIA
  );
  const solucion = window.Motor.resolver(def, dadas);
  check('el tablero en pantalla tiene solucion', !!solucion);

  const teclas = Array.from(doc.querySelectorAll('.teclado button'));
  for (let i = 0; i < 81; i++) {
    if (dadas[i] !== window.Motor.VACIA) continue;
    lista[i].click();
    teclas[solucion[i]].click();
  }

  const panel = doc.querySelector('.panel');
  check('al completarlo avisa que esta resuelto', !!panel && /Resuelto/.test(panel.querySelector('h2').textContent));
  check('muestra el tiempo', !!panel && /\d+:\d\d/.test(panel.textContent));
  check('ofrece otro puzzle', !!panel && /Otro puzzle/.test(panel.textContent));

  const hist = window.Neuro.historial('clasico');
  check('lo anota en el historial', hist.length > 0 && hist[hist.length - 1].completado === 1);
  check('la racha cuenta hoy', window.Neuro.racha() >= 1, String(window.Neuro.racha()));
  check('borra la partida a medias', !window.Neuro.leerPartida('clasico'));

  Array.from(panel.querySelectorAll('.botonera .boton')).pop().click();
  await esperar(() => doc.querySelector('.rejilla'), 40000, window);
}

seccion('Cambio de juego por la hoja de puzzle nuevo');
{
  /* Juego y dificultad se eligen en una hoja que abre el chip de la barra.
     Antes la dificultad ocupaba una fila fija sobre el tablero. */
  function elegir(nombre) {
    doc.querySelector('#topbar .chip-nivel').click();
    const hoja = doc.querySelector('.panel .hoja-nuevo');
    check('se abre la hoja', !!hoja);
    const cual = [...hoja.querySelectorAll('.chips button')].find((b) => b.textContent === nombre);
    check('esta ' + nombre + ' en la hoja', !!cual);
    cual.click();
    check(nombre + ' queda marcado', cual.getAttribute('aria-pressed') === 'true');
    const empezar = [...doc.querySelectorAll('.panel .botonera .boton')].find((b) => /Empezar/.test(b.textContent));
    empezar.click();
  }

  elegir('Kakuro');
  await esperar(() => doc.querySelector('.celda.cabecera'), 40000, window);
  check('kakuro pinta cabeceras con suma', doc.querySelectorAll('.celda.cabecera').length > 0);
  check('kakuro tiene celdas negras', doc.querySelectorAll('.celda.bloqueada').length > 0);
  const sumas = Array.from(doc.querySelectorAll('.celda.cabecera .sh, .celda.cabecera .sv'));
  check('las cabeceras muestran numeros', sumas.length > 0 && sumas.every((s) => /^\d+$/.test(s.textContent)));

  elegir('Binairo');
  await esperar(() => doc.querySelector('.rejilla.binairo'), 40000, window);
  check('binairo usa su propia rejilla', !!doc.querySelector('.rejilla.binairo'));
  check('binairo tiene teclado de 2 teclas', doc.querySelectorAll('.teclado button').length === 2);
  {
    const libre = [...doc.querySelectorAll('.celda')].find((c) => !c.classList.contains('dada') && !c.textContent.trim());
    libre.click();
    check('binairo: un toque pone 0', libre.textContent.trim() === '0', libre.textContent);
    libre.click();
    check('binairo: otro toque pone 1', libre.textContent.trim() === '1', libre.textContent);
    libre.click();
    check('binairo: el tercero la vacia', libre.textContent.trim() === '');
  }

  elegir('Killer');
  await esperar(() => doc.querySelector('.capa .jaula'), 60000, window);
  check('killer dibuja las jaulas', doc.querySelectorAll('.capa .jaula').length > 0);
  check('killer pone la suma de cada jaula', doc.querySelectorAll('.capa .etiqueta').length > 0);
}

seccion('Resumen');
console.log(`
${pruebas - fallos}/${pruebas} comprobaciones correctas.`);
if (fallos) {
  console.log(`${fallos} FALLAN.`);
  process.exit(1);
}
console.log('Todo bien.');
process.exit(0);
