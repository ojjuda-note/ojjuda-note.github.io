// Recovery for blocked/failed module workers. Use a separate entry point
// without the neural engine and its imports. No shared game/seat state.
import { analyzeJanggiMasterMove } from './master-ai.mjs?v=20270102-jg28';
import { searchProfile } from './strength.mjs?v=20270102-jg28';
import { searchRules } from './search-rules.mjs?v=20270101-jg26';
import { warmOpeningBook } from './opening-book.mjs?v=20261115-janggi-book1';

function handle(port){
 port.onmessage=({data:{state,level,budgetMs,grade}})=>{
  try{
   const profile=searchProfile(level,grade);
   if(profile?.openingMargin&&state.n<16)void warmOpeningBook();
   const analysis=analyzeJanggiMasterMove(state,searchRules,{level,grade,budgetMs,profile});
   port.postMessage({ok:true,value:analysis.move});
  }catch{port.postMessage({ok:false})}
 };
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
 if(typeof SharedWorkerGlobalScope!=='undefined'&&self instanceof SharedWorkerGlobalScope)
  self.onconnect=event=>handle(event.ports[0]);
 else handle(self);
}

export async function recoverMove(state,level,budgetMs,current=()=>true,grade){
 const canceled=()=>new Error('차례가 바뀌었어요.');
 if(!current())throw canceled();
 const preset=searchProfile(level,grade,()=>0);
 if(!preset)throw Error('알 수 없는 장기 난이도');
 const limit=Math.min(preset.budgetMs,budgetMs??preset.budgetMs);
 for(const shared of [false,true]){
  const Agent=shared?globalThis.SharedWorker:globalThis.Worker;
  if(typeof Agent!=='function')continue;
  let worker,port,timer,poll;
  try{
   const value=await new Promise((resolve,reject)=>{
    worker=new Agent(import.meta.url,{type:'module',name:'janggi-recovery'});
    port=shared?worker.port:worker;
    worker.onerror=event=>{event.preventDefault?.();reject(new Error('장기 보조 워커 시작 오류'))};
    port.onmessage=({data})=>data.ok?resolve(data.value):reject(new Error('장기 보조 워커 오류'));
    timer=setTimeout(()=>reject(new Error('장기 보조 워커 시간 초과')),limit+2000);
    poll=setInterval(()=>{if(!current())reject(canceled())},150);
    port.postMessage({state,level,budgetMs:limit,grade});
   });
   if(!current())throw canceled();
   return value;
  }catch{
   if(!current())throw canceled();
  }finally{
   clearTimeout(timer);clearInterval(poll);
   if(port)port.onmessage=null;
   if(worker)worker.onerror=null;
   if(shared)port?.close();else worker?.terminate();
  }
 }
 const {slicedSearch}=await import('./cooperative.mjs?v=20270102-jg28');
 return slicedSearch(state,level,limit,current,grade);
}
