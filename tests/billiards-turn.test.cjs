const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const read=file=>fs.readFileSync(__dirname+'/../games/billiards/'+file,'utf8');
for(const kind of ['pool8','carom4','carom3'])test(kind+' online bridge cancels stale gestures and blocks spectator shots',async()=>{
 const {window:w}=new JSDOM(read('club.html'),{pretendToBeVisual:true,runScripts:'outside-only',url:'https://fixture.test/'});
 const el=id=>w.document.getElementById(id);
 let tick,active=true,hits=0,state={mode:kind,turn:'p1',score:{p1:0,p2:0},shots:1,
  balls:[0,1,2].map(id=>({id,x:250,y:700-120*id,on:true}))};
 const club={kind,online:true,names:['A','B'],sound:()=>false,read:()=>state,ready:()=>active,
  hit:()=>{hits++;return true},anim:()=>null,ai:()=>null,message:()=>''};
 Object.defineProperty(w,'frameElement',{value:{club}});
 w.requestAnimationFrame=f=>tick=f;
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false};
 w.guideSegments=(await import('../games/billiards/physics.mjs')).guideSegments;
 w.targets=()=>[1];w.build=()=>({eye:()=>false,angles:()=>[0,0],zoomLevel:()=>1,draw(){}});
 Object.assign(w,await import('../games/billiards/mission.mjs'),await import('../games/billiards/reactions.mjs'),await import('../games/billiards/flair.mjs'),await import('../games/billiards/crowd.mjs'),await import('../games/billiards/impact.mjs'),await import('../games/billiards/sound/studio.mjs'),await import('../games/billiards/energy.mjs'),await import('../games/billiards/tour.mjs'));
 w.eval(read('club.mjs').replace(/^import .*$/gm,''));
 tick(1);
 const p=el('power'),down={button:0,pointerId:3,x:22,y:90},up={...down,y:22};
 p.setPointerCapture=()=>{};
 function pull(){p.onpointerdown(down);p.onpointermove(up)}
 pull();state={...state,shots:3};p.onpointerup(up);
 assert.equal(hits,0,'old shot sent after new state');
 tick(20);pull();active=false;tick(40);active=true;tick(60);p.onpointerup(up);
 assert.equal(hits,0,'old shot sent after turn loss');
 p.click();state={...state,shots:5};el('precisionShoot').click();assert.equal(hits,0);
 active=false;tick(80);assert(p.disabled);pull();p.onpointerup(up);assert.equal(hits,0);
 el('menu').click();assert(el('new').hidden);el('resume').click();
 active=true;tick(100);pull();p.onpointerup(up);assert.equal(hits,1);
 w.close()
});
