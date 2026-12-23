const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('the activity profile imports only supported entries, plans and goals without modifying the web journal',async()=>{
 const {activityProfile}=await import('../features/lifetime/health/activity-profile.mjs');
 const web={
  entries:['steps','weight','water','meal','workout','sleep','cycle','glucose','bp','symptom','constructor'].map(k=>({k,v:1})),
  events:['walk','hospital','task','med','exam','sleep','__proto__'].map(k=>({k,done:['2026-12-16'],stock:14,doneAt:{},prescription:1})),
  goals:{steps:9250,bp:110,water:-1},cycle:31,useCycles:true,favorites:[5,'test'],history:'private'
 };
 const raw=JSON.stringify(web),device=activityProfile(web);
 assert.deepEqual(device.entries.map(i=>i.k),['steps','weight','water','meal','workout','sleep','cycle']);
 assert.deepEqual(device.events.map(i=>i.k),['walk','task','sleep']);
 for(const event of device.events){
  assert.deepEqual(event.done,['2026-12-16']);
  for(const f of ['stock','doneAt','prescription'])assert.equal(Object.hasOwn(event,f),false);
 }
 assert.deepEqual(device.goals,{steps:9250,sleep:480,workout:45,water:2000});
 assert.equal(device.cycle,31);assert.equal(device.useCycles,true);
 assert.deepEqual(device.favorites,[5]);assert(!Object.hasOwn(device,'history'));
 assert.equal(JSON.stringify(web),raw);
 assert.deepEqual(activityProfile(JSON.parse(JSON.stringify(device))),device);
});

test('the Android launch path and web journal have separate entry points and dependency graphs',()=>{
 const read=name=>fs.readFileSync(path.resolve(__dirname,'..',name),'utf8');
 const app=read('lifetime/index.html'),web=read('lifetime-journal/index.html');
 assert.match(app,/health\/app\.mjs/);assert.doesNotMatch(app,/lifetime-journal|web-journal\.mjs|id="health-fields"/);
 assert.match(web,/web-journal\.mjs/);assert.match(web,/id="health-fields"/);
 const seen=new Set();
 function walk(name){
  if(seen.has(name))return;
  seen.add(name);
  for(const [,dependency] of read(name).matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.[^'"?]*\.mjs)/g))walk(path.posix.join(path.posix.dirname(name),dependency));
 }
 walk('features/lifetime/health/app.mjs');
 assert(seen.has('features/lifetime/health/activity-profile.mjs'));
 for(const name of seen)assert.doesNotMatch(name,/\/(?:web-journal|journal|tiny-ics)\.mjs$/);
});
