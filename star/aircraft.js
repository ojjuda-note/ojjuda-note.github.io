import {bearing} from './astro.js';
import {radiusKm,region,readFlights,skyFlights,routeLabel} from './aircraft-data.js?v=20261214-air2';

const api='https://ziezbdjofcugznowiuda.supabase.co/functions/v1/star-aircraft';
const publishable='sb_publishable_iUpPUBr2HlJr9LhDRVtB0Q_toJUMazo';
const options={credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'};
const $=id=>document.getElementById(id);
const show=(el,s)=>{if(el.textContent!==s)el.textContent=s;};
const num=n=>Math.round(n).toLocaleString('ko-KR');
const title=o=>[o.airline,o.callsign].filter(Boolean).join(' ');
const routeKey=o=>o.id+'/'+o.callsign;
const range=o=>o.range.toFixed(1)+' km';
const icon='M0 -11 C1 -11 1.6 -9 1.6 -7 L1.6 -3 L10 2 L10 4 L1.6 2 L1 7 L4 9 L4 10.4 L0 9.5 L-4 10.4 L-4 9 L-1 7 L-1.6 2 L-10 4 L-10 2 L-1.6 -3 L-1.6 -7 C-1.6 -9 -1 -11 0 -11Z';

export function aircraftLayer({place,isActive,onPick,onChange,onRemove,redraw}){
 const button=$('aircraftPicker'),dialog=$('aircraftFinder'),toggle=$('aircraftLayer'),list=$('aircraftList');
 const status=$('aircraftStatus'),empty=$('aircraftEmpty'),retry=$('retryAircraft'),search=$('aircraftSearch');
 const glyph=new Path2D(icon),routes=new Map();
 const preference='ojjuda.sky.show-aircraft';
 let enabled=true,timer,pending,routeRequest,tracked=null,area='',next=0,limitedUntil=0,failures=0;
 let rows=[],marks=[],state='loading',keys='',snapshot=0;

 async function lookupRoute(o){
  const key=routeKey(o);
  if(routes.has(key)||routeRequest?.key===key)return;
  routeRequest?.cancel.abort();
  const cancel=new AbortController(),timeout=setTimeout(()=>cancel.abort(),6000);
  routeRequest={key,cancel};
  try{
   // The static route directory only needs the selected callsign.
   const url='https://vrs-standing-data.adsb.lol/routes/'+o.callsign.slice(0,2)+'/'+o.callsign+'.json';
   const res=await fetch(url,{...options,signal:cancel.signal});
   if(!res.ok)throw Error();
   const label=routeLabel(await res.json(),o.callsign,o);
   if(routeRequest?.cancel===cancel)routes.set(key,label);
  }catch{
   if(routeRequest?.cancel===cancel)routes.set(key,'');
  }finally{
   clearTimeout(timeout);
   if(routeRequest?.cancel===cancel){routeRequest=null;update();}
  }
 }
 function cancelRoute(){routeRequest?.cancel.abort();routeRequest=null;}
 function track(obj){
  if(tracked===(obj?.id??null))return;
  cancelRoute();tracked=obj?.id??null;
  if(obj&&enabled&&isActive())void lookupRoute(obj);
 }
 function details(o){
  const key=routeKey(o),route=routes.get(key);
  const position=bearing(o.az)+' · 위로 '+o.alt.toFixed(1)+'° · 거리 '+range(o);
  const stats=[o.model,'고도 약 '+num(o.height)+' m',o.speed==null?'':'시속 '+num(o.speed)+' km'].filter(Boolean).join(' · ');
  return {name:title(o),position,stats,route:route?'추정 노선  '+route:route===undefined?'노선 확인 중…':'노선 정보 없음',age:o.age+'초 전 수신 · 예상 위치'};
 }
 function renderList(){
  if(!dialog.open)return;
  const key=search.value.trim().toUpperCase();
  const matches=marks.filter(o=>!key||title(o).includes(key)||o.model.includes(key));
  const current=matches.map(o=>o.id).join('/');
  if(keys!==current){
   const focus=document.activeElement?.dataset?.plane;
   const fragment=document.createDocumentFragment();
   for(const o of matches){
    const btn=document.createElement('button');btn.type='button';btn.dataset.plane=o.id;
    const left=document.createElement('span'),right=document.createElement('span');
    left.append(document.createElement('b'),document.createElement('small'));
    right.append(document.createElement('b'),document.createElement('small'));
    btn.append(left,right);fragment.append(btn);
   }
   list.replaceChildren(fragment);keys=current;
   if(focus)list.querySelector('[data-plane="'+focus+'"]')?.focus({preventScroll:true});
  }
  matches.forEach((o,i)=>{
   const [a,b]=list.children[i].children;
   show(a.firstChild,title(o));
   show(a.lastChild,[o.model,'고도 '+num(o.height)+' m'].filter(Boolean).join(' · '));
   show(b.firstChild,bearing(o.az)+' · '+o.alt.toFixed(1)+'°');
   show(b.lastChild,range(o));
  });
  const where=place.live?'현재 위치':'서울 기준';
  show(status,where+' · 반경 '+radiusKm+' km · '+marks.length+'대');
  const limited=Date.now()<limitedUntil;
  const error=limited?'조회 한도에 도달했어요. 잠시 후 다시 시도해 주세요.':
   state==='stale'?'수신 자료가 오래되어 위치를 숨겼어요.':
   state==='error'?'비행기 위치를 받지 못했어요.':null;
  const note=error||(!marks.length?(state==='loading'?'비행기 위치를 확인하고 있어요.':'지금 주변에서 수신한 민항기가 없어요.'):
   !matches.length?'일치하는 항공편이 없어요.':'');
  show(empty,note);empty.hidden=!note;
  retry.hidden=!error||limited;retry.disabled=Boolean(pending);
  show($('aircraftTime'),snapshot?'최근 조회 '+new Date(snapshot).toLocaleTimeString('ko-KR',{hourCycle:'h23'}):'');
 }
 function update(){
  if(!enabled||!isActive())return;
  marks=skyFlights(rows,place,Date.now());
  renderList();
  if(tracked){
   const focus=marks.find(o=>o.id===tracked);
   if(focus){void lookupRoute(focus);onChange(focus);}
   else {track(null);onRemove(true);}
  }
  redraw();
 }
 function limit(res){
  const retryAfter=res.headers.get('Retry-After');
  const seconds=Number(retryAfter)||((Date.parse(retryAfter)-Date.now())/1000)||3600;
  limitedUntil=Date.now()+Math.max(60,seconds)*1000;
 }
 async function refresh(){
  if(pending||!enabled||!isActive()||Date.now()<limitedUntil)return;
  const control=new AbortController(),timeout=setTimeout(()=>control.abort(),8000);
  pending=control;
  try{
   const res=await fetch(api+'?region='+area,{...options,headers:{apikey:publishable},signal:control.signal});
   if(pending!==control)return;
   if(res.status===429)limit(res);
   if(!res.ok)throw Error('network');
   const data=await res.json();
   if(pending!==control)return;
   const now=Date.now();
   rows=readFlights(data,now);snapshot=now;failures=0;state='ready';
   next=now+15000;
  }catch(error){
   if(pending!==control)return;
   failures++;state=error.message==='stale'?'stale':'error';
   next=Date.now()+Math.min(120000,15000*2**Math.min(failures-1,3));
  }finally{
   clearTimeout(timeout);
   if(pending===control){pending=null;update();}
  }
 }
 function pause(){
  clearInterval(timer);timer=null;
  pending?.abort();pending=null;cancelRoute();
 }
 function step(){
  if(!enabled||!isActive()){pause();return;}
  if(Date.now()>=next)void refresh();
  update();
 }
 function resume(){
  if(!enabled||!isActive())return;
  const cell=region(place);
  if(cell!==area){
   pause();area=cell;next=0;snapshot=0;rows=[];state='loading';failures=0;
  }
  if(!timer)timer=setInterval(step,1000);
  step();
 }
 function setEnabled(value){
  enabled=value;toggle.checked=value;button.classList.toggle('on',value);
  dialog.toggleAttribute('data-off',!value);
  if(!value){show(status,'지도에서 비행기를 숨겼어요.');show($('aircraftTime'),'');}
 }
 try{enabled=localStorage.getItem(preference)!=='false';}catch{}
 setEnabled(enabled);
 function open(){
  if(!dialog.open)dialog.showModal();
  resume();
 }
 toggle.onchange=()=>{
  setEnabled(toggle.checked);
  try{localStorage.setItem(preference,String(enabled));}catch{}
  if(enabled){resume();return;}
  pause();
  rows=[];marks=[];tracked=null;search.value='';keys='';list.replaceChildren();routes.clear();
  snapshot=0;state='loading';next=0;onRemove(false);redraw();
 };
 $('closeAircraft').onclick=()=>dialog.close();
 retry.onclick=()=>{if(!pending&&Date.now()>=limitedUntil){state='loading';next=0;step();}};
 search.oninput=()=>{list.scrollTop=0;renderList();};
 list.onclick=e=>{
  const id=e.target.closest('button[data-plane]')?.dataset.plane;
  const obj=marks.find(o=>o.id===id);
  if(obj){dialog.close();onPick(obj,true);}
 };
 function draw(ctx,project,onScreen,aboveTerrain,hit){
  if(!enabled||!marks.length)return;
  ctx.save();ctx.lineJoin='round';ctx.strokeStyle='#151426';ctx.lineWidth=2.8;
  for(const o of marks){
   if(!aboveTerrain(o.local)&&o.id!==tracked)continue;
   const p=project(o.local);if(!onScreen(p,15))continue;
   const q=o.ahead&&project(o.ahead);
   ctx.save();ctx.translate(...p);
   if(q&&Math.hypot(q[0]-p[0],q[1]-p[1])>.001)ctx.rotate(Math.atan2(q[0]-p[0],p[1]-q[1]));
   if(o.id===tracked)ctx.scale(1.18,1.18);
   ctx.fillStyle=o.id===tracked?'#fff2b8':'#ffc566';
   ctx.stroke(glyph);ctx.fill(glyph);ctx.restore();
   hit.push({obj:o,p,score:-12});
  }
  ctx.restore();
 }
 return {open,resume,pause,draw,details,track};
}
