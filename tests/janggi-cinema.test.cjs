const test=require('node:test'),assert=require('node:assert/strict');
const load=async()=>({
 ...await import('../games/janggi/worker-rules.mjs'),
 ...await import('../games/janggi/miniatures.mjs'),
 ...await import('../games/janggi/capture-preview.mjs'),
 ...await import('../games/janggi/capture-motion.mjs'),
 ...await import('../games/janggi/impacts.mjs')
});

test('both visual programs link ahead of playback, transfer ownership once and cancel cleanly',async()=>{
 const {primeStage}=await import('../games/janggi/capture-3d.mjs');
 function hardware({parallel=true,fail=0}={}){
  const active=new Set(),linked=[],checks=[];
  let complete=false,id=0,fences=0;
  const gl={
   LINK_STATUS:1,TIMEOUT_EXPIRED:2,
   getExtension:()=>parallel?{COMPLETION_STATUS_KHR:9}:null,
   createProgram(){active.add(++id);return id},
   linkProgram(program){linked.push(program)},
   getProgramParameter(p,key){
    if(key===9)return complete;
    checks.push(p);
    return complete&&fail!==p;
   },
   deleteProgram(p){assert.ok(active.delete(p))},
   createShader(){return {}},shaderSource(){},compileShader(){},attachShader(){},deleteShader(){},flush(){},
   fenceSync(){fences++;return {}},deleteSync(){fences--},clientWaitSync(){return complete?0:2},
   isContextLost:()=>false
  };
  return {gl,active,linked,checks,fences:()=>fences,release(){complete=true}};
 }
 for(const parallel of [true,false]){
  const hw=hardware({parallel}),ticket=primeStage(hw.gl);
  assert.deepEqual(hw.linked,[1,2]);
  await new Promise(r=>setTimeout(r,45));
  assert.deepEqual(hw.checks,[],'must not block waiting for LINK_STATUS');
  hw.release();
  assert.equal(await ticket.ready,true);
  assert.deepEqual(hw.checks,[1,2]);
  assert.equal(ticket.take('scene'),1);
  assert.equal(ticket.take('scene'),undefined);
  ticket.dispose();ticket.dispose();
  assert.deepEqual([...hw.active],[1]); // The stage owns 1 and will delete it.
  hw.gl.deleteProgram(1);
  assert.equal(hw.fences(),0);
  const backup=hardware({parallel}),cancelled=primeStage(backup.gl,false);
  assert.deepEqual(backup.linked,[1],'no background army during a grade ceremony');
  cancelled.dispose();
  assert.equal(await cancelled.ready,false);
  assert.equal(backup.active.size,0);
  assert.equal(backup.fences(),0);
 }
 const broken=hardware({fail:2}),bad=primeStage(broken.gl);
 broken.release();
 assert.equal(await bad.ready,false);
 assert.equal(broken.active.size,0);
});

test('each seat has legal capture, check, escape and checkmate miniatures',async()=>{
 const {sample,examples,janggiRules:r}=await load();
 assert.equal(examples.length,10);
 for(const side of ['c','h']){
  for(let i=0;i<examples.length;i++){
   const {prior,s,motion,move,after}=sample(r,side,i);
   assert.equal(prior.t,side);
   assert.deepEqual(r.apply(prior,move),s);
   if(i<7){
    assert.ok(motion.cap);assert.equal(motion.film.type,'CRHEAPK'[i]);
    assert.ok(motion.film.contact>0&&motion.film.contact<motion.film.action);
   }
   if(i===7){assert.equal(after.check,true);assert.deepEqual(motion.film.cues,['check'])}
   if(i===8){assert.ok(r.status(prior).check);assert.ok(!after.check);assert.deepEqual(motion.film.cues,['escape'])}
   if(i===9){assert.equal(after.reason,'checkmate');assert.deepEqual(motion.film.cues,['mate'])}
  }
 }
});

test('the draw bag covers every shot and reaction without a repeated boundary',async()=>{
 const {variants,takeNext}=await load();
 for(const [k,choices] of Object.entries(variants)){
  const history={};let last=-1;
  for(let rounds=0;rounds<10;rounds++){
   const bag=new Set();
   for(let i=0;i<choices.length;i++){
    const take=takeNext(history,k,()=>rounds%2?.999:0);
    assert.notEqual(last,take);last=take;bag.add(take);
   }
   assert.equal(bag.size,choices.length);
  }
 }
});

test('all colour, shot and defence combinations generate finite 3D poses and bounded audio',async()=>{
 const {sample,examples,janggiRules:r,captureFrame,signalFrame,colors,battleTrack}=await load();
 const xy=i=>[26+i%9*38,26+Math.floor(i/9)*38];
 const bead=(i,key)=>[...xy(i),0,16.34,'KAEHRCPkaehrcp'.indexOf(key),0,1,0];
 const paints=new Set();
 const finite=(...a)=>{if(!a.every(Number.isFinite))assert.fail('non-finite pose '+a)};
 const scene={
  put(key,pose,color,metal=0,glow=0,alpha=1){
   finite(...pose.p,...pose.x,...pose.y,...pose.z,color,metal,glow,alpha);
   paints.add(color);
  },
  puff(pos,w,h,color,alpha,style=0,angle=0){finite(...pos,w,h,color,alpha,style,angle)},
  breaks:Array.from({length:24},(_,i)=>({id:'chip'+i,x:.57*Math.sin(i),y:.72*Math.cos(i)}))
 };
 let shots=0,signals=0,wide=0;
 for(const side of ['c','h'])for(let i=0;i<examples.length;i++)for(let take=0;take<3;take++){
  for(let def=0;def<(i<7?4:1);def++){
   const {s,motion,move}=sample(r,side,i,take,def);
   const pose={motion,items:s.b.flatMap((cell,k)=>cell&&k!==move.t?[bead(k,cell)]:[]),
    moving:bead(move.t,motion.stone),victim:motion.cap&&bead(move.t,motion.cap.p),
    from:xy(move.f),to:xy(move.t)};
   const f=motion.film;
   if(i===8){
    assert.ok(motion.cap&&!f.shot,'relieving capture stays at table scale');
    wide++;
   }
   if(f.shot){
    const before=JSON.stringify(pose);
    paints.clear();
    for(const t of [0,.126,.32,.406,.45,.52,.57,.66,.718,.85,.976]){
     const out=captureFrame(scene,pose,t,!!(def%2));
     finite(out.camera.x,out.camera.y,out.camera.z,out.camera.zoom,...out.items.flat());
    }
    assert.equal(JSON.stringify(pose),before);
    assert.ok(paints.has(colors.c)&&paints.has(colors.h),'missing team colour '+i+'/'+def);
    shots++;
   }
   for(const cue of f.cues){
    const out=signalFrame(scene,pose,cue,.45);
    assert.equal(out.title,{check:'장군',mate:'외통',escape:'멍군'}[cue]);signals++;
   }
   if(def===0){
    const pcm=battleTrack(f,'jade');
    assert.ok(pcm.every(v=>Number.isFinite(v)&&Math.abs(v)<.63));
    assert.ok(pcm.some(v=>Math.abs(v)>.08));
   }
  }
 }
 assert.equal(shots,168);assert.equal(wide,6);assert.equal(shots+wide,174);assert.equal(signals,18);
});

test('story cards describe a real recapture and prioritise a check escape',async()=>{
 const {story}=await load();
 const game={anim:{moves:[{f:47,t:40}],cap:{p:'r'},stone:'H'},s:{b:Array(21).fill('p')},
  hist:[{s:{b:{40:'R'}}},{last:{t:40}}],st:{}};
 const film={type:'H',take:1,reaction:0,cues:[]};
 assert.match(story(game,film),/전우의 복수/);
 film.cues.push('escape');assert.match(story(game,film),/궁성 구원/);
});
test('all 42 attacker-target pairings per side are isolated from real play, including forbidden previews',async()=>{
 const {sample,targets,janggiRules:r,captureFrame}=await load();
 const {duels}=await import('../games/janggi/duels.mjs');
 assert.equal(new Set(Object.values(duels)).size,42);
 const xy=i=>[26+i%9*38,26+Math.floor(i/9)*38];
 const bead=(i,key)=>[...xy(i),0,16.34,'KAEHRCPkaehrcp'.indexOf(key),0,1,0];
 const capacities={};let legal=0,fiction=0;
 for(const side of ['c','h'])for(let i=0;i<7;i++)for(const victim of targets){
  const key='CRHEAPK'[i]+victim;
  const imaginary=['CC','AA','KA'].includes(key);
  const game=imaginary?{status:()=>assert.fail('virtual fight called arbiter'),apply:()=>assert.fail('illegal application')}:r;
  const q=sample(game,side,i,0,0,victim);
  assert.equal(q.virtual,imaginary);
  assert.equal(q.motion.film.target,victim);
  assert.ok(q.motion.film.title.includes(duels[key]));
  if(imaginary)fiction++;
  else{
   assert.ok(r.status(q.prior).moves.some(m=>m.f===q.move.f&&m.t===q.move.t));
   assert.deepEqual(r.apply(q.prior,q.move),q.s);
   legal++;
  }
  const {motion,move}=q;
  const pose={motion,from:xy(move.f),to:xy(move.t),moving:bead(move.t,motion.stone),items:[],victim:bead(move.t,motion.cap.p)};
  const snapshots=new Set();
  for(let variant=0;variant<3;variant++)for(let response=0;response<4;response++){
   motion.film.take=variant;motion.film.reaction=response;
   let hash=0;
   for(const t of [.257,.38,.434,.492,.568,.59,.62,.674,.795]){
    const counts={};
    const observe=(shape,nums)=>{
     for(const x of nums){
      if(!Number.isFinite(x))assert.fail(key+' '+shape+' invalid transform');
      hash=Math.imul(hash,31)+Math.round(x*100)|0;
     }
     counts[shape]=(counts[shape]||0)+1;
     capacities[shape]=Math.max(capacities[shape]||0,counts[shape]);
    };
    const scene={
     put(name,m,color,metal=0,glow=0,alpha=1){observe(name,[...m.p,...m.x,...m.y,...m.z,color,metal,glow,alpha])},
     puff(p,w,h,c,a){observe('cloud',[...p,w,h,c,a])},breaks:[]
    };
    captureFrame(scene,pose,t,false);
   }
   snapshots.add(hash);
  }
  assert.equal(snapshots.size,12,key+' variations');
 }
 for(const [type,n] of Object.entries(capacities)){
  const max=type==='cloud'?320:type==='ball'?224:['box','shaft'].includes(type)?128:80;
  assert.ok(n<=max,type+' exhausted '+n+'/'+max);
 }
 assert.equal(legal,78);assert.equal(fiction,6);
});
test('capture, reaction, stagger and surrender keep time with sound and haptics at all speeds',async()=>{
 const {timing,poseAt,timeAt,frameAt}=await import('../games/janggi/cinema-time.mjs');
 for(const cue of ['hit','check','escape','mate','charge']){
  let previous=0;
  for(let tick=1;tick<=1000;tick++){
   const u=tick/1000,p=poseAt(cue,u);
   assert.ok(p>previous&&p<=1);
   assert.ok(Math.abs(timeAt(cue,p)-u)<.000004);
   previous=p;
  }
 }
 const shot=(pace,cues)=>({shot:true,cues,...timing('C',420,true,cues,pace)});
 let previous=0;
 for(const pace of ['quick','normal','slow']){
  const film=shot(pace,['escape','check']);
  assert.ok(film.total>previous);
  previous=film.total;
  for(const [when,pose] of [[film.launch,.312],[film.contact,.57]]){
   assert.ok(Math.abs(frameAt(film,when).pose-pose)<.00001);
  }
  assert.equal(frameAt(film,film.action+50).rest,true);
  assert.equal(frameAt(film,film.cueAt+7).cue,'escape');
  assert.equal(frameAt(film,film.cueAt+film.span+80).rest,true);
  assert.equal(frameAt(film,film.total-5).cue,'check');
  assert.equal(frameAt(film,film.total).rest,true);
  assert.equal(timing('R',421,false,['check'],pace).action,421);
 }
 const charge=timing('R',480,false,['charge'],'normal');
 assert.ok(charge.span>=12000&&charge.pause>=300);
 const read=(a,b)=>(timeAt('charge',b)-timeAt('charge',a))*charge.span;
 assert.ok(read(.368,.543)>2400);
 assert.ok(read(.775,.949)>1700);
 const cannon=shot('normal',[]);
 assert.ok(cannon.contact-cannon.launch>1540&&cannon.total-cannon.contact>=2400);
});

test('a real capture, parry and counter-check leave only the final outcome in both seats and replays',async()=>{
 const {janggiRules:rules,sequence,orders}=await load();
 const {replayCut}=await import('../games/janggi/capture-preview.mjs');
 const {reply}=await import('../games/janggi/royal-dialogue.mjs');
 const samples=[
  [{13:'k',48:'R',49:'r',76:'K',27:'p',62:'P'},48,49,true,'check'],
  [{13:'k',48:'R',49:'p',76:'K',27:'p',62:'P'},48,49,false,'check'],
  [{4:'k',22:'P',36:'R',44:'R',76:'K',27:'p',8:'p'},44,8,false,'mate']
 ];
 for(const side of ['c','h'])for(const [stones,from,to,inCheck,cue] of samples){
  const index=i=>side==='c'?+i:89-i;
  const b=Array(90).fill('');
  for(const [i,p] of Object.entries(stones)){
   b[index(i)]=side==='c'?p:p===p.toUpperCase()?p.toLowerCase():p.toUpperCase();
  }
  const prior={b,t:side,n:0,passes:0},before=rules.status(prior);
  const f=index(from),t=index(to);
  assert.equal(!!before.check,inCheck);
  const move=before.moves.find(m=>m.f===f&&m.t===t);
  assert.ok(move);
  const motion={duration:420,moves:[move],stone:b[f],cap:{p:b[t],sq:t},escaped:inCheck};
  const history={},after=rules.status(rules.apply(prior,move));
  const record=replayCut(rules,prior,move);
  assert.equal(record.index,cue==='mate'?9:7);
  for(const speed of ['quick','normal','slow']){
   const film=sequence(motion,after,history,speed);
   assert.deepEqual(Object.keys(history),[cue]);
   for(const cut of [film,record.shot(0,1,speed,'flat').film]){
    assert.equal(cut.shot,false);
    assert.deepEqual(cut.cues,[cue]);
    assert.deepEqual(orders(cut,b[f]).map(o=>o.cue),cue==='mate'?[]:['check']);
    assert.equal(reply(cut,side,'oak'),null);
    if(cue==='mate')assert.ok(cut.span>=1700&&cut.span<=3100);
   }
  }
 }
});

test('the four lanes meet outside the royal tile and the effect bag never repeats at its boundary',async()=>{
 const {encircle}=await import('../games/janggi/cinema-time.mjs');
 const {nextLanding}=await import('../games/janggi/landing.mjs');
 for(const take of [0,1,2]){
  const vectors=[];
  for(let i=0;i<4;i++){
   const start=encircle(0,i,take),stop=encircle(.72,i,take);
   assert.ok(start.radius>stop.radius&&stop.radius>=40);
   vectors.push([Math.cos(stop.angle),Math.sin(stop.angle)]);
  }
  for(let i=0;i<4;i++){
   const [x,y]=vectors[i],[u,v]=vectors[(i+1)%4];
   assert.ok(Math.abs(x*u+y*v)<1e-7);
   assert.ok(Math.abs(x*v-y*u-1)<1e-7);
  }
 }
 const history={};
 let previous;
 for(let k=0;k<40;k++){
  const bag=new Set();
  for(let i=0;i<6;i++){
   const {name,seed}=nextLanding(history,()=>.23);
   assert.notEqual(previous,name);assert.ok(Number.isFinite(seed));
   previous=name;bag.add(name);
  }
  assert.equal(bag.size,6);
 }
});

test('a relieving capture stays wide and a counter-check replaces the parry',async()=>{
 const {sample,janggiRules,signalFrame,sequence,orders}=await load();
 const {cueWindow,frameAt}=await import('../games/janggi/cinema-time.mjs');
 const {paint}=await import('../games/janggi/board-3d.mjs');
 const base={x:178,y:197,z:0,zoom:1,pitch:17*Math.PI/180,yaw:0,depth:0,mix:0};
 for(const side of ['c','h'])for(const pace of ['slow','normal','quick'])for(let take=0;take<3;take++){
  const {motion,after}=sample(janggiRules,side,8,take,0,'',pace);
  const {film}=motion;
  assert.ok(motion.cap,'escape example captures the attacking chariot');
  assert.equal(film.shot,false);
  assert.equal(film.action,550);
  assert.equal(film.span,{slow:1570,normal:1290,quick:1170}[pace]);
  assert.ok(film.total<=2300);
  let drawings=0;
  const pieces=[[178,64,0,18,7],[178,330,0,18,0],[140,330,0,14,1]];
  const pose={motion,items:pieces,moving:[178,216,0,16,side==='c'?4:11,0,1,0],
   from:[140,216],to:[178,216],victim:[178,216,0,16,11,0,1,0]};
  motion.endsAt=film.total;
  paint({draw(){drawings++},battle(){assert.fail('close-up on escape')}},pose,230,()=>{});
  assert.equal(drawings,1);
  const scene={put(){drawings++},puff(){}};
  for(let i=0;i<=35;i++){
   const frame=signalFrame(scene,pose,'escape',i/35);
   assert.deepEqual(frame.camera,base);
   assert.deepEqual(frame.items,[...pieces,pose.moving]);
  }
  assert.ok(drawings>20,'shield and deflected arrows retained');
  assert.ok(signalFrame(scene,pose,'check',.5).camera.zoom>2.5);
  const reply=sequence({...motion,duration:550},{...after,check:true},undefined,pace);
  assert.deepEqual(reply.cues,['check']);
  assert.equal(reply.shot,false);
  const counter=cueWindow(reply,0);
  assert.equal(counter.span,Math.round(Math.max(2290,2460/reply.rate)));
  assert.equal(counter.start,550+reply.pause);
  assert.equal(frameAt(reply,counter.start+1).cue,'check');
  const words=orders(reply,motion.stone);
  assert.equal(words.length,1);
  assert.equal(words[0].cue,'check');
  assert.ok(words[0].delay*1000>counter.start);
 }
});
