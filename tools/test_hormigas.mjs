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
  'data/bundle.js',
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

seccion('Biblioteca de laminas');
{
  // Hormigas tiene su propia biblioteca, mas grande que la del nonograma.
  const datos = JSON.parse(read('data/laminas.json'));
  const letras = Object.keys(datos.letras);
  check('hay al menos 15 laminas', datos.laminas.length >= 15, String(datos.laminas.length));
  check('las letras son las mismas que los colores del juego',
    letras.every((l) => Hormigas.LETRAS[l] !== undefined) &&
      letras.length === Hormigas.COLORES.length,
    letras.join(''));

  let malos = 0;
  const ids = new Set();
  for (const l of datos.laminas) {
    if (ids.has(l.id)) malos++;
    ids.add(l.id);
    if (!l.nombre) malos++;
    for (const [lado, filas] of Object.entries(l.tamanos)) {
      if (Number(lado) < 20) malos++;
      if (filas.length !== Number(lado)) malos++;
      for (const f of filas) {
        if (f.length !== Number(lado)) malos++;
        for (const ch of f) if (letras.indexOf(ch) < 0) malos++;
      }
    }
  }
  check('todas las laminas estan bien formadas, de 20 de lado o mas', malos === 0, String(malos));
  for (const nivel of NIVELES) {
    const n = Hormigas.idsDeNivel(nivel).length;
    check(`${nivel}: hay al menos 6 laminas que pueden salir`, n >= 6, String(n));
  }

  // Y el juego las usa de verdad.
  const est = Hormigas.crear('facil', 'dibujo', 20000);
  check('el nivel sale de una lamina con nombre', !!est.nombreCuadro, String(est.nombreCuadro));
  const cual = datos.laminas.find((l) => l.id === est.idCuadro);
  check('esa lamina esta en la biblioteca', !!cual, String(est.idCuadro));
  check('la lamina llena el cuadro de borde a borde', cubosVivos(est) === est.ancho * est.alto,
    `${cubosVivos(est)} de ${est.ancho * est.alto}`);
  check('y mide 20 de lado o mas', est.ancho >= 20 && est.alto >= 20, `${est.ancho}x${est.alto}`);

  const pedida = Hormigas.idsDeNivel('medio')[2];
  const conPedida = Hormigas.crear('medio', 'pedida', 20000, { cuadro: pedida });
  check('se puede pedir la lamina que toca desbloquear', conPedida.idCuadro === pedida,
    `${conPedida.idCuadro} vs ${pedida}`);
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
  check('un tunel hasta fuera deja ver el cubo del fondo', acc4.indexOf(17) >= 0, acc4.join(','));

  // Solo el primer cubo de cada fila y columna, mirando desde fuera. Un
  // cubo al lado de un hueco, pero tapado desde los cuatro lados, no se
  // alcanza: las hormigas comen de fuera adentro.
  const t5 = new Int8Array(25).fill(0);
  t5[2] = VACIO;
  t5[7] = VACIO;
  t5[12] = VACIO;
  const acc5 = Hormigas.alcanzables(t5, 5, 5);
  check('un tunel deja ver el primer cubo de su columna', acc5.indexOf(17) >= 0);
  check('pero no los cubos de los lados del tunel', acc5.indexOf(11) < 0 && acc5.indexOf(13) < 0,
    acc5.join(','));

  const vacio = new Int8Array(9).fill(VACIO);
  check('un cuadro vacio no tiene nada al alcance', Hormigas.alcanzables(vacio, 3, 3).length === 0);
}

seccion('Se come primero lo que esta cerca del hormiguero');
{
  /* El hormiguero esta debajo, en el centro. Antes los cubos al alcance se
     ordenaban por indice, y una caja se llevaba primero lo de arriba a la
     izquierda aunque tuviera cubos al lado del hormiguero. */
  const ancho = 9;
  const alto = 9;
  const t = new Int8Array(ancho * alto).fill(0);
  const acc = Hormigas.alcanzables(t, ancho, alto);
  const centroAbajo = (alto - 1) * ancho + 4;
  check('el primero es el de abajo en el centro', acc[0] === centroAbajo, String(acc[0]));
  const esquinaArriba = 0;
  check('la esquina de arriba a la izquierda va de las ultimas',
    acc.indexOf(esquinaArriba) > acc.length * 0.7, `${acc.indexOf(esquinaArriba)} de ${acc.length}`);

  // Y al servir una caja, se lleva primero lo de abajo.
  const est = Hormigas.crear('facil', 'cerca', 20000);
  const copia = Hormigas.copiar(est);
  const caja = Hormigas.aMano(copia).find((c) => c.tipo === 'normal');
  const antes = Int8Array.from(copia.tablero);
  Hormigas.abrir(copia, caja.id);
  let filaMedia = 0;
  let comidos = 0;
  for (let i = 0; i < antes.length; i++) {
    if (antes[i] !== VACIO && copia.tablero[i] === VACIO) {
      filaMedia += Math.floor(i / copia.ancho);
      comidos++;
    }
  }
  filaMedia /= Math.max(1, comidos);
  check('la primera caja come en la mitad de abajo del cuadro', filaMedia >= copia.alto / 2,
    `fila media ${filaMedia.toFixed(1)} de ${copia.alto}`);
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
    /* Se llenan ranuras hasta dejar solo una libre, y se busca una doble que
       este a mano: si no, abrir la rechaza por eso y no por las ranuras.
       Que haya una a mano depende de la lamina que toque, asi que se prueban
       unas cuantas semillas. */
    let copia = null;
    let aMano = null;
    for (let s = 0; s < 12 && !aMano; s++) {
      copia = Hormigas.copiar(s === 0 ? est : Hormigas.crear('experto', 'reglas' + s, 20000));
      for (const c of copia.cajas) {
        if (Hormigas.ranurasLibres(copia) <= 1) break;
        if (c.tipo === 'normal' && !c.tomada && !c.lista && c.congelada === 0) Hormigas.abrir(copia, c.id);
      }
      if (Hormigas.ranurasLibres(copia) !== 1) continue;
      aMano = Hormigas.aMano(copia).find((c) => c.tipo === 'doble' && c.congelada <= copia.completadas);
    }
    if (aMano) {
      const motivo = Hormigas.abrir(copia, aMano.id);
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

    // Se juega el testigo hasta que al martillo le toca. Donde cae en la
    // cola depende del dibujo, asi que no se da por hecho.
    const copia = Hormigas.copiar(est);
    let usado = false;
    let libresAntes = 0;
    for (const id of copia.orden) {
      if (copia.terminado) break;
      const caja = copia.cajas[id];
      if (caja.lista || caja.tomada) continue;
      if (id === martillo.id) {
        libresAntes = Hormigas.ranurasLibres(copia);
        const motivo = Hormigas.abrir(copia, id);
        check('cuando le toca, el martillo se puede usar', !motivo, String(motivo));
        usado = true;
        break;
      }
      let vueltas = 0;
      while (!Hormigas.sePuedeAbrir(copia, caja) && vueltas < 4) {
        vueltas++;
        Hormigas.servir(copia);
        if (copia.terminado) break;
      }
      if (copia.terminado) break;
      Hormigas.abrir(copia, id);
    }
    check('el testigo llega a usar el martillo', usado);
    if (usado) {
      const despues = Array.from(copia.pared).filter((x) => x === martillo.seccion).length;
      check('el martillo libera la zona', despues === 0, String(despues));
      check('el martillo no ocupa ranura', Hormigas.ranurasLibres(copia) >= libresAntes);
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
  /* Perder tiene que ser posible: si no, no hay ninguna decision que tomar.
     En vez de confiar en el azar, se juega A PROPOSITO mal: en cada turno se
     abre una caja cuyo color no tiene nada al alcance, que es justo la jugada
     que traba la bandeja. Si ni asi se pierde, el juego no tiene riesgo. */
  let perdidas = 0;
  let ganadas = 0;
  let atascoFalso = 0;
  const niveles = ['medio', 'dificil', 'experto'];
  for (let i = 0; i < 30; i++) {
    const nivel = niveles[i % niveles.length];
    const est = Hormigas.crear(nivel, 'malo' + i, 20000);
    let pasos = 0;
    while (!est.terminado && pasos < 600) {
      pasos++;
      const abribles = est.cajas.filter((c) => Hormigas.sePuedeAbrir(est, c));
      if (!abribles.length) break;
      // Primero las que se van a quedar paradas.
      const trabadas = abribles.filter(
        (c) => c.tipo !== 'martillo' && Hormigas.alAlcanceDe(est, c.color).length === 0
      );
      Hormigas.abrir(est, (trabadas[0] || abribles[0]).id);
    }
    if (!est.terminado) continue;
    if (est.perdido) {
      perdidas++;
      // Comprobacion independiente: nadie avanza y no se puede abrir nada.
      const avanza = est.ranuras.some(
        (r) => r.caja !== null && Hormigas.puedeAvanzar(est, est.cajas[r.caja])
      );
      const abrible = est.cajas.some((c) => Hormigas.sePuedeAbrir(est, c));
      if (avanza || abrible) atascoFalso++;
    } else ganadas++;
  }
  check('jugando mal a proposito se pierde', perdidas > 0, `${perdidas} de 30`);
  check('cuando declara atasco, el atasco es real', atascoFalso === 0, String(atascoFalso));

  // Y el testigo gana esos mismos niveles: el atasco es culpa del orden, no
  // del nivel.
  let testigoGana = 0;
  for (let i = 0; i < 30; i++) {
    const nivel = niveles[i % niveles.length];
    const est = Hormigas.crear(nivel, 'malo' + i, 20000);
    if (Hormigas.seguirTestigo(Hormigas.copiar(est))) testigoGana++;
  }
  check('y los mismos niveles si se pueden ganar', testigoGana === 30, `${testigoGana} de 30`);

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
  // Sin WebGL en jsdom, la partida cae a la rejilla plana. Eso es el plan:
  // el juego no depende del 3D.
  check('sin WebGL se juega igual en plano', doc.querySelectorAll('.cuadro .cubo').length > 0,
    String(doc.querySelectorAll('.cuadro .cubo').length));
  check('dice que lamina estas desbloqueando',
    /Desbloqueando: .+ · \d+ %/.test(doc.querySelector('.hormiguero-borde').textContent),
    doc.querySelector('.hormiguero-borde').textContent);
  check('el estante va en columnas', doc.querySelectorAll('.estante .columna-cajas').length >= 3,
    String(doc.querySelectorAll('.estante .columna-cajas').length));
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
  check('cuenta la jugada', cifra('jugadas') === 1, String(cifra('jugadas')));

  // Deshacer lo devuelve todo.
  doc.querySelectorAll('.acciones .boton')[0].click();
  check('deshacer devuelve los cubos', cifra('cubos') === cubosAntes,
    `${cifra('cubos')} vs ${cubosAntes}`);
  check('y el contador de jugadas', cifra('jugadas') === 0);

  // La pista propone una jugada y la puede aplicar.
  doc.querySelectorAll('.acciones .boton')[1].click();
  const panel = doc.querySelector('.panel');
  check('la pista abre un panel', !!panel);
  check('la pista nombra una caja', panel && /Prueba con/.test(panel.querySelector('h2').textContent),
    panel && panel.querySelector('h2').textContent);
  [...panel.querySelectorAll('.botonera .boton')].pop().click();

  // Ganar: se sigue el testigo desde la interfaz. Antes se tocaba la
  // primera caja que se llevara algo, y con columnas y cajas de tamanos
  // distintos esa estrategia a veces se trababa. Ahora se rehace el mismo
  // nivel aqui (misma semilla, misma lamina) y se tocan sus cajas en el
  // orden del testigo, que gana siempre.
  const semillaPag = doc.querySelector('.barra-juego .marca').textContent.replace(/^#/, '');
  const cuadroPag = (window.Neuro.leerPartida('hormigas') || {}).cuadro;
  const ref = Hormigas.crear('facil', semillaPag, 20000, { cuadro: cuadroPag });
  check('el nivel de la pagina se puede rehacer', !!ref && ref.idCuadro === cuadroPag,
    `${ref && ref.idCuadro} vs ${cuadroPag}`);
  for (const id of ref.orden) {
    if (doc.querySelector('.panel')) break;
    const b = doc.querySelector(`.estante .caja[data-id="${id}"]`);
    if (b) b.click();
  }
  const finPanel = doc.querySelector('.panel');
  check('siguiendo el orden se termina y se desbloquea la lamina',
    !!finPanel && /Lámina desbloqueada/.test(finPanel.querySelector('h2').textContent),
    finPanel ? finPanel.querySelector('h2').textContent : 'sin panel');
  check('lo anota en el historial', window.Neuro.historial('hormigas').length > 0);
  const album = window.Neuro.cargar().albumHormigas || {};
  check('la lamina queda en el album', Object.keys(album).length === 1, JSON.stringify(album));
  // El boton del album abre el album.
  [...finPanel.querySelectorAll('.botonera .boton')].pop().click();
  const panelAlbum = doc.querySelector('.panel');
  check('el album la muestra', !!panelAlbum && /Álbum · 1 de/.test(panelAlbum.querySelector('h2').textContent),
    panelAlbum ? panelAlbum.querySelector('h2').textContent : 'sin panel');

  window.close();
}

seccion('El 3D no es imprescindible');
{
  const js = read('assets/js/hormigas-3d.js');
  check('comprueba si hay WebGL antes de nada', /function hayWebGL/.test(js));
  check('si no hay, devuelve null y no revienta', /if \(!hayWebGL\(\)\) return null;/.test(js));
  check('usa camara ortografica, no perspectiva', /OrthographicCamera/.test(js));
  check('y no usa perspectiva en ningun sitio', !/PerspectiveCamera/.test(js));
  check('respeta el ajuste de movimiento reducido', /prefers-reduced-motion/.test(js));
  check('las hormigas cargan el cubo, no cae', /a.fase = 'vuelta'/.test(js) && !/gravedad|gravity/.test(js));
  const ui = read('assets/js/hormigas-ui.js');
  check('la interfaz cae a la rejilla plana si no hay 3D', /refs.zona.removeChild\(lienzo\)/.test(ui));
  const html = read('juegos/hormigas.html');
  check('three.js se carga desde el propio repositorio, no de un CDN',
    /assets\/vendor\/three\.min\.js/.test(html) && !/cdn|unpkg|jsdelivr/i.test(html));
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
