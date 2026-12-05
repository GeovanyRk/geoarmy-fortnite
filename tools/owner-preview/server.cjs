'use strict';
// Protected read-only preview. No database writes, no provider API calls, no secrets in Git.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const PREFIX='/fortnite-preview/';
const ORIGIN='https://geoarmy.tv';
const HOST_ORIGIN='https://geoarmy.duckdns.org';
const COOKIE='ga_fortnite_preview';
const TTL=5*60*1000;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.webp':'image/webp'};
function createPreview({root,authorize,now=Date.now,secure=true,ready=()=>true}){
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
  if(manifest.schema!==1||!manifest.files||typeof manifest.files!=='object')throw Error('Invalid manifest');
  const allowed=new Map();
  for(const [rel,hash] of Object.entries(manifest.files)){
    if(!/^(?:mundo-03\/(?:[a-z-]+\.html|(?:assets|css|js|data)\/[a-z0-9.-]+)|css\/(?:style|v3-theme)\.css|logo\.png)$/i.test(rel)||!types[path.extname(rel)])throw Error('Unexpected manifest path: '+rel);
    const full=path.join(root,rel);
    if(!fs.lstatSync(full).isFile()||fs.realpathSync(full)!==path.resolve(full))throw Error('Unexpected file: '+rel);
    const data=fs.readFileSync(full);
    if(crypto.createHash('sha256').update(data).digest('hex')!==hash)throw Error('Hash mismatch: '+rel);
    allowed.set(rel,{data,type:types[path.extname(rel)]});
  }
  for(const name of ['index','mi-carrera','ranking','historial','espiritus'])if(!allowed.has('mundo-03/'+name+'.html'))throw Error('Missing page '+name);
  const sessions=new Map();
  let attempts=[];
  function headers(res){
    res.setHeader('Cache-Control','private, no-store, max-age=0');
    res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  }
  function send(res,status,msg){res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'});res.end(msg);}
  function redirect(res,to){res.writeHead(303,{Location:to});res.end();}
  function cookie(req){const match=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='));return match?.slice(COOKIE.length+1)||'';}
  function setCookie(res,id,maxAge){res.setHeader('Set-Cookie',COOKIE+'='+id+'; Path='+PREFIX+'; HttpOnly; SameSite=Lax; Max-Age='+maxAge+(secure?'; Secure':''));}
  function prune(){for(const [id,s] of sessions)if(s.until<=now())sessions.delete(id);}
  async function isOwner(token){try{return await authorize(token)===true}catch{return false}}
  async function permitted(req){prune();const id=cookie(req),s=sessions.get(id);if(!s)return false;
    // Check the server-side role again on every protected request. Concurrent requests share only the in-flight check.
    if(!s.check)s.check=isOwner(s.token).finally(()=>{s.check=null});
    const valid=await s.check;
    if(!valid||sessions.get(id)!==s||s.until<=now()){sessions.delete(id);return false;}
    return true;
  }
  const server=http.createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
    headers(res);
    try{
      const pathname=new URL(req.url,'http://127.0.0.1').pathname;
      if(!pathname.startsWith(PREFIX))return send(res,404,'No disponible.');
      const rel=pathname.slice(PREFIX.length);
      if(rel==='health'&&req.method==='GET'){
        if(req.headers.origin===ORIGIN)res.setHeader('Access-Control-Allow-Origin',ORIGIN);
        res.setHeader('Vary','Origin');res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({service:'geoarmy-fortnite-owner-preview',ready:ready()===true}));
      }
      if(rel==='enter'&&req.method==='POST'){
        if(req.headers.origin!==ORIGIN||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type']||''))return send(res,403,'Acceso no autorizado.');
        const t=now();attempts=attempts.filter(x=>x>t-60000);if(attempts.length>=60)return send(res,429,'Demasiados intentos. Regresa a GEO ARMY.');
        attempts.push(t);
        let body='',size=0;
        for await(const chunk of req){size+=chunk.length;if(size>16000)return send(res,413,'Solicitud demasiado grande.');body+=chunk.toString('utf8');}
        const form=new URLSearchParams(body),token=form.get('access_token');
        if(!token||form.getAll('access_token').length!==1||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)||!(await isOwner(token)))return send(res,403,'Acceso exclusivo de OWNER.');
        let exp;try{exp=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8')).exp*1000}catch{return send(res,403,'Sesión no válida.')}
        const until=Math.min(now()+TTL,exp);if(!Number.isFinite(until)||until<=now())return send(res,403,'Sesión caducada.');
        prune();sessions.delete(cookie(req));if(sessions.size>=16)sessions.delete(sessions.keys().next().value);
        const id=crypto.randomBytes(32).toString('hex');sessions.set(id,{token,until,check:null});
        setCookie(res,id,Math.max(1,Math.floor((until-now())/1000)));
        return redirect(res,PREFIX+'mundo-03/index.html');
      }
      if(rel==='exit'&&req.method==='POST'){
        if(req.headers.origin!==HOST_ORIGIN)return send(res,403,'Acceso no autorizado.');
        sessions.delete(cookie(req));setCookie(res,'',0);return redirect(res,ORIGIN+'/#inicio');
      }
      if(!['GET','HEAD'].includes(req.method))return send(res,405,'Método no permitido.');
      if(!(await permitted(req)))return send(res,403,'Acceso exclusivo de OWNER. Entra desde https://geoarmy.tv/.');
      if(!rel)return redirect(res,PREFIX+'mundo-03/index.html');
      const file=allowed.get(rel);if(!file)return send(res,404,'No disponible.');
      res.writeHead(200,{'Content-Type':file.type,'Content-Length':file.data.length});
      return res.end(req.method==='HEAD'?undefined:file.data);
    }catch{if(!res.headersSent)send(res,503,'Vista previa no disponible.');else res.end();}
  });
  server.maxHeadersCount=60;
  return server;
}
function supabaseAuthorizer(url,key){
  const base=new URL(url);if(base.protocol!=='https:'||!base.hostname.endsWith('.supabase.co')||base.username||base.password||!key)throw Error('Invalid Supabase configuration');
  return async(token)=>{
    const response=await fetch(new URL('/rest/v1/rpc/ga_is_my_owner_v1',base),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}',redirect:'error',signal:AbortSignal.timeout(5000)});
    return response.ok&&(await response.json())===true;
  };
}
if(require.main===module){
  const root=process.env.GA_PREVIEW_ROOT,port=Number(process.env.GA_PREVIEW_PORT||3402);
  if(!root||!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid preview config');
  createPreview({root,authorize:supabaseAuthorizer(process.env.GA_SUPABASE_URL,process.env.GA_SUPABASE_PUBLIC_KEY),ready:()=>Boolean(process.env.GA_PREVIEW_READY_FILE&&fs.existsSync(process.env.GA_PREVIEW_READY_FILE))}).listen(port,'127.0.0.1',()=>console.log('OWNER preview ready on loopback'));
}
module.exports={createPreview,supabaseAuthorizer};
