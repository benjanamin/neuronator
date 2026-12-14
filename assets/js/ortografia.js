/* Ortografia: letra que falta, par confuso y tildes.

   La pieza que de verdad fija las palabras no son las preguntas, es el repaso
   espaciado. Recuperar de memoria y espaciar en el tiempo son las dos tecnicas
   de estudio con mas respaldo, y una palabra mal escrita es justo el tipo de
   dato que el espaciado arregla.

   Caja de Leitner, por palabra:
     acierto -> sube de caja y tarda mas en volver
     fallo   -> vuelve a la caja 1 y reaparece en la misma ronda */
var Ortografia = (function () {
  'use strict';

  // Dias de espera por caja. La caja 1 vuelve dentro de la misma sesion.
  var ESPERA = [0, 0, 1, 3, 7, 21];
  var CAJA_MAX = 5;
  var DIA = 86400000;

  var MODOS = {
    todo: { nombre: 'Mezclado', tipos: ['letra', 'par', 'tilde'] },
    letra: { nombre: 'Letra que falta', tipos: ['letra'] },
    par: { nombre: 'Par confuso', tipos: ['par'] },
    tilde: { nombre: 'Tildes', tipos: ['tilde'] },
  };

  var VOCALES = 'aeiou';
  var CON_TILDE = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' };

  function banco() {
    return (window.Datos && Datos.palabras && Datos.palabras.items) || [];
  }

  // ------------------------------------------------------------- leitner ---

  function cajas() {
    return Neuro.cargar().leitner;
  }

  function estadoDe(id) {
    var c = cajas();
    return c[id] || { caja: 0, prox: 0, fallos: 0, aciertos: 0 };
  }

  function anotar(id, acerto) {
    var c = cajas();
    var e = c[id] || { caja: 0, prox: 0, fallos: 0, aciertos: 0 };
    if (acerto) {
      e.caja = Math.min(CAJA_MAX, (e.caja || 0) + 1);
      e.aciertos = (e.aciertos || 0) + 1;
    } else {
      e.caja = 1;
      e.fallos = (e.fallos || 0) + 1;
    }
    e.prox = Date.now() + ESPERA[e.caja] * DIA;
    c[id] = e;
    Neuro.guardar();
    return e;
  }

  /* Cuantas palabras tocan hoy. Sirve para la portada. */
  function pendientes() {
    var lista = banco();
    var ahora = Date.now();
    var n = 0;
    for (var i = 0; i < lista.length; i++) {
      var e = estadoDe(lista[i].id);
      if (e.caja > 0 && e.prox <= ahora) n++;
    }
    return n;
  }

  function resumen() {
    var lista = banco();
    var ahora = Date.now();
    var r = { total: lista.length, nuevas: 0, repaso: 0, sabidas: 0 };
    for (var i = 0; i < lista.length; i++) {
      var e = estadoDe(lista[i].id);
      if (!e.caja) r.nuevas++;
      else if (e.prox <= ahora) r.repaso++;
      else if (e.caja >= 4) r.sabidas++;
    }
    return r;
  }

  /* Las que mas se resisten, para la pagina de progreso. */
  function masFalladas(cuantas) {
    var c = cajas();
    var lista = banco();
    var porId = Object.create(null);
    for (var i = 0; i < lista.length; i++) porId[lista[i].id] = lista[i];
    var out = [];
    for (var id in c) {
      if (c[id].fallos && porId[id]) out.push({ item: porId[id], fallos: c[id].fallos, caja: c[id].caja });
    }
    out.sort(function (a, b) {
      return b.fallos - a.fallos;
    });
    return out.slice(0, cuantas || 10);
  }

  // ----------------------------------------------------------- la ronda ---

  /* Arma la tanda: primero lo que toca repasar, despues palabras nuevas.
     Mezclar las dos cosas es lo que hace que el repaso no se note como tarea. */
  function armarRonda(modo, cuantas) {
    var tipos = (MODOS[modo] || MODOS.todo).tipos;
    var ahora = Date.now();
    var repaso = [];
    var nuevas = [];
    var dormidas = [];
    var lista = banco();

    for (var i = 0; i < lista.length; i++) {
      var it = lista[i];
      if (tipos.indexOf(it.tipo) < 0) continue;
      var e = estadoDe(it.id);
      if (!e.caja) nuevas.push(it);
      else if (e.prox <= ahora) repaso.push(it);
      else dormidas.push(it);
    }

    Neuro.mezclar(repaso);
    Neuro.mezclar(nuevas);
    Neuro.mezclar(dormidas);

    // Primero lo vencido, luego lo nuevo. Si no alcanza, se adelanta repaso.
    var ronda = repaso.slice(0, cuantas);
    var faltan = cuantas - ronda.length;
    if (faltan > 0) ronda = ronda.concat(nuevas.slice(0, faltan));
    faltan = cuantas - ronda.length;
    if (faltan > 0) ronda = ronda.concat(dormidas.slice(0, faltan));
    return Neuro.mezclar(ronda);
  }

  // ------------------------------------------------------ armar pregunta ---

  function sinTildes(texto) {
    return texto
      .replace(/[áà]/g, 'a')
      .replace(/[éè]/g, 'e')
      .replace(/[íì]/g, 'i')
      .replace(/[óò]/g, 'o')
      .replace(/[úù]/g, 'u');
  }

  /* Devuelve lo que hay que pintar y como se corrige, sea cual sea el tipo. */
  function pregunta(item) {
    if (item.tipo === 'letra') {
      var hueco = '·'.repeat(Math.max(1, item.hueco[1] - item.hueco[0]));
      return {
        tipo: 'letra',
        muestra: item.palabra.slice(0, item.hueco[0]) + hueco + item.palabra.slice(item.hueco[1]),
        marcaDesde: item.hueco[0],
        marcaHasta: item.hueco[0] + hueco.length,
        opciones: item.opciones.map(function (o) {
          return o === '' ? '(nada)' : o;
        }),
        correcta: item.correcta,
        solucion: item.palabra,
      };
    }
    if (item.tipo === 'par') {
      return {
        tipo: 'par',
        muestra: item.frase,
        opciones: item.opciones.slice(),
        correcta: item.correcta,
        solucion: item.frase.replace('___', item.opciones[item.correcta]),
      };
    }
    // Tildes: se muestra la palabra pelada y se toca la vocal que la lleva.
    var pelada = sinTildes(item.palabra);
    var opciones = [];
    var indices = [];
    for (var i = 0; i < pelada.length; i++) {
      if (VOCALES.indexOf(pelada[i]) >= 0) {
        opciones.push(CON_TILDE[pelada[i]]);
        indices.push(i);
      }
    }
    opciones.push('Sin tilde');
    indices.push(null);
    var correcta = indices.indexOf(item.correcta === null ? null : item.correcta);
    return {
      tipo: 'tilde',
      muestra: pelada,
      opciones: opciones,
      indices: indices,
      correcta: correcta,
      solucion:
        item.correcta === null
          ? pelada
          : pelada.slice(0, item.correcta) + CON_TILDE[pelada[item.correcta]] + pelada.slice(item.correcta + 1),
    };
  }

  return {
    MODOS: MODOS,
    banco: banco,
    armarRonda: armarRonda,
    pregunta: pregunta,
    anotar: anotar,
    estadoDe: estadoDe,
    pendientes: pendientes,
    resumen: resumen,
    masFalladas: masFalladas,
    sinTildes: sinTildes,
    CON_TILDE: CON_TILDE,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Ortografia;
