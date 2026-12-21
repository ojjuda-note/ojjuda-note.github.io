(() => {
  'use strict';
  if(document.documentElement.classList.contains('agit-android-host'))return;
  const $=id=>document.getElementById(id);
  const discovery=window.OutingDiscovery,model=window.dooriDateModel,geo=window.OjjudaOutingPosition;
  const mapLinks=window.OjjudaDateGuide,query=new URLSearchParams(location.search);
  const pageSize=25;
  let catalog,rows=[],limit=pageSize,kind='all',me=null,bounds=null;
  let map,pins,position,request,loading,searchTimer,expiry,active=null;
  function season(){
    const key=window.OjjudaThemes?.getCurrent()||'classic';
    $('season').src='/features/home/theme-illustrations/'+key+'.webp?v=20261110-themes3';
  }
  season();
  window.addEventListener('ojjuda:themechange',season);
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
  function makePhoto(photo,preview,onFailure){
    const img=el('img');
    img.alt=photo.alt||photo.title||'장소 사진';
    img.referrerPolicy='no-referrer';
    img.decoding='async';
    if(preview)img.loading='lazy';
    const small=photo.thumbnailUrl||photo.url;
    let fallback=preview?photo.url:small;
    img.onerror=()=>{
      if(fallback&&img.src!==fallback){
        img.src=fallback;fallback='';
      }else{
        img.onerror=null;
        onFailure(img);
      }
    };
    img.src=preview?small:photo.url;
    return img;
  }
  function showPhotos(name,photos){
    const dialog=el('dialog',null,'outing-gallery');
    dialog.dataset.worldSwipe='off';
    dialog.setAttribute('aria-label',name+' 사진');
    const bar=el('div',null,'photo-bar'),close=el('button','닫기');
    close.autofocus=true;
    close.onclick=()=>dialog.close();
    bar.append(el('strong',name),close);
    const stage=el('div',null,'photo-stage'),credit=el('div',null,'photo-credit');
    const nav=el('div',null,'photo-nav'),prev=el('button','이전'),next=el('button','다음'),count=el('span');
    nav.hidden=photos.length===1;
    count.setAttribute('aria-live','polite');
    nav.append(prev,count,next);
    dialog.append(bar,stage,nav,credit);
    let index=0;
    function display(step){
      index=(index+step+photos.length)%photos.length;
      const photo=photos[index];
      stage.replaceChildren(makePhoto(photo,false,img=>{
        img.replaceWith(el('span','사진을 불러오지 못했어요. 아래 출처에서 확인해 주세요.'));
      }));
      count.textContent=(index+1)+' / '+photos.length;
      credit.replaceChildren();
      if(photo.alt)credit.append(el('p',photo.alt));
      if(photo.title&&photo.title!==photo.alt)credit.append(el('small',photo.title));
      link(credit,photo.credit,photo.sourceUrl);
      credit.append(' · ');
      link(credit,photo.license,photo.licenseUrl);
    }
    prev.onclick=()=>display(-1);next.onclick=()=>display(1);
    dialog.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();display(e.key==='ArrowLeft'?-1:1);
    };
    let start;
    stage.ontouchstart=e=>{start=e.touches.length===1?e.touches[0]:null;};
    stage.ontouchcancel=()=>{start=null;};
    stage.ontouchend=e=>{
      if(!start||photos.length<2)return;
      const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
      start=null;
      if(Math.abs(dx)>36&&Math.abs(dx)>Math.abs(dy)*1.5)display(dx<0?1:-1);
    };
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);
    display(0);dialog.showModal();
  }
  function addPreview(title,p){
    const photos=p.photos;
    if(!photos?.length)return;
    const label=p.driveName||p.name;
    const open=el('button',null,'photo-preview');
    open.type='button';
    open.setAttribute('aria-label',label+' '+(p.photoLabel||'사진')+' '+photos.length+'장 보기');
    open.onclick=e=>{e.preventDefault();e.stopPropagation();showPhotos(label,photos);};
    function preview(index){
      const photo=photos[index];
      if(!photo&&!p.driveId){open.remove();return;}
      if(!photo||(index&&p.driveId)){open.replaceChildren(el('span','사진 보기'));return;}
      const image=makePhoto(photo,true,()=>preview(index+1));
      open.replaceChildren(image);
      open.title=[photo.title,photo.credit,photo.license].filter(Boolean).join(' · ');
      if(p.photoLabel||photos.length>1)open.append(el('span',p.photoLabel||photos.length+'장','photo-count'));
    }
    preview(0);title.append(open);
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
    }else if(fromPin){
      // Wait for the expanded actions before measuring the card.
      requestAnimationFrame(()=>{if(active===card&&card.open)card.scrollIntoView({block:'start'});});
    }
  }
  const distance=km=>km<1?Math.round(km*1000)+'m':km.toFixed(1)+'km';
  function addGallery(body,p){
    const gallery=p.photos||p.drivePhotos;
    if(gallery?.length){
      const photo=gallery[0];
      if(p.photos){
        const attribution=el('p',null,'photo-credit');
        if(photo.title)attribution.append(el('small',photo.title));
        link(attribution,photo.credit,photo.sourceUrl);
        attribution.append(' · ');
        link(attribution,photo.license,photo.licenseUrl);
        body.append(attribution);
      }
      const show=el('button',(p.driveName?'드라이브 ':'')+'사진 '+gallery.length+'장 보기','show-photos');
      show.onclick=()=>showPhotos(p.driveName||p.name,gallery);
      body.append(show);
    }else if(p.photoPageUrl)link(body,'공식 사진 보기',p.photoPageUrl);
  }
  function showCatalogPhotos(card,p){
    if(p.photos?.length)return;
    discovery.attachPhotos(p,catalog.photos);
    if(!p.photos?.length)return;
    addPreview(card.querySelector('summary'),p);
    // A user can open a result before the optional photo index arrives.
    const actions=card.querySelector('.actions');
    if(actions){
      const fragment=document.createDocumentFragment();
      addGallery(fragment,p);
      actions.before(fragment);
    }
  }
  function detailsFor(p,line,mapped,onMap){
    const body=el('div',null,'details');
    for(const s of new Set([p.venue,p.address,p.summary,p.priceNote,p.scheduleNote,p.bookingNote,p.accessNote||p.driveAccessNote,p.parkingNote||p.driveParkingNote])){
      if(s&&s!==line)body.append(el('p',s));
    }
    addGallery(body,p);
    const actions=el('div',null,'actions');
    if(document.documentElement.classList.contains('agit-map-panel')&&window.frameElement?.id==='world-together-tab'&&parent.OjjudaAgitParty){
      const plan=el('button','그룹 약속 잡기','outing-plan');
      plan.type='button';
      plan.onclick=()=>parent.OjjudaAgitParty.plan(window.frameElement,p.driveName||p.name,p.address||p.venue||p.name,$('when').value);
      actions.append(plan);
    }
    if(map&&mapped){
      const focus=el('button','지도에서 보기');focus.onclick=()=>{
        document.querySelector('.space-map button:first-child')?.click();
        onMap();
      };actions.append(focus);
    }
    const destination=mapped&&mapLinks.routeUrl([p]);
    if(destination)link(actions,'길찾기',destination);
    else if(!p.address&&p.venue)link(actions,'장소 검색',mapLinks.mapSearchUrl({name:[p.region,p.city,p.venue].filter(Boolean).join(' ')}));
    else link(actions,'주소로 검색',mapLinks.mapSearchUrl(p));
    link(actions,'출처',p.sourceUrl);
    body.append(actions);return body;
  }
  // Open details without mounting all preceding result pages or disturbing search order.
  let recentMarker;
  function showRecent(p,category=kind){
    const dialog=el('dialog',null,'outing-gallery recent-detail');
    const label=p.name;
    dialog.setAttribute('aria-label',label);
    dialog.dataset.worldSwipe='off';
    const bar=el('div',null,'photo-bar'),close=el('button','닫기');
    close.autofocus=true;
    close.onclick=()=>dialog.close();
    bar.append(el('strong',label),close);
    const body=detailsFor(p,'',model.hasCoordinates(p),()=>{
      dialog.close();
      map.setView([p.lat,p.lng],Math.max(15,map.getZoom()),{animate:false});
      if(recentMarker)pins.removeLayer(recentMarker);
      const existing=$('place-'+rows.findIndex(row=>row.p===p))?.marker;
      if(existing)existing.openTooltip();
      else{
        const icon=L.divIcon({className:'pin '+category,html:'•',iconSize:[30,30]});
        recentMarker=L.marker([p.lat,p.lng],{icon,title:label,alt:label})
          .bindTooltip(el('span',label)).on('click',()=>showRecent(p,category)).addTo(pins);
        recentMarker.openTooltip();
      }
      $('map').scrollIntoView({block:'nearest'});
    });
    const area=[p.region,p.city,p.driveName,p.start&&p.end?p.start+' ~ '+p.end:p.menu.slice(0,3).join(' · ')].filter(Boolean).join(' · ');
    if(area)body.prepend(el('p',area));
    const photo=p.photos?.[0];
    if(photo)body.prepend(makePhoto(photo,true,img=>img.remove()));
    dialog.append(bar,body);
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);dialog.showModal();
  }
  function updateRecent(){
    window.OjjudaRecentOutings?.update({kind,rows,show:showRecent,makePhoto,
      attach:p=>discovery.attachPhotos(p,catalog.photos),reload:render});
  }
  function addCard({p,kind,km},i){
    const mapped=model.hasCoordinates(p);
    const card=el('details',null,kind);
    card.id='place-'+i;
    const title=el('summary');
    const description=el('span');
    description.append(el('small',[discovery.label[kind],p.region,p.city,!mapped?(p.address?'주소만 확인':'장소명만 확인'):p.geoApprox?'위치 추정':''].filter(Boolean).join(' · ')),el('strong',p.name));
    const line=kind==='event'?p.start+' ~ '+p.end:[...p.menu.slice(0,3)].join(' · ')||p.driveName||p.address;
    if(line)description.append(el('span',line,'sub'));
    title.append(el('span',i+1,'num'),description,el('b',km!=null?distance(km):'','distance'));
    card.append(title);
    if(p.photos?.length)addPreview(title,p);
    else if(catalog.photos)showCatalogPhotos(card,p);
    card.addEventListener('toggle',()=>{
      card.marker?.getElement()?.classList.toggle('selected',card.open);
      if(!card.open)return;
      if(active&&active!==card)active.open=false;
      active=card;
      if(!card.querySelector('.actions')){
        card.append(detailsFor(p,line,mapped,()=>select(i,false)));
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
  }
  function render(){
    if(!catalog)return;
    rows=discovery.search(catalog.index,{kind,region:$('region').value,q:$('q').value,date:$('when').value,point:me,bounds});
    limit=pageSize;active=null;recentMarker=null;$('cards').replaceChildren();pins?.clearLayers();
    page(0);updateRecent();
    if(!rows.length){
      const hasQuery=!!$('q').value.trim();
      const message=!catalog.index.length?'장소를 불러오지 못했어요. 새로고침을 눌러 주세요.':
        hasQuery?'검색 결과가 없어요.':'조건에 맞는 곳이 없어요. 날짜나 지역을 바꿔 보세요.';
      const empty=el('div',message,'empty');
      if(catalog.index.length&&hasQuery){
        const clear=el('button','검색어 지우기','clear-query');
        clear.type='button';
        clear.onclick=()=>{
          $('q').value='';
          clearTimeout(searchTimer);
          render();
          $('q').focus({preventScroll:true});
        };
        empty.append(clear);
      }
      $('cards').append(empty);
    }
    if(map&&!bounds){
      const points=rows.slice(0,me?6:limit).filter(({p})=>model.hasCoordinates(p)).map(({p})=>[p.lat,p.lng]);
      if(me)points.unshift([me.lat,me.lng]);
      if(points.length)map.fitBounds(points,{padding:[24,24],maxZoom:15,animate:false});
    }
    $('area').hidden=true;
  }
  function syncDate(){
    $('when').parentElement.classList.toggle('selected',!!$('when').value);
  }
  function filters(){
    clearTimeout(searchTimer);bounds=null;syncDate();
    for(const b of $('kinds').children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
    render();
  }
  function clearLocation(){
    clearTimeout(expiry);me=null;position?.remove();position=null;
    $('locate').setAttribute('aria-pressed','false');
    $('notice').replaceChildren();
  }
  async function locate(){
    if(request){
      request.abort();request=null;
      $('locate').removeAttribute('aria-busy');
      $('notice').textContent='위치 확인을 취소했어요.';
      return;
    }
    const controller=request=new AbortController();
    const notice=$('notice');
    const canCancel=/; wv\)/.test(navigator.userAgent);
    $('locate').disabled=!canCancel;
    $('locate').setAttribute('aria-busy','true');
    clearLocation();render();
    notice.textContent='현재 위치를 확인하고 있어요.';
    try{
      const {coords}=await geo.read({interactive:true,feature:'doori',signal:controller.signal,
        onProgress:text=>{if(request===controller)notice.textContent=text+(canCancel?' 내 위치를 다시 누르면 취소돼요.':'');}});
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
      if(error.code==='connection'&&geo?.nativeApp?.()&&document.documentElement.classList.contains('agit-map-panel')){
        notice.textContent='앱의 위치 권한으로 지도를 열 수 있어요.';
        const native=el('a','앱 위치로 찾기');
        const category=['food','event','date'].includes(kind)?'?kind='+kind:'';
        native.href='intent://agit-location/map'+category+'#Intent;scheme=ojjuda;package=kr.ojjuda.agit;end';
        native.target='_top';notice.append(native);
      }else if(/; wv\)/.test(navigator.userAgent)&&(query.get('agit_embedded')==='1'||document.documentElement.classList.contains('agit-map-panel'))&&['denied','unavailable','timeout',1,2,3].includes(error.code)){
        const settings=el('a','아지트 위치 설정');
        settings.href='ojjuda://agit-location/enable';settings.target='_top';notice.append(settings);
      }else geo?.settingsLink(notice,error,locate);
    }finally{
      if(request===controller){request=null;$('locate').disabled=false;$('locate').removeAttribute('aria-busy');}
    }
  }
  function reset(){
    request?.abort();request=null;$('locate').disabled=false;$('locate').removeAttribute('aria-busy');clearLocation();$('q').value=$('region').value=$('when').value='';kind='all';filters();
  }
  async function load(){
    if(loading)return;
    loading=true;$('refresh').disabled=true;$('outing-load').hidden=false;
    try{
      const read=async path=>{
        const reply=await fetch(path,{credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(15000)});
        if(!reply.ok)throw Error('catalog');
        return reply.json();
      };
      const photos=read('/features/doori/catalog-photos.json').catch(()=>null);
      const publish=(result,retrying=false)=>{
        const region=$('region').value;
        catalog=result;window.OjjudaRecentOutings?.reset();
        window.dispatchEvent(new CustomEvent('ojjuda:outing-catalog',{detail:result.index}));
        photos.then(data=>{
          if(!data?.albums||catalog!==result)return;
          result.photos=data;updateRecent();
          for(let i=0;i<Math.min(limit,rows.length);i++)showCatalogPhotos($('place-'+i),rows[i].p);
        });
        $('region').length=1;
        for(const name of [...new Set(result.index.map(x=>x.p.region).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko')))$('region').add(new Option(name,name));
        $('region').value=region;$('region').selectedIndex=Math.max(0,$('region').selectedIndex);
        $('partial').textContent=result.failed.length?(retrying?'다시 불러오는 중 · ':'불러오지 못한 자료 · ')+result.failed.join(', '):'';
        filters();
      };
      const result=await discovery.load(window.OjjudaOutingSources,window.OjjudaOutingVenue,read,result=>publish(result,true));
      publish(result);
    }catch{$('count').textContent='다시 불러와 주세요.';}
    finally{loading=false;$('refresh').disabled=false;$('outing-load').hidden=true;}
  }
  $('locate').onclick=locate;
  geo?.subscribe(()=>{if(me){clearLocation();render();}});
  $('q').addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;
    event.preventDefault();
    filters();
    $('q').blur();
    document.querySelector('.space-map button:last-child[aria-pressed="false"]')?.click();
    document.querySelector('.results')?.scrollIntoView?.({block:'nearest'});
  });
  $('q').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(filters,180);};
  $('region').onchange=$('when').onchange=filters;
  $('when').oninput=syncDate;
  $('when').min=discovery.today();
  for(const button of $('kinds').children){
    button.onclick=()=>{kind=button.dataset.kind;filters();};
    button.disabled=false;
  }
  $('area').onclick=()=>{bounds=map.getBounds();render();};
  $('reset').onclick=reset;$('refresh').onclick=load;
  $('more').onclick=()=>{const start=limit;limit+=pageSize;page(start);};
  window.addEventListener('pageshow',e=>{if(e.persisted)filters();});
  window.addEventListener('pagehide',()=>{request?.abort();clearLocation();});
  if(['food','event','date'].includes(query.get('kind')))kind=query.get('kind');
  initMap();load();
})();
