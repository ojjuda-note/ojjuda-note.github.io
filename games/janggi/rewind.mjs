// The board has already been restored when this is called. Rebuild only
// the plies that were actually removed and check the entire result against
// the old position before drawing a frame. This never edits the history.
import {paceOf} from './cinema-time.mjs?v=20270102-jg28';

const {max,min,round,PI,sin,cos}=Math;
const clamp=t=>min(1,max(0,t));
const smooth=t=>{const u=clamp(t);return u*u*(3-2*u)};
const equal=(a,b)=>a?.pass?!!b?.pass:!!a&&!!b&&!b.pass&&a.f===b.f&&a.t===b.t;
const matches=(a,b)=>a.length===90&&a.length===b.length&&a.every((stone,i)=>stone===b[i]);
export function rewindPlan(game,previous,rules,pace){
 if(!previous||!game||game.over||game.kind!=='janggi'||game.reviewArchive||game.watching)return null;
 const n=game.moves.length,delta=previous.moves.length-n;
 if(delta<1||delta>2||game.moves.some((m,i)=>!equal(m,previous.moves[i])))return null;
 const speed=paceOf(pace),rewind=[];
 let pos=game.s;
 for(const m of previous.moves.slice(n)){
  const legal=rules.find(pos,m,true);
  if(!legal)return null;
  const before=pos.b.slice();
  pos=rules.apply(pos,legal);
  const {f,t,pass}=legal;
  const distance=pass?0:Math.hypot(f%9-t%9,Math.floor(f/9)-Math.floor(t/9));
  const duration=round((pass?357:478+min(178,26*distance))/speed);
  rewind.unshift({before,f,t,pass:!!pass,duration});
 }
 if(!matches(pos.b,previous.s.b)||pos.t!==previous.s.t)return null;
 let elapsed=round(125/speed);
 for(const step of rewind){
  step.start=elapsed;
  elapsed+=step.duration;
 }
 return {rewind,duration:elapsed+round(157/speed),initial:n+delta,final:n};
}

export function trackAt(rewind,elapsed,total){
 const i=rewind.length>1&&elapsed>=rewind[1].start?1:0;
 const step=rewind[i],u=clamp((elapsed-step.start)/step.duration);
 const t=1-u;
 const k=clamp(t/.8);
 const dissolve=smooth((t-.62)/.24);
 return {i,u,travel:k*k*(3-2*k),height:4*(1-k)*k,
  restore:1-dissolve,signal:smooth(elapsed/101)*smooth((total-elapsed)/129),
  progress:clamp(elapsed/total)};
}

// The reverse tail of the game's real placement recording is mixed with
// short bands of tape noise. It uses the existing effects volume and mute.
export function rewindSound(tape,sample,rate=24000){
 const n=Math.ceil(rate*tape.duration/1000),sound=new Float32Array(n);
 const channel=sample?.getChannelData?.(0);
 let seed=78923,mid=0,low=0;
 for(let i=0;i<n;i++){
  const clock=1000*i/rate,phase=clock/tape.duration;
  const edge=smooth(clock/48)*smooth((tape.duration-clock)/109);
  const random=(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648-1;
  const flutter=.62+.29*sin(2*PI*(clock*.033+.57*phase*phase));
  const peak=Math.max(0,cos(phase*PI*4))**12;
  mid+=(random-mid)*(.25+.32*phase);
  low+=(mid-low)*.05;
  sound[i]=edge*(mid-low)*(.167*flutter+.124*peak);
 }
 if(channel)for(const step of tape.rewind){
  if(step.pass)continue;
  const stop=round((step.start+step.duration*.43)*rate/1000);
  const limit=min(stop,round(rate*.194));
  for(let k=0;k<limit;k++){
   const j=round(k*sample.sampleRate/rate*(1.14+k/limit*.36));
   if(j>=channel.length)break;
   sound[stop-k]+=channel[j]*.44*(1-k/limit)*smooth(k/(rate*.008));
  }
 }
 return sound;
}

function spool(tape,audio){
 if(!audio||audio.context.state!=='running')return;
 const {context,bus,sample}=audio;
 const pcm=rewindSound(tape,sample);
 const buffer=context.createBuffer(1,pcm.length,24000);
 buffer.copyToChannel(pcm,0);
 const source=context.createBufferSource();
 source.buffer=buffer;source.connect(bus);source.start();
 source.onended=()=>source.disconnect();
 return ()=>{source.stop();source.disconnect()};
}

// Use the original vector art for 2D. The same phase function drives the
// worker's 3D pieces so that pass, capture and a double undo stay in sync.
const ns='http://www.w3.org/2000/svg';
function svgNode(parent,name,attributes={}){
 const item=document.createElementNS(ns,name);
 for(const [key,value] of Object.entries(attributes))item.setAttribute(key,value);
 parent.append(item);return item;
}
let uid=0;
function vectorLayer(svg,tape){
 const spots=new Map(),models=new Map();
 for(const mark of svg.querySelectorAll('circle[data-i]')){
  spots.set(+mark.dataset.i,[+mark.getAttribute('cx'),+mark.getAttribute('cy')]);
 }
 for(const stone of svg.querySelectorAll('.bd-pc'))models.set(stone.dataset.piece,stone);
 const plane=svgNode(svg,'g',{'aria-hidden':'true','pointer-events':'none',class:'jg-reverse-art'});
 const tag='jg-tape-'+(++uid);
 const layer=svgNode(plane,'g',{id:tag});
 const translate=(x,y)=>'translate('+x+' '+y+')';
 function copy(key,at){
  const element=models.get(key)?.cloneNode(true);
  if(!element)return;
  element.removeAttribute('class');element.removeAttribute('data-piece');element.removeAttribute('data-sq');
  element.setAttribute('transform',translate(...spots.get(at)));
  layer.append(element);return element;
 }
 let index=-1,moving,taken,from,to;
 const lines=[];
 for(let i=0;i<2;i++){
  const clip=svgNode(plane,'clipPath',{id:tag+'-clip'+i});
  const rect=svgNode(clip,'rect',{x:0,y:0,width:356,height:i?3:9});
  const strip=svgNode(plane,'g',{'clip-path':'url(#'+tag+'-clip'+i+')'});
  const echo=svgNode(strip,'use',{href:'#'+tag,opacity:.81});
  lines.push({rect,echo});
 }
 function draw(state,elapsed){
  const {i,travel,height,restore,signal,progress}=state;
  const step=tape.rewind[i];
  if(index!==i){
   index=i;layer.replaceChildren();moving=taken=null;
   step.before.forEach((key,j)=>{
    if(key&&(step.pass||j!==step.f&&j!==step.t))copy(key,j);
   });
   if(!step.pass){
    from=spots.get(step.f);to=spots.get(step.t);
    if(step.before[step.t])taken=copy(step.before[step.t],step.t);
    moving=copy(step.before[step.f],step.f);
   }
  }
  if(moving){
   const x=from[0]+(to[0]-from[0])*travel,y=from[1]+(to[1]-from[1])*travel-4.15*height;
   moving.setAttribute('transform',translate(x,y)+' scale('+(1+.074*height)+')');
   if(taken)taken.setAttribute('transform',translate(...to)+' scale('+restore+')');
  }
  for(let j=0;j<lines.length;j++){
   const y=(1-((1.7*progress+j*.4)%1))*412-9;
   lines[j].rect.setAttribute('y',y);
   lines[j].echo.setAttribute('x',signal*(j?8:-5)*cos(elapsed*.1));
  }
 }
 return {draw,remove:()=>plane.remove()};
}

// Pick a free corner of the picture for the tape counter. In particular
// it must never cover a returning piece or the reappearance of a capture.
function counterPosition(svg,steps,label){
 const squares=[...svg.querySelectorAll('circle[data-i]')];
 const coord=i=>{
  const node=squares.find(item=>+item.dataset.i===i);
  return [+node.getAttribute('cx'),+node.getAttribute('cy')];
 };
 const path=[];
 for(const {f,t,pass} of steps){
  if(pass)continue;
  const a=coord(f),b=coord(t);
  for(let j=0;j<=12;j++)path.push(a.map((x,i)=>x+(b[i]-x)*j/12));
 }
 let best={value:-1};
 for(const y of [189,68,324,220])for(const right of [false,true]){
  const x=right?267:89;
  const distance=([u,v])=>Math.hypot(max(0,Math.abs(x-u)-75),max(0,Math.abs(y-v)-19));
  const nearest=min(78,...path.map(distance));
  const blocked=squares.filter(s=>steps.at(-1).before[s.dataset.i]&&
   distance([+s.getAttribute('cx'),+s.getAttribute('cy')])<12).length;
  const value=nearest-blocked*2;
  if(value>best.value)best={right,y,value};
 }
 if(best.right){label.style.left='auto';label.style.right='5.5%'}
 label.style.top=100*(best.y-14)/394+'%';
}

// Full field snow, a rolling head-switch band and short horizontal
// dropouts. Keep the transport label and counter above the noisy picture.
function raster(canvas){
 const c=canvas.getContext('2d');
 canvas.width=534;canvas.height=591;
 c.scale(1.5,1.5);
 const map=document.createElement('canvas');
 map.width=256;map.height=256;
 const mix=map.getContext('2d'),data=mix.createImageData(256,256);
 let seed=641182;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>8)/16777216;
 for(let j=0;j<data.data.length;j+=4){
  const noise=random()*255;
  data.data[j]=noise;data.data[j+1]=noise;data.data[j+2]=noise;data.data[j+3]=255;
 }
 mix.putImageData(data,0,0);
 const noise=c.createPattern(map,'repeat');
 const bar=c.createLinearGradient(0,-16,0,20);
 bar.addColorStop(0,'#00053200');bar.addColorStop(.34,'#1a334db0');
 bar.addColorStop(.4,'#fffceac5');bar.addColorStop(.67,'#f7ffff58');bar.addColorStop(1,'#ffffdf00');
 const sweep=(y,k)=>{
  c.save();c.translate(0,y);
  c.fillStyle=bar;c.globalAlpha=.46*k;c.fillRect(0,-16,356,36);
  c.globalAlpha=k*.585;c.translate(-random()*205,0);
  c.fillStyle=noise;c.fillRect(0,-6,578,9);
  c.restore();
 };
 c.imageSmoothingEnabled=false;
 return ({signal:k,progress:p})=>{
  c.clearRect(0,0,356,394);
  c.save();c.globalAlpha=.29*k;c.translate(-round(random()*244),-round(random()*244));
  c.fillStyle=noise;c.fillRect(0,0,640,681);c.restore();
  c.globalAlpha=.262*k;c.fillStyle='#051428';
  for(let row=0;row<394;row+=2)c.fillRect(0,row,356,.66);
  for(let i=0;i<2;i++)sweep((1-(p*1.7+.4*i)%1)*412-9,k*(i?.46:1));
  for(let i=0;i<58;i++){
   const width=2+53*random()**3;
   const x=356*random()-width/2,y=394*random();
   c.globalAlpha=(.21+.39*random())*k;
   c.fillStyle=i%7===0?'#151328':i%4===0?'#dcffff':'#fffce9';
   c.fillRect(x,y,width,.45+.95*random());
  }
  c.globalAlpha=1;
 };
}

export function showRewind(svg,tape,audio,finish){
 tape.detach?.();
 const start=tape.endsAt-tape.duration;
 if(!tape.soundStarted){
  tape.soundStarted=true;
  try{tape.silence=spool(tape,audio)}catch{}
 }
 const plate=document.createElement('div');
 plate.className='jg-tape';
 plate.setAttribute('aria-hidden','true');
 const noise=document.createElement('canvas'),mark=document.createElement('span');
 const count=document.createElement('b'),sign=document.createElement('i');
 mark.append(sign,' 되감기 ',count);plate.append(noise,mark);svg.after(plate);
 counterPosition(svg,tape.rewind,mark);
 const narration=document.createElement('span');
 narration.className='jg-tape-status';narration.setAttribute('role','status');
 narration.textContent=tape.initial+'수에서 '+tape.final+'수로 되돌렸어요.';plate.after(narration);
 svg.classList.add('jg-reversing');
 const paint=raster(noise);
 const art=vectorLayer(svg,tape);
 let frame;
 const detach=()=>{
  cancelAnimationFrame(frame);
  svg.classList.remove('jg-reversing');art.remove();plate.remove();narration.remove();
  document.removeEventListener('visibilitychange',visibility);
  window.removeEventListener('pagehide',finish);
  svg.removeEventListener('pointerdown',finish,true);
  svg.removeEventListener('keydown',finish,true);
 };
 const visibility=()=>{if(document.hidden)finish()};
 tape.detach=detach;
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('pagehide',finish);
 svg.addEventListener('pointerdown',finish,true);
 svg.addEventListener('keydown',finish,true);
 function update(ms){
  if(!svg.isConnected||ms>=tape.endsAt){finish();return}
  const elapsed=max(0,ms-start);
  const track=trackAt(tape.rewind,elapsed,tape.duration);
  const step=tape.rewind[track.i];
  art.draw(track,elapsed);paint(track);
  const ply=tape.initial-track.i-(track.u>.68?1:0);
  const text=String(ply).padStart(3,'0')+'수'+(step.pass?' · 한 수 쉼':'');
  if(count.textContent!==text)count.textContent=text;
  plate.style.setProperty('--jg-wind',String(clamp((1-track.progress)*13)));
  plate.style.setProperty('--jg-jitter',round(track.signal*1.35*sin(elapsed*.192))+'px');
  frame=requestAnimationFrame(update);
 }
 update(performance.now());
}
