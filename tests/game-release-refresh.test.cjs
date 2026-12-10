const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const manifest=JSON.parse(read('game-release.json')),world=read('world.html');
function fixture(){
 const calls=[],navigations=[];let reply=manifest,offline=false,rankReads=0,gaming=false;
 const c=vm.createContext({URL,AbortController,setTimeout,clearTimeout,Date,Promise,
  fetch:async(url,options)=>{calls.push({url,options});if(offline)throw Error('offline');return{ok:true,json:async()=>reply};},
  window:{},D:{online:true,user:{id:'member-a'}},g:{tab:'place',place:{id:'arcade'}},L:{area:'',tab:''},worldAdminService:'agit',worldNavigation:null,
  document:{body:{classList:{contains:()=>gaming}},querySelector:()=>null},
  location:{href:'https://ojjuda.kr/world.html?tab=arcade&game=screw#main',replace:url=>navigations.push(url)}});
 vm.runInContext(read('shared/games/world-game-assets.js'),c);
 c.window.OjjudaGameRankings={refresh:async()=>{rankReads++;return true;}};
 vm.runInContext(world.slice(world.indexOf('function worldRefreshKey(){'),world.indexOf('async function gm(t){')),c);
 return{c,calls,navigations,api:c.window.OjjudaGameAssets,rankReads:()=>rankReads,setReply:v=>reply=v,setOffline:v=>offline=v,setGaming:v=>gaming=v};
}
(async()=>{
 const f=fixture();assert.equal(f.api.revision,manifest.revision);
 assert.ok(world.includes('/shared/games/world-game-assets.js?v='+manifest.revision),'the shell, loader and manifest release IDs match');
 const appVersion=JSON.parse(read('version.json')).version;
 assert.equal(world.match(/Go="([^"]+)"/)[1],appVersion,'shell and application release manifest agree');
 assert.doesNotMatch(read('shared/games/world-game-assets.js'),/\/version\.json/,'game refresh uses its own release manifest');
 assert.equal(await f.c.refreshWorldView(),true);assert.equal(f.rankReads(),0,'the arcade no longer fetches a duplicate ranking widget');assert.equal(f.navigations.length,0);
 assert.equal(f.calls[0].options.cache,'no-store');assert.match(f.calls[0].url,/^\/game-release\.json\?t=\d+$/);
 f.setReply({revision:'20261026-screw-fix1'});await f.c.refreshWorldView();
 assert.equal(f.rankReads(),0,'a new game release reloads the shell without fetching embedded rankings');
 assert.equal(f.navigations[0],'https://ojjuda.kr/world.html?tab=arcade&game=screw&game_update=20261026-screw-fix1#main','navigation preserves the existing route and hash');
 for(const invalid of [{revision:'https://example.test'}, {},{revision:4}]){
  const x=fixture();x.setReply(invalid);await x.c.refreshWorldView();assert.equal(x.navigations.length,0);assert.equal(x.rankReads(),0);
 }
 const offline=fixture();offline.setOffline(true);await offline.c.refreshWorldView();assert.equal(offline.rankReads(),0,'offline release checks do not load the retired ranking widget');
 const playing=fixture();playing.setReply({revision:'20261026-screw-fix1'});playing.setGaming(true);assert.equal(await playing.c.refreshWorldView(),false);assert.equal(playing.navigations.length,0,'an active game is never discarded for an update');
 const race=fixture();let finish;race.api.updateRevision=()=>new Promise(resolve=>{finish=resolve;});const waiting=race.c.refreshWorldView();race.c.D.user.id='member-b';finish('20261026-screw-fix1');assert.equal(await waiting,false);assert.equal(race.navigations.length,0,'an old account refresh cannot navigate a new account');
 const shared=fixture();let unblock;shared.c.fetch=()=>{shared.calls.push('pending');return new Promise(resolve=>{unblock=resolve;});};
 const a=shared.api.updateRevision(),b=shared.api.updateRevision();assert.equal(a,b);assert.equal(shared.calls.length,1);unblock({ok:true,json:async()=>manifest});await a;
 console.log('PASS: independent game-release refresh, unchanged Agit version, updated URLs, offline/invalid manifests, account/game guards and shared checks');
})().catch(e=>{console.error(e);process.exitCode=1;});
