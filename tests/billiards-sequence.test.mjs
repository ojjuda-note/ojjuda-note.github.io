import test from 'node:test';
import assert from 'node:assert/strict';
import {contactVoices} from '../games/billiards/impact.mjs';
test('rack chatter, reserved cue, pocket headroom and immediate mute',()=>{
 const pool=contactVoices(),sources=[];let closed=0;
 for(const type of [...Array(8).fill('hit'),'cue','pot','pot','pot']){
  assert(pool.admits(type));const src={stop(){if(sources.indexOf(src)%2)this.onended();else throw Error()}};
  pool.track(src,()=>closed++);sources.push(src);
  if(sources.length>=8)assert(!pool.admits('hit'))
 }
 assert(!pool.admits('pot'));pool.stop();pool.stop();
 for(const s of sources)s.onended();
 assert.equal(closed,12);assert(pool.admits('hit'))
});
import {chargeColor,envelope} from '../games/billiards/cue-fx.mjs';
test('smooth charge color, exclusive MAX and release',()=>{
 let prev=chargeColor(0);
 for(let i=1;i<=1000;i++){
  const rgb=chargeColor(i/1000);
  for(const s of [0,8,16])assert(Math.abs(((rgb>>s)&255)-((prev>>s)&255))<=10);
  prev=rgb
 }
 assert.equal(envelope(.9999).max,false);assert(envelope(1).max);assert.equal(envelope(0).dust,0)
});
import {pocketView} from '../games/billiards/flair.mjs';
test('pocket zoom on glancing or winning pot, fade before control returns',()=>{
 const p={t:40,turn:0,cx:25,cz:50,duration:25},data={pots:[p]};
 assert(!pocketView(data,43));assert(pocketView(data,43,true));
 p.turn=3;assert.equal(pocketView(data,44).blend,1);
 assert(!pocketView(data,25));assert(!pocketView(data,65));
 p.trick=true;assert(!pocketView(data,43,true))
});
import {readFileSync} from 'node:fs';
const scene=readFileSync(new URL('../games/billiards/scene.mjs',import.meta.url),'utf8');
const shadow=Function(scene.match(/export function ballShadow[^]*?\n}/)[0].slice(7)+';return ballShadow')();
test('airborne shadow spreads and fades without crossing the pocket floor',()=>{
 for(let h=0;h<8;h+=.25){
  assert(shadow(h).opacity>shadow(h+.25).opacity);
  assert(shadow(h).scale<shadow(h+.25).scale)
 }
 assert.equal(shadow(0,.3).visible,false);
 assert(scene.indexOf('ballOrigin(b);g.translate(cast.x')<scene.indexOf('g.rotate(b.roll||0)'))
});
import {shotResult,birdCount} from '../games/billiards/reactions.mjs';
test('no-hit, scratch and actual second-player contact are distinct',()=>{
 const shot={base:{cue:1,balls:[{n:0},{n:1}]},world:true,events:[{t:'cush',b:1}]};
 assert.deepEqual(shotResult(shot),{hit:false,scratch:false});
 shot.events.push({t:'hit',a:2,b:1});assert(shotResult(shot).hit);
 assert(shotResult({...shot,events:[{t:'pocket',b:1}]}).scratch);
 assert.equal(birdCount(2),2)
});
import {audienceMood} from '../games/billiards/reactions.mjs';
test('crowd only reacts at a real event and prioritizes scratches',()=>{
 const data={pots:[{n:1},{n:2}],reel:{t:20}};
 assert.equal(audienceMood(data,19),'');assert.equal(audienceMood(data,20),'rise');
 data.pots.push({n:0});assert.equal(audienceMood(data,25),'sigh');
 assert.equal(audienceMood(data,88),'')
});
import {scoringRun} from '../games/billiards/reactions.mjs';
test('confirmed run uses turn ownership, resets on turnover and foul',()=>{
 const shot={base:{turn:0},next:{turn:0,winner:null,hand:false}};
 let r=null;for(let i=1;i<=10;i++){r=scoringRun(r,shot);assert.equal(r.count,i)}
 assert.equal(r.tier,10);shot.next.hand=true;assert.equal(scoringRun(r,shot).count,0);
 assert.equal(scoringRun(r,{base:{turn:1},scored:true,world:true}).count,1);
 assert.equal(scoringRun(r,{base:{turn:0},scored:false,world:true}).count,0)
});
import {validRecord} from '../games/billiards/reactions.mjs';
test('replay requires matching personal best, valid power and safe spin',()=>{
 const v=[1,0,.82,.2,-.4,35];
 assert.deepEqual(validRecord(JSON.stringify(v),1),v);
 for(const raw of ['[1,0,2,0,0,0]','[1,0,.9,0,0,0]','[1,0,1,0,0,92]','{}','[1,1e800,1,0,0,0]',JSON.stringify([2,...v.slice(1)])])assert.equal(validRecord(raw,1),null)
})
test('unchanged elevated preview reuses physics, movement and online invalidate',()=>{
 let calls=0;
 const preview=Function('guideSegments',scene.match(/let guideCache;[^]*?\n}/)[0]+';return previewGuide')(()=>++calls);
 const s={balls:[{x:0,z:1}]},read=(p=.5)=>preview(s,0,[0,0,32],p);
 assert.equal(read(),1);assert.equal(read(),1);s.balls[0].x++;
 assert.equal(read(),2);assert.equal(read(.7),3);s.online=true;
 assert.equal(read(.7),4);assert.equal(read(.7),5)
})
