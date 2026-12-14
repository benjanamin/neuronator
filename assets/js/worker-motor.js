/* Genera puzzles fuera del hilo principal, para que la pantalla no se congele
   mientras el motor busca. Las rutas son relativas a este archivo. */
importScripts('rng.js', 'catalogo.js', 'motor.js', 'variantes.js');

self.onmessage = function (ev) {
  var m = ev.data || {};
  if (m.tipo !== 'generar') return;
  var inicio = Date.now();
  try {
    var p = Variantes.crear(m.juego, m.nivel, m.semilla, m.ms || 12000);
    if (!p) {
      self.postMessage({ tipo: 'error', id: m.id, motivo: 'sin-resultado' });
      return;
    }
    self.postMessage({
      tipo: 'listo',
      id: m.id,
      ms: Date.now() - inicio,
      puzzle: {
        juego: p.juego,
        def: p.def,
        dadas: p.dadas,
        solucion: p.solucion,
        nivel: p.nivel,
        nivelReal: p.nivelReal,
        nivelPedido: p.nivelPedido,
        porTamano: !!p.porTamano,
        soloJaulas: p.soloJaulas,
        reveladas: p.reveladas || 0,
        tecnicas: p.tecnicas,
        semilla: p.semilla,
        catalogo: p.catalogo,
      },
    });
  } catch (e) {
    self.postMessage({ tipo: 'error', id: m.id, motivo: String((e && e.message) || e) });
  }
};
