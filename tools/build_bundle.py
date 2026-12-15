#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Convierte los .json de data/ en data/bundle.js.

El navegador lee bundle.js, no los .json, porque con doble clic en index.html
no se puede hacer fetch de archivos locales. Los .json son la fuente que se
edita a mano.

Uso:  python tools/build_bundle.py
"""
import io
import json
import os

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
DATOS = os.path.join(RAIZ, "data")

FUENTES = {
    "palabras": "palabras.json",
    "lecturas": "lecturas.json",
    "figuras": "figuras.json",
    "modelos": "modelos.json",
    "laminas": "laminas.json",
    "pixeles": "pixeles.json",
}


def main():
    bundle = {}
    for clave, archivo in FUENTES.items():
        ruta = os.path.join(DATOS, archivo)
        if not os.path.exists(ruta):
            print("falta", archivo, "(se deja vacio)")
            bundle[clave] = {"items": []}
            continue
        with io.open(ruta, encoding="utf-8") as f:
            bundle[clave] = json.load(f)
        print("leido", archivo)

    cuerpo = json.dumps(bundle, ensure_ascii=False, separators=(",", ":"))
    destino = os.path.join(DATOS, "bundle.js")
    with io.open(destino, "w", encoding="utf-8") as f:
        f.write("/* Generado por tools/build_bundle.py. No editar a mano.\n")
        f.write("   La fuente son los .json de esta misma carpeta. */\n")
        f.write("var Datos = " + cuerpo + ";\n")

    tam = os.path.getsize(destino)
    print("escrito", destino, "(%.1f KB)" % (tam / 1024.0))
    for clave in bundle:
        items = (bundle[clave].get("items") or bundle[clave].get("textos")
                 or bundle[clave].get("cuadros") or bundle[clave].get("laminas") or bundle[clave].get("piezas") or [])
        print("  %-10s %d" % (clave, len(items)))


if __name__ == "__main__":
    main()
