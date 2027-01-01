const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const read=file=>fs.readFileSync(__dirname+'/../games/billiards/'+file,'utf8');
test('mission course through all 10 stages',async()=>{
 const {window:w}=new JSDOM(read('club.html'),{pretendToBeVisual:true,runScripts:'outside-only',url:'https://fixture.test/?mission=1'});
 const el=id=>w.document.getElementById(id);
 let tick,time=0;
 w.requestAnimationFrame=f=>tick=f;
 Object.defineProperty(w.performance,'now',{value:()=>time});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
 const power=el('power');power.setPointerCapture=()=>{};
 Object.assign(w,await import('../games/billiards/physics.mjs'),await import('../games/billiards/mission.mjs'));
 let shown;
 w.build=()=>({eye:()=>false,angles:()=>[0,50],zoomLevel:()=>1,point:(x,z)=>({x,z}),draw(s){shown=s}});

 Object.assign(w,await import('../games/billiards/reactions.mjs'),await import('../games/billiards/cameos.mjs'),await import('../games/billiards/sideline.mjs'),await import('../games/billiards/awards.mjs'),await import('../games/billiards/ribbons.mjs'),await import('../games/billiards/flair.mjs'),await import('../games/billiards/crowd.mjs'),await import('../games/billiards/sight.mjs'),await import('../games/billiards/impact.mjs'),await import('../games/billiards/sound/studio.mjs'),await import('../games/billiards/energy.mjs'),await import('../games/billiards/bridge.mjs'),await import('../games/billiards/tour.mjs'));
 const createCrowd=w.crowdVoice,voices=[];
 w.crowdVoice=()=>{const player=createCrowd();voices.push(player);return player};
 w.eval(read('club.mjs').replace(/^import .*$/gm,''));
 const step=t=>{time=t;tick(t)};
 step(1);
 const solutions=[[Math.PI/2,.25],[.341566808,.35],[.8221411513490535,.45],[.138234466,.55],[-2.13621956,.65],[Math.PI/2,.25,-1],[Math.PI/2,.25,1],[Math.PI/2,.42],[2.99464696,.75],[.95957,.5]];
 const canvas=el('view');canvas.setPointerCapture=()=>{};
 for(const [i,[a,p,top]] of solutions.entries()){
  if(i===0){
   power.click();el('strength').value='5';el('precisionShoot').click();
   step(time+180);step(time+25000);
   assert.equal(el('title').textContent,'다시 도전');
   let stopped=0,disconnected=0;
   const gain={connect(){},disconnect(){disconnected++}};
   const voice={connect(){return gain},start(){},stop(){stopped++},disconnect(){disconnected++}};
   assert.equal(voices.length,2);
   for(const bus of voices)bus.play({...voice},gain,{});
   el('new').click();assert.equal(stopped,2,'retry stops both crowd and character');assert.equal(disconnected,4);step(time+10)
  }
  const c=shown.balls[0];
  const e={button:0,pointerId:1,timeStamp:time+1000,clientX:c.x+10*Math.sin(a),clientY:c.z-10*Math.cos(a)};
  canvas.onpointerdown(e);canvas.onpointerup(e);canvas.onlostpointercapture(e);
  if(top){el('spin').click();for(let n=0;n<10;n++)el(top===1?'spinUp':'spinDown').click();el('ok').click()}
  power.click();el('strength').value=String(Math.round(p*100));el('precisionShoot').click();
  step(time+180);step(time+25000);
  assert(w.missionCleared(w.shoot(w.missionRack(i),w.examples[i][0],w.examples[i][1]/100,0,w.examples[i][2]||0),i));
  assert.equal(el('right').textContent,'성공 '+(i+1));
  const snapshot=JSON.stringify(w.localStorage);
  assert(!el('myShot').hidden);
  el('myShot').onclick();
  assert(!el('panel').open);
  step(time+200);
  assert.equal(shown.chalk.power,p);
  assert.deepEqual(Array.from(shown.chalk.contact),JSON.parse(w.localStorage.getItem('ojjuda.billiards.mission.v1.best.stroke.'+i)).slice(3,6));
  step(time+25000);
  assert(el('panel').open);
  assert.equal(JSON.stringify(w.localStorage),snapshot);
  if(i===0){
   assert.equal(el('review').textContent,'스트레이트 다시 연습');
   el('review').click();step(time+10);
   power.click();el('strength').value='25';el('precisionShoot').click();
   step(time+180);step(time+25000);
   assert.match(el('guide').textContent,/최고 기록 갱신 2회 → 1회/);
   assert.equal(el('right').textContent,'성공 1');
   assert(el('review').hidden)
  }
  el('new').click();step(time+10);
 }
 assert.equal(el('right').textContent,'성공 10');
 assert.equal(el('badges').querySelectorAll('.complete').length,4);
 assert.equal(el('badgeSummary').textContent,'내 업적 4/4 · 한 번에 성공 10/10');
 assert(el('review').hidden);
 el('menu').click();el('sound').click();assert.equal(w.localStorage.getItem('ojjuda.billiards.muted'),'1');
 el('sound').click();assert.equal(w.localStorage.getItem('ojjuda.billiards.muted'),'0');
 assert.equal(JSON.parse(w.localStorage.getItem('ojjuda.billiards.mission.v1.best')).filter(v=>v===1).length,10);
 w.close()
});
for(const roll of [.05,.38,.82])test('optional sideline advice, response and highlight controls '+roll,async()=>{
 const {window:w}=new JSDOM(read('club.html'),{pretendToBeVisual:true,runScripts:'outside-only',url:'https://fixture.test/?mission=1'});
 const el=id=>w.document.getElementById(id);
 let time=0,tick,shown;
 w.Math.random=()=>roll;w.requestAnimationFrame=f=>tick=f;
 Object.defineProperty(w.performance,'now',{value:()=>time});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false};
 Object.assign(w,await import('../games/billiards/physics.mjs'),await import('../games/billiards/mission.mjs'),await import('../games/billiards/reactions.mjs'),await import('../games/billiards/cameos.mjs'),await import('../games/billiards/sideline.mjs'),await import('../games/billiards/awards.mjs'),await import('../games/billiards/ribbons.mjs'),await import('../games/billiards/flair.mjs'),await import('../games/billiards/crowd.mjs'),await import('../games/billiards/sight.mjs'),await import('../games/billiards/impact.mjs'),await import('../games/billiards/sound/studio.mjs'),await import('../games/billiards/energy.mjs'),await import('../games/billiards/bridge.mjs'),await import('../games/billiards/tour.mjs'));
 w.build=()=>({eye:()=>false,angles:()=>[0,50],zoomLevel:()=>1,draw(s){shown=s}});
 w.eval(read('club.mjs').replace(/^import .*$/gm,''));
 const step=n=>{time+=n;tick(time)};
 step(1);assert(el('tip').hidden);
 el('power').click();el('strength').value='5';el('precisionShoot').click();step(20000);
 assert(el('reaction').hidden);el('new').click();step(1);
 assert(!el('tip').hidden);el('tip').click();assert(el('advice').open);
 if(roll===.38){
  el('ignore').click();assert(el('tip').hidden);
  el('power').click();el('strength').value='25';el('precisionShoot').click();step(20000);
  assert(el('reaction').hidden);assert.equal(el('title').textContent,'미션 성공!');w.close();return
 }
 el('follow').click();step(20000);assert(!el('reaction').hidden);
 assert.equal(el('title').textContent,roll<.5?'미션 성공!':'다시 도전');
 const before=w.localStorage.getItem('ojjuda.billiards.mission.v1.best');
 assert(!el('highlights').hidden);el('highlights').click();step(5);el('pauseReplay').click();
 for(const [cut,v] of [160,520,850].entries()){
  el('seek').value=v;el('seek').oninput({target:el('seek')});step(30);
  assert.equal(shown.shotView.cut,cut);assert(Number.isFinite(shown.shotView.x+shown.shotView.z));
  assert(shown.particles.length<=80)
 }
 el('stopReplay').click();step(30);assert(!shown.shotView);assert(el('panel').open);
 assert.equal(before,w.localStorage.getItem('ojjuda.billiards.mission.v1.best'));
 w.close()
});
test('daily records survive reload, stay separate, and a stale tab cannot overwrite tomorrow',async()=>{
 const previous=globalThis.location,clock=Date.now;
 const start=Date.parse('2027-01-01T00:00:00+09:00');
 const search='?mission=1&course=daily';
 const {window:w}=new JSDOM(read('club.html'),{pretendToBeVisual:true,runScripts:'outside-only',url:'https://fixture.test/'+search});
 try{
  const regular='ojjuda.billiards.mission.v1',day='ojjuda.billiards.daily.v1',air='ojjuda.billiards.tricks.v1';
  w.localStorage.setItem(regular,'7');w.localStorage.setItem(air,'1');
  const el=id=>w.document.getElementById(id);
  let time=0,tick;
  w.requestAnimationFrame=f=>tick=f;
  Object.defineProperty(w.performance,'now',{value:()=>time});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
  globalThis.location={search};Date.now=()=>start;
  Object.assign(w,await import('../games/billiards/mission.mjs?day-test'));
  for(const mod of ['physics','reactions','cameos','sideline','awards','ribbons','flair','sight','impact','sound/studio','energy','bridge','tour','crowd'])Object.assign(w,await import('../games/billiards/'+mod+'.mjs'));
  w.build=()=>({eye:()=>false,angles:()=>[0,50],zoomLevel:()=>1,draw(){}});
  const init=()=>{w.eval(read('club.mjs').replace(/^import .*$/gm,''));tick(time+=5)};
  const hit=p=>{
   el('power').click();el('strength').value=p;el('precisionShoot').click();
   tick(time+=180);tick(time+=24000)
  };
  init();hit(5);assert.equal(w.localStorage.getItem(day),null);
  el('new').click();tick(time+=10);hit(25);
  assert.equal(el('title').textContent,'오늘의 샷 성공!');
  assert.equal(JSON.parse(w.localStorage.getItem(day)).shot[0],2);
  assert(el('achievements').hidden);
  el('new').click();tick(time+=10);init();
  assert.equal(el('right').textContent,'최고 2회');
  const tomorrow=JSON.stringify({day:w.daily.day+1,shot:[1,0,.8,0,0,45]});
  w.localStorage.setItem(day,tomorrow);Date.now=()=>start+86400000;
  hit(25);
  assert.equal(w.localStorage.getItem(day),tomorrow);
  assert.equal(w.localStorage.getItem(regular),'7');assert.equal(w.localStorage.getItem(air),'1');
  assert.equal(w.localStorage.length,3)
 }finally{
  w.close();Date.now=clock;
  if(previous===undefined)delete globalThis.location;else globalThis.location=previous
 }
});
test('precision practice is unranked and fixed power survives stage selection and reload',async()=>{
 const previous=globalThis.location,clock=Date.now;
 const start=Date.parse('2027-01-01T00:00:00+09:00');
 const search='?mission=1&course=precision';
 const {window:w}=new JSDOM(read('club.html'),{pretendToBeVisual:true,runScripts:'outside-only',url:'https://fixture.test/'+search});
 try{
  const regular='ojjuda.billiards.mission.v1',key='ojjuda.billiards.precision.v1',air='ojjuda.billiards.tricks.v1';
  w.localStorage.setItem(regular,'7');w.localStorage.setItem(air,'1');
  const el=id=>w.document.getElementById(id);
  let time=0,tick;
  w.requestAnimationFrame=f=>tick=f;
  Object.defineProperty(w.performance,'now',{value:()=>time});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  globalThis.location={search};Date.now=()=>start;
  Object.assign(w,await import('../games/billiards/mission.mjs?precision-ui-test'));
  for(const mod of ['physics','reactions','cameos','sideline','awards','ribbons','flair','sight','impact','sound/studio','energy','bridge','tour','crowd'])Object.assign(w,await import('../games/billiards/'+mod+'.mjs'));
  w.build=()=>({eye:()=>false,angles:()=>[0,50],zoomLevel:()=>1,draw(){}});
  const init=()=>{w.eval(read('club.mjs').replace(/^import .*$/gm,''));tick(time+=5)};
  init();el('menu').click();
  assert(!el('setupTrick').hidden);assert(el('precisionCourse').hidden);
  el('setupTrick').click();el('precisionShoot').click();el('precision').dispatchEvent(new w.Event('close'));tick(time+=180);tick(time+=24000);
  assert.equal(el('title').textContent,'연습 성공!');
  assert.equal(w.localStorage.getItem(key+'.best'),null);
  el('new').click();tick(time+=10);
  w.localStorage.setItem(key,'1');init();
  assert(el('strength').disabled);assert.equal(el('strength').value,'35');
  el('power').click();el('strength').value='88';el('strength').dispatchEvent(new w.Event('input'));
  assert.equal(el('strength').value,'35');assert.match(el('strengthValue').textContent,/고정/);
  el('precisionCancel').click();w.localStorage.setItem(key,'2');init();
  assert(!el('strength').disabled);
  assert.equal(w.localStorage.getItem(regular),'7');assert.equal(w.localStorage.getItem(air),'1')
 }finally{
  w.close();Date.now=clock;
  if(previous===undefined)delete globalThis.location;else globalThis.location=previous
 }
});
test('stroke challenge counts retries but ignores demos, replay, abandoned rounds and practice progress',async()=>{
 const previous=globalThis.location,clock=Date.now;
 const start=Date.parse('2027-01-01T00:00:00+09:00');
 const search='?mission=1&course=strokes';
 const {window:w}=new JSDOM(read('club.html'),{pretendToBeVisual:true,runScripts:'outside-only',url:'https://fixture.test/'+search});
 try{
  const regular='ojjuda.billiards.mission.v1',key='ojjuda.billiards.strokes.v1',air='ojjuda.billiards.tricks.v1';
  w.localStorage.setItem(regular,'7');w.localStorage.setItem(air,'1');
  const el=id=>w.document.getElementById(id);
  let time=0,tick;
  w.requestAnimationFrame=f=>tick=f;
  Object.defineProperty(w.performance,'now',{value:()=>time});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  globalThis.location={search};Date.now=()=>start;
  Object.assign(w,await import('../games/billiards/mission.mjs?round-test'));
  for(const mod of ['physics','reactions','cameos','sideline','awards','ribbons','flair','sight','impact','sound/studio','energy','bridge','tour','crowd'])Object.assign(w,await import('../games/billiards/'+mod+'.mjs'));
  w.build=()=>({eye:()=>false,angles:()=>[0,50],zoomLevel:()=>1,draw(){}});
  const init=()=>{w.eval(read('club.mjs').replace(/^import .*$/gm,''));tick(time+=5)};
  const step=ms=>tick(time+=ms),shoot=p=>{
   el('power').click();el('strength').value=p;el('precisionShoot').click();step(180);step(24000);
   assert(el('panel').open);assert(!el('new').disabled)
  };
  const next=()=>{el('new').click();step(20)};
  init();shoot(25);next();el('menu').click();next();
  assert.match(el('left').textContent,/1\/5/);assert.equal(el('right').textContent,'0타');
  shoot(5);assert.equal(el('right').textContent,'1타');
  el('demo').click();step(24000);assert(el('panel').open);
  assert.equal(el('right').textContent,'1타');
  next();
  for(const [i,k] of [0,-3,-7,-14,0].entries()){
   for(let j=0;j<-k;j++)el('minus').click();
   shoot(w.examples[i][1]);
   assert(el('practice').hidden&&el('heckle').hidden&&el('achievements').hidden);
   assert.match(el('strokeSummary').textContent,new RegExp('합계 '+(i+2)+'타'));
   if(i<4){assert.equal(w.localStorage.getItem(key),null);next()}
  }
  const before=w.localStorage.getItem(key);
  assert.deepEqual(JSON.parse(before).map(v=>v[0]),[2,1,1,1,1]);
  assert.match(el('title').textContent,/최고/);
  el('myShot').click();step(24000);assert.equal(w.localStorage.getItem(key),before);
  next();assert.equal(el('right').textContent,'0타최고 6타');
  init();assert.match(el('right').textContent,/최고 6타/);
  assert.equal(w.localStorage.getItem(regular),'7');assert.equal(w.localStorage.getItem(air),'1');
  assert.equal(w.localStorage.length,3)
 }finally{
  w.close();Date.now=clock;
  if(previous===undefined)delete globalThis.location;else globalThis.location=previous
 }
});
