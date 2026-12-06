import {Equator, Horizon, Illumination, Observer, SearchAltitude} from './vendor/astronomy-2.1.19.js';
import {altaz, eq} from './astro.js';

const bodies=[
 ['Mercury','수성','#d4c5ac','2008. 1. 14.','메신저 · NASA/JHUAPL/CIW'],
 ['Venus','금성','#fff0c8','1974. 2. 7.','매리너 10호 · NASA/JPL-Caltech'],
 ['Mars','화성','#f5aa8d','2016. 5. 12.','허블 · NASA/ESA'],
 ['Jupiter','목성','#f3dbbc','1979년','보이저 2호 · NASA/JPL/USGS'],
 ['Saturn','토성','#e6cf98','2008. 7. 23.','카시니 · NASA/JPL/Space Science Institute'],
 ['Uranus','천왕성','#a9d9dc','1986년','보이저 2호 · NASA/JPL']
];

export function positions(date,lat,lon){
 const site=new Observer(lat,lon,0);
 return bodies.map(([id,name,color,observed,source])=>{
  const ofDate=Equator(id,date,site,true,true);
  const horizon=Horizon(date,site,ofDate.ra,ofDate.dec);
  const j2000=Equator(id,date,site,false,true);
  const az=horizon.azimuth,alt=horizon.altitude;
  return {id,name,color,observed,source,planet:true,az,alt,local:altaz(az,alt),
   vec:eq(j2000.ra*15,j2000.dec),mag:Illumination(id,date).mag,
   file:'./assets/planets/'+id+'.webp'};
 });
}

export function nextRise(id,date,lat,lon,days=2){
 return SearchAltitude(id,new Observer(lat,lon,0),1,date,days,0)?.date??null;
}
