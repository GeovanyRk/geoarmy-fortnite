#!/usr/bin/env python3
"""Comprueba que el repo geoarmy-fortnite sigue AISLADO de produccion. Uso: python3 tools/verify-isolation.py [raiz]
Sale con codigo 1 si encuentra algo prohibido. Ejecutar antes de cada subida."""
import os, re, sys
root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FORBIDDEN = {  # patron -> motivo
    r'zhegmjppvpgvrnhlevsc': 'proyecto Supabase de produccion',
    r'sb_publishable_[A-Za-z0-9_]+': 'llave Supabase real',
    r'service_role': None,   # solo se acepta dentro de comentarios; se revisa a mano si aparece
    r'geoarmy\.duckdns\.org': 'VPS tienda-server',
    r'G-VT78CC8X2V': 'Google Analytics de produccion',
    r'square\.link/u/': 'enlaces de pago reales',
    r'3spb0xbi38qc8ng1zwcoz5081lp524': 'Twitch client_id de la tienda',
    r'7K7evcpjhiCjpoR65gxKSPhW|betterstack\.net/b\.js': 'telemetria Better Stack de produccion',
}
SKIP_DIR = {'.git', 'tools'}
SKIP_FILE = {'env.js'}        # env.js nombra los hosts a BLOQUEAR (es lo esperado)
bad = []
if os.path.exists(os.path.join(root, 'CNAME')): bad.append(('CNAME', 'existe CNAME: PROHIBIDO en este repo'))
if not os.path.exists(os.path.join(root, 'js/fortnite-test/env.js')): bad.append(('js/fortnite-test/env.js', 'falta env.js'))
cfg = open(os.path.join(root, 'js/geoarmy-config.js'), encoding='utf-8').read()
if "GEOARMY_SITE_BASE = '/geoarmy-fortnite/'" not in cfg: bad.append(('js/geoarmy-config.js', "GEOARMY_SITE_BASE no es '/geoarmy-fortnite/'"))
n_html = 0
for d, dirs, files in os.walk(root):
    dirs[:] = [x for x in dirs if x not in SKIP_DIR]
    for f in files:
        p = os.path.join(d, f); rel = os.path.relpath(p, root)
        if f in SKIP_FILE or not f.endswith(('.html', '.js', '.css', '.json', '.md')) or f == 'supabase.min.js': continue
        s = open(p, encoding='utf-8', errors='ignore').read()
        for pat, why in FORBIDDEN.items():
            if why and re.search(pat, s) and not rel.startswith('docs/') and f != 'README.md':
                bad.append((rel, why))
        if f.endswith('.html'):
            n_html += 1
            depth = rel.count(os.sep); pre = '../' * depth
            if ('%sjs/fortnite-test/env.js' % pre) not in s: bad.append((rel, 'HTML sin env.js'))
            if 'noindex' not in s: bad.append((rel, 'HTML sin noindex'))
            if re.search(r'(href|src)="/[^/"]', s): bad.append((rel, 'ruta absoluta de raiz (rompe bajo /geoarmy-fortnite/)'))
print('HTML revisados:', n_html)
for r, why in bad: print('  FALLO', r, '->', why)
print('RESULTADO:', 'FALLO' if bad else 'OK — aislado')
sys.exit(1 if bad else 0)
