// Short, non-blocking effects in board coordinates. The same sprite paths
// follow the SVG hit map and the projected board, including flipped seats.
const {sin,cos,PI,min,max,round}=Math,turn=PI*2;
const styles=['sparks','dust','rings','petals','glints','arcs'];
const palettes={
 flat:['#fff7da','#f3bb54','#a34120','#805534'],
 oak:['#fff9d7','#ffbf4b','#dd4d0d','#80411a'],
 jade:['#fffde2','#98ffe5','#12898b','#2f715d'],
 cyber:['#ffffff','#42f6ff','#637dff','#a588ff'],
 classic:['#fffadb','#ffd75e','#fa7229','#ce8157'],
 plastic:['#ffffff','#ffd68c','#f66629','#65412c']
};
const clamp=x=>min(1,max(0,x));
const fade=t=>1-clamp(t)**2;
export function nextLanding(history,random=Math.random){
 if(!history.bag?.length)history.bag=styles.slice();
 const choices=history.bag.filter(name=>name!==history.last);
 const name=choices[Math.floor(random()*choices.length)];
 history.bag.splice(history.bag.indexOf(name),1);
 history.last=name;
 return {name,seed:random()*turn};
}

function ray(c,x,y,dx,dy,width,hue){
 c.strokeStyle=hue;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(x+dx,y+dy);c.stroke();
}
function halo(c,x,y,r,hue,alpha){
 c.save();c.globalAlpha*=alpha;
 const glow=c.createRadialGradient(x,y,0,x,y,r);
 glow.addColorStop(0,hue);glow.addColorStop(1,hue+'00');
 c.fillStyle=glow;c.fillRect(x-r,y-r,r*2,r*2);c.restore();
}
function grain(c,t,hues,name,angle,spin,k){
 const [white,light,hot,base]=hues;
 const r=14+(1-(1-t)**3)*(16+23*k);
 const a=angle+spin*t*.31;
 const x=r*cos(a),y=r*sin(a)*.83;
 c.save();
 c.globalAlpha=fade(t)*min(1,t*19);
 if(name==='dust'){
  // Billows spread along the grain, then rise and thin out.
  const size=4+(10+6*k)*t,h=y-13*t;
  halo(c,x,h,size,base,.65);
  halo(c,x-1,h-4,size*.92,white,.81);
  c.translate(x*1.16,h-17*t+29*t*t);c.rotate(spin*5*t);
  c.fillStyle=base;c.fillRect(-.92,-.52,1.84,1.04);
 }else if(name==='petals'){
  c.translate(x+spin*5*t,y+33*t*t-19*t);
  c.rotate(a+spin*6*t);c.scale(1,.38+.62*Math.abs(cos(k*5+t*6)));
  const g=c.createLinearGradient(-4,0,4,0);
  g.addColorStop(0,hot);g.addColorStop(.58,light);g.addColorStop(1,white);
  c.fillStyle=g;c.beginPath();c.moveTo(-4,0);c.bezierCurveTo(0,-6,4,-3,3.4,0);
  c.bezierCurveTo(4,2,-1,4,-4,0);c.fill();
 }else if(name==='glints'){
  const size=sin(PI*t)*(2.8+3.9*k);
  c.translate(x,y-7*t);c.rotate(.49*t);
  halo(c,0,0,size*2.2,light,.83);
  c.scale(size,size);
  c.beginPath();c.moveTo(0,-1.38);
  for(let n=0;n<4;n++){c.quadraticCurveTo(.087,-.117,1.38,0);c.rotate(PI/2)}
  c.fillStyle=white;c.fill();
 }else{
  const drop=24*t*t-15*t;
  const w=(1-t)*(7.5+9*k);
  c.translate(x,y+drop);c.rotate(a);
  const streak=c.createLinearGradient(-w,0,.5,0);
  streak.addColorStop(0,hot+'00');streak.addColorStop(.54,hot);streak.addColorStop(1,light);
  ray(c,-w,0,w,0,1.68,streak);ray(c,-w*.49,0,w*.52,0,.78,white);
  halo(c,0,0,2.8,light,.78);
 }
 c.restore();
}

export function drawLanding(c,plan,t,surface,capture,stone){
 if(t<0||t>=1)return;
 const {name,seed}=plan,hues=palettes[surface]||palettes.oak;
 const [white,light,hot]=hues;
 const heavy='KRCE'.includes(stone.toUpperCase());
 const scale=(capture?1.13:1)*(heavy?1:.89);
 c.save();c.scale(scale,scale);c.lineCap='round';
 const n=name==='dust'?23:name==='glints'?10:capture?26:17;
 // Rim light sits outside the glyph and never hides the destination.
 if(t<.29){
  c.globalAlpha=.83*(1-t/.29);
  c.beginPath();c.arc(0,0,15+11*t,0,turn);c.strokeStyle=white;c.lineWidth=2.6*(1-t/.29);c.stroke();
 }
 if(name==='rings'||name==='arcs'){
  const arcs=name==='arcs';
  for(let j=0;j<3;j++){
   const u=(t-j*.112)/.76;
   if(u<=0||u>=1)continue;
   const r=16+(arcs?31:35)*(1-(1-u)**2);
   c.globalAlpha=sin(PI*Math.sqrt(u))*.96;
   c.beginPath();
   for(let i=0;i<=72;i++){
    const a=seed+turn*i/72+u*(j%2?1:-1);
    const d=arcs?r+3*sin(i*391+13*u)+2*cos(i*8-25*u):r;
    const x=cos(a)*d,y=sin(a)*d*.962;
    if(i%24===0)c.moveTo(x,y);else if(i%24<22)c.lineTo(x,y);
   }
   c.lineWidth=arcs?2.9:2.2;c.strokeStyle=j%2?hot:light;c.stroke();
   c.lineWidth=.86;c.strokeStyle=white;c.stroke();
  }
 }else for(let i=0;i<n;i++){
  const k=(.5+.5*sin(173*i+seed)),spin=cos(i*89+seed);
  const u=(t-.084*k)/(.72+.19*spin);
  if(u>0&&u<1)grain(c,u,hues,name,seed+turn*(i+.35*spin)/n,spin,k);
 }
 c.restore();
}

let active;
export function clearLanding(){
 active?.close();
}
export function showLanding(svg,motion){
 const plan=motion.landing;
 if(!plan||!svg.isConnected||document.hidden)return;
 if(active?.svg===svg&&active.plan===plan)return;
 clearLanding();
 const tile=svg.querySelector('circle[data-i="'+motion.moves[0].t+'"]');
 if(!tile)return;
 const x=+tile.getAttribute('cx'),y=+tile.getAttribute('cy');
 const layer=document.createElement('canvas');
 layer.className='jg-landing';layer.dataset.effect=plan.name;layer.setAttribute('aria-hidden','true');
 const scale=min(2.5,max(1,svg.clientWidth*(devicePixelRatio||1)/356));
 layer.width=round(356*scale);layer.height=round(394*scale);
 const c=layer.getContext('2d');if(!c)return;
 c.scale(layer.width/356,layer.height/394);
 const due=motion.endsAt-.2*motion.duration;
 const duration=motion.cap?631:506;
 let frame,timeout;
 function close(){
  clearTimeout(timeout);cancelAnimationFrame(frame);layer.remove();
  if(active?.plan===plan)active=null;
 }
 function draw(now){
  const t=(now-due)/duration;
  if(!layer.isConnected||!svg.isConnected||document.hidden||t>=1)return close();
  c.clearRect(x-88,y-110,176,220);c.save();
  const projected=svg.classList.contains('jg-projected');
  c.translate(x,projected?197+(y-197)*Math.cos(17*PI/180):y);
  drawLanding(c,plan,t,svg.dataset.surface,!!motion.cap,motion.stone);
  c.restore();
  frame=requestAnimationFrame(draw);
 }
 active={svg,plan,close};
 svg.after(layer);
 timeout=setTimeout(()=>{frame=requestAnimationFrame(draw)},max(0,due-performance.now()-16));
}
