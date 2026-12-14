/* La garantia de generacion, puesta a prueba.

   La promesa de la app es fuerte: pide los puzzles que quieras, siempre sale
   uno, y siempre tiene exactamente una solucion. Este archivo intenta
   romperla: presupuestos de tiempo imposibles, cientos de semillas seguidas,
   y los caminos de respaldo forzados a mano.

   Uso: node tools/test_garantia.mjs [--duro]
*/
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const read = (rel) => readFileSync(join(root, rel), 'utf-8');

const sandbox = { console, Math, Date, JSON, Object, Array, Int8Array, Int32Array, Uint8Array };
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const archivo of [
  'assets/js/rng.js',
  'assets/js/catalogo.js',
  'assets/js/motor.js',
  'assets/js/variantes.js',
]) {
  vm.runInContext(read(archivo), sandbox, { filename: archivo });
}
const { Rng, Motor, Variantes } = sandbox;

const duro = process.argv.includes('--duro');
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

const JUEGOS = ['clasico', 'killer', 'kenken', 'termo', 'desigualdad', 'kakuro', 'binairo'];
const NIVELES = ['facil', 'medio', 'dificil', 'experto'];

/* Lo que tiene que cumplir cualquier puzzle que salga, sea como sea. */
function validar(p, juego, nivel) {
  if (!p) return 'devolvio null';
  if (!p.def || !p.dadas || !p.solucion) return 'le faltan piezas';
  if (p.juego !== juego) return 'se equivoco de juego: ' + p.juego;

  // Las pistas tienen que cuadrar con la solucion que dice tener.
  for (let i = 0; i < p.def.total; i++) {
    if (p.dadas[i] !== Motor.VACIA && p.dadas[i] !== p.solucion[i]) return 'pista que contradice';
  }
  // Y la solucion tiene que cumplir todas las reglas.
  if (!Motor.completo(p.def, p.solucion)) return 'la solucion rompe las reglas';
  // El corazon de la promesa.
  const n = Motor.contar(p.def, p.dadas, 2);
  if (n !== 1) return n === 0 ? 'sin solucion' : 'mas de una solucion';
  // Y por debajo de experto, sin adivinar.
  if (nivel !== 'experto' || p.porTamano) {
    if (!Motor.resolverLogico(p.def, p.dadas, 3).resuelto) return 'obliga a adivinar';
  }
  return null;
}

// ------------------------------------------------- presupuestos imposibles ---

seccion('Con el reloj en contra');
{
  // Aunque no haya tiempo para buscar la dificultad pedida, tiene que salir
  // un puzzle valido. Un presupuesto de 0 ms es el caso extremo.
  for (const ms of [0, 1, 5]) {
    let malos = 0;
    let detalle = '';
    for (const juego of JUEGOS) {
      for (const nivel of NIVELES) {
        const p = Variantes.crear(juego, nivel, `reloj:${ms}:${juego}:${nivel}`, ms);
        const problema = validar(p, juego, nivel);
        if (problema) {
          malos++;
          detalle = `${juego}/${nivel}: ${problema}`;
        }
      }
    }
    check(`con ${ms} ms de presupuesto sigue saliendo puzzle valido`, malos === 0, detalle);
  }
}

// ------------------------------------------------------ tanda larga ---------

seccion('Tandas largas, sin un solo hueco');
{
  const vueltas = duro ? 60 : 12;
  for (const juego of JUEGOS) {
    let malos = 0;
    let detalle = '';
    const t0 = Date.now();
    for (let i = 0; i < vueltas; i++) {
      const nivel = NIVELES[i % NIVELES.length];
      const p = Variantes.crear(juego, nivel, Rng.semillaAleatoria() + ':' + i, 20000);
      const problema = validar(p, juego, nivel);
      if (problema) {
        malos++;
        detalle = `${nivel} #${i}: ${problema}`;
      }
    }
    const ms = Math.round((Date.now() - t0) / vueltas);
    check(`${juego}: ${vueltas} seguidos, todos validos (${ms} ms cada uno)`, malos === 0, detalle);
  }
}

// ------------------------------------------------------ infinitos -----------

seccion('Infinitos de verdad: no se repiten');
{
  const cuantos = duro ? 300 : 80;
  const vistos = new Set();
  let repetidos = 0;
  for (let i = 0; i < cuantos; i++) {
    const p = Variantes.crear('clasico', 'medio', Rng.semillaAleatoria() + ':' + i, 20000);
    const clave = Array.prototype.join.call(p.dadas, ',');
    if (vistos.has(clave)) repetidos++;
    vistos.add(clave);
  }
  check(`${cuantos} sudokus seguidos y ninguno repetido`, repetidos === 0, String(repetidos));

  // La semilla al azar tiene espacio de sobra para no chocar.
  const semillas = new Set();
  for (let i = 0; i < 5000; i++) semillas.add(Rng.semillaAleatoria());
  check('5000 semillas al azar y casi ninguna repetida', semillas.size >= 4995, String(semillas.size));

  // Y la misma semilla da siempre el mismo puzzle: se puede volver a el.
  const a = Variantes.crear('killer', 'medio', 'repetible', 20000);
  const b = Variantes.crear('killer', 'medio', 'repetible', 20000);
  check('la misma semilla da el mismo puzzle',
    Array.prototype.join.call(a.dadas, ',') === Array.prototype.join.call(b.dadas, ','));
  check('y las mismas jaulas',
    JSON.stringify(a.def.jaulas.map((j) => [j.celdas, j.op, j.valor])) ===
      JSON.stringify(b.def.jaulas.map((j) => [j.celdas, j.op, j.valor])));
}

// ------------------------------------------- caminos de respaldo forzados ---

seccion('Respaldo de kakuro');
{
  // El mapa de respaldo tiene que valer para todos los tamanos que se usan.
  let malos = 0;
  for (const lado of [7, 8, 9]) {
    const mapa = Variantes._mapaDeRespaldo(lado);
    if (!mapa || !mapa.series.length) {
      malos++;
      continue;
    }
    // Toda celda blanca en una serie horizontal y en una vertical.
    const enH = new Set();
    const enV = new Set();
    mapa.series.forEach((serie, i) => {
      if (serie.length < 2 || serie.length > 9) malos++;
      for (const c of serie) (mapa.orientaciones[i] === 'h' ? enH : enV).add(c);
    });
    for (let i = 0; i < lado * lado; i++) {
      if (mapa.bloqueadas[i]) continue;
      if (!enH.has(i) || !enV.has(i)) malos++;
    }
    // Y tiene que admitir relleno.
    const base = {
      lado,
      valores: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      bloqueadas: mapa.bloqueadas,
      grupos: mapa.series,
    };
    Motor.preparar(base);
    if (!Motor.rellenar(base, Rng.crear('resp' + lado))) malos++;
  }
  check('el mapa de respaldo es valido y se puede rellenar', malos === 0, String(malos));
}

seccion('Jaulas partidas de kenken');
{
  // Se fuerza el camino de respaldo: se parten jaulas a proposito y se
  // comprueba que la solucion sigue siendo unica y que nada se pierde.
  let malos = 0;
  let detalle = '';
  for (let i = 0; i < 12; i++) {
    const rng = Rng.crear('part' + i);
    const lado = 5;
    const base = Variantes.defLatino(lado);
    Motor.preparar(base);
    const solucion = Motor.rellenar(base, rng);

    const def = Variantes.defLatino(lado);
    def.jaulas = Variantes._armarJaulasKenken(def, solucion, rng, 2);
    Motor.preparar(def);

    const minimas = Motor.quitarPistas(def, solucion, rng, { minimoDadas: 0 });
    const antes = Motor.contar(def, minimas, 2);

    const partidas = Variantes._partirJaulas(def, minimas, solucion);
    const def2 = Variantes.defLatino(lado);
    def2.jaulas = partidas;
    Motor.preparar(def2);
    const vacio = new Int8Array(def2.total).fill(Motor.VACIA);
    const despues = Motor.contar(def2, vacio, 2);

    if (antes !== 1 || despues !== 1) {
      malos++;
      detalle = `antes ${antes}, despues ${despues}`;
    }
    // Las jaulas partidas siguen cubriendo toda la rejilla sin solaparse.
    const cubiertas = new Set();
    let solapa = false;
    for (const ja of partidas) {
      for (const c of ja.celdas) {
        if (cubiertas.has(c)) solapa = true;
        cubiertas.add(c);
      }
      if (!Motor.cuadraJaula(ja, ja.celdas.map((c) => def2.valores[solucion[c]]))) {
        malos++;
        detalle = 'una jaula partida no cuadra';
      }
    }
    if (solapa || cubiertas.size !== def2.total) {
      malos++;
      detalle = 'las jaulas partidas no cubren la rejilla';
    }
  }
  check('partir jaulas conserva la unicidad y la cobertura', malos === 0, detalle);
}

// --------------------------------------------- el nivel nunca miente -------

seccion('La etiqueta de nivel dice la verdad');
{
  let mentiras = 0;
  let detalle = '';
  for (const juego of JUEGOS) {
    for (const nivel of NIVELES) {
      const p = Variantes.crear(juego, nivel, `etiqueta:${juego}:${nivel}`, 20000);
      // La etiqueta que se muestra tiene que ser la medida, no la pedida.
      if (p.nivel !== Variantes.nivelNombre(p.nivelReal)) {
        mentiras++;
        detalle = `${juego}/${nivel}: dice ${p.nivel} y midio ${p.nivelReal}`;
      }
      // Y si dice facil, de verdad se resuelve con lo mas simple.
      if (!p.porTamano && p.nivel === 'facil') {
        if (!Motor.resolverLogico(p.def, p.dadas, 1).resuelto) {
          mentiras++;
          detalle = `${juego}: dice facil pero no sale con lo basico`;
        }
      }
    }
  }
  check('la etiqueta siempre coincide con lo medido', mentiras === 0, detalle);
}

// ---------------------------------------------------------------- cierre ---

seccion('Resumen');
console.log(`\n${pruebas - fallos}/${pruebas} comprobaciones correctas.`);
if (fallos) {
  console.log(`${fallos} FALLAN.`);
  process.exit(1);
}
console.log('Todo bien.');
