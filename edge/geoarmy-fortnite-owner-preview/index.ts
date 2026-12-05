import { previews } from "./previews.ts";
const ORIGIN="https://geoarmy.tv";
const RELEASE="6fc6f2d22364e0f726056c993c6a388d38b98f90";
const MEMBER_VIEWS=["access","index","mi-carrera","ranking","historial","espiritus"] as const;
const headers={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, x-retry-count, traceparent, tracestate, baggage","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Cache-Control":"no-store, private, max-age=0","Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
Deno.serve(async(req:Request)=>{
 if(req.headers.get("origin") && req.headers.get("origin")!==ORIGIN) return reply({error:"forbidden"},403);
 if(req.method==="OPTIONS") return new Response(null,{status:204,headers});
 if(req.method!=="POST") return reply({error:"method_not_allowed"},405);
 const token=req.headers.get("authorization")||"";
 if(!/^Bearer [^\s]+$/.test(token)) return reply({error:"unauthorized"},401);
 try{
 const base=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_ANON_KEY");
 if(!base||!key) return reply({error:"unavailable"},503);
 const authHeaders={authorization:token,apikey:key};
 const user=await fetch(base+"/auth/v1/user",{headers:authHeaders,signal:AbortSignal.timeout(7000)});
 if(!user.ok)return reply({error:"unauthorized"},401);
 const u=await user.json();if(typeof u.id!=="string")return reply({error:"unauthorized"},401);
 // Acceso por vista. OWNER entra siempre. Un miembro autenticado entra a MEMBER_VIEWS (portal, escenario, Mi carrera, Ranking, Historial y Espíritus) solo mientras el propietario tenga el modo PUBLIC (RPC spirit_access_v1; la decisión vive en la base de datos).
 // Las consultas del Tracker las autoriza su propio gateway con la sesión del miembro; esta función solo entrega el HTML de cada vista.
 let body;try{body=await req.json()}catch{return reply({error:"invalid_request"},400)}
 const view=body?.view;
 const rpc=async(name:string)=>{const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers:{...authHeaders,"Content-Type":"application/json"},body:"{}",signal:AbortSignal.timeout(7000)});return r.ok?await r.json():undefined};
 const isOwner=await rpc("ga_is_my_owner_v1");
 if(isOwner===undefined)return reply({error:"unavailable"},503);
 let role=isOwner===true?"owner":"";
 if(!role&&(MEMBER_VIEWS as readonly unknown[]).includes(view)){
  const st=await rpc("spirit_access_v1");
  if(st&&st.allowed===true&&st.role==="member")role="member";
 }
 if(!role)return reply({error:"forbidden"},403);
 if(view==="access") return reply({allowed:true,release:RELEASE,role});
 if(typeof view!=="string"||!Object.prototype.hasOwnProperty.call(previews,view))return reply({error:"not_found"},404);
 return reply({html:previews[view],release:RELEASE,role});
 }catch{return reply({error:"unavailable"},503)}
});