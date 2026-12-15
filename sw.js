/* Cache offline.

   El nombre de la cache es el resumen del contenido de los archivos de
   SHELL. No se escribe a mano: lo pone tools/sellar.py, y tools/test_app.mjs
   falla si se queda atras. Antes se subia un numero a mano, y olvidarlo una
   vez dejaba al telefono sirviendo la version vieja, que se ve exactamente
   igual que un arreglo que no funciono. */
const CACHE = 'neuronator-97cd5a47e6f3';

const SHELL = [
  'index.html',
  'manifest.webmanifest',
  'assets/icon.svg',
  'assets/vendor/three.min.js',
  'assets/css/app.css',
  'assets/css/rejilla.css',
  'assets/css/ortografia.css',
  'assets/css/atencion.css',
  'assets/css/nono.css',
  'assets/css/shikaku.css',
  'assets/css/hormigas.css',
  'assets/js/rng.js',
  'assets/js/catalogo.js',
  'assets/js/motor.js',
  'assets/js/variantes.js',
  'assets/js/core.js',
  'assets/js/transicion.js',
  'assets/js/rejilla-ui.js',
  'assets/js/worker-motor.js',
  'assets/js/ortografia.js',
  'assets/js/entrenamiento.js',
  'assets/js/nono.js',
  'assets/js/rotacion.js',
  'assets/js/shikaku.js',
  'assets/js/shikaku-ui.js',
  'assets/js/nono-3d.js',
  'assets/js/nono-bloque.js',
  'assets/js/nono-ui.js',
  'assets/js/worker-nono.js',
  'assets/js/hormigas.js',
  'assets/js/hormigas-3d.js',
  'assets/js/hormigas-ui.js',
  'data/bundle.js',
  'juegos/rejilla.html',
  'juegos/ortografia.html',
  'juegos/atencion.html',
  'juegos/todos.html',
  'juegos/picross.html',
  'juegos/shikaku.html',
  'juegos/hormigas.html',
  'juegos/progreso.html',
];

const base = new URL('./', self.location).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      // addAll falla entero si un archivo falta. Se guardan de uno en uno.
      await Promise.all(
        SHELL.map((ruta) =>
          cache.add(new Request(base + ruta, { cache: 'reload' })).catch(() => {})
        )
      );
      await cache.add(new Request(base, { cache: 'reload' })).catch(() => {});
      self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (claves) => {
      await Promise.all(claves.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  // Los parametros de la URL eligen juego y nivel, pero el archivo es el mismo.
  const sinParametros = new Request(req.url.split('?')[0], {
    method: 'GET',
    headers: req.headers,
    mode: 'same-origin',
    credentials: 'same-origin',
  });

  event.respondWith(
    caches.match(sinParametros).then((hit) => {
      if (hit) {
        // Se refresca por detras, asi la proxima visita ya esta al dia.
        fetch(sinParametros)
          .then((res) => res.ok && caches.open(CACHE).then((c) => c.put(sinParametros, res.clone())))
          .catch(() => {});
        return hit;
      }
      return fetch(req)
        .then((res) => {
          if (res.ok) {
            const copia = res.clone();
            caches.open(CACHE).then((c) => c.put(sinParametros, copia)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(base + 'index.html'));
    })
  );
});
