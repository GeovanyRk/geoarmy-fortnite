#!/usr/bin/env python3
"""Genera, SIN publicar nada, los artefactos de la vista protegida OWNER de Espíritus (acceso anticipado en geoarmy.tv).
Uso: python3 tools/build-owner-espiritus.py <salida/> [--minimal-catalog]
  --minimal-catalog  incrusta el catálogo mínimo de reserva (data/espiritus.fallback.json, 10 espíritus sin tarjetas) en lugar del catálogo completo:
                     la función de borde sustituye ese contenido por el catálogo vigente del servidor (spirit_catalog_v1) y solo usa el mínimo si esa lectura falla.
Produce:
  <salida>/espiritus.preview.html             HTML que la función de borde entrega SOLO a la cuenta OWNER (clave «espiritus»). Sin <script>;
                                              el catálogo viaja incrustado en <div id="gafCatalog"> (no hay peticiones desde el iframe aislado).
  <salida>/js/fortnite-owner-ui-v1/espiritus.js   Paquete de scripts (mismo orden que la página de pruebas, con el adaptador PUENTE en lugar de
                                              Supabase/simulador). No contiene datos: se publica en el sitio como los otros tres paquetes OWNER.
  <salida>/MANIFEST.json                      Hashes SHA-256 y commit de origen (la «release» que fijan la función de borde y el padre).
Nunca modifica el repositorio. Quita los bloques GAF-TEST, el simulador y los adaptadores @gaf-test-only."""
import hashlib, html, json, os, re, subprocess, sys
args = [a for a in sys.argv[1:] if a != '--minimal-catalog']; MINIMAL = '--minimal-catalog' in sys.argv[1:]
if len(args) != 1: sys.exit(__doc__)
out = args[0]; root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); m3 = os.path.join(root, 'mundo-03')
rd = lambda p: open(os.path.join(m3, p), encoding='utf-8').read()
SITE = 'https://geoarmy.tv/'
src = rd('espiritus.html')
src = re.sub(r'[ \t]*<!-- GAF-TEST:BEGIN -->[\s\S]*?<!-- GAF-TEST:END -->[ \t]*\n?', '', src)       # env.js, noindex de pruebas, simulador
src = re.sub(r'[ \t]*<script\b[^>]*>[\s\S]*?</script>[ \t]*\n?', '', src, flags=re.I)                 # sin scripts: los pone el padre con nonce
# hojas de estilo propias de Mundo 03 -> un único <style> (el iframe no puede cargar rutas relativas)
css_files = ['css/mundo-03.css', 'css/seccion.css', 'css/mi-carrera.css', 'css/espiritus.css']
for f in css_files: src = re.sub(r'[ \t]*<link rel="stylesheet" href="%s"\s*/?>[ \t]*\n?' % re.escape(f), '', src)
for f in ('css/style.css', 'css/v3-theme.css'): src = src.replace('href="../%s"' % f, 'href="%s%s"' % (SITE, f))
style = '<style>' + '\n'.join(rd(f) for f in css_files) + '</style>'
csp = ("<meta name=\"robots\" content=\"noindex,nofollow\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline' https://geoarmy.tv "
       "https://fonts.googleapis.com; img-src https://geoarmy.tv https://raw.githubusercontent.com data:; font-src https://fonts.gstatic.com https://geoarmy.tv; "
       "script-src 'none'; form-action 'none'; base-uri 'none'\">")
src = src.replace('</head>', csp + style + '</head>', 1)
# enlaces y recursos relativos -> absolutos; los enlaces salen del iframe (target _top)
src = re.sub(r'(href|src)="\.\./([^"]+)"', lambda m: '%s="%s%s"' % (m.group(1), SITE, m.group(2)), src)
src = re.sub(r'href="(index\.html[^"]*)"', lambda m: 'href="%smundo-03/%s"' % (SITE, m.group(1)), src)
src = re.sub(r'<a\b(?![^>]*\btarget=)([^>]*\bhref="https://(?:geoarmy\.tv|twitch\.tv)[^"]*"[^>]*)>', r'<a target="_top" \1>', src)
# catálogo incrustado (datos protegidos: solo viajan dentro de la respuesta de la función de borde)
cat = json.dumps(json.load(open(os.path.join(m3, 'data/espiritus.fallback.json' if MINIMAL else 'data/espiritus.json'), encoding='utf-8')), ensure_ascii=False, separators=(',', ':'))
src = src.replace('</main>', '</main>\n<div id="gafCatalog" hidden>' + html.escape(cat, quote=False) + '</div>', 1)
assert not re.search(r'<script\b', src, re.I), 'la vista no puede contener <script>'
assert not re.search(r'GAF-TEST|fortnite-test|gaf-test|\.invalid|TEST — FORTNITE|mock|espiritus-sim', src), 'resto de entorno de pruebas'
assert 'script-src \'none\'; form-action \'none\'; base-uri \'none\'' in src and src.startswith('<!DOCTYPE html>')
# paquete de scripts
order = ['js/m3f-ui.js', 'js/fortnite-espiritus.js', 'js/espiritus-ficha.js', 'js/espiritus-share.js', 'js/espiritus-progress-bridge.js', 'js/espiritus.js']
bundle = '/* GEO ARMY · Mundo 03 · Espíritus · vista protegida OWNER (paquete generado por tools/build-owner-espiritus.py; no editar a mano). */\n' + \
    '\n'.join(';/* ' + f + ' */\n' + rd(f) for f in order) + '\n'
assert not re.search(r'@gaf-test-only|localStorage\.setItem\(\s*[\'"]m3f:espiritus:mock', bundle)
os.makedirs(os.path.join(out, 'js/fortnite-owner-ui-v1'), exist_ok=True)
open(os.path.join(out, 'espiritus.preview.html'), 'w', encoding='utf-8').write(src)
open(os.path.join(out, 'js/fortnite-owner-ui-v1/espiritus.js'), 'w', encoding='utf-8').write(bundle)
commit = subprocess.run(['git', '-C', root, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip()
dirty = bool(subprocess.run(['git', '-C', root, 'status', '--porcelain'], capture_output=True, text=True).stdout.strip())
sha = lambda s: hashlib.sha256(s.encode('utf-8')).hexdigest()
json.dump({'source_commit': commit, 'working_tree_clean': not dirty, 'preview_html_sha256': sha(src), 'bundle_sha256': sha(bundle),
           'minimal_catalog': MINIMAL, 'preview_html_bytes': len(src.encode()), 'bundle_bytes': len(bundle.encode())}, open(os.path.join(out, 'MANIFEST.json'), 'w'), indent=2)
print('OK', out, '· commit', commit[:12], '· limpio' if not dirty else '· ÁRBOL SIN COMMIT (no usar como release)')
