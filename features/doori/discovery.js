(function(root,factory){
  'use strict';
  const common=typeof module==='object'&&module.exports;
  const api=factory(common?require('./date-model.js'):root.dooriDateModel,
    common?require('../date-guide/model.js'):root.OjjudaDateGuide);
  if(common)module.exports=api;
  else root.OutingDiscovery=api;
})(globalThis,function(model,photoGuide){
  'use strict';
  const label={food:'맛집',event:'축제',date:'데이트'};
  const category=p=>p.sourceCollection==='restaurants'?'food':p.kind==='event'?'event':'date';
  const clean=s=>s.toLowerCase().replace(/\s/g,'');
  const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  // Keep photos separate from the frequently refreshed event and restaurant feeds.
  // A reused ID or a moved business must never inherit the previous venue's photos.
  function attachPhotos(p,catalog){
    if(p.photos?.length||!catalog||!['restaurants','events'].includes(p.sourceCollection))return;
    const entry=catalog[p.sourceCollection]?.[p.sourceId];
    const location=p.kind==='event'?p.venue:p.address;
    if(!location||entry?.name!==p.name||entry.location!==location||!/^\d+$/.test(entry.album))return;
    const album=catalog.albums?.[entry.album];
    if(!Array.isArray(album))return;
    const label=entry.venueOnly?'행사장':entry.archive?'자료사진':'';
    const photos=photoGuide.normalizePhotos(album.filter(image=>image&&[1,3].includes(image.type)&&
      /^\d+\/\d+_image2_\d+\.(jpg|jpeg|png|bmp)$/i.test(image.file)).map(image=>{
      const url='https://tong.visitkorea.or.kr/cms/resource/'+image.file;
      return {
        url,thumbnailUrl:image.preview?url.replace('_image2_','_image3_'):'',
        title:image.title,alt:entry.venueOnly?'행사장 · '+p.venue:p.name+(label?' '+label:' 사진'),
        credit:'한국관광공사',license:'공공누리 제'+image.type+'유형',
        licenseUrl:'https://www.kogl.or.kr/info/licenseType'+image.type+'.do',
        sourceUrl:'https://conlab.visitkorea.or.kr/TAP/#/hubTourSearchCatDetail?contentId='+entry.album+'&langDiv=KOR',
        sourceName:'한국관광공사 관광콘텐츠랩',sourceCheckedAt:catalog.sourceCheckedAt
      };
    }),40);
    if(photos.length){p.photos=photos;p.photoLabel=label;}
  }
  async function load(sources,venue,read,onPartial){
    const urls={restaurants:sources.certifiedRestaurants,events:sources.festivals,...sources.dateGuide};
    const names={restaurants:'맛집',events:'축제',places:'카페·체험',walks:'산책',drives:'드라이브',
      exclusions:'데이트 제외 목록'};
    const data={};
    async function fetchSources(entries){
      const results=await Promise.all(entries.map(async ([key,path])=>{
        try{
          const body=await read(path);
          const rows=Array.isArray(body)?body:body?.[key];
          if(!Array.isArray(rows))throw Error(key);
          data[key]=rows;
        }catch{return [key,path];}
      }));
      return results.filter(Boolean);
    }
    function snapshot(failed){
      const guide=data.exclusions?data:{};
      const places=model.normalizeData(data.restaurants||[],(data.events||[]).map(venue),guide.walks||[],guide);
      const index=places.filter(p=>model.hasCoordinates(p)||p.address||
        (p.kind==='event'&&p.locationStatus==='unmapped'&&p.venue&&p.venue!=='장소 미정')).map(p=>({
        p,kind:category(p),match:clean([p.name,p.region,p.city,p.address,p.venue,p.driveName,p.category,p.summary,...p.menu,...(p.kind==='event'?p.tags:[])].join(' '))
      }));
      return {index,failed:failed.map(([key])=>names[key]||key)};
    }
    let failed=await fetchSources(Object.entries(urls));
    if(failed.length){
      onPartial?.(snapshot(failed));
      failed=await fetchSources(failed);
    }
    return snapshot(failed);
  }
  function search(index,{kind='all',date='',now=today(),region='',q='',point=null,bounds=null}={}){
    const words=q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const results=[];
    for(const {p,kind:group,match} of index){
      if((kind!=='all'&&kind!==group)||(region&&p.region!==region)||!words.every(w=>match.includes(w)))continue;
      if(bounds&&(!model.hasCoordinates(p)||!bounds.contains([p.lat,p.lng])))continue;
      if(date&&date<now)continue;
      const first=date||((group==='event'&&p.start>now)?p.start:now);
      const scheduled=p.kind==='event'&&p.locationStatus==='unmapped'&&!model.hasCoordinates(p)?{...p,locationStatus:''}:p;
      if(!model.availableOn(scheduled,first)){
        if(date||group!=='event'||!p.end||p.end<=first)continue;
        if(!Array.from({length:7},(_,i)=>model.addDays(first,i+1)).some(d=>model.availableOn(scheduled,d)))continue;
      }
      results.push({p,kind:group,km:point?model.distanceKm(point,p):null});
    }
    return results.sort((a,b)=>Number(model.hasCoordinates(b.p))-Number(model.hasCoordinates(a.p))||(point?(a.km??Infinity)-(b.km??Infinity):0)||
      (kind==='event'?a.p.start.localeCompare(b.p.start):0)||a.p.name.localeCompare(b.p.name,'ko'));
  }
  return Object.freeze({load,label,search,today,attachPhotos});
});
