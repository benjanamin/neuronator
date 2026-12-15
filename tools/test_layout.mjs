/* Auditoria de maquetacion en un navegador de verdad.

   jsdom no calcula CSS: comprueba que los elementos existan, no que quepan.
   Todo lo que tiene que ver con tamanos (que el teclado se vea, que no haya
   scroll lateral, que los botones se puedan tocar) estaba sin verificar, y se
   nota en el telefono.

   Esto abre Chrome de verdad, a tamanos de telefono reales, y mide.

   Uso:  node tools/test_layout.mjs [--fotos]
         --fotos guarda capturas en tools/capturas/ para poder mirarlas.
*/
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const conFotos = process.argv.includes('--fotos');
const PUERTO = 8911;

/* Por defecto se mide la copia local. Con --origen=URL se mide lo que de
   verdad esta publicado, que es lo que abre el telefono. */
const argOrigen = process.argv.find((a) => a.startsWith('--origen='));
const ORIGEN = argOrigen ? argOrigen.slice(9).replace(/\/$/, '') : null;
const base = ORIGEN || `http://127.0.0.1:${PUERTO}`;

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

/* Telefonos reales, del mas apretado al mas holgado. El de 360x640 es el
   suelo que hay que aguantar: por debajo de eso casi no queda nada en uso. */
const TELEFONOS = [
  { nombre: 'chico 360x640', ancho: 360, alto: 640 },
  { nombre: 'normal 390x844', ancho: 390, alto: 844 },
];

const PANTALLAS = [
  { id: 'hoy', url: 'index.html', espera: '.bloque', seDesplaza: true },
  { id: 'juegos', url: 'juegos/todos.html', espera: '.tarjeta', seDesplaza: true },
  { id: 'progreso', url: 'juegos/progreso.html', espera: '#calendario i', seDesplaza: true },
  { id: 'sudoku', url: 'juegos/rejilla.html?juego=clasico&nivel=medio', espera: '.celda' },
  { id: 'kakuro', url: 'juegos/rejilla.html?juego=kakuro&nivel=dificil', espera: '.celda' },
  { id: 'killer', url: 'juegos/rejilla.html?juego=killer&nivel=medio', espera: '.celda' },
  { id: 'nonograma', url: 'juegos/picross.html?juego=nonograma&nivel=dificil', espera: '.nono .celda' },
  /* Picross 3D se juega sobre el bloque si hay WebGL (aqui lo hay, por
     swiftshader); si no, sobre la capa plana. Vale cualquiera de los dos. */
  { id: 'picross3d', url: 'juegos/picross.html?juego=picross3d&nivel=experto', espera: '.lienzo-bloque, .nono .celda' },
  { id: 'hormigas', url: 'juegos/hormigas.html?nivel=experto', espera: '.estante .caja' },
  { id: 'ortografia', url: 'juegos/ortografia.html', espera: '.opciones button' },
  { id: 'nback', url: 'juegos/atencion.html?juego=nback', espera: '.nback-casilla' },
  { id: 'lectura', url: 'juegos/atencion.html?juego=lectura', espera: '.lectura' },
  /* La otra mitad del catalogo. Estaba sin medir, que es justo como se
     colaron los fallos de maquetacion la vez anterior. */
  { id: 'kenken', url: 'juegos/rejilla.html?juego=kenken&nivel=medio', espera: '.celda' },
  { id: 'termo', url: 'juegos/rejilla.html?juego=termo&nivel=medio', espera: '.celda' },
  { id: 'desigualdad', url: 'juegos/rejilla.html?juego=desigualdad&nivel=dificil', espera: '.celda' },
  { id: 'binairo', url: 'juegos/rejilla.html?juego=binairo&nivel=dificil', espera: '.celda' },
  { id: 'stroop', url: 'juegos/atencion.html?juego=stroop', espera: '.stroop-botones button' },
  { id: 'calculo', url: 'juegos/atencion.html?juego=calculo', espera: '.calculo-pantalla' },
  { id: 'ruta', url: 'juegos/atencion.html?juego=ruta', espera: '.ruta-nodo' },
  { id: 'secuencia', url: 'juegos/atencion.html?juego=secuencia', espera: '.corsi-casilla' },
  { id: 'shikaku', url: 'juegos/shikaku.html?nivel=experto', espera: '.shikaku .celda' },
  { id: 'rotacion', url: 'juegos/atencion.html?juego=rotacion', espera: '.rot-opcion' },
];

const servidor = ORIGEN
  ? null
  : spawn('python', ['-m', 'http.server', String(PUERTO)], { cwd: root, stdio: 'ignore' });
if (servidor) await new Promise((r) => setTimeout(r, 1200));

/* Se usa el Chrome que ya esta instalado en la maquina si lo hay: bajar otro
   son 150 MB y aqui lo unico que hace falta es un motor que calcule CSS. */
function chromeDelSistema() {
  const sitios = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  for (const s of sitios) if (existsSync(s)) return s;
  return undefined;
}

const navegador = await puppeteer.launch({
  executablePath: chromeDelSistema(),
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'],
});

if (conFotos) {
  const carpeta = join(here, 'capturas');
  if (!existsSync(carpeta)) mkdirSync(carpeta, { recursive: true });
}

/* Lo que de verdad importa en un telefono. */
async function auditar(pagina, tel, info) {
  return pagina.evaluate(
    (viewAncho, viewAlto, seDesplaza) => {
      const r = {
        scrollLateral: document.documentElement.scrollWidth - viewAncho,
        cuerpoDesborda: document.body.scrollHeight - viewAlto,
        pequenos: [],
        fuera: [],
        cortados: [],
      };

      const tocables = document.querySelectorAll(
        'button, a[href], input, .celda, .cubo, .caja, .tarjeta, .bloque'
      );
      for (const el of tocables) {
        const c = el.getBoundingClientRect();
        if (c.width === 0 || c.height === 0) continue; // oculto
        const estilo = getComputedStyle(el);
        if (estilo.display === 'none' || estilo.visibility === 'hidden') continue;

        // Las celdas de tablero son su propio caso: se miden aparte.
        const esTablero = el.classList.contains('celda') || el.classList.contains('cubo');
        const minimo = esTablero ? 22 : 40;
        if (c.width < minimo || c.height < minimo) {
          r.pequenos.push({
            que: el.className || el.tagName,
            w: Math.round(c.width),
            h: Math.round(c.height),
          });
        }
        // En una pantalla de juego, lo que queda fuera no se puede tocar y es
        // un fallo. En una que se desplaza, es normal. Tambien es normal
        // dentro de la vista del nonograma grande, que se desplaza sola.
        const enVista = el.closest && el.closest('.nono-vista');
        if (!seDesplaza && !enVista && (c.top > viewAlto - 1 || c.bottom < 1)) {
          r.fuera.push({ que: el.className || el.tagName, top: Math.round(c.top) });
        }
      }

      // Los mandos de cada juego tienen que estar enteros dentro.
      for (const sel of ['.controles', '.opciones', '.acciones-juego', '.nav-inferior']) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const c = el.getBoundingClientRect();
        if (c.bottom > viewAlto + 1 || c.top < -1) {
          r.cortados.push({ que: sel, top: Math.round(c.top), bottom: Math.round(c.bottom) });
        }
      }

      // El tablero no se puede salir por los lados.
      // Un nonograma de 20 o 25 es mas ancho que la pantalla a proposito: va
      // dentro de una vista que se desplaza. Lo que no se puede salir es la
      // vista.
      for (const sel of ['.rejilla', '.nono-vista', '.nono', '.cuadro', '.zona3d', '.bloque-caja', '.nback-rejilla', '.corsi']) {
        let el = document.querySelector(sel);
        if (el && sel === '.nono' && el.closest('.nono-vista')) el = null;
        if (!el) continue;
        const c = el.getBoundingClientRect();
        if (c.left < -1 || c.right > viewAncho + 1) {
          r.cortados.push({
            que: sel,
            top: Math.round(c.left),
            bottom: Math.round(c.right),
            lado: true,
          });
        }
      }
      // Que el tablero exista de verdad y no se haya quedado en "generando".
      r.atascado = !!document.querySelector('.generando');

      // Un texto largo tiene que poder leerse entero: o cabe, o se desplaza.
      const lectura = document.querySelector('.lectura');
      if (lectura) {
        const desborda = lectura.scrollHeight > lectura.clientHeight + 1;
        const sePuede = ['auto', 'scroll'].indexOf(getComputedStyle(lectura).overflowY) >= 0;
        r.textoCortado = desborda && !sePuede;
        r.tituloVisible = !!lectura.querySelector('h2');
      }
      return r;
    },
    tel.ancho,
    tel.alto,
    !!info.seDesplaza
  );
}

for (const tel of TELEFONOS) {
  seccion(`Telefono ${tel.nombre}`);
  const pagina = await navegador.newPage();
  await pagina.setViewport({ width: tel.ancho, height: tel.alto, deviceScaleFactor: 2, isMobile: true });

  for (const p of PANTALLAS) {
    try {
      await pagina.goto(`${base}/${p.url}`, { waitUntil: 'load', timeout: 25000 });
      await pagina.waitForSelector(p.espera, { timeout: 30000 });
      await new Promise((r) => setTimeout(r, 450));
    } catch (e) {
      check(`${p.id}: carga`, false, String(e.message).slice(0, 80));
      continue;
    }

    const a = await auditar(pagina, tel, p);
    const donde = `${p.id} @ ${tel.ancho}`;

    check(`${donde}: sin scroll lateral`, a.scrollLateral <= 1, `sobran ${a.scrollLateral}px`);
    check(`${donde}: nada se sale de la pantalla`, a.cortados.length === 0,
      a.cortados.map((c) => `${c.que} ${c.lado ? 'x' : 'y'} ${c.top}..${c.bottom}`).join(' | '));
    check(`${donde}: el juego arranco`, !a.atascado, 'se quedo en generando');
    if (a.textoCortado !== undefined) {
      check(`${donde}: el texto se puede leer entero`, !a.textoCortado, 'cortado y sin desplazar');
      check(`${donde}: el texto empieza por su titulo`, a.tituloVisible);
    }
    check(`${donde}: nada fuera de la pantalla`, a.fuera.length === 0,
      a.fuera.slice(0, 3).map((f) => `${f.que} top ${f.top}`).join(' | '));
    check(`${donde}: objetivos tactiles suficientes`, a.pequenos.length === 0,
      a.pequenos.slice(0, 3).map((x) => `${x.que} ${x.w}x${x.h}`).join(' | '));

    if (conFotos) {
      await pagina.screenshot({
        path: join(here, 'capturas', `${p.id}-${tel.ancho}.png`),
      });
    }
  }
  await pagina.close();
}

await navegador.close();
if (servidor) servidor.kill();

seccion('Resumen');
console.log(`\n${pruebas - fallos}/${pruebas} comprobaciones correctas.`);
if (fallos) {
  console.log(`${fallos} FALLAN.`);
  process.exit(1);
}
console.log('Todo bien.');
process.exit(0);
