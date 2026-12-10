import {clamp, dot, eq, rad} from './astro.js';

export const MAX_ZOOM = 12;
export const faintLimit = zoom => 6.8 + 4.4 * Math.log(Math.max(1, zoom)) / Math.log(MAX_ZOOM);
export const starId = id => {
 if(id < 0x80000000) return 'HIP ' + id;
 const n = id - 0x80000000, pair = Math.floor(n / 8);
 return 'TYC ' + Math.floor(pair / 16384) + '-' + pair % 16384 + '-' + n % 8;
};
export const transposeVector = (matrix,v) => [0,1,2].map(i=>matrix[0][i]*v[0]+matrix[1][i]*v[1]+matrix[2][i]*v[2]);
const cells=Array.from({length:72},(_,id)=>{
 const ra=(id%12)*30,dec=Math.floor(id/12)*30-90;
 return {id,ra,dec,center:eq(ra+15,dec+15)};
});
const stride=13;
export function unpackTile(bytes,id){
 if(!bytes.byteLength||bytes.byteLength%stride) throw Error('Invalid star tile');
 const raw=new DataView(bytes),count=bytes.byteLength/stride,vectors=new Float32Array(count*3);
 const cell=cells[id];
 for(let i=0;i<count;i++){
  const o=i*stride,ra=cell.ra+raw.getUint16(o,true)*30/65535,dec=cell.dec+raw.getUint16(o+2,true)*30/65535;
  vectors.set(eq(ra,dec),3*i);
 }
 return {raw,vectors,count};
}
export function deepSky(redraw,onFailure){
 const cache=new Map(),inflight=new Set(),retryAfter=new Map();
 let wanted=[],wantedKeys=new Set(),lastWarning=0;
 async function load(item){
  inflight.add(item.key);
  try{
   const res=await fetch('./assets/deep/'+item.key+'.bin');
   if(!res.ok)throw Error('HTTP '+res.status);
   const tile=unpackTile(await res.arrayBuffer(),item.cell.id);
   cache.set(item.key,tile);retryAfter.delete(item.key);
   // Keep in-view tiles and retain a small cache for panning back.
   if(cache.size>32)for(const key of cache.keys()){
    if(!wantedKeys.has(key))cache.delete(key);
    if(cache.size<=32)break;
   }
   if(wantedKeys.has(item.key))redraw();
  }catch{
   retryAfter.set(item.key,Date.now()+20000);
   if(wantedKeys.has(item.key)&&Date.now()-lastWarning>20000){lastWarning=Date.now();onFailure();}
  }finally{inflight.delete(item.key);schedule();}
 }
 function schedule(){
  for(const item of wanted){
   if(inflight.size>=4)break;
   if(!cache.has(item.key)&&!inflight.has(item.key)&&(retryAfter.get(item.key)||0)<=Date.now())load(item);
  }
 }
 return function visit(zoom,forward,radius,render){
  wanted=[];wantedKeys.clear();
  if(zoom<=1)return;
  const limit=faintLimit(zoom),minDot=Math.cos(Math.min(Math.PI,radius+22*rad));
  for(const cell of cells){
   const alignment=dot(forward,cell.center);
   if(alignment<minDot)continue;
   wanted.push({cell,key:'m'+cell.id,priority:alignment+2});
   if(limit>8.6)wanted.push({cell,key:'f'+cell.id,priority:alignment});
  }
  wanted.sort((a,b)=>b.priority-a.priority);
  wantedKeys=new Set(wanted.map(item=>item.key));schedule();
  const inCone=Math.cos(radius),magLimit=Math.round(limit*100);
  for(let t=wanted.length-1;t>=0;t--){
   const tile=cache.get(wanted[t].key);if(!tile)continue;
   const {raw,vectors,count}=tile;
   for(let i=0;i<count;i++){
    const o=i*stride,mag=raw.getInt16(o+4,true);if(mag>magLimit)break;
    const k=3*i,x=vectors[k],y=vectors[k+1],z=vectors[k+2];
    if(forward[0]*x+forward[1]*y+forward[2]*z<inCone)continue;
    render(x,y,z,mag/100,raw.getUint8(o+6),raw.getUint32(o+7,true),raw.getUint16(o+11,true)/10);
   }
  }
 };
}
export function unproject(x,y,width,height,scale,cam){
 const a=(x-width/2)/scale,b=(height/2-y)/scale,q=a*a+b*b;
 return transposeVector(cam,[2*a/(1+q),2*b/(1+q),(1-q)/(1+q)]);
}
// Roman's boundary table uses the B1875 mean equator and equinox.
const T=(2405889.25855-2451545)/36525,sec=rad/3600;
const zeta=(2306.2181*T+.30188*T*T+.017998*T**3)*sec;
const z=(2306.2181*T+1.09468*T*T+.018203*T**3)*sec;
const theta=(2004.3109*T-.42665*T*T-.041833*T**3)*sec;
export function constellationOf(v,rows){
 const x=v[0]*Math.cos(zeta)-v[1]*Math.sin(zeta),y=v[0]*Math.sin(zeta)+v[1]*Math.cos(zeta);
 const c=x*Math.cos(theta)-v[2]*Math.sin(theta),d=x*Math.sin(theta)+v[2]*Math.cos(theta);
 const ra=((Math.atan2(y,c)+z)/(15*rad)+24)%24,dec=Math.asin(clamp(d,-1,1))/rad;
 return rows.find(([a,b,south])=>ra>=a&&ra<b&&dec>=south)?.[3];
}
