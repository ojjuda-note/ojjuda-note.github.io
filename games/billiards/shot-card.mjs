// A horizontal chart of the recorded line. Decode the host's native scaling
// and on-table flag before projecting. Never retrace a line using raycasts.
export function mapShot(shot){
 const {base,frames,world}=shot,ci=base.cue||0;
 const units=world?.1:1;
 const path=[],contacts=[];
 let length=0,from,stopped=false;
 for(let i=0;i<frames.length;i++){
  const f=frames[i],slot=ci*3;
  if(world?!f[slot+2]:f[slot+2]){stopped=true;break}
  const x=(world?100:50)-units*f[slot+1],y=(world?0:25)+units*f[slot];
  if(!Number.isFinite(x+y))return;
  if(from)length+=Math.hypot(x-from.x,y-from.y);
  from={x,y};
  if(!path.length||Math.hypot(x-path.at(-1).x,y-path.at(-1).y)>.85||i===frames.length-1)path.push({x,y,i})
 }
 const cue=base.balls[ci]?.n;
 let first,rails=0;
 for(const e of shot.events||[]){
  const kind=world?e.t:e.type;
  const slot=world?e.b:base.balls.findIndex(b=>b.n===e.n);
  if((kind==='cush'||kind==='rail')&&slot===ci)rails++;
  if(kind!=='hit')continue;
  const other=world?e.a===ci?base.balls[e.b]?.n:e.b===ci?base.balls[e.a]?.n:null:
    e.from===cue?e.n:e.n===cue?e.from:null;
  if(other==null)continue;
  const t=world?e.s/10:e.t*60;
  if(!Number.isFinite(t)||t<0||!path.length||t>path.at(-1).i+1)continue;
  const a=frames[Math.min(frames.length-1,Math.floor(t))],b=frames[Math.min(frames.length-1,Math.ceil(t))];
  const pos=j=>(a[ci*3+j]+(b[ci*3+j]-a[ci*3+j])*(t-Math.floor(t)))*units;
  first??=other;
  // A rewound carom impact has a more precise centre than interpolation.
  const k=e.a===ci?0:2;
  const measured=world&&Number.isFinite(e.centres?.[k])&&Number.isFinite(e.centres?.[k+1]);
  contacts.push(measured?{x:100-e.centres[k+1]/10,y:e.centres[k]/10,other}:
   {x:(world?100:50)-pos(1),y:(world?0:25)+pos(0),other})
 }
 return {path,contacts,length,first,rails,stopped}
}
const colors=['#fff4de','#ffc637','#438fe6','#ef4f3b','#b083f2','#ff8f3c','#66c794','#ae4949','#1e2026'];
export function paintStroke(canvas,base,chart){
 const ctx=canvas.getContext?.('2d');
 if(!ctx)return;
 canvas.width=540;canvas.height=290;
 ctx.setTransform(5,0,0,5,20,20);
 const dot=(x,y,r,fill,border,width=.2)=>{
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
  if(border){ctx.strokeStyle=border;ctx.lineWidth=width;ctx.stroke()}
 };
 const wood=ctx.createLinearGradient(-2,0,102,50);
 wood.addColorStop(0,'#79593c');wood.addColorStop(.38,'#3a271d');wood.addColorStop(1,'#66432a');
 ctx.fillStyle=wood;ctx.fillRect(-4,-4,108,58);
 const cloth=ctx.createRadialGradient(46,21,2,46,24,61);
 cloth.addColorStop(0,base.carom?'#2076a0':'#237f70');cloth.addColorStop(1,base.carom?'#0f415c':'#0b4039');
 ctx.fillStyle=cloth;ctx.fillRect(-1,-1,102,52);
 ctx.lineWidth=.32;ctx.strokeStyle='#55a89e';ctx.strokeRect(0,0,100,50);
 for(const x of [-2.5,102.5])for(let i=1;i<4;i++)dot(x,i*12.5,.35,'#f0cb8d');
 for(const y of [-2.5,52.5])for(let i=1;i<8;i++)if(i!==4)dot(i*12.5,y,.35,'#f0cb8d');
 if(!base.carom)for(const x of [0,50,100])for(const y of [0,50])dot(x,y,2.34,'#081b1e','#ab8056');
 if(chart?.path.length){
  const {path,contacts,stopped}=chart;
  ctx.save();ctx.beginPath();ctx.rect(-2,-2,104,54);ctx.clip();
  ctx.beginPath();for(const p of path)ctx.lineTo(p.x,p.y);
  ctx.lineJoin=ctx.lineCap='round';
  ctx.strokeStyle='#09212bd1';ctx.lineWidth=1.1;ctx.stroke();
  ctx.strokeStyle='#ffedb9';ctx.lineWidth=.55;ctx.stroke();
  for(const {x,y} of contacts.slice(0,8))dot(x,y,.79,'#f6c761','#ffffe6',.36);
  const end=path.at(-1);
  dot(end.x,end.y,1.38,stopped?'#f78068':'#134644','#fff7cd',.48);
  ctx.restore()
 }
 const c=base.cue||0;
 const paint=(ball,i)=>{
  if(ball.out)return;
  const x=50-ball.z,y=25+ball.x,n=ball.n;
  const tint=colors[base.carom&&n>=2?3:n>8?n-8:n];
  dot(x+.15,y+.38,1.55,'#05142088');
  if(i===c)dot(x,y,2.4,'#fff4bd18','#ffedab',.39);
  dot(x,y,1.31,tint,n>8?'#faf2da':'#081d23',n>8?.41:.18);dot(x-.37,y-.52,.43,'#ffffffab')
 };
 base.balls.forEach((b,i)=>{if(i!==c)paint(b,i)});
 paint(base.balls[c],c)
}
export function caption(base,chart){
 const n=chart.first;
 const first=n==null?'접촉 없음':base.carom?['흰 공','노란 공',base.balls.length===3?'빨간 공':'빨간 공 1','빨간 공 2'][n]:n+'번 공';
 return (n==null?first:'첫 접촉 · '+first)+'\n수구 쿠션 '+chart.rails+'회'
}
