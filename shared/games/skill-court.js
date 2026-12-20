// Isolated practice positions, never connected to a match or score service.
(()=>{
 const lessons={
 chess:[
 ['룩으로 끝내기','k06 p13 p14 p15 W62 R56','R',0,'마지막 줄을 봉쇄했어요.'],
 ['퀸과 왕의 협공','k00 W18 Q41','Q',9,'왕이 퀸을 지켜요.'],
 ['두 룩의 사다리','k04 W62 R14 R48','R',0,'두 룩이 한 줄씩 막았어요.']
 ],
 janggi:[
 ['포로 차 잡기','포65 졸38 차11 마30','포',11,'말 하나를 다리로 삼아요.'],
 ['마로 포 잡기','마57 졸48 포68 차40','마',68,'먼저 한 칸, 대각선 한 칸.'],
 ['상으로 마 잡기','상67 마52 차40 졸58','상',52,'가로로 한 칸, 대각선 두 칸.']
 ]};
 const glyph={k:'♚',W:'♚',Q:'♛',R:'♜',p:'♟'};
 document.addEventListener('click',event=>{
  const launch=event.target.closest?.('[data-drill]');
  if(!launch)return;
  const kind=launch.dataset.drill;
  if(!lessons[kind]&&kind!=='bank')return;
  const d=document.createElement('dialog');
  d.setAttribute('aria-label',launch.textContent);
  d.style.cssText='margin:auto;width:min(94vw,440px);max-height:94dvh;box-sizing:border-box;border:1px solid #527884;background:#0b2130;color:#fff;border-radius:22px;padding:16px;text-align:center';
  d.innerHTML='<style>dialog[data-court]::backdrop{background:#03101adb} [data-court] button{border:0;border-radius:12px;background:#254359;color:white;padding:10px 15px;font:bold 15px system-ui} [data-court] button:focus-visible{outline:2px solid #ffdd83}</style><header style="display:flex;justify-content:space-between;align-items:center"><b></b><button>닫기</button></header><main style="margin:14px auto;touch-action:none"></main><div role="status" style="font-size:15px;min-height:28px"></div><button hidden style="background:#ffda80;color:#092334">다음</button>';
  d.dataset.court=kind;
  const [close,next]=d.querySelectorAll('button'),stage=d.querySelector('main'),note=d.querySelector('[role=status]');
  let level=0,frame,done=false;
  close.onclick=()=>d.close();
  d.onclose=()=>{cancelAnimationFrame(frame);d.remove();launch.focus()};
  document.body.append(d);d.showModal();
  function finish(text){
   done=true;note.textContent=text;next.hidden=false;
   next.textContent=level===2?'연습 완료':'다음 판';
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches)stage.animate?.([{filter:'brightness(1.6)'},{filter:'none'}],500);
  }
  function draw(){
   done=false;next.hidden=true;
   const title=d.querySelector('b');
   title.textContent=(level+1)+' / 3　'+(kind==='bank'?'쿠션 맞히기':lessons[kind][level][0]);
   stage.replaceChildren();
   if(kind==='bank')return bank();
   const [,layout,unit,target,reason]=lessons[kind][level],j=kind==='janggi',n=j?9:8;
   const pieces=new Map(layout.split(' ').map(s=>[+s.slice(1),s[0]]));
   let chosen=null;
   stage.style.cssText='display:grid;touch-action:manipulation;margin:14px auto;width:min(100%,49dvh);grid-template-columns:repeat('+n+',1fr)';
   note.textContent=j?'청색 '+unit+'를 선택하세요.':'흰 '+(unit==='Q'?'퀸':'룩')+'을 선택하세요.';
   for(let i=0;i<n*(j?10:8);i++){
    const cell=document.createElement('button'),p=pieces.get(i),x=i%n,y=Math.floor(i/n);
    cell.style.cssText='position:relative;aspect-ratio:1;min-width:0;border-radius:0;padding:0;display:grid;place-items:center;font:700 min(7.3vw,4.5dvh,32px)/1 Georgia,serif;background:'+(j?'#e5bc76':(x+y)%2?'#508583':'#96bfb0')+';color:'+(j?'#98291f':'#102037');
    cell.dataset.square=i;cell.setAttribute('aria-label',(x+1)+'열 '+(y+1)+'행 '+(p||''));
    if(j)cell.style.backgroundImage='linear-gradient(90deg,transparent 48%,#906742 48% 52%,transparent 52%),linear-gradient(transparent 48%,#906742 48% 52%,transparent 52%)';
    if(p){
     const token=document.createElement('span');token.textContent=glyph[p]||p;
     if(j)token.style.cssText='font-size:.74em;border:2px solid;border-radius:50%;background:#fff2ca;padding:6%';
     if(j?[unit,'졸'].includes(p):p===p.toUpperCase())token.style.color=j?'#075196':'#fff';
     cell.append(token);
    }
    cell.onclick=()=>{
     if(done)return;
     if(p===unit){
      if(chosen)chosen.style.outline='';
      chosen=cell;cell.style.outline='3px solid #ffd64a';cell.style.outlineOffset='-3px';note.textContent='도착할 곳을 탭하세요.';return;
     }
     if(!chosen)return;
     if(i!==target || (!j&&level===2&&chosen.dataset.square!=='48')){
      note.textContent='다른 경로를 찾아보세요.';
      return;
     }
     cell.replaceChildren(chosen.firstChild);chosen.style.outline='';finish(reason);
    };
    stage.append(cell);
   }
  }
  function bank(){
   const c=document.createElement('canvas');c.width=600;c.height=840;c.style.cssText='width:min(100%,38dvh);touch-action:none;border:7px solid #8b5937;border-radius:14px';
   stage.append(c);
   const ctx=c.getContext('2d'),[sx,sy,tx,ty]=[[135,680,200,165],[465,700,305,120],[246,710,405,250]][level];
   let aim=[580,415],moving=false;
   note.textContent='벽을 한 번 튕겨 빨간 공을 맞히세요.';
   function line(x,y,u,v){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke()}
   function ball(x,y,color){
    const g=ctx.createRadialGradient(x-7,y-8,1,x,y,21);g.addColorStop(0,'white');g.addColorStop(.28,color);g.addColorStop(1,color==='#ff4b46'?'#981537':'#acbfd7');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,20,0,7);ctx.fill();
   }
   function paint(x,y,path){
    ctx.fillStyle='#075950';ctx.fillRect(0,0,600,840);
    ctx.fillStyle='#ffdc91';for(let k=1;k<7;k++)for(const a of [4,588])ctx.fillRect(a,120*k,8,8);
    ctx.strokeStyle='#c9f5db';ctx.lineWidth=3;ctx.setLineDash([9,10]);
    if(path){line(sx,sy,path.x,path.y);line(path.x,path.y,path.x+path.dx*120,path.y+path.dy*120)}
    ball(tx,ty,'#ff4b46');ball(x,y,'#ffffff');
   }
   function ray(){
    let dx=aim[0]-sx,dy=aim[1]-sy,L=Math.hypot(dx,dy)||1;dx/=L;dy/=L;
    const a=dx?(dx>0?580-sx:20-sx)/dx:Infinity,b=dy?(dy>0?820-sy:20-sy)/dy:Infinity,m=Math.min(a,b);
    return {x:sx+m*dx,y:sy+m*dy,dx:a<=b?-dx:dx,dy:b<=a?-dy:dy,m};
   }
   function point(e){
    const r=c.getBoundingClientRect(),x=(e.clientX-r.left-c.clientLeft)*600/c.clientWidth,y=(e.clientY-r.top-c.clientTop)*840/c.clientHeight;
    if(Math.hypot(x-sx,y-sy)>8)aim=[x,y];
    paint(sx,sy,ray());
   }
   c.onpointerdown=e=>{if(!moving&&!done){c.setPointerCapture(e.pointerId);point(e)}};
   c.onpointermove=e=>{if(c.hasPointerCapture(e.pointerId)&&!moving&&!done)point(e)};
   c.onpointerup=e=>{
    if(moving||done||!c.hasPointerCapture(e.pointerId))return;
    point(e);moving=true;
    const p=ray(),start=performance.now();let dist=0;
    function tick(now){
     let x=sx,y=sy;
     const end=(now-start)*1.25;
     while(dist<=end){
      const t=dist-p.m;
      x=t<0?sx+(p.x-sx)*dist/p.m:p.x+p.dx*t;
      y=t<0?sy+(p.y-sy)*dist/p.m:p.y+p.dy*t;
      if(Math.hypot(x-tx,y-ty)<40&&t>0){paint(x,y);finish('성공! 입사각과 반사각이 같아요.');return}
      if(x<19.99||x>580.01||y<19.99||y>820.01||Math.hypot(x-tx,y-ty)<40){moving=false;note.textContent='각도를 바꿔 다시 쳐보세요.';paint(sx,sy,p);return}
      dist+=2;
     }
     paint(x,y);frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
   };
   paint(sx,sy,ray());
  }
  next.onclick=()=>{if(++level===3)d.close();else draw()};draw();
 });
})();
