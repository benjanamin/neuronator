/* Genera nonogramas y picross 3D fuera del hilo principal. */
importScripts('../../data/bundle.js', 'rng.js', 'catalogo.js', 'motor.js', 'variantes.js', 'nono.js');

self.onmessage = function (ev) {
  var m = ev.data || {};
  if (m.tipo !== 'generar') return;
  try {
    var p = Nono.crear(m.juego, m.nivel, m.semilla, m.ms || 12000);
    if (!p) {
      self.postMessage({ tipo: 'error', id: m.id, motivo: 'sin-resultado' });
      return;
    }
    self.postMessage({
      tipo: 'listo',
      id: m.id,
      puzzle: {
        juego: p.juego,
        def: p.def,
        dadas: p.dadas,
        solucion: p.solucion,
        nivel: p.nivel,
        nivelReal: p.nivelReal,
        porTamano: true,
        reveladas: p.reveladas,
        necesitaSuponer: p.necesitaSuponer,
        tecnicas: p.tecnicas,
        semilla: p.semilla,
        catalogo: p.catalogo,
        lado: p.lado,
        ancho: p.ancho,
        alto: p.alto,
        colores: p.colores,
        caja: p.caja,
        dims: p.dims,
        nombre: p.nombre,
        idFigura: p.idFigura,
      },
    });
  } catch (e) {
    self.postMessage({ tipo: 'error', id: m.id, motivo: String((e && e.message) || e) });
  }
};
