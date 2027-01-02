const test=require('node:test'),assert=require('node:assert/strict');
const load=async()=>({
 ...await import('../games/janggi/worker-rules.mjs'),
 ...await import('../games/janggi/capture-preview.mjs'),
 ...await import('../games/janggi/capture-motion.mjs'),
 ...await import('../games/janggi/encounter.mjs'),
 ...await import('../games/janggi/battle-scripts.mjs'),
 ...await import('../games/janggi/capture-3d.mjs'),
 ...await import('../games/janggi/miniatures.mjs'),
 ...await import('../games/janggi/last-charge.mjs'),
 ...await import('../games/janggi/grade-charge.mjs'),
 ...await import('../games/janggi/impacts.mjs')
});

const finishes=['oak','jade','plastic','classic','cyber'];
const xy=i=>[26+i%9*38,26+Math.floor(i/9)*38];
const bead=(i,key)=>[...xy(i),0,38*('APap'.includes(key)?.36:'Kk'.includes(key)?.49:.43),'KAEHRCPkaehrcp'.indexOf(key),0,1,0];
function frame({motion,s,move}){
 return {motion,items:s.b.flatMap((cell,k)=>cell&&k!==move.t?[bead(k,cell)]:[]),
  moving:bead(move.t,motion.stone),victim:motion.cap&&bead(move.t,motion.cap.p),
  from:xy(move.f),to:xy(move.t)};
}

function probe(capacity){
 const seen=new Set(),counters=Object.create(null);
 let flag=false;
 function check(key,value){
  if(!Number.isFinite(value))assert.fail('non-finite '+key);
  if((counters[key]=(counters[key]||0)+1)>capacity(key))assert.fail('overflow '+key);
 }
 return {
  seen,counters,white:()=>flag,
  clear(){for(const k in counters)counters[k]=0;seen.clear();flag=false},
  breaks:Array.from({length:32},(_,i)=>({id:'chip'+i,x:.57*Math.sin(i),y:.72*Math.cos(i)})),
  put(key,{p,x,y,z},c,m=0,g=0,a=1,s=-1,v=0){
   if(a<=0)return;
   check(key,p[0]+p[1]+p[2]+x[0]+x[1]+x[2]+y[0]+y[1]+y[2]+z[0]+z[1]+z[2]+c+m+g+a+s+v);
   if(key==='flag'&&s===-2)flag=true;
   seen.add(c);
  },
  puff(p,w,h,c,a,s=0,v=0){
   if(a>0)check('cloud',p[0]+p[1]+p[2]+w+h+c+a+s+v);
  }
 };
}

test('each 3D theater plays all 42 pairings without borrowing capacity or changing a position',async()=>{
 const {sample,targets,captureFrame,janggiRules:r,batchCapacity,colors,campaigns}=await load();
 const scene=probe(batchCapacity);
 let plays=0;
 for(const finish of finishes){
  const titles=new Set();
  for(let i=0;i<7;i++)for(const target of targets)for(let take=0;take<3;take++)for(let reaction=0;reaction<4;reaction++){
   const side=(take+reaction)%2?'c':'h';
   const cut=sample(r,side,i,take,reaction,target,'normal',finish);
   const pose=frame(cut),copy=JSON.stringify(pose);
   const names=campaigns[finish];
   if(names)assert.ok(names[pose.motion.film.type][take]&&names.reaction[reaction]);
   assert.equal(cut.virtual,['CC','AA','KA'].includes('CRHEAPK'[i]+target));
   assert.ok(cut.motion.film.title&&!/undefined/.test(cut.motion.film.title));
   if(!take&&!reaction)titles.add(cut.motion.film.title.split('·').at(-1).trim());
   for(const u of [.127,.238,.312,.39,.451,.519,.57,.652,.768,.967]){
    scene.clear();
    const shot=captureFrame(scene,pose,u,finish);
    assert.ok(Number.isFinite(shot.camera.zoom)&&shot.items.flat().every(Number.isFinite));
    if(u===.519&&finish!=='oak')assert.ok(scene.seen.has(colors.c)&&scene.seen.has(colors.h),finish+'/'+i+'/'+target);
   }
   assert.equal(JSON.stringify(pose),copy);plays++;
  }
  assert.equal(titles.size,42,finish);
 }
 assert.equal(plays,2520);
});

test('projectiles leave the muzzle tangent and reach the cap at every range and angle',async()=>{
 const {formation,shotPath}=await load();
 for(const finish of finishes.slice(1))for(const type of 'CHEAPK'){
  if(type==='P'&&finish!=='plastic'||type==='A'&&!['plastic','cyber'].includes(finish))continue;
  for(const take of [0,1,2])for(const range of [38,38*Math.SQRT2,114,342])for(const r of [13.68,16.34]){
   for(let j=0;j<(take===2?3:1);j++){
    const at=t=>shotPath(finish,type,take,range,r,t,j);
    const first=at(0),last=at(1),gun=formation(finish,type,range,r,first.release,take);
    assert.ok(first.x<range&&first.z>0);
    assert.ok(Math.abs(first.pitch-gun.aim)<1e-7);
    assert.ok(Math.abs(last.x-range)<1e-6&&Math.abs(last.y)<1e-6);
    assert.ok(Math.abs(last.z-(r*.49+1.22))<1e-6);
    for(let i=0;i<25;i++)assert.ok(at(first.release+(last.land-first.release)*i/25).z>0);
   }
  }
 }
});

test('the same wide defence, both kings, distinct retreat lines and white flags in each era',async()=>{
 const {sample,signalFrame,campaigns,janggiRules:r,batchCapacity,colors,lastCharge}=await load();
 const scene=probe(batchCapacity),lines=new Set();
 for(const finish of finishes)for(const take of [0,1,2])for(const side of ['c','h'])for(const i of [7,8,9]){
  const cut=sample(r,side,i,take,0,'','normal',finish);
  const pose=frame(cut),cue=cut.motion.film.cues.at(-1);
  if(finish!=='oak')assert.ok(campaigns[finish][cue][take]);
  for(let j=0;j<101;j++){
   scene.clear();
   const shot=signalFrame(scene,pose,cue,j/100,finish);
   assert.ok(Number.isFinite(shot.camera.zoom)&&shot.items.flat().every(Number.isFinite));
   if(i===8){
    assert.equal(shot.camera.zoom,1);assert.equal(shot.camera.yaw,0);
    assert.deepEqual(shot.items,[...pose.items,pose.moving]);
   }
   if(i===9){
    assert.equal(shot.title,'외통');
    assert.ok(!scene.white()&&!shot.speech&&!shot.camera.field);
    if(j===56)assert.ok(scene.seen.has(side==='c'?colors.c:colors.h));
    const king=pose.items.find(p=>p[4]===(side==='c'?7:0));
    scene.clear();
    const charge=lastCharge(scene,king,[king],j/100,take,finish);
    assert.equal(charge.title,'승급');
    if(j===58)lines.add(charge.speech);
    if(j===87){
     assert.ok(scene.white(),finish+' needs the surrender flag');
     assert.ok(scene.seen.has(side==='c'?colors.h:colors.c));
    }
   }
  }
 }
 assert.equal(lines.size,15);
});

test('battle props complement the original recording without clipping, including quick mate and escape',async()=>{
 const {sample,janggiRules:r,battleTrack,promotionFilm}=await load();
 const distinct=new Set();
 for(const finish of [...finishes,'flat'])for(let i=0;i<=10;i++){
  const film=i===10?promotionFilm('quick',2):sample(r,'h',i,2,3,'','quick',finish).motion.film;
  const pcm=battleTrack(film,finish,12000);
  let peak=0,energy=0;
  for(const value of pcm){peak=Math.max(peak,Math.abs(value));energy+=value*value}
  assert.ok(peak>.012&&peak<.63&&Number.isFinite(energy));
  if(i===10)distinct.add(energy);
 }
 assert.equal(distinct.size,6);
});

test('all fifteen kings act differently and put down the weapon before raising a flag',async()=>{
 const {reaction,reachOut,lines}=await import('../games/janggi/royal-retreat.mjs');
 const poses=new Set();
 for(const finish of finishes)for(let take=0;take<3;take++){
  const path=[];
  assert.ok(lines[finish][take]);
  for(let frame=0;frame<=480;frame++){
   const t=frame/480,act=reaction(t,finish,take);
   for(const v of Object.values(act)){
    assert.ok(Number.isFinite(v));
    if(t<.35||t>.75)assert.ok(Math.abs(v)<1e-9);
   }
   for(const blade of [false,true]){
    const elbow=[.74,blade?-6:6,4.29],hand=[4.47,blade?-6:6,4.28];
    reachOut(act,blade,elbow,hand);
    assert.ok(hand.concat(elbow).every(Number.isFinite));
    if(t>.79)assert.deepEqual(hand,[4.47,blade?-6:6,4.28]);
    if(frame%24===0)path.push(hand.map(n=>n.toFixed(2)).join('/'));
   }
  }
  poses.add(path.join(' '));
 }
 assert.equal(poses.size,15);
});

test('the three ink endings, named opponents and voice cues cover both sides',async()=>{
 const {campaigns,captionFor,sample,targets,janggiRules:r}=await load();
 const variants=campaigns.flat,labels=new Set();
 for(const key of [...'CRHEAPK','check','escape','mate'])assert.equal(new Set(variants[key]).size,3);
 for(const side of ['c','h']){
  for(let i=0;i<7;i++)for(const target of targets){
   const {motion}=sample(r,side,i,0,0,target,'normal','flat');
   const title=captionFor('flat',motion.film,motion.stone,motion.cap.p);
   assert.ok(title&&!/undefined/.test(title));
   assert.equal(motion.film.title,title);
   labels.add(title.split('·').at(-1).trim());
  }
  for(let i=7;i<10;i++)for(let take=0;take<3;take++){
   const {motion}=sample(r,side,i,take,0,'','normal','flat');
   assert.equal(motion.film.cues[0],['check','escape','mate'][i-7]);
   assert.equal(motion.film.calls[0],take);
  }
 }
 assert.equal(labels.size,42);
});
