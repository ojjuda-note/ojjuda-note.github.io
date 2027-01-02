import test from 'node:test';
import {tapeRoll} from '../games/billiards/tape-roll.mjs';
const R=1.12;
import {readFileSync} from 'node:fs';
import {contactPoint} from '../games/billiards/flair.mjs';
import {replayCursor} from '../games/billiards/sound/studio.mjs';
test('embedded flat rail flashes, audio and the drawn centre meet on the crossing tick',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 const pos={mode:'local',anim:{position:0}};
 const ready=Function('o','k','an',html.slice(html.indexOf(' const due=e=>e.bankTime'),html.indexOf(' for(;d<s.length&&due('))+';return due')({},pos,10);
 for(const mode of ['carom4','carom3','pool8'])for(const sign of [-1,1]){
  const st=nn(mode,10),q={dx:sign,dy:0,top:0,side:0,v:2030};
  if(sign===1&&mode!=='pool8')st.turn='p2';
  const s=ta(st,q),{frames,events}=s,e=events[0],base={carom:mode!=='pool8',balls:st.balls.map(b=>({n:b.id}))};
  check(e.t==='cush'&&!!e.railTurn);
  const pt=contactPoint(base,frames,e,true),t=pt.t,i=Math.floor(t);
  check(t>e.s/10+.89999&&t<e.s/10+1.00001);
  const x=u=>draw(base,frames,u,true).balls[e.b].x*sign;
  near([x(t),pt.x*sign],[23.9,25]);
  check(x(t-.001)<x(t)&&x(t+.001)<x(t));
  const row=frames[i],evt={...s,base,world:true},cursor=replayCursor(),heard=[];
  const run=u=>cursor(evt,u,(kind,v,o)=>{if(kind==='rail')heard.push(o)});
  pos.anim.position=t-.00001;run(pos.anim.position);
  check(!ready(e)&&!heard.length);
  pos.anim.position=t/60*60;run(pos.anim.position);run(t);
  check(ready(e)&&heard.length===1&&heard[0]===e);
  check(!JSON.stringify(s).includes('railTurn')&&row.railTurn===e.railTurn);
  for(const tape of [ta(st,q,true,true),ta(st,q,true,false,null,true)])
   check(!tape.events.some(r=>r.railTurn)&&!tape.frames.some(r=>r.railTurn))
 }
});
test('carom contacts in short runs keep every centre on the same clock as replay',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 for(const [mode,cue,dx,dy,v,steps] of [
  ['carom4',1,.608761,-.793353,2204,[1708,1710,1719,1728]],
  ['carom4',0,.990268,.139173,2204,[127,135,137]],
  ['carom4',1,.71325,.700909,2064,[1223,1229]],
  ['carom4',1,-.989016,.147809,2098,[801,809,815]],
  ['carom3',0,.906308,-.422618,2204,[598,598]]
 ]){
  const s=nn(mode,10);s.turn=cue?'p2':'p1';s.bankV=1;
  const q={dx,dy,v,side:0,top:0},tape=ta(s,q),{frames:f,events}=tape;
  const group=events.filter(e=>steps.includes(e.s));
  check(group.length===steps.length);
  const base={carom:true,cue,balls:s.balls.map(b=>({n:b.id}))};
  const shot={...tape,base,world:true},run=replayCursor(),heard=[];
  const play=t=>run(shot,t,(kind,v,e)=>{if(group.includes(e))heard.push(e)});
  let last=-1;
  for(const e of group){
   const p=contactPoint(base,f,e,true),t=p.t,i=Math.floor(t);
   check(t>=last&&t===(e.hitTime??e.railTurn.t));
   if(t>last){play(t-.00001);check(!heard.includes(e))}
   play(t);play(t);last=t;
   const pos=u=>draw(base,f,u,true).balls,b=pos(t),j=e.b;
   if(e.t==='hit'){
    near([Math.hypot(b[j].x-b[e.a].x,b[j].z-b[e.a].z)],[2.2]);
    near([p.x,p.z],[(b[j].x+b[e.a].x)/2,(b[j].z+b[e.a].z)/2])
   }else near([Math.hypot(b[j].x-p.x,b[j].z-p.z)],[1.1]);
   if(e.railTurn?.sharedTime){
    const r=e.railTurn;
    check(t===group[0].railTurn.t&&t===group[1].railTurn.t);
    const dense=f.slice(0,i),mid=f[i].slice();
    mid[j*3]=r.x;mid[j*3+1]=r.z;
    dense.push(f[i].slice(),mid,f[i+1].slice());
    for(const [u,at] of [[i+1,i+2],[t,i+1],[(t+i)/2,i+.5],[(t+i+1)/2,i+1.5]]){
     near(tapeRoll(f,j,u,true,1.1),tapeRoll(dense,j,at,true,1.1))
    }
    if(j===cue)for(const sign of [-1,1]){
     const u=t+sign*.0001,h=pos(u)[j];
     const mix=rollMix(f[i],f[i+1],true,cue,{audioPan:()=>0},i,u-i);
     near([mix[0].speed],[Math.hypot(h.x-b[j].x,h.z-b[j].z)*600000],.0001)
    }
   }
  }
  check(heard.length===group.length&&heard.every((e,i)=>e===group[i]));
  check(!ta(s,q,true,true).events.some(e=>e.hitTime!=null||e.railTurn));
  check(!/hitTime|railTurn|sharedTime/.test(JSON.stringify(tape)))
 }
});
test('pool keeps a brush on the first rail tick without losing earlier contact',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 const s=nn('pool8',10);s.bankV=1;
 for(const [dx,dy,early] of [[-.017452,-.999848,false],[-.017435,-.999848,false],
                             [-.017529,-.999846,false],[-.0174,-.999849,false],
                             [-.017609,-.999845,true],[-.017566,-.999846,true]]){
  const q={dx,dy,v:1668,top:.45,side:.49};
  const tape=ta(s,q),{frames,events}=tape,idx=events.findIndex(e=>e.s>=738&&e.t==='cush');
  const group=events.slice(idx,idx+3),[rail,hit,back]=group;
  const base={carom:false,cue:0,balls:s.balls.map(b=>({n:b.id}))};
  const t=hit.hitTime,u=back.railTurn.t;
  check(t===rail.railTurn.t&&t<u&&rail.b!==back.b&&hit.s===rail.s);
  const pos=time=>draw(base,frames,time,true).balls;
  for(const e of [rail,back]){
   const m=contactPoint(base,frames,e,true),p=pos(m.t)[e.b];
   near([Math.hypot(p.x-m.x,p.z-m.z),p.z],[1.1,-48.9])
  }
  const p=pos(t),a=p[hit.a],b=p[hit.b],m=contactPoint(base,frames,hit,true);
  near([Math.hypot(a.x-b.x,a.z-b.z),m.x,m.z],[2.2,(a.x+b.x)/2,(a.z+b.z)/2]);
  const start=early?events[idx-1].hitTime:t;
  if(early){
   const first=events[idx-1],p=pos(start),m=contactPoint(base,frames,first,true);
   check(start<t&&first.t==='hit');
   const a=p[first.a],b=p[first.b];
   near([Math.hypot(a.x-b.x,a.z-b.z),m.x,m.z],[2.2,(a.x+b.x)/2,(a.z+b.z)/2]);
   group.unshift(first)
  }
  for(let i=Math.floor(start)*128;i<=Math.ceil(u)*128;i++){
   const p=pos(i/128);
   for(const j of [hit.a,hit.b]){
    const a=p[j];
    check(a.z>=-48.900001&&!p.some((b,k)=>k!==j&&!b.out&&Math.hypot(a.x-b.x,a.z-b.z)<2.199999))
   }
  }
  const shot={...tape,base,world:true},run=replayCursor(),heard=[];
  const play=time=>run(shot,time,(kind,v,e)=>{if(group.includes(e))heard.push(e)});
  play(start-.00001);check(!heard.length);
  if(early){play(start);play(start);check(heard.length===1)}
  play(t);play(t);check(heard.length===group.length-1);
  play(u);play(u);check(heard.length===group.length&&heard.every((e,k)=>e===group[k]));
  check(!/railTurn|hitTime|bankCentres/.test(JSON.stringify(tape)));
  for(const args of [[true,true],[true,false,null,true]])check(!ta(s,q,...args).events.some(e=>e.railTurn||e.hitTime!=null))
 }
 // The other two balls can also meet on the far side of the table.
 const tape=ta(s,{dx:-.017295,dy:-.99985,v:1668,top:.45,side:.49});
 const [rail,hit]=tape.events.filter(e=>e.s===881);
 const t=hit.hitTime,base={carom:false,cue:0,balls:s.balls.map(b=>({n:b.id}))};
 check(rail.railTurn.t===t&&hit.a!==rail.b&&hit.b!==rail.b);
 const p=draw(base,tape.frames,t,true).balls,m=contactPoint(base,tape.frames,rail,true);
 near([Math.hypot(p[rail.b].x-m.x,p[rail.b].z-m.z),
       Math.hypot(p[hit.a].x-p[hit.b].x,p[hit.a].z-p[hit.b].z)],[1.1,2.2]);
 const heard=[],run=replayCursor(),shot={...tape,base,world:true};
 for(const time of [t-.001,t,t])run(shot,time,(kind,v,e)=>{if(e.s===881)heard.push(e)});
 check(heard.length===2&&heard[0]===rail&&heard[1]===hit)
});
test('pool rebounds keep the hit between both rails, including a three-contact frame',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 for(const [dx,dy,v,step] of [
  [-.446198,.894934,2098,2047],[-.96363,-.267238,2240,1401],
  [-.707107,-.707107,1995,601],[-.069756,-.997564,2169,322],[-.017452,-.999848,1995,1374]
 ]){
  const s=nn('pool8',10);s.bankV=1;
  const q={dx,dy,v,top:0,side:0},tape=ta(s,q),{frames:f,events}=tape;
  const i=events.findIndex(e=>e.s===step&&e.t==='cush'),group=events.slice(i-2,i+1);
  const [rail,hit,back]=group,j=rail.b;
  check(rail.railTurn.followHit&&back.railTurn.returnRail&&hit.t==='hit');
  const base={carom:false,cue:0,balls:s.balls.map(b=>({n:b.id}))};
  const shot={...tape,base,world:true},run=replayCursor(),heard=[];
  const play=t=>run(shot,t,(kind,v,e)=>{if(group.includes(e))heard.push(e)});
  const pos=t=>draw(base,f,t,true).balls;
  for(const e of group){
   const m=contactPoint(base,f,e,true),t=m.t,p=pos(t);
   if(e===hit){
    near([Math.hypot(p[e.a].x-p[e.b].x,p[e.a].z-p[e.b].z)],[2.2]);
    near([m.x,m.z],[(p[e.a].x+p[e.b].x)/2,(p[e.a].z+p[e.b].z)/2])
   }else near([Math.hypot(p[e.b].x-m.x,p[e.b].z-m.z)],[1.1]);
   play(t-.00001);check(!heard.includes(e));play(t);play(t)
  }
  check(heard.length===3&&heard.every((e,n)=>e===group[n]));
  if(step===2047){
   const left=Math.floor(hit.hitTime),a=f[left],b=f[left+1];
   const knots=[rail.railTurn,rail.railTurn.second,back.railTurn];
   check(knots[1].second===knots[2]&&knots[1].t===hit.hitTime);
   const dense=f.slice(0,left),times=[left,...knots.map(k=>k.t),left+1];
   dense.push(a.slice(),...knots.map(k=>{
    const r=a.slice();r[3*j]=k.x;r[3*j+1]=k.z;return r
   }),b.slice());
   for(const n of [3,2,1,0,2]){
    const u=(times[n]+times[n+1])/2,p=pos(u)[j],r=pos(u+.00001)[j];
    near(tapeRoll(f,j,u,true,1.1),tapeRoll(dense,j,left+n+.5,true,1.1));
    const mix=rollMix(a,b,true,j,{audioPan:()=>0},left,u-left);
    near([mix[0].speed],[Math.hypot(p.x-r.x,p.z-r.z)*6e6],.0001)
   }
  }
  check(!JSON.stringify(tape).includes('returnRail'));
  check(!ta(s,q,true,true).events.some(e=>e.railTurn||e.hitTime!=null))
 }
});
test('an isolated rail stays visible while other balls collide across the table',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 const pos={mode:'local',anim:{position:0}};
 const ready=Function('o','k','an',html.slice(html.indexOf(' const due=e=>e.bankTime'),html.indexOf(' for(;d<s.length&&due('))+';return due')({},pos,10);
 for(const [k,step] of [[62,756],[124,874],[274,936],[354,1015],[355,933],[362,982],
                        [364,1024],[434,1851],[658,719],[710,394],[666,1057],[629,877]]){
  const st=nn('pool8',10),p=.9+.01*(k%11),a=k*Math.PI/360;
  st.bankV=1;
  const round=x=>Math.round(x*1e6)/1e6;
  const q={dx:round(Math.sin(a)),dy:round(-Math.cos(a)),v:Math.round(40+800*p+1400*p*p),side:0,top:0};
  const tape=ta(st,q),{frames:f,events}=tape,i=events.findIndex(e=>e.s===step&&e.t==='cush');
  const rail=events[i],r=rail.railTurn,next=events[i+1];
  // A nearby ball or an imminent second hit on the same ball
  // leaves no independent approach and return.
  if(k===666||k===629){check(r&&r.left==null&&r.t>step/10);continue}
  const {slot,left,right,t}=r,j=3*slot;
  check(t===step/10&&left<t&&t<right&&next.t==='hit'&&slot!==next.a&&slot!==next.b);
  const base={carom:false,cue:0,balls:st.balls.map(b=>({n:b.id}))};
  const shot={...tape,base,world:true},run=replayCursor(),heard=[];
  const play=u=>run(shot,u,(kind,v,e)=>{if(e===rail||e===next)heard.push(e)});
  const balls=u=>draw(base,f,u,true).balls,pt=contactPoint(base,f,rail,true);
  near([pt.t,Math.hypot(balls(t)[slot].x-pt.x,balls(t)[slot].z-pt.z)],[t,1.1]);
  pos.anim.position=t-.0001;play(pos.anim.position);check(!ready(rail)&&!heard.length);
  pos.anim.position=t;play(t);play(t);check(ready(rail)&&heard[0]===rail);
  play(next.s/10+.0001);check(heard.filter(e=>e===rail).length===1);
  for(let n=left;n<=right;n++){
   const all=balls(n),b=all[slot];
   check(Math.hypot(b.x-f[n][j]/10+25,b.z-f[n][j+1]/10+50)<=1.100001);
   if(n===left||n===right)near([b.x,b.z],[f[n][j]/10-25,f[n][j+1]/10-50]);
   check(!all.some((v,h)=>h!==slot&&!v.out&&Math.hypot(b.x-v.x,b.z-v.z)<2.2-1e-6))
  }
  for(const u of [t-.001,t+.001]){
   const n=Math.floor(u),b=balls(u)[slot],c=balls(u+.00001)[slot];
   const mix=rollMix(f[n],f[n+1],true,slot,{audioPan:()=>0},n,u-n)[0];
   near([mix.speed,Math.hypot(c.x-b.x,c.z-b.z)*6e6],Array(2).fill(u<t?r.incoming:r.outgoing),.0001)
  }
  const end=tapeRoll(f,slot,right,true,1.1);
  tapeRoll(f,slot,left,true,1.1);
  near(tapeRoll(f,slot,right,true,1.1),end);
  check(!JSON.stringify(tape).includes('jawPass'));
  for(const args of [[true,true],[true,false,null,true]])check(!ta(st,q,...args).frames.some(row=>row.jawPass))
 }
});

test('a pool rebound and an independent collision each use their own contact clock',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 const pos={mode:'local',anim:{position:0}};
 const ready=Function('o','k','an',html.slice(html.indexOf(' const due=e=>e.bankTime'),html.indexOf(' for(;d<s.length&&due('))+';return due')({},pos,10);
 for(const [dx,dy,v,step] of [
  [.017452,-.999848,1961,253],[.052336,-.99863,2098,391],
  [-.017452,.999848,2240,1830],[-.061049,-.998135,2204,780]
 ]){
  const s=nn('pool8',10);s.bankV=1;
  const q={dx,dy,v,side:0,top:0},raw=ta(s,q),{frames:f,events}=raw;
  const base={carom:false,cue:0,balls:s.balls.map(b=>({n:b.id}))};
  const i=events.findIndex(e=>e.s===step&&e.t==='hit'),hit=events[i],rail=events[i-1];
  check(rail.t==='cush'&&rail.railTurn.t<hit.hitTime&&rail.b!==hit.a&&rail.b!==hit.b);
  const shot={...raw,world:true,base},heard=[],run=replayCursor();
  const seek=t=>run(shot,t,(kind,n,e)=>{if(e===hit||e===rail)heard.push(e)});
  for(const e of [rail,hit]){
   const m=contactPoint(base,f,e,true),t=m.t;
   const b=draw(base,f,t,true).balls,x=b[e.a],y=b[e.b];
   if(e===rail)near([Math.hypot(m.x-y.x,m.z-y.z)],[1.1]);
   else{
    near([t,Math.hypot(x.x-y.x,x.z-y.z),m.x,m.z],[hit.hitTime,2.2,(x.x+y.x)/2,(x.z+y.z)/2]);
    for(const j of [hit.a,hit.b]){
     const roll=tapeRoll(f,j,t,true,1.1);
     tapeRoll(f,j,t+1,true,1.1);
     near(tapeRoll(f,j,t,true,1.1),roll)
    }
   }
   pos.anim.position=t-.00001;seek(pos.anim.position);check(!ready(e)&&!heard.includes(e));
   pos.anim.position=t;seek(t);seek(t);check(ready(e))
  }
  check(heard.length===2&&heard[0]===rail&&heard[1]===hit);
  check(!JSON.stringify(raw).includes('hitTime'));
  check(!ta(s,q,true,true).events.some(e=>e.hitTime!=null));
  if(step===1830)check(events.find(e=>e.s===982&&e.t==='hit').hitTime==null)
 }
});

test('two balls sharing a rail frame retain separate centres, paint, roll and replay order',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 for(const [mode,dx,dy,v,i] of [
  ['pool8',.069756,-.997564,2169,33],['pool8',.477159,-.878817,1961,107],
  ['carom4',.325568,-.945519,2064,51],['carom3',.788011,.615661,1995,76],
  ['pool8',.707107,-.707107,1961,99],['pool8',.92388,-.382683,1995,134],
  ['pool8',-.913545,-.406737,2064,171],['pool8',-.71934,-.694658,1927,68],
  ['pool8',-.700909,-.71325,2029,40],['carom4',.992546,-.121869,1927,21],
  ['carom3',.906308,-.422618,1944,73]
 ]){
  const s=nn(mode,10);s.bankV=1;
  const q={dx,dy,v,side:0,top:0},raw=ta(s,q),{frames:f,events}=raw;
  const base={carom:mode!=='pool8',cue:0,balls:s.balls.map(b=>({n:b.id}))};
  const a=f[i],bySlot=a.railBySlot,shot={...raw,base,world:true};
  const rails=events.filter(e=>Math.floor(e.railTurn?.t)===i);
  check(rails.length===2&&rails[0].b!==rails[1].b&&bySlot.filter(Boolean).length===2);
  check(!JSON.stringify(raw).includes('railBySlot'));
  const heard=[],run=replayCursor(),seek=t=>run(shot,t,(kind,n,e)=>{if(rails.includes(e))heard.push(e)});
  for(const e of rails){
   const j=e.b,r=bySlot[j],m=contactPoint(base,f,e,true),t=m.t;
   check(r===e.railTurn&&r.t===t);
   const pos=u=>draw(base,f,u,true).balls[j],p=pos(t);
   near([Math.hypot(p.x-m.x,p.z-m.z)],[1.1]);
   seek(t-.00001);check(!heard.includes(e));seek(t);seek(t);
   const single=f.slice();single[i]=a.slice();
   Object.defineProperties(single[i],{railTurn:{value:r},railPath:{value:a.railPath}});
   for(const u of [t+.0002,t-.0002,t,i+1]){
    near(tapeRoll(f,j,u,true,1.1),tapeRoll(single,j,u,true,1.1))
   }
   for(const sign of [-1,1]){
    const u=t+sign*.0001,b=pos(u);
    const mix=rollMix(a,f[i+1],true,j,{audioPan:()=>0},i,u-i);
    near([mix[0].speed],[Math.hypot(b.x-p.x,b.z-p.z)*600000],.0001)
   }
  }
  check(heard.length===2&&heard.every((e,n)=>e===rails[n]));
  check(!ta(s,q,true,true).frames.some(row=>row.railBySlot||row.railTurn))
 }
});
test('spin breaks preserve short runs of independent rails and hits',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 const pos={mode:'local',anim:{position:0}};
 const ready=Function('o','k','an',html.slice(html.indexOf(' const due=e=>e.bankTime'),html.indexOf(' for(;d<s.length&&due('))+';return due')({},pos,10);
 for(const [step,dx,dy,v,top,side] of [
  [681,.052336,-.99863,1428,.08,-.74],[758,.694658,-.71934,1796,.01,.75],
  [907,-.691415,-.722458,2178,.52,-.38],
  [1159,-.961262,-.275637,2133,-.07,-.75],[889,-.707107,-.707107,2133,.45,.5]
 ]){
  const st=nn('pool8',10),q={dx,dy,v,top,side};st.bankV=1;
  const tape=ta(st,q),{frames:f,events}=tape,i=events.findIndex(e=>e.s===step);
  const group=events.slice(i,i+(step===758||step===907?4:3));
  const base={carom:false,cue:0,balls:st.balls.map(b=>({n:b.id}))};
  const shot={...tape,base,world:true},run=replayCursor(),heard=[];
  const play=t=>run(shot,t,(kind,v,e)=>{if(group.includes(e))heard.push(e)});
  const time=e=>e.hitTime??e.railTurn.t;
  if(step!==889)check(group[0].railTurn.run===group.length);
  if(step===758)check(time(group[1])===time(group[2]));
  let last=-1;
  for(const e of group){
   const m=contactPoint(base,f,e,true),t=m.t,b=draw(base,f,t,true).balls;
   check(t>=last&&time(e)===t);
   if(e.t==='cush')near([Math.hypot(b[e.b].x-m.x,b[e.b].z-m.z)],[1.1]);
   else near([Math.hypot(b[e.b].x-b[e.a].x,b[e.b].z-b[e.a].z)],[2.2]);
   pos.anim.position=t-.00001;check(!ready(e));
   pos.anim.position=t;play(t);play(t);check(ready(e));last=t
  }
  check(heard.length===group.length&&heard.every((e,n)=>e===group[n]));
  const slots=new Set(group.flatMap(e=>e.t==='hit'?[e.a,e.b]:[e.b]));
  for(let t=Math.floor(time(group[0]));t<Math.ceil(last);t+=.025){
   const b=draw(base,f,t,true).balls;
   for(const j of slots)check(!b.some((v,h)=>h!==j&&!v.out&&Math.hypot(b[j].x-v.x,b[j].z-v.z)<2.2-1e-6))
  }
  check(!/railTurn|hitTime|bankCentres/.test(JSON.stringify(tape)));
  for(const args of [[true,true],[true,false,null,true]])check(!ta(st,q,...args).events.some(e=>e.railTurn||e.hitTime!=null))
 }
});
test('nearby pool contacts preserve the rail, hit and pocket order through a tie',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 const pos={mode:'local',anim:{position:0}};
 const ready=Function('o','k','an',html.slice(html.indexOf(' const due=e=>e.bankTime'),html.indexOf(' for(;d<s.length&&due('))+';return due')({},pos,10);
 for(const [k,step] of [[716,820],[629,877],[666,1054],[7,871]]){
  const st=nn('pool8',10),p=.9+.01*(k%11),a=k*Math.PI/360;
  st.bankV=1;
  const round=x=>Math.round(x*1e6)/1e6;
  const q={dx:round(Math.sin(a)),dy:round(-Math.cos(a)),v:Math.round(40+800*p+1400*p*p),side:0,top:0};
  const tape=ta(st,q),{frames:f,events}=tape,i=events.findIndex(e=>e.s===step);
  const group=events.slice(i,i+3),base={carom:false,cue:0,balls:st.balls.map(b=>({n:b.id}))};
  const shot={...tape,base,world:true},run=replayCursor(),heard=[];
  const play=t=>run(shot,t,(kind,v,e)=>{if(group.includes(e))heard.push(e)});
  for(const e of group){
   const m=contactPoint(base,f,e,true),t=m.t,b=draw(base,f,t,true).balls;
   if(e.t==='cush'){
    check(e.railTurn?.t===t);
    near([Math.hypot(b[e.b].x-m.x,b[e.b].z-m.z)],[1.1])
   }else if(e.t==='hit'){
    near([t,Math.hypot(b[e.b].x-b[e.a].x,b[e.b].z-b[e.a].z)],[e.hitTime,2.2])
   }else near([b[e.b].x,b[e.b].z],[m.x,m.z]);
   pos.anim.position=t-.00001;check(!ready(e));
   pos.anim.position=t;play(t);play(t);check(ready(e))
  }
  check(heard.length===3&&heard.every((e,n)=>e===group[n]));
  if(k===7){
   const [a,b,c]=group;
   check(a.hitTime<b.railTurn.t&&b.railTurn.t<c.hitTime&&b.railTurn.betweenHits);
   for(let t=88;t<91;t+=.01){
    const all=draw(base,f,t,true).balls;
    for(const j of [a.a,a.b]){
     const x=all[j];
     check(!all.some((v,i)=>i!==j&&!v.out&&Math.hypot(x.x-v.x,x.z-v.z)<2.2-1e-6))
    }
   }
  }
  if(k===716){
   const [a,b,c]=group.map(e=>e.railTurn);
   check(a.t<b.t&&b.t===c.t&&b.triple===2&&c.triple===3);
   for(let u=b.left;u<b.right;u+=.025){
    const all=draw(base,f,u,true).balls,p=all[b.slot];
    check(!all.some((v,j)=>!v.out&&j!==b.slot&&Math.hypot(v.x-p.x,v.z-p.z)<2.2-1e-6))
   }
   for(const u of [b.t-.0001,b.t+.0001]){
    const n=Math.floor(u),speed=rollMix(f[n],f[n+1],true,b.slot,{audioPan:()=>0},n,u-n)[0].speed;
    near([speed],[u<b.t?b.incoming:b.outgoing])
   }
  }
  check(!JSON.stringify(tape).includes('railTurn'));
  check(!ta(st,q,true,true).events.some(e=>e.railTurn||e.hitTime!=null))
 }
});
test('a pocket on another ball never hides the preceding cushion',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 const pos={mode:'local',anim:{position:0}};
 const ready=Function('o','k','an',html.slice(html.indexOf(' const due=e=>e.bankTime'),html.indexOf(' for(;d<s.length&&due('))+';return due')({},pos,10);
 for(const [dx,dy,v,step] of [[.034899,-.999391,2029,299],[.902585,-.430511,2169,1247]]){
  const st=nn('pool8',10);st.bankV=1;
  const q={dx,dy,v,side:0,top:0},tape=ta(st,q),{events,frames:f}=tape;
  const i=events.findIndex(e=>e.t==='pocket'&&e.s===step),pot=events[i],rail=events[i-1];
  const base={carom:false,cue:0,balls:st.balls.map(b=>({n:b.id}))};
  const shot={...tape,base,world:true},run=replayCursor(),heard=[];
  const play=t=>run(shot,t,(kind,v,e)=>{if(e===rail||e===pot)heard.push(kind)});
  const ball=(j,t)=>draw(base,f,t,true).balls[j];
  const r=contactPoint(base,f,rail,true),p=contactPoint(base,f,pot,true);
  check(rail.b!==pot.b&&r.t<p.t&&p.t===1+step/10);
  near([Math.hypot(r.x-ball(rail.b,r.t).x,r.z-ball(rail.b,r.t).z)],[1.1]);
  near([p.x,p.z],[ball(pot.b,p.t).x,ball(pot.b,p.t).z]);
  const left=Math.ceil(p.t)-1;
  for(let j=left-2;j<=left;j++){
   const b=ball(pot.b,j);
   near([b.x,b.z],[f[j][pot.b*3]/10-25,f[j][pot.b*3+1]/10-50])
  }
  for(const [e,t] of [[rail,r.t],[pot,p.t]]){
   pos.anim.position=t-.0001;play(pos.anim.position);check(!ready(e));
   pos.anim.position=t;play(t);play(t);check(ready(e))
  }
  check(heard.join()==='rail,pot');
  const mix=t=>rollMix(f[left],f[left+1],true,pot.b,{audioPan:()=>0},left,t-left)[0];
  const b=ball(pot.b,p.t-.001);
  near([mix(p.t-.001).speed],[Math.hypot(b.x-p.x,b.z-p.z)*60000],.0001);
  check(!mix(p.t+.001));
  const end=tapeRoll(f,pot.b,p.t,true,1.1);
  tapeRoll(f,pot.b,left,true,1.1);
  near(end,tapeRoll(f,pot.b,p.t+.15,true,1.1));
  check(!JSON.stringify(tape).includes('pocketTime'));
  check(!ta(st,q,true,true).events.some(e=>e.pocketTime!=null))
 }
});
test('two distant pool cushions share a tick without reordering either ball',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 for(const [step,dx,dy,v,top,side] of [
  [681,-.70538,-.708829,2138,.5,.42],[1320,.775455,.631403,1736,-.2,-.7],
  [1044,-.311027,.950401,2102,-.12,-.73]
 ]){
  const st=nn('pool8',10);st.bankV=1;
  const q={dx,dy,v,top,side},tape=ta(st,q),{frames:f,events}=tape;
  const group=events.filter(e=>e.s===step),[a,b]=group.map(e=>e.railTurn);
  check(group.length===2&&a.sharedTime&&b.sharedTime&&a.slot!==b.slot&&a.t===b.t);
  const base={carom:false,cue:0,balls:st.balls.map(b=>({n:b.id}))};
  const shot={...tape,base,world:true},play=replayCursor(),heard=[];
  const seek=u=>play(shot,u,(kind,v,o)=>{if(group.includes(o))heard.push(o)});
  const pos=u=>draw(base,f,u,true).balls;
  const {left,right,t}=a;
  seek(t-.00001);check(!heard.length);seek(t);seek(t);
  check(heard.length===2&&heard.every((e,j)=>e===group[j]));
  for(const e of group){
   const m=contactPoint(base,f,e,true),j=e.b,p=pos(t)[j];
   near([Math.hypot(p.x-m.x,p.z-m.z),m.t],[1.1,t]);
   for(let u=left;u<right;u+=1/64){
    const all=pos(u),y=all[j];
    check(!all.some((v,k)=>k!==j&&!v.out&&Math.hypot(y.x-v.x,y.z-v.z)<2.199999))
   }
   for(const u of [t-.001,t+.001]){
    const i=Math.floor(u),v=pos(u)[j],w=pos(u+.00001)[j];
    const speed=rollMix(f[i],f[i+1],true,j,{audioPan:()=>0},i,u-i)[0].speed;
    near([speed],[Math.hypot(v.x-w.x,v.z-w.z)*6e6],.0001)
   }
   const end=tapeRoll(f,j,right,true,1.1);tapeRoll(f,j,left,true,1.1);
   near(end,tapeRoll(f,j,right,true,1.1))
  }
  check(!/sharedTime|jawPass|railTurn/.test(JSON.stringify(tape)));
  for(const args of [[true,true],[true,false,null,true]])check(!ta(st,q,...args).events.some(e=>e.railTurn))
 }
});
test('a local rail just before a pot stays visible and audible through the actual entry',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 const pos={mode:'local',anim:{position:0}};
 const ready=Function('o','k','an',html.slice(html.indexOf(' const due=e=>e.bankTime'),html.indexOf(' for(;d<s.length&&due('))+';return due')({},pos,10);
 for(const [k,p,spin] of [[196,.99],[340,1],[380,.96],[524,.97],[196,.90],[524,.90],
  [220,1,{dx:.202925,dy:-.979194,v:1691,top:-.45,side:.49}],
  [221,1,{dx:.511805,dy:.859101,v:1463,top:-.6,side:-.01}],
  [330,1,{dx:.30174,dy:-.95339,v:1879,top:-.58,side:.21}]]){
  const st=nn('pool8',10),a=k*Math.PI/360;
  st.bankV=1;
  const round=x=>Math.round(x*1e6)/1e6;
  const q={dx:round(Math.sin(a)),dy:round(-Math.cos(a)),v:Math.round(40+800*p+1400*p*p),side:0,top:0};
  if(spin)Object.assign(q,spin);
  const tape=ta(st,q),{frames:f,events}=tape,[rail,pot]=events.slice(-2);
  const base={carom:false,cue:0,balls:st.balls.map(b=>({n:b.id}))};
  const r=rail.railTurn,t=pot.pocketTime,shot={...tape,world:true,base};
  const ball=u=>draw(base,f,u,true).balls[0];
  const mix=u=>{const i=Math.floor(u);return rollMix(f[i],f[i+1],true,0,{audioPan:()=>0},i,u-i)[0]};
  const mark=contactPoint(base,f,rail,true),drop=contactPoint(base,f,pot,true);
  check(mark.t===r.t&&drop.t===t&&t===pot.s/10+1&&r.t<t&&!mark.reject);
  near([Math.hypot(ball(r.t).x-mark.x,ball(r.t).z-mark.z)],[1.1]);
  near([ball(t).x,ball(t).z],[drop.x,drop.z]);
  if(spin)check(!!r.jaw===(k!==220)&&r.t>rail.s/10+.89&&r.t<rail.s/10+1.11);
  check(!ball(t).out&&!mix(t+.0001));
  for(const u of [(r.left+r.t)/2,r.t+.001,t-.001]){
   const b=ball(u),c=ball(u+.00001);
   near([Math.hypot(c.x-b.x,c.z-b.z)*6e6],[mix(u).speed],.00001)
  }
  const cursor=replayCursor(),heard=[];
  const play=u=>cursor(shot,u,(type,v,e)=>{if(e===rail||e===pot)heard.push(type)});
  for(const [i,e] of [rail,pot].entries()){
   const time=i?t:r.t;pos.anim.position=time-.0001;play(pos.anim.position);
   check(!ready(e)&&heard.length===i);
   pos.anim.position=time;play(time);play(time/60*60);check(ready(e)&&heard.length===i+1)
  }
  check(heard.join()==='rail,pot');
  const end=tapeRoll(f,0,t,true,1.1);
  near(end,tapeRoll(f,0,t+.2,true,1.1));
  tapeRoll(f,0,r.left,true,1.1);near(end,tapeRoll(f,0,t,true,1.1));
  check(!JSON.stringify(tape).includes('pocketTime'));
  for(const args of [[true,true],[true,false,null,true]])check(!ta(st,q,...args).events.some(e=>e.pocketTime))
 }
});
test('a delayed jaw exit uses the visible rebound for the rail, sound, roll and exit frame',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 const pos={mode:'local',anim:{position:0}};
 const ready=Function('o','k','an',html.slice(html.indexOf(' const due=e=>e.bankTime'),html.indexOf(' for(;d<s.length&&due('))+';return due')({},pos,10);
 for(const [k,step,spin] of [[0,1613],[3,1688],[46,910],[92,2503],[272,1206],[303,2487],
                        [359,2996],[360,3269],[417,1838],[674,883],[719,2105],[90,1368],[714,1674],
                        [51,1242,{dx:.777146,dy:-.62932,v:2029,top:.4,side:.56}],
                        [18,287,{dx:.309017,dy:-.951057,v:1894,top:-.45,side:.5}],
                        [448,1160,{dx:.688079,dy:-.725635,v:1779,top:-.29,side:.66}],
                        [143,3910,{dx:.601815,dy:.798636,v:2204,top:-.6,side:.04}],
                        [139,1757,{dx:.656059,dy:.75471,v:2064,top:.42,side:.54}]]){
  const st=nn('pool8',10),p=.9+.01*(k%11),a=k*Math.PI/360;
  st.bankV=1;
  const round=x=>Math.round(x*1e6)/1e6;
  const q={dx:round(Math.sin(a)),dy:round(-Math.cos(a)),v:Math.round(40+800*p+1400*p*p),side:0,top:0};
  if(spin)Object.assign(q,spin);
  const tape=ta(st,q),{frames:f,events}=tape,e=events.find(e=>e.s===step&&e.t==='cush');
  const r=e.railTurn;
  const {t,slot,left}=r,right=r.right??left+2;
  const slow=k===90||k===714||!!spin;
  check(r.jaw&&t<step/10&&left<t&&t<right);
  if(slow){
   const idx=events.indexOf(e),j=slot*3;
   const time=e=>e.railTurn?.t??e.hitTime??e.s/10;
   if(k===448)check(time(events[idx-1])===t&&events[idx-1].b!==slot);
   else check(time(events[idx-1])<t&&(!events[idx+1]||t<time(events[idx+1])));
   if(k===18||k===143){
    check(left===Math.floor(t));
    const a=f[left],b=f[left+1],u=t-left;
    near([a[j]+(b[j]-a[j])*u,a[j+1]+(b[j+1]-a[j+1])*u],[r.x,r.z],.0001);
    check(Math.hypot(b[j]-r.jaw.x,b[j+1]-r.jaw.z)<11)
   }
   if(spin){
    const dx=r.x-r.jaw.x,dz=r.z-r.jaw.z;
    near([Math.hypot(dx,dz)],[11]);
    for(const p of [f[left],f[right]])check((p[j]-r.x)*dx+(p[j+1]-r.z)*dz>0)
   }
   check(right-t<=(k===448?72:48)&&r.incoming>=r.outgoing);
   near([r.fraction(0),r.fraction(1),r.speedAt(0)],[0,1,r.outgoing]);
   near([r.speedAt(1)],[6*Math.hypot(f[right+1][j]-f[right][j],f[right+1][j+1]-f[right][j+1])]);
   for(let n=1;n<=100;n++)check(r.speedAt(n/100)>0&&r.speedAt(n/100)<=r.speedAt((n-1)/100))
  }else check(right-left<=16);
  const base={carom:false,cue:0,balls:st.balls.map(b=>({n:b.id}))};
  const shot={...tape,base,world:true},play=replayCursor(),heard=[];
  const seek=u=>play(shot,u,(kind,v,o)=>{if(o===e)heard.push(kind)});
  const ball=u=>draw(base,f,u,true).balls[slot],mark=contactPoint(base,f,e,true);
  near([mark.t,Math.hypot(ball(t).x-mark.x,ball(t).z-mark.z)],[t,1.1]);
  pos.anim.position=t-.00001;seek(pos.anim.position);check(!ready(e)&&!heard.length);
  pos.anim.position=t;seek(t);seek(t);check(ready(e)&&heard.join()==='rail');
  if(k===143)check(!mark.reject); // The slow ball stops near the mouth.
  const {cx,cz,exit}=mark.reject??{};
  if(k===272){
   const prior=events.find(x=>x.s===1119);
   // Two jaw contacts share one corner. The second bounce also
   // determines when the first return has left the mouth.
   check(contactPoint(base,f,prior,true).reject.exit===exit)
  }
  let closest=Math.hypot(ball(t).x-cx,ball(t).z-cz);
  for(let n=Math.ceil(t);n<=exit;n++){
   const b=ball(n),dist=Math.hypot(b.x-cx,b.z-cz);
   closest=Math.min(closest,dist);
   check((dist>=4.12&&dist>closest+1.14)===(n===exit))
  }
  for(let n=left;n<right;n++){
   check(f[n].jawPass===r);
   const u=n+.5,b=ball(u),c=ball(u+.00001);
   const speed=slow?(u<t?r.incoming:r.speedAt((u-t)/(right-t))):r.speed;
   near([Math.hypot(c.x-b.x,c.z-b.z)*6e6],[speed],.0001);
   const mix=rollMix(f[n],f[n+1],true,slot,{audioPan:()=>0},n,.5);
   if(speed<1.2)check(mix[0]===null);
   else near([mix[0].speed],[speed]);
   if(slow){
    const all=draw(base,f,u,true).balls;
    check(!all.some((p,j)=>j!==slot&&!p.out&&Math.hypot(p.x-b.x,p.z-b.z)<2.2-1e-6));
    check(Math.hypot(b.x-mark.x,b.z-mark.z)>=1.1-1e-6);
    const inside=(k===18||k===143)&&Math.hypot(f[n][3*slot]-r.jaw.x,f[n][3*slot+1]-r.jaw.z)<11;
    check(Math.hypot(ball(n).x-f[n][3*slot]/10+25,ball(n).z-f[n][3*slot+1]/10+50)<=(inside?2.2:1.1))
   }
  }
  const end=tapeRoll(f,slot,right,true,1.1);
  tapeRoll(f,slot,left,true,1.1);
  near(tapeRoll(f,slot,right,true,1.1),end);
  check(!JSON.stringify(tape).includes('jawPass'));
  if(slow){
   const dense=f.slice(0,left+1);dense[left]=f[left].slice();
   for(const u of [t,right]){
    const row=f[left].slice(),b=ball(u);
    row[slot*3]=(b.x+25)*10;row[slot*3+1]=(b.z+50)*10;dense.push(row)
   }
   near(end,tapeRoll(dense,slot,left+2,true,1.1),.00001);
   check(!ta(st,q,true,false,null,true).frames.some(a=>a.jawPass))
  }
  check(!ta(st,q,true,true).frames.some(a=>a.jawPass))
 }
});
test('glancing side pocket rebounds clear the same jaw on approach and exit',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 for(const [k,step,spin] of [[270,392],[402,947],[450,362],[642,118],
   [134,487,{dx:.71934,dy:.694658,v:1894,top:.53,side:-.35}],
   [186,1757,{dx:-.104528,dy:.994522,v:1700,top:-.36,side:-.6}],
   [197,2144,{dx:-.292372,dy:.956305,v:2064,top:.48,side:-.45}]]){
  const st=nn('pool8',10),p=.9+.01*(k%11),a=k*Math.PI/360;
  st.bankV=1;
  const round=x=>Math.round(x*1e6)/1e6;
  const q={dx:round(Math.sin(a)),dy:round(-Math.cos(a)),v:Math.round(40+800*p+1400*p*p),side:0,top:0};
  if(spin)Object.assign(q,spin);
  const tape=ta(st,q),{frames:f,events}=tape,e=events.find(e=>e.s===step&&e.t==='cush');
  const r=e.railTurn,{t,slot,left,right,incoming,outgoing}=r,j=slot*3;
  check(r.jaw&&left<t&&t<right&&t<=step/10+1.1);
  if(k===186)check(Math.abs(t-175.41387)<=.25);
  else check(t>=step/10);
  const speed=i=>6*Math.hypot(f[i][j]-f[i+1][j],f[i][j+1]-f[i+1][j+1]);
  check(incoming<=speed(left-1)&&outgoing<=incoming&&outgoing>=incoming*.65);
  check(outgoing>=speed(right)*.97&&outgoing<=speed(right)*1.1);
  const base={carom:false,cue:0,balls:st.balls.map(b=>({n:b.id}))};
  const pos=u=>draw(base,f,u,true).balls[slot],point=contactPoint(base,f,e,true);
  const gap=u=>Math.hypot(pos(u).x-point.x,pos(u).z-point.z);
  near([gap(t),point.t],[1.1,t]);
  for(const u of [left,right]){
   near([pos(u).x,pos(u).z],[f[u][j]/10-25,f[u][j+1]/10-50]);
   check((pos(u).x-pos(t).x)*(pos(t).x-point.x)+(pos(u).z-pos(t).z)*(pos(t).z-point.z)>0)
  }
  for(let u=left;u<right;u+=.125){
   const all=draw(base,f,u,true).balls,b=all[slot];
   check(gap(u)>=1.1-1e-7);
   check(!all.some((v,i)=>i!==slot&&!v.out&&Math.hypot(b.x-v.x,b.z-v.z)<2.2-1e-6));
   if(Number.isInteger(u))check(Math.hypot(b.x-f[u][j]/10+25,b.z-f[u][j+1]/10+50)<=1.1)
  }
  for(const u of [t-.001,t+.001]){
   const n=Math.floor(u),b=pos(u),c=pos(u+.00001);
   const mix=rollMix(f[n],f[n+1],true,slot,{audioPan:()=>0},n,u-n)[0];
   near([mix.speed,Math.hypot(c.x-b.x,c.z-b.z)*6e6],Array(2).fill(u<t?incoming:outgoing),.0001)
  }
  const end=tapeRoll(f,slot,right,true,1.1);
  tapeRoll(f,slot,left,true,1.1);
  near(tapeRoll(f,slot,right,true,1.1),end);
  const cursor=replayCursor(),heard=[],play=u=>cursor({...tape,base,world:true},u,(type,v,o)=>{if(o===e)heard.push(type)});
  play(t-.00001);check(!heard.length);play(t);play(t);check(heard.join()==='rail');
  check(!JSON.stringify(tape).includes('jawPass'));
  for(const args of [[true,true],[true,false,null,true]])check(!ta(st,q,...args).frames.some(row=>row.jawPass))
 }
});
test('isolated jaw returns can span up to four frames without speeding up or cutting the lip',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 for(const [k,step] of [[1,1217],[2,1204],[15,741],[36,270],[78,1056],[93,1441],[140,268],[210,300],
                       [237,647],[422,610],[483,589],[580,268],[705,802],[340,425],[272,1119],[78,125],[317,1292],[510,282],[684,275]]){
  const st=nn('pool8',10),p=.9+.01*(k%11),a=k*Math.PI/360;
  st.bankV=1;
  const round=x=>Math.round(x*1e6)/1e6;
  const q={dx:round(Math.sin(a)),dy:round(-Math.cos(a)),v:Math.round(40+800*p+1400*p*p),side:0,top:0};
  const tape=ta(st,q),{frames:f,events}=tape;
  const e=events.find(r=>r.t==='cush'&&r.s===step),r=e.railTurn;
  // A bank into a pocket uses its own entry time, not a jaw return.
  if(k===340){check(r.right&&!r.jaw);continue}
  const {slot,left,t}=r,base={carom:false,cue:0,balls:st.balls.map(b=>({n:b.id}))};
  const right=r.right??left+2;
  check(right-left===([125,1292].includes(step)?4:2));
  check(t>left&&t<right);
  for(let i=left;i<right;i++)check(f[i].jawPass===r);
  if(k===272){
   const j=events.indexOf(e);
   check(events[j-1].railTurn.t<left&&events[j+1].railTurn.t>right)
  }
  const pos=u=>draw(base,f,u,true).balls[slot],m=contactPoint(base,f,e,true);
  near([Math.hypot(pos(t).x-m.x,pos(t).z-m.z)],[1.1]);
  for(const i of [left,right]){
   near([pos(i).x,pos(i).z],[f[i][3*slot]/10-25,f[i][3*slot+1]/10-50]);
   const u=(t+i)/2,h=Math.floor(u),b=pos(u),c=pos(u+.00001);
   near([Math.hypot(b.x-c.x,b.z-c.z)*6e6],[r.speed],.00001);
   if(!slot)near([rollMix(f[h],f[h+1],true,0,{audioPan:()=>0},h,u-h)[0].speed],[r.speed])
  }
  for(let i=left+1;i<right;i++){
   const mid=pos(i),prev=pos(i-1e-7);
   near([mid.x,mid.z],[prev.x,prev.z],.00001);
   check(Math.hypot(mid.x-m.x,mid.z-m.z)>=1.1-1e-6)
  }
  const dense=f.slice(0,left+1);dense[left]=f[left].slice();
  const at=f[left].slice();at[slot*3]=r.x;at[slot*3+1]=r.z;
  dense.push(at,f[right]);
  const end=tapeRoll(f,slot,right,true,1.1);
  near(end,tapeRoll(dense,slot,left+2,true,1.1),.00001);
  tapeRoll(f,slot,left,true,1.1);
  near(end,tapeRoll(f,slot,right,true,1.1));
  const cursor=replayCursor(),heard=[],play=u=>cursor({...tape,base,world:true},u,(type,v,o)=>{if(o===e)heard.push(type)});
  play(t-.00001);check(!heard.length);play(t);play(t/60*60);check(heard.join()==='rail');
  check(!JSON.stringify(tape).includes('jawPass'));
  for(const args of [[true,true],[true,false,null,true]])check(!ta(st,q,...args).frames.some(row=>row.jawPass))
 }
});
test('pool corner returns draw both contacts and roll through the middle leg',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 for(const [k,spin] of [[9],[257],[258],[267],[268],[452],[453],[462],[463],[711],[462,true],[213]]){
  const st=nn('pool8',10),p=.9+.01*(k%11),a=k*Math.PI/360;
  st.bankV=1;
  const round=x=>Math.round(x*1e6)/1e6;
  const q={dx:round(Math.sin(a)),dy:round(-Math.cos(a)),v:Math.round(40+800*p+1400*p*p),side:0,top:0};
  if(k===213)Object.assign(q,{dx:.775455,dy:.631403,v:1736,top:-.2,side:-.7});
  if(spin)Object.assign(q,{dx:-.777146,dy:.62932,v:2240,top:-.6,side:.07});
  const tape=ta(st,q),{frames:f,events}=tape;
  const base={carom:false,cue:0,balls:st.balls.map(b=>({n:b.id}))};
  const contacts=events.filter(e=>e.railTurn?.paired);
  check(contacts.length===2&&contacts[0].railTurn.vertical!==contacts[1].railTurn.vertical);
  const pos=t=>draw(base,f,t,true).balls[0],run=replayCursor(),heard=[];
  for(const e of contacts){
   const m=contactPoint(base,f,e,true),t=m.t,i=Math.floor(t),b=pos(t);
   near([Math.hypot(m.x-b.x,m.z-b.z)],[1.1]);
   const play=u=>run({...tape,base,world:true},u,(type,v,event)=>{if(contacts.includes(event))heard.push(event)});
   play(t-.0001);check(!heard.includes(e));play(t);play(t);
   for(const sign of [-1,1]){
    const u=t+sign*.0001,n=pos(u);
    const mix=rollMix(f[i],f[i+1],true,0,{audioPan:()=>0},i,u-i);
    near([mix[0].speed],[Math.hypot(n.x-b.x,n.z-b.z)*600000],.0001)
   }
  }
  check(heard.length===2&&heard.every((e,i)=>e===contacts[i]));
  const [one,two]=contacts.map(e=>e.railTurn),i=Math.floor(one.t);
  if(k===9||spin){
   check(one.t===two.left&&i<one.t&&one.t<two.t&&two.jaw);
   check(k===9?two.t<i+1:two.t>i+1&&two.t<one.t+1);
   const dense=f.slice(0,i+1);dense[i]=f[i].slice();
   for(const p of [one,two])dense.push([p.x,p.z,1]);
   dense.push(f[two.right]);
   const times=[i,one.t,two.t,two.right];
   for(const leg of [2,1,0,1,2]){
    const t=(times[leg]+times[leg+1])/2;
    const p=pos(t),b=pos(t+.00001),n=Math.floor(t);
    const mix=rollMix(f[n],f[n+1],true,0,{audioPan:()=>0},n,t-n);
    near([mix[0].speed],[Math.hypot(b.x-p.x,b.z-p.z)*6e6],.0001);
    near(tapeRoll(f,0,t,true,1.1),tapeRoll(dense,0,i+leg+.5,true,1.1),.00001)
   }
   for(let u=i;u<two.right;u+=.01){
    const b=pos(u),pt=contactPoint(base,f,contacts[1],true);
    check(Math.hypot(b.x-pt.x,b.z-pt.z)>=1.1-1e-6)
   }
   near(tapeRoll(f,0,two.right,true,1.1),tapeRoll(dense,0,i+3,true,1.1),.00001);
   near([pos(two.right).x,pos(two.right).z],[f[two.right][0]/10-25,f[two.right][1]/10-50])
  }
  if(k===258){
   check(one.second===two&&two.jaw);
   const mid=(one.t+two.t)/2,b=pos(mid);
   near([b.x,b.z],[(one.x+two.x)/20-25,(one.z+two.z)/20-50]);
   const dense=f.slice(0,i+1);dense[i]=f[i].slice();
   for(const p of [one,two])dense.push([p.x,p.z,1]);
   dense.push(f[i+1]);
   for(const [t,n] of [[i+1,3],[mid,1.5],[two.t,2],[one.t,1],[mid,1.5]])
    near(tapeRoll(f,0,t,true,1.1),tapeRoll(dense,0,i+n,true,1.1))
  }
  check(!JSON.stringify(tape).includes('paired'));
  check(!ta(st,q,true,true).events.some(e=>e.railTurn))
 }
});
test('local carom folds both axes inside a single tick without moving the saved samples',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 for(const [mode,k,vertical] of [['carom4',250,false],['carom4',279,false],['carom4',315,true],['carom3',202,true],['carom3',450,true]]){
  const cue=k%2,s=nn(mode,10),angle=k*Math.PI/360,power=.9+.01*(k%11);
  s.turn=cue?'p2':'p1';s.bankV=1;
  const q={dx:+Math.sin(angle).toFixed(6),dy:+(-Math.cos(angle)).toFixed(6),v:Math.round(40+800*power+1400*power**2),side:0,top:0};
  const raw=ta(s,q),{events,frames}=raw;
  const [a,b]=events.filter(e=>e.railTurn?.normalSpeed);
  check(a.s===b.s&&a.b===b.b&&a.railTurn.vertical===vertical&&b.railTurn.vertical!==vertical);
  const start=a.railTurn.t,end=b.railTurn.t,i=Math.floor(start),slot=a.b;
  check(start<=end&&end-start<.1&&((start===end)===(k===450)));
  const base={carom:true,cue,balls:s.balls.map(b=>({n:b.id}))},shot={...raw,base,world:true};
  const pos=t=>draw(base,frames,t,true).balls[slot],heard=[],cursor=replayCursor();
  const seek=t=>cursor(shot,t,(type,v,e)=>{if(e===a||e===b)heard.push(e)});
  seek(start-.00001);check(!heard.length);
  for(const e of [a,b]){
   const m=contactPoint(base,frames,e,true),c=pos(m.t);
   near([Math.hypot(m.x-c.x,m.z-c.z),m.energy],[1.1,Math.min(1,e.railTurn.normalSpeed/1600)]);
   seek(m.t);seek(m.t)
  }
  check(heard.length===2&&heard[0]===a&&heard[1]===b);
  if(start<end){
   const mid=(start+end)/2,c=pos(mid),x=pos(start),z=pos(end);
   near([c.x,c.z],[(x.x+z.x)/2,(x.z+z.z)/2]);
   if(cue===slot){
    const mix=rollMix(frames[i],frames[i+1],true,cue,{audioPan:()=>0},i,mid-i);
    near([mix[0].speed],[Math.hypot(z.x-x.x,z.z-x.z)*60/(end-start)],.0001)
   }
  }
  const rot=tapeRoll(frames,slot,end+.01,true,1.1);
  tapeRoll(frames,slot,start-.01,true,1.1);
  near(rot,tapeRoll(frames,slot,end+.01,true,1.1));
  check(!JSON.stringify(raw).includes('normalSpeed'));
  check(!ta(s,q,true,true).events.some(e=>e.railTurn))
 }
});
test('local carom corners keep separate faces, speed and sound across the two contacts',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 for(const [kind,cue,dx,dy,v] of [
  ['carom4',0,.829038,.559193,2098],['carom4',1,.233445,-.97237,2064],
  ['carom3',0,.34202,-.939693,2133],['carom3',1,.688355,-.725374,2240],
  ['carom4',0,.819152,.573576,2169],['carom3',0,-.707107,.707107,2240]
 ]){
  const s=nn(kind,10);s.turn=cue?'p2':'p1';
  const q={dx,dy,v,top:0,side:0},tape=ta(s,q),{events,frames}=tape,[a,b]=events;
  check(a.t==='cush'&&b.t==='cush'&&b.s-a.s<=10);
  if(a.s===b.s){check(a.railTurn.second===b.railTurn);continue}
  check(a.railTurn.vertical!==b.railTurn.vertical&&a.railTurn.t<b.railTurn.t);
  check((a.railTurn.second===b.railTurn)===!cue);
  const base={carom:true,cue,balls:s.balls.map(b=>({n:b.id}))},shot={...tape,base,world:true};
  const cursor=replayCursor(),heard=[];
  const run=t=>cursor(shot,t,(kind,v,r)=>{if(kind==='rail')heard.push(r)});
  const pos=u=>draw(base,frames,u,true).balls[cue];
  for(const e of [a,b]){
   const m=contactPoint(base,frames,e,true),t=m.t,i=Math.floor(t);
   near([Math.hypot(pos(t).x-m.x,pos(t).z-m.z)],[1.1]);
   run(t-.00001);check(!heard.includes(e));run(t);run(t);
   for(const sign of [-1,1]){
    const x=pos(t+sign*.001),z=pos(t+sign*.002);
    const speed=Math.hypot(z.x-x.x,z.z-x.z)*60000;
    const mix=rollMix(frames[i],frames[i+1],true,cue,{audioPan:()=>0},i,t-i+sign*.001);
    near([mix[0].speed],[speed],.0001)
   }
  }
  check(heard.length===2&&heard[0]===a&&heard[1]===b);
  check(!ta(s,q,true,true).events.some(e=>e.railTurn))
 }
});
test('carom roll and cloth speed follow each solver step through the rail on either turn',()=>{
 const html=readFileSync(new URL('../world.html',import.meta.url),'utf8');
 const {nn,ta}=Function(html.slice(html.indexOf('var uh=500'),html.indexOf('var H0={}'))+';return {nn,ta}')();
 const table={audioPan:()=>0};
 for(const [mode,slot,deg] of [['carom4',0,186],['carom4',1,75],['carom3',0,180],['carom3',1,351]]){
  const s=nn(mode,10),a=deg*Math.PI/180,p=.9+.01*(deg%11);
  s.turn=slot?'p2':'p1';
  const round=x=>Math.round(x*1e6)/1e6;
  const shot={dx:round(Math.sin(a)),dy:round(-Math.cos(a)),v:Math.round(40+800*p+1400*p*p)};
  const {events,frames:f}=ta(s,shot),i=Math.ceil(events[0].s/10),start=f[i],path=start.railPath;
  check(events[0].t==='cush'&&path);
  const j=slot*3,at=t=>tapeRoll(f,slot,t,true,1.1);
  // Replay a reference tape with each physical tick as a separate frame.
  const dense=f.slice(0,i+1).map(row=>[row[j],row[j+1],1]);
  for(let n=0;n<10;n++){
   const k=(n*s.balls.length+slot)*2;
   dense.push([path[k],path[k+1],1])
  }
  const bend=start.railTurn,u=(bend.t-i)*10,k=Math.floor(u);
  check(bend.slot===slot&&u>k&&u<k+1);
  dense.splice(i+k+1,0,[bend.x,bend.z,1]);
  const times=Array.from({length:11},(_,n)=>n);
  times.splice(k+1,0,u);
  for(const n of [10,9,4,0,7,1,3,6,2,5,8,4]){
   const [x,z]=dense[i+n],next=dense[i+n+1],phase=(times[n]+times[n+1])/20;
   const v=Math.hypot(next[0]-x,next[1]-z)*60/(times[n+1]-times[n]);
   near(at(i+phase),tapeRoll(dense,0,i+n+.5,true,1.1));
   const mix=rollMix(start,f[i+1],true,slot,table,i,phase)[0];
   near([mix?.speed||0],[v<1.2?0:v])
  }
  near(at(i+1),tapeRoll(dense,0,i+11,true,1.1));
  check(!ta(s,shot,true,true).frames.some(row=>row.railPath))
 }
});
test('flat rebounds reach the rubber and retain rolling speed on both sides of the impact',()=>{
 const src=readFileSync(new URL('../games/billiards/club.mjs',import.meta.url),'utf8');
 const draw=Function(src.slice(src.indexOf('function frame('),src.indexOf('// Frame intervals'))+';return frame')();
 let count=0;
 for(const rule of [8,9])for(const deg of [10,83,90,110,170,180,205,270,321]){
  const s=rack(rule),angle=deg*Math.PI/180,p=.9575;
  s.bankV=2;
  const {frames:f,events}=shoot(s,angle,p),e=events[0];
  if(e.type!=='rail'||e.jaw)continue;
  const t=e.t*60,i=Math.floor(t);
  if(Math.abs(t-Math.round(t))<1e-8)continue;
  const {x,z}=draw(s,f,t,false).balls[0],mark=contactPoint(s,f,e);
  near([Math.hypot(x-mark.x,z-mark.z)],[R]);
  const mix=u=>rollMix(f[i],f[i+1],false,0,{audioPan:()=>0},i,u-i)[0].speed;
  near([mix(t-.001)],[e.v/Math.abs(['left','right'].includes(e.wall)?Math.sin(angle):Math.cos(angle))]);
  check(mix(t+.001)>.78*e.v);
  const split=f.slice(0,i+1).concat([[x,z,0],f[i+1]]);
  const at=u=>tapeRoll(f,0,u,false,R);
  const mid=at(t);at(t+2);near(mid,at(t));
  check(!JSON.stringify(f).includes('turns')&&!JSON.stringify(events).includes('railCentre'));
  check(!shoot({...s,online:true},angle,p).frames.some(row=>row.turns?.some(m=>m.incoming)));
  check(!shoot(s,angle,p,0,0,0,true).events.some(m=>m.railCentre));
  near(mid,tapeRoll(split,0,i+1,false,R));
  count++
 }
 check(count>=8)
});

import {rack,shoot} from '../games/billiards/physics.mjs';
import {rollMix} from '../games/billiards/impact.mjs';
test('a number stays still until its own hit even at an integer frame or on rewind',()=>{
 let integer=false;
 for(const rule of [8,9])for(const angle of [0,.018*Math.sin(13),-.012]){
  const s=rack(rule),{frames}=shoot(s,angle,.57+.43/22);
  const paths=frames.firstHit.paths;
  check(paths.length>1);
  paths.forEach((path,j)=>{
   if(!j||!path.length)return;
   const t=path[0].t;
   if(Number.isInteger(t))integer=true;
   const at=t=>tapeRoll(frames,j,t,false,R);
   near(at(t),[0,0,0,1]);
   const later=at(t+2);
   near(at(t-.001),[0,0,0,1]);
   near(at(t+2),later)
  })
 }
 check(integer)
});
test('the rolling pitch changes with the visible transfer of speed, not the full-frame average',()=>{
 for(const rule of [8,9])for(const offset of [0,.6,-1]){
  const s=rack(rule);Object.assign(s,{shots:1,bankV:2,hand:false});
  s.balls.slice(2).forEach(b=>b.out=true);
  Object.assign(s.balls[1],{x:offset,z:10});
  const {frames}=shoot(s,0,.7),hit=frames.firstHit,i=Math.floor(hit.t);
  const mix=t=>rollMix(frames[i],frames[i+1],false,0,{audioPan:()=>0},i,t-i,null,frames.bank,hit);
  check(mix(hit.t-.0001)[1]===null);
  near(tapeRoll(frames,1,hit.t,false,R),[0,0,0,1]);
  const after=mix(hit.t+.0001),next=frames[i+1];
  const speed=(j,x,z)=>Math.hypot(next[j]-x,next[j+1]-z)*60/(i+1-hit.t);
  near(after.map(m=>m.speed),[speed(0,hit.ax,hit.az),speed(3,hit.bx,hit.bz)]);
  const mid=(hit.t+i+1)/2;
  near(tapeRoll(frames,1,mid,false,R),tapeRoll([[hit.bx,hit.bz,0],next.slice(3,6)],0,.5,false,R))
 }
});
test('an out-and-back turn follows the rail even with equal endpoints',()=>{
 const f=[[0,0,0],[0,0,0]];
 f.bank={slot:0,t:.45,x:R,z:0};
 near(tapeRoll(f,0,.45,false,R),[0,0,-Math.sin(.5),Math.cos(.5)]);
 near(tapeRoll(f,0,1,false,R),[0,0,0,1])
});
test('tiny rack separation corrections never boost the cloth speed past the incoming cue',()=>{
 const s=rack(9),k=65,p=.57+(k%23)*.43/22;
 const {frames:f}=shoot(s,.018*Math.sin(k*13),p),first=f.firstHit;
 for(let j=0;j<100;j++){
  const t=first.t+.00005+j*.031,i=Math.floor(t);
  const mix=rollMix(f[i],f[i+1],false,0,{audioPan:()=>0},i,t-i,null,f.bank,first);
  check(mix.every(m=>!m||m.speed<=first.speed+1e-6))
 }
});

function near(a,b,eps=2e-6){if(a.length!==b.length||a.some((v,i)=>Math.abs(v-b[i])>eps||!Number.isFinite(v)))throw Error(`mismatch ${a} vs ${b}`)}
function check(v){if(!v)throw Error("assertion failed")}
test('break paint and sound share bounded contact paths, including tight secondary hits',()=>{
 for(const [rule,k] of [[8,74],[9,18],[9,34],[9,65],[9,169],[8,511],[8,464]]){
  const state=rack(rule),angle=k<110?.018*Math.sin(k*13):.039*Math.sin(k*7.9);
  const power=k<110?.57+(k%23)*.43/22:.48+(k%97)*.52/96;
  const {frames,events}=shoot(state,angle,power),first=frames.firstHit;
  for(const [j,path] of first.paths.entries()){
   if(!path.length)continue;
   if(j)near([path[0].x,path[0].z],[state.balls[j].x,state.balls[j].z]);
   const t=Math.floor(path.at(-1).t)+1,next=frames[t];
   const knots=path.concat({t,x:next[3*j],z:next[3*j+1]});
   for(let i=1;i<knots.length;i++){
    const a=knots[i-1],b=knots[i];
    check(b.t>a.t&&Math.hypot(b.x-a.x,b.z-a.z)<=(b.t-a.t)*first.speed/60+1e-7)
   }
  }
  for(const e of events){
   if(!e.contact)continue;
   const point=n=>first.paths[state.balls.findIndex(b=>b.n===n)].find(p=>Math.abs(p.t-e.t*60)<1e-9);
   const a=point(e.from),b=point(e.n),c=e.contact;
   near([a.x,a.z,b.x,b.z],[c.ax,c.az,c.bx,c.bz]);
   check(Math.abs(Math.hypot(a.x-b.x,a.z-b.z)-2*R)<.01)
  }
  check(!JSON.stringify(frames).includes('firstHit')&&!JSON.stringify(events).includes('"contact"'));
  check(!shoot({...state,online:true},angle,power).frames.firstHit)
 }
});
test("initial pose",()=>near(tapeRoll([[0,0,0],[1,0,0]],0,0,false,R),[0,0,0,1]));
test("straight quarter turn",()=>near(tapeRoll([[0,0,0],[Math.PI*R/2,0,0]],0,1,false,R),[0,0,-Math.SQRT1_2,Math.SQRT1_2]));
test("side quarter turn",()=>near(tapeRoll([[0,0,0],[0,Math.PI*R/2,0]],0,1,false,R),[Math.SQRT1_2,0,0,Math.SQRT1_2]));
test("fractional frame",()=>near(tapeRoll([[0,0,0],[Math.PI*R,0,0]],0,.5,false,R),[0,0,-Math.SQRT1_2,Math.SQRT1_2]));
test("direct seek equals sequential playback",()=>{const f=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,0]],g=f.map(a=>a.slice());const a=tapeRoll(f,0,3.6,false,R);for(let i=0;i<=3;i++)tapeRoll(g,0,i,false,R);near(a,tapeRoll(g,0,3.6,false,R))});
test("rewind and repeat",()=>{const f=[[0,0,0],[2,0,0],[2,3,0],[1,3,0]];const a=tapeRoll(f,0,1.5,false,R);tapeRoll(f,0,3,false,R);near(a,tapeRoll(f,0,1.5,false,R))});
test("world and independent tape units",()=>{const f=[[0,0,0],[1,2,0],[3,2,0]];const g=f.map(([x,z])=>[(x+25)*10,(z+50)*10,1]);near(tapeRoll(f,0,1.7,false,R),tapeRoll(g,0,1.7,true,R))});
test("potted ball does not roll across hidden teleport",()=>{const f=[[0,0,0],[2,0,0],[25,50,1],[-20,20,1]];near(tapeRoll(f,0,1,false,R),tapeRoll(f,0,3,false,R))});
test("ball in hand invisible transition does not roll",()=>near(tapeRoll([[100,100,1],[0,0,0]],0,1,false,R),[0,0,0,1]));
test("separate balls",()=>{const f=[[0,0,0,0,0,0],[0,0,0,0,2,0]];near(tapeRoll(f,0,1,false,R),[0,0,0,1]);check(Math.abs(tapeRoll(f,1,1,false,R)[0])>.5)});
test("long tape remains normalized",()=>{const f=Array.from({length:4000},(_,i)=>[Math.sin(i*.07)*20,Math.cos(i*.09)*20,0]);const q=tapeRoll(f,0,3999,false,R);check(Math.abs(Math.hypot(...q)-1)<2e-6)});
test("tape remains unchanged and time is bounded",()=>{const f=[[0,0,0],[2,2,0]],before=JSON.stringify(f);near(tapeRoll(f,0,1,false,R),tapeRoll(f,0,900,false,R));near(tapeRoll(f,0,-2,false,R),[0,0,0,1]);check(before===JSON.stringify(f))});
