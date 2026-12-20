const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {read, game} = require('./saetbyeol-fixture.cjs');

function section(file,from,to,bindings={}) {
  const source=read('games/'+file);
  const start=source.indexOf('function '+from+'(');
  const end=source.indexOf(to,start+1);
  assert.ok(start>=0&&end>start,file);
  return vm.runInNewContext(source.slice(start,end)+'\n'+from,bindings);
}

test('ant tracking releases hidden, unreachable and dead ants',()=>{
  const track=section('ant-hunter/src/main.mjs','canTrack','function lockTappedAnt');
  const world={arena:{width:320,height:560},player:{attack:{}}};
  const ant={x:80,y:93,hp:12};
  assert.ok(track(world,ant));
  for(const change of [{hp:0},{hidden:true},{air:true},{state:'diving'},{x:-3}]){
    assert.ok(!track(world,{...ant,...change}));
  }
  world.player.attack.antiAir=true;
  assert.ok(track(world,{...ant,air:true}));
});

test('release comparison uses an actual hit and never crosses rounds',()=>{
  const ref={epoch:3,pitch:0,yaw:0,charge:.8};
  const state={previousRelease:ref,roundEpoch:3,used:1,shotLog:[[{point:{x:.3,y:.2}}]],charge:.8};
  const ctx=new Proxy({}, {get:()=>()=>{}});
  const draw=section('forest-archer/game.mjs','drawReleaseReference','function drawReticle',{
    camera:{cx:80,horizon:80,focal:90},state,usingGun:()=>false,laserEnabled:()=>false,w:320,h:540,ctx,pointer:null
  });
  draw({x:80,y:80},true,true);
  assert.equal(ref.confirmed,true);
  state.roundEpoch++;ref.confirmed=false;
  draw({x:80,y:80},true,true);
  assert.equal(ref.confirmed,false);
});

test('drawn constellation follows user picks, then yields to a fresh input',()=>{
  const {dom,w,$}=game();
  try{
    const f=w.fixture;
    f.startRun(false);
    const nodes=f.run.nodes.slice(0,2);
    assert.equal(nodes.length,2);
    f.run.nodes=nodes;
    nodes.forEach((n,i)=>Object.assign(n,{x:150+i*260,y:220,born:1,hp:1e6}));
    function point(type,x){
      const e=new w.MouseEvent(type,{clientX:x,clientY:220});
      Object.assign(e,{isPrimary:true,pointerId:4,pointerType:'mouse'});
      $('#c').dispatchEvent(e);
    }
    point('pointerdown',150);point('pointermove',410);point('pointerup',410);
    assert.equal(f.run.constellation.nodes.length,2);
    f.updateRun(.02);f.drawCursor();
    assert.ok(f.pointer.x<410&&f.pointer.x>150);
    point('pointermove',50);
    assert.equal(f.run.constellation,null);
    assert.equal(f.pointer.x,50);
  }finally{dom.window.close()}
});

test('turn guide anticipates walls and home without mutating movement',()=>{
  const preview=section('ttang.html','previewTurn','function drawTurnGuide',{wrapA:a=>a});
  const world={U:8,si:()=>0,own:[0],touchesTrail:()=>false};
  const p={id:1,x:7.9,y:4,ang:0,target:0,turn:5,speed:6,pts:[]};
  assert.ok(preview(p,world).at(-1).danger);
  assert.equal(p.x,7.9);
  p.x=4;p.pts=[{t:0}];world.own[0]=1;
  assert.ok(preview(p,world).at(-1).safe);
});

test('photo trail warning stops at solid ground',()=>{
  const world={mobRadius:()=>.1,trailRadius:.1,hitsTrail:(p,x,y,nx)=>nx>=2};
  const m={x:1,y:3,vx:3,vy:0,v:3};
  for(const solid of [false,true]){
    const f=section('photo-ttang.html','trailThreat','let alerts=',{world,me:{},blocked:()=>solid});
    assert.equal(Boolean(f(m)),!solid);
    assert.equal(m.x,1);
  }
});
