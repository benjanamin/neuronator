# Neuronator

Juegos para recuperar atencion, memoria de trabajo y seguridad ortografica.
Pensado para el telefono, en tandas cortas. Sin anuncios, sin cuenta, sin
notificaciones y sin conexion.

Es una aplicacion, no una pagina que se hojea: ocupa la pantalla entera, solo
se desplaza el panel que toca, y no rebota, no recarga al tirar hacia abajo ni
hace zoom con dos toques.

Dieciseis juegos repartidos en cuatro bloques:

| Bloque | Juegos |
|---|---|
| Rejillas | Sudoku clasico, Killer, KenKen, Termometros, Mayor que, Kakuro, Binairo |
| Figuras | Nonograma 2D, Picross 3D, Hormigas |
| Palabras | Ortografia: letra que falta, par confuso, tildes |
| Atencion | N-back, Stroop, calculo en cadena, lectura y retencion, ruta alternante, secuencia espacial |

## Que es una app y no una pagina

La diferencia no es estetica. Una pagina rebota al llegar al final, se deja
seleccionar entera, hace zoom con dos toques y se recarga si tiras hacia abajo.
Dentro de un juego nada de eso tiene sentido, y todo rompe la concentracion.

- El armazon ocupa la pantalla exacta (`100%` de alto, `overflow: hidden`), y
  solo se desplaza el panel que corresponde.
- Barra de abajo con tres secciones: **Hoy**, **Juegos** y **Progreso**. En la
  zona del pulgar, que es donde se toca.
- Las pantallas de juego van a pantalla completa, sin barra, con su flecha de
  volver al catalogo.
- El manifest pide `fullscreen`, con `standalone` de reserva.
- Nada de rebote (`overscroll-behavior: none`), nada de zoom por pellizco, y
  solo se puede seleccionar el texto que de verdad se lee.

## three.js: donde se usa y donde no

Se usa **vendorizado en el propio repositorio** (`assets/vendor/`), nunca desde
un CDN, porque la app tiene que funcionar sin conexion.

La version es **r148 a proposito**: es la ultima que trae build UMD. Las
modernas son solo modulos ES, y eso obligaria a `<script type="module">`, que
el navegador bloquea en `file://` y se cargaria el doble clic. Para dibujar
cubos y moverlos, r148 tiene todo.

| Juego | Usa three.js | Por que |
|---|---|---|
| Picross 3D | Si | Se juega sobre el bloque: numeros en las caras, tocar rompe, arrastrar gira. |
| Hormigas | Si | Los cubos se los llevan unas hormigas. Sin eso no se ve que esta sacando cada caja. |
| Nonograma 2D | No | Es una rejilla plana. El 3D no anade nada y pesa 600 KB. |
| Rejillas de numeros | No | Lo mismo. |
| Juegos de atencion | No | Lo mismo. |

En los dos que si lo usan, la camara es **ortografica**, no en perspectiva.
Con perspectiva los cubos de atras encogen, y fallar el toque se vuelve facil:
es la queja que arrastran los juegos de cubos en movil. Ortografica, todos los
cubos miden igual miren donde miren.

**Y si no hay WebGL no pasa nada.** Los modulos comprueban antes de empezar y
devuelven `null`. Picross 3D pasa a la capa plana y la partida es la misma.

### Picross 3D: se juega sobre el bloque

Antes el bloque solo se miraba y se jugaba en una capa plana. Se probo y se
juega peor: la gracia del juego es el bloque. Ahora (`nono-bloque.js`):

- Cada cubo lleva en sus caras el numero de las tres lineas que lo cruzan.
  Circulo: dos trozos. Cuadrado: tres o mas.
- Tocar un cubo lo rompe o lo pinta, segun el modo. Un cubo pintado no se
  rompe. Romper un cubo de la figura no se deja: parpadea en rojo.
- Arrastrar gira. Rueda o pellizco acerca. El corte quita capas por un eje
  para ver y tocar el interior.
- Una linea cuyo resto en pie ya cumple su pista apaga su numero.
- Con raton: contorno bajo el puntero, boton derecho para el otro modo,
  barra espaciadora para cambiar de modo, flechas para girar.

Para no fallar el toque: camara ortografica, y un toque solo cuenta si el dedo
casi no se movio. Si se movio, era un giro.

## La maquetacion se comprueba en un navegador de verdad

Esta es la leccion mas cara del proyecto. Durante mucho tiempo las pruebas de
interfaz corrian en jsdom, que **no calcula CSS**: comprueba que los elementos
existan, no que quepan. Todo lo que tiene que ver con tamanos (que el teclado
se vea, que no haya scroll lateral, que los botones se puedan tocar) estaba
sin verificar, y en el telefono se notaba.

`tools/test_layout.mjs` abre Chrome de verdad a 360x640 y a 390x844, carga las
doce pantallas y mide: scroll lateral, mandos cortados, elementos fuera de la
pantalla, tamano de los objetivos tactiles y si el juego llego a arrancar. Con
`--fotos` guarda capturas en `tools/capturas/` para poder mirarlas.

Usa el Chrome que ya este instalado en la maquina; no baja otro.

Lo que encontro la primera vez que se ejecuto:

- **`.wrap` medía 602 px en una pantalla de 360.** Es un hijo flex de `body`, y
  un margen automatico en el eje transversal anula el estirado: sin estirar, el
  ancho pasa a ser el del contenido. Todo lo de dentro se iba a la derecha y se
  cortaba. Se arregla con `width: 100%`.
- **Los mandos se salian por abajo.** Los contenedores de juego pedian
  `100dvh` dentro de un panel con `overflow: hidden`, asi que no aparecia barra
  de desplazamiento: se recortaba, y al teclado no habia forma de llegar.
- **La pagina de Picross no arrancaba.** El modulo nombraba `window` y dentro
  de un worker no existe. jsdom no tiene workers, asi que siempre tomaba el
  camino alternativo y el fallo nunca aparecia.
- **El navegador de capas de Picross 3D estaba fuera de la pantalla**, por un
  contenedor flex en fila dentro de otro.
- **El boton de menu salia con el fondo gris del navegador**, porque su estilo
  se habia escrito pensando en un enlace.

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
- **Mandos de las rejillas:** herramientas en columna a la izquierda (notas,
  deshacer, borrar, pista) y un teclado 3x3 a la derecha, como un bloque del
  sudoku. En pantalla ancha los mandos van al lado de la rejilla.
- **Dificultad y juego en una hoja**, que abre el chip de la barra. Las reglas
  y "comprobar" viven en el menu: no hay texto fijo bajo la rejilla.
- **Marcar errores al instante viene apagado.** Comprobar es a peticion.
  Corregir sobre la marcha quita el trabajo de comprobar, que es parte del
  ejercicio.
- **Sin presion de tiempo por defecto.** El reloj se puede ocultar. La prisa
  sube la carga mental.
- **Sin rachas culposas.** Perder un dia no borra nada ni muestra alarmas.
- **Movimiento solo donde explica algo**, corto, y nada si el sistema pide
  `prefers-reduced-motion`. Al entrar en un juego, la pantalla llega por la
  derecha; al volver, el catalogo llega por la izquierda. Las hojas suben
  desde abajo y bajan al cerrar. Un tablero nuevo aparece con un fundido.
  Lo hace el navegador (`@view-transition`) donde sabe; donde no, un fundido
  a mano (`assets/js/transicion.js`).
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

### Picross 3D juega en cajas, no en cubos

Es lo que hace el juego original, y se ve en sus medidas: Boxer 3x2x4,
Teckel 7x3x4, Uvas 5x3x7, Tucan 9x4x8, Piano 7x7x6. Muchas llevan un eje muy
fino a proposito (Camello 5x1x5, Trebol 7x1x7, Planeador 7x7x2): son
relieves, y se reconocen mejor que un cubo macizo del mismo volumen. El tope
de diez por eje sale de que mas alla no se acierta a tocar el cubo que
quieres.

Aqui los tres ejes van por su cuenta y el tamano se mide en celdas: de 60 a
125 en facil y de 192 a 448 en experto. Antes eran cubos de lado 3 a 6, y un
cubo de lado 3 son 27 celdas, donde no cabe ninguna figura reconocible.

El limite no fue el motor, que genera una caja de mil celdas en 40 ms. Fue la
pantalla: con nueve columnas al lado de la vista del solido salian celdas de
18 px. Por eso con cajas grandes la rejilla se queda el ancho entero, el
solido baja a una tira, la dificultad vive en el menu y la celda nunca baja
de 22 px. (Esto vale para la capa plana, que hoy es el respaldo sin WebGL.) Si no cabe, se nota en el tamano de la caja, no en el del dedo.

`data/modelos.json` trae 17 modelos con volumen de verdad, por temas como los
del original. Un relieve extruido se reconoce de frente pero al girarlo sigue
siendo un dibujo con grosor; estos tienen forma por los tres lados.

En el nonograma los tableros son los de las apps del genero: hasta 10, 15, 20
y 25 por lado segun el nivel. Antes el tope era 13, porque la rejilla tenia que
caber entera en una pantalla de 360 px y con quince columnas las celdas salian
de 19 px. Ahora no tiene que caber: la rejilla va en una vista que se
desplaza, con las pistas fijas arriba y a la izquierda. Un dedo pinta, dos
dedos acercan y mueven, y un boton alterna entre ver todo y acercar. Si el
tablero cabe con celdas de 26 px o mas, el boton no aparece.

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

### Picross 3D: no todas las pistas a la vista

Con una pista en cada linea, el bloque salia lleno de ceros: un relieve de
8x8x3 traia 28 ceros de 112 pistas, y un cero se resuelve sin pensar. El
original no ensena todas las pistas: muchas caras van en blanco, y cuantas
depende de la dificultad.

Aqui se tapan de una en una, ceros primero, hasta el 30 % de las pistas en
facil y el 65 % en experto. Cada tapa se queda solo si el puzzle se sigue
resolviendo igual: con logica si antes bastaba, o con solucion unica. La
ultima pista con circulo o cuadrado no se tapa nunca. En las pruebas quedan
menos de la mitad de los ceros.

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

### Los dibujos son dibujos

En Hormigas y en el nonograma, las figuras no son manchas al azar: salen de una
biblioteca de pixel art (`data/figuras.json`), con su nombre. Limpiar una fresa
se entiende; limpiar una mancha, no.

Hay **55 dibujos**, 27 de ellos pequenos para que tambien haya figura en los
tableros de 5x5 y en los cubos chicos.

En el nonograma se echa a cara o cruz una vez por puzzle: o sale un dibujo de
la biblioteca, o sale una figura generada. El dibujo sale 9 de cada 10 veces.

El nonograma 2D tiene ademas su propia biblioteca, `data/pixeles.json`: 27
dibujos de 7 a 13 pixeles, que caen en facil y medio. Los tableros grandes
salen de las laminas de Hormigas en silueta, a 10, 15, 20 y 25 de lado. Desde
15, donde se tocan dos colores queda una celda vacia: los ojos, las manchas y
las rayas se leen como un dibujo de lineas y no como un borron. Tres reglas:

- **La rejilla mide lo que mide el dibujo.** Cada dibujo se recorta a su caja,
  asi que la rejilla puede salir rectangular (13x9, 11x12). Antes se centraba
  en un cuadrado fijo y sobraban filas y columnas en 0.
- **Ninguna linea en 0.** Una figura generada con una fila o columna vacia se
  descarta. Una linea en 0 no tiene nada que deducir.
- **Al terminar sale en color.** Cada letra del dibujo es un color de la
  paleta. Al resolver, la rejilla se apaga y queda el dibujo con sus colores.

En Picross 3D no se modelan voxeles a mano: con lado 4 o 5 no hay sitio y no
se reconoceria nada. Lo que se hace es **poner la silueta en relieve**, dando
mas grosor a la parte de dentro que al borde. Queda un volumen de verdad, y al
girarlo se ve que es un gato y no un ladrillo. Con lado 3 y 4 no cabe ningun
dibujo, asi que ahi todo es generado. Conviene saber la contrapartida
honesta: **los dibujos de la biblioteca se repiten**, porque son catorce. La
variedad sin fin vive en las figuras generadas, y en los tamanos pequenos
(5x5) no cabe ningun dibujo, asi que ahi todo es generado.

Anadir dibujos es editar `data/figuras.json` (o `data/pixeles.json`, solo
nonograma) y correr `build_bundle.py`. Cada
letra es un color de la paleta y el punto es hueco.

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

El cuadro se dibuja en 3D y los cubos **no caen**: sale una hormiga del
hormiguero por cada cubo, lo carga y se lo lleva. Eso no es adorno, es la unica
pista visual de que esta sacando cada caja y por donde entra. Cada hormiga
lleva el abdomen del color de su caja y anda con seis patas.

**Se come primero lo mas cercano al hormiguero.** De los cubos al alcance, una
caja toma antes los que tienen la ruta mas corta desde el hormiguero, por el
camino de fuera. Antes se ordenaban por posicion en el tablero, y una caja se
llevaba lo de arriba a la izquierda aunque tuviera cubos al lado.

Hay **53 laminas** (`tools/build_laminas.py`), de animales, comida y objetos.
En facil pueden salir 35, porque alli una lamina tiene como mucho seis
colores. La que toca desbloquear no se repite hasta que han salido las demas
(`Neuro.sinRepetir`).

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
  todos.html               Catalogo de los dieciseis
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
  js/transicion.js         Transiciones entre pantallas (va en el <head>)
  js/ortografia.js         Modos y caja de Leitner
  js/entrenamiento.js      Los seis juegos de atencion
  js/nono.js               Nonograma 2D y picross 3D
  js/nono-ui.js            Rejilla con pistas, capas y vista isometrica
  js/worker-nono.js        Generacion de figuras en segundo plano
  js/hormigas.js           Reglas, estorbos y testigo de Hormigas
  js/hormigas-ui.js        Cuadro, bandeja y estante
  js/hormigas-3d.js        El cuadro en 3D y las hormigas
  js/nono-3d.js            El solido de picross 3D
vendor/
  three.min.js             three.js r148, build UMD (no es de un CDN)
  icon.svg
data/
  palabras.json            Banco de ortografia              (se edita)
  lecturas.json            Textos de lectura                (se edita)
  modelos.json             Modelos 3D de Picross        (se edita)
  figuras.json             Dibujos de pixel art             (se edita)
  pixeles.json             Dibujos grandes del nonograma    (se edita)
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
  test_shikaku.mjs         Shikaku: particion, garantia e interfaz
  test_layout.mjs          Maquetacion en Chrome, a tamano de telefono
  medir.mjs                Sonda: imprime la geometria de una pantalla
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

Hay **40 textos**, de unas 220 palabras cada uno. El numero importa mas de lo
que parece. Un texto de lectura repetido no solo aburre: lo contestas de
memoria, asi que el ejercicio deja de medir comprension y no te enteras. Por
eso la app no repite ninguno hasta que han salido todos los demas
(`Neuro.sinRepetir`). Con azar puro y diez textos, a la cuarta sesion habia un
cincuenta por ciento de repetir.

Los textos van con las tildes puestas. Es contenido de una app para recuperar
seguridad ortografica: leer castellano sin tildes es leer castellano mal
escrito.

### Comprobar que todo sigue bien

```bash
npm install          # solo la primera vez: instala jsdom para las pruebas
npm test             # 870 comprobaciones, unos diez minutos
npm run test:layout     # solo la maquetacion, y guarda capturas

# Y lo mismo contra lo que ya esta publicado, que es lo que abre el telefono:
node tools/test_layout.mjs --origen=https://benjanamin.github.io/neuronator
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
- Que en Hormigas jugando mal a proposito se pierde, mientras el testigo gana
  esos mismos niveles: si no se pudiera perder, no habria decision que tomar.
- Que los dos modulos de three.js comprueban WebGL y devuelven null si no hay,
  y que la interfaz cae a la version plana sin romperse.
- Que ninguno de los dos usa camara en perspectiva.
- Que la app se comporta como app: sin rebote, sin zoom, con barra de abajo y
  con las pantallas de juego a pantalla completa.
- Que en un telefono de 360x640 **nada se sale de la pantalla**, los mandos
  caben enteros, el tablero no obliga a desplazar y ningun objetivo tactil
  baja del minimo.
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

Vuelve a sellar el service worker:

```sh
python tools/sellar.py
```

El nombre de la cache no es un numero que se suba a mano, es el resumen del
contenido de los archivos que la cache guarda. Si cambia un archivo, cambia el
nombre, y el telefono se baja la version nueva.

Esto era antes un numero manual, y olvidarlo una sola vez dejaba al telefono
sirviendo la version vieja, que se ve exactamente igual que un arreglo que no
funciono. Ahora `npm test` falla y te dice el comando.

## Privacidad

Todo lo que juegas se guarda en `localStorage`, en el propio telefono. No hay
servidor, no hay cuenta y no sale nada del dispositivo. En Progreso hay un
boton para borrarlo todo.
