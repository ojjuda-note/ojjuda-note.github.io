import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
const start=html.indexOf('var uh=500'),end=html.indexOf('var H0={}',start);
assert(start>=0&&end>start);
const create=Function(html.slice(start,end)+';return {init:nn,sim:ta,judge:ea,legal:Qa}');
const copy=x=>JSON.parse(JSON.stringify(x));
// Exercise deterministic online replay over a sequence of turns. This does
// not emulate a server, packet loss or a second physical device.
for(const mode of ['carom3','carom4','pool8'])test(mode+' serialized turns agree with live simulation',()=>{
 const A=create(),B=create();
 let st=A.init(mode,5),other=copy(st);
 for(let j=0;j<36&&!st.over;j++){
  if(st.inHand){
   let x=210,y=810;
   while(!A.legal(st,x,y)){x+=29;if(x>480){x=20;y+=25}assert(y<990)}
   assert(B.legal(other,x,y));
   for(const state of [st,other]){
    Object.assign(state.balls[0],{x,y,on:true});state.inHand=false
   }
  }
  const a=j*2.39996323,q={dx:Math.sin(a),dy:-Math.cos(a),top:.7*Math.cos(j),side:.7*Math.sin(j),v:j?300+(j*131)%2200:2100};
  const l=A.sim(st,q,true,true),r=B.sim(other,copy(q),false,true);
  assert.deepEqual(l.balls,r.balls);assert.deepEqual(l.events,r.events);
  const m=A.judge(st,l),n=B.judge(other,r);
  assert.deepEqual(m,n);assert.equal(m.st.shots,j+1);
  assert(m.st.balls.every(b=>Number.isFinite(b.x+b.y)));
  st=m.st;other=copy(n.st)
 }
});

const part=(from,to)=>{
 const a=html.indexOf(from),b=html.indexOf(to,a+1);
 assert(a>=0&&b>a,from);return html.slice(a,b)
};
// Exercise the actual seat selection, turn guard, replay restore and watcher
// with an in-memory channel. No accounts, sockets or live moves are used.
function peer(id){
 const code=part('var uh=500','var H0={}')+part('function tp(','function ep(')+
  part('var X0=t=>t===','for(let t of Object.keys(Zo))Va')+
  part('function worldComputerName(','var R0=!1')+
  part('function endWorldBoardSession(','function closeWorldGameModal(')+
  part('function exitWorldBilliards(','function El(');
 return Function('id',`
  let k,E,Ga,Ks,worldBoardWake,worldBoardExitCleanup,worldBoardWatch=1,receive;
  const empty=()=>{},mn=empty,dt=empty,ol=empty,gn=empty,bo=empty,al=empty,Jt=empty,Uo=empty,yn=empty,
   notifyStreakSaved=empty,newPracticeStreakRound=empty,window={dispatchEvent:empty},document={getElementById:()=>true,addEventListener:empty},
   setInterval=empty,g={},calls=[],D={online:true,user:{id}},
   S={channel:()=>({on(k,f,cb){receive=cb;return this},subscribe:empty}),rpc:async name=>{calls.push(name);return {}}},
   verifiedGameCall=async name=>{calls.push(name);return {}},bindWorldBoardPageExit=()=>calls.push('page-exit');
  ${code}
  return {open:dp,read:()=>k,ready:go,update:r=>receive({new:r}),exit:exitWorldBilliards,calls}
 `)(id)
}
for(const kind of ['pool8','carom4','carom3'])test(kind+' two players and a read-only viewer receive the same restored shot and ignore duplicates',async()=>{
 const engine=create(),st=engine.init(kind),shot={dx:0,dy:-1,v:1480,top:0,side:0};
 const verdict=engine.judge(st,engine.sim(st,shot,true,true)),after=verdict.st;
 const first={s:[0,-1,1480,0,0],f:after.balls.map(b=>[b.x,b.y,+b.on]),n:after.turn,
  sc:[after.score.p1,after.score.p2],ih:after.inHand,g:['p1','p2'].map(p=>({solid:'s',stripe:'t'}[after.groups[p]]||null))};
 const record={id:'fixture',kind,status:'playing',p1:'one',p2:'two',moves:[first],turn:first.n};
 const peers=['one','two','viewer'].map(peer);
 for(const [i,p] of peers.entries()){
  p.open(copy(record));
  const game=p.read();assert.deepEqual(game.st,after);
  for(const turn of ['p1','p2']){
   game.st.turn=turn;
   assert.equal(p.ready(),turn===['p1','p2',null][i])
  }
  const next={...record,moves:[first,{...first,n:'p1'}]};
  p.update(next);p.update(copy(next));assert.equal(game.queue.length,1);
  game.queue=[];game.moveCount=2;
  p.update({...next,computer_seats:[record.turn]});
  await p.exit();
  assert.equal(p.read(),null);
  if(i===2)assert.deepEqual(p.calls,[]);
  else assert.deepEqual(p.calls,['page-exit','game_tick','game_leave'])
 }
});

test('cue sound and stroke share strength on local and network shots through MAX',()=>{
 const {speed,power}=Function(html.slice(start,end)+';return {speed:blLocalSpeed,power:blCuePower}')();
 for(const online of [false,true]){
  let prev=0;
  for(let n=5;n<=100;n++){
   const p=n/100,q=power(Math.round(online?120+2980*p:speed(p)),online);
   assert.ok(Math.abs(p-q)<.0006&&q>prev);
   prev=q
  }
  assert.equal(prev,1);
  assert.equal(power(3100,online),1)
 }
});
