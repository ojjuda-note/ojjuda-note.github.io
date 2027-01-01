const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const read=file=>fs.readFileSync(__dirname+'/../games/billiards/'+file,'utf8');
test('precision controls, drag cancellation, mission and replay seek without WebGL',async()=>{
 const {window:w}=new JSDOM(read('club.html'),{pretendToBeVisual:true,runScripts:'outside-only',url:'https://fixture.test/?mission=1'});
 const el=id=>w.document.getElementById(id);
 let tick,time=0;
 w.requestAnimationFrame=f=>tick=f;
 Object.defineProperty(w.performance,'now',{value:()=>time});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
 const power=el('power');power.setPointerCapture=()=>{};
 Object.assign(w,await import('../games/billiards/physics.mjs'),await import('../games/billiards/mission.mjs'));
 let shown,vibes=[];w.navigator.vibrate=n=>vibes.push(n);
 w.build=()=>({eye:()=>false,angles:()=>[0,50],zoomLevel:()=>1,draw(s){shown=s}});
 w.impacts=[];w.rollStarts=[];
 Object.assign(w,await import('../games/billiards/reactions.mjs'),await import('../games/billiards/cameos.mjs'),await import('../games/billiards/sideline.mjs'),await import('../games/billiards/awards.mjs'),await import('../games/billiards/ribbons.mjs'),await import('../games/billiards/flair.mjs'),await import('../games/billiards/crowd.mjs'),await import('../games/billiards/sight.mjs'),await import('../games/billiards/impact.mjs'),await import('../games/billiards/sound/studio.mjs'),await import('../games/billiards/energy.mjs'),await import('../games/billiards/bridge.mjs'),await import('../games/billiards/tour.mjs'));
 const pulls=[],makePull=w.pullVoice;
 w.pullVoice=()=>{
  const voice=makePull(),update=voice.update;
  voice.update=(...args)=>{pulls.push(args[3]);return update(...args)};
  return voice
 };
 w.eval(read('club.mjs').replace('function sound(type,v,ball,event,events,batch){','function sound(type,v,ball,event,events,batch){window.impacts.push(type);').replace('function roll(shot,at,balls){','function roll(shot,at,balls){window.rollStarts.push(window.impacts[0]);').replace(/^import .*$/gm,''));
 const step=t=>{time=t;tick(t)};
 step(1);
 el('spin').click();assert(el('english').open);
 el('spinLeft').click();el('spinUp').click();assert.equal(el('spinValue').textContent,'왼쪽 10% · 위 10%');
 for(let i=0;i<20;i++)el('spinRight').click();
 assert.match(el('spinValue').textContent,/오른쪽 100%/);
 el('reset').click();assert.equal(el('spinValue').textContent,'좌우 중앙 · 상하 중앙');
 el('ok').click();assert(!el('english').open);
 const event=y=>({button:0,pointerId:1,x:50,y});
 power.onpointerdown({...event(90),button:2});power.onpointerup({...event(90),button:2});assert(!el('precision').open);
 power.onpointerdown(event(90));power.onpointermove(event(12));
 const charged=power.querySelector('i').style.transform;assert.notEqual(charged,'scaleX(0)');
 power.onlostpointercapture({pointerId:9});assert.equal(power.querySelector('i').style.transform,charged);
 power.onpointercancel({pointerId:1});assert.equal(power.querySelector('i').style.transform,'scaleX(0)');
 power.onpointerup(event(12));assert(!el('precision').open&&!power.disabled);
 const key=(key,code)=>w.document.body.dispatchEvent(new w.KeyboardEvent('keydown',{key,code,bubbles:true}));
 power.onpointerdown(event(90));power.onpointermove(event(12));
 key(' ','Space');power.click();assert(!el('precision').open);
 key('Escape','Escape');power.onpointerup(event(12));step(2);
 assert(!power.disabled&&!el('precision').open);
 assert.equal(power.querySelector('i').style.transform,'scaleX(0)');
 power.onpointerdown(event(90));power.onpointermove(event(12));power.onpointermove(event(90));power.onpointerup(event(90));
 assert(!el('precision').open&&!power.disabled);
 // The browser can coalesce the final move when a finger returns to the start.
 power.onpointerdown(event(200));power.onpointermove(event(30));power.onpointerup(event(197));
 step(2.5);assert(!el('precision').open&&!power.disabled);
 assert.equal(power.querySelector('i').style.transform,'scaleX(0)');
 power.onpointerdown(event(90));power.onpointerup(event(90));assert(el('precision').open);
 // A real Android touchEnd can target a new dialog at the release point.
 for(const button of ['precisionShoot','precisionCancel']){
  const ghost=new w.MouseEvent('click',{detail:1,bubbles:true,cancelable:true});
  el(button).dispatchEvent(ghost);assert(ghost.defaultPrevented);
  assert(el('precision').open);assert.deepEqual(w.impacts,[])
 }
 el('precisionCancel').dispatchEvent(new w.Event('pointerdown',{bubbles:true}));
 el('precisionCancel').dispatchEvent(new w.MouseEvent('click',{detail:1,bubbles:true}));assert(!el('precision').open);
 power.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
 el('precision').dispatchEvent(new w.Event('close'));step(3);assert(el('precision').open);
 el('strength').value='5';el('strength').oninput();
 assert.match(el('strengthHint').textContent,/닿기 어려워요/);
 el('strength').value='25';el('strength').oninput();
 assert.doesNotMatch(el('strengthHint').textContent,/닿기 어려워요/);
 assert.equal(el('strength').getAttribute('aria-valuetext'),'25%');
 assert.equal(el('strengthValue').textContent,'25%');
 el('precisionShoot').click();step(15);assert(power.disabled);assert.deepEqual(vibes,[]);
 assert.deepEqual(w.rollStarts,[]);
 for(let i=0;i<20;i++)step(200+i*16);
 assert.equal(w.rollStarts[0],'cue');
 step(25000);assert.deepEqual(w.impacts,['cue','hit','pot']);assert.equal(el('title').textContent,'미션 성공!');
 // The 185 ms stall between the first cue frame and impact must be counted.
 // The 24 s jump at the end is a second long interval, not a reason to hide the first.
 assert.match(el('perfText').textContent,/50ms 초과 2\/21 프레임/);
 el('replay').click();step(25001);assert(!el('seek').hidden);
 el('seek').value='420';el('seek').dispatchEvent(new w.Event('input'));step(25001);
 assert.equal(el('seek').value,'420');
 el('pauseReplay').click();step(27500);assert.equal(el('seek').value,'420');
 el('cam').click();step(28000);el('doneView').click();step(28500);
 assert.equal(el('seek').value,'420');
 el('pauseReplay').click();step(28600);assert(+el('seek').value>420);
 el('stopReplay').click();step(28601);
 el('menu').click();assert.match(el('metrics').textContent,/FPS/);assert.match(el('perfText').textContent,/최근 1샷/);assert(el('seek').hidden);
 assert.equal(el('right').textContent,'성공 1');
 assert.equal(el("practice").options.length,10);assert(!el("practice").options[1].disabled);assert(el("practice").options[2].disabled);
 assert.match(el("practice").options[0].textContent,/최고 1회/);
 assert.equal(w.localStorage.getItem('ojjuda.billiards.mission.v1'),'1');
 const moment=el('moment');
 assert(!moment.hidden);assert.match(moment.options[1].text,/흰 공 → 1번 공/);
 assert.match(moment.options[2].text,/포켓/);
 moment.selectedIndex=1;moment.onchange();step(28620);
 assert.equal(el('pauseReplay').textContent,'재생');
 assert.match(el('msg').textContent,/흰 공 → 1번 공/);
 assert.deepEqual(Array.from(shown.focus.markers,b=>b.n),[0,1]);
 const at=el('seek').value;assert(+at>0);
 step(28680);assert.equal(el('seek').value,at);
 el('seek').value='510';el('seek').oninput({target:el('seek')});step(28680);
 assert(!shown.focus);assert.equal(el('msg').textContent,'슬로 모션');
 el('stopReplay').click();step(28681);el('menu').click();
 assert.equal(el('right').textContent,'성공 1');
 el('new').click();step(28700);assert.match(el('left').textContent,/2\/10/);
 el('menu').click();el('restartCourse').click();step(28800);
 assert.equal(w.localStorage.getItem('ojjuda.billiards.mission.v1'),'0');
 assert.match(el('left').textContent,/1\/10/);
 el('menu').click();el('rumble').click();el('resume').click();
 power.click();el('strength').value='5';el('precisionShoot').click();
 step(28990);
 const visibility=hidden=>{
  Object.defineProperty(w.document,'hidden',{value:hidden,configurable:true});
  w.document.dispatchEvent(new w.Event('visibilitychange'))
 };
 visibility(true);step(50000);visibility(false);step(50020);
 assert(power.disabled&&!el('panel').open,'local shot must not finish in background');
 step(58000);
 assert.match(el('perfText').textContent,/최근 1샷/);
 assert.match(el('guide').textContent,/1번째 시도.*5%.*닿지/);
 assert.deepEqual(vibes,[9]);
 const prior=w.localStorage.getItem('ojjuda.billiards.mission.v1.best');
 el('demo').click();step(58020);assert.equal(shown.chalk.power,.25);assert.match(el('msg').textContent,/시범/);
 el('stopReplay').click();step(58040);assert(el('panel').open);
 assert.equal(w.localStorage.getItem('ojjuda.billiards.mission.v1.best'),prior);
 el('demo').click();step(58050);step(90000);assert(el('panel').open);
 assert.equal(w.localStorage.getItem('ojjuda.billiards.mission.v1.best'),prior);
 el('new').click();step(90100);assert(shown.trace.length>10);
 el('menu').click();el('trail').click();el('resume').click();step(90200);
 assert(!shown.trace);
 power.click();assert.equal(el('strength').value,'5');el('precisionCancel').click();
 // A tab switch during the cue stroke invalidates that shot. After resuming
 // the first clean shot must enter the same rolling window exactly once.
 function practiceShot(background){
  const start=time;
  power.click();el('strength').value='5';el('precisionShoot').click();
  if(background){visibility(true);step(start+300);visibility(false)}
  const from=time;
  for(let i=1;i<=180&&!el('panel').open;i++)step(from+i*16);
  assert(el('panel').open)
 }
 practiceShot(true);
 assert.match(el('perfText').textContent,/최근 1샷/);
 el('new').click();step(time+20);
 practiceShot(false);
 assert.match(el('perfText').textContent,/최근 2샷/);
 // A pull at MAX released halfway uses the final power for the actual stroke.
 el('new').click();step(time+20);
 const full=Math.min(170,w.innerWidth*.4);
 for(const reason of ['pagehide','blur','pointercancel','lostpointercapture','Escape','hidden']){
  vibes.length=0;
  power.onpointerdown(event(200));power.onpointermove(event(200-full));
  assert(power.classList.contains('maximum'));
  if(reason==='hidden'){visibility(true);visibility(false)}
  else if(reason==='Escape')key('Escape','Escape');
  else if(reason.startsWith('pointer')||reason==='lostpointercapture')power['on'+reason](event(200));
  else w.dispatchEvent(new w.Event(reason));
  assert.deepEqual(vibes,[8,0],reason);
  assert(!power.classList.contains('maximum'));
  assert.equal(power.querySelector('i').style.transform,'scaleX(0)');
  // Some browsers deliver the release after restoring the page.
  power.onpointerup(event(200-full/2));step(time+20);
  assert(!power.disabled&&!el('precision').open,reason)
 }
 vibes.length=0;
 power.onpointerdown(event(200));power.onpointermove(event(200-full));power.onpointerup(event(200-full/2));
 assert.deepEqual(vibes,[8,0]);
 step(time+150);assert.equal(shown.chalk.power,.5);
 // Final pointer coordinates can cross several intensity bands in one
 // refresh. The held sound and the recorded shot must agree.
 for(const [from,to] of [[.99,.1],[.1,.99],[.1,1],[1,1],[1,.99],[1,.68],[1,.23],[1,.09]]){
  step(time+25000);el('new').click();step(time+20);
  pulls.length=0;vibes.length=0;
  power.onpointerdown(event(200));
  power.onpointermove(event(200-full*from));
  power.onpointerup(event(200-full*to));
  assert(Math.abs(pulls.at(-1)-to)<1e-9);
  assert.deepEqual(vibes,to===1?[8]:from===1?[8,0]:[]);
  step(time+150);assert(Math.abs(shown.chalk.power-to)<1e-9)
 }
 w.close();
});
