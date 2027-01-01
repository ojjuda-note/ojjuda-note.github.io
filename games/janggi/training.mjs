// Local frequency prior for very early positions. No engines, evaluation
// code or player records are loaded from the network. See training-data.mjs.
import {normalizeGrade} from './strength.mjs?v=20270102-jg28';
import {bookKey,pickOpeningMove} from './opening-book.mjs?v=20261115-janggi-book1';
import {preferences} from './training-data.mjs?v=20270102-jg28';

const affinity=(a,b)=>.25+.75*Math.max(0,1-Math.abs(a-b)/6);
const moveId=m=>m.f*90+m.t;

// Only consider moves already admitted to the same score band by this
// search. Existing moves keep at least 80% of their previous probability.
// One random draw as in the original opening picker, none for forced moves.
export function gradeWeights(state,moves,counts,level,grade){
 if(state.n>=6||state.passes||moves.length<2||!Array.isArray(state.b))return null;
 const g=normalizeGrade(level,grade);
 if(!g)return null;
 const row=preferences[bookKey(state)];
 if(!row)return null;
 const fav=moves.map(m=>{
  const samples=row[moveId(m)];
  if(!samples)return 0;
  let total=0;
  for(let j=0;j<samples.length;j+=2){
   const group=samples[j];
   // Skill Level 0..20; the second engine is conditioned on its three
   // opponent pools. Unrated source games have the same weight everywhere.
   const w=group<=20?affinity(g-1,group):
     group<=23?.5*affinity(g-1,(group-21)*7):.25;
   total+=w*samples[j+1];
  }
  return total;
 });
 const sum=fav.reduce((a,b)=>a+b,0);
 if(sum<2)return null;
 const lambda=(.085+.115*(g-1)/20)*sum/(sum+4);
 const prior=moves.map(m=>Math.sqrt(counts?.[moveId(m)]||0));
 const mass=prior.reduce((a,b)=>a+b,0);
 return prior.map((p,i)=>(1-lambda)*(mass?p/mass:1/moves.length)+lambda*fav[i]/sum);
}
export function pickByGrade(state,moves,counts,level,grade,random=Math.random){
 const p=gradeWeights(state,moves,counts,level,grade);
 if(!p)return pickOpeningMove(moves,counts,random);
 let ticket=random();
 for(let i=0;i<p.length;i++){
  ticket-=p[i];
  if(ticket<0)return moves[i];
 }
 return moves[moves.length-1];
}
