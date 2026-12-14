const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const hub = require('../features/home/agit-hub.js');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const script = 'features/home/app-visit.js';
const authKey = 'sb-ziezbdjofcugznowiuda-auth-token';
const day = '2026-12-04';
const now = Date.parse('2026-12-03T15:01:00Z');
class Clock extends Date { static now() { return now; } }
function storage() {
  const items = new Map();
  return {get length(){return items.size;}, key:i=>[...items.keys()][i], getItem:key=>items.get(key)??null,
    setItem:(key,value)=>items.set(key,value),removeItem:key=>items.delete(key)};
}

test('Together and each web app page record arrival on the destination, including the star redirect',()=>{
  const published=JSON.parse(read('shared/navigation/short-links.json')).routes.filter(route=>route.publishEntry);
  for(const url of ['/doori/','/park/','/pajang/','/lifetime/','/star/']){
    const source=published.find(route=>'/'+route.slug+'/'===url)?.target || url;
    const html=read(source.slice(1)+'index.html');
    assert.equal(html.split('/'+script+'?').length,2,url);
    if(url==='/star/'&&html.includes('location.replace'))assert.ok(html.indexOf(script)<html.indexOf('location.replace'));
  }
});

test('actual member arrivals are account-scoped and use the Korean date; guest and embedded views do not count',async()=>{
  const localStorage=storage(),window=new EventTarget();window.self=window;window.top=window;
  const visit=()=>vm.runInNewContext(read(script),{window,Date:Clock,localStorage});
  visit();assert.equal(localStorage.length,0);
  const session={user:{id:'A',is_anonymous:true},expires_at:now/1000+300};
  const write=()=>localStorage.setItem(authKey,JSON.stringify(session));
  write();visit();assert.equal(localStorage.length,1);
  session.user.is_anonymous=false;write();window.top={};visit();assert.equal(localStorage.length,1);
  window.top=window;visit();visit();
  assert.equal(localStorage.getItem('ojjuda:agit-app-visit:A:'+day),'1');assert.equal(localStorage.length,2);
  session.user.id='B';session.expires_at=now/1000-1;write();visit();assert.equal(localStorage.length,2);
  window.OjjudaGetClient=async()=>({auth:{getSession:async()=>({data:{session:{...session,expires_at:now/1000+300}}})}});
  visit();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(localStorage.getItem('ojjuda:agit-app-visit:B:'+day),'1');
});

test('returning members reconcile only their visits once, preserving other missions and the original day',()=>{
  const world=read('world.html'),start=world.indexOf('function collectAgitAppVisits('),end=world.indexOf('function restoreAgitProgress(',start);
  assert.ok(start>=0&&end>start);
  const localStorage=storage(),settings={agitHub:{completed:{[day]:['quiz']}}};
  for(const [owner,date] of [['A',day],['A','2026-12-05'],['B',day]])localStorage.setItem('ojjuda:agit-app-visit:'+owner+':'+date,'1');
  let saves=0,backup;
  const context={window:{OjjudaAgitHub:{...hub,kstDate:()=> '2026-12-05'}},$:{settings},D:{user:{id:'A'}},localStorage,
    isAgitMember:()=>true,readAgitProgress:()=>backup,updateAgitProgress(){saves++;backup=settings.agitHub;}};
  vm.runInNewContext(world.slice(start,end),context);
  context.collectAgitAppVisits('B');assert.equal(saves,0);
  context.collectAgitAppVisits('A');context.collectAgitAppVisits('A');assert.equal(saves,1);
  assert.deepEqual([...settings.agitHub.completed[day]].sort(),['quiz','visit']);
  assert.deepEqual([...settings.agitHub.completed['2026-12-05']],['visit']);
  assert.equal(localStorage.length,1);assert.equal(localStorage.getItem('ojjuda:agit-app-visit:B:'+day),'1');
});

test('the visit mission names its destination and opens the outing tab with one tap',()=>{
  assert.match(hub.markup({}, {}, day),/class="agit-quest-name">나들이</);
  const src=read('world.html');
  const tabs=[];
  const context={sr:{tab:action=>tabs.push(action.tab)},isAgitMember:()=>true,
    window:{OjjudaAgitHub:{visitTarget:()=>hub.visitTarget(day)}}};
  vm.runInNewContext(src.slice(src.indexOf("sr['agit-visit']=function"),src.indexOf('function openAgitPuzzle(')),context);
  context.sr['agit-visit']();
  assert.deepEqual(tabs,['together']);
});
