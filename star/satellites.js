import {altaz,bearing} from './astro.js';

const byId=id=>document.getElementById(id);
const number=n=>n.toLocaleString('ko-KR');
const dateFormat=new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const display=(node,text)=>{if(node.textContent!==text)node.textContent=text;};

export function satelliteLayer({place,daylight,isActive,redraw,onPick,onRemove}){
 const picker=byId('satellitePicker'),dialog=byId('satelliteFinder'),layer=byId('satelliteLayer');
 const status=byId('satelliteStatus'),list=byId('satelliteList'),retry=byId('retrySatellites');
 const search=byId('satelliteSearch'),skyTab=byId('satelliteSkyTab'),allTab=byId('satelliteAllTab');
 const pager=byId('satellitePages'),previous=byId('satellitePrevious'),next=byId('satelliteNext');
 const preference='ojjuda.sky.show-satellites';
 let worker,enabled=true,marks=[],tracked=null,scope='sky',page=0,revision=0,rowKey='',failed=false;

 try{enabled=localStorage.getItem(preference)!=='false';}catch{}
 function setEnabled(value){
  enabled=value;layer.checked=value;picker.classList.toggle('on',value);
  dialog.toggleAttribute('data-off',!value);
  if(!value)display(status,'지도에서 위성을 숨겼어요.');
 }
 setEnabled(enabled);
 function query(){
  skyTab.setAttribute('aria-pressed',String(scope==='sky'));
  allTab.setAttribute('aria-pressed',String(scope==='all'));
  worker?.postMessage({type:'query',scope,query:search.value.trim(),page,revision:++revision});
 }
 function showList(data,loading=false){
  if(!data||data.revision!==revision||!dialog.open)return;
  page=data.page;
  const key=data.items.map(row=>row[0]).join('/');
  if(key!==rowKey){
   const focused=document.activeElement?.dataset.norad;
   const fragment=document.createDocumentFragment();
   for(const [id,name] of data.items){
    const row=document.createElement('button');row.type='button';row.className='satellite-row';row.dataset.norad=id;
    const caption=document.createElement('span'),label=document.createElement('b'),catalogNumber=document.createElement('small');
    label.textContent=name;catalogNumber.textContent='NORAD '+id;caption.append(label,catalogNumber);
    row.append(caption,document.createElement('small'));fragment.append(row);
   }
   list.replaceChildren(fragment);rowKey=key;
   if(focused)list.querySelector('[data-norad="'+focused+'"]')?.focus({preventScroll:true});
  }
  data.items.forEach(([, ,az,alt],i)=>{
   const row=list.children[i],valid=Number.isFinite(alt);row.disabled=!valid;
   const angle=valid?bearing(az)+' · '+Math.round(alt)+'°':'현재 위치 자료 없음';
   display(row.lastElementChild,angle);row.lastElementChild.classList.toggle('sat-up',valid&&alt>=0);
  });
  const empty=byId('satelliteEmpty');empty.hidden=Boolean(data.count)||loading||failed&&!search.value;
  display(empty,search.value?'검색 결과가 없어요. 이름이나 번호를 바꿔 보세요.':scope==='sky'?'지평선 위에 있는 위성이 없어요.':'표시할 위성이 없어요.');
  pager.hidden=data.pages<2;
  display(byId('satellitePageNumber'),number(page+1)+' / '+number(data.pages));
  previous.disabled=page===0;next.disabled=page+1>=data.pages;
  display(byId('satelliteMatches'),data.count?number(data.count)+'개':'');
 }
 function handle({data:m}){
  if(!enabled||!isActive())return;
  if(m.type==='pick'){onPick(m.obj,true);return;}
  if(m.type==='list'){showList(m.list);return;}
  if(m.type!=='sky')return;
  marks=m.sky.map(([id,name,az,alt,featured])=>({id,name,az,alt,featured,local:altaz(az,alt),satellite:true}));
  failed=(!m.activeCount||!m.validCount)&&!m.busy;
  const where=place.live?'현재 위치':place.approx?'대략 위치':'서울 기준';
  const catalog=m.activeCount?'공개 운용 위성 '+number(m.activeCount)+'개':m.validCount?'주요 위성 '+number(m.validCount)+'개':m.busy?'위성 위치를 계산하는 중…':'최신 궤도 자료를 불러오지 못했어요.';
  display(status,catalog+(m.validCount?' · '+where+' 지평선 위 '+number(m.sky.length)+'개':m.activeCount&&!m.busy?' · 최신 위치 자료가 필요해요.':''));
  const other=byId('satelliteExtra'),extras=m.count-m.activeCount;
  other.hidden=!m.validCount||Boolean(m.activeCount&&!extras);
  display(other,m.activeCount?'주요 위성 '+number(extras)+'개 추가':m.busy?'전체 목록을 불러오는 중…':'전체 목록을 받지 못해 주요 위성만 표시해요.');
  retry.hidden=!failed;showList(m.list,m.busy&&!m.validCount);
  if(!m.count)byId('satelliteEmpty').hidden=true;
  if(tracked!==null&&m.selected===tracked&&!m.focus)onRemove();
  redraw(m.focus);
 }
 function start(){
  if(!enabled||!isActive())return;
  if(!worker){
   try{
    worker=new Worker(new URL('./satellite-worker.js?v=20261214-sat1',import.meta.url),{type:'module'});
    const source=worker;
    worker.onmessage=event=>{if(worker===source)handle(event);};
    worker.onerror=event=>{
     if(event.currentTarget!==worker)return;
     worker?.terminate();worker=null;marks=[];failed=true;
     list.replaceChildren();rowKey='';pager.hidden=true;byId('satelliteExtra').hidden=true;
     byId('satelliteMatches').textContent='';onRemove();
     display(status,'위성 목록을 불러오지 못했어요.');retry.hidden=false;redraw(null);
    };
   }catch{display(status,'위성 목록을 불러오지 못했어요.');retry.hidden=false;return;}
   display(status,'전체 위성 목록을 불러오는 중…');byId('satelliteEmpty').hidden=true;query();
  }
  worker.postMessage({type:'start',lat:place.lat,lon:place.lon,finder:dialog.open});
  if(tracked!==null)worker.postMessage({type:'track',id:tracked});
 }
 function open(){
  if(!dialog.open)dialog.showModal();
  start();
 }
 function setScope(value){scope=value;page=0;list.scrollTop=0;query();}
 skyTab.onclick=()=>setScope('sky');allTab.onclick=()=>setScope('all');
 search.oninput=()=>setScope(search.value.trim()?'all':'sky');
 function changePage(offset){page+=offset;list.scrollTop=0;query();}
 previous.onclick=()=>changePage(-1);next.onclick=()=>changePage(1);
 list.onclick=e=>{
  const row=e.target.closest('button[data-norad]');
  if(row&&!row.disabled){worker?.postMessage({type:'pick',id:Number(row.dataset.norad)});dialog.close();}
 };
 picker.onclick=open;byId('closeSatellites').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>worker?.postMessage({type:'finder',open:false}));
 layer.onchange=()=>{
  setEnabled(layer.checked);
  try{localStorage.setItem(preference,String(enabled));}catch{}
  if(enabled){start();return;}
  worker?.terminate();worker=null;
  failed=false;retry.hidden=true;pager.hidden=true;byId('satelliteExtra').hidden=true;
  byId('satelliteMatches').textContent='';
  marks=[];tracked=null;page=0;list.replaceChildren();rowKey='';search.value='';scope='sky';
  onRemove();redraw(null);
 };
 retry.onclick=()=>{retry.hidden=true;if(!worker)start();else worker.postMessage({type:'retry'});};

 function track(id){
  if(tracked===id)return;tracked=id;
  worker?.postMessage({type:'track',id});
 }
 function details(o){
  if(!Number.isFinite(o.range))return {position:bearing(o.az)+' · 고도 '+o.alt.toFixed(1)+'°',note:'현재 궤도 계산 중…',epoch:''};
  const pass=o.geo?'정지궤도 기상위성 · 망원경 관측':o.rise?'다음에 뜨는 시각 '+dateFormat.format(new Date(o.rise)):'다음 통과 시각을 예측 범위에서 찾지 못했어요.';
  const motion=Math.abs(o.slope)>.006?(o.slope>0?' · 상승 중':' · 하강 중'):'';
  const state=o.alt<0?'지평선 아래':!o.sunlit?'지구 그림자 안':daylight()?'지평선 위 · 낮 하늘':'지평선 위 · 햇빛을 받는 중';
  return {position:bearing(o.az)+' · 고도 '+o.alt.toFixed(1)+'°'+motion+' · 거리 '+number(Math.round(o.range))+' km',
   note:state+' · '+pass,epoch:'궤도 기준 '+dateFormat.format(new Date(o.epoch))};
 }
 function draw(ctx,project,onScreen,aboveTerrain,hit){
  if(!enabled)return;
  ctx.save();ctx.lineWidth=1.5;ctx.strokeStyle='#a2f4e4';
  for(const o of marks){
   if(!aboveTerrain(o.local))continue;
   const xy=project(o.local);if(!onScreen(xy,12))continue;
   if(o.featured||o.id===tracked){
    ctx.save();ctx.translate(...xy);ctx.rotate(-.55);ctx.fillStyle='#142c37';
    ctx.fillRect(-3,-4,6,8);ctx.strokeRect(-3,-4,6,8);ctx.strokeRect(-8,-2,4,4);ctx.strokeRect(4,-2,4,4);ctx.restore();
    if(o.id===tracked){ctx.font='12px sans-serif';ctx.fillStyle='#a2f4e4';ctx.textBaseline='bottom';ctx.fillText(o.name,xy[0]+11,xy[1]-6);}
   }else{
    ctx.fillStyle='#80d8d1';ctx.fillRect(xy[0]-1.4,xy[1]-1.4,2.8,2.8);
   }
   hit.push({obj:o,p:xy,score:o.featured?-5:1});
  }
  ctx.restore();
 }
 return {open,draw,details,track,resume:start,pause(){worker?.postMessage({type:'pause'});}};
}
