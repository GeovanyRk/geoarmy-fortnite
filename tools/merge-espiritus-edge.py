#!/usr/bin/env python3
"""Fusiona la vista «espiritus» en el previews.ts QUE ESTÉ DESPLEGADO en la función de borde, sin tocar las demás vistas.
Motivo: otro trabajo (rediseño visual de Mi carrera, Ranking e Historial) también actualiza esas vistas; si se desplegara una copia antigua del archivo
se perdería su trabajo. Por eso este script parte SIEMPRE del archivo desplegado en el momento del despliegue.
Uso: python3 tools/merge-espiritus-edge.py <previews.ts desplegado> <espiritus.preview.html> <previews.ts de salida>
No toca index.ts (la constante RELEASE no cambia). Comprueba que las otras vistas quedan idénticas y que la vista nueva no contiene <script>.
No despliega nada."""
import json, re, sys
if len(sys.argv) != 4: sys.exit(__doc__)
cur, new, out = sys.argv[1:]
PRE = 'export const previews: Record<string,string> = '
s = open(cur, encoding='utf-8').read().rstrip()
assert s.startswith(PRE) and s.endswith(';'), 'formato inesperado de previews.ts'
views = json.loads(s[len(PRE):-1])
html = open(new, encoding='utf-8').read()
assert html.startswith('<!DOCTYPE html>') and not re.search(r'<script\b', html, re.I) and "script-src 'none'; form-action 'none'; base-uri 'none'" in html
before = dict(views); views['espiritus'] = html
assert all(views[k] == before[k] for k in before if k != 'espiritus'), 'las otras vistas cambiaron'
open(out, 'w', encoding='utf-8').write(PRE + json.dumps(views, ensure_ascii=False) + ';')
print('OK · vistas:', ', '.join(views), '· otras vistas idénticas · espiritus', len(html), 'caracteres')
