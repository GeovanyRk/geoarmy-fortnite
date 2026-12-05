'use strict';
// Only this build directory is served. Never publish it with GitHub Pages.
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto'), cp=require('node:child_process');
const source=path.resolve(__dirname,'../..');
const [prodArg,outArg]=process.argv.slice(2);
if(!prodArg||!outArg) throw Error('Usage: node tools/owner-preview/build.cjs PRODUCTION_CHECKOUT NEW_OUTPUT_DIR');
const prod=path.resolve(prodArg), out=path.resolve(outArg);
const approvedProd='9aa796cff5ea3c5ae9640803757fa9127cde403b';
if(cp.execFileSync('git',['-C',prod,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==approvedProd) throw Error('Production checkout not at approved SHA');
if(fs.existsSync(out)) throw Error('Choose a new output directory');
const pages=['index','mi-carrera','ranking','historial','espiritus'];
const js=['fortnite-model','fortnite-ranking','fortnite-history','m3f-ui','mi-carrera','ranking','historial','fortnite-espiritus','espiritus-ficha','espiritus-share','espiritus'];
const css=['mundo-03','pines','pin-espiritus','seccion','mi-carrera','ranking','historial','espiritus'];
const manifest={};
function write(rel,data){const dest=path.join(out,rel);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,data);manifest[rel]=crypto.createHash('sha256').update(data).digest('hex');}
function copy(root,rel){const full=path.join(root,rel);if(!fs.lstatSync(full).isFile())throw Error('Not a file: '+rel);write(rel,fs.readFileSync(full));}
for(const n of ['css/style.css','css/v3-theme.css','logo.png'])copy(prod,n);
for(const n of css)copy(source,'mundo-03/css/'+n+'.css');
for(const n of js){
  const rel='mundo-03/js/'+n+'.js';
  if(n!=='espiritus'){copy(source,rel);continue;}
  // With no adapter (as in this preview), startSession must not render before the catalog loads.
  const code=fs.readFileSync(path.join(source,rel),'utf8'),old='if (!S.adapter) { refreshAll(); return; }';
  if(code.split(old).length!==2)throw Error('Unexpected Espiritus startSession implementation');
  write(rel,code.replace(old,'if (!S.adapter) { if (S.catalog) refreshAll(); return; }'));
}
copy(source,'mundo-03/assets/escenario-interior.png');
const catalog=JSON.parse(fs.readFileSync(path.join(source,'mundo-03/data/espiritus.json'),'utf8'));
if(catalog.seasons?.length!==1||catalog.seasons[0].id!=='infinite-s1'||catalog.seasons[0].status!=='coming_soon'||catalog.seasons[0].spirits?.length||catalog.variants?.length)throw Error('This preview expects an empty Infinite S1 catalog');
copy(source,'mundo-03/data/espiritus.json');
write('mundo-03/js/owner-preview-state.js',fs.readFileSync(path.join(__dirname,'state.js')));
for(const n of pages){
  let h=fs.readFileSync(path.join(source,'mundo-03',n+'.html'),'utf8');
  h=h.replace(/<!-- GAF-TEST:BEGIN -->[\s\S]*?<!-- GAF-TEST:END -->/g,'');
  h=h.replace(/<script src="(?:https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js[^"]*|\.\.\/js\/(?:geoarmy-config|geoarmy-account|geoarmy-ranks)\.js|js\/(?:mundo-03|espiritus-progress)\.js)"><\/script>/g,'');
  h=h.replace(/<script src="js\/fortnite-adapter-gateway\.js"><\/script>/g,'<script src="js/owner-preview-state.js"></script>');
  h=h.replace('<div id="geoAccountWidget"></div>','<span class="m3f-chip m3f-tone-ok" aria-label="Acceso exclusivo de propietario">♛ OWNER</span><form method="post" action="/fortnite-preview/exit"><button type="submit" class="v3-join-btn" style="white-space:nowrap">Salir</button></form>');
  h=h.replace(/href="\.\.\/index\.html#inicio"/g,'href="https://geoarmy.tv/#inicio"').replace(/href="\.\.\/guia\.html"/g,'href="https://geoarmy.tv/guia.html"');
  h=h.replace('</head>','<meta name="robots" content="noindex,nofollow,noarchive"/>\n</head>');
  h=h.replace('Mundo 03 · Fortnite</p>','Mundo 03 · Fortnite · Infinite S1</p>');
  // No account SDK, no production configuration, no real gateway, no simulators.
  if(/GAF-TEST:|fortnite-test\/|adapter-mock\.js|progress-mock\.js|-(?:sim)\.js|geoarmy-config\.js"|geoarmy-account\.js"|fortnite-adapter-gateway\.js"|admin-espiritus\.html"/i.test(h))throw Error('Forbidden reference '+n);
  write('mundo-03/'+n+'.html',h);
}
const manifestPath=path.join(out,'manifest.json');
fs.writeFileSync(manifestPath,JSON.stringify({schema:1,source:cp.execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),files:manifest},null,2)+'\n');
console.log('Prepared '+Object.keys(manifest).length+' allowlisted files. No backend enabled.');
