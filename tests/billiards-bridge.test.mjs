import test from 'node:test';
import assert from 'node:assert/strict';
import {cueObstacle,checkBridge,tipPoint,shaftParts,computerBridge,bridgeDiagram} from '../games/billiards/bridge.mjs';
import {shoot,R} from '../games/billiards/physics.mjs';

const rack=(z,x=0)=>({cue:0,rule:9,turn:0,shots:1,team:[0,0],winner:null,
 balls:[{x:0,z:0,n:0},{x:0,z:-19,n:1},{x,z,n:4}]});
test('the shaft, not the forward ray, is obstructed and a repositioned ball is checked',()=>{
 const s=rack(4),original=structuredClone(s);
 const hit=checkBridge(s,0);
 assert.equal(hit.n,4);assert(hit.withdraw>hit.axis+R);assert.equal(hit.minimum,21);
 assert.deepEqual(s,original);
 assert.equal(checkBridge(s,0,[],false).minimum,null);
 assert.equal(checkBridge(s,0,[0,0,20]).minimum,21);
 assert.equal(checkBridge(s,0,[0,0,21]),null);
 assert.equal(checkBridge(s,0,[0,0,70]),null);
 assert.equal(checkBridge(s,0,[0,-.9,0]).minimum,31);
 assert.equal(checkBridge(s,0,[0,1,0]).minimum,11);
 assert.equal(checkBridge(s,.6),null);
 s.balls[2].out=true;assert.equal(checkBridge(s,0),null);
 s.balls[2].out=false;s.balls[0].x=2;assert.equal(checkBridge(s,0),null);
 s.balls[0].x=0;s.balls[2].x=-1.19;
 assert(checkBridge(s,0));assert.equal(checkBridge(s,0,[.8,0,0]),null);
 assert(checkBridge(s,0,[-.8,0,0]));
 assert.equal(cueObstacle(rack(-2.241),0),null)
});
test('full taper, finite grip, and backswing are included in the swept volume',()=>{
 const s=rack(63);
 s.balls[0].z=-30;s.balls[1].out=true;s.balls[2].z=33;
 const low=[0,-1,1];
 assert.equal(cueObstacle(s,0,low,.12),null);
 assert(cueObstacle(s,0,low,1));
 s.balls[2].z=40;
 assert.equal(cueObstacle(s,0,low,1),null);
 const stacked=rack(4);stacked.balls.push({x:0,z:12,n:6});
 const hit=checkBridge(stacked,0);
 assert.equal(hit.n,4);assert(hit.withdraw>12);
 const diagram=bridgeDiagram(stacked,0,[0,0,0],hit);
 assert(!/NaN|Infinity/.test(diagram.rest+diagram.lifted));
 assert(shaftParts.every(([a,b,r,s])=>b>a&&s>=r))
});
test('a frozen rear ball requires 38 degrees and a new, physically elevated tape',()=>{
 const s=rack(2*R+.001),b=checkBridge(s,0);
 assert.equal(b.minimum,38);
 const raised=computerBridge(s,0,[0,0,0],.68);
 assert.deepEqual(raised,[0,0,38]);
 const flat=shoot(s,0,.68),elevated=shoot(s,0,.68,...raised);
 assert(!flat.frames.some(f=>f.height>0));
 assert(elevated.frames.some(f=>f.height>0));
 assert(elevated.events.some(e=>e.type==='land'));
 assert.deepEqual(shoot(s,0,.68),flat,'inspecting the bridge cannot change an old tape')
});
test('the second carom cue and painted numbers are independent of rack indices',()=>{
 const s={cue:1,carom:true,balls:[{n:0,x:0,z:2.26},{n:1,x:0,z:0},{n:2,x:0,z:-18}]};
 const result=checkBridge(s,0);assert.equal(result.index,0);assert.equal(result.n,0);
 assert.equal(checkBridge(s,0,[0,0,result.minimum]),null);
 s.balls[0].n=12;assert.equal(checkBridge(s,0).n,12);
 s.balls[0].out=true;assert.equal(checkBridge(s,0),null)
});
test('independent 3D surface sampling confirms the suggested angle and lower bound',()=>{
 // Rotate a fixed arrangement through each quadrant, including sidespin and draw.
 let checked=0;
 for(const distance of [2.241,3.3,5.75,9,16])for(const angle of [0,.6,2.89,-1.5,-2.2]){
  for(const [x,y] of [[0,0],[0,-1],[.6,.8],[-.6,-.8],[.91,.11]]){
   const s=rack(distance);
   s.balls[1].out=true;
   const b=s.balls[2];b.x=-distance*Math.sin(angle);b.z=distance*Math.cos(angle);
   const result=checkBridge(s,angle,[x,y,0]);
   if(!result)continue;
   const {minimum:m}=result;
   assert(m>0&&m<=75);
   for(let i=0;i<m;i++)assert(cueObstacle(s,angle,[x,y,i]));
   const tip=tipPoint(s.balls[0],angle,[x,y,m]);
   for(const [start,end,r0,r1] of shaftParts){
    for(let u=start;u<=end;u+=.018){
     const radius=r0+(r1-r0)*(u-start)/(end-start);
     const dx=b.x-tip.x-u*tip.dx,dy=R-tip.h-u*tip.dy,dz=b.z-tip.z-u*tip.dz;
     const axial=dx*tip.dx+dy*tip.dy+dz*tip.dz;
     const lateral=Math.sqrt(Math.max(0,dx*dx+dy*dy+dz*dz-axial*axial));
     assert(Math.hypot(axial,Math.max(0,lateral-radius))>=R)
    }
   }
   checked++
  }
 }
 assert(checked>95)
});
