import assert from 'node:assert/strict';
let handler; globalThis.Deno={serve:f=>{handler=f},env:{get:k=>({SUPABASE_URL:'https://x.supabase.test',SUPABASE_ANON_KEY:'anon'})[k]}};
let state={user:'u1',owner:false,mode:'owner',profile:true,accessRpc:'ok',ownerRpc:'ok',calls:[]};
globalThis.fetch=async(url,opt)=>{const u=String(url);state.calls.push(u);
 const j=(o,s=200)=>new Response(JSON.stringify(o),{status:s});
 if(u.endsWith('/auth/v1/user'))return state.user?j({id:state.user}):j({},401);
 if(u.endsWith('/rpc/ga_is_my_owner_v1'))return state.ownerRpc==='ok'?j(state.owner):j({},500);
 if(u.endsWith('/rpc/spirit_access_v1')){if(state.accessRpc!=='ok')return j({},404);
   const allowed=state.owner||(state.mode==='public'&&state.profile);return j(state.owner?{allowed:true,role:'owner',mode:state.mode}:{allowed,role:allowed?'member':'none'});}
 throw new Error('unexpected '+u)};
await import('./index.ts');
const call=async(view,{auth='Bearer t',origin='https://geoarmy.tv',method='POST',raw}={})=>{const r=await handler(new Request('https://f.test/',{method,headers:{origin,...(auth?{authorization:auth}:{}),'content-type':'application/json'},body:method==='POST'?(raw??JSON.stringify({view})):undefined}));let b={};try{b=await r.json()}catch{}return {s:r.status,b}};
const set=o=>Object.assign(state,{user:'u1',owner:false,mode:'owner',profile:true,accessRpc:'ok',ownerRpc:'ok',calls:[]},o);
let n=0;const ok=(c,m)=>{assert.ok(c,m);n++};
const views=['index','mi-carrera','ranking','historial','espiritus'];
// OWNER: todo como antes, en cualquier modo
for(const mode of ['owner','public']){set({owner:true,mode});
 let r=await call('access');ok(r.s===200&&r.b.allowed===true&&r.b.role==='owner','owner access '+mode);
 for(const v of views){r=await call(v);ok(r.s===200&&r.b.html&&r.b.role==='owner','owner '+v+' '+mode)}}
// MIEMBRO en PUBLIC: solo access y espiritus
set({mode:'public'});let r=await call('access');ok(r.s===200&&r.b.role==='member'&&r.b.allowed===true,'member access');
r=await call('espiritus');ok(r.s===200&&r.b.html==='<!DOCTYPE html>E'&&r.b.role==='member','member espiritus');
for(const v of ['index','mi-carrera','ranking','historial']){r=await call(v);ok(r.s===200&&r.b.html&&r.b.role==='member','member entra a '+v)}
for(const v of ['admin-espiritus','__proto__','constructor','toString',undefined,5,null]){r=await call(v);ok(r.s===403&&!r.b.html,'member bloqueado en '+String(v))}
// MIEMBRO en modo owner: nada
set({mode:'owner'});for(const v of ['access',...views]){r=await call(v);ok(r.s===403&&!r.b.html&&!('allowed' in r.b),'modo owner bloquea '+v)}
// miembro sin perfil
set({mode:'public',profile:false});r=await call('espiritus');ok(r.s===403,'sin perfil bloqueado');
// RPC de acceso ausente (migración 006 sin aplicar): miembro bloqueado, OWNER intacto
set({mode:'public',accessRpc:'missing'});r=await call('espiritus');ok(r.s===403,'sin 006: miembro bloqueado');
set({owner:true,accessRpc:'missing'});r=await call('espiritus');ok(r.s===200,'sin 006: OWNER sigue');
// fallos
set({ownerRpc:'fail'});r=await call('access');ok(r.s===503,'fallo de autoridad → 503');
set({user:null});r=await call('access');ok(r.s===401,'JWT inválido → 401');
set({});r=await call('access',{auth:''});ok(r.s===401,'sin cabecera → 401');
r=await call('access',{auth:'Bearer a b'});ok(r.s===401,'cabecera mal formada');
r=await call('access',{origin:'https://evil.test'});ok(r.s===403,'origen ajeno');
r=await call('access',{method:'GET'});ok(r.s===405,'GET');
r=await handler(new Request('https://f.test/',{method:'OPTIONS',headers:{origin:'https://geoarmy.tv'}}));ok(r.status===204,'OPTIONS');
set({owner:true});r=await call('x',{raw:'no-json'});ok(r.s===400,'cuerpo inválido');
// el HTML nunca viaja a quien no tiene acceso y no se filtra el token en respuestas
set({});const rr=await handler(new Request('https://f.test/',{method:'POST',headers:{origin:'https://geoarmy.tv',authorization:'Bearer SECRETTOKEN'},body:'{"view":"espiritus"}'}));ok(!(await rr.text()).includes('SECRETTOKEN'),'sin eco del token');
console.log('EDGE OK',n);
