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
