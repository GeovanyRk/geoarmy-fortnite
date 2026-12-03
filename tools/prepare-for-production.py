#!/usr/bin/env python3
"""Prepara COPIAS listas para producción de archivos de este repo (nunca modifica el repo).
Uso: python3 tools/prepare-for-production.py <salida/> <archivo-o-carpeta> [...]
Quita los bloques <!-- GAF-TEST:BEGIN --> ... <!-- GAF-TEST:END --> (env.js + noindex) y AVISA de cualquier resto
de entorno de pruebas ('/geoarmy-fortnite/', 'fortnite-test', 'gaf-test', 'TEST — FORTNITE', *.invalid).
Los archivos que contengan la marca '@gaf-test-only' (adaptador de datos sintéticos, simulador de estados) NO se copian: son solo de TEST."""
import os, re, shutil, sys
if len(sys.argv) < 3: sys.exit(__doc__)
out = sys.argv[1]; srcs = sys.argv[2:]
BLOCK = re.compile(r'[ \t]*<!-- GAF-TEST:BEGIN -->[\s\S]*?<!-- GAF-TEST:END -->[ \t]*\n?')
WARN = re.compile(r"/geoarmy-fortnite/|fortnite-test|gaf-test|TEST — FORTNITE|\.invalid|GEOARMY_TEST")
warns = []; skipped = []
TESTONLY = '@gaf-test-only'
def handle(path, rel):
    dst = os.path.join(out, rel); os.makedirs(os.path.dirname(dst), exist_ok=True)
    if path.endswith(('.html', '.js', '.css', '.json', '.md')):
        s = open(path, encoding='utf-8').read()
        if TESTONLY in s[:600]: skipped.append(rel); return   # archivo solo-TEST: no va a producción
        s2 = BLOCK.sub('', s)
        for m in WARN.finditer(s2): warns.append((rel, m.group(0)))
        open(dst, 'w', encoding='utf-8').write(s2)
    else: shutil.copy2(path, dst)
for s in srcs:
    if os.path.isdir(s):
        for d, _, fs in os.walk(s):
            for f in fs: p = os.path.join(d, f); handle(p, os.path.relpath(p, '.'))
    else: handle(s, os.path.relpath(s, '.'))
print('Copias listas en:', out)
for rel in skipped: print('  ⛔ omitido (solo TEST, @gaf-test-only):', rel)
for rel, w in sorted(set(warns)): print('  ⚠ revisar a mano:', rel, '->', w)
print('SIN AVISOS' if not warns else '%d aviso(s)' % len(set(warns)))
