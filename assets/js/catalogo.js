/* Nombres y descripciones de los juegos, en un solo sitio.
   Lo usan la portada, la pagina de progreso y el propio juego, asi que si se
   cambia aqui cambia en todas partes. */
var Catalogo = {
  rejillas: {
    clasico: {
      nombre: 'Sudoku clasico',
      resumen: 'Cada fila, columna y bloque lleva del 1 al 9 sin repetir.',
      entrena: 'Deduccion y barrido sistematico',
    },
    killer: {
      nombre: 'Killer',
      resumen: 'Ademas, cada zona punteada suma lo que dice y no repite digitos.',
      entrena: 'Calculo y memoria de trabajo',
    },
    kenken: {
      nombre: 'KenKen',
      resumen: 'Cada jaula cumple su operacion: suma, resta, multiplicacion o division.',
      entrena: 'Aritmetica mental y descarte',
    },
    termo: {
      nombre: 'Termometros',
      resumen: 'Los numeros crecen desde el bulbo hacia la punta de cada termometro.',
      entrena: 'Razonamiento de orden',
    },
    desigualdad: {
      nombre: 'Mayor que',
      resumen: 'Los signos entre celdas dicen cual de las dos es mayor.',
      entrena: 'Comparacion y orden',
    },
    kakuro: {
      nombre: 'Kakuro',
      resumen: 'Cada serie suma lo que indica su cabecera y no repite digitos.',
      entrena: 'Calculo y descarte',
    },
    nonograma: {
      nombre: 'Nonograma',
      resumen: 'Las pistas dicen los trozos llenos de cada fila y columna. Sale un dibujo.',
      entrena: 'Deduccion y vision espacial',
    },
    picross3d: {
      nombre: 'Picross 3D',
      resumen: 'Lo mismo en un cubo: cuantas celdas llenas y en cuantos trozos.',
      entrena: 'Rotacion mental y deduccion',
    },
    hormigas: {
      nombre: 'Hormigas',
      resumen: 'Eliges cajas de color para vaciar el cuadro, con solo cinco ranuras.',
      entrena: 'Planificacion con anticipacion',
    },
    shikaku: {
      nombre: 'Shikaku',
      resumen: 'Partir la rejilla en rectangulos: cada numero es el area del suyo.',
      entrena: 'Razonamiento con areas y encajes',
    },
    binairo: {
      nombre: 'Binairo',
      resumen: 'Solo ceros y unos, mitad y mitad por linea, y nunca tres seguidos.',
      entrena: 'Logica de paridad y conteo',
    },
  },
};

if (typeof module !== 'undefined' && module.exports) module.exports = Catalogo;
