/* Shikaku: generacion, garantia de solucion unica e interfaz.
   Uso: node tools/test_shikaku.mjs [--duro] */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { abrirPagina, esperar, contador } from './_dom.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const read = (rel) => readFileSync(join(root, rel), 'utf-8');
const { check, seccion, fin, estado } = contador();
const duro = process.argv.includes('--duro');

const sandbox = { console, Math, Date, JSON, Object, Array, Int8Array, Int16Array, Int32Array, Uint8Array };
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of [
  'data/bundle.js',
  'assets/js/rng.js',
  'assets/js/catalogo.js',
  'assets/js/motor.js',
  'assets/js/variantes.js',
  'assets/js/shikaku.js',
]) {
  vm.runInContext(read(f), sandbox, { filename: f });
}
const { Shikaku, Rng } = sandbox;

const NIVELES = ['facil', 'medio', 'dificil', 'experto'];

// --------------------------------------------------------------- particion ---

seccion('La particion tapa la rejilla');
{
  for (let i = 0; i < 30; i++) {
    const lado = 6 + (i % 5);
    const { de, piezas } = Shikaku.partir(lado, Rng.crear('p' + i), 12);
    let huecos = 0;
    for (let c = 0; c < lado * lado; c++) if (de[c] === -1) huecos++;
    if (huecos) check('sin huecos', false, `lado ${lado}: ${huecos}`);
    let area = 0;
    for (const p of piezas) area += p.w * p.h;
    if (area !== lado * lado) check('las areas suman la rejilla', false, `${area} de ${lado * lado}`);
    // Ninguna pieza se sale ni pisa a otra: lo segundo ya lo garantiza "de".
    for (const p of piezas) {
      if (p.x < 0 || p.y < 0 || p.x + p.w > lado || p.y + p.h > lado) {
        check('ninguna pieza se sale', false, JSON.stringify(p));
      }
    }
  }
  check('30 particiones bien formadas', estado.fallos === 0);
}

// ------------------------------------------------------------------ garantia ---

seccion('Siempre exactamente una solucion');
{
  const vueltas = duro ? 10 : 4;
  for (const nivel of NIVELES) {
    let unicos = 0;
    let peor = 0;
    for (let i = 0; i < vueltas; i++) {
      const t0 = Date.now();
      const p = Shikaku.crear(nivel, 'g-' + nivel + '-' + i, 10000);
      peor = Math.max(peor, Date.now() - t0);
      check(`${nivel}: devuelve algo`, !!p && p.pistas.length > 0);
      // La particion con la que se genero tiene que ser solucion valida.
      check(`${nivel}: su propia particion vale`, Shikaku.correcto(p, p.piezas));
      const r = Shikaku.contar(p.lado, p.pistas, 3);
      if (r.n === 1) unicos++;
      else check(`${nivel}: soluciones`, false, String(r.n));
      // Las areas de las pistas suman la rejilla entera.
      let suma = 0;
      for (const q of p.pistas) suma += q.area;
      check(`${nivel}: las areas suman la rejilla`, suma === p.lado * p.lado,
        `${suma} de ${p.lado * p.lado}`);
      // Cada pista cae dentro de su propia pieza.
      for (const q of p.pistas) {
        const x = q.celda % p.lado;
        const y = Math.floor(q.celda / p.lado);
        const dueña = p.piezas.find(
          (z) => x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h
        );
        if (!dueña || dueña.w * dueña.h !== q.area) {
          check(`${nivel}: la pista cuadra con su pieza`, false, JSON.stringify(q));
        }
      }
    }
    check(`${nivel}: ${unicos}/${vueltas} con solucion unica`, unicos === vueltas);
    check(`${nivel}: generar no pasa de 3s`, peor < 3000, peor + 'ms');
  }
}

seccion('El tamano sube con el nivel');
{
  const lados = NIVELES.map((n) => Shikaku.crear(n, 'tam-' + n, 10000).lado);
  check('los lados no bajan', lados.every((l, i) => i === 0 || l >= lados[i - 1]), lados.join(' '));
  check('experto es mayor que facil', lados[3] > lados[0], lados.join(' '));
}

seccion('Rechaza jugadas que no valen');
{
  const p = Shikaku.crear('facil', 'val', 10000);
  check('la solucion propia vale', Shikaku.correcto(p, p.piezas));
  check('sin rectangulos no vale', !Shikaku.correcto(p, []));
  // Quitar uno deja celdas sin tapar.
  check('falta uno: no vale', !Shikaku.correcto(p, p.piezas.slice(1)));
  // Dos piezas superpuestas no valen.
  const pisadas = p.piezas.slice();
  pisadas.push({ x: 0, y: 0, w: 1, h: 1 });
  check('pisarse no vale', !Shikaku.correcto(p, pisadas));
}

// ------------------------------------------------------------------ interfaz ---

seccion('Interfaz');
{
  const { window, doc } = await abrirPagina(root, 'juegos/shikaku.html',
    '?nivel=facil&semilla=prueba-sk', () => estado.fallos++);
  await esperar(() => doc.querySelector('.shikaku .celda'), 30000);

  const lado = 6;
  check('pinta la rejilla', doc.querySelectorAll('.shikaku .celda').length === lado * lado,
    String(doc.querySelectorAll('.shikaku .celda').length));
  check('hay numeros de pista', doc.querySelectorAll('.shikaku .celda.pista').length > 3,
    String(doc.querySelectorAll('.shikaku .celda.pista').length));
  check('todos los numeros son numeros',
    [...doc.querySelectorAll('.shikaku .celda.pista')].every((c) => /^\d+$/.test(c.textContent)));
  check('hay marcador', !!doc.querySelector('.marcador .dato'));
  check('hay tres acciones', doc.querySelectorAll('.acciones .boton').length === 3,
    String(doc.querySelectorAll('.acciones .boton').length));
  check('deshacer empieza apagado', doc.querySelectorAll('.acciones .boton')[0].disabled);

  // Dibujar un rectangulo arrastrando.
  const rej = doc.querySelector('.shikaku');
  rej.getBoundingClientRect = () => ({ left: 0, top: 0, width: 240, height: 240 });
  const ev = (t, x, y) =>
    new window.PointerEvent(t, { bubbles: true, clientX: x, clientY: y, pointerId: 1 });
  rej.dispatchEvent(ev('pointerdown', 20, 20)); // celda 0,0
  rej.dispatchEvent(ev('pointermove', 60, 20)); // celda 1,0
  rej.dispatchEvent(ev('pointerup', 60, 20));
  const puestas = doc.querySelectorAll('.shikaku .celda.puesta').length;
  check('arrastrar dibuja un rectangulo', puestas > 0, String(puestas));
  check('deshacer se enciende', !doc.querySelectorAll('.acciones .boton')[0].disabled);

  // Tocar dentro lo quita.
  rej.dispatchEvent(ev('pointerdown', 20, 20));
  rej.dispatchEvent(ev('pointerup', 20, 20));
  check('tocar un rectangulo hecho lo quita',
    doc.querySelectorAll('.shikaku .celda.puesta').length < puestas);

  // Comprobar con la rejilla a medias avisa y no da por bueno.
  doc.querySelectorAll('.acciones .boton')[2].click();
  const panel = doc.querySelector('.panel');
  check('comprobar a medias avisa', !!panel && /Todavia no/.test(panel.textContent));
  panel.querySelector('button').click();

  // La pista senala un numero y no resuelve el puzzle por ti.
  doc.querySelectorAll('.acciones .boton')[1].click();
  const panel2 = doc.querySelector('.panel');
  check('la pista abre un panel', !!panel2);
  check('la pista habla de un numero', !!panel2 && /\d/.test(panel2.textContent));
  check('la pista no pone rectangulos',
    doc.querySelectorAll('.shikaku .celda.puesta').length === 0);
  window.close();
}

fin();
