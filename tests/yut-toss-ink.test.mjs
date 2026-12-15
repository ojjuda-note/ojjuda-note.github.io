import assert from 'node:assert/strict';
import test from 'node:test';
import {createThrow,sampleThrow,drawThrow,drawRack} from '../games/yut/toss.mjs';

const trail='#765936',contact='#6c4b2d',dust='#8d683b';
const effectColors=new Set([trail,contact,dust]);

function context() {
  const trace=[],paints=[],state={canvas:null,fillStyle:'#000000',strokeStyle:'#000000',lineWidth:1};
  const statistics={gradients:[]};
  const target={trace,paints,statistics,...state,
    createLinearGradient(...args){
      const gradient={stops:[],addColorStop(...stop){gradient.stops.push(stop);trace.push(['colorStop',...stop]);}};
      statistics.gradients.push({args,gradient});trace.push(['backgroundGradient',...args]);return gradient;
    },
    createRadialGradient(){assert.fail('the ink presentation must not use glows');}};
  return new Proxy(target,{
    get(object,key){
      if(key in object)return object[key];
      return (...args)=>{
        for(const value of args)if(typeof value==='number')assert.ok(Number.isFinite(value),String(key)+' has a non-finite coordinate');
        trace.push([key,...args]);
        if(key==='fill'||key==='stroke')paints.push({kind:key,color:object[key==='fill'?'fillStyle':'strokeStyle']});
      };
    },
    set(object,key,value){
      if(key==='shadowBlur')assert.equal(value,0);
      if(key==='filter')assert.equal(value,'none');
      if(key==='globalAlpha')assert.equal(value,1,'ink and dust use solid pigments');
      if((key==='fillStyle'||key==='strokeStyle')&&typeof value==='string'){
        assert.ok(!/^(?:rgba|hsla)\(/.test(value),'no translucent particle/wood overlays');
      }
      object[key]=value;trace.push([key,value]);return true;
    }
  });
}

function freeze(value) {
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const child of Object.values(value))freeze(child);
    Object.freeze(value);
  }
  return value;
}

function frame(ctx,plan,time,width=390,height=650,held=null) {
  ctx.trace.length=0;ctx.paints.length=0;
  drawThrow(ctx,width,height,plan,time,held);
  return JSON.stringify(ctx.trace);
}

test('ink rendering replays the same seeded frame without mutating any throw or held pose',t=>{
  const originalRandom=Math.random;
  Math.random=()=>{throw Error('rendering must not draw another random outcome');};
  t.after(()=>{Math.random=originalRandom;});
  for(const seed of [0,19,314159,'ink-yard']){
    const faces=seed===19?[1,1,1,1]:seed===0?[0,0,0,0]:[0,1,1,0];
    const plan=freeze(createThrow(faces,seed)),before=JSON.stringify(plan),ctx=context();
    const held=freeze(sampleThrow(plan,0)),heldBefore=JSON.stringify(held);
    const impact=Math.min(...plan.rods.map(rod=>rod.delay+rod.flight));
    const physical=sampleThrow(plan,impact+37);
    for(const time of [90,impact+37,plan.settleMs]){
      const first=frame(ctx,plan,time,390,650,held);
      frame(ctx,plan,plan.totalMs+9000,390,650,held);
      assert.equal(frame(ctx,plan,time,390,650,held),first,'frame seeking cannot accumulate ink');
    }
    assert.equal(JSON.stringify(plan),before);
    assert.equal(JSON.stringify(held),heldBefore);
    assert.deepEqual(sampleThrow(plan,impact+37),physical);
    assert.deepEqual(sampleThrow(plan,plan.settleMs).map(rod=>rod.face),faces);
  }
});

test('release strokes and first-contact ink stay inside their short action windows',()=>{
  const plan=createThrow([0,1,0,1],603),ctx=context();
  const impacts=plan.rods.map(rod=>rod.delay+rod.flight);
  const count=color=>ctx.paints.filter(paint=>paint.color===color).length;
  frame(ctx,plan,0);assert.equal(ctx.paints.filter(paint=>effectColors.has(paint.color)).length,0);
  frame(ctx,plan,Math.min(...plan.rods.map(rod=>rod.delay))+85);
  assert.ok(count(trail)>0&&count(trail)<=8,'at most two short release strokes per stick');
  assert.equal(count(contact)+count(dust),0,'no landing cue in the air');
  frame(ctx,plan,Math.min(...impacts)-1);
  assert.equal(ctx.paints.filter(paint=>effectColors.has(paint.color)).length,0);
  frame(ctx,plan,Math.min(...impacts)+38);
  assert.ok(count(contact)>0&&count(contact)<=8);
  assert.ok(count(dust)>0&&count(dust)<=12,'only three opaque straw/dust marks per floor contact');
  frame(ctx,plan,Math.max(...impacts)+191);
  assert.equal(ctx.paints.filter(paint=>effectColors.has(paint.color)).length,0,'first-contact feedback cannot linger to the result');
});

test('settled throws and the quick result tray are still, including in a short viewport',()=>{
  const plan=createThrow([1,0,1,0],'quiet-result');
  for(const [width,height] of [[320,640],[844,260],[320,150]]){
    const ctx=context(),settled=frame(ctx,plan,plan.settleMs,width,height);
    assert.equal(frame(ctx,plan,plan.totalMs+10000,width,height),settled);
    ctx.paints.length=0;drawRack(ctx,width,height,[1,0,1,0],'quiet-result');
    assert.equal(ctx.paints.filter(paint=>effectColors.has(paint.color)).length,0);
  }
});

test('the matte green background remains solid and the presentation uses no gradients',()=>{
  const plan=createThrow([1,0,0,1],'same-background');
  for(const [width,height] of [[390,650],[844,260]]){
    const ctx=context();frame(ctx,plan,plan.settleMs,width,height);
    assert.equal(ctx.statistics.gradients.length,0,'the background and sticks use no gradients');
    assert.deepEqual(ctx.trace.find(([name])=>name==='fillStyle'),['fillStyle','#344f40']);
    assert.deepEqual(ctx.trace.find(([name])=>name==='fillRect'),['fillRect',0,0,width,height]);
    assert.equal(ctx.trace.some(([name])=>name==='createPattern'||name==='drawImage'),false,'no new mat or background texture');
  }
});
