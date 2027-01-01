import {mouths,mouthNames,initialLayout,readLayout,writeLayout,layoutLink,layoutProblem} from './layout.mjs?v=1';

const ballNames=['흰 공','1번 공','4번 공','5번 공','6번 공','7번 공'];
const colors=['#fff8e8','#ffcf39','#af79fc','#f88340','#199581','#ac4546'];
const round=x=>Math.round(x*10)/10;
const copy=value=>({...value,balls:value.balls.map(p=>p.slice())});
const tip='공을 끌거나 놓을 위치를 누르세요.';
const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]};

function shape(parent,type,attrs,text){
 const item=document.createElementNS('http://www.w3.org/2000/svg',type);
 for(const [k,v] of Object.entries(attrs))item.setAttribute(k,v);
 if(text!=null)item.textContent=text;
 parent.append(item);
 return item
}
function renderCourse(board,draft,active){
 const rows=board.querySelector('g');
 rows.replaceChildren();
 const line=(x1,y1,x2,y2,stroke,width=.18,extra={})=>shape(rows,'line',{x1,y1,x2,y2,stroke,'stroke-width':width,...extra});
 const circle=(cx,cy,r,fill,more={})=>shape(rows,'circle',{cx,cy,r,fill,...more});
 const stroke=(stroke,width=.18)=>({stroke,'stroke-width':width});
 const dash={'stroke-dasharray':'.9 1.1'};
 for(let x=-20;x<=20;x+=5)line(x,-50,x,50,'#a0e8dd34',.13);
 for(let y=-45;y<=45;y+=5)line(-25,y,25,y,'#a0e8dd34',.13);
 for(let i=-3;i<=3;i++)for(const s of [-1,1]){
  circle(s*27.1,i*12.5,.4,'#f3cc88');
  if(Math.abs(i)<=1)circle(i*12.5,s*52.1,.4,'#f3cc88')
 }
 const from=draft.balls[1],to=mouths[draft.pocket];
 line(...from,...to,'#ffdd91aa',.32,dash);
 for(const [i,[x,z]] of mouths.entries()){
  const chosen=draft.pocket===i;
  if(chosen)circle(x,z,3.45,'#fdce6626',stroke('#f5d18c',.32));
  circle(x,z,2.42,'#07151b',stroke(chosen?'#ffda6b':'#b08956',chosen?.74:.16))
 }
 const [x,z]=draft.balls[active];
 line(-25,z,25,z,'#e1fffa66',.22,dash);line(x,-50,x,50,'#e1fffa66',.22,dash);
 for(let i=0;i<draft.balls.length;i++){
  const [x,z]=draft.balls[i];
  if(i===active)circle(x,z,3.15,'#b7fff223',stroke('#f7fff7',.45));
  circle(x+.23,z+.55,1.42,'#062328ad');
  circle(x,z,1.32,colors[i],stroke('#14292c',.22));
  circle(x-.35,z-.5,.45,'#ffffffb0');
  if(i){
   const tx=x>19?x-3.9:x+3.9,tz=z<-45?z+3.6:z-2.2;
   const crowded=draft.balls.some(([a,b],j)=>i!==j&&Math.hypot(a-tx,b-tz)<3);
   if(!crowded)shape(rows,'text',{x:tx,y:tz,'text-anchor':'middle','font-size':3.45,'font-weight':800,fill:'#fff9de',stroke:'#103e3b','stroke-width':.52,'paint-order':'stroke'},i===1?1:i+2)
  }
 }
}

// Opening the editor always works on an independent copy. Leaving a board,
// copying a challenge and loading one are three distinct user actions.
export function maker(dialog,initial,play,notice='',solved=false){
 if(dialog.open)return;
 let draft=copy(initial||initialLayout()),active=0,drag=null;
 const $=id=>dialog.querySelector('[data-'+id+']');
 const board=$('board'),pick=$('pick'),target=$('target'),strength=$('weight'),status=$('note');
 const code=$('code'),more=$('more'),exports=$('exports');
 const tested=solved&&initial?writeLayout(initial):null;
 const share=typeof navigator.share==='function';
 $('send').hidden=!share;
 target.replaceChildren(...mouthNames.map((label,i)=>new Option(label,String(i))));
 function report(message,error=false){
  status.textContent=message;
  status.toggleAttribute('data-warning',error);
  const reply=$('reply');
  reply.textContent=more.open&&message!==tip?message:'';
  reply.toggleAttribute('data-warning',error);
  if(reply.textContent&&dialog.open)reply.scrollIntoView({block:'nearest'})
 }
 function redraw(message=tip){
  renderCourse(board,draft,active);
  if(pick.length!==draft.balls.length)
   pick.replaceChildren(...draft.balls.map((_,i)=>new Option(ballNames[i],String(i))));
  pick.value=String(active);target.value=String(draft.pocket);
  $('plus').disabled=draft.balls.length>=6;$('minus').disabled=draft.balls.length<=2;
  $('minus').setAttribute('aria-label',active>=2?ballNames[active]+' 빼기':'마지막 장애물 빼기');
  const [x,z]=draft.balls[active];
  $('coord').textContent='X '+x.toFixed(1)+'  ·  Z '+z.toFixed(1);
  board.setAttribute('aria-label',ballNames[active]+' 선택됨. 방향키로 이동, Shift와 함께 0.1칸씩 이동');
  $('fixed').checked=!!draft.power;strength.hidden=!draft.power;
  $('force').textContent=draft.power?draft.power+'% 고정':'힘 자유';
  if(draft.power)strength.value=String(draft.power);
  const cleared=tested===writeLayout(draft);
  $('tested').textContent=cleared?'✓ 이 배치로 직접 성공했어요.':'아직 성공하지 않은 배치예요. 먼저 도전해 볼 수 있어요.';
  $('tested').toggleAttribute('data-done',cleared);
  exports.hidden=true;code.value='';
  report(message)
 }
 function set(x,z){
  const trial=copy(draft);
  trial.balls[active]=[round(Math.max(-23.8,Math.min(23.8,x))),round(Math.max(-48.8,Math.min(48.8,z)))];
  const problem=layoutProblem(trial);
  if(problem){report(problem,true);return}
  draft=trial;redraw()
 }
 board.onpointerdown=e=>{
  if(e.button!==0||drag!=null)return;
  const p=point(e);if(!p)return;
  const [x,z]=p;
  let nearest=-1,best=4.8;
  draft.balls.forEach(([a,b],i)=>{
   const d=Math.hypot(x-a,z-b);
   if(d<best){best=d;nearest=i}
  });
  const hole=mouths.findIndex(([a,b])=>Math.hypot(x-a,z-b)<3.6);
  if(hole>=0&&best>2){
   draft.pocket=hole;redraw('목표는 '+mouthNames[hole]+' 포켓이에요.');return
  }
  if(nearest!==-1)active=nearest;
  drag={id:e.pointerId,dx:nearest!==-1?draft.balls[active][0]-x:0,dz:nearest!==-1?draft.balls[active][1]-z:0};
  board.setPointerCapture(e.pointerId);
  if(nearest===-1)set(x,z);else redraw()
 };
 function point(e){
  const m=board.getScreenCTM();
  if(!m)return;
  const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
  return [pt.x,pt.y]
 }
 board.onpointermove=e=>{
  if(e.pointerId!==drag?.id)return;
  const p=point(e);
  if(p)set(p[0]+drag.dx,p[1]+drag.dz)
 };
 board.onpointerup=board.onpointercancel=board.onlostpointercapture=e=>{if(e.pointerId===drag?.id)drag=null};
 function step(key,step){
  const [x,z]=draft.balls[active],[dx,dz]=directions[key];set(x+dx*step,z+dz*step)
 }
 board.onkeydown=e=>{
  if(!Object.hasOwn(directions,e.key))return;
  e.preventDefault();e.stopPropagation();step(e.key,e.shiftKey?.1:1)
 };
 for(const button of dialog.querySelectorAll('[data-nudge]'))button.onclick=()=>step(button.dataset.nudge,.1);
 pick.onchange=()=>{active=+pick.value;redraw()};
 target.onchange=()=>{draft.pocket=+target.value;redraw()};
 $('fixed').onchange=()=>{draft.power=$('fixed').checked?+strength.value:0;redraw()};
 strength.oninput=()=>{draft.power=+strength.value;redraw()};
 $('plus').onclick=()=>{
  if(draft.balls.length>=6)return;
  for(const z of [-9,9,-18,18,-27,27,-36,36]){
   const trial={...draft,balls:[...draft.balls,[0,z]]};
   if(!layoutProblem(trial)){draft=trial;active=draft.balls.length-1;redraw();return}
  }
 };
 $('minus').onclick=()=>{
  if(draft.balls.length<=2)return;
  draft.balls.splice(active>=2?active:draft.balls.length-1,1);
  active=Math.min(active,draft.balls.length-1);redraw()
 };
 $('clear').onclick=()=>{draft=initialLayout();active=0;redraw()};
 $('back').onclick=()=>dialog.close();
 $('run').onclick=()=>{
  const value=writeLayout(draft);
  if(!value){report('공을 다시 배치하세요.',true);return}
  dialog.close();play(value)
 };
 $('load').onclick=()=>{
  const input=$('input').value.trim();
  const value=readLayout(input.slice(input.lastIndexOf('#')+1));
  if(!value){report('코드를 확인해 주세요. 현재 배치는 그대로예요.',true);return}
  draft=value;active=0;more.open=false;redraw('배치를 불러왔어요. 도전을 시작해 보세요.');
  dialog.scrollTop=0;board.focus({preventScroll:true})
 };
 function prepare(){
  const text=layoutLink(location.href,draft);
  exports.hidden=false;code.value=text;
  return text
 }
 $('copy').onclick=async()=>{
  const value=prepare();
  try{
   await navigator.clipboard.writeText(value);
   if(dialog.open&&value===code.value)report(value.startsWith('OJ1')?'도전 코드를 복사했어요.':'도전 링크를 복사했어요.')
  }catch{
   if(!dialog.open||value!==code.value)return;
   code.focus();code.select();report('선택한 내용을 직접 복사해 주세요.')
  }
 };
 $('send').onclick=async()=>{
  const value=prepare();
  if($('send').disabled)return;
  $('send').disabled=true;
  try{
   if(value.startsWith('OJ1'))await navigator.share({title:'오쭈다 한 수 도전',text:value});
   else await navigator.share({title:'오쭈다 한 수 도전',url:value})
  }catch(error){
   if(dialog.open&&value===code.value)report(error?.name==='AbortError'?'공유를 취소했어요.':'공유할 수 없어요. 복사해서 보내세요.')
  }finally{$('send').disabled=false}
 };
 dialog.onclose=()=>{drag=null;$('input').value='';code.value=''};
 more.ontoggle=()=>{if(more.open&&dialog.open)more.scrollIntoView({block:'nearest'})};
 $('input').value='';strength.value=String(draft.power||35);more.open=false;
 redraw();if(notice)report(notice,true);
 dialog.showModal();dialog.scrollTop=0
}
