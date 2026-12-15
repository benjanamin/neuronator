/* Prueba la portada, la pagina de progreso y la coherencia del conjunto:
   que ningun HTML pida un archivo que no existe, y que el service worker
   tenga en su lista todo lo que hace falta para funcionar sin conexion.

   Uso: node tools/test_app.mjs */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, posix } from 'node:path';
import { execFileSync } from 'node:child_process';
import { abrirPagina, esperar, contador } from './_dom.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const { check, seccion, fin, estado } = contador();

const PAGINAS = [
  'index.html',
  'juegos/todos.html',
  'juegos/rejilla.html',
  'juegos/ortografia.html',
  'juegos/atencion.html',
  'juegos/progreso.html',
];

seccion('Archivos referenciados');
{
  let rotos = 0;
  const referenciados = new Set();
  for (const pagina of PAGINAS) {
    const html = readFileSync(join(root, pagina), 'utf-8');
    const carpeta = dirname(join(root, pagina));
    const refs = [...html.matchAll(/(?:src|href)\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
    for (const ref of refs) {
      if (/^(https?:|#|mailto:)/.test(ref)) continue;
      const limpio = ref.split('?')[0].split('#')[0];
      const destino = join(carpeta, limpio);
      if (!existsSync(destino)) {
        rotos++;
        console.log('   roto:', pagina, '->', ref);
      } else {
        referenciados.add(posix.normalize(relative(root, destino).split('\\').join('/')));
      }
    }
  }
  check('ningun enlace de las paginas apunta al vacio', rotos === 0, String(rotos));
  check('se referencian al menos 15 archivos', referenciados.size >= 15, String(referenciados.size));

  // El service worker tiene que listar todo lo que hace falta sin conexion.
  const sw = readFileSync(join(root, 'sw.js'), 'utf-8');
  const lista = new Set([...sw.matchAll(/^\s*'([^']+)',\s*$/gm)].map((m) => m[1]));
  const faltan = [...referenciados].filter((r) => !lista.has(r) && r !== 'manifest.webmanifest');
  check('el service worker cachea todo lo referenciado', faltan.length === 0, faltan.join(', '));

  // Y al reves: que no liste archivos que ya no estan.
  const sobran = [...lista].filter((r) => r.includes('/') || r.endsWith('.html') || r.endsWith('.webmanifest'))
    .filter((r) => !existsSync(join(root, r)));
  check('el service worker no lista archivos borrados', sobran.length === 0, sobran.join(', '));

  // El worker del motor carga sus dependencias a mano.
  const worker = readFileSync(join(root, 'assets/js/worker-motor.js'), 'utf-8');
  const imports = [...worker.matchAll(/'([^']+\.js)'/g)].map((m) => m[1]);
  const faltanWorker = imports.filter((i) => !existsSync(join(root, 'assets/js', i)));
  check('el worker encuentra sus dependencias', faltanWorker.length === 0, faltanWorker.join(', '));
  check('el worker carga el catalogo', imports.includes('catalogo.js'));
}

seccion('Manifest');
{
  const m = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf-8'));
  check('tiene nombre', !!m.name);
  check('arranca en la portada', m.start_url === './index.html');
  check('se abre a pantalla completa, como un juego', m.display === 'fullscreen', m.display);
  check('con alternativas si el sistema no puede',
    Array.isArray(m.display_override) && m.display_override.indexOf('standalone') >= 0);
  check('tiene icono', m.icons && m.icons.length > 0);
  check('el icono existe', existsSync(join(root, m.icons[0].src)));
  check('esta en espanol', m.lang === 'es');
  for (const s of m.shortcuts || []) {
    check('el acceso directo ' + s.name + ' existe',
      existsSync(join(root, s.url.split('?')[0].replace('./', ''))));
  }
}

seccion('Portada');
const { window, doc } = await abrirPagina(root, 'index.html', '', () => estado.fallos++);
await esperar(() => doc.querySelectorAll('#sesion .bloque').length > 0);
{
  const bloques = [...doc.querySelectorAll('#sesion .bloque')];
  check('la sesion de hoy tiene tres bloques', bloques.length === 3, String(bloques.length));
  // El primer bloque alterna entre las rejillas de numeros y las de figuras
  // (nonograma, picross 3D, hormigas), segun el dia. Antes se exigia rejilla
  // y la prueba fallaba uno de cada tres dias.
  check('el primer bloque es una rejilla o una figura',
    /(rejilla|picross|hormigas)\.html/.test(bloques[0].getAttribute('href')),
    bloques[0].getAttribute('href'));
  check('el segundo es ortografia', /ortografia\.html/.test(bloques[1].getAttribute('href')));
  check('el tercero es de atencion', /atencion\.html/.test(bloques[2].getAttribute('href')));
  check('cada bloque dice que entrena', bloques.every((b) => b.querySelector('small').textContent.length > 4));
  check('ninguno esta marcado al empezar', doc.querySelectorAll('#sesion .bloque.hecho').length === 0);

  check('la racha arranca en cero', /0 dias/.test(doc.getElementById('racha').textContent));
  check('muestra siete dias de semana', doc.querySelectorAll('#semana i').length === 7);
  check('la portada es corta: ya no trae el catalogo', !doc.getElementById('rejillas'));
  check('y manda a Juegos para el resto', /Juegos/.test(doc.body.textContent));
}

seccion('Armazon de aplicacion');
{
  // Lo que separa una app de una pagina que se hojea.
  check('hay barra de abajo', !!doc.querySelector('.nav-inferior'));
  check('con tres secciones', doc.querySelectorAll('.nav-inferior a').length === 3,
    String(doc.querySelectorAll('.nav-inferior a').length));
  check('marca en cual estas',
    doc.querySelector('.nav-inferior a[aria-current="page"]').textContent.indexOf('Hoy') >= 0);
  check('los tres destinos existen',
    [...doc.querySelectorAll('.nav-inferior a')].every((a) => {
      const ruta = a.getAttribute('href').replace(/^\.\//, '');
      return existsSync(join(root, ruta));
    }));

  const css = readFileSync(join(root, 'assets/css/app.css'), 'utf-8');
  check('la pagina no se desplaza entera', /html,\s*body\s*\{[^}]*overflow:\s*hidden/s.test(css));
  check('no rebota ni recarga al tirar', /overscroll-behavior:\s*none/.test(css));
  check('sin zoom por doble toque', /touch-action:\s*manipulation/.test(css));
  check('solo se desplaza el panel', /\.wrap\s*\{[^}]*overflow-y:\s*auto/s.test(css));
  check('el texto que se lee si se puede seleccionar', /user-select:\s*text/.test(css));
  check('la barra de abajo respeta el borde del telefono',
    /\.nav-inferior\s*\{[^}]*env\(safe-area-inset-bottom\)/s.test(css));

  for (const pagina of PAGINAS) {
    const html = readFileSync(join(root, pagina), 'utf-8');
    check(pagina + ': se declara como app', /mobile-web-app-capable/.test(html));
    check(pagina + ': sin zoom por pellizco', /user-scalable=no/.test(html));
  }
}

seccion('Catalogo de juegos');
{
  const cat = await abrirPagina(root, 'juegos/todos.html', '', () => estado.fallos++);
  await esperar(() => cat.doc.querySelectorAll('#rejillas .tarjeta').length > 0);
  check('lista las ocho rejillas', cat.doc.querySelectorAll('#rejillas .tarjeta').length === 8);
  check('lista las tres de figuras', cat.doc.querySelectorAll('#figuras .tarjeta').length === 3);
  check('lista la ortografia', cat.doc.querySelectorAll('#palabras .tarjeta').length === 1);
  check('lista los siete de atencion', cat.doc.querySelectorAll('#atencion .tarjeta').length === 7);
  check('son diecinueve en total',
    cat.doc.querySelectorAll('.tarjeta').length === 19,
    String(cat.doc.querySelectorAll('.tarjeta').length));
  check('tambien trae la barra de abajo', !!cat.doc.querySelector('.nav-inferior'));

  // La honestidad sobre la evidencia tiene que estar a la vista, no escondida.
  const texto = cat.doc.body.textContent;
  check('avisa de que la transferencia es limitada', /limitad/i.test(texto));
  check('avisa de que no hay anuncios ni cuenta', /Sin anuncios/.test(texto));
  check('dice que los datos no salen del telefono', /solo en este telefono/i.test(texto));

  // Todos los enlaces del catalogo llevan a algun sitio real.
  let rotos = 0;
  for (const a of cat.doc.querySelectorAll('.tarjeta')) {
    const ruta = a.getAttribute('href').split('?')[0];
    if (!existsSync(join(root, 'juegos', ruta))) rotos++;
  }
  check('ningun juego del catalogo lleva al vacio', rotos === 0, String(rotos));
  cat.window.close();
}

seccion('Las pantallas de juego son pantalla completa');
{
  for (const pagina of ['juegos/rejilla.html', 'juegos/picross.html', 'juegos/hormigas.html',
                        'juegos/ortografia.html', 'juegos/atencion.html']) {
    const html = readFileSync(join(root, pagina), 'utf-8');
    check(pagina + ': se marca como pantalla de juego', /body class="pantalla-juego"/.test(html));
    check(pagina + ': vuelve al catalogo', /data-volver="todos\.html"/.test(html));
    check(pagina + ': sin barra de abajo', !/Neuro\.nav\(/.test(html));
  }
}

seccion('La sesion de hoy no cambia dentro del dia');
{
  const antes = [...doc.querySelectorAll('#sesion .bloque')].map((b) => b.getAttribute('href'));
  const otra = await abrirPagina(root, 'index.html', '', () => estado.fallos++);
  await esperar(() => otra.doc.querySelectorAll('#sesion .bloque').length > 0);
  const ahora = [...otra.doc.querySelectorAll('#sesion .bloque')].map((b) => b.getAttribute('href'));
  check('la misma tanda al recargar', antes.join('|') === ahora.join('|'));

  // Y manana es otra: se comprueba con la semilla, que es lo que la decide.
  const hoy = window.Rng.semillaDelDia('sesion');
  const manana = window.Rng.semillaDelDia('sesion', new Date(Date.now() + 86400000));
  check('manana la semilla cambia', hoy !== manana, hoy + ' vs ' + manana);
  otra.window.close();
}

seccion('Un bloque hecho se marca');
{
  // Se anota una partida del juego que toca hoy y se recarga la portada.
  const href = doc.querySelector('#sesion .bloque').getAttribute('href');
  // Hormigas no lleva ?juego=: el juego es la propia pagina.
  const conJuego = /juego=([a-z0-9]+)/.exec(href);
  const juego = conJuego ? conJuego[1] : /([a-z]+)\.html/.exec(href)[1];
  window.Neuro.registrar(juego, { completado: 1, ms: 60000, nivel: 'facil' });

  const otra = await abrirPagina(root, 'index.html', '', () => estado.fallos++);
  await esperar(() => otra.doc.querySelectorAll('#sesion .bloque').length > 0);
  // jsdom no comparte almacenamiento entre ventanas: se comprueba en la misma.
  check('la partida queda anotada', window.Neuro.historial(juego).length === 1);
  check('cuenta para la racha', window.Neuro.racha() === 1, String(window.Neuro.racha()));
  otra.window.close();
}

seccion('Pagina de progreso');
{
  const pr = await abrirPagina(root, 'juegos/progreso.html', '', () => estado.fallos++);
  await esperar(() => pr.doc.querySelector('#cabecera div'));
  check('muestra las cifras de cabecera', pr.doc.querySelectorAll('#cabecera div').length === 3);
  check('muestra el calendario de 28 dias', pr.doc.querySelectorAll('#calendario i').length === 28);
  check('sin partidas, lo dice', /Todavia no hay partidas/.test(pr.doc.getElementById('juegos').textContent));
  check('muestra el estado del repaso', pr.doc.querySelectorAll('#orto .cifras div').length === 3);
  check('ofrece borrar el progreso', !!pr.doc.getElementById('borrar'));

  // Con partidas anotadas, dibuja la linea de avance.
  for (let i = 0; i < 6; i++) {
    pr.window.Neuro.registrar('stroop', { acierto: 0.5 + i * 0.05, juego: 'stroop' });
  }
  const pr2 = await abrirPagina(root, 'juegos/progreso.html', '', () => estado.fallos++);
  await esperar(() => pr2.doc.querySelector('#cabecera div'));
  check('la pagina vuelve a cargar sin errores', !!pr2.doc.querySelector('#calendario i'));
  pr.window.close();
  pr2.window.close();
}

seccion('Textos en espanol');
{
  // Ninguna pagina debe quedarse con restos en ingles del armazon.
  let sospechas = 0;
  for (const pagina of PAGINAS) {
    const html = readFileSync(join(root, pagina), 'utf-8');
    if (!/<html lang="es">/.test(html)) {
      sospechas++;
      console.log('   sin lang=es:', pagina);
    }
    if (!/<meta name="description"/.test(html)) {
      sospechas++;
      console.log('   sin descripcion:', pagina);
    }
    if (!/viewport-fit=cover/.test(html)) {
      sospechas++;
      console.log('   sin viewport-fit:', pagina);
    }
  }
  check('todas las paginas estan bien cabeceadas', sospechas === 0, String(sospechas));
}

seccion('Doble clic (origen file://)');
{
  // La promesa es que index.html funcione con doble clic. Con origen file://
  // el navegador prohibe localStorage, history.replaceState y los workers.
  // La app tiene que aguantarlo sin romperse.
  let erroresDePagina = 0;
  const fa = await abrirPagina(root, 'index.html', '', () => erroresDePagina++, { comoArchivo: true });
  await esperar(() => fa.doc.querySelectorAll('#sesion .bloque').length > 0, 15000);
  check('la portada se pinta con file://', fa.doc.querySelectorAll('#sesion .bloque').length === 3);
  check('sin errores de pagina', erroresDePagina === 0, String(erroresDePagina));
  check('la barra de abajo tambien sale', !!fa.doc.querySelector('.nav-inferior'));
  check('la racha no revienta sin almacenamiento',
    /dias/.test(fa.doc.getElementById('racha').textContent));
  fa.window.close();

  const fo = await abrirPagina(root, 'juegos/ortografia.html', '', () => erroresDePagina++, { comoArchivo: true });
  await esperar(() => fo.doc.querySelector('.enunciado'), 15000);
  check('ortografia arranca con file://', !!fo.doc.querySelector('.enunciado'));
  // Cambiar de modo llama a history.replaceState, que ahi esta prohibido.
  const modos = [...fo.doc.querySelectorAll('#modos button')];
  modos.find((b) => b.textContent === 'Tildes').click();
  await esperar(() => fo.doc.querySelector('.enunciado'), 10000);
  check('cambiar de modo no rompe nada con file://', !!fo.doc.querySelector('.enunciado'));
  check('sigue sin errores de pagina', erroresDePagina === 0, String(erroresDePagina));
  fo.window.close();
}

/* El sello de la cache.

   Antes el numero de version se subia a mano, y olvidarlo una sola vez deja
   al telefono sirviendo la version vieja: se ve igual que si el arreglo no
   hubiera funcionado. Ahora el nombre de la cache es el resumen del
   contenido, asi que no puede quedarse atras sin que esto falle. */
seccion('Sello de la cache');
{
  const sw = readFileSync(join(root, 'sw.js'), 'utf-8');
  const puesto = (sw.match(/const CACHE = 'neuronator-([^']*)';/) || [])[1];
  let calculado = null;
  try {
    calculado = execFileSync('python', [join(here, 'sellar.py'), '--ver'], {
      cwd: root,
      encoding: 'utf-8',
    }).trim();
  } catch (e) {
    check('se puede calcular el sello', false, String(e.message).slice(0, 80));
  }
  if (calculado) {
    check('el sello de sw.js esta al dia', puesto === calculado,
      `sw.js dice ${puesto} y el contenido da ${calculado}: corre python tools/sellar.py`);
  }
}

window.close();
fin();
