import {test} from 'node:test';
import assert from 'node:assert/strict';
import {framing,elevation,nearest} from '../games/billiards/orbit.mjs';
test('01 full orbit and pitch limits',()=>{
 for(let i=-72;i<=72;i++){
  const a=i*Math.PI/18;
  assert(Math.abs(nearest(a,0)-a)<=Math.PI+.00001);
  assert(elevation(a)>0&&elevation(a)<Math.PI/2);
 }
});
test('02 every corner stays clear of controls through a full turn',()=>{
 for(const [w,h] of [[320,568],[360,636],[412,915],[844,390],[768,1024],[1200,810],[540,540]]){
  const side=w>h&&h<=540,fw=side?(w-208)/w:.96,fh=side?.94:(h-194)/h;
  for(let i=0;i<72;i++)for(const pitch of [.315,.58,1,1.569]){
   const a=i*Math.PI/36,cam=framing(a,pitch,w/h,fw,fh);
   for(const x of [-30,30])for(const y of [-6.25,1.85])for(const z of [-55,55]){
    const along=x*Math.sin(a)+z*Math.cos(a);
    const d=Math.hypot(cam.x,cam.y,cam.z)-along*Math.cos(pitch)-y*Math.sin(pitch);
    const unit=1/(d*Math.tan(16*Math.PI/180));
    assert(Math.abs((x*Math.cos(a)-z*Math.sin(a))*unit*h/w)<=fw+.001);
    assert(Math.abs((y*Math.cos(pitch)-along*Math.sin(pitch))*unit-cam.mid)<=fh+.001)
   }
  }
 }
});
