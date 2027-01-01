import test from 'node:test';
import assert from 'node:assert/strict';
import {initialLayout,readLayout,writeLayout,layoutLink,layoutProblem,layoutStage,mouths} from '../games/billiards/layout.mjs';
import {shoot,holes,legal} from '../games/billiards/physics.mjs';
const original=initialLayout(),code='OJ1.5.0.-40.0.140.0.50.-50.50.50';

test('a share link contains only a versioned, canonical board in the fragment',()=>{
 const current='https://example.test/games/billiards/club.html?level=-1&other=private#omit';
 assert.equal(writeLayout({...original,other:'discard',username:'NEVER'}),code);
 assert.equal(layoutLink(current,original),'https://example.test/games/billiards/club.html?mission=1&course=layout#'+code);
 for(const offline of ['file:///source/file.html','http://127.0.0.1:8080/table','http://localhost/table','http://[::1]/table'])
  assert.equal(layoutLink(offline,original),code);
 assert.deepEqual(readLayout(code),original);
 assert.deepEqual(mouths,holes)
});
test('reject overlapped, malformed, unbounded and off-cloth placements before rendering',()=>{
 for(const source of [null,[],100,{},new String(code),'OJ2.5.0.0.0.31.50',code+'\n',code+'.1',code+'.300.200',code+'.-240.-400',
  code+'.120.488.25.25.220.300',code+'.-39.1',code+'.234.475',code+'.230.0',code+'.-238.489',code+'.-0.300',
  code+'.Infinity.0',code+'.NaN.1',code+'x',code.replace('OJ1.5.0','OJ1.10.0'),code.replace('OJ1.5.0','OJ1.5.4'),
  code.replace('OJ1.5.0','OJ1.5.101'),code.replace('140','1e2'),code.replace('140','+140'),code+'<input>',code+'0'.repeat(12000)])
  assert.equal(readLayout(source),undefined,String(source).slice(0,60));
 for(const bad of [null,{balls:[]},{...original,power:2},{...original,balls:[[0,0],[2.2,0]]},
  {...original,balls:[[0,0],[0,NaN]]},{...original,balls:[[1,1],[7,8.124]]}]){
  assert.ok(layoutProblem(bad));assert.equal(writeLayout(bad),undefined);assert.equal(layoutStage(bad),undefined)
 }
});
test('all six pocket choices, 0–4 blockers and 5–100 percent retain legal tenths on reload',()=>{
 for(let n=0;n<=4;n++)for(let pocket=0;pocket<6;pocket++)for(const power of [0,5,16,25,50,88,100]){
  const layout={balls:[[0,48.8],[23.8,3.8],...Array.from({length:n},(_,i)=>[-12.4+i*3.2,-42.7].map(x=>Math.round(x*10)/10))],power,pocket};
  const loaded=readLayout(writeLayout(layout)),stage=layoutStage(loaded);
  assert.deepEqual(loaded,layout);assert.deepEqual(stage.pocket,holes[pocket]);assert.equal(stage.fixed,power||undefined);
  const balls=loaded.balls.map(([x,z],n)=>({x,z,n}));for(const b of balls)assert.ok(legal({shots:1,balls},b.x,b.z,b.n))
 }
});
test('layout shots use the ordinary solver and require the chosen pocket and power',async()=>{
 const prior=globalThis.location;
 try{
  globalThis.location={search:'?mission=1&course=layout',hash:'#'+writeLayout({...initialLayout(),power:25})};
  const m=await import('../games/billiards/mission.mjs?custom');
  assert.equal(m.missionStages.length,1);assert.equal(m.examples.length,0);
  const table=m.missionRack(0),shot=shoot(table,Math.PI/2,.25,0,0,0);
  assert.equal(m.missionCleared({...shot,power:.25},0),true);
  assert.equal(m.missionCleared({...shot,power:.3},0),false);
  table.balls[3].x=19;
  assert.equal(m.missionRack(0).balls[3].x,5);
  globalThis.location.hash='#'+writeLayout({...initialLayout(),pocket:2});
  const other=await import('../games/billiards/mission.mjs?different-pocket');
  assert.equal(other.missionCleared({...shot,power:.25},0),false);
  globalThis.location.hash='#bad';
  const wrong=await import('../games/billiards/mission.mjs?unusable');
  assert.equal(wrong.layout,undefined);assert.equal(wrong.layoutRequested,true);assert.equal(wrong.missionStages.length,10)
 }finally{if(prior===undefined)delete globalThis.location;else globalThis.location=prior}
})
