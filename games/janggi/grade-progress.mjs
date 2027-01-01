// Personal grades are separate from the six monthly leaderboard categories.
// The server owns member progression. Guests keep a small local preference;
// this module never grants an extra trial or submits a guest ranking.
import {gradeText,validGrade,MAX_GRADE} from './strength.mjs?v=20270102-jg28';

const initial=Object.freeze({grade:1,wins:0,losses:0,revision:0});
const key=owner=>'ojjuda:janggi:grade:v1:'+(owner||'guest');
export const changedGrade=(owner,event)=>event?.key===key(owner)&&typeof event.newValue==='string';
const memory=new Map(),pending=new Map(),queues=new Map();
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validResult=e=>e&&typeof e.id==='string'&&idPattern.test(e.id)&&Number.isFinite(e.at)&&validGrade(e.grade)&&['win','loss','draw'].includes(e.outcome);
const valid=p=>p&&validGrade(p.grade)&&Number.isInteger(p.revision)&&p.revision>=0&&
 [0,1,2].includes(p.wins)&&[0,1].includes(p.losses)&&!(p.wins&&p.losses);

function read(k){
 try{return JSON.parse(localStorage.getItem(k))}catch{return null}
}
function write(k,value){
 try{localStorage.setItem(k,JSON.stringify(value));return true}catch{return false}
}
function remember(owner,state){
 const k=key(owner);
 const p={grade:state.grade,wins:state.wins,losses:state.losses,revision:state.revision};
 memory.set(k,p);
 return write(k,p);
}

export function myGrade(owner){
 const k=key(owner),cached=read(k),local=memory.get(k);
 if(valid(cached)&&(!local||cached.revision>=local.revision))return cached;
 return local||initial;
}

// Grades are a single 1..21 scale across the 1급 → 1단 boundary.
// A single upset advances exactly one step, never a bonus grade per gap.
export const instantPromotion=(mine,opponent)=>validGrade(mine)&&validGrade(opponent)&&opponent-mine>=3;

// No clock, midnight or season boundary. A draw leaves both counters unchanged.
export function nextGrade(before,opponent,outcome){
 if(!valid(before)||!validGrade(opponent)||!['win','loss','draw'].includes(outcome))
  throw Error('급수 기록을 확인할 수 없어요.');
 let {grade,wins,losses,revision}=before;
 if(outcome==='win'){
  losses=0;
  if(opponent>=grade){
   wins++;
   if(instantPromotion(grade,opponent)||wins===3){grade=Math.min(MAX_GRADE,grade+1);wins=0}
  }
 }else if(outcome==='loss'){
  wins=0;
  if(++losses===2){grade=Math.max(1,grade-1);losses=0}
 }
 const progress={grade,wins,losses,revision:revision+1};
 const change=grade===before.grade?null:{from:before.grade,to:grade,revision:progress.revision};
 if(change&&outcome==='win'&&instantPromotion(before.grade,opponent))change.instant=true;
 return {progress,counted:true,change};
}

export function saveGuestGrade(grade,outcome){
 const record=nextGrade(myGrade(null),grade,outcome);
 return {...record,local:remember(null,record.progress)};
}

function outbox(owner){
 const prefix=key(owner)+':pending:';
 const records=new Map();
 // A different key per round lets two tabs safely enqueue at the same time.
 try{
  for(let i=0;i<localStorage.length;i++){
   const k=localStorage.key(i);
   if(!k?.startsWith(prefix))continue;
   const e=read(k);
   if(validResult(e)&&k===prefix+e.id)records.set(k,e);
  }
 }catch{}
 for(const [k,e] of pending)if(k.startsWith(prefix))records.set(k,e);
 return [...records].sort((a,b)=>a[1].at-b[1].at);
}
export function gradePending(owner){return !!owner&&outbox(owner).length>0}

function serialize(owner,task){
 const k=key(owner);
 const run=()=>globalThis.navigator?.locks?.request?
  navigator.locks.request(k,task):task();
 const result=(queues.get(k)||Promise.resolve()).then(run,run);
 queues.set(k,result);
 const clear=()=>{if(queues.get(k)===result)queues.delete(k)};
 result.then(clear,clear);
 return result;
}

async function transmit(send,owner,event){
 const rpc=event?'record_janggi_grade_result':'get_janggi_grade';
 const args={p_owner:owner};
 if(event)Object.assign(args,{p_round:event.id,p_grade:event.grade,p_outcome:event.outcome});
 let timer;
 try{
  const timeout=new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(Error('급수 저장 응답이 늦어지고 있어요.')),9000);
  });
  const {data,error}=await Promise.race([send(rpc,args),timeout]);
  if(error||!data?.ok||!valid(data.progress))throw error||Error('급수 기록을 다시 확인해 주세요.');
  remember(owner,data.progress);
  return data;
 }finally{clearTimeout(timer)}
}

async function flush(owner,send,current,id){
 let latest,receipt;
 for(const [k,e] of outbox(owner)){
  if(!current())throw Error('계정이 변경됐어요.');
  let result;
  try{result=await transmit(send,owner,e)}
  catch(error){
   // An older tab may finish a resumed game first. Its accepted result
   // wins. Never let a conflicting duplicate block every future game.
   if(error?.message!=='result_already_recorded'||!current())throw error;
   result={...await transmit(send,owner),counted:false,change:null};
  }
  pending.delete(k);
  try{localStorage.removeItem(k)}catch{}
  latest=result;
  if(e.id===id){receipt=result;break}
 }
 return id?receipt:latest;
}

// Synchronously persist an unacknowledged round before dispatch. A retry uses
// its original UUID. The RPC returns the current grade on repeated requests.
export function saveMemberGrade(owner,round,grade,outcome,send,current){
 if(!owner||!current())throw Error('계정이 변경됐어요.');
 const event={id:round,grade,outcome,at:Date.now()};
 if(!validResult(event))throw Error('대국 정보를 확인해 주세요.');
 const k=key(owner)+':pending:'+round;
 const existing=pending.get(k)||read(k);
 if(validResult(existing)){
  if(existing.grade!==grade||existing.outcome!==outcome)throw Error('이미 저장을 기다리는 대국이에요.');
  event.at=existing.at;
 }
 pending.set(k,event);
 write(k,event);
 return serialize(owner,async()=>{
  if(!current())throw Error('계정이 변경됐어요.');
  const response=await flush(owner,send,current,round);
  if(response)return response;
  // Another tab may already have drained this round.
  if(!current())throw Error('계정이 변경됐어요.');
  return transmit(send,owner,event);
 });
}

export function refreshGrade(owner,send,current){
 if(!owner)return Promise.resolve(myGrade(null));
 return serialize(owner,async()=>{
  if(!current())return null;
  const recent=await flush(owner,send,current);
  if(!current())return null;
  const reply=recent||await transmit(send,owner);
  return current()?reply.progress:null;
 });
}

export function gradeReceipt(record){
 const {progress:p,change}=record||{};
 if(!valid(p))return '';
 const name=gradeText(p.grade);
 if(change&&change.revision===p.revision&&change.to===p.grade){
  const title=change.to>change.from?change.instant?'즉시 승급':'승급':'강등';
  return title+' · '+gradeText(change.from)+' → '+name;
 }
 if(p.losses)return '내 급수 '+name+' · 1패 · 다음 판도 힘내요';
 if(p.grade===MAX_GRADE)return '내 급수 9단 · 최고 단계';
 return '내 급수 '+name+' · 승급까지 '+(3-p.wins)+'승';
}
