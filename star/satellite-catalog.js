import {catalogOrbits,groupRows,readOrbit,usableOrbit} from './satellite-orbits.js?v=20261214-sat1';

const sixHours=6*3600000;
const cacheName='ojjuda-satellite-catalog-v2';
const gp='https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=CSV';
const mirror='https://raw.githubusercontent.com/LatidudeMaps/satellite-data-processor/main/data/satellite-data.json';
const fields=['OBJECT_NAME','NORAD_CAT_ID','EPOCH','MEAN_MOTION','ECCENTRICITY','INCLINATION','RA_OF_ASC_NODE','ARG_OF_PERICENTER','MEAN_ANOMALY','BSTAR','MEAN_MOTION_DOT','MEAN_MOTION_DDOT'];
const local=path=>new URL(path,import.meta.url).href;
const groups=[
 ['visual','caelo-works/tle-mirror',[25544,48274,20580,57800,63772,25994,27424,39766,16908,61045,61046,61047,61048,61049,67232,69589,69590,69591,59588,43641,46265,42758,31598,28931,27597,27386,24883,10967,6153,3597,3669,4327,33504,41337,29228,5560]],
 ['weather','astrion-tech/celestrak-mirror',[43823,37849,38771,41335,41836,43013,43437,43689,54234]],
 ['geo','astrion-tech/celestrak-mirror',[45246]]
];
export const featuredIds=new Set(groups.flatMap(([, ,ids])=>ids).concat([48100,47750,47792,47896,48405,45535,47628,48325]));

async function download(url,timeout=10000){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const r=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!r.ok)throw Error('Download failed');
  return await r.text();
 }finally{clearTimeout(timer);}
}

function mirrorCSV(text){
 const rows=JSON.parse(text).satellites.filter(row=>row.CONSTELLATION_ID==='active');
 const quote=v=>{const s=String(v??'');return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
 return [fields.join(','),...rows.map(row=>fields.map(key=>quote(row[key])).join(','))].join('\n');
}
async function cachedResponse(path){
 try{return await (await caches.open(cacheName)).match(local(path));}catch{return null;}
}
async function save(path,text,time){
 try{
  const cache=await caches.open(cacheName);
  await cache.put(local(path),new Response(text,{headers:{'x-orbit-time':String(time)}}));
 }catch{}
}
const savedAt=r=>Number(r?.headers.get('x-orbit-time'))||0;

function parseTLE(text,ids){
 const now=Date.now();
 return groupRows(text,ids).map(row=>readOrbit(row,now)).filter(Boolean);
}

// A small local set gives the chart positions before either network catalog returns.
export async function loadFeatured(accept,force=false){
 try{accept(parseTLE(await download(local('./assets/featured-satellites.tle?v=20261214-sat1')),featuredIds));}catch{}
 await Promise.all(groups.map(async ([group,repo,ids])=>{
  const key='./assets/cached-'+group+'.tle',cache=await cachedResponse(key);
  if(cache)try{
   const rows=parseTLE(await cache.text(),ids);
   if(rows.length){
    accept(rows);
    if(!force&&Date.now()-savedAt(cache)<sixHours)return;
   }
  }catch{}
  try{
   const tle=await download('https://raw.githubusercontent.com/'+repo+'/main/tle/'+group+'.tle');
   const rows=parseTLE(tle,ids);
   if(rows.length){accept(rows);await save(key,tle,Date.now());}
  }catch{}
 }));
}

function validated(csv){
 const now=Date.now(),objects=catalogOrbits(csv,now);
 if(![...objects.values()].some(o=>usableOrbit(o,now)))throw Error('Expired catalog');
 return objects;
}

// Only fetch the large active catalog when the finder is used. Never send observer coordinates.
export async function loadActive(accept,force=false){
 const key='./assets/cached-active.csv',cache=await cachedResponse(key);
 if(cache)try{
  accept(validated(await cache.text()));
  if(!force&&Date.now()-savedAt(cache)<sixHours)return;
 }catch{}
 const attempt=await cachedResponse('./assets/gp-attempt');
 const now=Date.now();
 for(const url of [gp,mirror]){
  if(url===gp){
   if(now-savedAt(attempt)<2*3600000)continue;
   await save('./assets/gp-attempt','',now);
  }
  try{
   const text=await download(url,url===gp?10000:22000);
   const csv=url===mirror?mirrorCSV(text):text;
   accept(validated(csv));
   await save(key,csv,now);
   return;
  }catch{}
 }
}
