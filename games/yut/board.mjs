import { animalFor,drawZodiac } from './zodiac.mjs?v=20261216-yut-ai1';
import { isAnimal } from './characters.mjs?v=20261215-yut-quality1';
import { DEFAULT_THEME,getTheme,drawThemeIllustration,drawPaperTexture,onThemeArtReady } from './themes.mjs?v=20261216-yut-taegeuk1';
import { TEAMS,EVENT_NAMES,tileEffect } from './rules.mjs?v=20261216-yut-ai1';

// The same orthographic board, illustrated as a page in a children's book.
const TAU = Math.PI * 2;
export const PAWN_HOP_MS=265;
export const REACTION_MS=Object.freeze({capture:1420,home:1420,carry:1020,finish:1460});
// A shoulder ride uses one shared foot position. Every member remains clickable.
// [side, depth, height, size, pose], with the carrying friend drawn first.
const stackSeats=[
  [],[[0,0,0,1.12,'idle']],
  [[-.055,.04,0,1.02,'carry'],[.16,-.045,.86,.60,'ride']],
  [[0,.10,0,.98,'carry'],[-.28,-.04,.82,.54,'ride'],[.28,-.02,.84,.54,'ride']],
  [[-.32,.10,0,.78,'carry'],[.32,.10,0,.78,'carry'],[-.32,-.07,.67,.53,'ride'],[.32,-.05,.69,.53,'ride']]
];
const pawnSizes=[0,1.12,.96,.81,.77];
const validPawnIndex=index=>Number.isInteger(index)&&index>=0&&index<4;
export const stackArrangement=count=>(stackSeats[count]??stackSeats[1]).map(seat=>[...seat]);

// Describe changes without keeping a reference to the mutable game state.
// Returning opponents stay available as little actors after their rule pieces
// have already gone home, so their reaction never blocks the next input.
export function detectPawnReactions(before=[],after=[],waiting=[],lastMove=null){
  const key=p=>p.team+':'+p.index,remaining=new Set(after.map(key)),atHome=new Set(waiting.map(key));
  const groups=new Map(),events=[];
  for(const p of before){
    if(remaining.has(key(p)))continue;
    const type=atHome.has(key(p))?(lastMove?.event==='home'&&lastMove.team===p.team?'home':'capture'):'finish';
    const id=type+':'+p.team+':'+p.node;
    if(!groups.has(id))groups.set(id,{type,team:p.team,node:p.node,pieces:[],indices:[]});
    const group=groups.get(id);group.pieces.push({...p});group.indices.push(p.index);
  }
  events.push(...groups.values());
  const stacks=new Map();
  for(const p of after){const id=p.team+':'+p.node;if(!stacks.has(id))stacks.set(id,[]);stacks.get(id).push(p);}
  for(const group of stacks.values()){
    if(group.length<2)continue;
    const previous=group.map(p=>before.find(old=>key(old)===key(p)));
    if(previous.every(p=>p&&p.node===previous[0]?.node))continue;
    events.push({type:'carry',team:group[0].team,node:group[0].node,pieces:group.map(p=>({...p})),indices:group.map(p=>p.index)});
  }
  return events;
}
const PEARL=['#eee1bc','#b33726','#26584a','#243c56','#b77f28','#f5eedc'];
const eventStamps={
  back:{color:'#a53724',ink:'#fff8e8',side:'#6c281d',
    contour:[[-1.02,0],[-.65,-.62],[.75,-.62],[.92,-.44],[.92,.44],[.75,.62],[-.65,.62]]},
  carry:{color:'#254f63',ink:'#fff8e8',side:'#193743',
    contour:[[-.69,-.62],[.69,-.62],[.94,-.36],[.94,.36],[.69,.62],[-.69,.62],[-.94,.36],[-.94,-.36]]},
  home:{color:'#b67c24',ink:'#211d15',side:'#6f4c1e',
    contour:[[-.89,-.34],[0,-.75],[.89,-.34],[.77,.38],[0,.73],[-.77,.38]]}
};
const c = 4.05;
const nodes = [[c,c]];
for (let i=1;i<=5;i++) nodes.push([c,c-i*c*2/5]);
for (let i=1;i<=5;i++) nodes.push([c-i*c*2/5,-c]);
for (let i=1;i<=5;i++) nodes.push([-c,-c+i*c*2/5]);
for (let i=1;i<5;i++) nodes.push([-c+i*c*2/5,c]);
nodes.push([2*c/3,-2*c/3],[c/3,-c/3],[0,0],[-c/3,c/3],[-2*c/3,2*c/3],
  [-2*c/3,-2*c/3],[-c/3,-c/3],[c/3,c/3],[2*c/3,2*c/3]);
const tracks = [[...Array.from({length:20},(_,n)=>n),0],[5,20,21,22,23,24,15],[10,25,26,22,27,28,0]];
const types = nodes.map((_,i) => i===0?'start':i===22?'center':[5,10,15].includes(i)?'corner':i>=20?'path':'normal');
const pi = Math.PI;
function mix(color,other,amt) {
  const val = s => {
    if(s[0]==='#') return parseInt(s.slice(1),16);
    const [r,g,b]=s.match(/\d+/g).map(Number);return (r<<16)|(g<<8)|b;
  };
  const a=val(color), b=val(other);
  const parts=[16,8,0].map(i=>Math.round(((a>>i)&255)*(1-amt)+((b>>i)&255)*amt));
  return 'rgb('+parts.join(',')+')';
}
function seeded(n) { const t=Math.sin(n*104.7+13.3)*43758.55;return t-Math.floor(t); }
function rounded(x,z,w,d,r) {
  const pts=[];
  for(const [cx,cz,start] of [[x+w/2-r,z+d/2-r,0],[x-w/2+r,z+d/2-r,pi/2],[x-w/2+r,z-d/2+r,pi],[x+w/2-r,z-d/2+r,3*pi/2]]) {
    for(let j=0;j<=6;j++){const a=start+j*pi/12;pts.push([cx+r*Math.cos(a),cz+r*Math.sin(a)]);}
  }
  return pts;
}
function ring(x,z,rx,rz,count=16,phase=0) {
  return Array.from({length:count},(_,i)=>{const a=phase+i*TAU/count;return [x+rx*Math.cos(a),z+rz*Math.sin(a)];});
}
const mapAt = (pts,y) => pts.map(([x,z])=>[x,y,z]);
function stampShape(points,x,z,size,y) { return points.map(([px,pz])=>[x+px*size,y,z+pz*size]); }

export function createBoard(canvas,chooseDestination,choosePawn,dropPawn) {
  const ctx = canvas.getContext('2d');
  if(!ctx)return {setState(){},setMoves(){},setTargets(){},setTheme(id){return getTheme(id).id;},react(){},clearReactions(){},getReactionState(){return [];},beginReserveDrag(){return false;},updateReserveDrag(){},endReserveDrag(){return false;},cancelReserveDrag(){},rotate(){},destroy(){}};
  let width=0,height=0,scale=1,ox=0,oy=0;
  let angle=0,cos=1,sin=0,tilt=.8,lift=.6,framedAngle=null;
  const boardDepth=1.42;
  let objectDepth=null;
  let turnFrom=angle,turnTo=angle,turnStart=0,moves=[],pieces=[],reserves=[],activeTeam=null;
  const emphasisMs=640,turnGrowth=.14,stepLift=.53;
  let emphasisFrom=TEAMS.map(()=>0),emphasisStart=null;
  let frame=0,dead=false;
  const reduced=()=>canvas.ownerDocument?.documentElement?.dataset?.yutMotion==='reduced'||typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  function emphasis(team,time){
    const target=team===activeTeam?1:0;
    if(emphasisStart===null)return target;
    const t=Math.min(1,Math.max(0,(time-emphasisStart)/emphasisMs)),ease=t*t*(3-2*t);
    return emphasisFrom[team]+(target-emphasisFrom[team])*ease;
  }
  function setActiveTeam(team){
    if(team===activeTeam)return;
    const now=performance.now();
    emphasisFrom=TEAMS.map((_,i)=>emphasis(i,now));
    activeTeam=team;emphasisStart=reduced()?null:now;
  }
  const dep=(x,z)=>-x*sin+z*cos;
  let targets=[],options=[],interactive=true,selected=null,gesture=null,drawnPawns=[],skipClick=null;
  let tileState={},flags=[];
  let theme=getTheme(DEFAULT_THEME),reactions=[],reactionTimer=null,hasState=false,roundId=null;
  let backdrop=null,beamKey='',beamStart=0,beamRise=0;
  const beamMs=1150;
  const horizontal=(x,z)=>x*cos+z*sin;
  function project([x,y,z]) {
    const d=dep(x,z);
    // Spread the stations along the table while keeping each solid's proportions.
    return [ox+horizontal(x,z)*scale,oy+((d+(objectDepth??d)*(boardDepth-1))*tilt-y*lift)*scale];
  }
  function flat(points, color, stroke, lineWidth=1) {
    if(!points.length)return;
    ctx.beginPath();for(let i=0;i<points.length;i++){const [x,y]=points[i];if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
    ctx.closePath();ctx.fillStyle=color;ctx.fill();
    if(stroke){ctx.lineWidth=lineWidth;ctx.strokeStyle=stroke;ctx.stroke();}
  }
  function face(pts,col) {flat(pts.map(project),col);}
  function line(pts,col,weight=.04) {
    ctx.beginPath();pts.map(project).forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.lineWidth=Math.max(.55,weight*scale);ctx.strokeStyle=col;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
  }
  function feature(x,z,heightWorld,rx,rz,color) {face(mapAt(ring(x,z,rx,rz,24),heightWorld),color);}
  function walls(lower,y1,upper,y2,col) {
    const visible=[];
    for(let i=0;i<lower.length;i++){
      const j=(i+1)%lower.length,a=lower[i],b=lower[j],v=upper[i],w=upper[j];
      const dx=b[0]-a[0],dz=b[1]-a[1],dy=y2-y1;
      const nx=dz*dy,ny=dx*(v[1]-a[1])-dz*(v[0]-a[0]),nz=-dx*dy;
      const len=Math.hypot(nx,ny,nz)||1,u=horizontal(nx,nz)/len,h=ny/len,d=dep(nx,nz)/len;
      if(d*lift+h*tilt<=0)continue;
      // Directional moonlight from the upper left and a small polished rim highlight.
      const light=-u*.62+h*.74-d*.26;
      const half=Math.hypot(.62,.74+tilt,lift-.26);
      const glint=Math.max(0,(-u*.62+h*(.74+tilt)+d*(lift-.26))/half)**19;
      const tint=light>.10 ? mix(col,'#fff2cb',Math.min(.64,(light-.1)*.34+glint*.28)) : mix(col,'#092128',Math.min(.48,(.1-light)*.49));
      visible.push({depth:dep(a[0]+b[0],a[1]+b[1]),color:tint,points:[[a[0],y1,a[1]],[b[0],y1,b[1]],[w[0],y2,w[1]],[v[0],y2,v[1]]]});
    }
    visible.sort((a,b)=>a.depth-b.depth);
    for(const side of visible)face(side.points,side.color);
  }
  function solid(low,high,bottom,top,side,lid){walls(low,bottom,high,top,side);face(mapAt(high,top),lid);}
  function box(x,z,w,d,b,t,side,lid=side,r=.035) {const v=rounded(x,z,w,d,Math.min(r,w/2,d/2));solid(v,v,b,t,side,lid);}
  function column(x,z,rb,rt,b,t,side,lid=side,n=12) {solid(ring(x,z,rb,rb,n),ring(x,z,rt,rt,n),b,t,side,lid);}
  const surface=.13;
  function wire(path,color,weight,y=surface+.008){line(mapAt(path,y),color,weight);}
  function outline(path,color,weight,y){wire([...path,path[0]],color,weight,y);}
  const edge=w=>rounded(0,0,w,w,.42);
  function castShadow(x,z,y,rx,rz,objectHeight,strength){
    const [cx,cy]=project([x,y,z]),reach=Math.max(0,objectHeight)*.28;
    ctx.save();
    // A short, soft contact shadow gives the piece weight without a painted outline.
    ctx.translate(cx+reach*scale*.35,cy+reach*scale*tilt*.25);
    ctx.scale(Math.max(1,(rx+reach*.28)*scale),Math.max(1,(rz+reach*.18)*scale*tilt));
    const alpha=Math.min(.32,strength*.72),shadow=ctx.createRadialGradient(0,0,.03,0,0,1);
    shadow.addColorStop(0,'rgba(40,39,29,'+alpha+')');
    shadow.addColorStop(.28,'rgba(40,39,29,'+(alpha*.68)+')');
    shadow.addColorStop(.67,'rgba(40,39,29,'+(alpha*.20)+')');
    shadow.addColorStop(1,'rgba(40,39,29,0)');
    ctx.beginPath();ctx.arc(0,0,1,0,TAU);ctx.fillStyle=shadow;ctx.fill();ctx.restore();
  }
  function drawTable(){
    ctx.fillStyle=theme.page;ctx.fillRect(0,0,width,height);
    drawPaperTexture(ctx,width,height,theme.ink,70);
  }
  function lacquer(){
    const shadow=edge(9.99).map(([x,z])=>[x+.07*cos-.12*sin,z+.07*sin+.12*cos]);
    face(mapAt(shadow,-.34),theme.edge);
    solid(edge(9.93),edge(10),-.36,-.20,theme.edge,theme.rim);
    solid(edge(10),edge(9.98),-.20,.045,theme.rim,mix(theme.rim,'#f3dfb4',.25));
    solid(edge(9.91),edge(9.87),.045,surface,theme.edge,theme.surface);
    // Draw the paper-and-ink artwork in the board's own plane. The stations,
    // projection, rotation and pointer targets below are exactly the same.
    ctx.save();
    const rim=mapAt(edge(9.87),surface+.002).map(project);
    ctx.beginPath();rim.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.clip();
    const p=project([-4.935,surface+.002,-4.935]),a=project([-3.935,surface+.002,-4.935]),b=project([-4.935,surface+.002,-3.935]);
    ctx.transform(a[0]-p[0],a[1]-p[1],b[0]-p[0],b[1]-p[1],p[0],p[1]);
    drawThemeIllustration(ctx,theme,9.87,9.87);ctx.restore();
    outline(edge(9.84),theme.ink,.030,surface+.009);
    outline(edge(9.56),mix(theme.tile,theme.surface,.28),.024,surface+.010);
  }
  function shell(points,seed=0,brightness=1){
    const pts=mapAt(points,surface+.014).map(project);
    const tone=n=>mix(PEARL[(Math.abs(seed)+n)%6],'#608e81',1-brightness);
    flat(pts,tone(0));
  }
  const shift=(pts,x,z,s,flip=1)=>pts.map(([a,b])=>[x+a*s*flip,z+b*s]);
  function crane(x,z,s,flip){
    const trans=p=>shift(p,x,z,s,flip),lay=(p,k)=>shell(trans(p),k,.88);
    const stroke=(p,c,w)=>wire(trans(p),c,w*s);
    lay([[-.53,.06],[-.76,-.29],[-.89,-.57],[-.80,-.54],[-.64,-.37],[-.73,-.70],[-.62,-.61],[-.47,-.38],[-.46,-.72],[-.37,-.53],[-.31,-.29],[-.21,-.53],[-.17,-.34],[-.20,-.11],[.18,.15]],2);
    lay([[-.42,.08],[-.12,-.06],[.14,.07],[.37,.10],[.17,.22],[-.10,.23],[-.46,.17],[-.72,.27]],0);
    lay([[-.15,.14],[.06,.26],[.32,.43],[.63,.67],[.79,.74],[.72,.57],[.95,.64],[.83,.46],[1.02,.52],[.86,.34],[1,.35],[.72,.16],[.31,.05]],3);
    for(let i=0;i<3;i++)stroke([[.19,.14],[.50+i*.065,.25+i*.072],[.72+i*.065,.36+i*.10]],'#507177',.018);
    stroke([[.05,.12],[.36,.04],[.54,-.06],[.68,-.19],[.81,-.19]],'#c6d9cc',.063);
    lay([[.76,-.22],[.86,-.25],[.92,-.20],[.84,-.166],[.76,-.18]],5);
    lay([[.9,-.21],[1.18,-.18],[.89,-.16]],0);
    stroke([[-.39,.14],[-.76,.27],[-1.05,.30]],'#bfa476',.026);
    stroke([[-.40,.15],[-.79,.34],[-.99,.37]],'#bea573',.023);
  }
  function landscapeMoon(x,z,s){
    const trans=p=>shift(p,x,z,s);
    shell(trans(ring(.52,-.42,.26,.26,36)),4,.98);
    for(const p of [
      [[-1,.32],[-.75,.15],[-.55,.22],[-.25,-.13],[.02,.08],[.18,.01],[.50,.31],[.72,.22],[.97,.43]],
      [[-.64,.39],[-.37,.22],[-.24,.21],[.02,-.12],[.16,-.06],[.34,-.24],[.64,.04],[.85,.12],[1,.26]],
      [[-.75,.47],[-.49,.37],[-.28,.38],[-.05,.25],[.23,.23],[.44,.15],[.68,.26],[.92,.24]]])wire(trans(p),'#e5edce',.029*s);
    shell(trans([[-.56,.22],[-.25,-.13],[-.36,.13],[-.26,.07],[-.34,.22]]),1,.75);
    shell(trans([[.03,-.12],[.15,-.06],[.34,-.24],[.27,-.06],[.19,.02],[.11,0]]),3,.76);
    for(let i=0;i<4;i++){
      const p=Array.from({length:19},(_,j)=>{const a=j/18;return [-.76+i*.1+a*(1.53-i*.10),.58+i*.095+Math.sin(a*TAU+i*.8)*.035];});
      wire(trans(p),i%2?'#476f69':'#d4e9cc',.019*s);
    }
  }
  function pine(x,z,s){
    const trans=p=>shift(p,x,z,s),branch=(p,col,w)=>wire(trans(p),col,w*s);
    shell(trans([[-.14,.73],[.01,.4],[-.04,.18],[-.29,.05],[-.39,-.10],[-.28,-.04],[-.12,.02],[.05,.06],[.20,.23],[.16,.48],[.07,.73]]),5,.78);
    branch([[-.07,.18],[.23,.10],[.42,-.10],[.60,-.16]],'#dfedd4',.056);
    branch([[-.23,.04],[-.29,-.14],[-.48,-.25],[-.58,-.4]],'#f3e4c0',.043);
    branch([[-.06,.71],[-.33,.76],[-.52,.74]],'#5c8576',.035);branch([[.06,.71],[.29,.78],[.42,.76]],'#648b79',.029);
    const tufts=[[-.55,-.43,.42],[-.31,-.42,.46],[-.77,-.24,.37],[-.38,-.12,.43],[.57,-.18,.40],[.35,-.12,.32],[.73,-.29,.31]];
    tufts.forEach(([a,b,r],k)=>{
      for(let j=0;j<9;j++){
        const th=pi+pi*j/8,rr=r*(.75+seeded(k*17+j)*.26),dx=Math.cos(th),dz=Math.sin(th);
        shell(trans([[a,b],[a+dx*rr-dz*.032,b+dz*rr+dx*.032],[a+dx*(rr+.09),b+dz*(rr+.09)],[a+dx*rr+dz*.032,b+dz*rr-dx*.032]]),k+j,.71+seeded(j+k)*.15);
      }
    });
  }
  function waves(x,z,s){
    const trans=p=>shift(p,x,z,s);
    for(let row=2;row>=0;row--)for(const center of row===1?[-.72,0,.72]:[-.36,.36]){
      for(const r of [.30,.235,.17,.11]){
        const pts=Array.from({length:17},(_,i)=>{const a=pi+i*pi/16;return [center+r*Math.cos(a),.47-row*.22+r*Math.sin(a)];});
        wire(trans(pts),row%2?'#4f827c':'#e4edce',.018*s);
      }
    }
    shell(trans([[-.39,-.36],[.04,-.29],[.36,-.47],[.27,-.28],[.10,-.16],[-.15,-.17]]),0,.88);
    shell(trans([[.05,-.35],[.05,-.97],[-.29,-.44]]),3,.95);
    wire(trans([[.06,-.98],[.06,-.28]]),'#f4dfb4',.027*s);
  }
  function inlay(){
    const motifs=[[crane,-.55,-2.27,.85,1],[crane,.9,-2.75,.49,-1],[pine,-2.48,.12,.82],
      [landscapeMoon,-.16,2.42,.86],[waves,2.53,.08,.78]];
    for(const [draw,x,z,size,flip] of motifs)draw(x,z,size,flip);
  }
  function trail(){
    for(const route of tracks){
      const outer=route===tracks[0];
      // A narrow paper underlay separates the route from printed roof/tree ink.
      wire(route.map(i=>nodes[i]),theme.tile,outer?.108:.094,surface+.017);
      wire(route.map(i=>nodes[i]),theme.path,outer?.048:.034,surface+.018);
      ctx.save();ctx.globalAlpha=.32;
      wire(route.map(i=>[nodes[i][0]+.015,nodes[i][1]-.018]),theme.tile,outer?.018:.012,surface+.020);
      ctx.restore();
    }
  }
  function eventStamp(stamp,label,x,y,r){
    // Keep the lettering upright while the board rotates.
    const h=r*Math.max(.78,tilt);
    const contour=stamp.contour.map(([u,v])=>[x+u*r,y+v*h]);
    function plaque(offset,fill){
      const last=contour.at(-1),first=contour[0];
      ctx.beginPath();ctx.moveTo((last[0]+first[0])/2,(last[1]+first[1])/2+offset);
      contour.forEach(([u,v],i)=>{
        const next=contour[(i+1)%contour.length];
        ctx.arcTo(u,v+offset,next[0],next[1]+offset,r*.20);
      });
      ctx.closePath();ctx.fillStyle=fill;ctx.fill();
    }
    plaque(r*.13,stamp.side);
    plaque(0,stamp.color);
    ctx.strokeStyle='rgba(255,250,233,.52)';ctx.lineWidth=Math.max(.7,r*.027);ctx.stroke();
    ctx.save();
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=stamp.ink;
    ctx.font='bold '+Math.max(10,r*.83)+'px "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText(label,x,y+h*.035,r*1.42);ctx.restore();
  }
  function tile(i){
    const [x,z]=nodes[i],type=tileEffect(tileState,i)??types[i];
    const hero=['start','corner','center'].includes(types[i]);
    const stamp=Object.hasOwn(eventStamps,type)?eventStamps[type]:null;
    const rad=stamp?(hero?.65:.56):hero?.61:i>=20?.34:.39,y=nodeHeight(i);
    const [sx,sy]=project([x,y,z]),r=rad*scale;
    castShadow(x,z,surface+.004,rad*1.19,rad*1.12,y-surface,.34);
    if(stamp){eventStamp(stamp,EVENT_NAMES[type],sx,sy,r);return;}
    // Solid hanji stations and dark ink stay readable over the illustration.
    const ry=r*tilt,depth=r*(hero?.19:.16);
    ctx.beginPath();ctx.ellipse(sx,sy+depth,r,ry,0,0,TAU);
    ctx.fillStyle=theme.tileEdge;ctx.fill();
    ctx.beginPath();ctx.ellipse(sx,sy,r,ry,0,0,TAU);ctx.fillStyle=theme.tile;ctx.fill();
    ctx.strokeStyle=theme.ink;ctx.lineWidth=Math.max(.75,scale*.022);ctx.stroke();
    ctx.beginPath();ctx.ellipse(sx,sy,r*.96,ry*.96,0,pi*1.06,pi*1.77);
    ctx.strokeStyle='rgba(255,255,238,.57)';ctx.lineWidth=Math.max(.65,r*.045);ctx.stroke();
    const disc=(size,col)=>feature(x,z,y+.006,size,size,col);
    const mark=(p,col)=>face(stampShape(p,x,z,rad,y+.019),col);
    const stroke=(p,col,w)=>line(stampShape(p,x,z,rad,y+.022),col,w*rad);
    if(type==='path'||type==='normal'){disc(rad*.13,theme.path);return;}
    if(type==='start'){
      disc(rad*.68,theme.accent);
      mark([[-.40,-.07],[0,-.46],[.40,-.07]],theme.tile);
      mark([[-.30,-.06],[.29,-.06],[.29,.36],[-.30,.36]],theme.tile);
      mark([[-.085,.08],[.085,.08],[.085,.36],[-.085,.36]],theme.accent);
    }else if(type==='center'){
      disc(rad*.66,theme.leaf);
      for(let j=0;j<8;j++){
        const a=j*pi/4,dx=Math.cos(a),dz=Math.sin(a),l=j%2?.43:.63;
        mark([[0,0],[dx*.2-dz*.102,dz*.2+dx*.102],[dx*l,dz*l],[dx*.2+dz*.102,dz*.2-dx*.102]],PEARL[(j+1)%6]);
      }
      disc(.085,'#f5dba1');
    }else{
      disc(rad*.63,i===15?'#9f3828':i===5?'#283f55':'#28543f');
      if(i===15){for(let j=0;j<4;j++){const a=j*pi/2;mark([[0,0],[Math.cos(a+.48)*.29,Math.sin(a+.48)*.29],[Math.cos(a)*.51,Math.sin(a)*.51],[Math.cos(a-.48)*.29,Math.sin(a-.48)*.29]],'#eee2c4');}}
      else if(i===5){
        feature(x-.075,z,y+.014,rad*.36,rad*.36,'#f8e2ae');
        feature(x-.015,z-.053,y+.019,rad*.295,rad*.295,'#283f55');
        mark([[.24,-.27],[.28,-.14],[.40,-.10],[.28,-.06],[.24,.08],[.20,-.06],[.08,-.10],[.20,-.14]],'#f8e2ae');
      }else{stroke([[0,.38],[0,0],[-.33,-.28]],'#fff0cb',.085);stroke([[0,0],[.33,-.28]],'#fff0cb',.085);
        for(const [a,b] of [[0,.38],[-.33,-.28],[.33,-.28]])feature(x+a*rad,z+b*rad,y+.025,.052,.052,'#f9ebc7');}
    }
  }
  // A scaled-down roof lantern marks the approach to the starting corner.
  function lantern(x,z){
    castShadow(x,z,surface+.01,.33,.25,.9,.45);
    feature(x,z,surface+.01,.48,.35,'rgba(227,169,82,.09)');
    box(x,z,.46,.39,surface+.035,.23,'#586064','#ac9a7c',.045);
    box(x,z,.37,.31,.23,.31,'#80705c','#ceaf79',.025);
    const perimeter=[[-.16,-.12],[.16,-.12],[.16,.12],[-.16,.12]];
    const world=(a,y,b)=>[x+a,y,z+b];
    for(let i=0;i<4;i++){
      const a=perimeter[i],b=perimeter[(i+1)%4];
      if(dep(b[1]-a[1],a[0]-b[0])<0)continue;
      const panel=[world(a[0],.33,a[1]),world(b[0],.33,b[1]),world(b[0],.75,b[1]),world(a[0],.75,a[1])];
      face(panel,i%2?'#f8d090':'#ffdf9c');
      line([panel[0],panel[3]],'#564b43',.035);line([panel[1],panel[2]],'#695140',.035);
      for(const t of [.33,.67])line([world(a[0]*(1-t)+b[0]*t,.33,a[1]*(1-t)+b[1]*t),world(a[0]*(1-t)+b[0]*t,.75,a[1]*(1-t)+b[1]*t)],'#b6905b',.014);
      for(const h of [.40,.65])line([world(a[0],h,a[1]),world(b[0],h,b[1])],'#826746',.019);
    }
    box(x,z,.42,.34,.73,.79,'#594d43','#b19770',.025);
    const eave=[[-.34,-.26], [0,-.22],[.34,-.26],[.30,0],[.34,.26],[0,.22],[-.34,.26],[-.30,0]];
    const roof=eave.map(([a,b],i)=>world(a,i%2?.758:.845,b));
    const cap=world(0,1.015,0),order=roof.map((p,i)=>({p,q:roof[(i+1)%8],i})).sort((a,b)=>dep(a.p[0]+a.q[0],a.p[2]+a.q[2])-dep(b.p[0]+b.q[0],b.p[2]+b.q[2]));
    for(const {p,q,i} of order){
      face([p,q,cap],['#52746c','#6c9088','#5c7e77','#6e8f7f','#567970','#6b8d80','#74988b','#82a090'][i]);
      line([p,q],'#e1c28a',.023);
      if(i%2===0)line([p,cap],'#92a49a',.020);
    }
    column(x,z,.051,.015,1.015,1.095,'#c3a978','#ebcd95',8);
  }
  const objects=nodes.map(([x,z],i)=>({x,z,draw:()=>tile(i)}));
  function nodeHeight(n){return [0,5,10,15,22].includes(n)?.38:.27;}
  function pawn(p,x,z,y,size,pose={}){
    const animal=isAnimal(p.animal)?p.animal:animalFor(p.team,p.index);
    drawZodiac(ctx,project,x,y,z,size*1.12,animal,TEAMS[p.team].color,undefined,pose);
  }
  function pawnPositions(time){
    const positions=[],groups=new Map();
    for(const p of pieces){
      const key=p.node*TEAMS.length+p.team;
      const group=groups.get(key)||[];
      group.push(p);groups.set(key,group);
    }
    for(const group of groups.values()){
      const node=group[0].node;
      const [nx,nz]=nodes[node],ground=nodeHeight(node)+.004;
      group.forEach((p,i)=>{
        const [side,depth,height,baseSize,action]=stackSeats[group.length][i];
        const light=emphasis(p.team,time),size=baseSize*(1+turnGrowth*light);
        let centerX=nx,centerZ=nz,y=ground+height,phase=0;
        const step=moves.find(move=>move.team===p.team&&move.index===p.index);
        if(step){
          const t=Math.max(0,Math.min(1,(time-step.start)/PAWN_HOP_MS));
          phase=t;
          centerX=step.from[0]*(1-t)+nx*t;centerZ=step.from[1]*(1-t)+nz*t;
          y+=Math.sin(pi*t)*stepLift*tilt;
        }
        positions.push({p,x:centerX+side*cos-depth*sin,z:centerZ+side*sin+depth*cos,
          centerX,centerZ,y,ground,size,light,from:node,pose:{action:group.length>1?action:step?'hop':'idle',phase,noBase:true,lean:step&&!reduced()?Math.sin(pi*phase)*-.045:0}});
      });
    }
    return positions;
  }
  function drawBoard(){
    drawTable();lacquer();
    trail();
    const display=objects.map(o=>({order:dep(o.x,o.z),draw:o.draw}));
    display.sort((a,b)=>a.order-b.order);
    for(const v of display){objectDepth=v.order;v.draw();}
    objectDepth=null;
  }
  function turnHalo(cx,cy,rx,ry,light){
    ctx.save();ctx.translate(cx,cy);ctx.scale(rx,ry);
    ctx.globalAlpha*=light;
    const glow=ctx.createRadialGradient(0,0,.94,0,0,1.34);
    glow.addColorStop(0,'rgba(216,182,107,.29)');
    glow.addColorStop(.36,'rgba(243,224,175,.18)');
    glow.addColorStop(1,'rgba(243,224,175,0)');
    ctx.fillStyle=glow;ctx.fillRect(-1.34,-1.34,2.68,2.68);
    ctx.beginPath();ctx.arc(0,0,1.16,0,TAU);
    ctx.lineWidth=.035;ctx.strokeStyle='rgba(238,216,162,.46)';ctx.stroke();
    ctx.restore();
  }
  function drawPawnGroup(group,carried=false){
    const first=group[0],team=first.p.team,stack=group.length>1;
    const x=stack?first.centerX:first.x,z=stack?first.centerZ:first.z;
    const [cx,cy]=project([x,first.ground+.013,z]);
    const rx=scale*(stack?.78*(1+turnGrowth*first.light):.49*first.size);
    const ry=scale*tilt*(group.length>=3?.72*(1+turnGrowth*first.light):.49*first.size);
    const chosen=team===activeTeam&&selected!==null&&group.some(a=>a.p.index===selected);
    ctx.save();
    const liftedSource=!carried&&isLifted(first);
    if(liftedSource)ctx.globalAlpha=.48;
    else castShadow(x,z,first.ground,rx/scale,ry/(tilt*scale),first.size*.83,.43);
    if(first.light>0&&!liftedSource)turnHalo(cx,cy,rx,ry,first.light);
    ctx.beginPath();ctx.ellipse(cx,cy,rx,ry,0,0,TAU);ctx.fillStyle=TEAMS[team].ink;ctx.fill();
    ctx.strokeStyle=chosen?'#163653':'#fffbee';ctx.lineWidth=chosen?Math.max(5,scale*.16):Math.max(2.2,scale*.088);ctx.stroke();
    ctx.strokeStyle=chosen?'#f8ebc6':TEAMS[team].color;ctx.lineWidth=chosen?Math.max(2.6,scale*.088):Math.max(1.2,scale*.052);ctx.stroke();
    if(chosen){
      for(const side of [-1,1]){
        const end=cx+side*(rx+scale*.043),notch=Math.max(4,scale*.13);
        flat([[end,cy],[end+side*notch,cy-notch*.73],[end+side*notch,cy+notch*.73]],'#f8ebc6','#243c56',1.2);
      }
    }
    if(liftedSource){ctx.restore();return;}
    for(const a of [...group].sort((a,b)=>(a.pose?.action==='ride'?0:1)-(b.pose?.action==='ride'?0:1)))pawn(a.p,a.x,a.z,a.y,a.size,a.pose);
    const font=Math.max(chosen?12:10,Math.min(17,scale*.245)),h=font*(chosen?1.52:1.40);
    const ids=group.map(a=>a.p.index+1).sort((a,b)=>a-b);
    const numbers=ids.length>2&&ids.at(-1)-ids[0]===ids.length-1?ids[0]+'–'+ids.at(-1):ids.join('·');
    const name=(scale<28?TEAMS[team].mark:TEAMS[team].name)+' '+numbers;
    ctx.font='bold '+font+'px "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    const mark=chosen?font*.94:0;
    const w=(ctx.measureText(name)?.width??font*name.length*.86)+font*.78+mark;
    const left=Math.max(1,Math.min(width-w-1,cx-w/2));
    const top=Math.max(1,Math.min(height-h-1,cy+ry*.76-h*.21));
    const cap=chosen?h*.28:h/2;
    ctx.beginPath();ctx.moveTo(left+cap,top);
    ctx.arcTo(left+w,top,left+w,top+h,cap);ctx.arcTo(left+w,top+h,left,top+h,cap);
    ctx.arcTo(left,top+h,left,top,cap);ctx.arcTo(left,top,left+w,top,cap);ctx.closePath();
    ctx.fillStyle=chosen?'#243c56':TEAMS[team].ink;ctx.fill();ctx.lineWidth=Math.max(1,font*.10);ctx.strokeStyle=chosen?'#f8ebc6':'#fffbed';ctx.stroke();
    if(chosen){
      const xx=left+font*.38,yy=top+h*.52;
      ctx.beginPath();ctx.moveTo(xx,yy);ctx.lineTo(xx+font*.22,yy+font*.21);ctx.lineTo(xx+font*.65,yy-font*.27);
      ctx.strokeStyle='#f8ebc6';ctx.lineWidth=Math.max(1.7,font*.17);ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
    }
    ctx.fillStyle='#fff';ctx.fillText(name,left+(w+mark)/2,top+h*.51);
    for(const a of group)a.tag={left,top,right:left+w,bottom:top+h};
    ctx.restore();
  }
  function drawPawns(){
    const groups=[];
    for(const a of drawnPawns){
      // Members converging onto a square keep their own base until they arrive together.
      const stack=groups.find(([b])=>b.from===a.from&&b.p.team===a.p.team&&Math.hypot(a.centerX-b.centerX,a.centerZ-b.centerZ)<.22);
      if(stack)stack.push(a);else groups.push([a]);
    }
    groups.sort(([a],[b])=>dep(a.x,a.z)-dep(b.x,b.z));
    for(const group of groups)drawPawnGroup(group);
  }
  function clearReactions(){
    reactions=[];if(reactionTimer!==null){clearTimeout(reactionTimer);reactionTimer=null;}
    schedule();
  }
  function react(event={}){
    if(!Object.hasOwn(REACTION_MS,event.type))return;
    const actors=(event.pieces??pieces.filter(p=>p.team===event.team&&p.node===event.node))
      .filter(p=>p&&TEAMS[p.team]&&validPawnIndex(p.index)&&nodes[p.node]).map(p=>{
        const shown=drawnPawns.find(a=>a.p.team===p.team&&a.p.index===p.index&&a.from===p.node);
        return {p:{...p},x:shown?.x??nodes[p.node][0],z:shown?.z??nodes[p.node][1],
          y:shown?.y??nodeHeight(p.node)+.004,size:shown?.size??1.05};
      });
    if(!actors.length)return;
    const start=performance.now(),type=event.type,team=event.team??actors[0].p.team;
    const ids=new Set(actors.map(a=>a.p.team+':'+a.p.index));
    reactions=reactions.filter(reaction=>reaction.type!==type||!reaction.actors.some(a=>ids.has(a.p.team+':'+a.p.index)));
    reactions.push({type,team,node:event.node??actors[0].p.node,actors,start,duration:reduced()?740:REACTION_MS[type],reduced:reduced()});
    if(reactions.length>12)reactions.splice(0,reactions.length-12);
    schedule();
  }
  function getReactionState(){
    return reactions.map(({type,team,node,start,duration,reduced:still,actors})=>({type,team,node,start,duration,reduced:still,
      pieces:actors.map(a=>({...a.p})),indices:actors.map(a=>a.p.index)}));
  }
  function comicTag(text,x,y,alpha=1){
    const font=Math.max(11,Math.min(15,scale*.32)),h=font*1.56;
    ctx.save();ctx.globalAlpha*=alpha;ctx.font='bold '+font+'px "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    const w=(ctx.measureText(text)?.width??font*text.length)+font*.92;
    const left=Math.max(3,Math.min(width-w-3,x-w/2)),top=Math.max(3,Math.min(height-h-3,y-h/2));
    const radius=h*.36;
    ctx.beginPath();ctx.moveTo(left+radius,top);
    ctx.arcTo(left+w,top,left+w,top+h,radius);ctx.arcTo(left+w,top+h,left,top+h,radius);
    ctx.arcTo(left,top+h,left,top,radius);ctx.arcTo(left,top,left+w,top,radius);ctx.closePath();
    ctx.fillStyle='#fff2cf';ctx.fill();ctx.strokeStyle='#856044';ctx.lineWidth=Math.max(1,scale*.026);ctx.stroke();
    ctx.fillStyle='#715039';ctx.fillText(text,left+w/2,top+h*.51);ctx.restore();
  }
  function tinyStar(x,y,r,color,rotation=0){
    const points=Array.from({length:8},(_,i)=>{const a=i*pi/4+rotation,s=i%2?r*.32:r;return [x+Math.cos(a)*s,y+Math.sin(a)*s];});
    flat(points,color);
  }
  function drawReactions(time){
    for(const reaction of reactions){
      const {type,actors,node}=reaction,age=Math.max(0,time-reaction.start),t=Math.min(1,age/reaction.duration);
      const still=reaction.reduced||reduced(),fade=still?1:Math.min(1,(1-t)*5);
      const [nx,nz]=nodes[node];
      if(!still&&t<.38&&(type==='capture'||type==='finish')){
        const [cx,cy]=project([nx,nodeHeight(node)+.18,nz]),u=t/.38;
        ctx.save();ctx.globalAlpha=(1-u)**2;
        for(let j=0;j<8;j++){
          const angle=j*pi/4+u*.32,radius=scale*(.25+u*.75);
          tinyStar(cx+Math.cos(angle)*radius,cy+Math.sin(angle)*radius*.68,
            scale*.085*(1-u),j%2?'#fff4c2':'#d69239',angle);
        }
        ctx.restore();
      }
      if(type==='carry'){
        const [sx,sy]=project([nx,nodeHeight(node)+1.80,nz]);
        comicTag('같이 가자!',sx,sy-(still?0:Math.sin(t*pi)*scale*.12),fade);
        if(!still)for(const s of [-1,1])tinyStar(sx+s*scale*.62,sy+scale*.14,scale*.08*(1-t*.3),'#c68c5e',t);
        continue;
      }
      for(const [i,actor] of actors.entries()){
        const {p}=actor;let x=actor.x,z=actor.z,y=actor.y,size=Math.min(1.03,Math.max(.72,actor.size)),action='surprise',facing=1,lean=0,phase=0;
        if(type==='capture'||type==='home'){
          if(!still){
            const u=Math.max(0,Math.min(1,(t-.16-i*.025)/(.84-i*.025))),[hx,hz]=nodes[0];
            const midX=(actor.x+hx)/2+Math.sin(i+1)*.30,midZ=(actor.z+hz)/2+.65;
            const at=v=>[(1-v)**2*actor.x+2*(1-v)*v*midX+v*v*hx,(1-v)**2*actor.z+2*(1-v)*v*midZ+v*v*hz];
            [x,z]=at(u);y=nodeHeight(p.node)*(1-u)+nodeHeight(0)*u+.015;
            if(u>0){
              action='run';phase=(u*5.5+i*.18)%1;facing=horizontal(hx-actor.x,hz-actor.z)<0?-1:1;
              lean=facing*.065;y+=Math.abs(Math.sin(phase*TAU))*.14;
              ctx.save();ctx.globalAlpha=fade*.42;
              for(let j=1;j<4;j++){
                const [dx,dz]=at(Math.max(0,u-j*.035)),[px,py]=project([dx,nodeHeight(0)+.02,dz]);
                ctx.beginPath();ctx.ellipse(px,py,scale*(.07+j*.014),scale*.028,0,0,TAU);ctx.fillStyle=theme.tile;ctx.fill();
              }
              ctx.restore();
            }
            size*=1-u*.22;
          }
          ctx.save();ctx.globalAlpha=fade;
          pawn(p,x,z,y,size,{action,phase,facing,lean,noBase:true});ctx.restore();
          if(i===0&&(still||t<.30)){
            const [sx,sy]=project([x,y+1.38,z]);comicTag(still?'집으로!':'앗!',sx,sy,fade);
          }
        }else if(type==='finish'){
          [x,z]=nodes[0];
          x+=(i-(actors.length-1)/2)*.47*cos;z+=(i-(actors.length-1)/2)*.47*sin;
          const bounce=still?0:Math.abs(Math.sin(t*pi*2))*Math.max(0,1-t)*.35;
          y=nodeHeight(0)+.06+bounce;size=actors.length>1?.74:.95;
          ctx.save();ctx.globalAlpha=fade;
          pawn(p,x,z,y,size,{action:'cheer',noBase:true,lean:still?0:Math.sin(t*TAU)*.07});ctx.restore();
          if(i===0){
            const [sx,sy]=project([x,y+1.45,z]);comicTag('도착!',sx,sy,fade);
            for(let j=0;j<7;j++){
              const a=j*TAU/7,reach=scale*(.40+(still?.23:t*.64)),r=scale*.067*(still?1:1-t*.45);
              tinyStar(sx+Math.cos(a)*reach,sy+scale*.55+Math.sin(a)*reach*.65,r,[theme.bloom,'#d5b061',theme.leaf][j%3],j*.6+(still?0:t));
            }
          }
        }
      }
    }
  }
  function beamShape(n){
    const [x,z]=nodes[n],[cx,cy]=project([x,targetHeight(n),z]);
    const junction=types[n]==='start'||types[n]==='corner'||types[n]==='center';
    const radius=scale*(junction?.59:.48);
    const reach=Math.min(scale*(1.30+.70*lift),Math.max(0,cy-3));
    return {cx,cy,radius,reach};
  }
  function drawBeam(n,elapsed,hover){
    const {cx,cy,radius:r,reach}=beamShape(n);
    const h=Math.max(1,reach*beamRise),depth=r*tilt;
    const gold=hover?'255,160,39':'255,190,67';
    ctx.save();ctx.translate(cx,cy);
    // Light rests on the tile and disperses upward; no opaque frame covers the art.
    ctx.save();ctx.scale(r*1.42,depth*1.42);
    const pool=ctx.createRadialGradient(0,0,.12,0,0,1);
    pool.addColorStop(0,'rgba(251,235,184,'+(hover?.66:.60)+')');
    pool.addColorStop(.58,'rgba('+gold+','+(hover?.48:.42)+')');
    pool.addColorStop(1,'rgba('+gold+',0)');
    ctx.fillStyle=pool;ctx.fillRect(-1,-1,2,2);ctx.restore();
    const oval=(y,rx,ry,color,weight)=>{
      ctx.beginPath();ctx.ellipse(0,y,rx,ry,0,0,TAU);ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.stroke();
    };
    const vertical=stops=>{
      const light=ctx.createLinearGradient(0,depth*.42,0,-h);
      for(const [position,color] of stops)light.addColorStop(position,color);
      return light;
    };
    oval(0,r*1.17,depth*1.17,hover?'rgba(96,55,29,.88)':'rgba(121,80,41,.88)',Math.max(2.2,scale*.07));
    oval(0,r*1.17,depth*1.17,'rgba(255,192,99,.90)',Math.max(1.1,scale*.035));
    ctx.fillStyle=vertical([[0,'rgba(248,230,178,.07)'],[.22,'rgba('+gold+','+(hover?.54:.42)+')'],
      [.67,'rgba(249,235,197,.24)'],[1,'rgba(249,235,197,0)']]);
    ctx.beginPath();ctx.moveTo(-r,0);
    ctx.lineTo(-r*.84,-h);ctx.lineTo(r*.84,-h);ctx.lineTo(r,0);
    ctx.ellipse(0,0,r,depth,0,0,pi);ctx.closePath();ctx.fill();
    const core=vertical([[0,'rgba(255,247,217,.58)'],[.34,'rgba(253,240,201,.40)'],[1,'rgba(253,240,201,0)']]);
    flat([[-r*.34,depth*.39],[-r*.13,-h*.97],[r*.12,-h],[r*.31,depth*.39]],core);
    ctx.strokeStyle=vertical([[0,'rgba(255,246,216,.85)'],[.42,'rgba(252,237,196,.70)'],[1,'rgba(252,237,196,0)']]);
    ctx.lineWidth=Math.max(.95,scale*(hover?.045:.034));
    for(const edge of [-1,-.68,.73,1]){
      const foot=Math.sqrt(1-edge*edge)*depth*.82;
      ctx.beginPath();ctx.moveTo(edge*r,foot);ctx.lineTo(edge*r*.84,-h+foot*.28);ctx.stroke();
    }
    oval(0,r,depth,'rgba(255,254,221,.85)',Math.max(.95,scale*.035));
    // One subdued rising ring replaces sparkling particles; the settled light is still.
    if(elapsed<beamMs){
      const t=elapsed/beamMs,k=1-.18*t;
      oval(-h*t*.86,r*k,depth*k*.63,'rgba(255,243,209,'+(Math.sin(pi*t)*.22)+')',Math.max(.75,scale*.028));
    }
    ctx.restore();
  }
  function flagLayout(allowed){
    if(!options.some(o=>o.label))return [];
    const font=Math.max(13,Math.min(18,scale*.34)),h=font+9;
    ctx.font='bold '+font+'px "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    const placed=[],obstacles=[];
    for(const actor of drawnPawns){
      if(isLifted(actor))continue;
      const [x,foot]=project([actor.x,actor.y,actor.z]),[,head]=project([actor.x,actor.y+1.34*actor.size,actor.z]);
      const r=scale*.43*actor.size;
      obstacles.push({left:x-r,top:head-r*.21,right:x+r,bottom:foot+r*.19});
      if(actor.tag)obstacles.push(actor.tag);
    }
    for(const n of allowed){
      const labels=[...new Set(options.filter(o=>o.team===activeTeam&&o.to===n&&o.label).map(o=>o.label))];
      const label=labels.join('·')||(n===0?'골인':'도착');
      const w=Math.ceil((ctx.measureText(label)?.width??font*label.length)+font*.86+5);
      const {cx,cy,radius,reach}=beamShape(n);
      const rise=Math.max(12,Math.min(reach*.74,scale*1.13)),side=radius*.92+w*.45;
      const candidates=[
        [cx,cy-rise-h*.51],[cx-side,cy-rise*.70],[cx+side,cy-rise*.70],
        [cx-side,cy+radius*.54],[cx+side,cy+radius*.54],[cx,cy+radius*tilt+h*.67]
      ];
      let best=null,bestCost=Infinity;
      for(const [rank,[x,y]] of candidates.entries()){
        const left=Math.max(3,Math.min(width-w-3,x-w/2)),top=Math.max(3,Math.min(height-h-3,y-h/2));
        const flag={n,label,font,left,top,right:left+w,bottom:top+h,cx,cy,radius};
        let cost=rank*3+Math.abs(left+w/2-x)+Math.abs(top+h/2-y);
        for(const rect of [...obstacles,...placed]){
          const overlapX=Math.min(flag.right+3,rect.right)-Math.max(flag.left-3,rect.left);
          const overlapY=Math.min(flag.bottom+3,rect.bottom)-Math.max(flag.top-3,rect.top);
          if(overlapX>0&&overlapY>0)cost+=overlapX*overlapY*4;
        }
        // Keep the rim of each legal square visible, including its neighbour at a fork.
        for(const node of allowed){
          const beam=beamShape(node),rad=beam.radius*.74;
          const dx=Math.max(flag.left-beam.cx,0,beam.cx-flag.right);
          const dy=Math.max(flag.top-beam.cy,0,beam.cy-flag.bottom)/tilt;
          cost+=Math.max(0,rad-Math.hypot(dx,dy))*7;
        }
        if(cost<bestCost){best=flag;bestCost=cost;}
      }
      placed.push(best);
    }
    return placed;
  }
  function drawFlag(flag,hover){
    const {left:l,top:t,right:r,bottom:b,cx,cy,radius,font,label}=flag;
    const h=b-t,mid=(t+b)/2,edge='#6b371c';
    const joinX=Math.max(l+h*.22,Math.min(r-h*.28,cx));
    const joinY=cy>mid?b:t;
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(cx,cy-radius*tilt*.30);ctx.lineTo(joinX,joinY);
    ctx.lineWidth=3.2;ctx.strokeStyle=edge;ctx.stroke();ctx.lineWidth=1.55;ctx.strokeStyle='#f4e3ba';ctx.stroke();
    const pts=[[l+3,t],[r-3,t],[r,t+3],[r-h*.12,mid],[r,b-3],[r-3,b],[l+3,b],[l,b-3],[l,t+3]];
    flat(pts,hover?'#b83d29':'#cf9636',edge,Math.max(1.8,font*.13));
    ctx.fillStyle=hover?'#fff8e8':'#2b2b24';ctx.font='bold '+font+'px "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,(l+r)/2-1,mid);
    ctx.restore();
  }
  function flagAt(x,y,allowed){
    return flags.find(f=>allowed.includes(f.n)&&x>=f.left-1&&x<=f.right+1&&y>=f.top-1&&y<=f.bottom+1);
  }
  function frameBoard(){
    const rotationSpan=Math.abs(cos)+Math.abs(sin),span=10.06*rotationSpan;
    const pad=Math.max(3,Math.min(10,Math.min(width,height)*.014));
    const widthScale=(width-2*pad)/span,availableHeight=(height-2*pad)/widthScale;
    // Reserve the far corner for a full-size, highlighted pawn at the top of its hop,
    // even on an empty board. Only the viewport and deliberate rotation affect the camera.
    const size=pawnSizes[1]*(1+turnGrowth),farCorner=c*rotationSpan;
    const head=nodeHeight(0)+.004+1.15*size;
    const top=(t,l)=>-Math.max(span*.5*boardDepth*t+surface*l,(farCorner*boardDepth+.40*size)*t+(head+stepLift*t)*l);
    const bottom=(t,l)=>(span*.5+.08)*boardDepth*t+.83*l;
    let low=.72,high=.85;
    for(let i=0;i<10;i++){
      const mid=(low+high)/2,l=Math.sqrt(1-mid*mid);
      if(bottom(mid,l)-top(mid,l)<=availableHeight)low=mid;
      else high=mid;
    }
    tilt=low;lift=Math.sqrt(1-tilt*tilt);
    const first=top(tilt,lift),last=bottom(tilt,lift);
    scale=Math.min(widthScale,(height-2*pad)/(last-first));
    ox=width/2;oy=height/2-(first+last)*scale/2;
    framedAngle=angle;
  }
  function paint(time) {
    frame=0;if(dead||!width||!height)return;
    reactions=reactions.filter(reaction=>time-reaction.start<reaction.duration);
    if(turnStart){const t=Math.min(1,(time-turnStart)/420);angle=turnFrom+(turnTo-turnFrom)*(1-(1-t)**3);if(t===1)turnStart=0;}
    // Exact quarter turns preserve horizontal edges at rest.
    if(turnStart){cos=Math.cos(angle);sin=Math.sin(angle);}
    else{
      const cardinal=(Math.round(angle/(pi/2))%4+4)%4;
      cos=[1,0,-1,0][cardinal];sin=[0,1,0,-1][cardinal];
    }
    if(framedAngle!==angle)frameBoard();
    if(emphasisStart!==null&&(reduced()||time-emphasisStart>=emphasisMs))emphasisStart=null;
    drawnPawns=pawnPositions(time);
    const allowed=destinationNodes();
    const key=allowed.length?[activeTeam,...allowed].join('/'):'';
    if(key!==beamKey){beamKey=key;beamStart=time;backdrop=null;}
    const elapsed=reduced()?beamMs:Math.max(0,time-beamStart);
    beamRise=1-(1-Math.min(1,elapsed/510))**3;
    const stationary=!turnStart;
    if(stationary&&backdrop){
      ctx.drawImage(backdrop,0,0,width,height);
    }else{
      backdrop=null;
      drawBoard();
      if(stationary){
        const picture=typeof OffscreenCanvas==='function'?new OffscreenCanvas(canvas.width,canvas.height):canvas.ownerDocument?.createElement('canvas');
        if(picture){
          picture.width=canvas.width;picture.height=canvas.height;
          const copy=picture.getContext('2d');
          if(copy){copy.drawImage(canvas,0,0);backdrop=picture;}
        }
      }
    }
    const dropNodes=gesture?.moved?destinationNodes(gesture.index):allowed;
    const over=gesture?.moved?destinationAt(gesture.x,gesture.y,dropNodes):null;
    for(const n of allowed){
      ctx.save();if(!dropNodes.includes(n))ctx.globalAlpha=.55;
      drawBeam(n,elapsed,n===over);ctx.restore();
    }
    drawPawns();
    drawReactions(time);
    if(!gesture?.moved||!flags.length||turnStart)flags=flagLayout(allowed);
    for(const flag of flags)drawFlag(flag,flag.n===over);
    if(gesture?.moved&&(!gesture.external||insideCanvas(gesture)))drawLifted();
    moves=moves.filter(m=>time-m.start<PAWN_HOP_MS);
    const movingReaction=reactions.some(reaction=>!reaction.reduced&&!reduced());
    if(turnStart||moves.length||movingReaction||(allowed.length&&elapsed<beamMs)||(emphasisStart!==null&&drawnPawns.some(a=>a.p.team===activeTeam||emphasisFrom[a.p.team]>0)))schedule();
    else if(reactions.length&&reactionTimer===null){
      const left=Math.max(16,Math.min(...reactions.map(reaction=>reaction.start+reaction.duration-time)));
      reactionTimer=setTimeout(()=>{reactionTimer=null;schedule();},left+8);reactionTimer?.unref?.();
    }
  }
  function schedule(){if(!dead&&!frame)frame=requestAnimationFrame(paint);}
  function resize() {
    const rect=canvas.getBoundingClientRect();width=rect.width;height=rect.height;
    framedAngle=null;backdrop=null;flags=[];
    if(gesture){gesture.x=gesture.clientX-rect.left;gesture.y=gesture.clientY-rect.top;}
    const ratio=Math.min(window.devicePixelRatio||1,2);
    const w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    ctx.setTransform(ratio,0,0,ratio,0,0);schedule();
  }
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;
  if(ro)ro.observe(canvas);else window.addEventListener('resize',resize);
  function optionFor(actor){
    const here=options.filter(o=>o.team===actor.p.team&&o.from===actor.from);
    return here.find(o=>o.index===actor.p.index)??(actor.from>=0?here[0]:null);
  }
  function isLifted(actor){
    return gesture?.moved&&actor.p.team===gesture.team&&actor.from===gesture.from&&
      (actor.from>=0||actor.p.index===gesture.index);
  }
  function targetHeight(n){return nodeHeight(n)+.025;}
  function destinationNodes(index=null){
    if(!options.length)return targets;
    return [...new Set(options.filter(o=>o.team===activeTeam&&(index==null||o.index===index)).map(o=>o.to))];
  }
  function pawnDistance(actor,px,py){
    const tag=actor.tag;
    if(tag&&px>=tag.left&&px<=tag.right&&py>=tag.top&&py<=tag.bottom)return 0;
    const [x,base]=project([actor.x,actor.y+.10*actor.size,actor.z]);
    const [,head]=project([actor.x,actor.y+1.31*actor.size,actor.z]);
    const dy=py-Math.max(head,Math.min(base,py)),d=Math.hypot(px-x,dy);
    return d<=Math.max(22,.42*actor.size*scale)?d+.04*Math.abs(py-(head+base)/2):Infinity;
  }
  function destinationAt(px,py,allowed){
    const flag=flagAt(px,py,allowed);
    if(flag)return flag.n;
    let nearest=null,distance=Math.max(22,scale*.78);
    for(const n of allowed){
      const [x,z]=nodes[n],[sx,sy]=project([x,targetHeight(n),z]);
      const d=Math.hypot(px-sx,py-sy);
      if(d<distance){nearest=n;distance=d;}
    }
    // A tall figure on an occupied legal square is part of its drop target.
    for(const actor of drawnPawns){
      if(isLifted(actor)||!allowed.includes(actor.from))continue;
      const d=pawnDistance(actor,px,py)+.09*scale;
      if(d<distance){nearest=actor.from;distance=d;}
    }
    // Ground squares and figures take precedence over a shaft behind them.
    if(nearest===null&&beamRise>0&&!drawnPawns.some(a=>!isLifted(a)&&pawnDistance(a,px,py)<Infinity)){
      let closest=Infinity;
      for(const n of allowed){
        const {cx,cy,radius,reach}=beamShape(n),dx=Math.abs(px-cx);
        if(dx<radius*.82 && py<cy && py>cy-reach*beamRise*.86 && cy-py<closest){
          nearest=n;closest=cy-py;
        }
      }
    }
    return nearest;
  }
  function pieceAt(px,py){
    let nearest=null,distance=Infinity;
    for(const actor of drawnPawns){
      const option=optionFor(actor);
      if(!option||option.team!==activeTeam)continue;
      const d=pawnDistance(actor,px,py);
      if(d<distance){
        const [x,y]=project([actor.centerX,actor.y,actor.centerZ]);
        nearest={...option,gripX:(x-px)/scale,gripY:(y-py)/scale};distance=d;
      }
    }
    return nearest;
  }
  function drawLifted(){
    const g=gesture,base=surface+.01,u=(g.x-ox)/scale+g.gripX,d=((g.y-oy)/scale+g.gripY+base*lift)/(tilt*boardDepth);
    const x=u*cos-d*sin,z=u*sin+d*cos;
    const carried=g.external?[{p:g.p,from:-1,size:pawnSizes[1]*(1+turnGrowth),light:1}]:drawnPawns.filter(isLifted);
    if(carried.length)drawPawnGroup(carried.map((actor,i)=>{
      const [side,depth,height,,action]=stackSeats[carried.length][i];
      return {...actor,centerX:x,centerZ:z,x:x+side*cos-depth*sin,z:z+side*sin+depth*cos,ground:base,y:base+.30+height,
        pose:{action:carried.length>1?action:'hop',noBase:true}};
    }),true);
  }
  function local(event){
    const rect=canvas.getBoundingClientRect();
    return [event.clientX-rect.left,event.clientY-rect.top];
  }
  const insideCanvas=g=>g.x>=0&&g.y>=0&&g.x<width&&g.y<height;
  function beginReserveDrag(index,event){
    if(dead||gesture||!interactive)return false;
    const p=reserves.find(p=>p.team===activeTeam&&p.index===index);
    if(!p||!options.some(o=>o.team===p.team&&o.index===index&&o.from===-1))return false;
    const [x,y]=local(event);
    if(selected!==index)flags=[];
    selected=index;skipClick=null;
    gesture={external:true,p,team:p.team,index,from:-1,x,y,clientX:event.clientX,clientY:event.clientY,moved:true,gripX:0,gripY:0};
    schedule();return true;
  }
  function updateReserveDrag(event){
    if(!gesture?.external)return;
    [gesture.x,gesture.y]=local(event);gesture.clientX=event.clientX;gesture.clientY=event.clientY;
    schedule();
  }
  function endReserveDrag(event){
    if(!gesture?.external)return false;
    updateReserveDrag(event);
    const g=gesture,to=insideCanvas(g)?destinationAt(g.x,g.y,destinationNodes(g.index)):null;
    closeGesture(true);
    if(to==null)return false;
    if(dropPawn)dropPawn(g.index,to);else chooseDestination?.(to);
    return true;
  }
  function cancelReserveDrag(){if(gesture?.external)closeGesture(false);}
  function closeGesture(blockClick){
    if(!gesture)return;
    const g=gesture;gesture=null;backdrop=null;
    if(blockClick)skipClick={x:g.x,y:g.y,until:performance.now()+650};
    if(g.captured&&canvas.hasPointerCapture?.(g.id))canvas.releasePointerCapture?.(g.id);
    if(g.fallback){
      window.removeEventListener('pointermove',pointerMove);
      window.removeEventListener('pointerup',pointerUp);
      window.removeEventListener('pointercancel',pointerCancel);
    }
    if(canvas.style)canvas.style.cursor='';
    schedule();
  }
  function canSwitchHere(option,x,y,allowed){
    if(!option||option.index===selected||flagAt(x,y,allowed))return false;
    return drawnPawns.some(actor=>{
      if(optionFor(actor)?.index!==option.index)return false;
      const t=actor.tag;
      if(t&&x>=t.left&&x<=t.right&&y>=t.top&&y<=t.bottom)return true;
      return !allowed.includes(actor.from)&&pawnDistance(actor,x,y)<scale*.29*actor.size;
    });
  }
  function pointerDown(event){
    if(!interactive||!options.length||gesture||event.isPrimary===false||(event.button!=null&&event.button!==0))return;
    skipClick=null;
    const [x,y]=local(event);
    const allowed=destinationNodes(),option=pieceAt(x,y);
    if(!option||flagAt(x,y,allowed))return;
    const tapTo=canSwitchHere(option,x,y,allowed)?null:destinationAt(x,y,allowed);
    const id=event.pointerId??0;
    const g={...option,id,x,y,startX:x,startY:y,clientX:event.clientX,clientY:event.clientY,moved:false,tapTo};
    gesture=g;
    try{if(canvas.setPointerCapture){canvas.setPointerCapture(id);g.captured=true;}}catch{/* detached before capture */}
    if(!g.captured){
      g.fallback=true;
      window.addEventListener('pointermove',pointerMove);window.addEventListener('pointerup',pointerUp);
      window.addEventListener('pointercancel',pointerCancel);
    }
    event.preventDefault?.();
    if(tapTo==null){selected=option.index;choosePawn?.(option.index);}
    schedule();
  }
  function updatePointer(event){
    const g=gesture;
    [g.x,g.y]=local(event);g.clientX=event.clientX;g.clientY=event.clientY;
    if(!g.moved&&Math.hypot(g.x-g.startX,g.y-g.startY)>5){
      g.moved=true;backdrop=null;
      if(g.tapTo!=null){selected=g.index;choosePawn?.(g.index);}
    }
  }
  function pointerMove(event){
    if(!gesture||gesture.id!==(event.pointerId??0))return;
    updatePointer(event);
    if(gesture.moved){
      if(canvas.style)canvas.style.cursor='grabbing';
      event.preventDefault?.();schedule();
    }
  }
  function pointerUp(event){
    if(!gesture||gesture.id!==(event.pointerId??0))return;
    updatePointer(event);
    const g=gesture,to=g.moved?destinationAt(g.x,g.y,destinationNodes(g.index)):null;
    closeGesture(true);event.preventDefault?.();
    if(!g.moved&&g.tapTo!=null){chooseDestination?.(g.tapTo);return;}
    if(to!=null){
      if(dropPawn)dropPawn(g.index,to);
      else chooseDestination?.(to);
    }
  }
  function pointerCancel(event){
    if(gesture&&gesture.id===(event.pointerId??0))closeGesture(true);
  }
  function tap(event){
    if(!interactive)return;
    const [x,y]=local(event);
    if(skipClick&&performance.now()<=skipClick.until&&Math.hypot(x-skipClick.x,y-skipClick.y)<32){skipClick=null;return;}
    const allowed=destinationNodes(),node=destinationAt(x,y,allowed),option=pieceAt(x,y);
    if(option&&(node==null||canSwitchHere(option,x,y,allowed))){
      selected=option.index;choosePawn?.(option.index);schedule();return;
    }
    if(node!=null)chooseDestination?.(node);
  }
  const listeners={pointerdown:pointerDown,pointermove:pointerMove,pointerup:pointerUp,pointercancel:pointerCancel,lostpointercapture:pointerCancel,click:tap};
  for(const [type,listener] of Object.entries(listeners))canvas.addEventListener(type,listener);
  function setTheme(id){
    const next=getTheme(id);if(next.id===theme.id)return theme.id;
    theme=next;backdrop=null;if(canvas.dataset)canvas.dataset.boardTheme=theme.id;schedule();return theme.id;
  }
  if(canvas.dataset)canvas.dataset.boardTheme=theme.id;
  const stopArt=onThemeArtReady(()=>{if(dead)return;backdrop=null;schedule();});
  resize();
  return {
    beginReserveDrag,updateReserveDrag,endReserveDrag,cancelReserveDrag,setTheme,react,clearReactions,getReactionState,
    setTargets(destinations) {
      targets=[...new Set(destinations.filter(n=>nodes[n]))];
      if(!targets.length&&!options.length){beamKey='';beamRise=0;backdrop=null;}
      canvas.classList.toggle('choosing',targets.length>0||options.length>0);schedule();
    },
    setMoves(available=[],selectedIndex=null,canInteract=true){
      interactive=canInteract;backdrop=null;flags=[];
      options=available.filter(o=>o&&TEAMS[o.team]&&validPawnIndex(o.index)&&(o.from===-1||nodes[o.from])&&nodes[o.to]);
      selected=Number.isInteger(selectedIndex)?selectedIndex:null;
      if(!options.length&&!targets.length){beamKey='';beamRise=0;}
      if(gesture&&(!interactive||!options.some(o=>o.index===gesture.index&&o.team===gesture.team&&o.from===gesture.from)))closeGesture(true);
      canvas.classList.toggle('choosing',interactive&&(options.length>0||targets.length>0));
      if(canvas.style)canvas.style.touchAction=interactive&&options.length?'none':'';
      schedule();
    },
    setState(next={}) {
      backdrop=null;flags=[];
      const list=Array.isArray(next.pieces)?next.pieces.filter(p=>p&&TEAMS[p.team]&&validPawnIndex(p.index)&&nodes[p.node]).map(p=>({...p})):[];
      const waiting=Array.isArray(next.waiting)?next.waiting.filter(p=>p&&TEAMS[p.team]&&validPawnIndex(p.index)).map(p=>({...p})):[];
      const roundChanged=hasState&&next.roundId!=null&&roundId!=null&&next.roundId!==roundId;
      if(roundChanged||next.animateReactions===false||(next.snap&&!next.lastMove))clearReactions();
      if(hasState&&!roundChanged&&(!next.snap||next.lastMove)&&next.animateReactions!==false){
        for(const event of detectPawnReactions(pieces,list,waiting,next.lastMove))react(event);
      }
      hasState=true;roundId=next.roundId??roundId;
      if(next.boardTheme||next.themeId||next.theme)setTheme(next.boardTheme??next.themeId??next.theme);
      if(next.snap)moves=[];
      else if(!reduced()){
        const now=performance.now();
        moves=moves.filter(v=>now-v.start<PAWN_HOP_MS);
        for(const p of list){
          const prev=pieces.find(o=>o.team===p.team&&o.index===p.index);
          if(prev&&prev.node===p.node)continue;
          moves=moves.filter(v=>v.team!==p.team||v.index!==p.index);
          moves.push({team:p.team,index:p.index,from:nodes[prev?.node]??nodes[0],start:now});
        }
      }
      reserves=waiting;
      pieces=list;setActiveTeam(next.activeTeam??null);tileState=next;
      if(gesture&&(gesture.team!==activeTeam||(gesture.external&&!reserves.some(p=>p.team===gesture.team&&p.index===gesture.index))))closeGesture(true);
      schedule();
    },
    rotate(direction=1) {
      backdrop=null;flags=[];
      turnFrom=angle;turnTo+=(direction<0?-1:1)*pi/2;
      if(reduced()){angle=turnTo;turnStart=0;} else turnStart=performance.now();
      schedule();
    },
    destroy(){
      dead=true;stopArt();backdrop=null;clearReactions();closeGesture(false);
      if(frame)cancelAnimationFrame(frame);
      for(const [type,listener] of Object.entries(listeners))canvas.removeEventListener(type,listener);
      ro?.disconnect();window.removeEventListener('resize',resize);
    }
  };
}
