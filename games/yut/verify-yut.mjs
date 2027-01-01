import * as g from './rules.mjs';
import assert from 'node:assert/strict';
let seed=71;
Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const rolls={},wins={},total=Number(process.argv[2]||10000);
let actions=0;
for(let i=0;i<total;i++){
 const pairs=i%5===0,n=pairs?4:i%10===1?8:2;
 let s=g.newGame(n,2,i%2?'easy':'island',2+i%3,[],null,{teamMode:pairs?'pairs':'individual',boardTheme:g.BOARD_THEMES[i%7]});
 for(let k=0;s.phase!=='won';k++){
  assert(k<3000);
  const a=g.computerAction(s);assert(a);
  const next=g.act(s,{...a,revision:s.revision,seat:g.activeSeat(s)});
  assert.equal(next.revision,s.revision+1);
  assert.equal(g.act(next,{...a,revision:s.revision}),next);
  if(a.type==='roll')rolls[next.steps]=(rolls[next.steps]||0)+1;
  s=next;actions++;
 }
 assert(s.pawns[s.winner].every(p=>g.position(p)===g.FINISH));
 const key=pairs?'pairs':n;wins[key]??=Array(s.pawns.length).fill(0);wins[key][s.winner]++;
}
console.log({total,actions,rolls,wins});
const {createThrow,sampleThrow}=await import('./toss.mjs');
for(let mask=0;mask<16;mask++)for(let i=1;i<=100;i++){
 const faces=Array.from({length:4},(_,j)=>mask>>j&1);
 const plan=createThrow(faces,i);
 const end=sampleThrow(plan,plan.totalMs);
 assert(end.every((r,j)=>r.settled&&r.face===faces[j]&&Math.abs(Math.cos(r.roll)-(faces[j]?1:-1))<1e-6));
}
console.log('1600 throw poses passed');
