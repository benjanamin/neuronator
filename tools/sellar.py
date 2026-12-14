# -*- coding: utf-8 -*-
"""Pone el sello de version en sw.js.

El nombre de la cache pasa a ser el resumen del contenido de los archivos
que la cache guarda. Asi no hay nada que acordarse de subir: si cambia un
archivo, cambia el nombre, y el telefono se baja la version nueva.

    python tools/sellar.py          escribe el sello
    python tools/sellar.py --ver    solo lo calcula y lo imprime

La comprobacion vive en tools/test_app.mjs. Si falla, corre este script.
"""
import hashlib
import io
import os
import re
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SW = os.path.join(RAIZ, "sw.js")


def archivos():
    """Los que lista SHELL, mas el propio sw.js sin su linea de sello."""
    texto = io.open(SW, encoding="utf-8").read()
    bloque = re.search(r"const SHELL = \[(.*?)\];", texto, re.S)
    rutas = re.findall(r"'([^']+)'", bloque.group(1))
    return [r for r in rutas if r != "./"]


def sello():
    h = hashlib.sha256()
    for ruta in sorted(archivos()):
        entera = os.path.join(RAIZ, ruta.replace("/", os.sep))
        if not os.path.exists(entera):
            raise SystemExit("sw.js nombra un archivo que no existe: " + ruta)
        h.update(ruta.encode("utf-8"))
        h.update(open(entera, "rb").read())
    # El propio sw.js cuenta, menos la linea del sello: si no, nunca cuadra.
    propio = io.open(SW, encoding="utf-8").read()
    propio = re.sub(r"const CACHE = '[^']*';", "", propio)
    h.update(propio.encode("utf-8"))
    return h.hexdigest()[:12]


def main():
    s = sello()
    if "--ver" in sys.argv:
        print(s)
        return
    texto = io.open(SW, encoding="utf-8").read()
    nuevo = re.sub(r"const CACHE = '[^']*';", "const CACHE = 'neuronator-%s';" % s, texto)
    if nuevo == texto:
        print("sin cambios:", s)
        return
    io.open(SW, "w", encoding="utf-8", newline="\n").write(nuevo)
    print("sellado:", s)


if __name__ == "__main__":
    main()
