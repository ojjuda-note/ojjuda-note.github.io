import './vendor/satellite-6.0.2.min.js';
import {loadActive,loadFeatured,featuredIds} from './satellite-catalog.js?v=20261214-sat1';
import {nextPass,observerAt,skyPosition,sunlightAt,usableOrbit} from './satellite-orbits.js?v=20261214-sat1';

const sat=globalThis.satellite,priority=[25544,48274,20580,43823,45246],pageSize=30;
let activeCatalog=new Map(),featured=new Map(),index=new Map(),ordered=[];
let place,site,active=false,finder=false,loadingFeatured=false,loadingActive=false,wantActive=false,nextFeatured=0,nextActive=0;
let validCount=0,nearby=[],selected=null,passCache,lastFull=0,timer,scope='sky',query='',page=0,revision=0;

const normalize=s=>s.toLowerCase().replace(/[\s()_-]/g,'');
function rebuild(){
 index=new Map(activeCatalog);
 const now=Date.now();
 for(const [id,o] of featured){
  const existing=index.get(id);
  if(usableOrbit(o,now)&&(!existing||!usableOrbit(existing,now)||existing.epoch<o.epoch))index.set(id,o);
 }
 for(const o of index.values()){
  o.featured=featuredIds.has(o.id)||priority.includes(o.id);
  const korean=o.original.replace(/STARLINK/gi,'스타링크').replace(/ONEWEB/gi,'원웹')
   .replace(/KOREASAT/gi,'무궁화').replace(/KOMPSAT/gi,'아리랑').replace(/HIMAWARI/gi,'히마와리');
  o.search=normalize(['NORAD '+o.id,o.name,o.original,korean].join(' '));
  const rank=priority.indexOf(o.id);
  o.rank=rank<0?(o.featured?priority.length:priority.length+1):rank;
 }
 ordered=[...index.values()].sort((a,b)=>a.rank-b.rank||a.id-b.id);
 lastFull=0;passCache=null;
 if(active)tick();
}

function refresh(force=false){
 const now=Date.now(),next=now+6*3600000;
 if(!loadingFeatured&&(force||now>=nextFeatured)){
  loadingFeatured=true;nextFeatured=next;
  loadFeatured(rows=>{
   let changed=false;
   for(const o of rows){
    if(featured.get(o.id)?.epoch>=o.epoch)continue;
    featured.set(o.id,o);changed=true;
   }
   if(changed)rebuild();
  },force).finally(()=>{loadingFeatured=false;if(active)tick();});
 }
 if(wantActive&&!loadingActive&&(force||now>=nextActive)){
  loadingActive=true;nextActive=next;
  loadActive(objects=>{activeCatalog=objects;rebuild();},force)
   .finally(()=>{loadingActive=false;if(active)tick();});
 }
}

function updatePosition(o,date,gmst){
 const pos=usableOrbit(o,+date)?skyPosition(o,date,site,gmst):null;
 o.az=pos?.az;o.alt=pos?.alt;
 return pos;
}
function focusInfo(o,date,gmst){
 const pos=updatePosition(o,date,gmst);if(!pos)return null;
 const next=new Date(+date+5000),later=skyPosition(o,next,site,sat.gstime(next));
 const geo=o.id===43823||o.id===41836||o.id===45246;
 if(!geo&&(passCache?.id!==o.id||passCache?.epoch!==o.epoch||+date>=passCache.until)){
  const rise=nextPass(o,+date,site);
  passCache={id:o.id,epoch:o.epoch,until:rise?.getTime()||+date+3600000,rise:rise?.getTime()};
 }
 return {id:o.id,name:o.name,az:pos.az,alt:pos.alt,range:pos.range,local:pos.local,epoch:o.epoch,
  sunlit:sunlightAt(pos.point,sat.sunPos(sat.jday(date)).rsun),slope:later?later.alt-pos.alt:0,
  geo,rise:geo?null:passCache?.rise,satellite:true};
}
function listing(){
 const terms=normalize(query),matches=[];
 for(const o of ordered){
  if(scope==='sky'&&!(o.alt>=0))continue;
  if(terms&&!o.search.includes(terms))continue;
  matches.push(o);
 }
 page=Math.min(page,Math.max(0,Math.ceil(matches.length/pageSize)-1));
 const items=matches.slice(page*pageSize,(page+1)*pageSize).map(o=>[o.id,o.name,o.az,o.alt]);
 return {revision,page,pages:Math.ceil(matches.length/pageSize),count:matches.length,items};
}
function sendList(){
 if(active&&finder)postMessage({type:'list',list:listing()});
}
function tick(){
 clearTimeout(timer);if(!active||!site)return;
 refresh();
 const busy=loadingActive||loadingFeatured;
 const date=new Date(),gmst=sat.gstime(date),full=+date-lastFull>=15000||+date<lastFull;
 if(full){nearby=[];validCount=0;lastFull=+date;}
 const sky=[];
 // Between full sweeps only nearby satellites can cross the horizon.
 for(const o of full?ordered:nearby){
  const p=updatePosition(o,date,gmst);if(!p)continue;
  if(full){validCount++;if(p.alt>=-12)nearby.push(o);}
  if(p.alt>=0)sky.push([o.id,o.name,p.az,p.alt,o.featured]);
 }
 const target=index.get(selected),focus=target?focusInfo(target,date,gmst):null;
 postMessage({type:'sky',sky,focus,selected,busy,validCount,activeCount:activeCatalog.size,count:index.size,list:finder?listing():null});
 timer=setTimeout(tick,sky.length||finder||target?1000:10000);
}

self.onmessage=({data:m})=>{
 switch(m.type){
 case 'start':{
  if(!place||m.lat!==place.lat||m.lon!==place.lon){place={lat:m.lat,lon:m.lon};site=observerAt(place);lastFull=0;passCache=null;}
  active=true;finder=m.finder;
  if(finder)wantActive=true;
  tick();break;
 }
 case 'pause':active=false;clearTimeout(timer);break;
 case 'finder':finder=m.open;sendList();break;
 case 'query':scope=m.scope;query=m.query;page=m.page;revision=m.revision;sendList();break;
 case 'track':selected=m.id;if(active)tick();break;
 case 'pick':{
  const o=index.get(m.id),date=new Date(),obj=o&&site&&focusInfo(o,date,sat.gstime(date));
  if(obj){selected=o.id;postMessage({type:'pick',obj});}
  break;
 }
 case 'retry':refresh(true);tick();break;
 }
};
