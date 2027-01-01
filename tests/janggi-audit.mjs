// Independently replay every ply through the server-side board engine.
// Usage: node tests/janggi-audit.mjs <arena folder> [--partial]
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {boards} from '../supabase/functions/game-action/engines.mjs';
import {JANGGI_LEVELS,searchProfile,gradeLevel,gradeText,MAX_GRADE} from '../games/janggi/strength.mjs';
const dir=process.argv[2],partial=process.argv.includes('--partial');
const meta=JSON.parse(readFileSync(join(dir,'manifest.json')));
assert.deepEqual(meta.levels,JANGGI_LEVELS);
const grades=meta.mode==='grades';
const game=boards.janggi,levels=grades?Array.from({length:MAX_GRADE},(_,i)=>i+1):Object.keys(meta.levels),layouts=['eheh','ehhe','heeh','hehe'];
if(grades)assert.deepEqual(meta.grades,levels.map(grade=>{
 const level=gradeLevel(grade);
 return {level,grade,maximum:searchProfile(level,grade,()=>0),minimum:searchProfile(level,grade,()=>.999999)};
}));
const profile=key=>grades?searchProfile(gradeLevel(key),key,()=>0):meta.levels[key];
const stats=Object.fromEntries(levels.map(l=>[l,{search:[],nnue:[]}]));
const pairs=levels.slice(1).map((higher,i)=>({lower:levels[i],higher,cho:{wins:0,draws:0,losses:0},han:{wins:0,draws:0,losses:0}}));
const summary={games:0,plies:0,reasons:{},winners:{},layouts:{},maxPly:0,maxLatency:0,gamesAtLimit:0,voluntaryPasses:0,forcedPasses:0,pairs};
function record(key,obj){obj[key]=(obj[key]||0)+1}
function distribution(a){
 if(!a.length)return null;
 a.sort((x,y)=>x-y);
 return {min:a[0],p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],max:a.at(-1),mean:+(a.reduce((s,x)=>s+x,0)/a.length).toFixed(2)};
}
function wilson(w,n){
 if(!n)return null;
 const z=1.95996398454,p=w/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
 return [c-h,c+h].map(x=>+(x*100).toFixed(2));
}
for(let i=0;i<meta.total;i++){
 const path=join(dir,String(i).padStart(5,'0')+'.json');
 if(partial&&!existsSync(path))continue;
 const g=JSON.parse(readFileSync(path));
 const j=Math.floor(i/2)%pairs.length,k=Math.floor(i/(2*pairs.length))%16;
 const seats=grades?g.grade:g;
 if(grades){assert.equal(g.c,gradeLevel(g.grade.c));assert.equal(g.h,gradeLevel(g.grade.h))}
 assert.equal(g.i,i);
 assert.equal(seats.c,levels[j+i%2]);assert.equal(seats.h,levels[j+1-i%2]);
 assert.deepEqual(g.layout,{c:layouts[k%4],h:layouts[k>>2]});
 assert.ok(g.n===g.moves.length&&g.n>0&&g.n<=200);
 let state=game.init(g.layout);
 for(const m of g.moves){
  const level=seats[state.t],cfg=profile(level);
  const st=game.status(state);
  assert.equal(st.over,false,'move after end '+i+' '+state.n);
  const legal=game.find(state,m);
  assert.ok(legal,'invalid move '+i+' '+state.n);
  if(legal.pass)summary[st.mustPass?'forcedPasses':'voluntaryPasses']++;
  assert.ok(Number.isInteger(m.ms)&&m.ms>=0);
  assert.ok(Number.isInteger(m.nodes)&&Number.isInteger(m.depth)&&m.depth>=0);
  if(m.engine==='search')assert.ok(m.depth<=cfg.maxDepth&&m.nodes<=cfg.nodes);
  else assert.ok(m.engine==='nnue'&&cfg.neuralChance>0&&m.nodes>0);
  summary.maxLatency=Math.max(summary.maxLatency,m.ms);
  stats[level][m.engine].push(m);
  state=game.apply(state,legal);
 }
 const st=game.status(state);
 assert.equal(st.over,true);assert.equal(st.result,g.result);
 assert.equal(st.reason,g.reason);assert.deepEqual(st.points,g.points);
 summary.games++;summary.plies+=g.n;summary.maxPly=Math.max(summary.maxPly,g.n);
 if(g.n===200)summary.gamesAtLimit++;
 record(g.reason,summary.reasons);record(g.result,summary.winners);
 record(g.layout.c+'-'+g.layout.h,summary.layouts);
 const pair=pairs[j],counts=pair[seats.c===pair.higher?'cho':'han'];
 counts[g.result==='draw'?'draws':seats[g.result]===pair.higher?'wins':'losses']++;
}
for(const p of pairs){
 const w=p.cho.wins+p.han.wins,d=p.cho.draws+p.han.draws,l=p.cho.losses+p.han.losses;
 Object.assign(p,{n:w+d+l,w,d,l,higherScorePercent:+((w+d*.5)*100/(w+d+l)).toFixed(2),decisiveWinWilson95: wilson(w,w+l)});
 if(!partial){
  assert.equal(p.n,meta.total/pairs.length);
  assert.equal(Object.values(p.cho).reduce((s,x)=>s+x),meta.total/(2*pairs.length));
  assert.equal(Object.values(p.han).reduce((s,x)=>s+x),meta.total/(2*pairs.length));
 }
}
summary.stats={};
for(const [level,engines] of Object.entries(stats)){
 const aggregate=summary.stats[level]=grades?{grade:gradeText(+level)}:{};
 for(const [key,items] of Object.entries(engines)){
  if(!items.length)continue;
  aggregate[key]={n:items.length,depth:distribution(items.map(m=>m.depth)),nodes:distribution(items.map(m=>m.nodes)),
   ms:distribution(items.map(m=>m.ms)),zeroDepth:items.filter(m=>m.depth===0).length,
   overBudget:items.filter(m=>m.ms>profile(grades?+level:level).budgetMs+350).length};
 }
}
console.log(JSON.stringify(summary,null,2));
