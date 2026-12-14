/* Sonda de geometria: imprime donde esta y cuanto mide cada pieza.
   Uso: node tools/medir.mjs [url] [ancho] [alto] */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const url = process.argv[2] || 'juegos/rejilla.html?juego=clasico&nivel=medio';
const ancho = Number(process.argv[3] || 360);
const alto = Number(process.argv[4] || 640);
const PUERTO = 8912;

function chromeDelSistema() {
  const sitios = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
  ];
  for (const s of sitios) if (existsSync(s)) return s;
  return undefined;
}

const servidor = spawn('python', ['-m', 'http.server', String(PUERTO)], { cwd: root, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1000));

const nav = await puppeteer.launch({
  executablePath: chromeDelSistema(),
  args: ['--no-sandbox', '--use-gl=swiftshader'],
});
const pagina = await nav.newPage();
pagina.on('console', (m) => {
  if (m.type() === 'error') console.log('   [consola]', m.text().slice(0, 160));
});
pagina.on('pageerror', (e) => console.log('   [ERROR JS]', String(e.message).slice(0, 200)));

await pagina.setViewport({ width: ancho, height: alto, deviceScaleFactor: 1, isMobile: true });
await pagina.goto(`http://127.0.0.1:${PUERTO}/${url}`, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 3000));

const datos = await pagina.evaluate(() => {
  const sels = [
    'html', 'body', '.topbar', '#juegos', '#niveles', '.wrap', '.juego',
    '.barra-juego', '.zona-rejilla', '.rejilla', '.nono-zona', '.nono',
    '.cuadro-zona', '.cuadro', '.zona3d', '.leyenda', '.controles',
    '.controles-inner', '.acciones', '.teclado', '.modo-pintar',
    '.bandeja', '.estante', '.opciones', '.pregunta', '.zona-juego',
    '.acciones-juego', '.nav-inferior',
  ];
  const out = [];
  for (const s of sels) {
    const el = document.querySelector(s);
    if (!el) continue;
    const c = el.getBoundingClientRect();
    out.push({
      sel: s,
      x: Math.round(c.left),
      y: Math.round(c.top),
      w: Math.round(c.width),
      h: Math.round(c.height),
      sw: el.scrollWidth,
      cw: el.clientWidth,
    });
  }
  const r = document.querySelector('.rejilla') || document.querySelector('.nono');
  return {
    cajas: out,
    celda: r ? getComputedStyle(r).getPropertyValue('--celda') : '(sin rejilla)',
    teclas: document.querySelector('.teclado')
      ? getComputedStyle(document.querySelector('.teclado')).getPropertyValue('--teclas')
      : '-',
    docScrollW: document.documentElement.scrollWidth,
    vw: window.innerWidth,
  };
});

console.log(`\n=== ${url} @ ${ancho}x${alto} ===`);
console.log(`viewport ${datos.vw}, documento ${datos.docScrollW}, --celda "${datos.celda.trim()}", --teclas "${datos.teclas.trim()}"\n`);
console.log('sel'.padEnd(20), 'x'.padStart(5), 'y'.padStart(6), 'ancho'.padStart(7), 'alto'.padStart(6), 'scrollW'.padStart(8));
for (const c of datos.cajas) {
  const aviso = c.x < -1 || c.x + c.w > datos.vw + 1 ? '  <-- SE SALE' : c.sw > c.cw + 1 ? '  (desborda dentro)' : '';
  console.log(
    c.sel.padEnd(20),
    String(c.x).padStart(5),
    String(c.y).padStart(6),
    String(c.w).padStart(7),
    String(c.h).padStart(6),
    String(c.sw).padStart(8),
    aviso
  );
}

await nav.close();
servidor.kill();
process.exit(0);
