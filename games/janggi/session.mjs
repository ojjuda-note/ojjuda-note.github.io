// One in-progress game per seat mode and account. Only the move list and
// settings are persisted. The state and undo stack are rebuilt by the arbiter.
import {createJanggiStart,janggiRules as rules,JG_PLY_LIMIT} from './worker-rules.mjs?v=20261128-janggi-one-side1';

import {normalizeGrade,baseGrade} from './strength.mjs?v=20270102-jg28';
export {MAX_GRADE,baseGrade,gradeLevel,gradeText,normalizeGrade} from './strength.mjs?v=20270102-jg28';
export {nextLanding,showLanding,clearLanding} from './landing.mjs?v=20270102-jg29';
export {rewindPlan,showRewind} from './rewind.mjs?v=20270102-jg29';
export {instantPromotion,myGrade,saveGuestGrade,saveMemberGrade,gradeReceipt,refreshGrade,gradePending,changedGrade} from './grade-progress.mjs?v=20270102-jg28';
const layouts=['eheh','ehhe','heeh','hehe'];
const slot=(owner,mode)=>'ojjuda:janggi:active:v1:'+(owner||'guest')+':'+mode;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const storage=owner=>owner?localStorage:
 (globalThis.OjjudaGuestAccess?.progressStorage?.()??globalThis.sessionStorage);

function read(owner,mode){
 if(!['local','ai'].includes(mode))return null;
 try{
  const raw=storage(owner).getItem(slot(owner,mode));
  if(!raw||raw.length>14000)return null;
  const r=JSON.parse(raw);
  if(r?.mode!==mode||r.owner!==owner||!Array.isArray(r.moves)||!r.moves.length||r.moves.length>=JG_PLY_LIMIT)return null;
  if(r.hints||!baseGrade(r.level)||!['c','h'].includes(r.me)||!layouts.includes(r.layout?.c)||!layouts.includes(r.layout?.h))return null;
  if(!uuid.test(r.id)||!['c','h'].every(k=>Number.isInteger(r.undoUsed?.[k])&&r.undoUsed[k]>=0&&r.undoUsed[k]<=3))return null;
  r.grade=mode==='ai'?normalizeGrade(r.level,r.grade):undefined;
  return r;
 }catch{return null}
}

export function list(owner){
 return ['ai','local'].flatMap(mode=>{
  const r=read(owner,mode);
  return r?[{mode,level:r.level,grade:r.grade,n:r.moves.length,id:r.id}]:[];
 });
}

export function save(game,owner){
 if(game.kind!=='janggi'||game.mode==='online'||game.watching||game.reviewArchive||game.owner!==owner)return false;
 const mode=game.mode;
 if(game.hints||!['ai','local'].includes(mode))return false;
 if(!game.over&&game.s===game.lastSavedPosition)return true;
 if(!game.checkpoint&&!game.moves.length)return false;
 try{
  const id=game.checkpoint??=game.streakRound?.id||crypto.randomUUID();
  if(game.over||!game.moves.length){
   if(read(owner,mode)?.id===id){
    storage(owner).removeItem(slot(owner,mode));
   }
   game.lastSavedPosition=null;
   return false;
  }
  const record={owner,id,mode,level:game.level,grade:mode==='ai'?normalizeGrade(game.level,game.grade):undefined,
   me:game.me,layout:{...game.layout},
   undoUsed:{...game.undoUsed},moves:game.moves.slice()};
  storage(owner).setItem(slot(owner,mode),JSON.stringify(record));
  game.lastSavedPosition=game.s;
  return true;
 }catch{return false}
}

export function resume(owner,mode,id){
 const r=read(owner,mode);
 if(!r||r.id!==id)return null;
 const hist=[],moves=[];
 let s=createJanggiStart(r.layout),last=null;
 for(const m of r.moves){
  const status=rules.status(s);
  if(status.over||!m)return null;
  const legal=m.pass===1?(!status.check?{pass:1}:null):status.moves.find(x=>x.f===m.f&&x.t===m.t);
  if(!legal)return null;
  hist.push({s,last,moves:moves.slice()});
  last=legal;
  moves.push(legal.pass?{pass:1}:{f:legal.f,t:legal.t});
  s=rules.apply(s,legal);
 }
 if(rules.status(s).over)return null;
 return {
  mode,level:r.level,grade:r.grade,me:r.me,layout:r.layout,
  checkpoint:id,s,last,hist,moves,undoUsed:{c:r.undoUsed.c,h:r.undoUsed.h}
 };
}
