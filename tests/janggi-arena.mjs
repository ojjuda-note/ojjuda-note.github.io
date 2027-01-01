// Run from repo root: node tests/janggi-arena.mjs <staged Pages root> <results folder> [lanes] [games] [presets|grades]
// The production module worker selects every move. Only the browser/engine transport
// is adapted for Node, as in janggi-engine-smoke.cjs. No search overrides.
import {fork} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,existsSync,mkdirSync,renameSync,appendFileSync} from 'node:fs';
import {availableParallelism,setPriority,constants} from 'node:os';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createJanggiStart,janggiRules as rules} from '../games/janggi/worker-rules.mjs';
import {JANGGI_LEVELS,gradeLevel,MAX_GRADE,searchProfile} from '../games/janggi/strength.mjs';
import {BOOK_FILE} from '../games/janggi/opening-book.mjs';
const [assets,output,parallel='4',count='1000',mode='presets',game]=process.argv.slice(2);
if(!assets||!output)throw Error('Specify staged Pages root and output directory.');
const root=resolve(assets,'games/janggi'), dir=resolve(output);
const engineDir=join(root,'fairy-4d4b393-9991472750de');
const layouts=['eheh','ehhe','heeh','hehe'],levels=Object.keys(JANGGI_LEVELS);
const pairs=MAX_GRADE-1;
const file=i=>join(dir,String(i).padStart(5,'0')+'.json');
const plan=i=>{
 if(mode==='grades'){
  const pair=i>>1,index=Math.floor(pair/pairs)%16,low=pair%pairs+1;
  const grade={c:low+(i%2),h:low+1-i%2};
  return {i,grade,c:gradeLevel(grade.c),h:gradeLevel(grade.h),layout:{c:layouts[index%4],h:layouts[Math.floor(index/4)]}};
 }
 const pair=i>>1,lower=pair%5,index=Math.floor(pair/5)%16;
 return {i,c:levels[lower+(i%2)],h:levels[lower+1-(i%2)],
  layout:{c:layouts[index%4],h:layouts[Math.floor(index/4)]}};
};
if(game===undefined){
 assert.ok(['presets','grades'].includes(mode));
 assert.ok(Number.isSafeInteger(+count)&&+count>0&&+count%(mode==='grades'?2*pairs:10)===0);
 assert.ok(Number.isSafeInteger(+parallel)&&+parallel>0);
 mkdirSync(dir,{recursive:true});
 const digests={};
 const source=fileURLToPath(new URL('../games/janggi/',import.meta.url));
 for(const f of ['master-worker.mjs','strength.mjs','search-rules.mjs','master-ai.mjs','worker-rules.mjs','opening-book.mjs','neural-player.mjs','training.mjs','training-data.mjs'].map(x=>join(source,x)).concat(
  join(root,BOOK_FILE),...['stockfish.js','stockfish.wasm','janggi-9991472750de.nnue'].map(x=>join(engineDir,x)))){
  digests[basename(f)]=createHash('sha256').update(readFileSync(f)).digest('hex');
 }
 const meta=join(dir,'manifest.json');
 const grades=mode==='grades'?Array.from({length:MAX_GRADE},(_,i)=>{
  const level=gradeLevel(i+1);
  return {level,grade:i+1,maximum:searchProfile(level,i+1,()=>0),minimum:searchProfile(level,i+1,()=>.999999)};
 }):null;
 const manifest={total:+count,mode,levels:JANGGI_LEVELS,grades,digests};
 if(existsSync(meta))assert.deepEqual(JSON.parse(readFileSync(meta)),manifest,'Source or budgets changed. Use a separate results directory.');
 else writeFileSync(meta,JSON.stringify(manifest,null,2));
 const queue=Array.from({length:+count},(_,i)=>i).filter(i=>!existsSync(file(i)));
 let done=+count-queue.length,stop=false;
 console.log(new Date().toISOString(),done,'finished,',queue.length,'pending');
 async function lane(){
  while(queue.length&&!stop){
   const i=queue.shift();
   const child=fork(fileURLToPath(import.meta.url),[assets,output,parallel,count,mode,String(i)],{stdio:['ignore','ignore','inherit','ipc']});
   const status=await new Promise(resolve=>child.once('exit',resolve));
   if(status!==0||!existsSync(file(i))){
    console.error('Interrupted game',i,status);stop=true;process.exitCode=1;return;
   }
   done++;
   if(done%10===0)console.log(new Date().toISOString(),done,'of',count);
  }
 }
 await Promise.all(Array.from({length:Math.min(availableParallelism(),+parallel)},lane));
}else{
 try{setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
 const match=plan(Number(game)),moves=[],start=Date.now();
 const log=file(match.i)+'.partial';
 writeFileSync(log,JSON.stringify(match)+'\n');
 const require=createRequire(import.meta.url);
 let lastInfo;
 globalThis.location=new URL('https://ojjuda.kr');
 globalThis.fetch=async url=>{
  assert.equal(basename(url.pathname),BOOK_FILE);
  return {ok:true,json:async()=>JSON.parse(readFileSync(join(root,BOOK_FILE)))};
 };
 globalThis.Worker=class {
  constructor(url){
   assert.equal(basename(url),'engine-worker.js');
   this.ready=require(join(engineDir,'stockfish.js'))({wasmBinary:readFileSync(join(engineDir,'stockfish.wasm'))}).then(engine=>{
    engine.addMessageListener(data=>{
     if(this.closed)return;
     const metric=/^info depth (\d+).*?\bnodes (\d+)/.exec(data);
     if(metric)lastInfo={depth:+metric[1],nodes:+metric[2]};
     this.onmessage({data});
    });
    return engine;
   });
  }
  postMessage(message){
   this.ready.then(engine=>{
    if(this.closed)return;
    if(typeof message==='string')return engine.postMessage(message);
    assert.equal(message.type,'load-nnue');
    engine.FS.writeFile('/janggi.nnue',readFileSync(join(engineDir,basename(message.url))));
    setImmediate(()=>this.onmessage({data:'nnue-ready'}));
   }).catch(error=>{console.error(error);process.exit(1)});
  }
  terminate(){this.closed=true}
 };
 // Separate worker and hash tables for Cho and Han, re-created for each game.
 let reply;
 globalThis.self={postMessage:data=>{reply=data}};
 const think={};
 for(const side of ['c','h']){
  await import('../games/janggi/master-worker.mjs?seat='+side);
  think[side]=self.onmessage;
 }
 let state=createJanggiStart(match.layout);
 const history=[];
 for(;;){
  const st=rules.status(state);
  if(st.over){
   assert.ok(state.n<=200);
   const record={...match,started:new Date(start).toISOString(),ms:Date.now()-start,n:state.n,result:st.result,reason:st.reason,points:st.points,moves};
   writeFileSync(log,JSON.stringify(record));
   renameSync(log,file(match.i));process.exit(0);
  }
  const level=match[state.t],requestId=state.n;
  lastInfo=reply=null;
  const recent=history.slice(-24).filter(s=>s.t!==state.t).map(s=>s.b.map(p=>p||'.').join(''));
  const before=performance.now();
  await think[state.t]({data:{requestId,state:structuredClone(state),level,grade:match.grade?.[state.t],recent}});
  const ms=Math.round(performance.now()-before);
  assert.equal(reply?.requestId,requestId);
  assert.ok(!reply.error,reply.error);
  const {move,engine}=reply;
  const {depth,nodes}=engine==='nnue'?lastInfo||{}:reply;
  assert.ok(move && (move.pass?!st.check:st.moves.some(m=>m.f===move.f&&m.t===move.t)) && state.n<200,'Illegal move in '+game+' at '+state.n);
  const entry={...move,engine,depth,nodes,ms};
  moves.push(entry);appendFileSync(log,JSON.stringify(entry)+'\n');
  history.push(state);
  state=rules.apply(state,move);
 }
}
