// The external engine communicates only through UCI. Ojjuda supplies the
// permitted root moves and handles its own bikjang, shuttle and points rules.
import {MAX_GRADE} from './strength.mjs?v=20270102-jg28';
import {pickByGrade} from './training.mjs?v=20270102-jg28';
import { openingCounts } from './opening-book.mjs?v=20261115-janggi-book1';

import { JG_PLY_LIMIT, jgBothHaveAttackers } from './worker-rules.mjs?v=20261128-janggi-one-side1';

const ENGINE='/games/janggi/fairy-4d4b393-9991472750de/';
const NETWORK='janggi-9991472750de.nnue';
const limits={pro:12000,master:40000,grandmaster:120000};
const square=i=>'abcdefghi'[i%9]+(10-Math.floor(i/9));
const notation=move=>square(move.f)+square(move.t);
const fenPiece={H:'N',h:'n',E:'B',e:'b'};

function facingKings(board){
 const cho=board.indexOf('K'),han=board.indexOf('k');
 if(cho<0||han<0||cho%9!==han%9)return false;
 for(let i=Math.min(cho,han)+9;i<Math.max(cho,han);i+=9)if(board[i])return false;
 return true;
}

export function positionFen(state){
 const ranks=[];
 for(let i=0;i<90;i+=9){
  const rank=state.b.slice(i,i+9).map(p=>fenPiece[p]||p||'.').join('');
  ranks.push(rank.replace(/\.+/g,spaces=>String(spaces.length)));
 }
 return ranks.join('/')+' '+(state.t==='c'?'w':'b')+' - - 0 '+(1+Math.floor(state.n/2));
}

export function createNeuralPlayer(makeWorker=url=>new Worker(url)){
 let worker,ready=false,loading,pending,bootTimer,failedAt=-Infinity;
 function close(){
  clearTimeout(bootTimer);
  worker?.terminate();worker=null;ready=false;
  loading?.(false);loading=null;
  if(pending){clearTimeout(pending.timer);pending.resolve(null);pending=null}
  failedAt=Date.now();
 }
 function start(){
  if(ready)return Promise.resolve(true);
  if(worker||Date.now()-failedAt<30000)return Promise.resolve(false);
  return new Promise(resolve=>{
   try{
    loading=resolve;worker=makeWorker(ENGINE+'engine-worker.js');
    bootTimer=setTimeout(close,45000);
    const instance=worker;
    worker.onerror=()=>{if(worker===instance)close()};
    worker.onmessage=({data})=>{
     if(worker!==instance||typeof data!=='string')return;
     if(data==='uciok'){
      worker.postMessage('setoption name UCI_Variant value janggi');
      worker.postMessage({type:'load-nnue',url:ENGINE+NETWORK});
     }else if(data==='nnue-ready'){
      worker.postMessage('setoption name EvalFile value /janggi.nnue');
      worker.postMessage('setoption name Use NNUE value true');
      worker.postMessage('isready');
     }else if(data==='readyok'){
      clearTimeout(bootTimer);ready=true;loading?.(true);loading=null;
     }else if(data==='nnue-failed'||/^info string ERROR/i.test(data)){
      close();
     }else if(pending){
      if(/^info string NNUE evaluation/i.test(data))pending.usedNetwork=true;
      const pv=data.match(/^info depth (\d+).*? multipv (\d+) score (cp|mate) (-?\d+) .*?\bpv (\S+)/);
      if(pv){
       const rank=Number(pv[2]);
       if(/\b(?:upperbound|lowerbound)\b/.test(data) || pv[3]==='mate')pending.lines.delete(rank);
       else {
        pending.lines.set(rank,{depth:Number(pv[1]),score:Number(pv[4]),move:pv[5]});
       }
      }
      if(data.startsWith('bestmove ')){
       const job=pending;pending=null;clearTimeout(job.timer);
       const best=data.split(/\s+/)[1],first=job.lines.get(1);
       let choice=job.legal.get(best);
       if(job.opening&&first?.move===best){
        const near=[...job.lines.values()].filter(line=>line.depth===first.depth&&Math.abs(first.score-line.score)<=6&&job.legal.has(line.move));
        if(near.length)choice=pickByGrade(job.state,near.map(line=>job.legal.get(line.move)),
         job.counts??openingCounts(job.state),job.level,job.grade);
       }
       if(choice&&job.avoid?.has(choice.f*90+choice.t)&&first?.move===best&&Math.abs(first.score)<99000){
        const margin=Math.min(job.strongest?12:48,job.avoid.get(choice.f*90+choice.t));
        for(const line of [...job.lines.values()].sort((a,b)=>b.score-a.score)){
         const other=job.legal.get(line.move);
         if(!other||line.depth!==first.depth||first.score-line.score>margin||job.avoid.has(other.f*90+other.t))continue;
         choice=other;break;
        }
       }
       job.resolve(job.usedNetwork?choice??null:null);
      }
     }
    };
    worker.postMessage('uci');
   }catch{close()}
  });
 }
 async function choose(state,level,rules,budgetMs,avoid=null,nodeLimit=limits[level],grade,rootMoves){
  if(!nodeLimit||state.passes||state.n>=JG_PLY_LIMIT-10||facingKings(state.b)||
    Object.values(state.bikjangKeys||{}).some(count=>count>=2)||
    Object.values(state.shuttle||{}).some(last=>last?.run>=3))return null;
  // Either side can lose its last attacking piece on the next move. Let the local
  // search settle that capture under Ojjuda's point rules.
  if(!jgBothHaveAttackers(state.b,2))return null;
  const strongest=level==='grandmaster'&&grade===MAX_GRADE;
  const started=Date.now();
  if(!ready){
   let timer;
   try{await Promise.race([start(),new Promise(resolve=>{timer=setTimeout(resolve,350)})])}
   finally{clearTimeout(timer)}
  }
  if(!ready||pending)return null;
  const legal=new Map((rootMoves||rules.moves(state)).map(move=>[notation(move),move]));
  if(!legal.size||rules.isDraw(state))return null;
  // Request alternate lines only at a real risk of cycling. Keep the same
  // node and time limits. Never exchange a mate, a forced defence or a
  // clearly stronger best move for variety.
  const risk=avoid?.size&&[...legal.values()].some(m=>avoid.has(m.f*90+m.t));
  if(strongest)budgetMs=Math.max(60,budgetMs-(Date.now()-started));
  const counts=strongest?null:openingCounts(state);
  const opening=!strongest&&(state.n<10||!!counts);
  const selected=await new Promise(resolve=>{
   pending={legal,state,level,grade,counts,avoid:risk?avoid:null,lines:new Map(),opening,strongest,usedNetwork:false,resolve,timer:setTimeout(close,budgetMs+350)};
   try{
    worker.postMessage('setoption name MultiPV value '+(strongest?(risk?2:1):opening||risk?3:1));
    worker.postMessage('position fen '+positionFen(state));
    worker.postMessage('go nodes '+nodeLimit+' movetime '+budgetMs+' searchmoves '+[...legal.keys()].join(' '));
   }catch{close()}
  });
  return selected&&!facingKings(rules.apply(state,selected).b)?selected:null;
 }
 return {choose,start};
}
