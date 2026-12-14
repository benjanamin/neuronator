# Neuronator

Juegos para recuperar atencion, memoria de trabajo y seguridad ortografica.
Pensado para el telefono, en tandas cortas. Sin anuncios, sin cuenta, sin
notificaciones y sin conexion.

Dieciseis juegos repartidos en cuatro bloques:

| Bloque | Juegos |
|---|---|
| Rejillas | Sudoku clasico, Killer, KenKen, Termometros, Mayor que, Kakuro, Binairo |
| Figuras | Nonograma 2D, Picross 3D, Hormigas |
| Palabras | Ortografia: letra que falta, par confuso, tildes |
| Atencion | N-back, Stroop, calculo en cadena, lectura y retencion, ruta alternante, secuencia espacial |

## Como abrirla

### En el PC

Abre `index.html` con doble clic. Ya esta.

La pagina usa scripts normales, no modulos, justo para que esto funcione. Lo
unico que cambia con doble clic es que los puzzles se generan en el hilo
principal en vez de en segundo plano, porque el navegador bloquea los workers
en `file://`. Se nota en un parpadeo, nada mas.

Si lo prefieres servido:

```bash
python -m http.server 8777
```

Y abre `http://127.0.0.1:8777`.

### En el telefono

Publica la pagina (abajo) y usa **Anadir a pantalla de inicio**. Se instala
como aplicacion y funciona sin datos despues de la primera visita.

Para probarla sin publicar nada, levanta el servidor en el PC y entra desde el
telefono a `http://IP_DE_TU_PC:8777`, estando los dos en la misma red.

## Publicar en GitHub Pages

```bash
cd neuronator
git init
git add .
git commit -m "Primera version"
git branch -M main
gh repo create TU_USUARIO/neuronator --public --source=. --push
gh api -X POST repos/TU_USUARIO/neuronator/pages \
  -f 'source[branch]=main' -f 'source[path]=/'
```

En un minuto queda en `https://TU_USUARIO.github.io/neuronator/`.

El archivo `.nojekyll` evita que GitHub Pages ignore carpetas. No lo borres.
Todo el codigo usa rutas relativas, asi que funciona igual bajo un subdirectorio.

## Lo que hace y lo que no

Los metaanalisis recientes encuentran mejoras reales en memoria de trabajo y
velocidad de procesamiento con este tipo de juegos. Tambien encuentran un
limite: **cada juego mejora sobre todo la habilidad que entrena**, y el salto
a la vida diaria es menor de lo que promete la publicidad del genero.

Lo que si tiene respaldo fuerte es el repaso espaciado del modo Ortografia.
Recuperar de memoria y espaciar las repeticiones son las dos tecnicas de
estudio con mas evidencia, y una palabra mal escrita es justo el tipo de dato
que el espaciado arregla.

Eso esta escrito tambien en la portada de la app, a la vista.

## Decisiones de diseno

No son de gusto. Salen de como funciona la atencion.

- **Todo lo que se toca vive en el tercio inferior.** Esa zona recibe mucha
  mas interaccion que el resto, porque es donde llega el pulgar.
- **Ningun objetivo tactil baja de 48 px.**
- **Marcar errores al instante viene apagado.** Comprobar es a peticion.
  Corregir sobre la marcha quita el trabajo de comprobar, que es parte del
  ejercicio.
- **Sin presion de tiempo por defecto.** El reloj se puede ocultar. La prisa
  sube la carga mental.
- **Sin rachas culposas.** Perder un dia no borra nada ni muestra alarmas.
- **Cero animacion de adorno**, y se respeta `prefers-reduced-motion`.
- **La pista nombra la tecnica** en vez de regalar el numero. Solo lo revela
  si insistes.

## Generacion de puzzles: la garantia

Ningun puzzle viene enlatado. Cada uno sale de una semilla al azar, y **la
generacion no puede fallar ni devolver un puzzle sin solucion unica**. No es
que casi siempre salga bien: no hay camino por el que salga mal. El argumento
es este, y tiene tres pasos.

**1. Siempre existe una rejilla llena.** El generador empieza rellenando una
solucion completa y valida con vuelta atras. Para sudoku, cuadrado latino,
binairo y kakuro se sabe que esa rejilla existe, asi que la busqueda termina
encontrandola.

**2. La estructura se deriva de esa solucion, no al reves.** Las jaulas de
killer y kenken, las sumas de kakuro, los termometros y los signos de mayor
que se calculan mirando la solucion que acaba de salir. Por construccion, esa
solucion cumple todas las restricciones. Es decir: **siempre hay al menos una
solucion**.

**3. Solo se quitan pistas si la unicidad aguanta.** Se parte del tablero con
todas las celdas puestas, que es unico de forma trivial, y se van quitando de
una en una. Cada quite se acepta solo si el solver sigue contando exactamente
una solucion; si no, se devuelve esa pista. Como el punto de partida era unico
y ningun paso rompe la unicidad, **el resultado tiene exactamente una
solucion**.

De 1 y 2 sale "al menos una". De 3 sale "como mucho una". Juntas: exactamente
una, siempre.

Falta la otra mitad de la promesa, que no haya que adivinar. Para eso se
devuelven pistas de una en una hasta que el solver logico resuelve el puzzle
con las tecnicas del nivel pedido. En el peor caso se devuelven todas, y un
tablero lleno se resuelve sin tecnica ninguna: por eso ese bucle tambien
termina siempre bien.

### Lo que puede fallar es la dificultad, nunca el puzzle

Acertar el nivel exacto si puede fallar, y entonces se devuelve el mas cercano
**etiquetado con el nivel que de verdad midio**, no con el que pediste. El
reloj de generacion solo corta intentos de mejora: nunca deja salir sin
puzzle.

| Nivel | Basta con |
|---|---|
| Facil | unico candidato, unico lugar |
| Medio | pareja desnuda, pareja oculta, par apuntador, caja-linea |
| Dificil | trio desnudo, X-Wing, XY-Wing |
| Experto | hace falta ensayo y error |

En KenKen, Kakuro y Binairo la dificultad la marcan el tamano de la rejilla y
la estructura, no esa escalera: la app lo dice asi en vez de fingir lo
contrario.

### Los tres caminos de respaldo

Son los que cierran los huecos por donde antes se podia escapar un fallo.

- **KenKen sin unicidad.** Si las jaulas por si solas admiten mas de una
  solucion, se calcula el minimo de celdas que hay que destapar y se parten en
  **jaulas de una sola celda**, que es la notacion normal del kenken (un `5=`
  en la esquina). Saber el valor de una celda mas el objetivo de toda su jaula
  es exactamente lo mismo que saber ese valor mas el objetivo de lo que queda,
  asi que la unicidad se conserva.
- **Kakuro sin mapa valido.** Si el reparto aleatorio de celdas negras no sale,
  se usa un mapa de respaldo con cabeceras solo en la primera fila y columna.
  Todas sus series miden `lado - 1`, que siempre cabe en nueve digitos
  distintos y siempre admite relleno. Mas soso, pero infalible.
- **Reintento con otra semilla.** `Variantes.crear` reintenta con semillas
  derivadas, y la interfaz hace lo mismo si algo raro pasara en el worker. El
  espacio de semillas no se agota.

### Picross: el mismo motor con mas ejes

Un nonograma y un picross 3D son la misma cosa vista con dos ejes o con tres:
una rejilla de celdas que solo pueden estar llenas o vacias, y una pista por
cada linea. Cambia lo que dice la pista.

| | Que dice la pista |
|---|---|
| Nonograma 2D | los largos de los trozos llenos, en orden: `3 1 2` |
| Picross 3D | cuantas celdas llenas, y en cuantos trozos: `4`, `4 circulo`, `4 cuadrado` |

Las dos se resuelven con la misma tecnica, que es la que usa una persona:
enumerar todas las formas legales de rellenar una linea que encajan con lo que
ya se sabe, y dejar en cada celda solo lo que aparece en alguna de ellas.

La garantia es la de siempre y por los mismos tres pasos: se dibuja una figura,
las pistas se calculan DE esa figura (asi que hay al menos una solucion), y se
destapan celdas solo si hacen falta para que sea unica. En la practica no hace
falta destapar ninguna.

### Picross 3D sin pelearse con la pantalla

Las criticas del Picross 3D original coinciden en dos problemas, y los dos
vienen de manipular un cubo con el dedo:

1. **Con perspectiva los cubos cambian de tamano** segun donde esten, y fallar
   el toque es facilisimo.
2. **Rebanar hace zoom**, y despues el punto para des-rebanar queda fuera de
   la pantalla.

Aqui el 3D no se toca en 3D. La interaccion pasa por una **capa plana**, que es
una rejilla normal de celdas grandes e iguales, con un selector de eje (frente,
arriba, lado) y un deslizador de profundidad. Cada celda muestra dentro el
numero de su linea hacia el fondo, y en los margenes van las pistas de las dos
lineas que corren por la capa: los tres ejes a la vista sin rotar nada.

La vista isometrica va al lado y es **solo para mirar**. No se toca, no rota
sola y no hace zoom, asi que ninguno de los dos problemas aparece.

### Hormigas: planificar con la bandeja llena

Viene de Food Hunt, pero sin el envoltorio. El mecanismo de abajo es bueno: el
hormiguero esta en el borde inferior y las hormigas comen hacia arriba, asi que
solo alcanzan el frente del cuadro. Eliges una caja de color, ocupa una de las
cinco ranuras y se queda ahi hasta completar su carga. Si todavia no encuentra
todos sus cubos, espera y te ocupa sitio. Eso convierte el juego en decidir un
orden con un buffer de cinco, que es planificacion con anticipacion.

Los estorbos que suben la dificultad: caja doble (ocupa dos ranuras), caja
congelada (no abre hasta completar unas cuantas), cubos pegados (van juntos en
la misma caja), zona tapiada (necesita el martillo) y ranuras encadenadas.
Ademas solo tienes a mano las primeras cajas de la cola.

Lo que se quedo fuera a proposito: temporizadores, vidas, anuncios y mejoras de
pago. Y **deshacer es libre e ilimitado**, que en el original es una mejora que
se compra: el juego es planificar, y para planificar hay que poder probar.

Aqui la garantia no es "solucion unica", porque sirven varios ordenes. Es
**siempre se puede terminar**, y se consigue al reves: el nivel se construye a
partir de una partida ya ganada. Se dibuja el cuadro, se juega solo con las
cinco ranuras y se apunta el orden en que se abrieron las cajas. Ese orden es
el testigo. Despues se colocan los estorbos y **se repite el testigo sobre el
nivel ya con estorbos**: si no gana, el nivel no sale. Asi la garantia no
depende de que el razonamiento sobre cada estorbo sea perfecto, sino de una
comprobacion.

### Infinitos

Las semillas son cadenas de 32 bits en base 36 sacadas al azar, asi que puedes
pedir puzzles sin fin sin repetir. La prueba genera 300 sudokus seguidos y
comprueba que no hay dos iguales. Y como todo sale de la semilla, la misma
semilla devuelve siempre el mismo puzzle: el numero que ves arriba (`#A3KF2P1`)
sirve para volver a uno que te gusto.

### Dos cosas que conviene saber

- **Kakuro sale con unos pocos digitos a la vista.** Un kakuro de sumas al azar
  casi nunca tiene solucion unica sin ayuda. El generador afina las sumas para
  que sean lo mas restrictivas posible y despues deja el minimo de digitos
  revelados que hace falta. El de periodico, hecho a mano, no los necesita.
- **Killer tambien deja algunas pistas** por el mismo motivo.

## Estructura

```
index.html                 Portada: sesion de hoy, racha y catalogo
juegos/
  rejilla.html             Los siete juegos de rejilla
  picross.html             Nonograma 2D y Picross 3D
  hormigas.html            Hormigas
  ortografia.html          Los tres modos de ortografia
  atencion.html            Los seis juegos de atencion
  progreso.html            Historial, racha y palabras que se resisten
assets/
  css/app.css              Tokens y componentes comunes
  css/rejilla.css          Rejillas y teclado
  css/ortografia.css       Preguntas y opciones
  css/atencion.css         Los seis juegos de atencion
  js/rng.js                Generador aleatorio con semilla
  js/catalogo.js           Nombres y descripciones de los juegos
  js/motor.js              Solver, solver logico y generador
  js/variantes.js          Como se arma cada juego de rejilla
  js/worker-motor.js       Generacion en segundo plano
  js/rejilla-ui.js         Interfaz de rejilla: notas, deshacer, pistas
  js/core.js               Guardado, racha, cronometro, paneles
  js/ortografia.js         Modos y caja de Leitner
  js/entrenamiento.js      Los seis juegos de atencion
  js/nono.js               Nonograma 2D y picross 3D
  js/nono-ui.js            Rejilla con pistas, capas y vista isometrica
  js/worker-nono.js        Generacion de figuras en segundo plano
  js/hormigas.js           Reglas, estorbos y testigo de Hormigas
  js/hormigas-ui.js        Cuadro, bandeja y estante
  icon.svg
data/
  palabras.json            Banco de ortografia              (se edita)
  lecturas.json            Textos de lectura                (se edita)
  bundle.js                Lo anterior para el navegador    (generado)
tools/
  build_palabras.py        Genero el banco inicial (una vez)
  build_bundle.py          json -> js
  test_engine.mjs          Motor y generador
  test_garantia.mjs        La garantia: nunca falla, siempre unica
  test_picross.mjs         Nonograma 2D y picross 3D
  test_hormigas.mjs        Hormigas: reglas, estorbos y testigo
  test_ui.mjs              Interfaz de rejillas
  test_ortografia.mjs      Ortografia y repaso espaciado
  test_atencion.mjs        Los seis juegos de atencion
  test_app.mjs             Portada, progreso y coherencia del conjunto
sw.js                      Cache offline
```

> **Importante.** El navegador lee `data/bundle.js`, no los `.json`. Los
> `.json` son la fuente que se edita a mano. Despues de tocarlos, ejecuta
> siempre:
>
> ```bash
> python tools/build_bundle.py
> ```

## Mantenimiento

### Anadir palabras al banco de ortografia

Edita `data/palabras.json` y vuelve a generar el bundle. Hay tres formas.

**Letra que falta.** `hueco` son las posiciones que se tapan, y la opcion
correcta tiene que reconstruir la palabra exacta.

```json
{
  "id": "l-cocina", "tipo": "letra", "palabra": "cocina",
  "hueco": [2, 3], "opciones": ["c", "s"], "correcta": 0,
  "regla": "Cocina va con c.", "ejemplos": ["cocinero"],
  "nivel": 2, "tema": "s/c/z"
}
```

**Par confuso.** El hueco se marca con `___`.

```json
{
  "id": "p-echo", "tipo": "par", "frase": "Te ___ de menos.",
  "opciones": ["echo", "hecho"], "correcta": 0,
  "regla": "'Echo' viene de echar. 'Hecho' viene de hacer.",
  "nivel": 2, "tema": "par confuso"
}
```

**Tilde.** `correcta` es la posicion de la vocal que la lleva, o `null` si no
lleva ninguna.

```json
{
  "id": "t-arbol", "tipo": "tilde", "palabra": "arbol", "correcta": 0,
  "regla": "Grave terminada en l: lleva tilde.", "nivel": 2, "tema": "tilde"
}
```

El banco inicial se escribio con `tools/build_palabras.py`. Ese script
sobreescribe `palabras.json` entero, asi que una vez que anadas cosas a mano,
no lo vuelvas a correr.

### Anadir textos de lectura

Edita `data/lecturas.json`. Cada texto necesita titulo, al menos cien palabras
y tres preguntas o mas. En el archivo la respuesta correcta va la primera; la
app baraja las opciones en cada partida, asi que no se puede acertar por la
posicion.

### Comprobar que todo sigue bien

```bash
npm install          # solo la primera vez: instala jsdom para las pruebas
npm test             # 459 comprobaciones, unos cinco minutos
npm run test:garantia   # solo la garantia, en version dura
npm run test:completo   # genera 30 puzzles por juego y nivel, tarda mas
```

Las pruebas comprueban, entre otras cosas:

- Que todo puzzle generado tiene **exactamente una** solucion.
- Que los que no son experto se resuelven **sin adivinar**.
- Que la generacion **nunca devuelve nada**, ni con 0 ms de presupuesto, ni en
  tandas de 60 seguidos por juego.
- Que 300 sudokus seguidos no repiten ninguno.
- Que partir jaulas de kenken conserva la unicidad y la cobertura.
- Que las pistas de un nonograma salen de verdad de su figura, y que resolver
  solo con ellas lleva a la figura.
- Que en Hormigas el testigo gana el 100% de los niveles, incluso forzando
  todos los estorbos muy por encima de lo normal.
- Que en Hormigas jugando al azar a veces se pierde: si no se pudiera perder,
  no habria ninguna decision que tomar.
- Que las jaulas de killer y kenken cubren la rejilla, son conexas y cuadran.
- Que la interfaz escribe, borra, anota, deshace y detecta el final.
- Que la caja de Leitner sube, baja y respeta los plazos.
- Que ningun HTML pide un archivo que no existe.
- Que el service worker lista todo lo que hace falta sin conexion.
- Que la app aguanta el origen `file://`, donde el navegador prohibe
  `localStorage`, `history` y los workers. Esa es la promesa del doble clic.

Las de interfaz corren la pagina de verdad dentro de jsdom y tocan botones,
asi que cazan fallos que leyendo el codigo no se ven.

### Despues de cambiar archivos

Sube el numero de version en `sw.js`:

```js
const CACHE = 'neuronator-v2';
```

Si no lo haces, los telefonos que ya visitaron la pagina siguen viendo la
version antigua.

## Privacidad

Todo lo que juegas se guarda en `localStorage`, en el propio telefono. No hay
servidor, no hay cuenta y no sale nada del dispositivo. En Progreso hay un
boton para borrarlo todo.
