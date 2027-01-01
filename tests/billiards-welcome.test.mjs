import test from 'node:test';
import assert from 'node:assert/strict';
import {program,welcomePlan,showcase,lagRoll,rackCorners,titleFor} from '../games/billiards/ceremony.mjs';
import {rack,R} from '../games/billiards/physics.mjs';

test('the selected opening never starts on the online clock, for spectators or with motion disabled',()=>{
 const base={enabled:true};
 assert.equal(welcomePlan(base),'full');
 for(const mode of [undefined,'once','0'])for(const applied of [{seen:true},{again:true}]){
  assert.equal(welcomePlan({...base,mode,...applied}),undefined)
 }
 assert.equal(welcomePlan({...base,mode:'0'}),undefined);
 assert.equal(welcomePlan({...base,mode:'1',seen:true}),'full');
 assert.equal(welcomePlan({...base,mode:'1',seen:true,again:true}),'short');
 for(const option of ['hidden','mission','online','watching','reduced','enabled']){
  assert.equal(welcomePlan({...base,mode:'1',[option]:option!=='enabled'}),undefined)
 }
});
test('a rematch nods and raises the cue without repeating the full prelude',()=>{
 for(const flat of [false,true]){
  for(const slow of [false,true]){
   const first=program(false,slow,flat),again=program(true,slow,flat);
   assert(again.length<first.length*.33&&again.length>4300);
   assert.deepEqual(first.shots.map(p=>p.name),['door','rival','lag','rack','tip','return']);
   assert.deepEqual(again.shots.map(p=>p.name),['nod','lift','return']);
   for(const schedule of [first,again]){
    for(const {from,to,name} of schedule.shots){
     assert.equal(schedule.frame(from).name,name);
     assert.equal(schedule.frame(from).u,0);
     assert(schedule.frame(to-.1).u>.99)
    }
    assert.equal(schedule.frame(schedule.length),null);
    assert.equal(schedule.frame(-1),null)
   }
  }
 }
});
test('both lag balls hit the far cushion once and finish in the order already assigned by the host',()=>{
 for(const turn of [0,1])for(const r of [1.1,R]){
  const s=rack(9);s.turn=turn;s.embedded=r===1.1;
  const end=showcase(s,{name:'lag',u:1});
  const [a,b]=end.balls;
  assert.equal(a.z>b.z,turn===0);
  assert.deepEqual(end.balls.filter(b=>!b.out).map(b=>b.x),[-7,7]);
  const label=titleFor({name:'lag',u:.98},['A','B'],turn,false,false);
  assert.equal(label,turn?'B 선공':'A 선공');
  for(const winner of [true,false]){
   const impact=lagRoll(0,winner,r).hit;
   assert(Math.abs(lagRoll(impact,winner,r).z+50-r)<1e-6);
   assert(lagRoll(impact-.0001,winner,r).v<0&&lagRoll(impact+.0001,winner,r).v>0);
   assert.equal(lagRoll(4.2,winner,r).v,0);
   for(let i=0;i<=450;i++)assert(Math.abs(lagRoll(i/100,winner,r).z)<=50-r+1e-6)
  }
 }
});
test('triangle and diamond frames clear the actual ball centres at every edge',()=>{
 for(const rule of [8,9]){
  const s=rack(rule),corners=rackCorners(s.balls,R);
  assert.equal(corners.length,rule===8?3:4);
  for(const [i,[x,z]] of corners.entries()){
   const [X,Z]=corners[(i+1)%corners.length];
   for(const b of s.balls.slice(1)){
    const dist=((X-x)*(b.z-z)-(Z-z)*(b.x-x))/Math.hypot(X-x,Z-z);
    assert(dist>=R+.25)
   }
  }
 }
});
test('rack paths never overlap and no chapter can alter the opening layout, score or turn',()=>{
 for(const s of [rack(9),rack(8),...[3,4].map(n=>({carom:true,embedded:true,turn:0,shots:0,points:[0,0],
   balls:[[-6,28],[6,28],[0,-25],[0,5]].slice(0,n).map(([x,z],n)=>({x,z,n}))}))]){
  const initial=structuredClone(s),r=s.embedded?1.1:R;
  for(const {name} of program(false).shots){
   for(let step=0;step<=1000;step++){
    const current=showcase(s,{name,u:step/1000});
    assert.equal(current.shots,0);
    const balls=current.balls.filter(b=>!b.out);
    for(const [i,b] of balls.entries()){
     assert(Math.abs(b.x)<=25-r&&Math.abs(b.z)<=50-r+.00001);
     for(const c of balls.slice(i+1))assert(Math.hypot(b.x-c.x,b.z-c.z)>=r*2-1e-5)
    }
    if(name==='rack'&&step>=520)assert.deepEqual(current.balls,s.balls)
   }
  }
  assert.deepEqual(s,initial)
 }
})
