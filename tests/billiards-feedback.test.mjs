import {test} from 'node:test';
import assert from 'node:assert/strict';
import {missionRack,missionCleared,lesson,examples} from '../games/billiards/mission.mjs';
import {shoot} from '../games/billiards/physics.mjs';
function demo(i){
 const [a,p,y=0]=examples[i];
 return shoot(missionRack(i),a,p/100,0,y)
}
test('the kick requires the bottom short rail as first contact',()=>{
 const shot=demo(8);
 assert(missionCleared(shot,8));
 for(const wall of ['left','right','top']){
  const wrong={...shot,events:[{type:'rail',wall,n:0},...shot.events]};
  assert(!missionCleared(wrong,8));
  assert.match(lesson(wrong,8),/아래쪽 짧은/)
 }
});
test('position play reports both dimensions and prioritizes a wrong pocket',()=>{
 const q=demo(5),[cue,b]=q.next.balls;
 Object.assign(cue,{x:5.8,z:-4.84});
 assert.match(lesson(q,5),/위에.*1공/);
 Object.assign(cue,{x:10,z:3});
 assert.match(lesson(q,5),/아래 오른쪽/);
 b.x=-25.6;
 assert.match(lesson(q,5),/다른 포켓/);
});
import {guideSegments,D,R} from '../games/billiards/physics.mjs';
test('aim shows follow and draw, caps at an intervening ball',()=>{
 const s=missionRack(0),a=Math.PI/2;
 const follow=guideSegments(s,a,[0,1]),draw=guideSegments(s,a,[0,-1]);
 assert(follow.cue[2]>follow.q.x&&draw.cue[2]<draw.q.x);
 assert(!guideSegments(s,a).cue);
 s.balls.push({n:2,x:18,z:0});
 assert(Math.abs(guideSegments(s,a).object[2]-(18-D))<1e-6)
});
test('bank guides avoid side pockets, reflect off all four cushions and show side spin',()=>{
 const c={n:0,x:0,z:0},s={balls:[c]};
 assert(!guideSegments(s,Math.PI/2).cue);
 c.z=11;
 for(const a of [0,Math.PI/2,Math.PI,-Math.PI/2]){
  const {cue:[x,z,u,v]}=guideSegments(s,a);
  assert(Math.abs(u)<=25-R&&Math.abs(v)<=50-R);
  assert((u-x)*Math.sin(a)-(v-z)*Math.cos(a)<0)
 }
 assert(guideSegments(s,Math.PI/2,[1,0]).cue[3]<11)
});
test('side spin decays on approach to the cushion, including low-power stops',()=>{
 const s={...missionRack(0),balls:[{n:0,x:0,z:18}]};
 for(const a of [1.2,1.7,-1.3,-1.8])for(const power of [.45,.72,1])for(const english of [-1,1]){
  assert(guideSegments(s,a,[english,0],.05).short);
  const {cue:[x,z,u,v]}=guideSegments(s,a,[english,0],power);
  const q=shoot(s,a,power,english),i=Math.ceil(q.events[0].t*60)+1;
  assert.equal(q.events[0].type,'rail');
  const f=q.frames[i],h=q.frames[i+1],dx=h[0]-f[0],dz=h[1]-f[1];
  assert((u-x)*dx+(v-z)*dz>0);
  assert(Math.abs((u-x)*dz-(v-z)*dx)<1e-7);
 }
});
import {practiceReport} from '../games/billiards/mission.mjs';
test('practice report counts completed groups without inventing legacy records',()=>{
 const best=[1,0,1,1,3,null,null,5,1,null];
 const r=practiceReport(best);
 assert.deepEqual(r.badges.map(b=>b.done),[4,2,0,1]);
 assert.equal(r.first,4);assert.equal(r.review,7);
 best[7]=1;assert.equal(practiceReport(best).review,4);
 best[4]=1;assert.equal(practiceReport(best).review,1);
 assert.equal(practiceReport(Array(10).fill(null)).review,-1);
});

test('a weak shot stops on the marked point before the first collision',()=>{
 const s={...missionRack(0),balls:[{n:0,x:0,z:0},{n:1,x:0,z:-36}]};
 let count=0;
 for(let i=0;i<24;i++)for(const p of [.05,.07,.09,.11,.13,.15]){
  const angle=i*Math.PI/12,guide=guideSegments(s,angle,[0,0],p);
  if(!guide.short)continue;
  const shot=shoot(s,angle,p),[x,z]=shot.frames.at(-1);
  assert.equal(shot.events.length,0);
  assert(Math.hypot(x-guide.stop.x,z-guide.stop.z)<.005);count++
 }
 assert(count>=100);
 const full=guideSegments(s,0,[0,0],.8);
 assert.equal(full.q.hit.n,1);assert.equal(full.stop,undefined)
});

test('embedded short-shot markers use the speed rounded by the arcade bridge',async()=>{
 const {readFileSync}=await import('node:fs');
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const host=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta,Ke,blLocalSpeed}')();
 for(const kind of ['pool8','carom4','carom3']){
  const state=host.nn(kind),s={embedded:true,carom:kind!=='pool8',
   balls:state.balls.map(b=>({x:b.x/10-25,z:b.y/10-50,n:b.id,out:!b.on}))};
  let count=0;
  for(let i=0;i<28;i++)for(const p of [.05,.07,.09,.11,.13,.15,.175,.20]){
   const a=i*Math.PI/14,g=guideSegments(s,a,[0,0],p);
   if(!g.short)continue;
   const shot=host.Ke(Math.sin(a),-Math.cos(a),host.blLocalSpeed(p),0,0,{},40);
   const b=host.ta(state,shot,false).balls[0];
   assert(Math.hypot(g.stop.x-b.x/10+25,g.stop.z-b.y/10+50)<.001);
   count++
  }
  assert(count>=120)
 }
});
