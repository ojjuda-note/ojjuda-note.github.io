const {test}=require('node:test');
const assert=require('node:assert/strict');
const modules=async()=>({
 ...await import('../games/janggi/worker-rules.mjs'),
 ...await import('../games/janggi/rewind.mjs'),
 ...await import('../games/janggi/board-3d.mjs'),
 janggiRules:(await import('../supabase/functions/game-action/engines.mjs')).boards.janggi
});

test('a double recapture runs in reverse, restores each victim and ends at the exact agreed position',async()=>{
 const {janggiRules:rules,createJanggiStart,rewindPlan,trackAt}=await modules();
 const states=[{s:createJanggiStart({c:'eheh',h:'hehe'}),kind:'janggi',moves:[]}];
 for(const [f,t] of [[54,45],[27,36],[45,36],[0,36]]){
  const prev=states.at(-1),m=rules.find(prev.s,{f,t},true);
  assert.ok(m);
  states.push({s:rules.apply(prev.s,m),kind:'janggi',moves:prev.moves.concat({f,t})});
 }
 const snapshot=JSON.stringify(states);
 for(const pace of ['quick','normal','slow']){
  const {rewind,duration,initial,final}=rewindPlan(states[2],states[4],rules,pace);
  assert.deepEqual([initial,final],[4,2]);
  assert.deepEqual(rewind.map(m=>[m.f,m.t,m.before[m.t]]),[[0,36,'P'],[45,36,'p']]);
  assert.deepEqual(rewind[1].before,states[2].s.b);
  for(const [i,m] of rewind.entries()){
   const at=u=>trackAt(rewind,m.start+m.duration*u,duration);
   assert.deepEqual([at(0).i,at(0).travel,at(0).restore],[i,1,0]);
   assert.ok(at(.2).restore>0&&at(.2).restore<1);
   assert.ok(at(.57).height>.92);
   assert.ok(at(.999).travel<.001);
   assert.equal(at(.999).restore,1);
  }
  const end=trackAt(rewind,duration,duration);
  assert.equal(end.travel,0);assert.equal(end.signal,0);
 }
 assert.equal(JSON.stringify(states),snapshot);
 for(const key of ['watching','reviewArchive','over'])
  assert.equal(rewindPlan({...states[2],[key]:true},states[4],rules),null);
 assert.equal(rewindPlan({...states[2],kind:'chess'},states[4],rules),null);
 assert.equal(rewindPlan(states[4],states[4],rules),null);
 assert.equal(rewindPlan(states[0],states[4],rules),null);
 assert.equal(rewindPlan(states[2],{...states[3],s:states[4].s},rules),null);
 assert.equal(rewindPlan({...states[2],moves:[{pass:1},states[2].moves[1]]},states[3],rules),null);
});

test('passes rewind without inventing stones, the last frame is clean, and effects do not clip',async()=>{
 const {janggiRules:rules,createJanggiStart,rewindPlan,rewindSound,paint}=await modules();
 const s=createJanggiStart({c:'ehhe',h:'heeh'}),pass=rules.find(s,{pass:1},true);
 const game={kind:'janggi',s,moves:[]};
 const prior={kind:'janggi',s:rules.apply(s,pass),moves:[pass]};
 const clip=rewindPlan(game,prior,rules);
 assert.equal(clip.rewind.length,1);assert.equal(clip.rewind[0].pass,true);
 assert.deepEqual(clip.rewind[0].before,s.b);
 let draws=0,frames=0,caption;
 const items=[[26,26,0,16,4],[102,26,0,14,3]];
 const view={draw(live){assert.deepEqual(live,items);draws++},retrace(dt,{signal}){assert.ok(signal>.6);frames++}};
 const pose={motion:{...clip,endsAt:clip.duration},frames:[{rest:items}],items};
 assert.ok(paint(view,pose,250,x=>caption=x));
 assert.equal(paint(view,pose,clip.duration,x=>caption=x),false);
 assert.equal(caption,null);assert.equal(draws,2);assert.equal(frames,1);
 const sample={sampleRate:48000,getChannelData:()=>new Float32Array(8000).fill(1)};
 const {eventTrack}=await import('../games/janggi/grade-foley.mjs');
 const {duration}=await import('../games/janggi/grade-scene.mjs');
 for(const up of [true,false])for(const pace of ['slow','normal','quick']){
  const seconds=duration(up,pace)/1000,pcm=eventTrack(up,seconds);
  assert.equal(pcm.length,Math.ceil(seconds*24000));
  assert.ok(pcm.every(v=>Number.isFinite(v)&&Math.abs(v)<.78));assert.ok(pcm.some(v=>Math.abs(v)>.08));
 }
 clip.rewind[0].pass=false;
 const noise=rewindSound(clip,sample);
 assert.equal(Math.abs(noise[0]),0);assert.ok(Math.abs(noise.at(-1))<.001);
 assert.ok(noise.every(n=>Math.abs(n)<1));assert.ok(noise.some(n=>Math.abs(n)>.2));
});

test('helping hands meet at the same point for a sustained lift before marching',async()=>{
 const {liftPath}=await import('../games/janggi/honor-guard.mjs');
 const start=liftPath(.15),grip=liftPath(.365),rise=liftPath(.51),end=liftPath(.984);
 assert.equal(start.left.kneel,1);assert.ok(start.right.x>grip.right.x);
 assert.equal(grip.hold,1);assert.equal(rise.hold,1);
 assert.ok(rise.grasp[2]>grip.grasp[2]+2);
 assert.equal(end.left.kneel,0);assert.equal(end.hold,0);
 assert.ok(liftPath(.715).pat>.95);assert.ok(end.left.y>rise.left.y&&end.right.y>rise.right.y);
});
