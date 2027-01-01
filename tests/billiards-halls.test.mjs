import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {halls,hallKey,hallURL,hallPlate,sceneryClock} from '../games/billiards/halls.mjs';
import {environment,planetGrid} from '../games/billiards/scenery.mjs';
import {roomResponse,windBellPCM} from '../games/billiards/impact.mjs';
import {skyPass} from '../games/billiards/room-pass.mjs';
import {windowMap,elevations,elevationVisible,deckArt,finishFor,floorY} from '../games/billiards/interior.mjs';
import {framing} from '../games/billiards/orbit.mjs';
import * as T from '../games/billiards/three.module.min.js';
const keys=Object.keys(halls);
test('ten distinct, local scenery plates, with stable old choices and bounded room reflections',()=>{
 const html=fs.readFileSync(new URL('../games/billiards/club.html',import.meta.url),'utf8');
 const select=html.split('<select id="venue"')[1].split('</select>')[0];
 assert.equal(keys.length,10);assert.equal(hallKey(true),'lake');assert.equal(hallKey(false),'night');
 assert.equal(hallKey('grand'),'grand');assert.equal(hallKey('constructor'),'night');
 assert.equal(hallURL('../bad'),'./seoul-night.webp?v=1');
 assert.deepEqual([...select.matchAll(/option value="(\w+)"/g)].map(m=>m[1]),keys);
 assert.equal(new Set(keys.map(hallURL)).size,10);
 assert.equal(new Set(keys.map(k=>roomResponse[k].join('/'))).size,10);
 for(const name of keys){
  const [l,r,gain,hz]=roomResponse[name];
  assert(l>0&&r>l&&r<.04&&gain<.11&&gain>0&&hz>=1500);
  const path=new URL('../games/billiards/'+hallURL(name),import.meta.url);
  const b=fs.readFileSync(path);
  assert.equal(b.toString('ascii',8,12),'WEBP');
  if(name!=='night')assert(!html.includes('src="'+hallURL(name)+'"'))
 }
});
test('a stale image cannot replace the current venue, even after rapid changes',()=>{
 const requests=[];let count=0;
 const current=hallPlate(()=>count++,()=>{
  const img={naturalWidth:0,addEventListener(type,fn){this[type]=fn}};
  requests.push(img);return img
 });
 assert.equal(current('lodge'),null);assert.equal(current('abyss'),null);
 requests[0].naturalWidth=1680;requests[0].load();
 assert.equal(current('abyss'),null);assert.equal(count,0);
 requests[1].naturalWidth=1680;requests[1].load();assert.equal(count,1);
 assert.equal(current('abyss'),requests[1]);assert.equal(requests.length,2)
});
const full=(w,h)=>({x:0,y:0,width:w,height:h,w,h,aspect:16/9,world:true});
test('a room has one physical floor and four walls at every camera elevation',()=>{
 const {g}=trace(),doc=globalThis.document;
 globalThis.document={createElement:()=>({...g.canvas,getContext:()=>g})};
 try{
  const scene=new T.Scene(),sky=skyPass(T,scene,false),map=new T.Texture({width:1664,height:1224});
  const floor=scene.children.find(n=>n.material?.uniforms?.finish),walls=scene.children.filter(n=>n.isGroup);
  assert.equal(floor.position.y,floorY);
  assert.equal(walls.length,4);
  const eye=new T.PerspectiveCamera(55,16/9,.12,1600),axis=new T.Vector3();
  for(const key of keys){
   sky.select(map,key,full(1664,936));
   const setting=halls[key],projection=windowMap(key,full(1664,936),setting.focus,setting.center);
   assert.deepEqual(sky.windowUV.toArray(),projection);
   assert(Math.abs(projection[1]+5.15*projection[3]+setting.focus-1)<1e-6);
   scene.updateMatrixWorld();
   for(const wall of walls){
    const [plate,...batches]=wall.children;
    assert.equal(plate.material.uniforms.base.value,map);
    assert.equal(plate.material.uniforms.windowUV.value,sky.windowUV);
    const inward=plate.getWorldDirection(axis);
    assert(inward.dot(wall.position)<-100);
    for(const batch of batches){
     assert(batch.count<=batch.instanceMatrix.count,key);
     assert.equal(batch.visible,batch.count>0)
    }
   }
   for(const [yaw,tilt] of [[0,57],[39,32],[-51,18],[90,90],[183,18],[270,39],[356,57]]){
    const pos=framing(yaw*Math.PI/180,tilt*Math.PI/180,16/9,.96,.73);
    eye.position.set(pos.x,pos.y,pos.z);eye.lookAt(0,0,0);eye.updateMatrixWorld();
    scene.onBeforeRender(null,null,eye);
    for(const [i,[heading,,distance]] of elevations.entries()){
     assert.equal(walls[i].visible,elevationVisible(heading,distance,pos));
     if(walls[i].visible)assert(walls[i].position.dot(eye.position)<distance*distance)
    }
   }
   eye.position.set(0,5.15,42);scene.onBeforeRender(null,null,eye);
   assert(walls.every(w=>w.visible));
   assert.deepEqual(floor.position.toArray(),[0,floorY,0])
  }
 }finally{if(doc)globalThis.document=doc;else delete globalThis.document}
});
test('changing away from stone mid-load keeps the requested timber and ignores obsolete images',()=>{
 const list=[],refresh=[];
 const deck=deckArt(()=>refresh.push(true),()=>{const img={};list.push(img);return img});
 for(const key of ['orbit','rain','night','hotel'])assert.equal(deck(key),null);
 assert.equal(list.length,2);
 assert.equal(list[0].src,'./stone.webp?v=1');
 list[0].onload();assert.equal(refresh.length,0);
 assert.equal(list[1].src,'./'+finishFor('hotel').floor+'.webp?v=1');
 list[1].naturalWidth=1024;list[1].onload();assert.equal(refresh.length,1);
 assert.equal(deck('hotel'),list[1])
});
test('the moving texture is optional and drops out before a sustained slow render window',()=>{
 const tick=sceneryClock();let t=7790,frames=0;
 for(let i=0;i<60;i++)if(tick(t+=16.67,true,false))frames++;
 assert(frames>=14&&frames<=16);
 for(let i=0;i<4;i++)tick(t+=33,true,true);
 for(let i=0;i<200;i++)assert.equal(tick(t+=16.67,true,true),false);
 assert.equal(tick(t+=1000,false,false),false);
 for(let i=0;i<209;i++)assert.equal(tick(t+=16.67,true,false),false);
 for(let i=0;i<24;i++)if(tick(t+=16.67,true,true))frames++;
 assert(frames>=16&&frames<=21)
});
function trace(){
 let calls=0,value=0;
 const grad={addColorStop(){}};
 const g=new Proxy({canvas:{width:592,height:260},createRadialGradient:()=>grad,createLinearGradient:()=>grad,globalAlpha:1},{
  get(target,k){
   return target[k]??((...args)=>{
    calls++;value+=target.globalAlpha;for(const x of args)if(typeof x==='number'){assert(Number.isFinite(x));value+=x}
   })
  }
 });
 return {g,read:()=>({calls,value})}
}
test('every animation reacts to time, has finite coordinates and no dependency on gameplay randomness',()=>{
 for(const key of keys){
  const step=t=>{
   const x=trace();environment(x.g,key,t,full(960,540));return x.read()
  };
  const a=step(2.41);
  assert(a.calls>12,key);assert.deepEqual(step(2.41),a);assert.notDeepEqual(a,step(6.6),key)
 }
});
test('orbital lighting follows sphere normals with all texels in bounds',()=>{
 const {pixel,u,v,light,rim}=planetGrid(160,1024);
 assert(Math.abs(pixel.length-6400*Math.PI)<32);
 assert(Math.max(...light)>1&&Math.min(...light)<.1);
 for(let i=0;i<pixel.length;i++){
  assert(u[i]<1024&&v[i]+u[i]<512*1024&&pixel[i]<160*160*4);
  assert(rim[i]>=0&&rim[i]<=1&&light[i]>=0&&light[i]<1.2)
 }
});
test('the chime follows the visible movement, stays silent when inactive and degrades to a still layer',()=>{
 const {g}=trace(),doc=globalThis.document;
 globalThis.document={createElement:()=>({...g.canvas,getContext:()=>g})};
 try{
  const key='hanok',frame=full(2432,1080);
  for(const low of [true,false]){
   const sky=skyPass(T,new T.Scene(),low),bells=[],tex={image:{width:2432,height:1080}};
   sky.select(tex,key,frame);
   const eye=new T.PerspectiveCamera(55,16/9,.12,1300);
   eye.position.set(0,5.15,42);eye.lookAt(0,1,0);eye.updateMatrixWorld();
   let t=0;
   for(;t<6000;t+=17)sky.step(t,true,false,1,x=>{assert(x<0&&x>-1);bells.push(t)},eye);
   assert.equal(bells.length,low?0:1);
   if(!low)assert(bells[0]>=2600&&bells[0]<2760);
   eye.position.set(0,250,0);eye.lookAt(0,0,0);eye.updateMatrixWorld();
   for(;t<20000;t+=17)sky.step(t,true,false,1,()=>bells.push(t),eye);
   for(;t<30000;t+=34)assert(!sky.step(t,false,true,1,()=>bells.push(t),eye));
   assert.equal(bells.length,low?0:1);
   sky.select(tex,'lake',frame);
   for(;t<37500;t+=17)sky.step(t,true,false,1,()=>bells.push(t));
   assert.equal(bells.length,low?0:1)
  }
 }finally{if(doc)globalThis.document=doc;else delete globalThis.document}
});
test('different clapper contacts both start and end at silence without clipping',()=>{
 const a=windBellPCM(16000),b=windBellPCM(16000,true);
 for(const pcm of [a,b]){
  assert.equal(Math.abs(pcm[0]),0);assert.equal(Math.abs(pcm.at(-1)),0);
  const peak=pcm.reduce((n,v)=>Math.max(n,Math.abs(v)),0);
  assert(peak>.34&&peak<1)
 }
 assert.notDeepEqual(a,b)
})
