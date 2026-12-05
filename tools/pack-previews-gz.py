#!/usr/bin/env python3
"""Empaqueta las vistas de la función de borde (previews.ts) en formato gzip+base64 numerado.

Desde el despliegue PUBLIC (Edge v2) el `previews.ts` desplegado ya no es un objeto JSON en texto, sino
`const L=[ "000:<base64>", ... ]` que se descomprime al arrancar. Este script lee CUALQUIERA de los dos formatos,
sustituye (opcionalmente) la vista `espiritus` y escribe el formato comprimido.

Uso:
  pack-previews-gz.py <previews.ts desplegado (texto o gz)> <salida previews.ts> [espiritus.preview.html]
  pack-previews-gz.py --check <previews.ts>      # descomprime y lista las vistas y su tamaño

Garantías: las demás vistas quedan idénticas (se comprueba), la vista nueva no contiene <script>.
"""
import base64, gzip, json, re, sys, textwrap

PLAIN = 'export const previews: Record<string,string> = '

def read_views(path):
    src = open(path, encoding='utf-8').read()
    if src.startswith(PLAIN):
        return json.loads(src[len(PLAIN):].strip().rstrip(';'))
    m = re.search(r'const L=\[\n(.*?)\n\];', src, re.S)
    if not m:
        sys.exit('formato de previews.ts no reconocido')
    lines = re.findall(r'"(\d{3}):([^"]*)"', m.group(1))
    for i, (n, _) in enumerate(lines):
        if int(n) != i:
            sys.exit('numeración de líneas rota en ' + n)
    raw = gzip.decompress(base64.b64decode(''.join(b for _, b in lines)))
    return json.loads(raw.decode('utf-8'))

def pack(views):
    raw = json.dumps(views, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    b64 = base64.b64encode(gzip.compress(raw, 9, mtime=0)).decode()
    lines = textwrap.wrap(b64, 110)
    body = ',\n'.join('"%03d:%s"' % (i, l) for i, l in enumerate(lines))
    return ('// Vistas del Mundo 03 (HTML estático, sin scripts): JSON {vista: html} comprimido con gzip y codificado en base64.\n'
            '// Cada línea lleva un número de 3 cifras y ":" (se descartan al leer). Contenido idéntico a las vistas en texto.\n'
            'const L=[\n' + body + '\n];\n'
            'const B=L.map((s,i)=>{if(s.slice(0,4)!==String(i).padStart(3,"0")+":")throw new Error("previews_corrupt");return s.slice(4)}).join("");\n'
            'const bin=Uint8Array.from(atob(B),(ch)=>ch.charCodeAt(0));\n'
            'const text=await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).text();\n'
            'export const previews:Record<string,string>=JSON.parse(text);\n')

def main():
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == '--check':
        for k, v in read_views(a[1]).items():
            print(k, len(v))
        return
    if len(a) not in (2, 3):
        sys.exit(__doc__)
    views = read_views(a[0])
    if len(a) == 3:
        new = open(a[2], encoding='utf-8').read()
        if re.search(r'<script', new, re.I):
            sys.exit('la vista nueva contiene <script>')
        if 'espiritus' not in views:
            sys.exit('el previews.ts base no tiene la vista espiritus')
        before = {k: v for k, v in views.items() if k != 'espiritus'}
        views['espiritus'] = new
        assert {k: v for k, v in views.items() if k != 'espiritus'} == before
    open(a[1], 'w', encoding='utf-8').write(pack(views))
    check = read_views(a[1])
    assert check == views, 'la ida y vuelta no coincide'
    print('OK · vistas:', ', '.join(views), '· otras vistas idénticas · salida', len(open(a[1], encoding='utf-8').read()), 'caracteres')

if __name__ == '__main__':
    main()
