// Used only if a device cannot start either kind of background worker.
// Keep the same legal moves, level budgets and evaluator. Yield between nodes
// so the player can use the board controls or exit during a long search.
import { searchProfile } from './strength.mjs?v=20270102-jg28';
import { searchRules as rules } from './search-rules.mjs?v=20270101-jg26';
import {pickByGrade} from './training.mjs?v=20270102-jg28';
import { openingCounts,warmOpeningBook } from './opening-book.mjs?v=20261115-janggi-book1';
import { JG_PLY_LIMIT } from './worker-rules.mjs?v=20261128-janggi-one-side1';

const MATE=100000,END=Symbol('budget');
const values={R:1300,C:700,H:500,E:300,A:300,P:200,K:0};
const value=p=>values[p?.toUpperCase()]||0;
const pause=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0));

export async function slicedSearch(state,level,limit,current=()=>true,grade){
 const cfg=searchProfile(level,grade);
 if(!cfg)throw Error('unknown level');
 const start=performance.now(),end=start+Math.min(cfg.budgetMs,limit??cfg.budgetMs);
 let slice=start+5,nodes=0;
 const init=rules.status(state);
 if(init.over)return null;
 if(!init.moves.length)return {pass:1};
 if(cfg.openingMargin&&state.n<16)void warmOpeningBook();

 function order(s,moves){
  return moves.map(m=>({m,p:value(s.b[m.t])*20-value(s.b[m.f])}))
   .sort((a,b)=>b.p-a.p).map(x=>x.m);
 }
 function* score(s,d,a,b,ply){
  if(++nodes>cfg.nodes)throw END;
  if(!(nodes&15)){
   const now=performance.now();
   if(now>=end)throw END;
   if(now>=slice)yield;
  }
  if(rules.pointsDue(s)){
   const status=rules.status(s);
   if(status.over)return status.result==='draw'?0:status.result===s.t?MATE-ply:ply-MATE;
  }
  if(rules.isDraw(s))return 0;
  const check=rules.isCheck(s),quiet=d<=0&&!check;
  let list=quiet?null:rules.moves(s);
  if(check&&!list.length)return ply-MATE;
  if(!check&&(s.passes===1||s.n===JG_PLY_LIMIT-1)){
   const outcome=rules.status(rules.apply(s,{pass:1}));
   if(outcome.result===s.t)return MATE-ply-1;
  }
  if(quiet){
   const stand=rules.evaluate(s);
   if(stand>=b)return stand;
   a=Math.max(a,stand);
   if(d<=-cfg.quiescence||cfg.materialFirst)return a;
   list=rules.captures(s);
  }
  if(d<=-cfg.quiescence-2)return rules.evaluate(s);
  if(!quiet&&!list.length)list=[{pass:1}];
  for(const m of order(s,list)){
   const v=-(yield* score(rules.apply(s,m),d-1,-b,-a,ply+1));
   if(v>=b)return v;
   a=Math.max(a,v);
  }
  return a;
 }

 let orderNow=order(state,init.moves),complete=[],partial=[];
 if(!init.check&&(state.passes===1||state.n===JG_PLY_LIMIT-1))orderNow.unshift({pass:1});
 function* search(){
  for(let depth=1;depth<=cfg.maxDepth;depth++){
   partial=[];
   for(const candidate of orderNow){
    const threshold=partial[0]?.v??-Infinity;
    const bound=threshold-cfg.moveMargin-1;
    const v=-(yield* score(rules.apply(state,candidate),depth-1,-Infinity,-bound,1));
    partial.push({m:candidate,v});partial.sort((x,y)=>y.v-x.v);
   }
   complete=partial;
   if(complete[0].v>=MATE-20)break;
   orderNow=complete.map(x=>x.m);
  }
 }
 const reader=search();
 try{
  while(current()){
   if(reader.next().done)break;
   await pause();
   slice=performance.now()+5;
   if(slice-5>=end)break;
  }
 }catch(error){if(error!==END)throw error}
 if(!current())throw Error('취소된 장기 대국');
 const leaders=complete.length?complete:partial;
 if(!leaders.length)throw Error('장기 수읽기 시간 초과');
 const best=leaders[0].v;
 if(Math.abs(best)>=MATE-400||!cfg.moveMargin)return leaders[0].m;
 const candidates=leaders.filter(x=>best-x.v<=cfg.moveMargin).map(x=>x.m);
 return pickByGrade(state,candidates,cfg.openingMargin?openingCounts(state):null,level,grade);
}
