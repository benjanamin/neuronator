#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Genera el banco inicial de ortografia en data/palabras.json.

Este script escribio el banco la primera vez. A partir de ahora la fuente que
se edita es data/palabras.json. Si lo vuelves a correr, lo sobreescribe.

Notacion: la parte que se oculta va entre corchetes.
    ("escri[b]ir", "v")   ->  se tapa la b, la otra opcion es v
    ("[h]ora", "")        ->  se tapa la h, la otra opcion es no poner nada
"""
import json
import os
import re

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)

# --------------------------------------------------------------- b / v ---

GRUPOS = []


def grupo(regla, ejemplos, palabras, nivel=2, tema=""):
    GRUPOS.append(
        {"regla": regla, "ejemplos": ejemplos, "palabras": palabras, "nivel": nivel, "tema": tema}
    )


grupo(
    "Todo verbo terminado en -bir va con b. Las tres excepciones son hervir, servir y vivir.",
    ["escribir", "recibir", "pero: vivir"],
    [
        ("escri[b]ir", "v"), ("reci[b]ir", "v"), ("su[b]ir", "v"), ("prohi[b]ir", "v"),
        ("perci[b]ir", "v"), ("exhi[b]ir", "v"), ("inscri[b]ir", "v"), ("conce[b]ir", "v"),
        ("descri[b]ir", "v"), ("sucum[b]ir", "v"),
    ],
    tema="b/v",
)

grupo(
    "Las terminaciones -aba, -abas, -abamos del pasado van siempre con b.",
    ["cantaba", "jugabamos"],
    [
        ("canta[b]a", "v"), ("juga[b]a", "v"), ("estudia[b]amos", "v"), ("mira[b]an", "v"),
        ("trabaja[b]a", "v"), ("i[b]a", "v"), ("pensa[b]a", "v"), ("llora[b]as", "v"),
    ],
    nivel=1,
    tema="b/v",
)

grupo(
    "Despues de m siempre va b. Despues de n siempre va v.",
    ["hombro, tambien", "enviar, invierno"],
    [
        ("hom[b]ro", "v"), ("tam[b]ien", "v"), ("cam[b]io", "v"), ("som[b]ra", "v"),
        ("em[b]argo", "v"), ("en[v]iar", "b"), ("in[v]ierno", "b"), ("con[v]ersar", "b"),
        ("in[v]itar", "b"), ("in[v]estigar", "b"), ("con[v]enio", "b"), ("en[v]ase", "b"),
    ],
    nivel=1,
    tema="b/v",
)

grupo(
    "Van con b las palabras que empiezan por bu-, bur- y bus-.",
    ["buscar", "burbuja"],
    [
        ("[b]uscar", "v"), ("[b]urbuja", "v"), ("[b]uzon", "v"), ("[b]urlar", "v"),
        ("[b]ufanda", "v"), ("[b]urocracia", "v"),
    ],
    tema="b/v",
)

grupo(
    "Van con b los grupos bl y br: no existe vl ni vr en espanol.",
    ["hablar", "abrir"],
    [
        ("ha[b]lar", "v"), ("a[b]rir", "v"), ("pro[b]lema", "v"), ("pala[b]ra", "v"),
        ("pue[b]lo", "v"), ("li[b]ro", "v"), ("po[b]re", "v"), ("nom[b]re", "v"),
        ("som[b]rero", "v"), ("cele[b]rar", "v"),
    ],
    nivel=1,
    tema="b/v",
)

grupo(
    "Van con v los adjetivos terminados en -ava, -ave, -avo, -eva, -evo, -iva, -ivo.",
    ["nuevo", "activo", "suave"],
    [
        ("nue[v]o", "b"), ("acti[v]o", "b"), ("sua[v]e", "b"), ("octa[v]o", "b"),
        ("positi[v]o", "b"), ("creati[v]a", "b"), ("bre[v]e", "b"), ("gra[v]e", "b"),
        ("longe[v]o", "b"), ("decisi[v]o", "b"), ("masi[v]o", "b"), ("nati[v]o", "b"),
    ],
    tema="b/v",
)

grupo(
    "Van con v las formas de los verbos estar, andar, tener e ir en pasado.",
    ["estuvo", "anduvieron", "tuve"],
    [
        ("estu[v]o", "b"), ("tu[v]e", "b"), ("andu[v]ieron", "b"), ("tu[v]iera", "b"),
        ("estu[v]imos", "b"), ("tu[v]ieron", "b"),
    ],
    tema="b/v",
)

grupo(
    "Van con v las palabras que empiezan por vice-, villa-, eva-, eve-, evi- y evo-.",
    ["vicepresidente", "evitar", "evento"],
    [
        ("[v]icepresidente", "b"), ("e[v]itar", "b"), ("e[v]ento", "b"), ("e[v]aluar", "b"),
        ("e[v]idente", "b"), ("e[v]olucion", "b"), ("[v]illano", "b"),
    ],
    tema="b/v",
)

grupo(
    "Estas van con b aunque suenen igual. Conviene aprenderlas de memoria.",
    ["haber", "deber", "beber"],
    [
        ("ha[b]er", "v"), ("de[b]er", "v"), ("be[b]er", "v"), ("ca[b]er", "v"),
        ("sa[b]er", "v"), ("tra[b]ajo", "v"), ("a[b]ogado", "v"), ("go[b]ierno", "v"),
        ("o[b]jetivo", "v"), ("pro[b]ar", "v"), ("ca[b]eza", "v"), ("tam[b]or", "v"),
        ("am[b]iente", "v"), ("de[b]il", "v"), ("ha[b]ito", "v"), ("o[b]ligar", "v"),
    ],
    tema="b/v",
)

grupo(
    "Estas van con v aunque suenen igual. De memoria tambien.",
    ["volver", "vivir", "servir"],
    [
        ("vol[v]er", "b"), ("vi[v]ir", "b"), ("ser[v]ir", "b"), ("her[v]ir", "b"),
        ("di[v]idir", "b"), ("mo[v]er", "b"), ("lle[v]ar", "b"), ("sal[v]ar", "b"),
        ("ol[v]idar", "b"), ("ad[v]ertir", "b"), ("a[v]isar", "b"), ("di[v]ersion", "b"),
        ("ni[v]el", "b"), ("ri[v]al", "b"), ("tra[v]es", "b"), ("uni[v]erso", "b"),
        ("pro[v]echo", "b"), ("con[v]encer", "b"), ("re[v]isar", "b"), ("ser[v]icio", "b"),
    ],
    tema="b/v",
)

# ------------------------------------------------------------- s / c / z ---

grupo(
    "Van con c las palabras terminadas en -cion que vienen de otra con -to o -do.",
    ["atencion (de atento)", "relacion (de relato)"],
    [
        ("aten[c]ion", "s"), ("rela[c]ion", "s"), ("direc[c]ion", "s"), ("can[c]ion", "s"),
        ("educa[c]ion", "s"), ("opera[c]ion", "s"), ("na[c]ion", "s"), ("ac[c]ion", "s"),
        ("emo[c]ion", "s"), ("solu[c]ion", "s"), ("presta[c]ion", "s"), ("inten[c]ion", "s"),
    ],
    nivel=1,
    tema="s/c/z",
)

grupo(
    "Van con s las palabras terminadas en -sion que vienen de otra con -so, -sor o -sivo.",
    ["decision (de decisivo)", "division (de divisor)"],
    [
        ("deci[s]ion", "c"), ("divi[s]ion", "c"), ("televi[s]ion", "c"), ("confu[s]ion", "c"),
        ("expre[s]ion", "c"), ("preci[s]ion", "c"), ("impre[s]ion", "c"), ("ten[s]ion", "c"),
        ("ver[s]ion", "c"), ("pa[s]ion", "c"), ("revi[s]ion", "c"), ("conver[s]ion", "c"),
    ],
    tema="s/c/z",
)

grupo(
    "La z cambia a c delante de e y de i. Por eso lapiz hace lapices.",
    ["lapiz / lapices", "vez / veces"],
    [
        ("lapi[c]es", "z"), ("ve[c]es", "z"), ("lu[c]es", "z"), ("pe[c]es", "z"),
        ("cru[c]es", "z"), ("rai[c]es", "z"), ("vo[c]es", "z"), ("nari[c]es", "z"),
    ],
    nivel=1,
    tema="s/c/z",
)

grupo(
    "Van con c los verbos terminados en -cer y -cir.",
    ["hacer", "conducir"],
    [
        ("ha[c]er", "s"), ("condu[c]ir", "s"), ("cono[c]er", "s"), ("ven[c]er", "s"),
        ("cre[c]er", "s"), ("tradu[c]ir", "s"), ("produ[c]ir", "s"), ("na[c]er", "s"),
        ("mere[c]er", "s"), ("ofre[c]er", "s"),
    ],
    tema="s/c/z",
)

grupo(
    "Van con s los adjetivos terminados en -oso y -osa.",
    ["famoso", "hermosa"],
    [
        ("famo[s]o", "c"), ("hermo[s]a", "c"), ("curio[s]o", "c"), ("peligro[s]o", "c"),
        ("nervio[s]o", "c"), ("valio[s]o", "c"), ("gracio[s]o", "c"), ("asombro[s]o", "c"),
    ],
    nivel=1,
    tema="s/c/z",
)

grupo(
    "Van con s las terminaciones -ismo, -ista, -esa, -isa y -ense.",
    ["artista", "turismo"],
    [
        ("arti[s]ta", "c"), ("turi[s]mo", "c"), ("deporti[s]ta", "c"), ("reali[s]mo", "c"),
        ("france[s]a", "c"), ("poeti[s]a", "c"), ("costarricen[s]e", "c"),
    ],
    tema="s/c/z",
)

grupo(
    "Van con c los diminutivos -cito, -cita, -cillo y -cilla.",
    ["panecillo", "cochecito"],
    [
        ("pane[c]illo", "s"), ("coche[c]ito", "s"), ("pie[c]ecita", "s"), ("luce[c]ita", "s"),
        ("pobre[c]ito", "s"), ("sole[c]ito", "s"),
    ],
    tema="s/c/z",
)

grupo(
    "Estas van con c aunque suenen igual. Conviene fijarlas una a una.",
    ["cocina", "ciudad"],
    [
        ("con[c]iencia", "s"), ("co[c]ina", "s"), ("[c]iudad", "s"), ("de[c]ir", "s"),
        ("pre[c]io", "s"), ("ofi[c]ina", "s"), ("espe[c]ial", "s"), ("sufi[c]iente", "s"),
        ("ne[c]esario", "s"), ("ejer[c]icio", "s"), ("cono[c]imiento", "s"), ("na[c]ional", "s"),
        ("so[c]iedad", "s"), ("edifi[c]io", "s"), ("ini[c]io", "s"),
        ("cien[c]ia", "s"), ("silen[c]io", "s"), ("pa[c]iencia", "s"),
        ("ter[c]io", "s"),
    ],
    tema="s/c/z",
)

grupo(
    "Estas van con s aunque suenen igual.",
    ["seguro", "sencillo"],
    [
        ("[s]eguro", "c"), ("[s]encillo", "c"), ("an[s]iedad", "c"), ("conver[s]ar", "c"),
        ("univer[s]idad", "c"), ("nece[s]itar", "c"), ("per[s]ona", "c"), ("ca[s]i", "c"),
        ("ba[s]e", "c"), ("ca[s]o", "c"), ("rie[s]go", "c"), ("respon[s]able", "c"),
        ("suce[s]ivo", "c"), ("profe[s]ional", "c"), ("inten[s]o", "c"),
        ("expan[s]ion", "c"),
    ],
    tema="s/c/z",
)

grupo(
    "Van con z delante de a, o y u. Nunca ze ni zi, salvo rarezas como zeta.",
    ["zapato", "razon"],
    [
        ("[z]apato", "s"), ("ra[z]on", "s"), ("cora[z]on", "s"), ("ca[z]ar", "s"),
        ("empe[z]ar", "s"), ("fuer[z]a", "s"), ("ri[z]o", "s"), ("tro[z]o", "s"),
        ("almuer[z]o", "s"), ("cabe[z]a", "s"),
    ],
    tema="s/c/z",
)

# ----------------------------------------------------------------- g / j ---

grupo(
    "Van con g los verbos terminados en -ger y -gir. Tejer y crujir son la excepcion.",
    ["proteger", "dirigir", "pero: tejer"],
    [
        ("prote[g]er", "j"), ("diri[g]ir", "j"), ("reco[g]er", "j"), ("ele[g]ir", "j"),
        ("exi[g]ir", "j"), ("corre[g]ir", "j"), ("sur[g]ir", "j"),
    ],
    tema="g/j",
)

grupo(
    "Van con j las palabras terminadas en -aje y -eje.",
    ["mensaje", "paisaje"],
    [
        ("mensa[j]e", "g"), ("paisa[j]e", "g"), ("via[j]e", "g"), ("gara[j]e", "g"),
        ("equipa[j]e", "g"), ("persona[j]e", "g"), ("porcenta[j]e", "g"), ("cora[j]e", "g"),
    ],
    nivel=1,
    tema="g/j",
)

grupo(
    "Van con g las palabras con gen, gene y geo.",
    ["general", "gente", "geografia"],
    [
        ("[g]eneral", "j"), ("[g]ente", "j"), ("[g]eografia", "j"), ("ori[g]en", "j"),
        ("ima[g]enes", "j"), ("ur[g]ente", "j"), ("inteli[g]ente", "j"),
    ],
    tema="g/j",
)

grupo(
    "Van con j cuando el verbo original no lleva ni g ni j: dije, trajo, condujo.",
    ["dijo (de decir)", "trajo (de traer)"],
    [
        ("di[j]o", "g"), ("tra[j]o", "g"), ("condu[j]o", "g"), ("di[j]eron", "g"),
        ("tradu[j]o", "g"), ("produ[j]eron", "g"),
    ],
    tema="g/j",
)

# --------------------------------------------------------------------- h ---

grupo(
    "La h no suena, pero esta. Todas las formas de haber la llevan.",
    ["he, has, ha, hemos"],
    [
        ("[h]aber", ""), ("[h]ay", ""), ("[h]emos", ""), ("[h]abia", ""),
        ("[h]ubo", ""), ("[h]acer", ""), ("[h]echo", ""),
    ],
    nivel=1,
    tema="h",
)

grupo(
    "Llevan h las palabras que empiezan por hie-, hue-, hia- y hui-.",
    ["hielo", "hueso", "huir"],
    [
        ("[h]ielo", ""), ("[h]ueso", ""), ("[h]uevo", ""), ("[h]uir", ""),
        ("[h]uella", ""), ("[h]ierro", ""), ("[h]uerta", ""),
    ],
    tema="h",
)

grupo(
    "Llevan h estas, sin regla que valga. De memoria.",
    ["hola", "hora", "humano"],
    [
        ("[h]ola", ""), ("[h]ora", ""), ("[h]umano", ""), ("[h]istoria", ""),
        ("[h]ospital", ""), ("[h]ermano", ""), ("[h]abitacion", ""), ("[h]ambre", ""),
        ("[h]erramienta", ""), ("[h]ogar", ""), ("[h]umedad", ""), ("[h]orario", ""),
        ("a[h]ora", ""), ("a[h]i", ""), ("za[h]ori", ""), ("pro[h]ibir", ""),
    ],
    tema="h",
)

# ----------------------------------------------------------------- ll / y ---

grupo(
    "Van con ll las palabras terminadas en -illo, -illa, -ello y -ella.",
    ["bolsillo", "estrella"],
    [
        ("bolsi[ll]o", "y"), ("estre[ll]a", "y"), ("cuchi[ll]o", "y"), ("semi[ll]a", "y"),
        ("cue[ll]o", "y"), ("bote[ll]a", "y"), ("pasi[ll]o", "y"), ("meji[ll]a", "y"),
    ],
    nivel=1,
    tema="ll/y",
)

grupo(
    "Van con y las formas de los verbos cuyo infinitivo no lleva ni ll ni y.",
    ["oyo (de oir)", "cayo (de caer)"],
    [
        ("ca[y]o", "ll"), ("le[y]o", "ll"), ("o[y]o", "ll"), ("constru[y]o", "ll"),
        ("hu[y]o", "ll"), ("conclu[y]o", "ll"),
    ],
    tema="ll/y",
)

grupo(
    "Estas van con y: la conjuncion y, y las palabras que acaban en y.",
    ["rey", "hoy", "muy"],
    [
        ("ma[y]or", "ll"), ("a[y]udar", "ll"), ("a[y]er", "ll"), ("pro[y]ecto", "ll"),
        ("in[y]eccion", "ll"), ("le[y]es", "ll"),
    ],
    tema="ll/y",
)

# ------------------------------------------------------------------ otras ---

grupo(
    "Se escribe cc cuando la palabra de la familia lleva -ct-.",
    ["accion (de acto)", "direccion (de directo)"],
    [
        ("a[cc]ion", "c"), ("dire[cc]ion", "c"), ("produ[cc]ion", "c"), ("corre[cc]ion", "c"),
        ("sele[cc]ion", "c"), ("instru[cc]ion", "c"), ("redu[cc]ion", "c"),
    ],
    nivel=3,
    tema="cc",
)

grupo(
    "Se escribe r fuerte con rr solo entre vocales. Al principio o tras n, l, s basta una r.",
    ["perro, pero alrededor"],
    [
        ("pe[rr]o", "r"), ("ca[rr]o", "r"), ("tie[rr]a", "r"), ("co[rr]er", "r"),
        ("al[r]ededor", "rr"), ("en[r]edar", "rr"), ("sub[r]ayar", "rr"), ("hon[r]a", "rr"),
    ],
    nivel=3,
    tema="r/rr",
)

grupo(
    "Van con x, no con s, aunque la x suene floja.",
    ["explicar", "experto"],
    [
        ("e[x]plicar", "s"), ("e[x]perto", "s"), ("e[x]tranjero", "s"), ("e[x]celente", "s"),
        ("e[x]presion", "s"), ("te[x]to", "s"), ("conte[x]to", "s"), ("e[x]amen", "s"),
    ],
    nivel=3,
    tema="x/s",
)

# ----------------------------------------------------------- pares confusos ---

PARES = [
    ("La ___ rompio contra las rocas.", "ola", "hola",
     "'Ola' es del mar. 'Hola' es el saludo."),
    ("Le dije ___ al entrar.", "hola", "ola",
     "'Hola' es el saludo. 'Ola' es del mar."),
    ("Esperamos ___ el lunes.", "hasta", "asta",
     "'Hasta' es la preposicion. 'Asta' es el palo de la bandera."),
    ("La bandera ondea en el ___.", "asta", "hasta",
     "'Asta' es el palo. 'Hasta' es la preposicion."),
    ("La piscina es muy ___.", "honda", "onda",
     "'Honda' es profunda. 'Onda' es la del agua o la radio."),
    ("Captamos la ___ de radio.", "onda", "honda",
     "'Onda' es la del agua o la radio. 'Honda' es profunda."),
    ("Ya ___ llegado todos.", "han", "an",
     "De haber: he, has, ha, hemos, habeis, han. Siempre con h."),
    ("Voy ___ que pasa con el informe.", "a ver", "haber",
     "'A ver' es mirar o comprobar. 'Haber' es el verbo: tiene que haber una copia."),
    ("Tiene que ___ una copia en el servidor.", "haber", "a ver",
     "'Haber' es el verbo. 'A ver' es mirar."),
    ("Ya ___ el informe y lo mande.", "hice", "ise",
     "De hacer: hice, hiciste, hizo. Siempre con h."),
    ("Te ___ de menos.", "echo", "hecho",
     "'Echo' viene de echar. 'Hecho' viene de hacer: un hecho, lo he hecho."),
    ("Esto esta ___ a mano.", "hecho", "echo",
     "'Hecho' viene de hacer. 'Echo' viene de echar."),
    ("___ dos personas esperando.", "Hay", "Ahi",
     "'Hay' es existencia. 'Ahi' es lugar. 'Ay' es queja."),
    ("Deja la caja ___, al lado de la puerta.", "ahi", "hay",
     "'Ahi' es lugar. 'Hay' es existencia."),
    ("___, me pille el dedo.", "Ay", "Hay",
     "'Ay' es queja. 'Hay' es existencia. 'Ahi' es lugar."),
    ("El ___ de agua reventó.", "tubo", "tuvo",
     "'Tubo' es la pieza. 'Tuvo' viene de tener."),
    ("Ayer ___ que quedarse hasta tarde.", "tuvo", "tubo",
     "'Tuvo' viene de tener. 'Tubo' es la pieza."),
    ("Es un terreno ___, se pierde de vista.", "vasto", "basto",
     "'Vasto' es enorme. 'Basto' es tosco."),
    ("No quiero discutir, ___ resolverlo.", "sino", "si no",
     "'Sino' contrapone. 'Si no' es condicion: si no vienes, aviso."),
    ("___ vienes, avisame.", "Si no", "Sino",
     "'Si no' es condicion. 'Sino' contrapone."),
    ("Dijo que ___ llegaba tarde.", "porque", "por que",
     "'Porque' da la causa. 'Por que' pregunta."),
    ("No entiendo ___ lo hizo asi.", "por que", "porque",
     "'Por que' pregunta. 'Porque' responde."),
    ("Ese es el ___ de la demora.", "porque", "por que",
     "Con articulo delante, 'el porque' es sustantivo: el motivo."),
    ("Haz el trabajo ___ te pidieron.", "que", "qué",
     "Sin tilde cuando no pregunta ni exclama."),
    ("Nos ___ sin avisar.", "halla", "haya",
     "Cuidado: 'halla' es de hallar (encontrar). 'Haya' es de haber. 'Alla' es lugar."),
    ("Ojala ___ terminado para el viernes.", "haya", "halla",
     "'Haya' viene de haber. 'Halla' viene de hallar."),
    ("Vive ___, al otro lado del rio.", "alla", "haya",
     "'Alla' es lugar. 'Haya' viene de haber."),
    ("Me ___ un vaso de agua.", "sirvio", "sirbio",
     "Servir es una de las tres excepciones de -bir: va con v."),
    ("Tengo que ___ el correo todavia.", "revisar", "rebisar",
     "Revisar va con v, de 'vista'."),
    ("Se ___ al segundo intento.", "convencio", "combencio",
     "Despues de n va v: convencer, convenio, conversar."),
    ("El ___ llega el lunes.", "envase", "embase",
     "Despues de n va v. Despues de m va b."),
    ("Esta ___ de trabajo.", "sobrecargado", "sovrecargado",
     "El grupo br siempre va con b: no existe vr en espanol."),
    ("Tengo que ___ la clave.", "cambiar", "canviar",
     "Despues de m siempre va b."),
    ("Hay que ___ el documento.", "adjuntar", "adguntar",
     "Adjuntar va con j."),
    ("No te ___ de la reunion.", "olvides", "olbides",
     "Olvidar va con v."),
    ("El equipo ___ el partido.", "gano", "jano",
     "Ganar va con g."),
    ("Nos ___ la respuesta ayer.", "dieron", "dijeron",
     "'Dieron' es de dar. 'Dijeron' es de decir: con j."),
    ("Ese dato es ___.", "valioso", "balioso",
     "Los adjetivos en -oso van con s, y valioso viene de valor, con v."),
    ("Tiene mucha ___.", "paciencia", "pasiencia",
     "Paciencia va con c, como ciencia."),
    ("Con esa ___ no llegamos.", "actitud", "aptitud",
     "'Actitud' es la disposicion. 'Aptitud' es la capacidad."),
    ("Tiene ___ para el calculo.", "aptitud", "actitud",
     "'Aptitud' es capacidad. 'Actitud' es disposicion."),
    ("Llegaron todos los ___.", "demas", "de mas",
     "'Demas' es el resto. 'De mas' es de sobra: trajeron dos sillas de mas."),
    ("Trajeron dos sillas ___.", "de mas", "demas",
     "'De mas' es de sobra. 'Demas' es el resto."),
    ("Vamos a ___ el presupuesto.", "revisar", "rebisar",
     "Revisar va con v."),
    ("La ___ fue clara.", "decision", "decicion",
     "Decision viene de decisivo: termina en -sion con s."),
    ("Cuida ___ el total.", "sobre todo", "sobretodo",
     "'Sobre todo' es principalmente. 'Sobretodo' es un abrigo largo."),
    ("Lo hizo ___, sin un solo error.", "tan bien", "tambien",
     "'Tan bien' es de ese modo. 'Tambien' es ademas."),
    ("No lo ___ a tiempo.", "hizo", "izo",
     "De hacer: hizo, con h y con z."),
    ("Se ___ el plazo.", "excedio", "esedio",
     "Exceder va con x y con cc."),
    ("Es un problema ___.", "grave", "grabe",
     "Los adjetivos en -ave van con v."),
    ("Me ___ la cabeza.", "duele", "duelle",
     "Doler no lleva ll."),
    ("El ___ esta roto.", "cerrojo", "serrojo",
     "Cerrojo va con c."),
    ("Hay que ___ el pago.", "autorizar", "autorisar",
     "Los verbos en -izar van con z."),
    ("No ___ nada.", "sabia", "savia",
     "'Sabia' es de saber. 'Savia' es el liquido de las plantas."),
    ("Esa planta tiene mucha ___.", "savia", "sabia",
     "'Savia' es el liquido. 'Sabia' es de saber."),
    ("Se ___ en la oficina.", "quedo", "quedó",
     "Sin tilde cuando es 'se quedo' en presente de quedar(se)."),
    ("La ___ del equipo mejoro.", "cohesion", "coecion",
     "Cohesion lleva h intermedia y termina en -sion."),
    ("No le ___ importancia.", "di", "dí",
     "'Di' de dar no lleva tilde: es monosilabo."),
    ("___ lo que piensas.", "Di", "Dí",
     "El imperativo 'di' tampoco lleva tilde."),
]

# ------------------------------------------------------------------ tildes ---
# (palabra con su tilde correcta, regla)
TILDES = [
    ("examen", "Grave terminada en n: no lleva tilde."),
    ("examenes", "Esdrujula: todas llevan tilde. Se escribe examenes con tilde en la primera e."),
    ("facil", "Grave terminada en l: lleva tilde."),
    ("faciles", "Esdrujula: lleva tilde."),
    ("arbol", "Grave terminada en l: lleva tilde."),
    ("arboles", "Esdrujula: lleva tilde."),
    ("cancion", "Aguda terminada en n: lleva tilde."),
    ("canciones", "Grave terminada en s: no lleva tilde."),
    ("corazon", "Aguda terminada en n: lleva tilde."),
    ("corazones", "Grave terminada en s: no lleva tilde."),
    ("joven", "Grave terminada en n: no lleva tilde."),
    ("jovenes", "Esdrujula: lleva tilde."),
    ("imagen", "Grave terminada en n: no lleva tilde."),
    ("imagenes", "Esdrujula: lleva tilde."),
    ("caracter", "Grave terminada en r: lleva tilde."),
    ("caracteres", "Grave terminada en s: no lleva tilde. Y el acento se corre: caracteres."),
    ("rapido", "Esdrujula: lleva tilde."),
    ("musica", "Esdrujula: lleva tilde."),
    ("medico", "Esdrujula: lleva tilde."),
    ("telefono", "Esdrujula: lleva tilde."),
    ("numero", "Esdrujula: lleva tilde."),
    ("ultimo", "Esdrujula: lleva tilde."),
    ("publico", "Esdrujula: lleva tilde."),
    ("practica", "Esdrujula: lleva tilde."),
    ("politica", "Esdrujula: lleva tilde."),
    ("economico", "Esdrujula: lleva tilde."),
    ("analisis", "Esdrujula: lleva tilde."),
    ("credito", "Esdrujula: lleva tilde."),
    ("debito", "Esdrujula: lleva tilde."),
    ("informatica", "Esdrujula: lleva tilde."),
    ("maquina", "Esdrujula: lleva tilde."),
    ("pagina", "Esdrujula: lleva tilde."),
    ("sabado", "Esdrujula: lleva tilde."),
    ("miercoles", "Esdrujula: lleva tilde."),
    ("ademas", "Aguda terminada en s: lleva tilde."),
    ("despues", "Aguda terminada en s: lleva tilde."),
    ("quizas", "Aguda terminada en s: lleva tilde."),
    ("jamas", "Aguda terminada en s: lleva tilde."),
    ("tambien", "Aguda terminada en n: lleva tilde."),
    ("segun", "Aguda terminada en n: lleva tilde."),
    ("avion", "Aguda terminada en n: lleva tilde."),
    ("razon", "Aguda terminada en n: lleva tilde."),
    ("accion", "Aguda terminada en n: lleva tilde."),
    ("atencion", "Aguda terminada en n: lleva tilde."),
    ("informacion", "Aguda terminada en n: lleva tilde."),
    ("cafe", "Aguda terminada en vocal: lleva tilde."),
    ("sofa", "Aguda terminada en vocal: lleva tilde."),
    ("alli", "Aguda terminada en vocal: lleva tilde."),
    ("aqui", "Aguda terminada en vocal: lleva tilde."),
    ("asi", "Aguda terminada en vocal: lleva tilde."),
    ("comio", "Aguda terminada en vocal: lleva tilde."),
    ("salio", "Aguda terminada en vocal: lleva tilde."),
    ("escribio", "Aguda terminada en vocal: lleva tilde."),
    ("feliz", "Aguda terminada en z: no lleva tilde. Solo n, s o vocal la llevan."),
    ("reloj", "Aguda terminada en j: no lleva tilde."),
    ("ciudad", "Aguda terminada en d: no lleva tilde."),
    ("papel", "Aguda terminada en l: no lleva tilde."),
    ("amor", "Aguda terminada en r: no lleva tilde."),
    ("verdad", "Aguda terminada en d: no lleva tilde."),
    ("hospital", "Aguda terminada en l: no lleva tilde."),
    ("mujer", "Aguda terminada en r: no lleva tilde."),
    ("dia", "Hiato: la i debil tonica rompe el diptongo y lleva tilde."),
    ("frio", "Hiato: la i tonica lleva tilde."),
    ("rio", "Hiato: la i tonica lleva tilde."),
    ("pais", "Hiato: la i tonica lleva tilde aunque sea aguda en s."),
    ("maiz", "Hiato: la i tonica lleva tilde."),
    ("raiz", "Hiato: la i tonica lleva tilde."),
    ("oido", "Hiato: la i tonica lleva tilde."),
    ("baul", "Hiato: la u tonica lleva tilde."),
    ("reune", "Hiato: la u tonica lleva tilde."),
    ("continua", "Hiato: la u tonica lleva tilde cuando es el verbo."),
    ("energia", "Hiato: la i tonica lleva tilde."),
    ("policia", "Hiato: la i tonica lleva tilde."),
    ("todavia", "Hiato: la i tonica lleva tilde."),
    ("habia", "Hiato: la i tonica lleva tilde."),
    ("tenia", "Hiato: la i tonica lleva tilde."),
    ("queria", "Hiato: la i tonica lleva tilde."),
    ("casa", "Grave terminada en vocal: no lleva tilde."),
    ("libro", "Grave terminada en vocal: no lleva tilde."),
    ("mesa", "Grave terminada en vocal: no lleva tilde."),
    ("examenes", "Esdrujula: lleva tilde."),
    ("resumen", "Grave terminada en n: no lleva tilde."),
    ("resumenes", "Esdrujula: lleva tilde."),
    ("origen", "Grave terminada en n: no lleva tilde."),
    ("origenes", "Esdrujula: lleva tilde."),
    ("volumen", "Grave terminada en n: no lleva tilde."),
    ("volumenes", "Esdrujula: lleva tilde."),
    ("dificil", "Grave terminada en l: lleva tilde."),
    ("util", "Grave terminada en l: lleva tilde."),
    ("debil", "Grave terminada en l: lleva tilde."),
    ("azucar", "Grave terminada en r: lleva tilde."),
    ("lapiz", "Grave terminada en z: lleva tilde."),
    ("cesped", "Grave terminada en d: lleva tilde."),
    ("album", "Grave terminada en m: lleva tilde."),
]

# Acentos reales de las palabras de arriba, para saber que vocal los lleva.
ACENTOS = {
    "examenes": 2, "facil": 1, "faciles": 1, "arbol": 0, "arboles": 0,
    "cancion": 5, "corazon": 5, "jovenes": 1, "imagenes": 2, "caracter": 3,
    "rapido": 1, "musica": 1, "medico": 1, "telefono": 3, "numero": 1,
    "ultimo": 0, "publico": 1, "practica": 2, "politica": 3, "economico": 4,
    "analisis": 2, "credito": 2, "debito": 1, "informatica": 6, "maquina": 1,
    "pagina": 1, "sabado": 1, "miercoles": 2, "ademas": 4, "despues": 5,
    "quizas": 4, "jamas": 3, "tambien": 5, "segun": 3, "avion": 3,
    "razon": 3, "accion": 4, "atencion": 6, "informacion": 9, "cafe": 3,
    "sofa": 3, "alli": 3, "aqui": 3, "asi": 2, "comio": 4, "salio": 4,
    "escribio": 7, "dia": 1, "frio": 2, "rio": 1, "pais": 2, "maiz": 2,
    "raiz": 2, "oido": 1, "baul": 2, "reune": 2, "continua": 6,
    "energia": 5, "policia": 5, "todavia": 5, "habia": 3, "tenia": 3,
    "queria": 4, "resumenes": 3, "origenes": 2, "volumenes": 3,
    "dificil": 3, "util": 0, "debil": 1, "azucar": 2, "lapiz": 1,
    "cesped": 1, "album": 0,
}

RE_HUECO = re.compile(r"^(.*?)\[(.*?)\](.*)$")


def construir():
    items = []
    vistos = set()

    for g in GRUPOS:
        for entrada in g["palabras"]:
            marcada, alt = entrada[0], entrada[1]
            m = RE_HUECO.match(marcada)
            if not m:
                raise SystemExit("falta el corchete en: " + marcada)
            antes, ok, despues = m.group(1), m.group(2), m.group(3)
            palabra = antes + ok + despues
            ident = "l-" + palabra
            if ident in vistos:
                continue
            vistos.add(ident)
            opciones = [ok, alt]
            items.append(
                {
                    "id": ident,
                    "tipo": "letra",
                    "palabra": palabra,
                    "hueco": [len(antes), len(antes) + len(ok)],
                    "opciones": opciones,
                    "correcta": 0,
                    "regla": g["regla"],
                    "ejemplos": g["ejemplos"],
                    "nivel": g["nivel"],
                    "tema": g["tema"],
                }
            )

    for i, (frase, ok, alt, regla) in enumerate(PARES):
        ident = "p-" + re.sub(r"[^a-z]+", "-", ok.lower()).strip("-") + "-" + str(i)
        items.append(
            {
                "id": ident,
                "tipo": "par",
                "frase": frase,
                "opciones": [ok, alt],
                "correcta": 0,
                "regla": regla,
                "nivel": 2,
                "tema": "par confuso",
            }
        )

    vistas = set()
    for palabra, regla in TILDES:
        if palabra in vistas:
            continue
        vistas.add(palabra)
        items.append(
            {
                "id": "t-" + palabra,
                "tipo": "tilde",
                "palabra": palabra,
                "correcta": ACENTOS.get(palabra, None),
                "regla": regla,
                "nivel": 2,
                "tema": "tilde",
            }
        )

    return items


def main():
    items = construir()
    # Baraja la correcta para que no sea siempre la primera opcion.
    import random

    random.seed(7)
    for it in items:
        if it["tipo"] in ("letra", "par") and random.random() < 0.5:
            it["opciones"].reverse()
            it["correcta"] = 1 - it["correcta"]

    salida = {
        "version": 1,
        "nota": "Fuente editable del banco de ortografia. Despues de tocarla, corre tools/build_bundle.py.",
        "items": items,
    }
    destino = os.path.join(RAIZ, "data", "palabras.json")
    with open(destino, "w", encoding="utf-8") as f:
        json.dump(salida, f, ensure_ascii=False, indent=1)

    por_tipo = {}
    for it in items:
        por_tipo[it["tipo"]] = por_tipo.get(it["tipo"], 0) + 1
    print("escrito", destino)
    print("total", len(items), por_tipo)


if __name__ == "__main__":
    main()
