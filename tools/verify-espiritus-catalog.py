#!/usr/bin/env python3
"""Guarda del catálogo de Espíritus: protege el progreso de los usuarios al actualizar mundo-03/data/espiritus.json.
El progreso se guarda por (temporada, espíritu, variante). Si un id ya publicado desaparece o cambia, esas filas dejan de coincidir con
el catálogo (no se borran del servidor, pero el usuario deja de verlas). Este script compara el catálogo actual con una referencia git
y AVISA/FALLA ante cualquier id retirado o renombrado.
Uso:  python3 tools/verify-espiritus-catalog.py [referencia-git=HEAD] [--allow-retire]
      (--allow-retire: acepta retiradas conscientes; las lista igualmente)
Salida: 0 = seguro · 1 = hay ids publicados que desaparecen · 2 = error de uso/formato."""
import json, re, subprocess, sys
PATH = 'mundo-03/data/espiritus.json'
ID = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$')
args = [a for a in sys.argv[1:] if not a.startswith('--')]; allow = '--allow-retire' in sys.argv
ref = args[0] if args else 'HEAD'

def keys(cat):
    out, bad = set(), []
    for s in cat.get('seasons', []):
        for sp in s.get('spirits', []) or []:
            for v in sp.get('variants', []) or []:
                k = (s.get('id'), sp.get('id'), v.get('variant'))
                if not all(isinstance(x, str) and ID.match(x) for x in k): bad.append(k)
                out.add(k)
    return out, bad
try:
    cur = json.load(open(PATH, encoding='utf-8'))
    old = json.loads(subprocess.check_output(['git', 'show', f'{ref}:{PATH}'], stderr=subprocess.DEVNULL).decode('utf-8'))
except Exception as e:
    print('No se pudo leer el catálogo actual o el de', ref, '->', e); sys.exit(2)
kc, bad = keys(cur); ko, _ = keys(old)
if bad:
    print('✖ ids no válidos para la persistencia (solo letras, números, _ y -; máx. 64):'); [print('  ', b) for b in sorted(bad, key=str)]; sys.exit(1)
removed, added = sorted(ko - kc), sorted(kc - ko)
print(f'Catálogo vs {ref}: {len(ko)} → {len(kc)} elementos · +{len(added)} nuevos · −{len(removed)} retirados')
for k in added: print('  + nuevo   ', '/'.join(k))
for k in removed: print('  − RETIRADO', '/'.join(k))
if removed and not allow:
    print('\n✖ Hay elementos ya publicados que desaparecen del catálogo. Los usuarios que los marcaron conservan su fila en el servidor (huérfana),\n'
          '  pero dejarán de verlos. Si es a propósito (error corregido, retirada), repite con --allow-retire; si fue un cambio de id, NO lo hagas:\n'
          '  cambia solo el texto (name/label) y deja el id.'); sys.exit(1)
print('✔ ids existentes intactos' + (' (retiradas aceptadas con --allow-retire)' if removed else '')); sys.exit(0)
