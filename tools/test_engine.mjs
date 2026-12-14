/* Pruebas del motor de rejillas y de los datos.
   Uso: node tools/test_engine.mjs [--rapido] [--juego clasico]

   La promesa de la app es "aleatorio pero siempre resoluble". Aqui se
   comprueba: cada puzzle generado tiene exactamente una solucion, y por
   debajo de experto se resuelve sin adivinar. */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const read = (rel) => readFileSync(join(root, rel), 'utf-8');

// Las paginas usan scripts clasicos sobre window. Se montan en un contexto falso.
const sandbox = { console, Math, Date, JSON, Object, Array, Int8Array, Int32Array, Uint8Array };
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const archivo of ['assets/js/rng.js', 'assets/js/catalogo.js', 'assets/js/motor.js', 'assets/js/variantes.js']) {
  vm.runInContext(read(archivo), sandbox, { filename: archivo });
}
const { Rng, Motor, Variantes } = sandbox;

const args = process.argv.slice(2);
const rapido = args.includes('--rapido');
const soloJuego = args.includes('--juego') ? args[args.indexOf('--juego') + 1] : null;

let fallos = 0;
let pruebas = 0;
function check(etiqueta, cond, detalle = '') {
  pruebas++;
  if (!cond) fallos++;
  const marca = cond ? 'OK  ' : 'FALLA';
  if (!cond || process.env.VERBOSE) {
    console.log(`${marca} ${etiqueta}${detalle ? ' :: ' + detalle : ''}`);
  }
}
function seccion(titulo) {
  console.log(`\n--- ${titulo} ---`);
}

// ------------------------------------------------- solver sobre casos fijos ---

seccion('Solver');

// Sudoku conocido, de dificultad media.
const CONOCIDO =
  '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const SOLUCION_CONOCIDA =
  '534678912672195348198342567859761423426853791713924856961537284287419635345286179';

function desdeTexto(txt) {
  return Array.from(txt, (ch) => (ch === '0' ? Motor.VACIA : Number(ch) - 1));
}
function aTexto(arr) {
  return arr.map((v) => (v === Motor.VACIA ? '0' : v + 1)).join('');
}

{
  const def = Variantes.defSudoku();
  Motor.preparar(def);
  const dadas = desdeTexto(CONOCIDO);
  const sol = Motor.resolver(def, dadas);
  check('resuelve un sudoku conocido', sol !== null);
  check('la solucion es la esperada', sol && aTexto(sol) === SOLUCION_CONOCIDA);
  check('ese sudoku tiene solucion unica', Motor.contar(def, dadas, 2) === 1);
  check('el tablero resuelto no tiene conflictos', Motor.conflictos(def, sol).length === 0);
  check('completo() acepta la solucion', Motor.completo(def, sol));
}

{
  // Un sudoku vacio tiene muchisimas soluciones: el contador debe cortar.
  const def = Variantes.defSudoku();
  Motor.preparar(def);
  const vacio = new Array(81).fill(Motor.VACIA);
  check('un tablero vacio no es unico', Motor.contar(def, vacio, 2) === 2);
}

{
  // Dos digitos iguales en la misma fila: sin solucion.
  const def = Variantes.defSudoku();
  Motor.preparar(def);
  const malo = new Array(81).fill(Motor.VACIA);
  malo[0] = 4;
  malo[1] = 4;
  check('detecta un tablero imposible', Motor.contar(def, malo, 2) === 0);
  check('conflictos marca las dos celdas', Motor.conflictos(def, malo).length === 2);
}

// ------------------------------------------------------------- generacion ---

const JUEGOS = ['clasico', 'killer', 'kenken', 'termo', 'desigualdad', 'kakuro', 'binairo'];
const NIVELES = ['facil', 'medio', 'dificil', 'experto'];
const REPETICIONES = rapido ? 3 : 30;

const resumen = [];

for (const juego of JUEGOS) {
  if (soloJuego && juego !== soloJuego) continue;
  seccion(`Generacion: ${juego}`);

  for (const nivel of NIVELES) {
    let generados = 0;
    let unicos = 0;
    let sinAdivinar = 0;
    let nivelCorrecto = 0;
    let estructuraOk = 0;
    const t0 = Date.now();

    for (let i = 0; i < REPETICIONES; i++) {
      const semilla = `prueba:${juego}:${nivel}:${i}`;
      const p = Variantes.crear(juego, nivel, semilla, 30000);
      if (!p) continue;
      generados++;

      if (Motor.contar(p.def, p.dadas, 2) === 1) unicos++;
      const r = Motor.resolverLogico(p.def, p.dadas, 3);
      if (r.resuelto) sinAdivinar++;
      if (p.nivelReal === Variantes.nivelNumero(nivel)) nivelCorrecto++;
      if (revisaEstructura(juego, p)) estructuraOk++;

      // La solucion que trae tiene que cuadrar con las pistas y con las reglas.
      let coherente = true;
      for (let c = 0; c < p.def.total; c++) {
        if (p.dadas[c] !== Motor.VACIA && p.dadas[c] !== p.solucion[c]) coherente = false;
      }
      if (!coherente) check(`${juego}/${nivel}: pistas coherentes con la solucion`, false);
      if (!Motor.completo(p.def, p.solucion)) {
        check(`${juego}/${nivel}: la solucion cumple las reglas`, false);
      }
    }

    const ms = Date.now() - t0;
    check(`${juego}/${nivel}: genera los ${REPETICIONES} pedidos`, generados === REPETICIONES,
      `genero ${generados}`);
    check(`${juego}/${nivel}: todos con solucion unica`, unicos === generados,
      `${unicos}/${generados}`);
    if (nivel !== 'experto') {
      check(`${juego}/${nivel}: se resuelven sin adivinar`, sinAdivinar === generados,
        `${sinAdivinar}/${generados}`);
    }
    check(`${juego}/${nivel}: la estructura cumple sus reglas`, estructuraOk === generados,
      `${estructuraOk}/${generados}`);

    resumen.push({
      juego,
      nivel,
      generados,
      unicos,
      nivelCorrecto,
      msPorPuzzle: generados ? Math.round(ms / generados) : 0,
    });
  }
}

/* Comprobaciones propias de cada variante sobre la solucion real. */
function revisaEstructura(juego, p) {
  const def = p.def;
  const val = (c) => def.valores[p.solucion[c]];

  if (juego === 'killer' || juego === 'kakuro') {
    const cubiertas = new Set();
    for (const ja of def.jaulas) {
      const vistos = new Set();
      let suma = 0;
      for (const c of ja.celdas) {
        if (juego === 'killer' && cubiertas.has(c)) return false; // jaulas solapadas
        if (juego === 'killer') cubiertas.add(c);
        if (vistos.has(val(c))) return false; // digito repetido dentro
        vistos.add(val(c));
        suma += val(c);
      }
      if (suma !== ja.valor) return false;
      if (!conexa(ja.celdas, def.lado)) return false;
      if (juego === 'kakuro' && ja.celdas.length < 2) return false;
    }
    if (juego === 'killer' && cubiertas.size !== def.total) return false; // no cubre todo
  }

  if (juego === 'kenken') {
    const cubiertas = new Set();
    for (const ja of def.jaulas) {
      for (const c of ja.celdas) {
        if (cubiertas.has(c)) return false;
        cubiertas.add(c);
      }
      if (!conexa(ja.celdas, def.lado)) return false;
      if (!Motor.cuadraJaula(ja, ja.celdas.map(val))) return false;
    }
    if (cubiertas.size !== def.total) return false;
  }

  if (juego === 'termo') {
    for (const tm of def.termos) {
      if (tm.length < 3) return false;
      for (let i = 1; i < tm.length; i++) {
        if (val(tm[i]) <= val(tm[i - 1])) return false;
      }
    }
  }

  if (juego === 'desigualdad') {
    if (!def.menores.length) return false;
    for (const [a, b] of def.menores) {
      if (val(a) >= val(b)) return false;
    }
  }

  if (juego === 'binairo') {
    const mitad = def.lado / 2;
    for (const linea of def.lineas) {
      let ceros = 0;
      let seguidos = 1;
      for (let i = 0; i < linea.length; i++) {
        if (val(linea[i]) === 0) ceros++;
        if (i > 0) {
          seguidos = val(linea[i]) === val(linea[i - 1]) ? seguidos + 1 : 1;
          if (seguidos >= 3) return false;
        }
      }
      if (ceros !== mitad) return false;
    }
    // Ninguna fila repetida, ninguna columna repetida.
    for (const grupo of [def.filas, def.columnas]) {
      const vistas = new Set();
      for (const linea of grupo) {
        const clave = linea.map(val).join('');
        if (vistas.has(clave)) return false;
        vistas.add(clave);
      }
    }
  }

  return true;
}

function conexa(celdas, lado) {
  if (!celdas.length) return false;
  const dentro = new Set(celdas);
  const vistos = new Set([celdas[0]]);
  const pila = [celdas[0]];
  while (pila.length) {
    const i = pila.pop();
    const r = Math.floor(i / lado);
    const c = i % lado;
    const vec = [];
    if (r > 0) vec.push(i - lado);
    if (r < lado - 1) vec.push(i + lado);
    if (c > 0) vec.push(i - 1);
    if (c < lado - 1) vec.push(i + 1);
    for (const j of vec) {
      if (dentro.has(j) && !vistos.has(j)) {
        vistos.add(j);
        pila.push(j);
      }
    }
  }
  return vistos.size === celdas.length;
}

// --------------------------------------------------------- reproducible ---

seccion('Reproducibilidad');
{
  const a = Variantes.crear('clasico', 'medio', 'misma-semilla', 30000);
  const b = Variantes.crear('clasico', 'medio', 'misma-semilla', 30000);
  check('la misma semilla da el mismo puzzle', a && b && aTexto(a.dadas) === aTexto(b.dadas));
  const c = Variantes.crear('clasico', 'medio', 'otra-semilla', 30000);
  check('otra semilla da otro puzzle', c && aTexto(a.dadas) !== aTexto(c.dadas));
}

// ---------------------------------------------------------------- pistas ---

seccion('Pistas');
{
  const def = Variantes.defSudoku();
  Motor.preparar(def);
  const dadas = desdeTexto(CONOCIDO);
  const p = Motor.pista(def, dadas);
  check('da una pista con tecnica nombrada', p && p.titulo && p.texto);
  check('la pista no es de error', p.tipo !== 'error', p.tipo);
  if (p.celda !== undefined && p.valor !== undefined) {
    const sol = desdeTexto(SOLUCION_CONOCIDA);
    check('la celda que sugiere coincide con la solucion', sol[p.celda] === p.valor);
  }

  // Sobre un tablero con un error, la pista lo dice.
  const roto = desdeTexto(CONOCIDO);
  roto[2] = 4; // choca con el 5 de la misma fila
  const pr = Motor.pista(def, roto);
  check('avisa cuando el tablero ya no tiene solucion', pr.tipo === 'error', pr.tipo);
}

// ------------------------------------------------------------- datos ---

seccion('Datos');
{
  const rutaPalabras = join(root, 'data/palabras.json');
  if (!existsSync(rutaPalabras)) {
    console.log('(aun no hay data/palabras.json, se omite)');
  } else {
    const palabras = JSON.parse(read('data/palabras.json'));
    const ids = new Set();
    let malas = 0;
    for (const it of palabras.items) {
      if (ids.has(it.id)) malas++;
      ids.add(it.id);
      if (!it.regla || !it.regla.trim()) malas++;
      if (it.tipo === 'letra' || it.tipo === 'par') {
        if (!Array.isArray(it.opciones) || it.opciones.length < 2) malas++;
        if (!(it.correcta >= 0 && it.correcta < it.opciones.length)) malas++;
      }
      if (it.tipo === 'letra') {
        // La opcion correcta tiene que reconstruir la palabra.
        const armada =
          it.palabra.slice(0, it.hueco[0]) +
          it.opciones[it.correcta] +
          it.palabra.slice(it.hueco[1]);
        if (armada !== it.palabra) malas++;
      }
      if (it.tipo === 'tilde') {
        if (it.correcta !== null && !(it.correcta >= 0 && it.correcta < it.palabra.length)) malas++;
      }
    }
    check('el banco de ortografia esta sano', malas === 0, `${malas} problemas`);
    check('hay suficientes palabras', palabras.items.length >= 200, String(palabras.items.length));
  }

  const rutaLecturas = join(root, 'data/lecturas.json');
  if (!existsSync(rutaLecturas)) {
    console.log('(aun no hay data/lecturas.json, se omite)');
  } else {
    const lecturas = JSON.parse(read('data/lecturas.json'));
    let malas = 0;
    for (const t of lecturas.textos) {
      if (!t.texto || t.texto.split(/\s+/).length < 100) malas++;
      if (!t.preguntas || t.preguntas.length < 3) malas++;
      for (const q of t.preguntas || []) {
        if (!(q.correcta >= 0 && q.correcta < q.opciones.length)) malas++;
      }
    }
    check('las lecturas estan sanas', malas === 0, `${malas} problemas`);
  }
}

// --------------------------------------------------------------- resumen ---

seccion('Resumen');
console.table(resumen);
console.log(`\n${pruebas - fallos}/${pruebas} comprobaciones correctas.`);
if (fallos) {
  console.log(`${fallos} FALLAN.`);
  process.exit(1);
}
console.log('Todo bien.');
