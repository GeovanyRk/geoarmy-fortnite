/* Production portal: enabled only for OWNER and only when protected preview responds. */
(function(){
  'use strict';
  var root=document.querySelector('.v3-world-slide-03 .m3f-entry--locked');
  var client=window.GeoArmyAccount&&window.GeoArmyAccount.client;
  if(!root||!client)return;
  var base='https://geoarmy.duckdns.org/fortnite-preview/',gen=0,button=null,owner=null;
  function close(){gen++;owner=null;if(button){button.remove();button=null;}root.classList.add('m3f-entry--locked');}
  async function session(){var r=await client.auth.getSession();return r.error?null:r.data.session;}
  async function check(){
    close();var n=gen;
    try{
      var s=await session();if(!s||n!==gen)return;
      var a=await client.rpc('ga_is_my_owner_v1');if(a.error||a.data!==true||n!==gen)return;
      var health=await fetch(base+'health',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(4000)});
      if(!health.ok)return;var h=await health.json();if(h.service!=='geoarmy-fortnite-owner-preview'||h.ready!==true||n!==gen)return;
      var current=await session();if(!current||current.user.id!==s.user.id||n!==gen)return;
      owner=current.user.id;button=document.createElement('button');button.type='button';button.className='m3f-owner-enter';button.textContent='♛ ENTRAR · OWNER';button.addEventListener('click',enter);root.append(button);
    }catch{/* fail closed */}
  }
  async function enter(){
    var n=gen,b=button;if(!b||!owner)return;b.disabled=true;
    try{
      var s=await session();if(!s||s.user.id!==owner||n!==gen)throw Error('session');
      var a=await client.rpc('ga_is_my_owner_v1');if(a.error||a.data!==true||n!==gen)throw Error('owner');
      var current=await session();if(!current||current.user.id!==owner||n!==gen)throw Error('session');
      var form=document.createElement('form');form.method='POST';form.action=base+'enter';form.hidden=true;var token=document.createElement('input');token.type='hidden';token.name='access_token';token.value=current.access_token;form.append(token);document.body.append(form);form.submit();token.value='';form.remove();
    }catch{close();}
    finally{if(b.isConnected)b.disabled=false;}
  }
  client.auth.onAuthStateChange(function(){close();setTimeout(check,0);});
  document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')check();});
  check();
})();
