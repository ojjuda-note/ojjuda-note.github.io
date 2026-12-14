(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const discovery=window.OutingDiscovery,model=window.dooriDateModel,geo=window.OjjudaOutingPosition;
  const mapLinks=window.dooriDateMap,query=new URLSearchParams(location.search);
  const pageSize=25;
  let catalog,rows=[],limit=pageSize,kind='all',me=null,bounds=null,anchor=null;
  let map,pins,position,request,build,loading,searchTimer,expiry,active=null;
  const seen=new Set();
  function el(tag,value,cls){
    const node=document.createElement(tag);
    if(value!=null)node.textContent=value;
    if(cls)node.className=cls;
    return node;
  }
  function link(parent,text,href){
    const safe=model.safeUrl(href);
    if(!safe)return;
    const a=el('a',text);
    a.href=safe;a.target='_blank';a.rel='noopener noreferrer';
    parent.append(a);
  }
  function initMap(){
    try{
      map=L.map('map',{zoomControl:false,attributionControl:true}).setView([36.35,127.85],7);
      map.attributionControl.setPrefix(false);
      pins=L.layerGroup().addTo(map);
      const layer=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
        maxZoom:19,attribution:'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>'
      });
      layer.on('tileerror',()=>{$('offline').hidden=false;});
      layer.on('tileload',()=>{$('offline').hidden=true;});
      layer.addTo(map);
      map.on('dragstart zoomstart',e=>{if(e.type==='dragstart'||e.originalEvent||map.touchZoom?._zooming)$('area').hidden=false;});
      $('map').addEventListener('wheel',()=>{$('area').hidden=false;},{passive:true});
      if(window.ResizeObserver)new ResizeObserver(()=>map.invalidateSize()).observe($('map'));
    }catch{map=null;$('offline').hidden=false;}
  }
  function select(i,fromPin){
    const card=$('place-'+i);
    if(!card)return;
    if(active&&active!==card)active.open=false;
    active=card;card.open=true;
    const p=rows[i].p;
    if(!fromPin&&map){
      map.setView([p.lat,p.lng],Math.max(15,map.getZoom()),{animate:false});
      card.marker?.openTooltip();
      if(matchMedia('(max-width:759px)').matches)$('map').scrollIntoView({block:'start'});
    }else if(fromPin)card.scrollIntoView({block:'nearest'});
  }
  const distance=km=>km<1?Math.round(km*1000)+'m':km.toFixed(1)+'km';
  function addCard({p,kind,km},i){
    const mapped=model.hasCoordinates(p);
    const card=el('details',null,kind);
    card.id='place-'+i;
    const title=el('summary');
    const description=el('span');
    description.append(el('small',[discovery.label[kind],p.region,p.city,!mapped?'주소만 확인':p.geoApprox?'위치 추정':''].filter(Boolean).join(' · ')),el('strong',p.name));
    const line=kind==='event'?p.start+' ~ '+p.end:[...p.menu.slice(0,3)].join(' · ')||p.driveName||p.address;
    if(line)description.append(el('span',line,'sub'));
    title.append(el('span',i+1,'num'),description,el('b',km!=null?distance(km):'⌄','distance'));
    card.append(title);
    card.addEventListener('toggle',()=>{
      if(!card.open)return;
      if(active&&active!==card)active.open=false;
      active=card;
      if(!card.querySelector('.actions')){
        const body=el('div',null,'details');
        for(const s of new Set([p.venue,p.address,p.summary,p.priceNote,p.scheduleNote,p.driveRouteNote,p.driveParkingNote])){
          if(s&&s!==line)body.append(el('p',s));
        }
        const actions=el('div',null,'actions');
        const plan=el('button',p.kind==='drive'?'출발지로 선택':'코스에 넣기','primary');
        plan.onclick=()=>openPlan(p);
        if(mapped)actions.append(plan);
        if(map&&mapped){
          const focus=el('button','지도에서 보기');focus.onclick=()=>select(i,false);actions.append(focus);
        }
        if(mapped)link(actions,'길찾기',mapLinks.routeUrl([p],p.kind==='drive'?'car':'walk'));
        else link(actions,'주소로 검색',mapLinks.searchUrl(p));
        link(actions,'출처',p.sourceUrl);
        body.append(actions);card.append(body);
      }
    });
    $('cards').append(card);
    if(map&&mapped){
      const icon=L.divIcon({className:'pin '+kind,html:String(i+1),iconSize:[30,30],iconAnchor:[15,15]});
      card.marker=L.marker([p.lat,p.lng],{icon,title:p.name,alt:p.name,riseOnHover:true})
        .bindTooltip(el('span',p.name)).on('click',()=>select(i,true)).addTo(pins);
    }
  }
  function page(start){
    rows.slice(start,limit).forEach((r,i)=>addCard(r,start+i));
    const count=Math.min(limit,rows.length);
    $('more').hidden=count>=rows.length;
    $('more').textContent=Math.min(pageSize,rows.length-count)+'개 더 보기';
    $('count').textContent=(me?'가까운 순 · ':'')+rows.length.toLocaleString('ko-KR')+'곳'+(rows.length>count?' 중 '+count+'곳':'');
    $('plan').disabled=!rows.some(({p})=>model.hasCoordinates(p));
  }
  function render(){
    if(!catalog)return;
    rows=discovery.search(catalog.index,{kind,region:$('region').value,q:$('q').value,date:$('when').value,point:me,bounds});
    limit=pageSize;active=null;$('cards').replaceChildren();pins?.clearLayers();
    page(0);
    if(!rows.length)$('cards').append(el('p',catalog.index.length?'조건에 맞는 곳이 없어요. 날짜나 지역을 바꿔 보세요.':'장소를 불러오지 못했어요. 새로고침을 눌러 주세요.','empty'));
    if(map&&!bounds){
      const points=rows.slice(0,me?6:limit).filter(({p})=>model.hasCoordinates(p)).map(({p})=>[p.lat,p.lng]);
      if(me)points.unshift([me.lat,me.lng]);
      if(points.length)map.fitBounds(points,{padding:[24,24],maxZoom:15,animate:false});
    }
    $('area').hidden=true;
  }
  function filters(){
    clearTimeout(searchTimer);bounds=null;
    for(const b of $('kinds').children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
    render();
  }
  function clearLocation(){
    clearTimeout(expiry);me=null;position?.remove();position=null;
    $('locate').setAttribute('aria-pressed','false');
    $('notice').replaceChildren();
  }
  async function locate(){
    if(request)return;
    const controller=request=new AbortController();
    const notice=$('notice');
    $('locate').disabled=true;
    clearLocation();render();
    notice.textContent='현재 위치를 확인하고 있어요.';
    try{
      const {coords}=await geo.read({interactive:true,force:true,feature:'doori',signal:controller.signal,
        onProgress:text=>{if(request===controller)notice.textContent=text;}});
      if(controller.signal.aborted||request!==controller)return;
      me={lat:coords.latitude,lng:coords.longitude};
      if(map)position=L.circleMarker([me.lat,me.lng],{radius:9,color:'#fff',weight:3,fillColor:'#1668df',fillOpacity:1,pane:'tooltipPane',interactive:false}).addTo(map);
      $('locate').setAttribute('aria-pressed','true');
      notice.textContent='내 위치 기준 · 오차 약 '+distance(coords.accuracy/1000);
      $('region').value='';filters();
      expiry=setTimeout(()=>{clearLocation();render();notice.textContent='위치를 다시 확인해 주세요.';},300000);
    }catch(error){
      if(controller.signal.aborted)return;
      notice.textContent=geo?.message(error)||'위치 기능을 불러오지 못했어요.';
      if(query.get('agit_embedded')==='1'&&/; wv\)/.test(navigator.userAgent)&&['denied','unavailable','timeout',1,2,3].includes(error.code)){
        const settings=el('a','아지트 위치 설정');
        settings.href='ojjuda://agit-location/enable';notice.append(settings);
      }else geo?.settingsLink(notice,error,locate);
    }finally{
      if(request===controller){request=null;$('locate').disabled=false;}
    }
  }
  function reset(){
    request?.abort();clearLocation();$('q').value=$('region').value=$('when').value='';kind='all';filters();
  }
  function cancelPlan(){
    build?.abort();build=null;seen.clear();
    $('build').disabled=false;$('build').textContent='코스 만들기';
    $('progress').replaceChildren();$('journey').replaceChildren();
  }
  function openPlan(p){
    cancelPlan();anchor=p;
    const first=p||rows[0]?.p;
    if(!first)return;
    $('anchor').textContent=p?p.name+(p.kind==='drive'?' 출발':' 포함'):
      (me&&!$('region').value?'내 위치 주변':first.region+' 지역');
    $('day').min=discovery.today();
    $('day').value=$('when').value||(p?.start>discovery.today()?p.start:discovery.today());
    if(p?.kind==='drive')$('move').value='car';
    $('sheet').showModal();
  }
  function showRoute(course,incomplete){
    const target=$('journey');target.replaceChildren();
    $('progress').textContent=incomplete?'일부 예보가 없어 출발 전에 날씨를 확인해 주세요.':'이동과 체류 시간은 예상값이에요.';
    for(const day of course.days){
      const section=el('section');
      section.append(el('h3',day.date));
      if(day.forecast?.summary)section.append(el('p',day.forecast.summary));
      let last=null;
      for(const stop of day.stops){
        const block=el('article');
        const minutes=stop.travelEstimateMinutes;
        if(minutes)block.append(el('small','이동 약 '+minutes+'분'));
        block.append(el('strong',stop.time+'  '+stop.name),el('span',stop.duration+'분 · '+(stop.address||stop.city||stop.region)));
        if(stop.kind==='event'&&stop.scheduleNote)block.append(el('small',stop.scheduleNote));
        if(stop.transportReason)block.append(el('small',stop.transportReason));
        link(block,last?'이 구간 길찾기':'장소 보기',last?mapLinks.routeUrl([last,stop],course.transport):mapLinks.searchUrl(stop));
        link(block,'이용 정보',stop.sourceUrl);
        section.append(block);last=stop;
      }
      for(const warning of day.warnings||[])section.append(el('p',warning));
      target.append(section);
    }
    for(const warning of course.warnings||[])target.append(el('p',warning));
    $('progress').scrollIntoView({block:'nearest'});
  }
  async function plan(event){
    event.preventDefault();
    if(build)return;
    const first=anchor||rows[0]?.p;
    if(!first)return;
    const controller=build=new AbortController();
    const options={region:first.region,city:'',date:$('day').value,days:Number($('days').value),
      startTime:$('start').value,endTime:$('end').value,transport:$('move').value,pace:$('pace').value,
      requiredPlaceId:anchor&&anchor.kind!=='drive'?anchor.id:'',
      origin:anchor?.kind==='drive'?anchor:!anchor&&me&&!$('region').value?me:null};
    $('build').disabled=true;$('progress').textContent='날씨와 이동 시간을 확인하고 있어요.';
    try{
      const result=await discovery.itinerary(catalog.all,options,seen,window.dooriDateWeather,controller.signal);
      if(build!==controller)return;
      showRoute(result.course,result.incomplete);
      for(const id of result.ids)seen.add(id);
      $('build').textContent='다른 코스 보기';
    }catch(error){
      if(build===controller)$('progress').textContent=/[가-힣]/.test(error.message)?error.message:'코스를 만들지 못했어요. 다시 시도해 주세요.';
    }finally{if(build===controller){build=null;$('build').disabled=false;}}
  }
  async function load(){
    if(loading)return;
    loading=true;$('refresh').disabled=true;
    const first=!catalog;
    try{
      const result=await discovery.load(window.OjjudaOutingSources,window.OjjudaOutingVenue,async path=>{
        const reply=await fetch(path,{credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(15000)});
        if(!reply.ok)throw Error('catalog');
        return reply.json();
      });
      const region=$('region').value;
      catalog=result;$('region').length=1;
      for(const name of [...new Set(result.index.map(x=>x.p.region).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko')))$('region').add(new Option(name,name));
      $('region').value=region;$('region').selectedIndex=Math.max(0,$('region').selectedIndex);
      $('partial').textContent=result.failed.length?'불러오지 못한 자료 · '+result.failed.join(', '):'';
      filters();
      if(first&&query.get('view')==='date'){
        const spot=query.get('dateSpot'),drive=query.get('dateDrive');
        const chosen=result.index.find(({p})=>drive?p.driveId===drive&&p.driveRouteIndex===0:spot&&(p.publicId===spot||p.kind==='walk'&&p.sourceId===spot))?.p;
        if((spot||drive)&&!chosen)$('notice').textContent='선택한 장소를 찾을 수 없어요. 다른 곳을 골라 주세요.';
        else openPlan(chosen);
      }
    }catch{$('count').textContent='다시 불러와 주세요.';}
    finally{loading=false;$('refresh').disabled=false;}
  }
  $('locate').onclick=locate;
  geo?.subscribe((_,reason)=>{
    if(me){clearLocation();render();}
    if(reason==='hidden'&&$('sheet').open&&!anchor)$('sheet').close();
    if(reason==='account'||reason==='disabled'||reason==='denied')cancelPlan();
  });
  $('q').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(filters,180);};
  $('region').onchange=$('when').onchange=filters;
  $('when').min=discovery.today();
  $('kinds').onclick=e=>{if(e.target.dataset.kind){kind=e.target.dataset.kind;filters();}};
  $('area').onclick=()=>{bounds=map.getBounds();render();};
  $('reset').onclick=reset;$('refresh').onclick=load;
  $('more').onclick=()=>{const start=limit;limit+=pageSize;page(start);};
  $('close').onclick=()=>$('sheet').close();
  $('sheet').onclose=cancelPlan;
  $('plan').onclick=()=>openPlan(null);
  $('routeForm').onsubmit=plan;$('routeForm').onchange=cancelPlan;
  window.addEventListener('pageshow',e=>{if(e.persisted)render();});
  window.addEventListener('pagehide',()=>{request?.abort();cancelPlan();clearLocation();});
  if(['food','event','date'].includes(query.get('kind')))kind=query.get('kind');
  initMap();load();
})();
