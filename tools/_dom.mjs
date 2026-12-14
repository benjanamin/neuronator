/* Carga una pagina real de la app dentro de jsdom.

   Los scripts se sacan del HTML y se evaluan a mano, porque jsdom no resuelve
   rutas relativas a archivos locales. Y se usa una URL http falsa, porque con
   file:// el navegador simulado bloquea localStorage y history. */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

export function contador() {
  const estado = { fallos: 0, pruebas: 0 };
  return {
    estado,
    check(etiqueta, cond, detalle = '') {
      estado.pruebas++;
      if (!cond) estado.fallos++;
      if (!cond || process.env.VERBOSE) {
        console.log(`${cond ? 'OK  ' : 'FALLA'} ${etiqueta}${detalle ? ' :: ' + detalle : ''}`);
      }
    },
    seccion(t) {
      console.log(`\n--- ${t} ---`);
    },
    fin() {
      console.log(`\n${estado.pruebas - estado.fallos}/${estado.pruebas} comprobaciones correctas.`);
      if (estado.fallos) {
        console.log(`${estado.fallos} FALLAN.`);
        process.exit(1);
      }
      console.log('Todo bien.');
      process.exit(0);
    },
  };
}

export function esperar(cond, ms = 30000) {
  return new Promise((ok, mal) => {
    const fin = Date.now() + ms;
    (function mirar() {
      let valor = null;
      try {
        valor = cond();
      } catch (e) {
        /* aun no */
      }
      if (valor) return ok(valor);
      if (Date.now() > fin) return mal(new Error('se agoto la espera'));
      setTimeout(mirar, 25);
    })();
  });
}

export async function abrirPagina(raiz, pagina, busqueda = '', alFallar, opciones = {}) {
  const vc = new VirtualConsole();
  vc.forwardTo(console);
  vc.on('jsdomError', (e) => {
    console.log('ERROR DE PAGINA:', e.message);
    if (alFallar) alFallar(e);
  });

  const ruta = join(raiz, pagina);
  const carpeta = dirname(ruta);
  const html = readFileSync(ruta, 'utf-8');
  const fuentes = [];
  const sinScripts = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (todo, attrs, cuerpo) => {
    const src = /src\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (src) fuentes.push({ archivo: src[1] });
    else fuentes.push({ codigo: cuerpo });
    return '';
  });

  const dom = new JSDOM(sinScripts, {
    url: 'http://neuronator.test/' + pagina.replace(/\\/g, '/') + busqueda,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
  });

  const { window } = dom;
  for (const f of fuentes) {
    const codigo = f.archivo ? readFileSync(join(carpeta, f.archivo), 'utf-8') : f.codigo;
    window.eval(codigo);
  }
  return { dom, window, doc: window.document };
}
