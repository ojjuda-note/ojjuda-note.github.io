import {test} from 'node:test';
import assert from 'node:assert/strict';
import {motionBudget,softwareRasterizer} from '../games/billiards/render-budget.mjs';
test('motion budget backs off on persistent stalls and restores detail for aim',()=>{
 const update=motionBudget();let t=0;
 const frames=(n,dt)=>{let s;while(n--)s=update(t+=dt,true);return s};
 assert.equal(frames(120,16.67),1);
 assert.equal(frames(11,33),1);
 assert.equal(frames(1,33),.85);
 assert.equal(frames(120,33),.7);
 assert.equal(frames(90,16),.85);
 assert.equal(update(t,false),1);
 assert.equal(frames(12,45),1);
 assert.equal(frames(1,2000),1);
 assert.equal(frames(11,30),1);
 assert.equal(frames(1,17),1);
});
test('alternating 16/33ms frames reduce resolution; stable recovery restores it',()=>{
 const update=motionBudget();let t=0,s=update(t,true);
 for(let i=0;i<24;i++)s=update(t+=i%2?33:16,true);
 assert.equal(s,.85);
 for(let i=0;i<24;i++)s=update(t+=i%2?33:16,true);
 assert.equal(s,.7);
 for(let i=0;i<180;i++)s=update(t+=16,true);
 assert.equal(s,1);
});
test('isolated dropped frames and background gaps do not reduce resolution',()=>{
 const update=motionBudget();let t=0,s=update(t,true);
 for(let i=0;i<240;i++)s=update(t+=i%5?16:33,true);
 assert.equal(s,1);
 update(t+=1000,true);
 for(let i=0;i<11;i++)s=update(t+=33,true);
 assert.equal(update(t+=1000,true),1);
 assert.equal(update(t+=33,true),1);
 assert.equal(update(t,false),1);
});
test('software rendering is opt-in and the private probe is always released',()=>{
 for(const [name,expected] of [['ANGLE (Google, Vulkan SwiftShader Device (Subzero))',true],
   ['llvmpipe (LLVM)',true],['Microsoft Basic Render Driver',true],['Adreno 650',false],
   ['Apple GPU',false],['ANGLE (NVIDIA GeForce)',false],[null,false],[new Error('restricted'),false]]){
  let releases=0;
  const gl={
   getExtension:key=>key==='WEBGL_lose_context'?{loseContext:()=>releases++}:name===null?null:{UNMASKED_RENDERER_WEBGL:5},
   getParameter:key=>{assert.equal(key,5);if(name instanceof Error)throw name;return name}
  };
  assert.equal(softwareRasterizer(()=>({getContext:()=>gl})),expected);
  assert.equal(releases,1)
 }
 assert.equal(softwareRasterizer(()=>({getContext:()=>null})),false);
 assert.equal(softwareRasterizer(()=>{throw Error('no offscreen canvas')}),false)
});
