import {eq,wrap} from './astro.js';
import {constellationOf,starId,unpackTile} from './deep-sky.js';
import {coordinates} from './sky-location.js?v=20261210-star-access1';

export function starLink(star,path){
 const params=new URLSearchParams({star:star.hip});
 if(star.deep){
  const {ra,dec}=coordinates(star.vec);
  params.set('ra',ra.toFixed(6));params.set('dec',dec.toFixed(6));
 }
 return path+'?'+params;
}
export async function readStar(params,catalog){
 const value=params.get('star');
 if(!value||!/^\d{1,10}$/.test(value))return null;
 const hip=Number(value);
 const base=catalog.stars.find(row=>row[4]===hip);
 if(base){
  const [ra,dec,mag,,id,name,con,ly]=base;
  return {hip:id,name:name||starId(id),con,mag,ly,vec:eq(ra,dec),ra:wrap(ra),dec};
 }
 if(!params.has('ra')||!params.has('dec'))return null;
 const ra=Number(params.get('ra')),dec=Number(params.get('dec'));
 if(!Number.isFinite(ra)||!Number.isFinite(dec)||Math.abs(dec)>90)return null;
 // The rounded map coordinate may lie exactly on a tile boundary.
 const cells=new Set();
 for(const da of [-.001,.001])for(const dd of [-.001,.001]){
  const col=Math.floor(wrap(ra+da)/30),row=Math.max(0,Math.min(5,Math.floor((dec+dd+90)/30)));
  cells.add(row*12+col);
 }
 for(const cell of cells)for(const level of ['m','f']){
  const response=await fetch('./assets/deep/'+level+cell+'.bin');
  if(!response.ok)continue;
  const {raw,vectors,count}=unpackTile(await response.arrayBuffer(),cell);
  for(let i=0;i<count;i++){
   const at=i*13;
   if(raw.getUint32(at+7,true)!==hip)continue;
   const vec=Array.from(vectors.slice(3*i,3*i+3));
   return {hip,vec,...coordinates(vec),deep:true,name:starId(hip),con:constellationOf(vec,catalog.bounds),
    mag:raw.getInt16(at+4,true)/100,ly:raw.getUint16(at+11,true)/10};
  }
 }
 return null;
}
