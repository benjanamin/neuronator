#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Genera data/laminas.json: las laminas de Hormigas.

Hormigas tiene su propia biblioteca. Los dibujos de figuras.json miden de
5x5 a 10x10 porque son para el nonograma, y a ese tamano una lamina no se
reconoce ni da juego. Aqui cada escena se describe con formas en
coordenadas de 0 a 1 y se rasteriza a varios lados (20, 26 y 32 cubos), asi
que la misma escena sirve para todos los niveles sin dibujarla cuatro veces.

Cada lamina llena el cuadro de borde a borde: fondo, figura y contorno de
tinta. Es lo que hace que se lea como un cuadro y no como una figura suelta.

Para el nonograma sale tambien cada escena a 10, 15, 20 y 25 de lado, solo
con la figura: sin fondo y sin contorno. Un nonograma es de dos estados, asi
que el fondo seria una mancha llena sin nada que deducir. A 15 de lado o mas
la silueta lleva ademas sus lineas de dentro (ojos, manchas, rayas) como
huecos de una celda, como un dibujo de linea.

Uso:  python tools/build_laminas.py [--fotos CARPETA]
Despues: python tools/build_bundle.py
"""
import io
import json
import math
import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
DESTINO = os.path.join(RAIZ, "data", "laminas.json")

LADOS = [20, 26, 32]
LADOS_NONO = [10, 15, 20, 25]

# Desde este lado la silueta del nonograma lleva las lineas de dentro.
NONO_LINEAS = 15

# Escenas que a ese lado no se reconocen: las burbujas del pez, el tallo de
# la flor o el rabito de las cerezas son lineas finas y se pierden. Se miro
# una por una con --fotos. A 8 de lado no se reconocia casi ninguna.
# Tambien salen las que dejan una fila o columna vacia dentro de su caja
# (piezas sueltas, como el vapor de la taza), o las que quedan casi macizas.
# A 15 y 20 las bandas finas (arcoiris, la malla de la pina, las uvas) se
# llenan de huecos y ya no se ven.
NONO_FUERA = {
    10: {"pez", "flor", "cerezas", "pastel", "mariquita", "uvas", "paraguas",
         "zanahoria", "huevo", "faro", "montana", "limon", "regalo", "pina",
         "cohete"},
    15: {"pez", "taza", "cerezas", "zanahoria", "helado", "arcoiris", "uvas",
         "mariquita", "caracol", "pina", "cohete", "montana"},
    20: {"barco", "cerezas", "helado", "arcoiris", "pina", "uvas", "montana"},
    25: {"taza", "helado", "arcoiris"},
}

# Las letras tienen que coincidir con Hormigas.COLORES (assets/js/hormigas.js).
LETRAS = {
    "R": ("rojo", "#d42f3c"),
    "V": ("verde", "#46cc3a"),
    "A": ("azul", "#1a6ff0"),
    "M": ("amarillo", "#ffe21a"),
    "P": ("morado", "#7a2bc8"),
    "C": ("cian", "#16c2a8"),
    "N": ("naranja", "#f26b00"),
    "B": ("marron", "#714416"),
    "K": ("crema", "#ebb781"),
    "T": ("tinta", "#1d1423"),
    "W": ("blanco", "#ffffff"),
    "O": ("rosa", "#f28db6"),
    "G": ("verde oscuro", "#14612f"),
    "S": ("celeste", "#7ccafc"),
    "Y": ("gris", "#5f636b"),
}


# ------------------------------------------------------------- formas ---

def elipse(cx, cy, rx, ry):
    return lambda x, y: ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1


def anillo(cx, cy, rx, ry, rx2, ry2):
    fuera = elipse(cx, cy, rx, ry)
    dentro = elipse(cx, cy, rx2, ry2)
    return lambda x, y: fuera(x, y) and not dentro(x, y)


def rect(x0, y0, x1, y1):
    return lambda x, y: x0 <= x <= x1 and y0 <= y <= y1


def poli(puntos):
    def dentro(x, y):
        res = False
        n = len(puntos)
        j = n - 1
        for i in range(n):
            xi, yi = puntos[i]
            xj, yj = puntos[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                res = not res
            j = i
        return res
    return dentro


def linea(x0, y0, x1, y1, grosor):
    def dentro(x, y):
        dx, dy = x1 - x0, y1 - y0
        largo = dx * dx + dy * dy
        t = 0 if largo == 0 else max(0, min(1, ((x - x0) * dx + (y - y0) * dy) / largo))
        px, py = x0 + t * dx, y0 + t * dy
        return math.hypot(x - px, y - py) <= grosor / 2
    return dentro


def y_(a, b):
    return lambda x, y: a(x, y) and b(x, y)


def menos(a, b):
    return lambda x, y: a(x, y) and not b(x, y)


def o_(*formas):
    return lambda x, y: any(f(x, y) for f in formas)


def estrella(cx, cy, r, dentro=0.45):
    puntos = []
    for k in range(10):
        a = -math.pi / 2 + k * math.pi / 5
        rr = r if k % 2 == 0 else r * dentro
        puntos.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    return poli(puntos)


def espiral(cx, cy, paso, grosor, radio):
    """Una espiral de linea, como la concha de un caracol."""
    def dentro(x, y):
        dx, dy = x - cx, y - cy
        r = math.hypot(dx, dy)
        if r > radio:
            return False
        t = (math.atan2(dy, dx) / (2 * math.pi)) % 1
        return any(abs(r - paso * (t + k)) <= grosor / 2 for k in range(8))
    return dentro


def arco(cx, cy, radio, a0, a1, grueso):
    """Una media luna que se afina en las puntas, como un platano.
    Los angulos se miden desde la vertical, hacia abajo."""
    medio, mitad = (a0 + a1) / 2, (a1 - a0) / 2

    def dentro(x, y):
        a = math.atan2(x - cx, y - cy)
        if not a0 <= a <= a1:
            return False
        t = (a - medio) / mitad
        return abs(math.hypot(x - cx, y - cy) - radio) <= grueso * math.sqrt(1 - t * t)
    return dentro


# ------------------------------------------------------------- lienzo ---

class Lienzo:
    def __init__(self, lado, fondo):
        self.n = lado
        self.px = [[fondo] * lado for _ in range(lado)]
        self.fig = [[False] * lado for _ in range(lado)]

    def pintar(self, forma, letra, fig=True):
        n = self.n
        for j in range(n):
            for i in range(n):
                if forma((i + 0.5) / n, (j + 0.5) / n):
                    self.px[j][i] = letra
                    self.fig[j][i] = fig

    def fondo(self, forma, letra):
        self.pintar(forma, letra, fig=False)

    def punto(self, x, y, letra, r=0.022, fig=True):
        """Un detalle pequeno: siempre deja al menos un cubo."""
        self.pintar(elipse(x, y, r, r), letra, fig)
        i = min(self.n - 1, int(x * self.n))
        j = min(self.n - 1, int(y * self.n))
        self.px[j][i] = letra
        self.fig[j][i] = fig

    def contorno(self):
        """Tinta en todo cubo de fondo que toca la figura por un lado."""
        n = self.n
        marcar = []
        for j in range(n):
            for i in range(n):
                if self.fig[j][i]:
                    continue
                for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    a, b = i + di, j + dj
                    if 0 <= a < n and 0 <= b < n and self.fig[b][a]:
                        marcar.append((i, j))
                        break
        for i, j in marcar:
            self.px[j][i] = "T"

    def filas(self):
        return ["".join(f) for f in self.px]

    def figura(self, lineas=False):
        """Solo la figura, con '.' donde hay fondo o contorno.

        Con lineas, la frontera entre dos colores de la figura queda hueca
        por un solo lado: el de la mancha mas pequena. Asi un ojo de un cubo
        sale como un agujero y una raya como una linea vacia."""
        n = self.n
        out = [[self.px[j][i] if self.fig[j][i] else "." for i in range(n)]
               for j in range(n)]
        if lineas:
            hueco = self._huecos()
            for i, j in hueco:
                out[j][i] = "."
            self._sin_lineas_vacias(out, hueco)
        return ["".join(f) for f in out]

    def _manchas(self):
        """Tamano de la mancha de color (4 vecinos) de cada cubo de figura."""
        n = self.n
        tam = [[0] * n for _ in range(n)]
        visto = [[False] * n for _ in range(n)]
        for j0 in range(n):
            for i0 in range(n):
                if visto[j0][i0] or not self.fig[j0][i0]:
                    continue
                letra = self.px[j0][i0]
                pila, mancha = [(i0, j0)], []
                visto[j0][i0] = True
                while pila:
                    i, j = pila.pop()
                    mancha.append((i, j))
                    for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        a, b = i + di, j + dj
                        if (0 <= a < n and 0 <= b < n and not visto[b][a] and
                                self.fig[b][a] and self.px[b][a] == letra):
                            visto[b][a] = True
                            pila.append((a, b))
                for i, j in mancha:
                    tam[j][i] = len(mancha)
        return tam

    def _huecos(self):
        """Los cubos que se vacian: de cada par de vecinos de distinto color,
        el de tinta o, si no hay tinta, el de la mancha mas pequena."""
        n = self.n
        tam = self._manchas()
        hueco = set()
        for j in range(n):
            for i in range(n):
                if not self.fig[j][i]:
                    continue
                for a, b in ((i + 1, j), (i, j + 1)):
                    if a >= n or b >= n or not self.fig[b][a]:
                        continue
                    if self.px[b][a] == self.px[j][i]:
                        continue
                    # La tinta ya es una linea: se vacia ella y no el color
                    if self.px[j][i] == "T":
                        hueco.add((i, j))
                    elif self.px[b][a] == "T":
                        hueco.add((a, b))
                    elif tam[j][i] < tam[b][a]:
                        hueco.add((i, j))
                    else:
                        hueco.add((a, b))
        return hueco

    def _sin_lineas_vacias(self, out, hueco):
        """El nonograma recorta la figura a su caja y no admite una fila ni
        una columna vacia dentro. Si un hueco deja una vacia, se rellena."""
        n = self.n
        filas = [j for j in range(n) if any(self.fig[j])]
        cols = [i for i in range(n) if any(self.fig[j][i] for j in range(n))]
        if not filas:
            return
        for j in range(filas[0], filas[-1] + 1):
            if all(c == "." for c in out[j]):
                for i in range(n):
                    if (i, j) in hueco:
                        out[j][i] = self.px[j][i]
        for i in range(cols[0], cols[-1] + 1):
            if all(out[j][i] == "." for j in range(n)):
                for j in range(n):
                    if (i, j) in hueco:
                        out[j][i] = self.px[j][i]


# ------------------------------------------------------------ escenas ---
# Cada escena es una funcion que pinta sobre un lienzo. Primero el fondo,
# luego la figura de atras hacia delante, y al final el contorno.

def fresa(L):
    L.pintar(elipse(0.5, 0.52, 0.32, 0.28), "R")
    L.pintar(poli([(0.19, 0.52), (0.81, 0.52), (0.5, 0.93)]), "R")
    for x, y in [(0.36, 0.48), (0.5, 0.45), (0.64, 0.48), (0.3, 0.6), (0.44, 0.6),
                 (0.58, 0.6), (0.7, 0.6), (0.38, 0.72), (0.52, 0.72), (0.62, 0.72),
                 (0.48, 0.84)]:
        L.punto(x, y, "M")
    L.pintar(poli([(0.26, 0.3), (0.42, 0.28), (0.5, 0.2), (0.58, 0.28), (0.74, 0.3),
                   (0.62, 0.36), (0.5, 0.33), (0.38, 0.36)]), "G")
    L.pintar(linea(0.5, 0.08, 0.5, 0.24, 0.06), "B")
    L.contorno()


def sandia(L):
    L.fondo(rect(0, 0.82, 1, 1), "O")
    media = lambda r: y_(elipse(0.5, 0.3, r, r), lambda x, y: y >= 0.3)
    L.pintar(media(0.46), "G")
    L.pintar(media(0.41), "V")
    L.pintar(media(0.37), "R")
    L.pintar(rect(0.04, 0.27, 0.96, 0.32), "G")
    for x, y in [(0.34, 0.42), (0.5, 0.4), (0.66, 0.42), (0.42, 0.53), (0.58, 0.53), (0.5, 0.62)]:
        L.punto(x, y, "T")
    L.contorno()


def hamburguesa(L):
    L.fondo(rect(0, 0.86, 1, 1), "B")
    L.pintar(y_(elipse(0.5, 0.42, 0.4, 0.3), lambda x, y: y <= 0.42), "N")
    for x, y in [(0.34, 0.25), (0.5, 0.2), (0.64, 0.27), (0.42, 0.33), (0.58, 0.34)]:
        L.punto(x, y, "K")
    L.pintar(y_(rect(0.08, 0.42, 0.92, 0.5),
                lambda x, y: y <= 0.47 + 0.03 * math.sin(x * 40)), "V")
    L.pintar(poli([(0.1, 0.48), (0.9, 0.48), (0.82, 0.56), (0.18, 0.56)]), "M")
    L.pintar(rect(0.1, 0.55, 0.9, 0.66), "B")
    L.pintar(y_(elipse(0.5, 0.66, 0.4, 0.14), lambda x, y: y >= 0.66), "N")
    L.contorno()


def helado(L):
    L.pintar(poli([(0.3, 0.5), (0.7, 0.5), (0.5, 0.95)]), "N")
    for k in range(4):
        L.pintar(linea(0.32 + k * 0.1, 0.5, 0.5, 0.95, 0.025), "B")
    L.pintar(elipse(0.5, 0.45, 0.24, 0.12), "W")
    L.pintar(elipse(0.5, 0.33, 0.21, 0.13), "O")
    L.pintar(elipse(0.5, 0.21, 0.17, 0.11), "B")
    L.pintar(elipse(0.5, 0.08, 0.06, 0.06), "R")
    L.punto(0.4, 0.3, "W")
    L.punto(0.56, 0.36, "W")
    L.contorno()


def seta(L):
    L.fondo(rect(0, 0.82, 1, 1), "V")
    L.fondo(rect(0, 0.9, 1, 1), "G")
    L.pintar(rect(0.38, 0.45, 0.62, 0.86), "K")
    L.pintar(y_(elipse(0.5, 0.5, 0.42, 0.38), lambda x, y: y <= 0.5), "R")
    for x, y, r in [(0.34, 0.3, 0.06), (0.56, 0.22, 0.07), (0.7, 0.38, 0.05), (0.5, 0.42, 0.045)]:
        L.pintar(elipse(x, y, r, r), "W")
    L.pintar(rect(0.46, 0.62, 0.54, 0.7), "B")
    L.contorno()


def pez(L):
    for x, y, r in [(0.15, 0.2, 0.04), (0.22, 0.1, 0.03), (0.85, 0.15, 0.035)]:
        L.pintar(anillo(x, y, r, r, r * 0.4, r * 0.4), "W")
    L.fondo(rect(0, 0.88, 1, 1), "K")
    L.pintar(elipse(0.46, 0.5, 0.3, 0.2), "N")
    L.pintar(poli([(0.72, 0.5), (0.94, 0.3), (0.94, 0.7)]), "N")
    L.pintar(poli([(0.38, 0.32), (0.56, 0.22), (0.58, 0.34)]), "M")
    L.pintar(poli([(0.44, 0.6), (0.56, 0.62), (0.48, 0.72)]), "M")
    L.pintar(linea(0.5, 0.33, 0.5, 0.67, 0.04), "M")
    L.pintar(elipse(0.28, 0.46, 0.06, 0.06), "W")
    L.punto(0.27, 0.46, "T")
    L.pintar(linea(0.1, 1, 0.12, 0.72, 0.05), "G")
    L.pintar(linea(0.88, 1, 0.86, 0.76, 0.05), "G")
    L.contorno()


def casa(L):
    L.fondo(rect(0, 0.8, 1, 1), "V")
    L.pintar(elipse(0.84, 0.14, 0.09, 0.09), "M")
    L.pintar(elipse(0.2, 0.16, 0.12, 0.06), "W")
    L.pintar(elipse(0.3, 0.13, 0.08, 0.06), "W")
    L.pintar(rect(0.2, 0.48, 0.8, 0.84), "K")
    L.pintar(poli([(0.12, 0.5), (0.5, 0.2), (0.88, 0.5)]), "R")
    L.pintar(rect(0.62, 0.24, 0.7, 0.38), "B")
    L.pintar(rect(0.44, 0.62, 0.56, 0.84), "B")
    L.pintar(rect(0.26, 0.56, 0.38, 0.68), "A")
    L.pintar(rect(0.62, 0.56, 0.74, 0.68), "A")
    L.contorno()


def donut(L):
    L.pintar(anillo(0.5, 0.52, 0.4, 0.36, 0.13, 0.11), "B")
    glaseado = y_(anillo(0.5, 0.5, 0.36, 0.31, 0.15, 0.13),
                  lambda x, y: y <= 0.62 + 0.04 * math.sin(x * 30))
    L.pintar(glaseado, "O")
    for x, y, c in [(0.3, 0.4, "M"), (0.42, 0.28, "A"), (0.6, 0.27, "W"), (0.72, 0.4, "M"),
                    (0.26, 0.55, "A"), (0.74, 0.56, "W"), (0.38, 0.66, "V"), (0.62, 0.66, "A"),
                    (0.5, 0.24, "V")]:
        L.punto(x, y, c)
    L.contorno()


def taza(L):
    L.fondo(rect(0, 0.84, 1, 1), "B")
    L.pintar(elipse(0.46, 0.82, 0.4, 0.08), "W")
    L.pintar(anillo(0.76, 0.56, 0.14, 0.13, 0.07, 0.06), "W")
    L.pintar(y_(elipse(0.46, 0.38, 0.3, 0.42), lambda x, y: y >= 0.38), "W")
    L.pintar(elipse(0.46, 0.38, 0.3, 0.07), "B")
    L.pintar(rect(0.2, 0.55, 0.72, 0.62), "R")
    for k in range(3):
        x = 0.34 + k * 0.12
        L.pintar(lambda xx, yy, x=x: 0.06 <= yy <= 0.28 and abs(xx - (x + 0.03 * math.sin(yy * 30))) < 0.025, "Y")
    L.contorno()


def pastel(L):
    L.pintar(elipse(0.5, 0.88, 0.44, 0.07), "Y")
    L.pintar(rect(0.14, 0.52, 0.86, 0.86), "B")
    L.pintar(rect(0.14, 0.64, 0.86, 0.7), "W")
    L.pintar(y_(rect(0.14, 0.44, 0.86, 0.6),
                lambda x, y: y <= 0.54 + 0.04 * math.sin(x * 36)), "O")
    for x in (0.3, 0.5, 0.7):
        L.pintar(rect(x - 0.03, 0.24, x + 0.03, 0.44), "A")
        L.pintar(elipse(x, 0.18, 0.04, 0.06), "M")
    L.punto(0.4, 0.78, "R")
    L.punto(0.6, 0.78, "R")
    L.contorno()


def gato(L):
    L.pintar(poli([(0.16, 0.44), (0.2, 0.1), (0.42, 0.3)]), "N")
    L.pintar(poli([(0.84, 0.44), (0.8, 0.1), (0.58, 0.3)]), "N")
    L.pintar(poli([(0.22, 0.36), (0.24, 0.18), (0.36, 0.3)]), "O")
    L.pintar(poli([(0.78, 0.36), (0.76, 0.18), (0.64, 0.3)]), "O")
    L.pintar(elipse(0.5, 0.56, 0.38, 0.32), "N")
    L.pintar(elipse(0.5, 0.7, 0.18, 0.12), "K")
    L.pintar(elipse(0.35, 0.5, 0.07, 0.08), "V")
    L.pintar(elipse(0.65, 0.5, 0.07, 0.08), "V")
    L.pintar(rect(0.34, 0.45, 0.36, 0.56), "T")
    L.pintar(rect(0.64, 0.45, 0.66, 0.56), "T")
    L.pintar(poli([(0.45, 0.62), (0.55, 0.62), (0.5, 0.68)]), "O")
    for s in (-1, 1):
        L.pintar(linea(0.5 + s * 0.2, 0.68, 0.5 + s * 0.42, 0.64, 0.025), "T")
        L.pintar(linea(0.5 + s * 0.2, 0.72, 0.5 + s * 0.42, 0.76, 0.025), "T")
    L.contorno()


def barco(L):
    L.fondo(rect(0, 0.7, 1, 1), "A")
    for k in range(5):
        L.fondo(lambda x, y, k=k: abs(y - (0.8 + 0.03 * math.sin(x * 25 + k))) < 0.012 and
                abs(x - (0.1 + k * 0.2)) < 0.07, "W")
    L.pintar(elipse(0.16, 0.16, 0.09, 0.09), "M")
    L.pintar(poli([(0.52, 0.12), (0.52, 0.6), (0.82, 0.6)]), "W")
    L.pintar(poli([(0.48, 0.2), (0.48, 0.6), (0.26, 0.6)]), "K")
    L.pintar(rect(0.48, 0.1, 0.52, 0.64), "B")
    L.pintar(poli([(0.14, 0.64), (0.86, 0.64), (0.74, 0.78), (0.26, 0.78)]), "R")
    L.pintar(rect(0.2, 0.64, 0.8, 0.67), "W")
    L.contorno()


def cerezas(L):
    L.pintar(linea(0.32, 0.62, 0.5, 0.16, 0.035), "G")
    L.pintar(linea(0.7, 0.66, 0.5, 0.16, 0.035), "G")
    L.pintar(poli([(0.5, 0.17), (0.66, 0.1), (0.84, 0.16), (0.66, 0.22)]), "V")
    L.pintar(elipse(0.32, 0.7, 0.18, 0.18), "R")
    L.pintar(elipse(0.7, 0.74, 0.18, 0.18), "R")
    L.pintar(elipse(0.26, 0.64, 0.04, 0.05), "W")
    L.pintar(elipse(0.64, 0.68, 0.04, 0.05), "W")
    L.contorno()


def pizza(L):
    L.pintar(poli([(0.12, 0.2), (0.88, 0.2), (0.5, 0.94)]), "M")
    L.pintar(y_(elipse(0.5, 0.2, 0.42, 0.1), lambda x, y: True), "N")
    for x, y, r in [(0.36, 0.38, 0.07), (0.6, 0.36, 0.07), (0.5, 0.56, 0.065), (0.47, 0.75, 0.05)]:
        L.pintar(elipse(x, y, r, r), "R")
    for x, y in [(0.3, 0.3), (0.68, 0.5), (0.42, 0.48), (0.56, 0.68)]:
        L.punto(x, y, "V")
    L.contorno()


def arcoiris(L):
    bandas = ["R", "N", "M", "V", "A", "P"]
    for k, c in enumerate(bandas):
        r = 0.46 - k * 0.055
        L.pintar(y_(elipse(0.5, 0.7, r, r), lambda x, y: y <= 0.7), c)
    L.pintar(y_(elipse(0.5, 0.7, 0.13, 0.13), lambda x, y: y <= 0.7), "S", fig=False)
    for cx in (0.16, 0.84):
        L.pintar(elipse(cx, 0.74, 0.15, 0.08), "W")
        L.pintar(elipse(cx - 0.05, 0.68, 0.08, 0.07), "W")
        L.pintar(elipse(cx + 0.05, 0.67, 0.07, 0.07), "W")
    L.contorno()


def manzana(L):
    L.pintar(elipse(0.38, 0.56, 0.26, 0.32), "R")
    L.pintar(elipse(0.62, 0.56, 0.26, 0.32), "R")
    L.pintar(elipse(0.34, 0.44, 0.05, 0.08), "W")
    L.pintar(linea(0.5, 0.28, 0.55, 0.1, 0.05), "B")
    L.pintar(poli([(0.56, 0.2), (0.7, 0.1), (0.84, 0.12), (0.72, 0.22)]), "V")
    L.contorno()


def flor(L):
    L.fondo(rect(0, 0.86, 1, 1), "B")
    L.pintar(linea(0.5, 0.5, 0.5, 0.9, 0.06), "G")
    L.pintar(poli([(0.5, 0.74), (0.72, 0.62), (0.8, 0.7), (0.56, 0.8)]), "V")
    L.pintar(poli([(0.5, 0.8), (0.26, 0.7), (0.2, 0.78), (0.44, 0.86)]), "V")
    for k in range(6):
        a = k * math.pi / 3
        L.pintar(elipse(0.5 + 0.17 * math.cos(a), 0.34 + 0.17 * math.sin(a), 0.12, 0.12), "P")
    L.pintar(elipse(0.5, 0.34, 0.11, 0.11), "M")
    L.punto(0.47, 0.31, "N")
    L.punto(0.54, 0.37, "N")
    L.contorno()


def tortuga(L):
    L.fondo(rect(0, 0.84, 1, 1), "M")
    L.pintar(elipse(0.84, 0.56, 0.1, 0.09), "V")
    for x in (0.3, 0.66):
        L.pintar(elipse(x, 0.74, 0.07, 0.08), "V")
    L.pintar(poli([(0.14, 0.6), (0.04, 0.64), (0.14, 0.66)]), "V")
    L.pintar(y_(elipse(0.48, 0.66, 0.36, 0.38), lambda x, y: y <= 0.68), "G")
    L.pintar(rect(0.12, 0.64, 0.84, 0.7), "M")
    for x, y in [(0.48, 0.46), (0.32, 0.56), (0.64, 0.56)]:
        L.pintar(poli([(x - 0.08, y), (x - 0.04, y - 0.07), (x + 0.04, y - 0.07),
                       (x + 0.08, y), (x + 0.04, y + 0.07), (x - 0.04, y + 0.07)]), "V")
    L.punto(0.87, 0.53, "T")
    L.contorno()


# ------------------------------------------------------------ animales ---

def pollito(L):
    L.fondo(rect(0, 0.86, 1, 1), "V")
    for x in (0.4, 0.56):
        L.pintar(linea(x, 0.76, x, 0.9, 0.05), "N")
        L.pintar(linea(x - 0.06, 0.9, x + 0.06, 0.9, 0.05), "N")
    L.pintar(elipse(0.46, 0.62, 0.32, 0.24), "M")
    L.pintar(elipse(0.56, 0.32, 0.2, 0.19), "M")
    L.pintar(poli([(0.5, 0.16), (0.5, 0.03), (0.6, 0.14)]), "M")
    L.pintar(poli([(0.74, 0.27), (0.94, 0.33), (0.74, 0.39)]), "N")
    # El ala: una curva de tinta
    L.pintar(y_(anillo(0.38, 0.58, 0.17, 0.12, 0.12, 0.075), lambda x, y: y >= 0.57), "T")
    L.punto(0.62, 0.28, "T", 0.035)
    L.contorno()


def rana(L):
    L.fondo(rect(0, 0.8, 1, 1), "A")
    L.pintar(elipse(0.5, 0.87, 0.47, 0.1), "G")
    for s in (-1, 1):
        L.pintar(elipse(0.5 + s * 0.3, 0.82, 0.13, 0.06), "V")
    L.pintar(elipse(0.5, 0.6, 0.38, 0.24), "V")
    for s in (-1, 1):
        cx = 0.5 + s * 0.2
        L.pintar(elipse(cx, 0.34, 0.15, 0.15), "V")
        L.pintar(elipse(cx, 0.33, 0.09, 0.09), "W")
        L.punto(cx, 0.34, "T", 0.04)
        L.punto(0.5 + s * 0.27, 0.6, "O", 0.04)
    L.pintar(y_(anillo(0.5, 0.56, 0.2, 0.15, 0.155, 0.1), lambda x, y: y >= 0.6), "T")
    L.contorno()


def pinguino(L):
    L.fondo(rect(0, 0.86, 1, 1), "W")
    for x in (0.4, 0.6):
        L.pintar(elipse(x, 0.88, 0.1, 0.05), "N")
    for s in (-1, 1):
        L.pintar(poli([(0.5 + s * 0.2, 0.4), (0.5 + s * 0.4, 0.7), (0.5 + s * 0.32, 0.75),
                       (0.5 + s * 0.22, 0.62)]), "A")
    L.pintar(elipse(0.5, 0.54, 0.28, 0.34), "A")
    L.pintar(elipse(0.5, 0.65, 0.19, 0.23), "W")
    L.pintar(elipse(0.42, 0.36, 0.1, 0.1), "W")
    L.pintar(elipse(0.58, 0.36, 0.1, 0.1), "W")
    L.punto(0.43, 0.35, "T", 0.035)
    L.punto(0.57, 0.35, "T", 0.035)
    L.pintar(poli([(0.42, 0.43), (0.58, 0.43), (0.5, 0.53)]), "N")
    L.contorno()


def buho(L):
    L.pintar(rect(0, 0.82, 1, 0.89), "B")
    for s in (-1, 1):
        L.pintar(poli([(0.5 + s * 0.3, 0.34), (0.5 + s * 0.32, 0.05), (0.5 + s * 0.1, 0.24)]), "B")
    L.pintar(elipse(0.5, 0.52, 0.33, 0.35), "B")
    L.pintar(elipse(0.5, 0.66, 0.2, 0.2), "K")
    for x, y in [(0.42, 0.62), (0.58, 0.62), (0.5, 0.71), (0.42, 0.78), (0.58, 0.78)]:
        L.punto(x, y, "B", 0.03)
    for s in (-1, 1):
        L.pintar(elipse(0.5 + s * 0.15, 0.38, 0.13, 0.13), "W")
        L.pintar(elipse(0.5 + s * 0.14, 0.39, 0.055, 0.055), "T")
    L.pintar(poli([(0.44, 0.47), (0.56, 0.47), (0.5, 0.58)]), "N")
    for x in (0.4, 0.6):
        L.pintar(elipse(x, 0.86, 0.06, 0.045), "N")
    L.contorno()


def cerdo(L):
    L.fondo(rect(0, 0.86, 1, 1), "V")
    for s in (-1, 1):
        L.pintar(poli([(0.5 + s * 0.36, 0.38), (0.5 + s * 0.36, 0.05), (0.5 + s * 0.1, 0.24)]), "O")
        L.pintar(poli([(0.5 + s * 0.32, 0.3), (0.5 + s * 0.32, 0.13), (0.5 + s * 0.2, 0.24)]), "R")
    L.pintar(elipse(0.5, 0.56, 0.4, 0.33), "O")
    L.pintar(elipse(0.5, 0.66, 0.16, 0.11), "R")
    for s in (-1, 1):
        L.punto(0.5 + s * 0.06, 0.66, "T", 0.03)
        L.punto(0.5 + s * 0.15, 0.46, "T", 0.04)
    L.contorno()


def conejo(L):
    for s in (-1, 1):
        L.pintar(elipse(0.5 + s * 0.14, 0.26, 0.1, 0.25), "W")
        L.pintar(elipse(0.5 + s * 0.14, 0.27, 0.045, 0.17), "O")
    L.pintar(elipse(0.5, 0.65, 0.36, 0.3), "W")
    for s in (-1, 1):
        L.punto(0.5 + s * 0.13, 0.58, "T", 0.04)
        L.pintar(linea(0.5 + s * 0.1, 0.72, 0.5 + s * 0.34, 0.68, 0.03), "T")
        L.pintar(linea(0.5 + s * 0.1, 0.76, 0.5 + s * 0.34, 0.8, 0.03), "T")
    L.pintar(poli([(0.44, 0.66), (0.56, 0.66), (0.5, 0.73)]), "O")
    L.pintar(linea(0.5, 0.72, 0.5, 0.8, 0.04), "T")
    L.contorno()


def mariquita(L):
    # La hoja es fondo: asi la mariquita lleva su contorno encima
    L.fondo(elipse(0.5, 0.56, 0.58, 0.46), "G")
    for s in (-1, 1):
        for y, d in ((0.44, -0.08), (0.6, 0), (0.76, 0.08)):
            L.pintar(linea(0.5, y, 0.5 + s * 0.44, y + d, 0.045), "T")
        L.pintar(linea(0.5 + s * 0.06, 0.2, 0.5 + s * 0.2, 0.05, 0.045), "T")
    L.pintar(elipse(0.5, 0.26, 0.17, 0.13), "T")
    L.pintar(elipse(0.5, 0.6, 0.33, 0.32), "R")
    L.pintar(linea(0.5, 0.3, 0.5, 0.92, 0.05), "T")
    for x, y in [(0.36, 0.46), (0.64, 0.46), (0.29, 0.64), (0.71, 0.64), (0.39, 0.8), (0.61, 0.8)]:
        L.pintar(elipse(x, y, 0.065, 0.065), "T")
    L.punto(0.43, 0.23, "W", 0.03)
    L.punto(0.57, 0.23, "W", 0.03)
    L.contorno()


def abeja(L):
    L.fondo(rect(0, 0.88, 1, 1), "V")
    L.pintar(elipse(0.46, 0.27, 0.13, 0.17), "W")
    L.pintar(elipse(0.66, 0.25, 0.13, 0.17), "W")
    L.pintar(poli([(0.82, 0.54), (0.97, 0.6), (0.82, 0.66)]), "T")
    cuerpo = elipse(0.5, 0.6, 0.37, 0.25)
    L.pintar(cuerpo, "M")
    L.pintar(y_(cuerpo, lambda x, y: any(abs(x - c) < 0.045 for c in (0.48, 0.64, 0.79))), "T")
    L.pintar(elipse(0.27, 0.54, 0.065, 0.065), "W")
    L.punto(0.26, 0.55, "T", 0.03)
    L.pintar(linea(0.2, 0.66, 0.3, 0.7, 0.035), "T")
    L.pintar(linea(0.24, 0.4, 0.14, 0.2, 0.045), "T")
    L.pintar(linea(0.32, 0.38, 0.34, 0.18, 0.045), "T")
    L.contorno()


def caracol(L):
    L.fondo(rect(0, 0.86, 1, 1), "V")
    L.pintar(elipse(0.5, 0.8, 0.44, 0.08), "K")
    L.pintar(elipse(0.17, 0.64, 0.11, 0.2), "K")
    L.pintar(linea(0.13, 0.5, 0.07, 0.24, 0.05), "K")
    L.pintar(linea(0.21, 0.5, 0.27, 0.24, 0.05), "K")
    L.punto(0.07, 0.24, "T", 0.04)
    L.punto(0.27, 0.24, "T", 0.04)
    L.pintar(elipse(0.6, 0.5, 0.32, 0.32), "N")
    L.pintar(espiral(0.61, 0.51, 0.1, 0.05, 0.3), "B")
    L.contorno()


def ballena(L):
    L.fondo(rect(0, 0.8, 1, 1), "C")
    L.pintar(linea(0.32, 0.36, 0.32, 0.16, 0.05), "W")
    L.pintar(elipse(0.24, 0.14, 0.09, 0.05), "W")
    L.pintar(elipse(0.4, 0.14, 0.09, 0.05), "W")
    L.pintar(linea(0.72, 0.62, 0.86, 0.36, 0.1), "A")
    L.pintar(poli([(0.86, 0.4), (0.7, 0.2), (0.86, 0.28), (0.98, 0.14), (0.96, 0.38)]), "A")
    cuerpo = elipse(0.42, 0.6, 0.38, 0.25)
    L.pintar(cuerpo, "A")
    L.pintar(y_(cuerpo, elipse(0.4, 0.9, 0.36, 0.2)), "W")
    L.punto(0.18, 0.56, "T", 0.035)
    L.contorno()


def pulpo(L):
    L.fondo(rect(0, 0.88, 1, 1), "K")
    for k in range(5):
        x0 = 0.2 + k * 0.15
        L.pintar(lambda x, y, x0=x0: 0.5 <= y <= 0.93 and
                 abs(x - (x0 + 0.04 * math.sin(y * 16))) < 0.045, "P")
    L.pintar(elipse(0.5, 0.38, 0.33, 0.31), "P")
    for s in (-1, 1):
        L.pintar(elipse(0.5 + s * 0.11, 0.44, 0.08, 0.09), "W")
        L.punto(0.5 + s * 0.11, 0.45, "T", 0.04)
    for x, y, r in [(0.36, 0.22, 0.05), (0.6, 0.19, 0.06), (0.72, 0.32, 0.045)]:
        L.pintar(elipse(x, y, r, r * 0.8), "O")
    L.contorno()


def zorro(L):
    for s in (-1, 1):
        L.pintar(poli([(0.5 + s * 0.42, 0.44), (0.5 + s * 0.38, 0.04), (0.5 + s * 0.1, 0.27)]), "N")
        L.pintar(poli([(0.5 + s * 0.35, 0.34), (0.5 + s * 0.35, 0.14), (0.5 + s * 0.21, 0.28)]), "W")
    L.pintar(o_(elipse(0.5, 0.44, 0.4, 0.2), poli([(0.1, 0.44), (0.9, 0.44), (0.5, 0.95)])), "N")
    L.pintar(poli([(0.12, 0.5), (0.5, 0.62), (0.88, 0.5), (0.5, 0.95)]), "W")
    L.pintar(elipse(0.5, 0.86, 0.07, 0.05), "T")
    for s in (-1, 1):
        L.pintar(elipse(0.5 + s * 0.16, 0.44, 0.04, 0.06), "T")
    L.contorno()


def oso(L):
    for s in (-1, 1):
        L.pintar(elipse(0.5 + s * 0.29, 0.22, 0.13, 0.13), "B")
        L.pintar(elipse(0.5 + s * 0.29, 0.22, 0.065, 0.065), "K")
    L.pintar(elipse(0.5, 0.56, 0.41, 0.37), "B")
    L.pintar(elipse(0.5, 0.71, 0.18, 0.14), "K")
    L.pintar(elipse(0.5, 0.65, 0.07, 0.045), "T")
    L.pintar(linea(0.5, 0.67, 0.5, 0.77, 0.035), "T")
    for s in (-1, 1):
        L.punto(0.5 + s * 0.15, 0.5, "T", 0.04)
        L.punto(0.5 + s * 0.26, 0.66, "O", 0.04)
    L.contorno()


# ------------------------------------------------------------- comidas ---

def aguacate(L):
    pera = lambda e: o_(elipse(0.5, 0.63, 0.33 - e, 0.31 - e), elipse(0.5, 0.32, 0.21 - e, 0.26 - e))
    L.pintar(pera(0), "G")
    L.pintar(pera(0.055), "V")
    L.pintar(elipse(0.5, 0.64, 0.14, 0.14), "B")
    L.punto(0.45, 0.59, "W", 0.035)
    L.contorno()


def platano(L):
    L.pintar(linea(0.86, 0.36, 0.95, 0.2, 0.07), "B")
    L.pintar(arco(0.48, 0.0, 0.66, -0.9, 0.82, 0.17), "M")
    L.pintar(arco(0.48, 0.0, 0.72, -0.7, 0.62, 0.025), "K")
    L.punto(0.08, 0.53, "B", 0.035)
    L.contorno()


def pina(L):
    for (x, y), c in [((0.2, 0.12), "V"), ((0.8, 0.12), "V"), ((0.34, 0.02), "G"),
                      ((0.66, 0.02), "G"), ((0.5, 0.0), "V")]:
        L.pintar(poli([(0.42, 0.4), (x, y), (0.58, 0.4)]), c)
    cuerpo = elipse(0.5, 0.64, 0.3, 0.32)
    L.pintar(cuerpo, "M")
    malla = lambda x, y: (abs(((x + y) * 6) % 1 - 0.5) > 0.36 or
                          abs(((x - y) * 6) % 1 - 0.5) > 0.36)
    L.pintar(y_(cuerpo, malla), "N")
    L.contorno()


def limon(L):
    L.pintar(elipse(0.5, 0.5, 0.45, 0.45), "M")
    L.pintar(elipse(0.5, 0.5, 0.39, 0.39), "W")
    L.pintar(elipse(0.5, 0.5, 0.34, 0.34), "M")
    for k in range(4):
        a = k * math.pi / 4
        dx, dy = 0.35 * math.cos(a), 0.35 * math.sin(a)
        L.pintar(linea(0.5 - dx, 0.5 - dy, 0.5 + dx, 0.5 + dy, 0.045), "W")
    L.pintar(elipse(0.5, 0.5, 0.07, 0.07), "W")
    L.contorno()


def huevo(L):
    L.pintar(linea(0.72, 0.72, 1.0, 1.0, 0.13), "B")
    L.pintar(elipse(0.44, 0.44, 0.41, 0.41), "Y")
    L.pintar(elipse(0.44, 0.44, 0.35, 0.35), "T")
    clara = o_(elipse(0.42, 0.48, 0.25, 0.2), elipse(0.53, 0.37, 0.17, 0.15),
               elipse(0.31, 0.36, 0.13, 0.13))
    L.pintar(clara, "W")
    L.pintar(elipse(0.44, 0.43, 0.11, 0.11), "M")
    L.punto(0.41, 0.4, "W", 0.025)
    L.contorno()


def zanahoria(L):
    for (x, y), c in [((0.98, 0.16), "G"), ((0.92, 0.0), "V"), ((0.72, 0.0), "G"),
                      ((1.0, 0.34), "V")]:
        L.pintar(poli([(0.68, 0.3), (x, y), (0.78, 0.36)]), c)
    tope, punta = (0.66, 0.4), (0.12, 0.94)
    L.pintar(o_(poli([(0.53, 0.27), (0.79, 0.53), punta]), elipse(tope[0], tope[1], 0.185, 0.185)), "N")
    dx, dy = punta[0] - tope[0], punta[1] - tope[1]
    largo = math.hypot(dx, dy)
    ux, uy = dx / largo, dy / largo
    px, py = -uy, ux
    for t, s in ((0.18, 1), (0.36, -1), (0.52, 1), (0.68, -1)):
        cx, cy = tope[0] + dx * t, tope[1] + dy * t
        a = 0.18 * (1 - t)
        L.pintar(linea(cx + s * px * a * 0.1, cy + s * py * a * 0.1,
                       cx + s * px * a * 0.85, cy + s * py * a * 0.85, 0.04), "T")
    L.contorno()


def uvas(L):
    L.pintar(linea(0.5, 0.24, 0.54, 0.03, 0.055), "B")
    L.pintar(poli([(0.54, 0.12), (0.72, 0.02), (0.92, 0.08), (0.74, 0.22)]), "V")
    granos = [(x, 0.3) for x in (0.26, 0.42, 0.58, 0.74)]
    granos += [(x, 0.46) for x in (0.34, 0.5, 0.66)]
    granos += [(x, 0.62) for x in (0.42, 0.58)]
    granos += [(0.5, 0.78)]
    for x, y in granos:
        L.pintar(elipse(x, y, 0.105, 0.105), "T")
        L.pintar(elipse(x, y, 0.065, 0.065), "P")
        L.punto(x - 0.03, y - 0.03, "W", 0.02)
    L.contorno()


def taco(L):
    L.fondo(rect(0, 0.86, 1, 1), "B")
    for x in (0.2, 0.4, 0.6, 0.8):
        L.pintar(elipse(x, 0.4, 0.1, 0.1), "B")
    L.pintar(lambda x, y: 0.08 <= x <= 0.92 and 0.44 + 0.035 * math.sin(x * 30) <= y <= 0.56, "V")
    for x, y in ((0.3, 0.36), (0.5, 0.31), (0.7, 0.36)):
        L.pintar(elipse(x, y, 0.07, 0.07), "R")
    concha = y_(elipse(0.5, 0.5, 0.46, 0.4), lambda x, y: y >= 0.5)
    L.pintar(concha, "M")
    for x, y in [(0.3, 0.6), (0.5, 0.66), (0.7, 0.6), (0.4, 0.76), (0.6, 0.76)]:
        L.punto(x, y, "B", 0.025)
    L.contorno()


def cupcake(L):
    L.pintar(poli([(0.2, 0.56), (0.8, 0.56), (0.7, 0.95), (0.3, 0.95)]), "A")
    for k in range(4):
        x0 = 0.32 + k * 0.12
        x1 = 0.38 + k * 0.08
        L.pintar(linea(x0, 0.58, x1, 0.93, 0.045), "W")
    L.pintar(elipse(0.5, 0.55, 0.38, 0.1), "O")
    L.pintar(elipse(0.5, 0.44, 0.31, 0.12), "O")
    L.pintar(elipse(0.5, 0.32, 0.21, 0.1), "O")
    L.pintar(elipse(0.5, 0.16, 0.09, 0.09), "R")
    for x, y in [(0.32, 0.5), (0.46, 0.46), (0.62, 0.52), (0.7, 0.42), (0.4, 0.34), (0.56, 0.3)]:
        L.punto(x, y, "M", 0.022)
    L.contorno()


# ------------------------------------------------------------- objetos ---

def cohete(L):
    for x, y in [(0.12, 0.12), (0.86, 0.18), (0.14, 0.66), (0.9, 0.6), (0.08, 0.4),
                 (0.84, 0.9), (0.2, 0.92)]:
        L.punto(x, y, "W", 0.02, fig=False)
    L.pintar(poli([(0.38, 0.72), (0.62, 0.72), (0.5, 0.99)]), "N")
    L.pintar(poli([(0.44, 0.72), (0.56, 0.72), (0.5, 0.88)]), "M")
    for s in (-1, 1):
        L.pintar(poli([(0.5 + s * 0.12, 0.48), (0.5 + s * 0.32, 0.78), (0.5 + s * 0.12, 0.74)]), "R")
    cuerpo = y_(elipse(0.5, 0.44, 0.17, 0.4), lambda x, y: y <= 0.75)
    L.pintar(cuerpo, "W")
    L.pintar(y_(cuerpo, lambda x, y: y <= 0.2 or y >= 0.69), "R")
    L.pintar(elipse(0.5, 0.4, 0.1, 0.1), "T")
    L.pintar(elipse(0.5, 0.4, 0.06, 0.06), "S")
    L.contorno()


def coche(L):
    L.fondo(rect(0, 0.82, 1, 1), "Y")
    for x in (0.1, 0.37, 0.64, 0.91):
        L.fondo(rect(x - 0.08, 0.9, x + 0.08, 0.94), "W")
    L.pintar(poli([(0.22, 0.5), (0.32, 0.24), (0.66, 0.24), (0.8, 0.5)]), "R")
    L.pintar(poli([(0.3, 0.48), (0.37, 0.3), (0.48, 0.3), (0.48, 0.48)]), "S")
    L.pintar(poli([(0.53, 0.48), (0.53, 0.3), (0.63, 0.3), (0.72, 0.48)]), "S")
    L.pintar(rect(0.05, 0.48, 0.95, 0.74), "R")
    L.pintar(rect(0.88, 0.53, 0.95, 0.6), "M")
    L.pintar(linea(0.5, 0.52, 0.5, 0.7, 0.035), "T")
    for x in (0.26, 0.74):
        L.pintar(elipse(x, 0.76, 0.12, 0.12), "T")
        L.pintar(elipse(x, 0.76, 0.05, 0.05), "Y")
    L.contorno()


def globo(L):
    for cx, cy in ((0.14, 0.78), (0.86, 0.24)):
        L.pintar(o_(elipse(cx, cy, 0.13, 0.06), elipse(cx - 0.04, cy - 0.04, 0.07, 0.05),
                    elipse(cx + 0.04, cy - 0.05, 0.06, 0.05)), "W")
    for s in (-1, 1):
        L.pintar(linea(0.5 + s * 0.16, 0.64, 0.5 + s * 0.09, 0.8, 0.035), "T")
    L.pintar(rect(0.38, 0.78, 0.62, 0.95), "B")
    L.pintar(rect(0.38, 0.84, 0.62, 0.86), "T")
    forma = o_(elipse(0.5, 0.36, 0.34, 0.33), poli([(0.18, 0.46), (0.82, 0.46), (0.62, 0.68), (0.38, 0.68)]))

    def raya(x, y):
        h = (y - 0.36) / 0.44
        ancho = 0.34 * math.sqrt(max(0.05, 1 - h * h))
        u = (x - 0.5) / ancho
        return int(math.floor((u + 1) * 2.5)) % 2 == 0
    L.pintar(forma, "M")
    L.pintar(y_(forma, raya), "R")
    L.contorno()


def faro(L):
    for s in (-1, 1):
        L.fondo(poli([(0.5, 0.2), (0.5 + s * 0.6, 0.0), (0.5 + s * 0.6, 0.34)]), "M")
    L.fondo(rect(0, 0.8, 1, 1), "C")
    for k in range(4):
        L.fondo(lambda x, y, k=k: abs(y - (0.9 + 0.025 * math.sin(x * 25 + k))) < 0.014 and
                abs(x - (0.12 + k * 0.25)) < 0.08, "W")
    L.pintar(elipse(0.5, 0.86, 0.36, 0.09), "Y")
    torre = poli([(0.34, 0.84), (0.66, 0.84), (0.6, 0.3), (0.4, 0.3)])
    L.pintar(torre, "W")
    L.pintar(y_(torre, lambda x, y: 0.4 <= y <= 0.5 or 0.6 <= y <= 0.7), "R")
    L.pintar(rect(0.46, 0.74, 0.54, 0.84), "T")
    L.pintar(rect(0.34, 0.26, 0.66, 0.31), "T")
    L.pintar(rect(0.41, 0.14, 0.59, 0.26), "M")
    L.pintar(rect(0.48, 0.14, 0.52, 0.26), "T")
    L.pintar(poli([(0.36, 0.15), (0.64, 0.15), (0.5, 0.03)]), "R")
    L.contorno()


def cactus(L):
    verde = o_(elipse(0.5, 0.42, 0.14, 0.34),
               linea(0.4, 0.52, 0.22, 0.52, 0.12), linea(0.22, 0.52, 0.22, 0.3, 0.12),
               linea(0.6, 0.44, 0.78, 0.44, 0.12), linea(0.78, 0.44, 0.78, 0.22, 0.12))
    L.pintar(verde, "V")
    for x in (0.45, 0.55):
        L.pintar(linea(x, 0.14, x, 0.66, 0.03), "G")
    L.pintar(linea(0.22, 0.3, 0.22, 0.5, 0.03), "G")
    L.pintar(linea(0.78, 0.22, 0.78, 0.42, 0.03), "G")
    for k in range(5):
        a = k * 2 * math.pi / 5
        L.pintar(elipse(0.5 + 0.045 * math.cos(a), 0.08 + 0.045 * math.sin(a), 0.04, 0.04), "O")
    L.punto(0.5, 0.08, "M", 0.025)
    L.pintar(poli([(0.28, 0.68), (0.72, 0.68), (0.66, 0.96), (0.34, 0.96)]), "N")
    L.pintar(rect(0.24, 0.64, 0.76, 0.73), "N")
    L.pintar(rect(0.27, 0.73, 0.73, 0.75), "T")
    L.contorno()


def arbol(L):
    L.fondo(rect(0, 0.84, 1, 1), "V")
    L.pintar(o_(elipse(0.13, 0.11, 0.11, 0.05), elipse(0.11, 0.07, 0.06, 0.04)), "W")
    L.pintar(poli([(0.4, 0.9), (0.6, 0.9), (0.56, 0.5), (0.44, 0.5)]), "B")
    copa = o_(elipse(0.5, 0.36, 0.32, 0.25), elipse(0.27, 0.48, 0.19, 0.16),
              elipse(0.73, 0.48, 0.19, 0.16), elipse(0.5, 0.2, 0.21, 0.15))
    L.pintar(copa, "G")
    for x, y in [(0.32, 0.36), (0.56, 0.24), (0.68, 0.42), (0.44, 0.48), (0.22, 0.54), (0.8, 0.56)]:
        L.punto(x, y, "R", 0.04)
    L.contorno()


def sol(L):
    for k in range(8):
        a = k * math.pi / 4
        p = lambda r, d: (0.5 + r * math.cos(a + d), 0.44 + r * math.sin(a + d))
        L.pintar(poli([p(0.26, -0.22), p(0.46, 0), p(0.26, 0.22)]), "N")
    L.pintar(elipse(0.5, 0.44, 0.29, 0.29), "M")
    for s in (-1, 1):
        L.punto(0.5 + s * 0.1, 0.4, "T", 0.04)
        L.punto(0.5 + s * 0.18, 0.5, "O", 0.04)
    L.pintar(y_(anillo(0.5, 0.46, 0.14, 0.12, 0.1, 0.08), lambda x, y: y >= 0.5), "T")
    for cx, cy in ((0.2, 0.86), (0.82, 0.9)):
        L.pintar(o_(elipse(cx, cy, 0.18, 0.07), elipse(cx - 0.06, cy - 0.05, 0.09, 0.07),
                    elipse(cx + 0.05, cy - 0.07, 0.09, 0.08)), "W")
    L.contorno()


def luna(L):
    for x, y, r in [(0.8, 0.2, 0.11), (0.88, 0.56, 0.08), (0.62, 0.84, 0.08)]:
        L.pintar(estrella(x, y, r), "M")
    L.pintar(menos(elipse(0.42, 0.5, 0.38, 0.38), elipse(0.66, 0.38, 0.3, 0.3)), "M")
    L.pintar(y_(anillo(0.24, 0.5, 0.07, 0.05, 0.035, 0.015), lambda x, y: y >= 0.5), "T")
    L.punto(0.22, 0.62, "O", 0.035)
    L.contorno()


def paraguas(L):
    for j in range(5):
        for i in range(5):
            x, y = 0.1 + i * 0.2 + (j % 2) * 0.1, 0.08 + j * 0.2
            L.fondo(linea(x, y, x - 0.03, y + 0.07, 0.04), "S")
    L.pintar(linea(0.5, 0.48, 0.5, 0.84, 0.055), "B")
    L.pintar(y_(anillo(0.41, 0.84, 0.09, 0.09, 0.035, 0.035), lambda x, y: y >= 0.84), "B")

    def tela(x, y):
        if not elipse(0.5, 0.52, 0.47, 0.42)(x, y):
            return False
        f = ((x - 0.03) / 0.235) % 1
        return y <= 0.52 - 0.07 * math.sin(math.pi * f)

    def gajo(x, y):
        a = math.atan2(x - 0.5, 0.52 - y)
        return int((a + math.pi / 2) / (math.pi / 4)) % 2 == 0
    L.pintar(tela, "M")
    L.pintar(y_(tela, gajo), "R")
    L.pintar(linea(0.5, 0.04, 0.5, 0.12, 0.045), "T")
    L.contorno()


def regalo(L):
    for s in (-1, 1):
        L.pintar(elipse(0.5 + s * 0.15, 0.2, 0.14, 0.09), "M")
        L.pintar(elipse(0.5 + s * 0.15, 0.2, 0.06, 0.035), "T")
    L.pintar(rect(0.14, 0.42, 0.86, 0.95), "R")
    L.pintar(rect(0.08, 0.28, 0.92, 0.42), "R")
    L.pintar(rect(0.08, 0.42, 0.92, 0.46), "T")
    L.pintar(rect(0.44, 0.28, 0.56, 0.95), "M")
    L.pintar(elipse(0.5, 0.25, 0.07, 0.06), "M")
    for x, y in [(0.26, 0.6), (0.32, 0.82), (0.7, 0.58), (0.76, 0.8), (0.2, 0.35), (0.78, 0.35)]:
        L.punto(x, y, "W", 0.03)
    L.contorno()


def corazon(L):
    L.pintar(o_(elipse(0.31, 0.35, 0.23, 0.23), elipse(0.69, 0.35, 0.23, 0.23),
                poli([(0.09, 0.42), (0.91, 0.42), (0.5, 0.93)])), "R")
    L.pintar(elipse(0.25, 0.3, 0.06, 0.09), "W")
    L.contorno()


def castillo(L):
    L.fondo(rect(0, 0.88, 1, 1), "V")
    L.pintar(o_(elipse(0.5, 0.12, 0.12, 0.05), elipse(0.46, 0.08, 0.06, 0.04)), "W")
    for x in (0.2, 0.8):
        L.pintar(linea(x, 0.04, x, 0.2, 0.035), "T")
        L.pintar(poli([(x, 0.04), (x + 0.13, 0.08), (x, 0.13)]), "R")
        L.pintar(rect(x - 0.13, 0.3, x + 0.13, 0.9), "Y")
        L.pintar(poli([(x - 0.17, 0.32), (x + 0.17, 0.32), (x, 0.13)]), "R")
        L.pintar(o_(rect(x - 0.03, 0.46, x + 0.03, 0.58), elipse(x, 0.46, 0.03, 0.03)), "T")
    L.pintar(rect(0.3, 0.48, 0.7, 0.9), "Y")
    for x in (0.36, 0.5, 0.64):
        L.pintar(rect(x - 0.045, 0.4, x + 0.045, 0.48), "Y")
    L.pintar(o_(rect(0.41, 0.7, 0.59, 0.9), elipse(0.5, 0.7, 0.09, 0.08)), "B")
    L.contorno()


def montana(L):
    L.fondo(rect(0, 0.84, 1, 1), "V")
    L.pintar(elipse(0.86, 0.14, 0.1, 0.1), "M")
    atras = poli([(0.3, 0.9), (0.68, 0.14), (1.06, 0.9)])
    L.pintar(atras, "Y")
    L.pintar(y_(atras, lambda x, y: y <= 0.36 + 0.03 * math.sin(x * 40)), "W")
    L.pintar(poli([(-0.06, 0.9), (0.34, 0.18), (0.76, 0.9)]), "T")
    delante = poli([(-0.02, 0.9), (0.34, 0.25), (0.7, 0.9)])
    L.pintar(delante, "Y")
    L.pintar(y_(delante, lambda x, y: y <= 0.46 + 0.03 * math.sin(x * 40)), "W")
    for x in (0.1, 0.84, 0.94):
        L.pintar(poli([(x - 0.07, 0.92), (x + 0.07, 0.92), (x, 0.66)]), "G")
    L.contorno()


ESCENAS = [
    ("fresa", "Fresa", "S", fresa),
    ("sandia", "Sandía", "S", sandia),
    ("hamburguesa", "Hamburguesa", "S", hamburguesa),
    ("helado", "Helado", "C", helado),
    ("seta", "Seta", "S", seta),
    ("pez", "Pez", "A", pez),
    ("casa", "Casa", "S", casa),
    ("donut", "Donut", "C", donut),
    ("taza", "Taza de café", "O", taza),
    ("pastel", "Pastel", "S", pastel),
    ("gato", "Gato", "C", gato),
    ("barco", "Barco", "S", barco),
    ("cerezas", "Cerezas", "K", cerezas),
    ("pizza", "Pizza", "C", pizza),
    ("arcoiris", "Arcoíris", "S", arcoiris),
    ("manzana", "Manzana", "K", manzana),
    ("flor", "Flor", "S", flor),
    ("tortuga", "Tortuga", "S", tortuga),
    ("pollito", "Pollito", "S", pollito),
    ("rana", "Rana", "S", rana),
    ("pinguino", "Pingüino", "C", pinguino),
    ("buho", "Búho", "P", buho),
    ("cerdo", "Cerdo", "C", cerdo),
    ("conejo", "Conejo", "V", conejo),
    ("mariquita", "Mariquita", "V", mariquita),
    ("abeja", "Abeja", "O", abeja),
    ("caracol", "Caracol", "S", caracol),
    ("ballena", "Ballena", "S", ballena),
    ("pulpo", "Pulpo", "A", pulpo),
    ("zorro", "Zorro", "G", zorro),
    ("oso", "Oso", "M", oso),
    ("aguacate", "Aguacate", "O", aguacate),
    ("platano", "Plátano", "C", platano),
    ("pina", "Piña", "W", pina),
    ("limon", "Limón", "G", limon),
    ("huevo", "Huevo frito", "R", huevo),
    ("zanahoria", "Zanahoria", "K", zanahoria),
    ("uvas", "Uvas", "M", uvas),
    ("taco", "Taco", "A", taco),
    ("cupcake", "Cupcake", "K", cupcake),
    ("cohete", "Cohete", "A", cohete),
    ("coche", "Coche", "S", coche),
    ("globo", "Globo", "S", globo),
    ("faro", "Faro", "A", faro),
    ("cactus", "Cactus", "K", cactus),
    ("arbol", "Árbol", "S", arbol),
    ("sol", "Sol", "C", sol),
    ("luna", "Luna", "P", luna),
    ("paraguas", "Paraguas", "Y", paraguas),
    ("regalo", "Regalo", "C", regalo),
    ("corazon", "Corazón", "O", corazon),
    ("castillo", "Castillo", "S", castillo),
    ("montana", "Montañas", "S", montana),
]


def main():
    laminas = []
    for ident, nombre, fondo, pintar in ESCENAS:
        tamanos = {}
        for lado in LADOS:
            L = Lienzo(lado, fondo)
            pintar(L)
            tamanos[str(lado)] = L.filas()
        nono = {}
        for lado in LADOS_NONO:
            if ident in NONO_FUERA.get(lado, ()):
                continue
            L = Lienzo(lado, fondo)
            pintar(L)
            nono[str(lado)] = L.figura(lineas=lado >= NONO_LINEAS)
        laminas.append({"id": ident, "nombre": nombre, "fondo": fondo,
                        "tamanos": tamanos, "nono": nono})

    datos = {
        "version": 1,
        "nota": "Generado por tools/build_laminas.py. Para cambiar una lamina, cambia su escena alli.",
        "letras": {k: v[0] for k, v in LETRAS.items()},
        "laminas": laminas,
    }
    with io.open(DESTINO, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    print("escrito", DESTINO, len(laminas), "laminas")

    if "--fotos" in sys.argv:
        carpeta = sys.argv[sys.argv.index("--fotos") + 1]
        fotos(laminas, carpeta)


def fotos(laminas, carpeta):
    """Una hoja de contacto por lado, para mirar las laminas a ojo."""
    from PIL import Image, ImageDraw
    os.makedirs(carpeta, exist_ok=True)
    # El lado 20 sale en los dos juegos: por eso cada hoja lleva su clave.
    hojas = [("tamanos", "laminas", lado) for lado in LADOS]
    hojas += [("nono", "nono", lado) for lado in LADOS_NONO]
    for clave, prefijo, lado in hojas:
        celda = max(4, 160 // lado)
        cols = 6
        filas = (len(laminas) + cols - 1) // cols
        hoja = Image.new("RGB", (cols * (lado * celda + 10), filas * (lado * celda + 24)), "#222")
        d = ImageDraw.Draw(hoja)
        for k, lam in enumerate(laminas):
            ox = (k % cols) * (lado * celda + 10) + 5
            oy = (k // cols) * (lado * celda + 24) + 5
            for j, fila in enumerate(lam[clave].get(str(lado), [])):
                for i, ch in enumerate(fila):
                    if ch == ".":
                        continue
                    d.rectangle([ox + i * celda, oy + j * celda,
                                 ox + (i + 1) * celda - 2, oy + (j + 1) * celda - 2],
                                fill=LETRAS[ch][1])
            d.text((ox, oy + lado * celda + 4), lam["id"], fill="#ddd")
        ruta = os.path.join(carpeta, "%s-%d.png" % (prefijo, lado))
        hoja.save(ruta)
        print("foto", ruta)


if __name__ == "__main__":
    main()
