/* Private OWNER preview only: no user statistics, no network calls, no mutations. */
(function(){
  'use strict';
  var NS=window.GeoArmyFortnite;
  if(!NS)return;
  var sync={status:'idle',lastUpdated:null,lastAttempt:null};
  var pending={schema:1,source:'Pendiente de sincronización',synthetic:false,link:{state:'none',epicName:null},privacy:null,sync:sync,scopes:{season:null,lifetime:null},battlePass:null};
  var leaderboard={schema:1,source:'Pendiente de sincronización',synthetic:false,seasons:[{id:'infinite-s1',label:'Infinite S1'},{id:'lifetime',label:'Histórico'}],players:[],selfId:null,sync:sync};
  var history={schema:1,source:'Pendiente de sincronización',synthetic:false,link:pending.link,privacy:null,sync:sync,seasons:[]};
  function noWrite(){return Promise.reject(new Error('Vista anticipada: esta acción está desactivada.'));}
  NS.adapters.gateway={id:'owner-preview',enabled:true,getProfile:function(){return Promise.resolve(NS.normalizeProfile(pending));},getLeaderboard:function(){return Promise.resolve(leaderboard);},getHistory:function(){return Promise.resolve(history);},link:noWrite,unlink:noWrite,verify:noWrite,refresh:noWrite};
  function by(id){return document.getElementById(id);}
  function text(id,s){var n=by(id);if(n)n.textContent=s;}
  function node(tag,cls,s){var n=document.createElement(tag);if(cls)n.className=cls;if(s!==undefined)n.textContent=s;return n;}
  function fill(id,children){var n=by(id);if(n)n.replaceChildren.apply(n,children);}
  function banner(message){var body=node('div','m3f-banner-body');body.append(node('strong',null,'Infinite S1 · Próximamente'),node('span',null,message));var card=node('div','m3f-banner m3f-tone-info');card.append(body);fill('m3fBanner',[card]);fill('m3fChips',[node('span','m3f-chip m3f-tone-idle','Pendiente de sincronización')]);}
  function disable(id){var n=by(id);if(n)n.disabled=true;}
  function setKpis(id,values){var host=by(id);if(!host)return;host.querySelectorAll('.m3f-kpi-value').forEach(function(n,i){n.textContent=values[i]||'—';});host.querySelectorAll('.m3f-kpi-sub').forEach(function(n){n.textContent='';});}
  document.addEventListener('m3f:carrera-updated',function(){
    banner('Las estadísticas aparecerán cuando se active la sincronización real. No hay cifras de prueba.');
    text('m3fAccount','Cuenta Epic pendiente de vinculación');
    text('m3fScopeLabel','Infinite S1');
    var link=by('m3fLink');if(link){link.querySelectorAll('input,button').forEach(function(n){n.disabled=true;});}
    text('m3fLinkHelp','La vinculación estará disponible al abrir el sistema.');
    disable('m3fRefresh');
    var modes=node('div','m3f-modes');
    NS.MODES.forEach(function(m){var card=node('article','m3f-mode'),h=node('header','m3f-mode-head');h.append(node('h3',null,m.label),node('span',null,'Pendiente'));var dl=node('dl','m3f-mode-grid');['Victorias','Elim.','Muertes','K/D','% vict.','Tiempo'].forEach(function(s){var item=node('div');item.append(node('dt',null,s),node('dd',null,'—'));dl.append(item);});card.append(h,dl);modes.append(card);});
    fill('m3fModes',[node('h2','m3f-sec-title','Por modalidad'),modes]);
  });
  document.addEventListener('m3f:ranking-updated',function(){
    banner('El ranking estará disponible tras la primera sincronización y verificación de los jugadores.');
    setKpis('m3fRkMeta',['—','—','—',by('m3fRkSeason')?.selectedOptions[0]?.textContent||'Infinite S1']);
    disable('m3fRkRefresh');
    var pod=by('m3fRkPodium');if(pod){var list=node('ol','m3f-podium');[1,2,3].forEach(function(i){var li=node('li','m3f-pod m3f-pod--'+i+' is-vacant');li.append(node('span','m3f-pod-medal',String(i)),node('strong','m3f-pod-name','Puesto pendiente'),node('span','m3f-pod-value','—'));list.append(li);});pod.replaceChildren(node('h2','m3f-sec-title','Podio'),list);pod.hidden=false;}
    text('m3fRkCount','');
  });
  document.addEventListener('m3f:history-updated',function(){
    banner('El historial se construirá a partir de las lecturas reales de Infinite. No se han registrado temporadas todavía.');
    setKpis('m3fHsMeta',['—','—','Infinite S1','—']);
    disable('m3fHsRefresh');
    var slot=by('m3fHsState');if(slot){var card=node('div','m3f-empty');card.append(node('strong',null,'Tu historial empieza aquí'),node('span',null,'Temporada Infinite S1 · registro pendiente de activación.'));slot.replaceChildren(card);slot.hidden=false;}
  });
})();
