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

Para el nonograma sale tambien cada escena a 10, 12 y 14 de lado, solo con
la figura: sin fondo y sin contorno. Un nonograma es de dos estados, asi que
el fondo seria una mancha llena sin nada que deducir, y a 20 de lado las
celdas no caben en un telefono.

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
LADOS_NONO = [10, 12, 14]

# Escenas que a ese lado no se reconocen: las burbujas del pez, el tallo de
# la flor o el rabito de las cerezas son lineas finas y se pierden. Se miro
# una por una con --fotos. A 8 de lado no se reconocia casi ninguna.
NONO_FUERA = {
    10: {"pez", "flor", "cerezas", "pastel"},
    12: {"pez", "flor", "cerezas", "taza"},
    14: {"pez", "flor", "cerezas"},
}

# Las letras tienen que coincidir con Hormigas.COLORES (assets/js/hormigas.js).
LETRAS = {
    "R": ("rojo", "#e2615b"),
    "V": ("verde", "#6bbf7a"),
    "A": ("azul", "#5b8fd9"),
    "M": ("amarillo", "#f2c94c"),
    "P": ("morado", "#a57fd8"),
    "C": ("cian", "#4fc4b6"),
    "N": ("naranja", "#e8873f"),
    "B": ("marron", "#8f6243"),
    "K": ("crema", "#f4ead2"),
    "T": ("tinta", "#3d3346"),
    "W": ("blanco", "#ffffff"),
    "O": ("rosa", "#f4a3bd"),
    "G": ("verde oscuro", "#3e8a50"),
    "S": ("celeste", "#a9dcf2"),
    "Y": ("gris", "#9aa1ab"),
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

    def punto(self, x, y, letra, r=0.022):
        """Un detalle pequeno: siempre deja al menos un cubo."""
        self.pintar(elipse(x, y, r, r), letra)
        i = min(self.n - 1, int(x * self.n))
        j = min(self.n - 1, int(y * self.n))
        self.px[j][i] = letra
        self.fig[j][i] = True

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

    def figura(self):
        """Solo la figura, con '.' donde hay fondo o contorno."""
        return ["".join(self.px[j][i] if self.fig[j][i] else "."
                        for i in range(self.n)) for j in range(self.n)]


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
            nono[str(lado)] = L.figura()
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
    for lado in LADOS + LADOS_NONO:
        clave = "nono" if lado in LADOS_NONO else "tamanos"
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
        ruta = os.path.join(carpeta, "laminas-%d.png" % lado)
        hoja.save(ruta)
        print("foto", ruta)


if __name__ == "__main__":
    main()
