const test=require('node:test'),assert=require('node:assert/strict');

test('the gun aims along its actual launch tangent and all volleys meet the target',async()=>{
 const {flight}=await import('../games/janggi/effects.mjs');
 for(let squares=2;squares<=9;squares++)for(let take=0;take<3;take++){
  const dist=squares*38,shot=flight(dist,take);
  assert.equal(shot.at(.312),0);
  assert.ok(Math.abs(shot.at(.57)-1)<1e-10);
  assert.ok(shot.x>0&&shot.x<dist);
  assert.ok(Math.abs(shot.x-22.3*Math.cos(shot.angle))<1e-9);
  assert.ok(Math.abs(shot.z-(14+22.3*Math.sin(shot.angle)))<1e-9);
  const [x,y,z]=shot.point(1e-7);
  assert.equal(y,0);
  assert.ok(Math.abs((z-shot.z)/(x-shot.x)-Math.tan(shot.angle))<1e-5);
  for(const side of [-1,0,1]){
   let prev=-1;
   for(let i=0;i<=240;i++){
    const p=shot.point(shot.at(.312+.258*i/240),side);
    assert.ok(p[0]>prev&&Math.abs(p[1])<=9.41&&p[2]>=7.69);
    prev=p[0];
   }
   assert.ok(Math.abs(prev-dist)<1e-8);
  }
 }
});

test('debris begins assembled, travels with the strike and settles after a material-dependent bounce',async()=>{
 const {contactMaterial,shardPath,impactDetail}=await import('../games/janggi/effects.mjs');
 const {Pose}=await import('../games/janggi/capture-3d.mjs');
 const colors=new Set(),kinds=new Set();
 for(const finish of ['oak','classic','jade','plastic','cyber']){
  const mat=contactMaterial(finish);
  colors.add(mat.smoke);
  for(let i=0;i<24;i++){
   const pos=t=>shardPath(i,Math.cos(i),Math.sin(i),t,0,mat.bounce);
   const start=pos(0);
   assert.equal(start.dx+start.dy+start.h+start.turn,0);
   for(let j=0;j<=120;j++)assert.ok(pos(j/100).h>=-1e-9);
   assert.ok(Math.abs(pos(1.25).h)<1e-9);
   assert.ok(pos(.2).dx>shardPath(i,Math.cos(i),Math.sin(i),.2,Math.PI,mat.bounce).dx);
  }
  const path=()=>{
   const events=[];
   const scene={put:(shape,p,c)=>events.push([shape,...p.p,c]),puff:(v,w,h,c,a)=>events.push(['puff',...v,w,h,c,a])};
   for(const t of [0,.18,.41,.72,1])impactDetail(scene,new Pose([50,80,7.7]),t,finish,0x2ac4fe,true);
   assert.ok(events.length>=20);
   assert.ok(events.every(e=>e.slice(1).every(Number.isFinite)));
   return events;
  };
  const first=path();
  assert.deepEqual(first,path());
  kinds.add(JSON.stringify(first));
 }
 assert.equal(kinds.size,5);assert.equal(colors.size,5);
 assert.equal(contactMaterial('unknown'),contactMaterial('oak'));
});

test('curved and straight carts meet at a tangent and keep rolling smoothly past the hit',async()=>{
 const {cartPose}=await import('../games/janggi/effects.mjs');
 for(const m of [38,76,114,190,304,342])for(const radius of [13,16.5,19])for(let take=0;take<3;take++){
  const position=t=>cartPose(t,m,take,radius);
  const hit=position(.57);
  assert.ok(Math.abs(hit.x+32.2+radius*.84-m)<1e-8);
  assert.ok(Math.abs(hit.y)<1e-8&&Math.abs(hit.yaw)<1e-8);
  const incoming=hit.x-position(.57-1e-6).x,exit=position(.57+1e-6).x-hit.x;
  assert.ok(incoming>0&&Math.abs(exit/incoming-1)<.0001);
  let prev=0;
  for(let i=155;i<=740;i++){
   const q=position(i/1000);
   assert.ok(q.distance>=prev&&Number.isFinite(q.yaw));
   prev=q.distance;
  }
 }
});

test('all check and escape squads fit their buffers on both sides and preserve the king',async()=>{
 const {signalFrame}=await import('../games/janggi/capture-motion.mjs');
 const {sample}=await import('../games/janggi/capture-preview.mjs');
 const {janggiRules}=await import('../games/janggi/worker-rules.mjs');
 const {batchCapacity}=await import('../games/janggi/capture-3d.mjs');
 const bead=(i,key)=>[26+i%9*38,26+Math.floor(i/9)*38,0,16,'KAEHRCPkaehrcp'.indexOf(key),0,1,0];
 for(const side of ['c','h'])for(const id of [7,8,9])for(let take=0;take<3;take++){
  const {s,motion,move}=sample(janggiRules,side,id,take);
  const pose={motion,moving:bead(move.t,motion.stone),items:s.b.flatMap((cell,k)=>cell&&k!==move.t?[bead(k,cell)]:[])};
  const cue=motion.film.cues[0];
  const before=JSON.stringify(pose);
  for(let i=0;i<=100;i++){
   const count={};
   const check=(shape,numbers)=>{
    if(!numbers.every(Number.isFinite))assert.fail('non-finite '+shape);
    count[shape]=1+(count[shape]||0);
   };
   const scene={put(shape,p,c){check(shape,[...p.p,...p.x,...p.y,...p.z,c])},puff(p,w,h,c,a){check('cloud',[...p,w,h,c,a])}};
   const frame=signalFrame(scene,pose,cue,i*.01);
   assert.ok([frame.camera.x,frame.camera.y,frame.camera.zoom].every(Number.isFinite));
   if(cue!=='mate'){
    const owner=(cue==='escape')===(side==='c')?0:7;
    assert.ok(frame.items.some(p=>p[4]===owner&&p[3]===16));
   }
   for(const [name,n] of Object.entries(count)){
    assert.ok(n<=batchCapacity(name),cue+' '+take+' '+i+' '+name+' '+n);
   }
  }
  assert.equal(JSON.stringify(pose),before);
 }
});

test('clip audio is rendered away from input, aligned when late and cancelled on stop',async()=>{
 const {createTableSound,battleTrack}=await import('../games/janggi/impacts.mjs');
 const {timing}=await import('../games/janggi/cinema-time.mjs');
 const before=globalThis.Worker,workers=[],starts=[];
 class TestWorker{
  constructor(url,{name}){assert.match(url.pathname,/foley-worker/);assert.equal(name,'janggi-foley');workers.push(this)}
  postMessage(msg){this.msg=msg}
  terminate(){this.terminated=true}
 }
 const tables=createTableSound();
 const node=()=>({connect(){},disconnect(){},stop(){},playbackRate:{},frequency:{},gain:{
  setValueAtTime(){},exponentialRampToValueAtTime(){}
 },start(...args){starts.push(args)}});
 const audio={currentTime:30,state:'running',createBufferSource:node,createGain:node,createBiquadFilter:node,
  createBuffer(ch,n,r){return {duration:n/r,copyToChannel(){}}}};
 const film={type:'C',target:'P',take:0,reaction:0,shot:true,cues:[],calls:[],...timing('C',410,true,[],'normal')};
 const play=()=>tables.play(audio,{}, {duration:.81},{event:'place',film,material:'oak',stone:'C',capture:true,delay:film.contact/1000});
 try{
  globalThis.Worker=TestWorker;
  assert.ok(play());
  const first=workers[0],samples=battleTrack(first.msg.film,first.msg.material);
  assert.equal(starts.length,3);
  assert.deepEqual(starts[0],[30,0]);
  const lead=battleTrack(film,'oak',24000,'intro'),body=battleTrack(film,'oak',24000,'body');
  assert.equal(lead.length,11280);
  assert.ok(lead.some(x=>Math.abs(x)>.01)&&body.slice(0,lead.length).every(x=>x===0));
  audio.currentTime+=.097;
  first.onmessage({data:samples});
  assert.ok(first.terminated);
  assert.equal(starts.length,4);
  assert.ok(Math.abs(starts[3][1]-.097)<1e-6);
  play();
  const late=workers[1].onmessage;
  tables.stop();
  assert.equal(tables.size,0);assert.ok(workers[1].terminated);
  const count=starts.length;
  late({data:samples});
  assert.equal(starts.length,count);
  play();
  workers[2].onerror({preventDefault(){}});
  assert.ok(workers[2].terminated);assert.equal(starts.length,count+4);
  tables.stop();assert.equal(tables.size,0);
 }finally{if(before)globalThis.Worker=before;else delete globalThis.Worker}
});
