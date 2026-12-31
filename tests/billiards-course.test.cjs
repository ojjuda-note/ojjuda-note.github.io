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
   el('new').click();step(time+10)
  }
  const c=shown.balls[0];
  const e={pointerId:1,timeStamp:time+1000,clientX:c.x+10*Math.sin(a),clientY:c.z-10*Math.cos(a)};
  canvas.onpointerdown(e);canvas.onpointerup(e);canvas.onlostpointercapture(e);
  if(top){el('spin').click();for(let n=0;n<10;n++)el(top===1?'spinUp':'spinDown').click();el('ok').click()}
  power.click();el('strength').value=String(Math.round(p*100));el('precisionShoot').click();
  step(time+180);step(time+25000);
  assert(w.missionCleared(w.shoot(w.missionRack(i),w.examples[i][0],w.examples[i][1]/100,0,w.examples[i][2]||0),i));
  assert.equal(el('right').textContent,'성공 '+(i+1));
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
