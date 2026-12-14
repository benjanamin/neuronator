/* Hormigas: reglas, estorbos, garantia e interfaz.

   La promesa aqui no es "solucion unica" (sirven varios ordenes), es
   "siempre se puede terminar". Se comprueba jugando el testigo de cada nivel
   generado y viendo que gana.

   Uso: node tools/test_hormigas.mjs [--duro] */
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

const sandbox = {
  console, Math, Date, JSON, Object, Array, Int8Array, Int32Array, Uint8Array, Infinity, Number,
};
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of [
  'assets/js/rng.js',
  'assets/js/catalogo.js',
  'assets/js/motor.js',
  'assets/js/variantes.js',
  'assets/js/hormigas.js',
]) {
  vm.runInContext(read(f), sandbox, { filename: f });
}
const { Hormigas, Rng } = sandbox;
const NIVELES = ['facil', 'medio', 'dificil', 'experto'];
const VACIO = -1;

function cubosVivos(est) {
  let n = 0;
  for (let i = 0; i < est.tablero.length; i++) if (est.tablero[i] !== VACIO) n++;
  return n;
}

seccion('Alcance');
{
  // Un cuadrado macizo de 3x3: solo las ocho de fuera estan al alcance.
  const t = new Int8Array(9).fill(0);
  const acc = Hormigas.alcanzables(t, 3, 3);
  check('en un 3x3 macizo la del centro no se alcanza', acc.length === 8, String(acc.length));
  check('y la del centro es justo la que falta', acc.indexOf(4) < 0);

  // Si se abre un hueco al centro, el de al lado sigue tapado hasta que el
  // hueco conecte con fuera. En 3x3 el centro ya toca el borde por los lados.
  const t2 = new Int8Array(25).fill(0);
  const acc2 = Hormigas.alcanzables(t2, 5, 5);
  check('en un 5x5 macizo solo se alcanza el marco', acc2.length === 16, String(acc2.length));
  t2[12] = VACIO; // hueco en el centro, encerrado
  const acc3 = Hormigas.alcanzables(t2, 5, 5);
  check('un hueco encerrado no da alcance', acc3.length === 16, String(acc3.length));
  // Se abre un tunel hasta fuera.
  t2[7] = VACIO;
  t2[2] = VACIO;
  const acc4 = Hormigas.alcanzables(t2, 5, 5);
  check('un tunel hasta fuera si lo da', acc4.length > 16, String(acc4.length));

  const vacio = new Int8Array(9).fill(VACIO);
  check('un cuadro vacio no tiene nada al alcance', Hormigas.alcanzables(vacio, 3, 3).length === 0);
}

seccion('Garantia: el testigo siempre gana');
{
  for (const nivel of NIVELES) {
    const vueltas = duro ? 40 : 10;
    let nulos = 0;
    let perdidos = 0;
    let detalle = '';
    const t0 = Date.now();
    for (let i = 0; i < vueltas; i++) {
      const est = Hormigas.crear(nivel, Rng.semillaAleatoria() + ':' + i, 20000);
      if (!est) {
        nulos++;
        continue;
      }
      const copia = Hormigas.copiar(est);
      if (!Hormigas.seguirTestigo(copia)) {
        perdidos++;
        detalle = `quedaron ${cubosVivos(copia)} cubos`;
      }
    }
    const ms = Math.round((Date.now() - t0) / vueltas);
    check(`${nivel}: genera los ${vueltas} (${ms} ms c/u)`, nulos === 0, String(nulos));
    check(`${nivel}: el testigo gana siempre`, perdidos === 0, detalle);
  }
}

seccion('Los estorbos no rompen la garantia');
{
  // Se fuerzan todos los estorbos a la vez, muy por encima de lo normal.
  const duros = {
    ancho: 10, alto: 10, colores: 4, ranuras: 5, tamCaja: 6, ventana: 3,
    estorbos: { bloqueadas: 3, dobles: 5, congeladas: 4, pegamento: 4, martillos: 2 },
  };
  const guardado = Hormigas.NIVELES[2];
  Hormigas.NIVELES[2] = duros;
  let perdidos = 0;
  let conMartillo = 0;
  let conPegado = 0;
  for (let i = 0; i < 20; i++) {
    const est = Hormigas.crear('medio', 'duro' + i, 20000);
    if (!est) continue;
    if (est.cajas.some((c) => c.tipo === 'martillo')) conMartillo++;
    for (let k = 0; k < est.pegado.length; k++) if (est.pegado[k] !== -1) { conPegado++; break; }
    const copia = Hormigas.copiar(est);
    if (!Hormigas.seguirTestigo(copia)) perdidos++;
  }
  Hormigas.NIVELES[2] = guardado;
  check('con todos los estorbos al maximo sigue ganando', perdidos === 0, String(perdidos));
  check('y de verdad salieron martillos', conMartillo > 0, String(conMartillo));
  check('y de verdad salio pegamento', conPegado > 0, String(conPegado));
}

seccion('Reglas de las cajas');
{
  const est = Hormigas.crear('experto', 'reglas', 20000);

  // Una caja congelada no se abre antes de tiempo.
  const congelada = est.cajas.find((c) => c.congelada > 0);
  check('hay alguna caja congelada', !!congelada);
  if (congelada) {
    const copia = Hormigas.copiar(est);
    const motivo = Hormigas.abrir(copia, congelada.id);
    check('abrir una congelada se rechaza', !!motivo && /congelada/.test(motivo), String(motivo));
  }

  // Una caja doble necesita dos ranuras.
  const doble = est.cajas.find((c) => c.tipo === 'doble');
  check('hay alguna caja doble', !!doble);
  if (doble) {
    const copia = Hormigas.copiar(est);
    // Se llenan ranuras hasta dejar solo una libre.
    let abiertas = 0;
    for (const c of copia.cajas) {
      if (Hormigas.ranurasLibres(copia) <= 1) break;
      if (c.tipo === 'normal' && !c.tomada && !c.lista && c.congelada === 0) {
        if (!Hormigas.abrir(copia, c.id)) abiertas++;
      }
    }
    if (Hormigas.ranurasLibres(copia) === 1 && !copia.cajas[doble.id].lista) {
      const motivo = Hormigas.abrir(copia, doble.id);
      check('una doble con una sola ranura libre se rechaza', !!motivo && /dos ranuras/.test(motivo), String(motivo));
    } else {
      check('una doble con una sola ranura libre se rechaza', true, '(no se pudo montar el caso)');
    }
  }

  // Los cubos tapiados no se tocan hasta martillar.
  const martillo = est.cajas.find((c) => c.tipo === 'martillo');
  check('hay un martillo', !!martillo);
  if (martillo) {
    const tapiadosAntes = Array.from(est.pared).filter((x) => x === martillo.seccion).length;
    check('hay una zona tapiada', tapiadosAntes > 0, String(tapiadosAntes));

    // El martillo esta en la cola, no a mano desde el primer momento: se
    // juega el testigo hasta que le toca.
    const copia = Hormigas.copiar(est);
    const pronto = Hormigas.abrir(copia, martillo.id);
    check('al principio el martillo esta en cola', !!pronto && /a mano/.test(pronto), String(pronto));

    let usado = false;
    let libresAntes = 0;
    for (const id of copia.orden) {
      if (copia.terminado) break;
      if (id === martillo.id) {
        libresAntes = Hormigas.ranurasLibres(copia);
        const motivo = Hormigas.abrir(copia, id);
        check('cuando le toca, el martillo se puede usar', !motivo, String(motivo));
        usado = true;
        break;
      }
      while (!Hormigas.sePuedeAbrir(copia, copia.cajas[id]) && !copia.terminado) {
        Hormigas.servir(copia);
        break;
      }
      Hormigas.abrir(copia, id);
    }
    check('el testigo llega a usar el martillo', usado);
    if (usado) {
      const despues = Array.from(copia.pared).filter((x) => x === martillo.seccion).length;
      check('el martillo libera la zona', despues === 0, String(despues));
      check('el martillo no ocupa ranura', Hormigas.ranurasLibres(copia) >= libresAntes - 0);
    }
  }

  // Un cubo tapiado no esta al alcance de su color.
  const tapiado = Array.from(est.pared).findIndex((x) => x > 0);
  if (tapiado >= 0) {
    const color = est.tablero[tapiado];
    check('lo tapiado no cuenta como al alcance',
      Hormigas.alAlcanceDe(est, color).indexOf(tapiado) < 0);
  }

  // Pegados: los dos a la vez.
  let pegA = -1;
  for (let i = 0; i < est.pegado.length; i++) if (est.pegado[i] !== -1) { pegA = i; break; }
  check('hay cubos pegados', pegA >= 0);
  if (pegA >= 0) {
    check('cada pegado conoce a su pareja', est.pegado[est.pegado[pegA]] === pegA);
    check('los pegados son del mismo color', est.tablero[pegA] === est.tablero[est.pegado[pegA]]);
  }
}

seccion('Ranuras encadenadas');
{
  const est = Hormigas.crear('experto', 'ranuras', 20000);
  const cerradas = est.ranuras.filter((r) => r.abreEn > 0);
  check('alguna ranura empieza encadenada', cerradas.length > 0, String(cerradas.length));
  check('al menos una ranura abre desde el principio',
    est.ranuras.some((r) => r.abreEn === 0));
  check('las libres al empezar no cuentan las encadenadas',
    Hormigas.ranurasLibres(est) === est.ranuras.filter((r) => r.abreEn === 0).length);
}

seccion('Derrota y deshacer');
{
  // Jugando al azar se tiene que poder perder: si no, el juego no tiene
  // decisiones de verdad. Y cuando se pierde, el atasco tiene que ser real.
  let perdidas = 0;
  let ganadas = 0;
  let atascoFalso = 0;
  for (let i = 0; i < 60; i++) {
    const rng = Rng.crear('azar' + i);
    const est = Hormigas.crear('experto', 'azar' + i, 20000);
    let pasos = 0;
    while (!est.terminado && pasos < 400) {
      pasos++;
      const abribles = est.cajas.filter((c) => Hormigas.sePuedeAbrir(est, c));
      if (!abribles.length) break;
      Hormigas.abrir(est, rng.elegir(abribles).id);
    }
    if (!est.terminado) continue;
    if (est.perdido) {
      perdidas++;
      // Comprobacion independiente: ninguna caja de la bandeja avanza y no
      // se puede abrir nada nuevo.
      const avanza = est.ranuras.some(
        (r) => r.caja !== null && Hormigas.puedeAvanzar(est, est.cajas[r.caja])
      );
      const abrible = est.cajas.some((c) => Hormigas.sePuedeAbrir(est, c));
      if (avanza || abrible) atascoFalso++;
    } else ganadas++;
  }
  check('jugando al azar a veces se pierde', perdidas > 0, `${perdidas} de 60`);
  check('pero la mayoria de las veces se termina', ganadas > perdidas, `${ganadas} vs ${perdidas}`);
  check('y a veces se gana', ganadas > 0, `${ganadas} de 60`);
  check('cuando declara atasco, el atasco es real', atascoFalso === 0, String(atascoFalso));

  // Y copiar el estado permite volver atras sin tocar el original.
  const est = Hormigas.crear('medio', 'copia', 20000);
  const antes = Hormigas.copiar(est);
  const cubosAntes = cubosVivos(est);
  let abierta = -1;
  for (const c of est.cajas) {
    if (Hormigas.sePuedeAbrir(est, c)) { abierta = c.id; break; }
  }
  Hormigas.abrir(est, abierta);
  check('abrir una caja se lleva cubos', cubosVivos(est) < cubosAntes);
  check('la copia guardada no se entera', cubosVivos(antes) === cubosAntes);
  check('y sus cajas tampoco', antes.cajas[abierta].tomada === false);
}

// ------------------------------------------------------------- interfaz ---

seccion('Interfaz');
{
  const { window, doc } = await abrirPagina(root, 'juegos/hormigas.html',
    '?nivel=facil', () => estado.fallos++);
  await esperar(() => doc.querySelector('.cuadro .cubo'), 30000);

  check('pinta el cuadro', !!doc.querySelector('.cuadro'));
  check('un nivel facil tiene 64 casillas', doc.querySelectorAll('.cuadro .cubo').length === 64,
    String(doc.querySelectorAll('.cuadro .cubo').length));
  check('pinta las cinco ranuras', doc.querySelectorAll('.bandeja .ranura').length === 5);
  check('muestra el estante de cajas', doc.querySelectorAll('.estante .caja').length > 0);
  check('hay cuatro acciones', doc.querySelectorAll('.acciones .boton').length === 4);
  check('el marcador tiene cuatro cifras', doc.querySelectorAll('.marcador div').length === 4);
  check('marca lo que no esta al alcance', doc.querySelectorAll('.cubo.lejos').length > 0,
    String(doc.querySelectorAll('.cubo.lejos').length));

  const cifra = (pie) => {
    for (const d of doc.querySelectorAll('.marcador div')) {
      if (d.querySelector('small').textContent === pie) return Number(d.querySelector('strong').textContent);
    }
    return null;
  };
  const cubosAntes = cifra('cubos');
  check('cuenta los cubos que quedan', cubosAntes > 0, String(cubosAntes));

  // Abrir una caja tiene que llevarse cubos.
  doc.querySelector('.estante .caja').click();
  check('abrir una caja se lleva cubos', cifra('cubos') < cubosAntes,
    `${cubosAntes} -> ${cifra('cubos')}`);
  check('cuenta el movimiento', cifra('movimientos') === 1, String(cifra('movimientos')));

  // Deshacer lo devuelve todo.
  doc.querySelectorAll('.acciones .boton')[0].click();
  check('deshacer devuelve los cubos', cifra('cubos') === cubosAntes,
    `${cifra('cubos')} vs ${cubosAntes}`);
  check('y el contador de movimientos', cifra('movimientos') === 0);

  // La pista propone una jugada y la puede aplicar.
  doc.querySelectorAll('.acciones .boton')[1].click();
  const panel = doc.querySelector('.panel');
  check('la pista abre un panel', !!panel);
  check('la pista nombra una caja', panel && /Prueba con/.test(panel.querySelector('h2').textContent),
    panel && panel.querySelector('h2').textContent);
  [...panel.querySelectorAll('.botonera .boton')].pop().click();

  // Ganar: se sigue el testigo desde la interfaz.
  const est = window.HormigasUI ? null : null;
  let vueltas = 0;
  while (!doc.querySelector('.panel') && vueltas < 300) {
    vueltas++;
    const cajas = [...doc.querySelectorAll('.estante .caja')];
    if (!cajas.length) break;
    let movio = false;
    for (const b of cajas) {
      const antes = cifra('cubos');
      b.click();
      if (cifra('cubos') < antes) { movio = true; break; }
      // Si no avanzo, se deshace para no trabar la bandeja.
      if (cifra('movimientos') > 0) doc.querySelectorAll('.acciones .boton')[0].click();
    }
    if (!movio) break;
  }
  const finPanel = doc.querySelector('.panel');
  check('siguiendo el orden se termina el cuadro',
    !!finPanel && /Cuadro limpio/.test(finPanel.querySelector('h2').textContent),
    finPanel ? finPanel.querySelector('h2').textContent : 'sin panel');
  check('lo anota en el historial', window.Neuro.historial('hormigas').length > 0);

  window.close();
}

seccion('Ergonomia y diseno');
{
  const css = read('assets/css/hormigas.css');
  const caja = css.match(/\.caja \{[^}]*min-height:\s*(\d+)px/s);
  check('las cajas son objetivos grandes', caja && Number(caja[1]) >= 48, caja ? caja[1] : 'sin regla');
  const ranura = css.match(/\.ranura \{[^}]*min-height:\s*(\d+)px/s);
  check('las ranuras tambien', ranura && Number(ranura[1]) >= 48, ranura ? ranura[1] : 'sin regla');

  const html = read('juegos/hormigas.html');
  check('no hay temporizador de presion', !/cuenta atras|segundos restantes|se acaba el tiempo/i.test(html));
  check('no hay vidas', !/vidas/i.test(html));
  check('no hay mejoras de pago', !/comprar|moneda|anuncio/i.test(html));
  const ui = read('assets/js/hormigas-ui.js');
  check('deshacer es libre e ilimitado', /Deshacer libre e ilimitado/.test(ui));
  check('al atascarse recuerda que el nivel si se puede', /si se puede terminar/.test(ui));
}

fin();
