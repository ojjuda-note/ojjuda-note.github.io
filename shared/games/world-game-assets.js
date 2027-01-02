/* Download game assets when a game is selected, and share successful loads. */
(()=>{
 'use strict';
 const revision='20270102-billiards216'
 // Each game has its own release version. This never changes the Agit version.
 // Asset ?v= values below are cache revisions, independent of release numbers.
 const versions=Object.freeze({
  onecard:'2.11.1',
  croc:'1.14.1',
  liar:'1.16.1',
  king:'1.21.1',
  minority:'1.20.1',
  mission:'1.16.1',
  bottle:'1.14.1',
  bomb:'1.16.1',
  stopwatch:'1.14.1',
  truth:'1.22.1',
  initial:'1.15.1',
  fingers:'1.19.1',
  imagevote:'1.19.1',
  secretcount:'1.11.1',
  updown:'1.14.1',
  partyroulette:'1.15.1',
  drinking:'1.37.0',
  shapematch:'1.12.1',
  group:'1.2.4',
  chacha_rush:'1.8.1',
  festival:'1.6.27',
  restaurants:'1.13.39',
  recommendations:'1.7.2',
  archery:'3.11.0',

  tank:'1.24.1',
  solitaire:'1.14.1',
  mines:'1.13.1',
  sacheonseong:'1.26.1',
  saetbyeol:'1.17.1',
  yut:'1.28.1',
  tour:'1.12.1',
  ttang:'1.14.1',
  photo_ttang:'1.15.1',
  mole:'1.19.1',
  ant:'1.6.0',
  runner:'3.13.1',
  stacker:'2.3.1',
  breakout:'1.16.1',
  spot:'1.21.1',
  screw:'2.32.1',
  janggi:'1.28.2',
  chess:'1.13.1',
  billiards:'2.40.74',
  matgo:'1.16.1'
 });
 const moleRanking='/games/mole/ranking.js?v=20261117-arcade-score-repair1';
 const controls=['/shared/games/game-controls.css?v=20261109-unified-multiplayer-ui2','/shared/games/game-controls.js?v=20261106-source-folders1'];
 const session='/shared/games/game-session.js?v=20261220-return7';
 const minesRules='/games/mines/rules.js?v=20261204-arcade-focus1';
 const solitaireRules='/games/solitaire/rules.js?v=20261106-solitaire-ranking1';
 const restaurantRatings=['/games/certified-restaurants/restaurant-ratings.css?v=20261106-source-folders1','/games/certified-restaurants/restaurant-ratings.js?v=20261106-source-folders1'];
 const restaurantComments=['/games/certified-restaurants/restaurant-comments.css?v=20261109-restaurants-comments1','/games/certified-restaurants/restaurant-comments.js?v=20261204.2'];
 const restaurantLocation=['/games/certified-restaurants/vendor/leaflet.css','/games/certified-restaurants/vendor/leaflet.js','/games/certified-restaurants/restaurant-location-picker.css?v=20261106-source-folders1','/games/certified-restaurants/restaurant-location-picker.js?v=20261106-source-folders1'];
 const recommendedRestaurantScript='/games/certified-restaurants/recommended-restaurants.js?v=20261110-navigation-return1';
 const groups={
  group:[],
  festival:['/games/festival-schedule/world-festival-schedule.css?v=20261204-outing-map1','/games/festival-schedule/world-festival-schedule.js?v=20261226-festival1'],
  restaurants:[...restaurantRatings,...restaurantComments,...restaurantLocation,'/games/certified-restaurants/world-restaurant-guide.css?v=20261204-outing-map1','/games/certified-restaurants/world-restaurant-guide.js?v=20261217-restaurants-c2s57','/games/certified-restaurants/recommended-restaurants.css?v=20261106-source-folders1',recommendedRestaurantScript],
  recommendations:[...restaurantRatings,...restaurantComments,...restaurantLocation,'/games/certified-restaurants/recommended-restaurants.css?v=20261106-source-folders1',recommendedRestaurantScript],
  archery:['/shared/games/world-tour-game.css?v=20261204-arcade-retirement1','/games/forest-archer/world-archery-game.css?v=20261128-wildlife1','/games/forest-archer/world-archery-game.js?v=20261220-night14'],

  sacheonseong:['/games/sacheonseong/world-sacheonseong-game.css?v=20261106-source-folders1','/games/sacheonseong/world-sacheonseong-game.js?v=20261220-night14'],
  tank:[session,'/shared/games/world-tour-game.css?v=20261204-arcade-retirement1','/games/tank/world-tank-game.css?v=20261106-source-folders1','/games/tank/world-tank-game.js?v=20261220-night14'],
  solitaire:['/shared/games/world-tour-game.css?v=20261204-arcade-retirement1',solitaireRules,'/games/solitaire/world-solitaire-game.js?v=20261220-night14'],
  mines:['/shared/games/world-tour-game.css?v=20261204-arcade-retirement1',minesRules,'/games/mines/world-mines-game.js?v=20261220-night14'],
  saetbyeol:['/shared/games/world-tour-game.css?v=20261204-arcade-retirement1','/games/saetbyeol/world-saetbyeol-game.js?v=20261220-night14'],
  tour:[session,'/shared/games/world-tour-game.css?v=20261204-arcade-retirement1','/games/ojjuda-tour/world-tour-game.js?v=20261220-night14'],
  spot:['/shared/games/puzzle-record-queue.js?v=20261201-one-am-rankings1','/games/spot-difference/world-spot-game.css?v=20261106-source-folders1','/games/spot-difference/world-spot-game.js?v=20261220-night14'],
  ttang:['/games/ttang/ttang-bridge.js?v=20261220-night14'],
  photo_ttang:['/shared/games/puzzle-record-queue.js?v=20261201-one-am-rankings1','/games/photo-ttang/photo-ttang-access.js?v=20261213-arcade-all1','/games/photo-ttang/photo-ttang-ranking.js?v=20261211-member-settings1','/games/photo-ttang/photo-ttang-bridge.js?v=20261220-night14'],
  ant:['/shared/games/world-tour-game.css?v=20261204-arcade-retirement1','/games/ant-hunter/world-ant-game.css?v=20261212-helperart4','/games/ant-hunter/world-ant-game.js?v=20261220-night14'],
  mole:[moleRanking,...controls,'/games/mole/mole-game.css?v=20261108-mole-grids1','/games/mole/mole-game.js?v=20261220-night14'],
  runner:[...controls,'/games/runner/runner-game.css?v=20261110-runner-seahorse-v3-1','/games/runner/runner-game.js?v=20261220-night14'],
  breakout:[...controls,'/games/breakout/breakout-game.css?v=20261106-source-folders1','/games/breakout/breakout-game.js?v=20261220-night14'],
  screw:[...controls,'/games/screw/screw-games.css?v=20261106-source-folders1','/games/screw/screw-loader.js?v=20261220-night14'],
  stacker:[...controls,'/games/stacker/night.js?v=20261220-night14']
 };
 const requests=new Map(),complete=new Set();
 // Pull-to-refresh must notice game releases even when the Agit version stays
 // the same. Share an in-flight check; an offline check must not block rankings.
 let releaseCheck=null;
 function updateRevision(){
  if(releaseCheck)return releaseCheck;
  releaseCheck=(async()=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),2000);
   try{
    const response=await fetch('/game-release.json?t='+Date.now(),{cache:'no-store',signal:controller.signal});
    if(!response.ok)return null;
    const next=(await response.json())?.revision;
    return typeof next==='string'&&/^\d{8}-[a-z0-9-]{1,60}$/.test(next)&&next!==revision?next:null;
   }catch{return null;}
   finally{clearTimeout(timer);}
  })().finally(()=>{releaseCheck=null;});
  return releaseCheck;
 }
 function resourceReady(url){
  return complete.has(url)||(url===moleRanking&&typeof window.OjjudaMoleRanking?.rankingRecord==='function')||(url===minesRules&&typeof window.OjjudaMinesRules?.record==='function')||(url===solitaireRules&&typeof window.OjjudaSolitaireRules?.record==='function');
 }
 function loadResource(url){
  if(resourceReady(url))return Promise.resolve();
  if(requests.has(url))return requests.get(url);
  const promise=new Promise((resolve,reject)=>{
   const style=url.split('?')[0].endsWith('.css'),node=document.createElement(style?'link':'script');
   if(style){node.rel='stylesheet';node.href=url;}else{node.src=url;node.async=false;}
   node.onload=()=>{complete.add(url);resolve();};
   node.onerror=()=>{requests.delete(url);node.remove();reject(Error('game_asset_unavailable'));};
   document.head.append(node);
  });
  requests.set(url,promise);return promise;
 }
 function waitForAssets(work){
  return new Promise((resolve,reject)=>{
   // Keep the original script and its shared request alive: removing a pending
   // script cannot guarantee that it will not execute after a retry is inserted.
   const timer=setTimeout(()=>reject(Error('game_asset_timeout')),15000);
   work.then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});
  });
 }
 // Start only the selected game's static resources on press. The click
 // handler still owns access checks, progress synchronization and execution.
 const hints=new Set();
 if(typeof document!=='undefined'&&document.addEventListener){
  document.addEventListener('pointerdown',event=>{
   if(event.button!==0||event.isPrimary===false||document.hidden)return;
   const net=window.navigator?.connection;
   if(net?.saveData||/2g/.test(net?.effectiveType||''))return;
   const card=event.target.closest?.('button.gbtn[data-act="game-open"]');
   if(!card||card.disabled||card.hidden||card.hasAttribute('data-play-scope-blocked')||card.hasAttribute('data-arcade-adult'))return;
   const id=card.dataset.v;
   if(!Object.prototype.hasOwnProperty.call(groups,id))return;
   for(const url of groups[id]){
    if(hints.has(url)||requests.has(url)||resourceReady(url))continue;
    const hint=document.createElement('link');
    hint.rel='preload';
    hint.as=url.split('?')[0].endsWith('.css')?'style':'script';
    hint.href=url;
    const remove=()=>{hint.remove();hints.delete(url);};
    hint.onload=hint.onerror=remove;
    hints.add(url);document.head.append(hint);
   }
  },{capture:true,passive:true});
 }
 window.OjjudaGameAssets={
  revision,updateRevision,
  version:id=>versions[id]||'',
  ready:id=>(groups[id]||[]).every(resourceReady),
  load:id=>waitForAssets((async()=>{
   // The files start downloading now; the game waits for the account's save too.
   const assets=Promise.all((groups[id]||[]).map(loadResource));
   assets.catch(()=>{});
   try{await window.OjjudaArcadeProgress?.ready?.();}catch{}
   return assets;
  })())
 };
})();
