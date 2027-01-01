import {clarity,focusArt,screenTime} from './event-fade.mjs?v=1';
import {paintBirds} from './reactions.mjs?v=11';
import {pen,ink,cream,gold,teal,ease,beat,clamp} from './ink.mjs?v=1';
import {courtesy,referee,gettingUp} from './cast.mjs?v=1';
const wave=Math.sin,turn=Math.PI*2;
function eyes(p,x,y,blink,look=0,gap=10,color=cream){
 for(const side of [-1,1]){
  const u=x+side*gap*.5;
  if(blink>.84){p.line(u-3,y,u+2.5,y+side,ink,1.6);continue}
  p.oval(u,y,3.6,4.4*(1-blink),color,ink,1.15);
  p.oval(u+look,y+.35,1.7,2.8*(1-blink),ink,null);
  p.oval(u+look+.58,y-.97,.72,.68,'#fff',null)
 }
}
function snail(p,u){
 const {g,path,oval,line,base,grad}=p,phase=u*27;
 const stretch=wave(phase)*2.8,look=beat(u,.31,.44,.56,.67);
 base(0,22,36);
 for(let j=0;j<5;j++)oval(-42-j*11,22,4.4-.65*j,1.23,'#bdf9e4b4',null);
 g.save();g.translate(stretch,0);
 path('M-37 17 Q-22 13 -6 9 Q8 3 12 -7 L24 -6 Q28 7 16 14 L27 17 Q33 23 15 22 H-25 Q-37 21 -37 17',grad(-4,21,'#f8efaa','#a5dc69'));
 path('M-24 18 Q-4 18 15 17',null,'#66975b',1.1);
 g.save();g.translate(21,1);g.rotate(-.18*look+.14*wave(phase)*.5);
 for(const s of [-1,1]){
  const x=s*7.5,y=-15+s*wave(phase)*2;
  line(s*2,-2,x,y,ink,3.5);line(s*2,-2,x,y,'#bfec8f',1.5);
  oval(x,y,5.5,5.7,'#fff7e4');oval(x+1.2-look*2,y+1.8*look,2.45,3,ink,null);oval(x+1-look*2,y-1,1,1,'white',null)
 }
 path('M-9 -6 Q-4 -13 6 -8 Q18 -3 7 5 Q-2 9 -7 5','#ceee83');
 line(5,1,8,0,ink,1.4);oval(-2,2,2,1.5,'#ff9177',null);g.restore();g.restore();
 g.save();g.translate(-7-stretch*.43,0);g.rotate(.075*wave(phase));
 oval(0,0,19,19,grad(-19,17,'#ffdc74','#f69137','#ad4a27'),ink,2.4);
 path('M7 16 C-10 24 -25 1 -12 -10 C1 -22 20 -4 9 6 C0 16 -11 5 -5 -2 Q0 -7 3 0',null,'#8c4329',3.4);
 path('M-14 -9 Q-7 -17 3 -15',null,'#fff3ab',2.15);
 g.restore()
}
function turtle(p,u){
 const {g,path,oval,line,base,grad}=p,step=u*42,blink=beat(u,.61,.645,.66,.69);
 base(0,23,34);g.save();g.translate(0,1.5*wave(step*2));
 path('M-21 5 L-35 3 Q-35 11 -20 11','#80b968');
 for(const i of [-1,1])for(const j of [-1,1]){
  const k=wave(step+i*j*1.67);
  oval(i*14+k*6,15+j*2,5.4,7.7,j>0?'#87cd79':'#529258',ink,1.8,-.55*k)
 }
 g.save();g.translate(23,-1+2.6*wave(step));g.rotate(-.23*beat(u,.33,.5,.62,.73));
 oval(2,0,12,10,grad(-10,10,'#d3f896','#60b567'));
 oval(6,-3,3.75,Math.max(.4,4.2*(1-blink)),cream);
 if(blink<.6)oval(7,-2,1.85,2.7,ink,null);
 path('M5 4 Q8 7 12 3',null,ink,1.2);g.restore();
 path('M-27 10 C-25 -23 -4 -24 8 -16 Q19 -11 22 10 Z',grad(-19,12,'#87e69b','#188475','#103742'),ink,2.3);
 path('M-17 -2 L-4 -11 L8 -6 L12 6 L-2 9 L-14 8 Z M-4 -11 V-18 M-17 -2 L-23 -4 M8 -6 L14 -9 M12 6 L20 3',null,'#114d48',2.3);
 path('M-25 7 Q-3 12 21 6 Q27 9 22 13 Q-2 19 -27 13 Q-31 11 -25 7',gold);
 for(let j=0;j<3;j++)line(-32-j*8,6-j*6,-45-j*10+wave(step)*3,6-j*6,cream,1.7);
 g.restore()
}
function cat(p,u){
 const {g,path,oval,line,base}=p,step=wave(u*35);
 const back=beat(u,.32,.47,.63,.76),blink=beat(u,.51,.536,.552,.59);
 const walk=1-back;
 base(0,27,38);g.save();g.translate(0,walk*1.7*Math.cos(u*70));
 g.beginPath();g.moveTo(-17,6);g.bezierCurveTo(-45,2,-20,-30,-38+wave(13*u)*5,-22);
 p.finish(null,ink,8);g.strokeStyle='#56647b';g.lineWidth=2;g.stroke();
 for(const s of [-1,1])for(const f of [-1,1]){
  const x=14*s+step*f*s*walk*6;
  line(14*s,11,x,22,ink,6.6);oval(x+1.8,23,5.7,2.75,f>0?ink:'#3e4566',ink,1.7)
 }
 oval(0,7,22,12,'#1c2339',ink,2);
 path('M-12 3 Q0 -4 10 3',null,'#454c6a',2.25);
 g.save();g.translate(17-7*back,-7);g.rotate(-.16+.28*back);
 path('M-16 -1 L-17 -20 L-5 -13 Q1 -15 7 -12 L17 -19 L16 -2 Q23 15 3 16 Q-21 16 -16 -1','#182137',ink,2.3);
 path('M-14 -9 L-14 -15 L-8 -11 M10 -11 L15 -15 L14 -8','#eb897d',null);
 g.save();g.translate(5-11*back,2*back);
 eyes(p,0,0,blink,1.16-2.32*back,12,'#ffdb72');
 path('M-2 5 H2 L0 7','#ffb4a0',null);
 for(const s of [-1,1])for(const y of [4,8])line(s*9,5+y*.2,s*19,y,'#e6dcbe',1);
 g.restore();g.restore();
 oval(14,9,6.3,6.4,'#fdedcf',ink,1.75);g.fillStyle=ink;g.textAlign='center';g.font='bold 10px Arial';g.fillText('8',14,12);
 g.restore()
}
function paper(p,u){
 const {g,path,line,box}=p;
 for(let i=0;i<3;i++){
  g.save();g.translate(-30-42*((u*5+i/3)%1),-16+i*15);
  line(-24,0,9,0,'#f6ebd8ca',1.4);line(-9,4,17,4,'#f6ebd886',1);g.restore()
 }
 g.save();g.rotate(-.12+u*turn*2+.53*wave(19*u));
 g.transform(1,.16*wave(u*21),.31*wave(u*32),1,0,0);
 path('M-23 -21 Q-5 -15 2 -20 L26 -16 L22 18 Q8 11 0 16 Q-9 20 -28 14 Z',cream);
 line(1,-17,-1,14,'#9ca1a6',1.2);
 box(-20,-15,18,5,1,ink,null);box(4,-13,17,4,1,'#a83e32',null);box(4,-5,7,10,1,'#65748a',null);
 for(let j=0;j<6;j++){line(-21,-6+3.4*j,-6,-6+3.4*j,ink,1.2);line(j<4?14:4,-5+3*j,19,-4+3*j,ink,1.16)}
 g.restore()
}
function spirit(p,u,corner){
 const {g,path,oval,line,grad,glint}=p;
 const bob=wave(17*u);
 g.save();g.translate(0,corner?bob*3:18-41*ease(u)+bob*2);g.rotate(.08*bob);
 const glow=g.createRadialGradient(0,0,0,0,0,32);
 glow.addColorStop(0,'#bdffffdc');glow.addColorStop(1,'#b8f8ff00');
 oval(0,1,33,34,glow,null);
 if(!corner){
  for(const s of [-1,1]){
   g.save();g.scale(s,1);g.translate(13,0);g.rotate(bob*.35);
   path('M0 4 Q1 -8 19 -9 Q22 -1 12 0 L16 3 Q11 10 2 7','#d8ffff','#347791',1.5);g.restore()
  }
  oval(0,-21,12,3.2,null,gold,2.8)
 }
 path('M-16 4 C-18 -23 18 -24 16 4 L18 18 Q11 12 8 16 Q4 22 0 17 Q-5 11 -10 17 L-17 19 Z',
  grad(-16,19,cream,'#dcfdff','#94deffca'),'#2b637a',1.7);
 eyes(p,0,-1,beat(u,.23,.26,.28,.31),corner?-1:0,12);
 if(corner)path('M-4 6 Q0 10 5 5',null,ink,1.5);else oval(0,7,2.3,2.4,'#314259',null);
 line(-10,6,-10,10+2*bob,'#6acaf7',2.1);
 glint(22,-12,4.5+2*bob);glint(-24,-17,4-bob);g.restore()
}
function fizzle(p,u){
 const {g,base,path,box,glint,oval,line}=p;
 base(0,30,25);g.save();g.translate(0,21);
 g.rotate(-.5+.58*beat(u,0,.19,.3,.63));
 path('M-13 -20 H13 L4 9 H-4 Z','#d34249');
 for(const [a,b] of [[-17,11],[-9,8],[0,5]])line(-b,a+4,b,a,gold,4);
 box(-15,-23,30,6,2,'#c93445');g.restore();
 for(let i=0;i<14;i++){
  const t=clamp((u-.21-i*.012)/.60);
  if(t<=0)continue;
  const x=(i%2?1:-1)*(7+32*((i*37)%17)/17)*t;
  const y=1-4*(20+14*wave(i*2))*t*(1-t)+29*t;
  g.save();g.translate(x,y);g.rotate(t*9+i);box(-3,-1.6,6,3.2,.5,[gold,'#ff8486',teal,cream][i%4],null);g.restore()
 }
 const fade=beat(u,.29,.42,.57,.84);
 if(fade){
  g.save();g.globalAlpha*=fade;
  for(let i=0;i<3;i++)oval(-7+i*6,-10-i*5-(u-.29)*23,4+i,3+i,'#edebe2a9',null);
  glint(-15,-3,6*(1-ease((u-.33)/.15)));g.restore()
 }
}
function net(p,u){
 const {g,base,path,line,oval,box}=p;
 base(14,22,46);
 g.save();g.translate(9,0);const surge=beat(u,.44,.52,.54,.76);
 g.transform(1,0,-.12*surge,1,0,0);
 path('M-16 20 V-19 H21 V20 L35 20 L22 -18','#1734465c',cream,3.4);
 for(let x=-13;x<22;x+=6)line(x,-17,x+3*surge,19,'#ffffffa4',1);
 for(let y=-13;y<21;y+=6)line(-14,y,20,y,'#ffffffa4',1);
 line(-17,20,35,20,cream,2.7);g.restore();
 const t=clamp((u-.09)/.39);
 g.save();g.translate(-70+94*t-10*ease((u-.48)/.17),11-55*t*(1-t)-15*surge);g.rotate(t*14);
 oval(0,0,8.8,8.8,cream,ink,1.6);path('M0 -4 L4 -1 L3 3 L-3 3 L-4 -1 Z',ink,null);
 for(let i=0;i<5;i++){g.rotate(turn/5);line(0,-4,0,-8,ink,1.18)}g.restore();
 const yes=ease((u-.49)/.13);
 if(yes){
  g.save();g.scale(yes,yes);g.translate(0,-26);g.rotate(-.092);box(-24,-10,48,19,7,gold,ink,2);
  g.textAlign='center';g.font='900 13px system-ui';g.fillStyle=ink;g.fillText('골인!',0,5);g.restore()
 }
}
function boomerang(p,u){
 const {g,path,glint,base}=p;
 const z=.75+.25*Math.cos(turn*u);
 base(0,26,19*z,z);g.save();g.scale(z,z);g.rotate(u*turn*4.6);
 path('M-23 9 Q0 -24 10 -15 L26 9 Q26 17 19 14 L2 -2 Q-1 -5 -4 -1 L-19 16 Q-27 19 -23 9',gold,ink,2.2);
 path('M-17 3 L-11 8 M-12 -2 L-7 3 M16 -5 L10 0 M20 1 L15 5',null,'#d25130',3);
 g.restore();glint(-29,-11,5*beat(u,.77,.84,.9,.98))
}
const painters={turtle,snail,cat,paper,net,whirl:boomerang,ghost:(p,u)=>spirit(p,u,false),boo:(p,u)=>spirit(p,u,true),
 fizzle,bow:courtesy,polish:referee,seat:gettingUp};
export const cues={cat:.49,turtle:.39,snail:.4,paper:.31,net:.5,whirl:.31,ghost:.27,boo:.28,
 fizzle:.32,bow:.5,polish:.44,seat:.32,crow:.47};
export function paintComic(g,name,u,w,level=0){
 const draw=painters[name];if(!draw)return;
 const p=pen(g),path=w+90;
 let x=w/2,y=48;
 if(name==='cat'){
  const pause=u<.38?u/.76:u<.65?.5:.5+(u-.65)/.7;
  x=-45+path*pause
 }else if(name==='paper'){x=-36+path*u;y+=10*wave(11*u)}
 else if(name==='snail'||name==='turtle'){
  x=-43+path*(.04+.92*u);
  if(name==='turtle'){
   const t=ease((u-.02)/.9);
   const ox=w*.33+Math.min(w*.31,105)*t;
   p.base(ox,72,12);p.oval(ox,65,8,8,cream,ink,1.2);p.oval(ox+4*wave(9*t),63,1.9,2,'#c23635',null)
  }
 }else if(name==='whirl'){
  x=w*(.12+.76*(.5-.5*Math.cos(turn*u)));y-=16*wave(turn*u)
 }else if(name==='boo'){x=w+28-72*beat(u,0,.24,.78,1)}
 g.save();g.translate(x,y);
 g.globalAlpha*=beat(u,0,.09,.89,1);
 draw(p,u,level);g.restore();return x
}

// Reserve a narrow strip clear of the score and power controls. Prefer
// empty cloth. Give the cue ball priority on a very crowded small screen.
export function freeLane(w,h,top,bottom,avoid=[],modal,local=false){
 const height=Math.max(1,h);
 const unit=Math.min(1.23,Math.max(.6,Math.min(w/370,height/600)));
 const band=Math.min(96*unit,Math.max(45,bottom-top),height);
 const width=Math.min(w,local?band*1.88:Math.min(680,Math.max(360,w*.65)));
 const centers=local?[.75,.25,.5]:[.5];
 const lo=Math.max(0,Math.min(height-band,top)),hi=Math.max(lo,Math.min(height-band,bottom-band));
 let best=Infinity,y=lo,x=0;
 for(const center of centers)for(let i=0;i<=24;i++){
  const left=Math.max(0,Math.min(w-width,center*w-width/2));
  const Y=lo+(hi-lo)*i/24;
  let cost=i*.11;
  for(const ball of avoid){
   if(ball.x<left-18||ball.x>left+width+18)continue;
   const delta=Math.abs(Y+band/2-ball.y);
   if(delta<band*.48+14)cost+=(ball.cue?60:8)*(1-delta/(band+30));
  }
  if(modal&&Y+band>modal.top&&Y<modal.bottom)cost+=50;
  if(cost<best){best=cost;y=Y;x=left}
 }
 return {x:Math.round(x),y:Math.round(y),w:Math.round(width),h:Math.round(band)}
}
// Use the actual CSS lane, including the offset of a corner visitor.
// Keep a little signal on the opposite side even at the screen edge.
export function comicPan(lane,x,width,screen){
 const pos=2*(lane.x+lane.w*x/width)/screen-1;
 return Number.isFinite(pos)?Math.max(-.82,Math.min(.82,pos)):0
}
export function comicTiming(name,relaxed=true){
 const span=screenTime(name==='crow'?'crow':'comic',relaxed);
 return {delay:300,span,cue:cues[name]??.4}
}
// Store only the names of cameos that reached the visible part of the cut.
// Keep independent keys so simultaneous tabs cannot erase each other's finds.
export const scenes=[
 ['net','골인!','공 두 개 사이를 빠져나갔어요.'],
 ['whirl','부메랑','쿠션을 세 번 이상 돌고 출발점 근처로 돌아왔어요.'],
 ['boo','포켓 유령','포켓 입구에서 공이 튕겨 나왔어요.'],
 ['crow','까마귀','흰 공이 다른 공을 비껴갔어요.'],
 ['turtle','거북이','약하게 친 흰 공이 쿠션에 닿기 전에 멈췄어요.'],
 ['snail','달팽이','바로 옆에 있는 공을 놓쳤어요.'],
 ['cat','고양이','8번 공을 먼저 넣어 경기가 끝났어요.'],
 ['paper','날리는 신문','강하게 친 공이 쿠션을 여러 번 맞았어요.'],
 ['ghost','날개 달린 유령','흰 공만 포켓에 들어갔어요.'],
 ['fizzle','김빠진 폭죽','코앞의 승부구를 놓쳤어요.'],
 ['bow','감사의 인사','상대에게 쉬운 공을 남겼어요.'],
 ['polish','심판의 안경','연달아 파울이 나왔어요.'],
 ['seat','기다리다 벌떡','한참 고민한 샷이 빗나갔어요.']
];
export function sceneAlbum(storage){
 const seen=new Set(),prefix='ojjuda.billiards.cameo.v1.';
 let saved=true;
 function refresh(){
  for(const [id] of scenes){
   try{if(storage.getItem(prefix+id)==='1')seen.add(id)}catch{break}
  }
 }
 refresh();
 return {
  get saved(){return saved},
  get count(){return seen.size},
  has:id=>seen.has(id),refresh,
  discover(id){
   if(seen.has(id)||!scenes.some(row=>row[0]===id))return false;
   seen.add(id);
   try{storage.setItem(prefix+id,'1')}catch{saved=false}
   return true
  }
 }
}
export function showAlbum(root,album,expanded){
 album.refresh();
 root.querySelector('summary').textContent='장면 도감 · '+album.count+'/'+scenes.length+' 발견';
 if(!expanded)return;
 const doc=root.ownerDocument,list=root.querySelector('ol');
 root.querySelector('p').textContent='직접 친 샷에서 본 장면이 열려요. 별표는 희귀 장면이에요.'+(album.saved?'':' 이 창에서만 유지돼요.');
 list.replaceChildren(...scenes.map(([id,name,detail],i)=>{
  const li=doc.createElement('li'),title=doc.createElement('strong'),info=doc.createElement('span');
  const found=album.has(id);
  title.textContent=(i<3?'★ ':'')+(found?name:'미발견');
  info.textContent=found?detail:['두 공 사이','여러 번의 쿠션','포켓 가장자리'][i]||'';
  li.append(title,info);
  if(!found)return li;
  li.className='found';
  const tile=doc.createElement('canvas');tile.width=336;tile.height=192;tile.setAttribute('aria-hidden','true');
  const g=tile.getContext('2d');
  if(g){
   g.scale(2,2);
   if(id==='crow')paintBirds(g,1,1.2,168);
   else paintComic(g,id,id==='net'?.68:.5,168);
   li.prepend(tile)
  }
  return li
 }))
}
export function playComic(effect,view,call,{relaxed=true,level=0,avoid=[],corners=[],light=false,onShown}={}){
 const {document,innerWidth:w,innerHeight:h,performance}=view;
 if(!view.CanvasRenderingContext2D||document.hidden||view.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return ()=>{};
 const {name,birds}=effect;
 const rect=selector=>document.querySelector(selector)?.getBoundingClientRect();
 const head=rect('header'),foot=rect('footer'),modal=rect('dialog[open]');
 const top=head&&head.height<h*.44?head.bottom+4:4;
 const bottom=foot&&foot.height<h*.44?foot.top-4:h-4;
 const local=['polish','seat','fizzle','ghost','bow','net','boo'].includes(name);
 const lane=freeLane(w,h,top,bottom,avoid,modal,local);
 // Aim for an actual visible corner at the current camera angle.
 const perch=birds===3&&!modal&&corners.find(({x,y})=>
  x>=30&&x<w-30&&y>=top+.76*lane.h&&y<bottom-.13*lane.h&&
  !avoid.some(ball=>Math.hypot(ball.x-x,ball.y-y+18)<45));
 if(perch)lane.x=Math.max(0,Math.min(w-lane.w,perch.x-.84*lane.w));
 const el=document.createElement('canvas'),d=Math.min(view.devicePixelRatio||1,light?1.25:2);
 el.setAttribute('aria-hidden','true');el.dataset.billiard='miss';el.dataset.action=name;
 el.style.cssText='position:fixed;inset:auto;left:'+lane.x+'px;top:'+lane.y+'px;margin:0;padding:0;border:none;pointer-events:none;width:'+lane.w+'px;height:'+lane.h+'px;background:transparent;z-index:9999';
 el.width=Math.round(lane.w*d);el.height=Math.round(lane.h*d);
 const g=el.getContext('2d');if(!g)return ()=>{};
 const scale=el.height/96,width=el.width/scale;
 g.scale(scale,scale);
 if(el.showPopover)el.popover='manual';
 document.body.append(el);
 try{el.showPopover?.()}catch{el.removeAttribute('popover')}
 const {span,delay,cue}=comicTiming(name,relaxed);
 focusArt(el,0);
 const start=performance.now();
 let raf,sound,called=false,stopped=false,last=-100;
 function stop(){
  if(stopped)return;
  stopped=true;view.cancelAnimationFrame(raf);el.remove();sound?.stop?.()
 }
 function tick(now){
  const u=(now-start-delay)/span;
  if(stopped||document.hidden||u>=1||Math.abs(w-view.innerWidth)>40||Math.abs(h-view.innerHeight)>Math.max(160,h*.28))return stop();
  if(u>=0&&(!light||now-last>=32)){
   last=now;focusArt(el,clarity(u),light?1.6:4);
   g.clearRect(0,0,width,96);
   let x;
   if(birds){
    g.save();g.translate(0,9);
    if(perch){
     const shift=(perch.y-lane.y-lane.h*73/96)*ease(u/.39);
     el.style.transform='translateY('+shift+'px)';
    }
    x=paintBirds(g,birds,u*2.7,width,perch?(perch.x-lane.x)*width/lane.w:undefined);g.restore()
   }else x=paintComic(g,name,u,width,level);
   // No unlock for a canceled lead-in, hidden tab or a skipped animation.
   if(onShown&&u>=Math.max(cue,.35)&&u<.75&&el.isConnected){
    onShown(name);onShown=null
   }
   if(!called&&u>=cue&&u<cue+.16){
    called=true;sound=call?.(name,comicPan(lane,x,width,view.innerWidth))
   }else if(sound)sound.move?.(comicPan(lane,x,width,view.innerWidth))
  }
  raf=view.requestAnimationFrame(tick)
 }
 raf=view.requestAnimationFrame(tick);
 return stop
}
