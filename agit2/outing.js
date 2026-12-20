// The outing board consumes public venue records only. Every plan is submitted by the group screen.
const boards={
 restaurants:{label:'맛집',url:'/games/certified-restaurants/restaurants.json',shape:'M3 11h18a9 8 0 0 1-18 0Zm5-4q-2-2 0-4m5 4q-2-2 0-4m5 4q-2-2 0-4M8 21h8'},
 events:{label:'축제·공연',url:'/games/festival-schedule/events.json',shape:'M12 3v3m6-1-2 3m5 3h-3M6 5l2 3m-5 3h3m6-1 9 10H3l9-10Zm0 5v5'},
 places:{label:'데이트',url:'/features/date-guide/places.json',shape:'M3 8h14v6q0 6-7 6t-7-6V8Zm14 2h2a3 3 0 0 1 0 6h-2M6 4h7'},
 drives:{label:'드라이브',url:'/features/date-guide/drives.json',shape:'M3 11l3-6h12l3 6v8h-3v-2H6v2H3Zm0 0h18M6 14h2m8 0h2'}
};
const areas='서울 경기 인천 강원 대전 세종 충북 충남 대구 경북 부산 울산 경남 광주 전북 전남 제주'.split(' ');
const categories={cafe:'카페',unique:'이색 체험',drive:'드라이브',sports:'스포츠',performance:'공연·전시',festival:'축제'};
const cache=new Map(),dataKey='ojjuda.agit2.outing.stars';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeHref=link=>{try{const url=new URL(link);if(['https:','http:'].includes(url.protocol))return escape(url.href)}catch{}return ''};
const icon=d=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
const heart=icon('M12 21 4 13C-3 5 7 0 12 7 17 0 27 5 20 13Z');
const searchIcon=icon('M17 17l4 4M3 10.5a7.5 7.5 0 1 0 15 0 7.5 7.5 0 0 0-15 0');
const today=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
const compact=d=>d.slice(5,10).replace('-','.');
const labelDate=x=>x.start?(x.start.slice(0,4)!==today().slice(0,4)?x.start.slice(0,4)+'.':'')+compact(x.start)+(x.end&&x.end!==x.start?' – '+(x.end.slice(0,4)!==x.start.slice(0,4)?x.end.slice(0,4)+'.':'')+compact(x.end):''):'';
const fold=value=>String(value).normalize('NFC').toLocaleLowerCase('ko-KR').replace(/\s/g,'');
const list=a=>Array.isArray(a)?a:[];
const cleanDate=d=>/^\d{4}-\d\d-\d\d$/.test(d)?d:'';
const jump=(link,label)=>'<a href="'+link+'" target="_blank" rel="noreferrer noopener">'+escape(label)+'</a>';
const mapLink=q=>'https://map.naver.com/p/search/'+encodeURIComponent(q);
function readStars(){try{return new Set(list(JSON.parse(localStorage.getItem(dataKey))).filter(k=>typeof k==='string'))}catch{return new Set()}}
function normalize(x,kind){
 const place=x.name||x.title;
 if(!place||!x.id||x.hidden||['cancelled','temporarily_closed','closed'].includes(x.status))return null;
 const start=cleanDate(x.start),end=cleanDate(x.end)||start;
 if(kind==='events'&&(!start||!end||x.dateStatus==='undecided'))return null;
 const region=x.region,area=[region,x.city||x.district].filter(Boolean).join(' ');
 const type=categories[x.section]||categories[x.category]||x.category;
 const guides=[...list(x.guides),...list(x.broadcasts)];
 const text=(list(x.menu).join(' · ')||x.summary||list(x.tags).join(' · ')||guides[0]?.label||'');
 const address=x.address||x.venue||'';
 const url=[x.officialUrl,x.sourceUrl,x.website,...guides.map(g=>g.sourceUrl),x.addressSourceUrl,x.menuSourceUrl].map(safeHref).find(Boolean);
 const words=fold([place,area,address,x.venue,text,type,...list(x.tags),...list(x.aliases),...list(x.route).map(p=>p.name)].join(' '));
 return {id:kind+'/'+x.id,kind,place,start,end,address,area,region,type,text,words,url,
  stops:list(x.route),details:[x.venue!==address?x.venue:'',x.scheduleNote,x.priceNote,x.bookingNote,x.accessNote,x.parkingNote].filter(Boolean),
  closed:new Set(x.closedDates||[]),rules:list(x.closedWeekdays)};
}
function openOn(x,d){
 if(!d)return true;
 if(!x.start||d<x.start||d>x.end||x.closed.has(d))return false;
 const day=new Date(d+'T00:00:00Z');
 return !x.rules.some(r=>r.day===day.getUTCDay()&&(!r.weeks||r.weeks.includes(Math.ceil(day.getUTCDate()/7))));
}
async function read(kind){
 const prev=cache.get(kind);
 if(prev&&Date.now()-prev.at<300000)return prev.pending;
 const pending=(async()=>{
  const res=await fetch(boards[kind].url,{signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error();
  const data=await res.json();
  if(!Array.isArray(data[kind]))throw Error();
  const cards=data[kind].map(x=>normalize(x,kind)).filter(Boolean);
  if(kind==='events')cards.sort((a,b)=>a.start.localeCompare(b.start));
  return cards;
 })();
 cache.set(kind,{at:Date.now(),pending});
 try{return await pending}catch(e){if(cache.get(kind)?.pending===pending)cache.delete(kind);throw e}
}
const state={kind:'restaurants',region:'',search:'',date:'',type:'',bookmarks:false,limit:7};
function options(items,all,current){
 return [[ '',all],...items.map(x=>[x,x])].map(([v,t])=>'<option value="'+escape(v)+'"'+(current===v?' selected':'')+'>'+escape(t)+'</option>').join('');
}
function panel(){
 return Object.entries(boards).map(([key,v])=>'<button type="button" data-out="kind" data-key="'+key+'" aria-pressed="'+(!state.bookmarks&&state.kind===key)+'">'+icon(v.shape)+v.label+'</button>').join('');
}
export function outing(){
 return `<section class="out2" aria-label="나들이">
  <div class="out-top"><h1>어디서 만날까요?</h1><button type="button" data-out="stars" aria-pressed="${state.bookmarks}">${heart} 찜</button></div>
  <div class="out-kinds">${panel()}</div>
  <div class="out-bar"><label>${searchIcon}<input type="search" id="out-query" aria-label="장소나 지역 검색" autocomplete="off" value="${escape(state.search)}" placeholder="지역이나 장소 검색"></label>
   <select id="out-region" aria-label="시도 선택">${options(areas,'전국',state.region)}</select></div>
  <div class="out-filter"></div>
  <div class="out-total" role="status"></div>
  <div id="out-list"></div>
 </section>`;
}
function details(x){
 const route=x.stops.length?'<ol>'+x.stops.map(stop=>'<li>'+jump(mapLink(stop.address||stop.name),stop.name+' ↗')+'</li>').join('')+'</ol>':'';
 const other=x.details.map(t=>'<p>'+escape(t)+'</p>').join('');
 return other||route?'<details><summary>'+(route?'경유지 '+x.stops.length+'곳 · 안내':'방문 안내')+'</summary>'+route+other+'</details>':'';
}
function card(x,i,joined,stars){
 const starred=stars.has(x.id),title=escape(x.place);
 const when=labelDate(x);
 const facts=[x.area,x.type].filter(Boolean).map(escape).join(' · ');
 return `<article class="out-card out-${x.kind}">
  <div class="out-name">
   <div><small>${facts}</small><h2>${title}</h2></div>
   <button type="button" data-out="heart" data-key="${i}" aria-label="${title} 찜" aria-pressed="${starred}">${heart}</button>
  </div>
  ${when?'<b class="out-date">'+when+'</b>':''}
  ${x.text?'<p>'+escape(x.text)+'</p>':''}
  ${x.address?'<small>'+escape(x.address)+'</small>':''}
  ${details(x)}
  <div class="out-actions">${jump(mapLink(x.address||x.place),'지도 ↗')}${x.url?jump(x.url,'출처 ↗'):''}<button type="button" data-out="pick" data-key="${i}">${joined?'후보로 제안':'여기서 모이기'}</button></div>
 </article>`;
}
export function mountOuting({pick,joined}){
 const root=document.querySelector('.out2');if(!root)return;
 const el=q=>root.querySelector(q),output=el('#out-list'),status=el('.out-total'),filters=el('.out-filter'),stars=readStars();
 let request=0,results=[],records=[],failed=false;
 function render(){
  const terms=state.search.trim().split(/\s+/).map(fold),now=today();
  results=records.filter(x=>(!state.bookmarks||stars.has(x.id))&&(!x.end||x.end>=now)&&
   (!state.region||x.region===state.region)&&(!state.type||x.type===state.type)&&
   openOn(x,state.date)&&terms.every(word=>x.words.includes(word)));
  const count=results.length;
  status.innerHTML='<span>'+ (state.bookmarks?'내가 찜한 곳':boards[state.kind].label)+' <b>'+count.toLocaleString('ko-KR')+'</b></span><small>방문 전 운영·일정 확인</small>';
  const partial=failed?'<button type="button" data-out="retry">일부 자료 다시 불러오기</button>':'';
  if(!count){
   const empty=state.bookmarks&&!stars.size;
   output.innerHTML=partial+'<div class="out-empty">'+(empty?'하트를 누르면 여기 모여요.':'조건에 맞는 장소가 없어요.')+'<button type="button" data-out="reset">'+(empty?'둘러보기':'조건 지우기')+'</button></div>';return;
  }
  output.innerHTML=partial+results.slice(0,state.limit).map((x,i)=>card(x,i,joined,stars)).join('')+(count>state.limit?'<button type="button" data-out="more">더 보기</button>':'');
 }
 async function load(){
  const seq=++request;
  records=[];results=[];failed=false;
  el('[data-out="stars"]').setAttribute('aria-pressed',String(state.bookmarks));
  el('.out-kinds').innerHTML=panel();
  filters.replaceChildren();status.textContent='장소를 찾고 있어요…';output.replaceChildren();
  const target=state.bookmarks?Object.keys(boards).filter(k=>Array.from(stars).some(id=>id.startsWith(k+'/'))):[state.kind];
  const loaded=await Promise.allSettled(target.map(read));
  if(!root.isConnected||request!==seq)return;
  failed=loaded.some(t=>t.status==='rejected');
  records=loaded.flatMap(t=>t.status==='fulfilled'?t.value:[]);
  if(!records.length&&failed){
   status.textContent='자료를 불러오지 못했어요.';output.innerHTML='<button type="button" data-out="retry">다시 시도</button>';return;
  }
  const types=[...new Set(records.map(x=>x.type).filter(Boolean))];
  if(!types.includes(state.type))state.type='';
  if(state.kind!=='events'||state.bookmarks||state.date<today())state.date='';
  if(types.length>1)filters.innerHTML='<select id="out-type" aria-label="분류 선택">'+options(types,'전체 분류',state.type)+'</select>';
  if(state.kind==='events'&&!state.bookmarks){
   filters.insertAdjacentHTML('beforeend','<label class="out-day">날짜<input id="out-date" type="date" min="'+today()+'" aria-label="행사 날짜" value="'+escape(state.date)+'"></label><button type="button" data-out="clearDate" aria-label="날짜 지우기" '+(!state.date?'hidden':'')+'>×</button>');
  }
  render();
 }
 function reset(){
  state.limit=7;state.type='';state.date='';
 }
 root.oninput=e=>{
  if(e.target.id!=='out-query')return;
  state.search=e.target.value;state.limit=7;if(records.length)render();
 };
 root.onchange=e=>{
  const k=({'out-region':'region','out-type':'type','out-date':'date'})[e.target.id];
  if(!k)return;
  state[k]=e.target.value;
  if(k==='date'){
   if(!e.target.validity.valid){state.date='';e.target.value=''}
   el('[data-out="clearDate"]').hidden=!state.date;
  }
  state.limit=7;if(records.length)render();
 };
 root.onclick=e=>{
  const hit=e.target.closest('[data-out]');if(!hit)return;
  const op=hit.dataset.out,key=hit.dataset.key;
  switch(op){
   case 'kind':state.kind=key;state.bookmarks=false;reset();load();return;
   case 'stars':state.bookmarks=!state.bookmarks;state.search=el('#out-query').value='';state.region=el('#out-region').value='';reset();load();return;
   case 'clearDate':state.date=el('#out-date').value='';hit.hidden=true;render();return;
   case 'more':state.limit+=8;render();return;
   case 'retry':load();return;
   case 'reset':
    if(!stars.size)state.bookmarks=false;
    state.search=el('#out-query').value='';state.region=el('#out-region').value='';reset();load();return;
  }
  const x=results[Number(key)];if(!x)return;
  if(op==='pick'){
   pick({place:x.place,address:x.address,start:state.date||x.start,end:x.end});return;
  }
  if(op==='heart'){
   if(stars.has(x.id))stars.delete(x.id);else stars.add(x.id);
   if(state.bookmarks)render();else hit.setAttribute('aria-pressed',String(stars.has(x.id)));
   try{localStorage.setItem(dataKey,JSON.stringify([...stars]))}catch{status.textContent='저장 공간이 없어 이 화면에서만 유지돼요.'}
  }
 };
 load();
}

