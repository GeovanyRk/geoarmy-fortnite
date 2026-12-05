'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {createPreview}=require('./server.cjs');
const root=process.env.GA_TEST_PREVIEW_ROOT;
if(!root)throw Error('GA_TEST_PREVIEW_ROOT required');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
test('built pages: no TEST code, no live account/backend, all local paths exist',()=>{
  for(const page of ['index','mi-carrera','ranking','historial','espiritus']){
    const rel='mundo-03/'+page+'.html',html=fs.readFileSync(path.join(root,rel),'utf8');
    assert.match(html,/♛ OWNER/);assert.match(html,/fortnite-preview\/exit/);
    assert.doesNotMatch(html,/GAF-TEST:|geoarmy-config\.js"|geoarmy-account\.js"|fortnite-adapter-gateway\.js"|progress-mock\.js|adapter-mock\.js|admin-espiritus\.html"|fortnite-test\/|-(?:sim)\.js"/);
    for(const m of html.matchAll(/(?:href|src)="([^"]+)"/g)){
      const u=m[1].split('#')[0];
      if(!u||/^(?:https?:|\/)/.test(u))continue;
      const resolved=path.posix.normalize(path.posix.join('mundo-03',u));
      assert.ok(manifest.files[resolved],page+': missing '+resolved);
    }
  }
  for(const file of Object.keys(manifest.files).filter(f=>f.endsWith('.js')))cp.execFileSync(process.execPath,['--check',path.join(root,file)]);
  const c=JSON.parse(fs.readFileSync(path.join(root,'mundo-03/data/espiritus.json'),'utf8'));
  assert.equal(c.seasons[0].id,'infinite-s1');assert.equal(c.seasons[0].status,'coming_soon');assert.equal(c.seasons[0].spirits.length,0);
});
test('protected HTTP routes, owner role, session expiry, exit, asset access',async(t)=>{
  let time=Date.now(),enabled=true,ready=false;
  const payload=Buffer.from(JSON.stringify({exp:Math.floor(time/1000)+3600})).toString('base64url');
  const good='owner.'+payload+'.test',bad='member.'+payload+'.test';
  const server=createPreview({root,authorize:async token=>enabled&&token===good,now:()=>time,secure:true,ready:()=>ready});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port+'/fortnite-preview/';
  async function enter(token,origin='https://geoarmy.tv'){
    return fetch(base+'enter',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({access_token:token}),redirect:'manual'});
  }
  let r=await fetch(base+'health',{headers:{Origin:'https://geoarmy.tv'}});assert.equal(r.status,200);assert.equal(r.headers.get('access-control-allow-origin'),'https://geoarmy.tv');assert.equal((await r.json()).ready,false);ready=true;
  r=await fetch(base+'health',{headers:{Origin:'https://geoarmy.tv'}});assert.equal((await r.json()).ready,true);
  for(const rel of ['mundo-03/index.html','mundo-03/ranking.html','mundo-03/assets/escenario-interior.png','mundo-03/data/espiritus.json']){r=await fetch(base+rel);assert.equal(r.status,403);}
  assert.equal((await enter(bad)).status,403);assert.equal((await enter(good,'https://example.com')).status,403);
  r=await enter(good);assert.equal(r.status,303);assert.equal(r.headers.get('location'),'/fortnite-preview/mundo-03/index.html');
  const set=r.headers.get('set-cookie');assert.match(set,/HttpOnly/);assert.match(set,/Secure/);assert.match(set,/SameSite=Lax/);assert.doesNotMatch(set,/owner\./);
  let cookie=set.split(';')[0];
  for(const file of Object.keys(manifest.files)){
    r=await fetch(base+file,{headers:{Cookie:cookie}});assert.equal(r.status,200,file);assert.match(r.headers.get('cache-control'),/no-store/);await r.arrayBuffer();
  }
  assert.equal((await fetch(base+'manifest.json',{headers:{Cookie:cookie}})).status,404);
  assert.equal((await fetch(base+'mundo-03/admin-espiritus.html',{headers:{Cookie:cookie}})).status,404);
  assert.equal((await fetch(base+'mundo-03/js/fortnite-adapter-mock.js',{headers:{Cookie:cookie}})).status,404);
  assert.equal((await fetch(base+'mundo-03/index.html',{method:'POST',headers:{Cookie:cookie}})).status,405);
  enabled=false;assert.equal((await fetch(base+'mundo-03/index.html',{headers:{Cookie:cookie}})).status,403);
  enabled=true;r=await enter(good);cookie=r.headers.get('set-cookie').split(';')[0];
  r=await fetch(base+'exit',{method:'POST',headers:{Origin:'https://geoarmy.duckdns.org',Cookie:cookie},redirect:'manual'});assert.equal(r.status,303);
  assert.equal((await fetch(base+'mundo-03/index.html',{headers:{Cookie:cookie}})).status,403);
  r=await enter(good);cookie=r.headers.get('set-cookie').split(';')[0];time+=300001;
  assert.equal((await fetch(base+'mundo-03/index.html',{headers:{Cookie:cookie}})).status,403);
});
