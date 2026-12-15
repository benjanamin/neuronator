/* Nonograma 2D y Picross 3D: generacion, garantia e interfaz.
   Uso: node tools/test_picross.mjs [--duro] */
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

const sandbox = { console, Math, Date, JSON, Object, Array, Int8Array, Int32Array, Uint8Array };
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of [
  'data/bundle.js',
  'assets/js/rng.js',
  'assets/js/catalogo.js',
  'assets/js/motor.js',
  'assets/js/variantes.js',
  'assets/js/nono.js',
]) {
  vm.runInContext(read(f), sandbox, { filename: f });
}
const { Nono, Motor, Rng } = sandbox;

const NIVELES = ['facil', 'medio', 'dificil', 'experto'];

/* Recalcula las pistas desde la solucion y las compara con las del puzzle.
   Si cuadran, la figura cumple de verdad lo que el tablero promete. */
function pistasCoherentes(p) {
  for (const pista of p.def.pistas) {
    const patron = pista.celdas.map((c) => p.solucion[c]);
    const runs = Motor.gruposDeLinea(patron);
    if (pista.runs) {
      if (runs.join(',') !== pista.runs.join(',')) return false;
    } else {
      const n = runs.reduce((a, b) => a + b, 0);
      if (n !== pista.n) return false;
      const marcador = Math.min(3, runs.length);
      if (marcador !== pista.grupos) return false;
    }
  }
  return true;
}

function validar(p, juego) {
  if (!p) return 'devolvio null';
  if (p.juego !== juego) return 'juego equivocado';
  if (!pistasCoherentes(p)) return 'las pistas no salen de la figura';
  for (let i = 0; i < p.def.total; i++) {
    if (p.dadas[i] !== Motor.VACIA && p.dadas[i] !== p.solucion[i]) return 'celda dada que miente';
  }
  const n = Motor.contar(p.def, p.dadas, 2);
  if (n !== 1) return n === 0 ? 'sin solucion' : 'mas de una solucion';
  if (!p.necesitaSuponer && !Motor.resolverLogico(p.def, p.dadas, 3).resuelto) {
    return 'dice que no hay que suponer, pero si';
  }
  return null;
}

seccion('Estructura de las lineas');
{
  const l2 = Nono.lineasDe2D(5);
  check('un 5x5 tiene 10 lineas', l2.length === 10, String(l2.length));
  check('cada linea tiene 5 celdas', l2.every((l) => l.celdas.length === 5));
  const vistas2 = new Set();
  for (const l of l2) for (const c of l.celdas) vistas2.add(c);
  check('las lineas cubren todas las celdas', vistas2.size === 25, String(vistas2.size));

  const l3 = Nono.lineasDe3D(4);
  check('un cubo 4x4x4 tiene 48 lineas', l3.length === 48, String(l3.length));
  check('cada linea del cubo tiene 4 celdas', l3.every((l) => l.celdas.length === 4));
  const porEje = {};
  for (const l of l3) porEje[l.eje] = (porEje[l.eje] || 0) + 1;
  check('16 lineas por eje', porEje.x === 16 && porEje.y === 16 && porEje.z === 16, JSON.stringify(porEje));
  const vistas3 = new Set();
  for (const l of l3) for (const c of l.celdas) vistas3.add(c);
  check('cubren las 64 celdas del cubo', vistas3.size === 64, String(vistas3.size));
  // Cada celda aparece exactamente una vez por eje.
  const cuenta = new Map();
  for (const l of l3) for (const c of l.celdas) cuenta.set(c, (cuenta.get(c) || 0) + 1);
  check('cada celda esta en 3 lineas, una por eje', [...cuenta.values()].every((v) => v === 3));
}

seccion('El solver de lineas');
{
  // Una linea de 5 con pista [5]: todas llenas, sin dudas.
  const def = {
    lado: 5, total: 5, valores: [0, 1], grupos: [],
    pistas: [{ celdas: [0, 1, 2, 3, 4], runs: [5] }],
  };
  Motor.preparar(def);
  const sol = Motor.resolver(def, new Int8Array(5).fill(Motor.VACIA));
  check('la pista [5] en 5 celdas llena todo', sol && sol.join('') === '11111', sol && sol.join(''));

  // [2,2] en 5 celdas solo cabe de una forma: 11011
  const def2 = {
    lado: 5, total: 5, valores: [0, 1], grupos: [],
    pistas: [{ celdas: [0, 1, 2, 3, 4], runs: [2, 2] }],
  };
  Motor.preparar(def2);
  check('la pista [2,2] en 5 celdas solo cabe de una forma',
    Motor.contar(def2, new Int8Array(5).fill(Motor.VACIA), 2) === 1);
  const sol2 = Motor.resolver(def2, new Int8Array(5).fill(Motor.VACIA));
  check('y esa forma es 11011', sol2 && sol2.join('') === '11011', sol2 && sol2.join(''));

  // [1,1] en 5 celdas admite varias.
  const def3 = {
    lado: 5, total: 5, valores: [0, 1], grupos: [],
    pistas: [{ celdas: [0, 1, 2, 3, 4], runs: [1, 1] }],
  };
  Motor.preparar(def3);
  check('la pista [1,1] en 5 celdas admite varias', Motor.contar(def3, new Int8Array(5).fill(Motor.VACIA), 2) === 2);

  // Pista imposible: [4,4] no cabe en 5.
  const def4 = {
    lado: 5, total: 5, valores: [0, 1], grupos: [],
    pistas: [{ celdas: [0, 1, 2, 3, 4], runs: [4, 4] }],
  };
  Motor.preparar(def4);
  check('una pista que no cabe no tiene solucion', Motor.contar(def4, new Int8Array(5).fill(Motor.VACIA), 2) === 0);

  // Pista 3D: 3 celdas llenas en 2 trozos, en una linea de 5 -> 11011 o 11010... se cuentan.
  const def5 = {
    lado: 5, total: 5, valores: [0, 1], grupos: [],
    pistas: [{ celdas: [0, 1, 2, 3, 4], n: 3, grupos: 2 }],
  };
  Motor.preparar(def5);
  const cuantas = Motor.contar(def5, new Int8Array(5).fill(Motor.VACIA), 99);
  check('3 llenas en 2 trozos dentro de 5 admite 6 formas', cuantas === 6, String(cuantas));

  // Y el marcador de "tres o mas".
  const def6 = {
    lado: 5, total: 5, valores: [0, 1], grupos: [],
    pistas: [{ celdas: [0, 1, 2, 3, 4], n: 3, grupos: 3 }],
  };
  Motor.preparar(def6);
  const c6 = Motor.contar(def6, new Int8Array(5).fill(Motor.VACIA), 99);
  check('3 llenas en 3 trozos dentro de 5 solo cabe de una forma', c6 === 1, String(c6));
}

seccion('Garantia de generacion');
{
  for (const juego of ['nonograma', 'picross3d']) {
    for (const nivel of NIVELES) {
      const vueltas = duro ? 20 : 5;
      let malos = 0;
      let detalle = '';
      let limpios = 0;
      const t0 = Date.now();
      for (let i = 0; i < vueltas; i++) {
        const p = Nono.crear(juego, nivel, Rng.semillaAleatoria() + ':' + i, 20000);
        const problema = validar(p, juego);
        if (problema) {
          malos++;
          detalle = problema;
        } else if (p.reveladas === 0) limpios++;
      }
      const ms = Math.round((Date.now() - t0) / vueltas);
      check(`${juego}/${nivel}: ${vueltas} validos (${ms} ms c/u)`, malos === 0, detalle);
      check(`${juego}/${nivel}: salen sin celdas destapadas`, limpios === vueltas, `${limpios}/${vueltas}`);
    }
  }
}

seccion('Tamanos del nonograma');
{
  // Los de las apps de nonogramas: hasta 10, 15, 20 y 25 por nivel.
  const topes = { facil: 10, medio: 15, dificil: 20, experto: 25 };
  const suelos = { facil: 5, medio: 11, dificil: 14, experto: 17 };
  for (const nivel of Object.keys(topes)) {
    let fuera = '';
    for (let i = 0; i < 4; i++) {
      const p = Nono.crear('nonograma', nivel, 'tam' + nivel + i, 20000);
      const mayor = Math.max(p.ancho, p.alto);
      if (mayor > topes[nivel] || mayor < suelos[nivel]) fuera = `${p.ancho}x${p.alto}`;
    }
    check(`${nivel}: el lado mayor va de ${suelos[nivel]} a ${topes[nivel]}`, !fuera, fuera);
  }
}

seccion('Picross 3D: pistas tapadas');
{
  /* Como en el original, no se ensenan todas las pistas. Con todas a la
     vista el bloque se llenaba de ceros, que se resuelven sin pensar. */
  let cerosAntes = 0;
  let cerosAhora = 0;
  let sinTapar = 0;
  let rotos = 0;
  for (let i = 0; i < 8; i++) {
    const p = Nono.crear('picross3d', i % 2 ? 'experto' : 'medio', 'tapa' + i, 20000);
    if (!p.ocultas) sinTapar++;
    cerosAhora += p.def.pistas.filter((q) => q.n === 0).length;
    // Las de antes salen de la figura: todas las lineas de la caja.
    const todas = Nono.montar(p.solucion, Nono.lineasDe3D(p.caja), 3, p.caja);
    cerosAntes += todas.pistas.filter((q) => q.n === 0).length;
    // Lo que queda a la vista sigue bastando para resolverlo.
    const r = Motor.resolverLogico(p.def, p.dadas, 3);
    if (!r.resuelto && !p.necesitaSuponer) rotos++;
    if (Motor.contar(p.def, p.dadas, 2) !== 1) rotos++;
  }
  check('todos tapan alguna pista', sinTapar === 0, String(sinTapar));
  check('quedan menos de la mitad de los ceros', cerosAhora * 2 < cerosAntes, `${cerosAhora} de ${cerosAntes}`);
  check('con las pistas que quedan sigue habiendo una sola solucion, sin adivinar', rotos === 0, String(rotos));
}

seccion('Con el reloj en contra');
{
  let malos = 0;
  let detalle = '';
  for (const ms of [0, 1]) {
    for (const juego of ['nonograma', 'picross3d']) {
      for (const nivel of NIVELES) {
        const p = Nono.crear(juego, nivel, `reloj:${ms}:${juego}:${nivel}`, ms);
        const problema = validar(p, juego);
        if (problema) {
          malos++;
          detalle = `${juego}/${nivel} con ${ms}ms: ${problema}`;
        }
      }
    }
  }
  check('con 0 y 1 ms sigue saliendo figura valida', malos === 0, detalle);
}

seccion('Infinitas y repetibles');
{
  // Las figuras generadas no se repiten jamas: ahi vive la variedad sin fin.
  // Los dibujos de la biblioteca si se repiten, porque son un numero fijo, y
  // eso es a proposito: terminar y ver una fresa vale la repeticion.
  const vistas = new Set();
  let repesGeneradas = 0;
  let conDibujo = 0;
  let generadas = 0;
  for (let i = 0; i < (duro ? 120 : 40); i++) {
    const p = Nono.crear('nonograma', 'medio', Rng.semillaAleatoria() + ':' + i, 20000);
    if (p.nombre) {
      conDibujo++;
      continue;
    }
    generadas++;
    const clave = Array.prototype.join.call(p.solucion, '');
    if (vistas.has(clave)) repesGeneradas++;
    vistas.add(clave);
  }
  check('las figuras generadas nunca se repiten', repesGeneradas === 0, String(repesGeneradas));
  check('y salen las dos clases', conDibujo > 0 && generadas > 0,
    `${conDibujo} de biblioteca, ${generadas} generadas`);

  // Tambien en facil: los dibujos pequenos se repiten, las generadas no.
  const chicas = new Set();
  let chicasGeneradas = 0;
  let chicasRepes = 0;
  // Nueve de cada diez son dibujos: hacen falta bastantes vueltas para ver
  // generadas. Con 30 salia ninguna una vez de cada doce.
  for (let i = 0; i < 80; i++) {
    const p = Nono.crear('nonograma', 'facil', Rng.semillaAleatoria() + ':f' + i, 20000);
    if (p.nombre) continue;
    chicasGeneradas++;
    const clave = Array.prototype.join.call(p.solucion, '');
    if (chicas.has(clave)) chicasRepes++;
    chicas.add(clave);
  }
  // En 5x5 el espacio de figuras validas e interesantes es pequeno de verdad,
  // asi que alguna coincidencia es esperable y no es un defecto. Lo que no
  // puede pasar es que se repitan a menudo.
  check('en facil casi todas las generadas son distintas',
    chicasGeneradas === 0 || chicasRepes / chicasGeneradas <= 0.15,
    `${chicasRepes} repes de ${chicasGeneradas}`);
  check('y en facil hay figuras generadas', chicasGeneradas > 0, String(chicasGeneradas));

  const a = Nono.crear('picross3d', 'medio', 'misma', 20000);
  const b = Nono.crear('picross3d', 'medio', 'misma', 20000);
  check('la misma semilla da la misma figura',
    Array.prototype.join.call(a.solucion, '') === Array.prototype.join.call(b.solucion, ''));
}

seccion('Las figuras tienen forma');
{
  // Un ladrillo macizo cumple las reglas pero no da juego: no debe salir.
  // El filtro de "ladrillo" es para las figuras generadas. Un dibujo de la
  // biblioteca puede ser una naranja, que es un circulo macizo, y esta bien.
  let aburridas = 0;
  let miradas = 0;
  for (let i = 0; i < 20; i++) {
    const p = Nono.crear('nonograma', 'medio', 'forma' + i, 20000);
    if (p.nombre) continue;
    miradas++;
    let trozos = 0;
    for (const pista of p.def.pistas) trozos += (pista.runs || []).length;
    if (trozos < p.lado * 2) aburridas++;
  }
  check('ninguna figura generada es un ladrillo', aburridas === 0, String(aburridas));
  check('se miraron figuras generadas de verdad', miradas > 0, String(miradas));

  // Lo mismo en 3D: se exige a las figuras GENERADAS, no a los modelos de
  // la biblioteca. Un modelo puede ser macizo por todas partes, igual que
  // una naranja en 2D, y sigue estando bien.
  let sinCirculo = 0;
  let generadas3D = 0;
  for (let i = 0; i < 12; i++) {
    const p = Nono.crear('picross3d', 'medio', 'circ' + i, 20000);
    if (p.nombre) continue;
    // Con un eje fino (una caja de 7x7x2, por ejemplo) un trozo partido no
    // cabe, igual que no cabia en el cubo de lado 3. Ahi no se exige.
    if (Math.min(p.caja.x, p.caja.y, p.caja.z) < 4) continue;
    generadas3D++;
    if (!p.def.pistas.some((x) => x.grupos >= 2)) sinCirculo++;
  }
  check('las figuras 3D generadas traen alguna pista con circulo', sinCirculo === 0,
    String(sinCirculo));
  check('se miraron figuras 3D generadas', generadas3D > 0, String(generadas3D));

  // Las cajas ya no son cubos: ejes independientes, como en el juego real.
  const vistas = new Set();
  let noCubica = 0;
  for (let i = 0; i < 24; i++) {
    const p = Nono.crear('picross3d', 'dificil', 'caja' + i, 20000);
    const c = p.caja;
    vistas.add(`${c.x}x${c.y}x${c.z}`);
    if (!(c.x === c.y && c.y === c.z)) noCubica++;
    if (Math.max(c.x, c.y, c.z) > 10) check('ningun eje pasa de 10', false, `${c.x}x${c.y}x${c.z}`);
  }
  check('salen cajas de varias formas', vistas.size >= 4, [...vistas].join(' '));
  check('la mayoria no son cubos', noCubica >= 12, String(noCubica));
}

// ------------------------------------------------------------- interfaz ---

seccion('Interfaz: nonograma 2D');
{
  const { window, doc } = await abrirPagina(root, 'juegos/picross.html',
    '?juego=nonograma&nivel=facil', () => estado.fallos++);
  await esperar(() => doc.querySelector('.nono .celda'), 40000);

  check('pinta la rejilla', !!doc.querySelector('.nono'));
  /* La rejilla ya no es siempre cuadrada: cada dibujo se recorta a su caja,
     y en facil mide de 7 a 10 por lado, a veces rectangular. Se sacan ancho y
     alto de lo que hay en pantalla: celdas = ancho x alto, y una caja de
     pista por fila y otra por columna, asi que pistas = ancho + alto. */
  const nCeldas = doc.querySelectorAll('.nono .celda').length;
  const nPistas = doc.querySelectorAll('.nono .pista').length;
  const raiz = Math.sqrt(nPistas * nPistas - 4 * nCeldas);
  const lados = [(nPistas + raiz) / 2, (nPistas - raiz) / 2];
  check('las celdas forman un rectangulo con una pista por linea',
    lados.every((l) => Number.isInteger(l)), `${nCeldas} celdas, ${nPistas} pistas`);
  check('en facil mide de 5 a 10 por lado', lados.every((l) => l >= 5 && l <= 10), lados.join('x'));
  check('ofrece los dos modos', doc.querySelectorAll('.modo-pintar button').length === 2);
  check('el modo llenar viene activo',
    doc.querySelectorAll('.modo-pintar button')[0].getAttribute('aria-pressed') === 'true');
  check('hay cuatro acciones', doc.querySelectorAll('.acciones .boton').length === 4);
  check('no muestra el selector de capas', doc.querySelector('.capas-caja').classList.contains('oculto'));

  // Llenar una celda y vaciarla.
  const celdas = [...doc.querySelectorAll('.nono .celda')];
  const ev = (t) => new window.PointerEvent(t, { bubbles: true, clientX: 1, clientY: 1 });
  celdas[0].dispatchEvent(ev('pointerdown'));
  check('un toque llena la celda', celdas[0].classList.contains('llena'));
  celdas[0].dispatchEvent(ev('pointerdown'));
  check('otro toque la vacia', !celdas[0].classList.contains('llena'));

  // Modo marcar.
  doc.querySelectorAll('.modo-pintar button')[1].click();
  celdas[1].dispatchEvent(ev('pointerdown'));
  check('en modo marcar pone la cruz', celdas[1].classList.contains('marcada'));
  check('y no la llena', !celdas[1].classList.contains('llena'));

  // Deshacer.
  doc.querySelectorAll('.acciones .boton')[0].click();
  check('deshacer quita la cruz', !celdas[1].classList.contains('marcada'));

  // Resolver entero: se reconstruye la figura con el motor de la propia
  // pagina, a partir de las pistas que se ven, y se rellena tocando celdas.
  doc.querySelectorAll('.acciones .boton')[3].click();
  const panelVaciar = doc.querySelector('.panel');
  if (panelVaciar) [...panelVaciar.querySelectorAll('.botonera .boton')][0].click();
  doc.querySelectorAll('.modo-pintar button')[0].click();

  const pistas = [...doc.querySelectorAll('.nono .pista')]
    .map((c) => (c._pista ? c._pista : null))
    .filter(Boolean);
  check('las cajas de pista llevan su dato', pistas.length === nPistas, `${pistas.length} de ${nPistas}`);

  const defPag = {
    total: nCeldas, valores: [0, 1], grupos: [],
    pistas: pistas.map((x) => ({ celdas: x.celdas, runs: x.runs })),
  };
  window.Motor.preparar(defPag);
  const figura = window.Motor.resolver(defPag, new window.Int8Array(nCeldas).fill(-1));
  check('la figura se deduce solo de las pistas visibles', !!figura);

  for (let i = 0; i < nCeldas; i++) {
    if (figura[i] !== 1) continue;
    const b = [...doc.querySelectorAll('.nono .celda')].find(
      (c) => Number(c.getAttribute('data-i')) === i
    );
    if (b && !b.classList.contains('llena')) b.dispatchEvent(ev('pointerdown'));
  }

  const panel = doc.querySelector('.panel');
  check('al completar la figura avisa', !!panel && /Resuelto/.test(panel.querySelector('h2').textContent));
  check('lo anota en el historial', window.Neuro.historial('nonograma').length > 0);
  check('borra la partida a medias', !window.Neuro.leerPartida('nonograma'));

  window.close();
}

seccion('Interfaz: picross 3D');
{
  const { window, doc } = await abrirPagina(root, 'juegos/picross.html',
    '?juego=picross3d&nivel=facil', () => estado.fallos++);
  await esperar(() => doc.querySelector('.nono.cubo .celda'), 40000);

  check('pinta la capa como rejilla plana', !!doc.querySelector('.nono.cubo'));
  // Ya no es un cubo de lado 3. La capa es un rectangulo, y lo que tiene que
  // cuadrar es que el numero de celdas sea el de una capa de esa caja.
  const celdasCapa = () => doc.querySelectorAll('.nono .celda').length;
  // Las cajas pueden tener un eje fino (relieves de 2 de grosor), asi que
  // una capa de facil puede ser de 4x2. Lo que no puede ser es la capa de
  // 3x3 del cubo viejo, ni algo mayor que 8x8.
  check('la capa trae bastantes celdas', celdasCapa() >= 8 && celdasCapa() <= 64, String(celdasCapa()));
  check('muestra el selector de capas', !doc.querySelector('.capas-caja').classList.contains('oculto'));
  check('ofrece los tres ejes', doc.querySelectorAll('.capas-caja .segmentos button').length === 3);
  const donde = () => doc.querySelector('.capas-caja .donde').textContent;
  check('dice en que capa va', /^1 \/ \d+$/.test(donde()), donde());
  check('hay vista isometrica', !!doc.querySelector('svg.iso'));
  check('la isometrica dibuja cubos', doc.querySelectorAll('svg.iso g').length > 0,
    String(doc.querySelectorAll('svg.iso g').length));
  // Una linea con la pista tapada lleva la cara en blanco, como en el
  // original. Las demas llevan su numero.
  const numeros = [...doc.querySelectorAll('.nono .celda .numero')].map((n) => n.textContent);
  check('cada celda lleva su numero de fondo, o nada si esa pista va tapada',
    numeros.every((t) => t === '' || /^\d+$/.test(t)) && numeros.some((t) => t !== ''),
    numeros.join(','));
  check('el modo romper viene primero',
    doc.querySelectorAll('.modo-pintar button')[0].textContent.includes('Romper'));

  // Cambiar de capa.
  const antes = [...doc.querySelectorAll('.nono .celda')].map((c) => c.getAttribute('data-i')).join(',');
  doc.querySelectorAll('.capas-caja button')[doc.querySelectorAll('.capas-caja button').length - 1].click();
  const despues = [...doc.querySelectorAll('.nono .celda')].map((c) => c.getAttribute('data-i')).join(',');
  check('pasar de capa cambia las celdas', antes !== despues);
  check('la capa siguiente tiene el mismo tamano',
    doc.querySelectorAll('.nono .celda').length === antes.split(',').length);

  // Cambiar de eje.
  doc.querySelectorAll('.capas-caja .segmentos button')[1].click();
  await esperar(() => doc.querySelector('.nono.cubo .celda'), 10000);
  check('cambiar de eje vuelve a la capa 1', /^1 \/ \d+$/.test(donde()), donde());
  check('y sigue siendo una rejilla plana', celdasCapa() >= 8 && celdasCapa() <= 64, String(celdasCapa()));

  // Romper un cubo lo quita de la vista isometrica.
  const cubosAntes = doc.querySelectorAll('svg.iso g').length;
  const ev = (t) => new window.PointerEvent(t, { bubbles: true, clientX: 1, clientY: 1 });
  const libre = [...doc.querySelectorAll('.nono .celda')].find((c) => !c.classList.contains('dada'));
  libre.dispatchEvent(ev('pointerdown'));
  check('romper marca la celda', libre.classList.contains('rota'));
  check('y desaparece de la vista isometrica',
    doc.querySelectorAll('svg.iso g').length === cubosAntes - 1,
    `${cubosAntes} -> ${doc.querySelectorAll('svg.iso g').length}`);

  // --- girar la vista ---
  const mandos = [...doc.querySelectorAll('.iso-mandos .iso-boton')];
  check('la vista tiene mandos de giro', mandos.length === 3, String(mandos.length));

  const puntos = () =>
    [...doc.querySelectorAll('svg.iso g polygon')].map((x) => x.getAttribute('points')).join('|');
  const tableroAhora = () =>
    [...doc.querySelectorAll('.nono .celda')]
      .map((c) => c.className + ':' + c.textContent)
      .join('|');

  const antesGiro = puntos();
  const tableroAntes = tableroAhora();
  mandos[2].click();
  check('girar cambia el dibujo', puntos() !== antesGiro);
  check('pero no toca el tablero', tableroAhora() === tableroAntes);
  check('ni cambia la capa', /^\d+ \/ \d+$/.test(doc.querySelector('.capas-caja .donde').textContent),
    doc.querySelector('.capas-caja .donde').textContent);

  // Cuatro giros vuelven al punto de partida.
  mandos[2].click();
  mandos[2].click();
  mandos[2].click();
  check('cuatro cuartos de vuelta vuelven al principio', puntos() === antesGiro);

  // Girar al reves tambien.
  mandos[0].click();
  check('se gira en los dos sentidos', puntos() !== antesGiro);
  mandos[2].click();

  // --- el visor a pantalla completa ---
  mandos[1].click();
  const visor = doc.querySelector('.visor');
  check('se abre el visor', !!visor);
  check('el visor dibuja la figura en grande', !!doc.querySelector('.visor svg.iso.grande'));
  check('el visor tiene mandos propios', doc.querySelectorAll('.visor-mandos .boton').length === 3);
  check('el visor avisa de que ahi solo se mira',
    /solo se mira/.test(visor.textContent));

  const grandesAntes = doc.querySelectorAll('.visor svg.iso.grande g').length;
  check('el visor muestra los cubos en pie', grandesAntes > 0, String(grandesAntes));
  doc.querySelectorAll('.visor-mandos .boton')[1].click();
  check('dar la vuelta no pierde cubos',
    doc.querySelectorAll('.visor svg.iso.grande g').length === grandesAntes);
  const tableroConVisor = tableroAhora();
  check('el visor no toca el tablero', tableroConVisor === tableroAhora());

  [...doc.querySelectorAll('.visor .boton')].pop().click();
  check('el visor se cierra', !doc.querySelector('.visor'));

  window.close();
}

seccion('El solido en three.js');
{
  const js = read('assets/js/nono-3d.js');
  check('comprueba WebGL antes de nada', /function hayWebGL/.test(js));
  check('si no hay, devuelve null', /if \(!hayWebGL\(\)\) return null;/.test(js));
  check('camara ortografica, no perspectiva',
    /OrthographicCamera/.test(js) && !/PerspectiveCamera/.test(js));
  check('se gira arrastrando', /pointermove/.test(js) && /girar\(/.test(js));
  check('girar no escribe en el tablero', !/est\.celdas\[[^\]]+\]\s*=/.test(js));
  check('se puede enderezar si uno se pierde', /function enderezar/.test(js));
  check('resalta la capa en la que trabajas', /resaltadas/.test(js));

  const ui = read('assets/js/nono-ui.js');
  check('la interfaz cae al SVG si no hay WebGL', /refs.solido = window.Nono3D \? Nono3D.crear/.test(ui));
  check('y el SVG sigue existiendo como respaldo', /dibujarIso\(refs.iso, 100\)/.test(ui));

  const html = read('juegos/picross.html');
  check('three.js sale del repositorio, no de un CDN',
    /assets\/vendor\/three\.min\.js/.test(html) && !/cdn|unpkg|jsdelivr/i.test(html));
}

seccion('Las figuras son dibujos, no manchas');
{
  const vistos = new Set();
  let conNombre = 0;
  for (let i = 0; i < 8; i++) {
    const p = Nono.crear('nonograma', 'medio', 'fig' + i, 20000);
    if (p.nombre) {
      conNombre++;
      vistos.add(p.nombre);
    }
    // Y la silueta tiene que cuadrar con el dibujo del que salio.
    if (p.idFigura) {
      // Los dibujos salen de tres bibliotecas: las figuras, los pixeles del
      // nonograma y las laminas de Hormigas en silueta (id "gato-12").
      const laminas = JSON.parse(read('data/laminas.json')).laminas.flatMap((l) =>
        Object.entries(l.nono || {}).map(([lado, filas]) => ({ id: `${l.id}-${lado}`, filas })));
      const fuente = [
        ...JSON.parse(read('data/figuras.json')).cuadros,
        ...JSON.parse(read('data/pixeles.json')).dibujos,
        ...laminas,
      ].find((c) => c.id === p.idFigura);
      check('la silueta cuadra con su dibujo (' + p.nombre + ')', !!fuente);
      if (fuente) {
        let pintados = 0;
        for (const fila of fuente.filas) for (const ch of fila) if (ch !== '.') pintados++;
        let llenas = 0;
        for (let k = 0; k < p.solucion.length; k++) if (p.solucion[k] === 1) llenas++;
        check('con las mismas celdas llenas', llenas === pintados, `${llenas} vs ${pintados}`);
      }
      break;
    }
  }
  for (const n of [2, 3, 4]) {
    const deLaminas = Nono.siluetas(n).filter((d) => /-\d+$/.test(d.id) && !/grande/.test(d.id));
    check(`nivel ${n}: las laminas de Hormigas tambien salen, en silueta`, deLaminas.length >= 8,
      String(deLaminas.length));
  }
  check('en medio salen dibujos con nombre', conNombre > 0, String(conNombre));
  check('y no siempre el mismo', vistos.size > 1 || conNombre < 2, String(vistos.size));
}

seccion('Ergonomia');
{
  const css = readFileSync(join(root, 'assets/css/nono.css'), 'utf-8');
  // El tamano de celda ya no sale de un calculo con vw: se mide el hueco
  // real. Que ademas quepa lo comprueba tools/test_layout.mjs en Chrome.
  const uiNono = readFileSync(join(root, 'assets/js/nono-ui.js'), 'utf-8');
  check('la celda se mide contra el hueco real, no con vw',
    /clientWidth/.test(uiNono) && /clientHeight/.test(uiNono));
  check('y se recalcula al girar el telefono', /alRedimensionar/.test(uiNono));
  const modo = css.match(/\.modo-pintar button \{[^}]*min-height:\s*(\d+)px/s);
  check('los botones de modo son grandes', modo && Number(modo[1]) >= 48, modo ? modo[1] : 'sin regla');
  const capas = css.match(/\.capas button \{[^}]*min-height:\s*var\(--tap\)/s);
  check('los botones de capa usan el tamano tactil', !!capas);
  check('girar es solo mirar, nunca jugar',
    /solo se mira/.test(readFileSync(join(root, 'assets/js/nono-ui.js'), 'utf-8')));
  check('la capa usa celdas de tamano fijo', /--celda/.test(css));
}

fin();
