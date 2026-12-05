import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import vm from 'node:vm';

const {Client}=createRequire(import.meta.url)(process.env.SPIRITS_TEST_PG_MODULE ?? 'pg');
const [authUrl,restUrl,socket,dataDirectory]=process.argv.slice(2);
const loopback=/^http:\/\/127\.0\.0\.1:(\d+)$/u;
assert.match(authUrl ?? '',loopback);
assert.match(restUrl ?? '',loopback);
assert.match(socket ?? '',/^\/tmp\/geoarmy-espiritus\.[A-Za-z0-9]+\/test-socket$/u);
assert.match(dataDirectory ?? '',/^\/tmp\/geoarmy-espiritus\.[A-Za-z0-9]+\/test-data$/u);
const dbOptions={host:socket,port:Number(process.env.SPIRITS_TEST_DB_PORT ?? 55438),database:'spirits_test',user:'postgres'};
const db=new Client(dbOptions);
const actor=()=>'spirit-'+randomBytes(4).toString('hex')+'@example.invalid';
const password=()=>randomBytes(20).toString('hex');
const item=(spirit, more={})=>({season:'test-season',spirit,variant:'base',owned:true,mastered:false,base_rev:0,...more});
const tested=[];
function pass(message){tested.push(message);console.log('OK · '+message);}
function claims(token){return JSON.parse(Buffer.from(token.split('.')[1],'base64url'));}
async function request(base,path,{method='GET',data,token}={}){
  const headers={Accept:'application/json'};
  if(data!==undefined)headers['Content-Type']='application/json';
  if(token) headers.Authorization='Bearer '+token;
  const response=await fetch(base+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data),
    signal:AbortSignal.timeout(20000)});
  const text=await response.text();
  return {status:response.status,headers:response.headers,data:text?JSON.parse(text):null};
}
async function signup(){
  const credentials={email:actor(),password:password()};
  const res=await request(authUrl,'/signup',{method:'POST',data:credentials});
  assert.equal(res.status,200,res.data?.msg ?? res.data?.message);
  assert.ok(res.data.access_token);
  return {credentials,token:res.data.access_token,user:res.data.user.id,sid:claims(res.data.access_token).session_id};
}
async function secondSession(target){
  const res=await request(authUrl,'/token?grant_type=password',{method:'POST',data:target.credentials});
  assert.equal(res.status,200);
  return {token:res.data.access_token,user:res.data.user.id,sid:claims(res.data.access_token).session_id};
}
const actualSave=(origin,changes,expected=origin,device='synthetic')=>request(restUrl,'/rpc/spirit_collection_save',{
  method:'POST',token:origin?.token,data:{p_changes:changes,p_expected_user:expected.user,p_expected_session:expected.sid,p_device:device},
});
const get=origin=>request(restUrl,'/rpc/spirit_collection_get',{token:origin?.token});
async function rows(origin){
  const result=await get(origin);
  assert.equal(result.status,200);
  return result.data.rows;
}
async function blockedRace(user,actions){
  const lock=new Client(dbOptions);
  await lock.connect();
  let requests=[];
  try{
    await lock.query('begin');
    await lock.query('select 1 from spirit_collection_private.save_limits where user_id=$1 for update',[user]);
    requests=actions.map(fn=>fn());
    for(const operation of requests) operation.catch(()=>{});
    let waiting=0;
    for(let attempts=0;attempts<100 && waiting<actions.length;attempts++){
      const state=await db.query(`select count(*)::int n from pg_stat_activity
          where datname = current_database() and usename='authenticator' and wait_event_type='Lock'`);
      waiting=state.rows[0].n;
      if(waiting<actions.length)await delay(30);
    }
    assert.equal(waiting,actions.length,'las solicitudes deben estar simultáneamente en la RPC');
    await lock.query('commit');
    return await Promise.all(requests);
  }finally{
    await lock.query('rollback');
    await lock.end();
    await Promise.allSettled(requests);
  }
}
async function recentCount(user){
  return (await db.query('select cardinality(attempts)::int as n from spirit_collection_private.save_limits where user_id=$1',[user])).rows[0]?.n ?? 0;
}

await db.connect();
try {
  const info=(await db.query("select current_database() as name, current_setting('data_directory') as dir, current_setting('server_version_num') as version")).rows[0];
  assert.equal(info.name,'spirits_test');
  assert.equal(info.dir,dataDirectory);
  assert.match(info.version,/^17[0-9]{4}$/u);
  assert.equal((await db.query('select count(*)::int n from spirit_collection_private.catalog')).rows[0].n,0);
  const [ana,beto,cap,abuse,accountSwitch,raceSwitch,reader]=await Promise.all(Array.from({length:7},signup));
  const ana2=await secondSession(ana);
  assert.notEqual(ana.sid,ana2.sid);
  assert.equal(ana.user,ana2.user);
  assert.equal((await get()).status,401);
  assert.equal((await actualSave(null,[],ana)).status,401);
  assert.equal((await actualSave(ana,[item('not-published')])).data.message,'invalid_catalog_item');
  pass('Supabase Auth real, sesiones distintas y catálogo inicial vacío');

  await db.query(`insert into spirit_collection_private.catalog
      values ('test-season','first','base'),('test-season','last-a','base'),('test-season','last-b','base'),
      ('test-season','other','gold'), ('test-season','legacy','base'),('test-season2','other','base');
    insert into spirit_collection_private.catalog
    select 'test-season', 'bulk-' || n, 'base' from generate_series(1, 4999) n`);
  const denied=await actualSave(beto,[item('first'),item('other')]);
  assert.equal(denied.status,400);
  assert.equal(denied.data.message,'invalid_catalog_item');
  assert.deepEqual(await rows(beto),[]);
  assert.equal(await recentCount(beto.user),1);
  assert.equal((await actualSave(beto,[item('first'),item('first')])).data.message,'invalid_duplicate');
  assert.equal((await actualSave(beto,[item('first',{variant:'gold'})])).data.message,'invalid_catalog_item');
  assert.equal((await actualSave(beto,[item('first',{season:'test-season2'})])).data.message,'invalid_catalog_item');
  assert.equal((await actualSave(beto,[item('first',{base_rev:0.5})])).data.message,'invalid_change');
  assert.equal((await actualSave(beto,{},beto)).status,400);
  assert.equal((await actualSave(beto,Array.from({length:501},()=>item('first')))).data.message,'too_many_changes');
  pass('valida combinación exacta, tamaño, duplicados y tipos; lote inválido es atómico y consume cuota');

  const simultaneous=await blockedRace(ana.user,[
    ()=>actualSave(ana,[item('first')],ana,'device_one'),
    ()=>actualSave(ana2,[item('first',{mastered:true})],ana2,'device_two'),
  ]);
  assert.deepEqual(simultaneous.map(x=>x.status),[200,200]);
  assert.deepEqual(simultaneous.map(x=>x.data.applied.length).sort(),[0,1]);
  assert.deepEqual(simultaneous.map(x=>x.data.conflicts.length).sort(),[0,1]);
  const [first]=await rows(ana);
  assert.equal(first.rev,1);
  const originalLog=await db.query("select count(*)::int n from public.spirit_collection_log where user_id=$1 and spirit_id='first'",[ana.user]);
  assert.equal(originalLog.rows[0].n,1);
  const retry=await actualSave(ana,[item('first',{owned:first.owned,mastered:first.mastered})]);
  assert.equal(retry.data.applied[0].rev,1);
  const next=await actualSave(ana,[item('first',{owned:false,mastered:false,base_rev:1})]);
  assert.equal(next.data.applied[0].rev,2);
  assert.equal((await actualSave(ana,[item('first',{base_rev:1})])).data.conflicts[0].rev,2);
  pass('primera creación concurrente: HTTP 200 ambos, una aplicación, un conflicto, una fila y un evento; reintento idempotente');

  await db.query(`insert into public.spirit_collection_items(user_id,season_id,spirit_id,variant_id)
    select $1::uuid, 'test-season','bulk-'||n,'base' from generate_series(1,4999) n`,[cap.user]);
  assert.equal((await actualSave(cap,[])).status,200);
  const limit=await blockedRace(cap.user,[()=>actualSave(cap,[item('last-a')]),()=>actualSave(cap,[item('last-b')])]);
  assert.deepEqual(limit.map(x=>x.status).sort(),[200,409]);
  assert.equal(limit.find(x=>x.status===409).data.message,'collection_limit');
  assert.equal((await db.query('select count(*)::int n from public.spirit_collection_items where user_id=$1',[cap.user])).rows[0].n,5000);
  const filled=limit.find(x=>x.status===200).data.applied[0];
  assert.equal((await actualSave(cap,[item(filled.spirit,{owned:false,base_rev:1})])).data.applied[0].rev,2);
  pass('dos solicitudes disputan el último cupo: exactamente 5 000 filas; se puede editar al alcanzar el límite');

  const seeded=await actualSave(ana,[item('legacy')]);
  assert.equal(seeded.status,200);
  await db.query("delete from spirit_collection_private.catalog where spirit_id='legacy'");
  assert.equal((await actualSave(ana,[item('legacy',{owned:false,base_rev:1})])).data.message,'invalid_catalog_item');
  assert.equal((await actualSave(beto,[item('legacy')])).data.message,'invalid_catalog_item');
  assert.equal((await rows(ana)).find(x=>x.spirit==='legacy').owned,true);
  await db.query("insert into spirit_collection_private.catalog values ('test-season','legacy','base')");
  assert.equal((await actualSave(ana,[item('legacy',{owned:false,base_rev:1})])).data.applied[0].rev,2);
  pass('retirar un ítem impide nuevas escrituras y conserva el estado histórico; reintroducirlo restaura la escritura');

  const burst=await Promise.all(Array.from({length:34},()=>actualSave(abuse,[item('fake-id')])));
  assert.equal(burst.filter(r=>r.status===400).length,30);
  assert.equal(burst.filter(r=>r.status===429).length,4);
  assert.ok(burst.filter(r=>r.status===429).every(r=>r.data.code==='rate_limited' &&
    Number(r.headers.get('retry-after'))>=1 && Number(r.headers.get('retry-after'))<=60));
  assert.equal(await recentCount(abuse.user),30);
  assert.equal((await actualSave(reader,[item('first')])).status,200);
  await db.query(`update spirit_collection_private.save_limits set attempts=(select array_agg(t-interval '61 seconds')
    from unnest(attempts) t) where user_id=$1`,[abuse.user]);
  assert.equal((await actualSave(abuse,[item('first')])).status,200);
  assert.equal(await recentCount(abuse.user),1);
  pass('30 intentos por 60 segundos, incluidos los inválidos, con 429 y Retry-After; la cuota es por cuenta y se recupera');

  assert.equal((await actualSave(beto,[item('first')],ana)).data.message,'session_changed');
  assert.equal((await actualSave(ana2,[item('first')],ana)).data.message,'session_changed');
  assert.ok((await rows(beto)).length===0);
  assert.equal((await request(authUrl,'/logout',{method:'POST',token:ana2.token})).status,204);
  assert.equal((await actualSave(ana2,[item('first')])).data.message,'session_changed');
  assert.equal((await request(restUrl,'/spirit_collection_items?user_id=eq.'+ana.user,{token:beto.token})).data.length,0);
  assert.equal((await request(restUrl,'/spirit_collection_items',{method:'POST',token:beto.token,data:{}})).status,403);
  assert.equal((await request(restUrl,'/spirit_collection_log',{token:beto.token})).status,403);
  assert.equal((await request(restUrl,'/rpc/purge_log',{token:beto.token})).status,404);
  pass('RLS, RPC de escritura, cambio de cuenta/sesión y revocación mediante logout verificados con JWT reales');

  const code=readFileSync(new URL('../../../mundo-03/js/espiritus-progress.js',import.meta.url),'utf8');
  const changes=Array.from({length:201},(_,i)=>item('bulk-'+(i+1)));
  async function checkBatch(actorA, actorB, switchDuringRpc) {
    let current=actorA, calls=0, denied;
    const realClient={
      auth:{getSession:async()=>({data:{session:{user:{id:current.user},access_token:current.token}}})},
      rpc:async(name,args)=>{
        assert.equal(name,'spirit_collection_save');
        calls++;
        if(switchDuringRpc && calls===2)current=actorB;
        const res=await request(restUrl,'/rpc/'+name,{method:'POST',token:current.token,data:args});
        if(!switchDuringRpc && calls===1)current=actorB;
        if(res.status!==200) {
          denied=res.data.message;
          return {error:{...res.data,status:res.status}};
        }
        return {data:res.data};
      },
    };
    const window={GeoArmyAccount:{client:realClient},GEOARMY_ESPIRITUS_PROGRESS:{enabled:true}};
    vm.runInNewContext(code,{window,setTimeout,clearTimeout,atob});
    await assert.rejects(window.GeoArmyEspiritusProgress.adapters.supabase.save(changes,'device',actorA.user),
      err=>err.code==='auth' && err.partial.applied.length===200);
    assert.equal(calls,switchDuringRpc?2:1);
    if(switchDuringRpc)assert.equal(denied,'session_changed');
    assert.equal((await rows(actorA)).length,200);
    assert.equal((await rows(actorB)).length,0);
  }
  await checkBatch(accountSwitch,beto,false);
  await checkBatch(raceSwitch,beto,true);
  pass('adaptador probado con lotes de 200: cambio antes del siguiente lote y durante el envío; cero escrituras bajo otra cuenta');

  await db.query(`insert into public.spirit_collection_log(user_id,season_id,spirit_id,variant_id,new_owned,new_mastered,at)
    values ($1,'test-season','first','base',true,false,now()-interval '181 days'),
      ($1,'test-season','first','base',true,false,now()-interval '179 days')`,[reader.user]);
  const cleanup=await db.query('select spirit_collection_private.purge_log()::int as n');
  assert.equal(cleanup.rows[0].n,1);
  assert.equal((await db.query("select count(*)::int n from public.spirit_collection_log where user_id=$1 and at<now()-interval '170 days'",[reader.user])).rows[0].n,1);
  assert.equal((await rows(reader)).length,1);
  assert.equal((await db.query("select count(*)::int n from pg_publication_tables where pubname='supabase_realtime' and tablename like 'spirit_collection%'")).rows[0].n,0);
  pass('purga de 180 días conserva marcas y eventos recientes; ninguna tabla de Espíritus en la publicación Realtime');
  console.log(tested.length+' grupos de pruebas HTTP/SQL en Supabase TEST');
} finally {await db.end();}
