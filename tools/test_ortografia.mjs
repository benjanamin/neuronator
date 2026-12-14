/* Prueba el juego de ortografia: las tres formas de preguntar, la correccion
   y, sobre todo, el repaso espaciado, que es lo que de verdad fija palabras.

   Uso: node tools/test_ortografia.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { abrirPagina, esperar, contador } from './_dom.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const { check, seccion, fin, estado } = contador();

seccion('Datos del banco');
const banco = JSON.parse(readFileSync(join(root, 'data/palabras.json'), 'utf-8'));
{
  const ids = new Set();
  let dupes = 0;
  let malas = 0;
  const porTipo = {};
  for (const it of banco.items) {
    if (ids.has(it.id)) dupes++;
    ids.add(it.id);
    porTipo[it.tipo] = (porTipo[it.tipo] || 0) + 1;
    if (!it.regla || it.regla.length < 10) malas++;

    if (it.tipo === 'letra') {
      // La opcion correcta tiene que reconstruir la palabra exacta.
      const armada =
        it.palabra.slice(0, it.hueco[0]) + it.opciones[it.correcta] + it.palabra.slice(it.hueco[1]);
      if (armada !== it.palabra) {
        malas++;
        if (estado.fallos < 3) console.log('   mal armada:', it.id, '->', armada);
      }
      // La opcion falsa tiene que ser distinta de la buena.
      if (it.opciones[0] === it.opciones[1]) malas++;
    }
    if (it.tipo === 'par') {
      if (!it.frase.includes('___')) malas++;
      if (it.opciones.length < 2 || it.opciones[0] === it.opciones[1]) malas++;
    }
    if (it.tipo === 'tilde') {
      if (it.correcta !== null) {
        const letra = it.palabra[it.correcta];
        if (!'aeiou'.includes(letra)) {
          malas++;
          if (estado.fallos < 3) console.log('   tilde sobre consonante:', it.id, letra);
        }
      }
    }
  }
  check('no hay identificadores repetidos', dupes === 0, String(dupes));
  check('todas las entradas estan bien formadas', malas === 0, String(malas));
  check('hay al menos 300 palabras', banco.items.length >= 300, String(banco.items.length));
  check('cubre los tres modos', porTipo.letra > 50 && porTipo.par > 20 && porTipo.tilde > 50,
    JSON.stringify(porTipo));
  check('b/v tiene buena cobertura',
    banco.items.filter((i) => i.tema === 'b/v').length >= 60,
    String(banco.items.filter((i) => i.tema === 'b/v').length));
  check('s/c/z tiene buena cobertura',
    banco.items.filter((i) => i.tema === 's/c/z').length >= 60,
    String(banco.items.filter((i) => i.tema === 's/c/z').length));
}

seccion('La pagina arranca');
const { window, doc } = await abrirPagina(root, 'juegos/ortografia.html', '?modo=todo', () => estado.fallos++);
const { Ortografia, Neuro } = window;
await esperar(() => doc.querySelector('.enunciado'));

check('muestra una pregunta', !!doc.querySelector('.enunciado'));
check('muestra opciones', doc.querySelectorAll('.opciones button').length >= 2);
check('lista los cuatro modos', doc.querySelectorAll('#modos button').length === 4);
check('la cuenta empieza en 1', doc.getElementById('cuenta').textContent.trim().startsWith('1 /'));

seccion('Tamanos tactiles');
{
  const css = readFileSync(join(root, 'assets/css/ortografia.css'), 'utf-8');
  const m = css.match(/\.opciones button \{[^}]*min-height:\s*(\d+)px/s);
  check('los botones de respuesta son grandes', m && Number(m[1]) >= 48, m ? m[1] + 'px' : 'sin regla');
  // Ya no van pegadas con sticky: el armazon flexible las deja al final y
  // nunca las encoge. Que ademas quepan lo comprueba tools/test_layout.mjs.
  const appCss = readFileSync(join(root, 'assets/css/app.css'), 'utf-8');
  check('las opciones nunca se encogen', /\.opciones,[\s\S]{0,200}flex:\s*0 0 auto/.test(appCss));
  check('y la zona de la pregunta si', /\.pregunta\s*\{[\s\S]{0,120}flex:\s*1 1 auto/.test(appCss) || /\.pregunta[,\s][\s\S]{0,200}flex:\s*1 1 auto/.test(appCss));
}

seccion('Armar preguntas');
{
  const letra = banco.items.find((i) => i.tipo === 'letra');
  const q = Ortografia.pregunta(letra);
  check('la de letra tapa el hueco', q.muestra.includes('·'), q.muestra);
  check('la de letra ofrece dos opciones', q.opciones.length === 2);
  check('la correcta reconstruye la palabra', q.solucion === letra.palabra);

  const par = banco.items.find((i) => i.tipo === 'par');
  const qp = Ortografia.pregunta(par);
  check('la de par muestra la frase con hueco', qp.muestra.includes('___'));

  const conTilde = banco.items.find((i) => i.tipo === 'tilde' && i.correcta !== null);
  const qt = Ortografia.pregunta(conTilde);
  check('la de tilde ofrece una opcion por vocal mas "sin tilde"',
    qt.opciones[qt.opciones.length - 1] === 'Sin tilde');
  check('la de tilde marca bien cual es la correcta',
    qt.indices[qt.correcta] === conTilde.correcta, String(qt.indices[qt.correcta]));
  check('la solucion de tilde lleva la vocal acentuada',
    /[áéíóú]/.test(qt.solucion), qt.solucion);

  const sinTilde = banco.items.find((i) => i.tipo === 'tilde' && i.correcta === null);
  const qs = Ortografia.pregunta(sinTilde);
  check('cuando no lleva tilde, la correcta es "Sin tilde"',
    qs.indices[qs.correcta] === null);
}

seccion('Acertar');
{
  // Se responde bien y se comprueba que pasa sola a la siguiente.
  const antes = doc.getElementById('cuenta').textContent;
  const botones = Array.from(doc.querySelectorAll('.opciones button'));
  // Marca la buena mirando cual queda en verde tras pulsar cada una.
  botones[0].click();
  const verde = doc.querySelector('.opciones button.bien');
  check('marca en verde la respuesta correcta', !!verde);
  const rojo = doc.querySelector('.opciones button.mal');
  check('si fallas, marca en rojo la que elegiste', !!rojo || botones[0].classList.contains('bien'));

  if (rojo) {
    // Fallo: tiene que explicar la regla y esperar un toque.
    const veredicto = doc.querySelector('.veredicto');
    check('al fallar muestra la forma correcta', !!veredicto);
    check('al fallar explica la regla', veredicto && veredicto.querySelectorAll('p').length >= 1);
    check('al fallar no avanza solo', !!doc.querySelector('.opciones .seguir'));
    doc.querySelector('.opciones .seguir').click();
  } else {
    await esperar(() => doc.getElementById('cuenta').textContent !== antes, 5000);
  }
  check('avanza a la siguiente', doc.getElementById('cuenta').textContent !== antes,
    doc.getElementById('cuenta').textContent);
}

seccion('Repaso espaciado');
{
  const id = banco.items[0].id;
  Neuro.olvidarTodo();

  let e = Ortografia.estadoDe(id);
  check('una palabra sin ver esta en la caja 0', e.caja === 0);

  Ortografia.anotar(id, true);
  e = Ortografia.estadoDe(id);
  check('al acertar sube a la caja 1', e.caja === 1);

  Ortografia.anotar(id, true);
  e = Ortografia.estadoDe(id);
  check('al acertar otra vez sube a la caja 2', e.caja === 2);
  check('la caja 2 espera un dia', e.prox > Date.now() + 23 * 3600000, String(e.prox - Date.now()));

  Ortografia.anotar(id, true);
  Ortografia.anotar(id, true);
  e = Ortografia.estadoDe(id);
  check('cuatro aciertos llegan a la caja 4', e.caja === 4);
  check('la caja 4 espera una semana', e.prox > Date.now() + 6 * 86400000);

  Ortografia.anotar(id, false);
  e = Ortografia.estadoDe(id);
  check('un fallo la devuelve a la caja 1', e.caja === 1, String(e.caja));
  check('la caja 1 vuelve el mismo dia', e.prox <= Date.now() + 1000);
  check('cuenta los fallos', e.fallos === 1);

  // Nunca pasa de la caja 5.
  for (let i = 0; i < 10; i++) Ortografia.anotar(id, true);
  check('la caja tope es la 5', Ortografia.estadoDe(id).caja === 5);
}

seccion('Armado de la ronda');
{
  Neuro.olvidarTodo();
  const ronda = Ortografia.armarRonda('todo', 15);
  check('arma una ronda del largo pedido', ronda.length === 15, String(ronda.length));
  check('no repite palabras dentro de la ronda',
    new Set(ronda.map((i) => i.id)).size === ronda.length);

  const soloTildes = Ortografia.armarRonda('tilde', 10);
  check('el modo tildes solo trae tildes', soloTildes.every((i) => i.tipo === 'tilde'));
  const soloPares = Ortografia.armarRonda('par', 10);
  check('el modo par solo trae pares', soloPares.every((i) => i.tipo === 'par'));

  // Lo vencido tiene prioridad sobre lo nuevo.
  const marcada = banco.items[5];
  Ortografia.anotar(marcada.id, false); // queda vencida ya mismo
  const conRepaso = Ortografia.armarRonda('todo', 15);
  check('lo que toca repasar entra en la ronda',
    conRepaso.some((i) => i.id === marcada.id));

  check('cuenta las pendientes de hoy', Ortografia.pendientes() >= 1, String(Ortografia.pendientes()));
  const r = Ortografia.resumen();
  check('el resumen cuadra con el banco', r.total === banco.items.length);
  check('las mas falladas salen ordenadas', Ortografia.masFalladas(5).length >= 1);
}

seccion('Los textos llevan las tildes puestas');
{
  /* Este es el juego que existe para quitar la duda de como se escribe algo,
     y explicaba las tildes con textos sin tildes: "Esdrujula: lleva tilde".
     Esta lista son formas que SOLO existen con tilde: si aparece una, es que
     el texto perdio las suyas. */
  const SIN_TILDE = [
    'tambien', 'despues', 'ademas', 'esdrujula', 'tonica', 'atencion',
    'decision', 'cohesion', 'condicion', 'division', 'relacion', 'excepcion',
    'conjuncion', 'preposicion', 'terminacion', 'rompio', 'todavia', 'ojala',
    'avisame', 'lapiz', 'lapices', 'espanol', 'habeis', 'monosilabo',
    'jugabamos', 'geografia', 'liquido', 'sirvio', 'convencio', 'excedio',
    'articulo', 'debil', 'examenes',
  ];
  let encontrados = [];
  for (const it of banco.items) {
    const trozos = [it.regla || '', it.frase || '', ...(it.ejemplos || [])];
    if (it.tipo === 'par') trozos.push(...it.opciones);
    for (const t of trozos) {
      for (const w of SIN_TILDE) {
        const re = new RegExp('(?<![a-záéíóúñ])' + w + '(?![a-záéíóúñ])', 'i');
        if (re.test(t)) encontrados.push(it.id + ': ' + w);
      }
    }
  }
  check('ninguna palabra perdio su tilde', encontrados.length === 0,
    encontrados.slice(0, 5).join(' | '));

}

fin();
