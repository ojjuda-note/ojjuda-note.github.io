import {altaz,rad,wrap} from './astro.js';

const day=86400000;
export const maxOrbitAge=7*day;
const names={
 25544:'국제우주정거장 (ISS)',48274:'톈궁 우주정거장',20580:'허블 우주망원경',
 45246:'천리안 2B호',29268:'아리랑 2호',38338:'아리랑 3호',39227:'아리랑 5호',40536:'아리랑 3A호',66820:'아리랑 7호',
 43823:'천리안 2A호',25994:'테라',27424:'아쿠아',41836:'히마와리 9호',
 37849:'수오미 NPP',39766:'다이치 2호',16908:'아지사이'
};

export function satelliteName(id,name){
 return names[id]||name.replace(/^STARLINK-/, '스타링크 ').replace(/^ONEWEB-/, '원웹 ');
}

function validLine(line){
 if(typeof line!=='string'||line.length<69)return false;
 let sum=0;
 for(const c of line.slice(0,68)){
  if(c>='0'&&c<='9')sum+=Number(c);
  else if(c==='-')sum++;
 }
 return String(sum%10)===line[68];
}

export function readOrbit(row,now){
 const {line1,line2,name}=row;
 if(!line1?.startsWith('1 ')||!line2?.startsWith('2 ')||line1.slice(2,7)!==line2.slice(2,7)||
    !validLine(line1)||!validLine(line2))return null;
 const record=globalThis.satellite.twoline2satrec(line1,line2);
 const epoch=Math.round((record.jdsatepoch-2440587.5)*day);
 if(record.error||!Number.isFinite(epoch)||epoch>now+day||epoch<now-maxOrbitAge)return null;
 const id=Number(line1.slice(2,7));
 return {id,record,epoch,name:satelliteName(id,name),original:name,satellite:true};
}

export function groupRows(text,ids){
 const lines=text.trim().split(/\r?\n/),allowed=new Set(ids),rows=[];
 for(let i=1;i<lines.length-1;i++){
  const line1=lines[i],line2=lines[i+1];
  if(line1.startsWith('1 ')&&line2.startsWith('2 ')&&allowed.has(Number(line1.slice(2,7))))
   rows.push({name:lines[i-1].trim().replace(/^0 /,''),line1:line1.trimEnd(),line2:line2.trimEnd()});
 }
 return rows;
}

// OMM CSV supports catalog numbers above 99,999.
function csvFields(line){
 if(!line.includes('"'))return line.split(',');
 const fields=[];let value='',quoted=false;
 for(let i=0;i<line.length;i++){
  const c=line[i];
  if(c==='"'){
   if(quoted&&line[i+1]==='"'){value+='"';i++;}else quoted=!quoted;
  }else if(c===','&&!quoted){fields.push(value);value='';}else value+=c;
 }
 fields.push(value);return fields;
}
export function catalogOrbits(text,now=Date.now()){
 const lines=text.trim().split(/\r?\n/),header=csvFields(lines.shift().replace(/^\uFEFF/,''));
 const mandatory=['OBJECT_NAME','NORAD_CAT_ID','EPOCH','MEAN_MOTION','ECCENTRICITY','INCLINATION','RA_OF_ASC_NODE','ARG_OF_PERICENTER','MEAN_ANOMALY','BSTAR','MEAN_MOTION_DOT','MEAN_MOTION_DDOT'];
 if(!mandatory.every(field=>header.includes(field)))throw Error('Invalid orbital catalog');
 const objects=new Map();
 for(const line of lines){
  const values=csvFields(line);
  if(values.length!==header.length)continue;
  const row=Object.fromEntries(header.map((key,i)=>[key,values[i]]));
  const id=Number(row.NORAD_CAT_ID),original=row.OBJECT_NAME.trim();
  const epoch=Date.parse(row.EPOCH.endsWith('Z')?row.EPOCH:row.EPOCH+'Z');
  if(!Number.isSafeInteger(id)||id<=0||!original||!Number.isFinite(epoch))continue;
  let record=null;
  if(epoch>=now-maxOrbitAge&&mandatory.slice(3).every(key=>row[key]!==''&&Number.isFinite(Number(row[key])))){
   record=globalThis.satellite.json2satrec(row);
   if(record.error)record=null;
  }
  if(!(objects.get(id)?.epoch>=epoch))objects.set(id,{id,original,name:satelliteName(id,original),record,epoch,satellite:true});
 }
 if(!objects.size)throw Error('Empty orbital catalog');
 return objects;
}
export function usableOrbit(o,time){
 return o.record&&time-o.epoch<=maxOrbitAge&&o.epoch-time<=86400000;
}
export function observerAt(place){
 return {latitude:place.lat*rad,longitude:place.lon*rad,height:0};
}

export function skyPosition(orbit,date,site,gmst){
 const sat=globalThis.satellite;
 const point=sat.propagate(orbit.record,date)?.position;
 if(!point||!Number.isFinite(point.x))return null;
 const look=sat.ecfToLookAngles(site,sat.eciToEcf(point,gmst));
 if(!Number.isFinite(look.elevation)||!Number.isFinite(look.azimuth))return null;
 const az=wrap(look.azimuth/rad),alt=look.elevation/rad;
 return {az,alt,local:altaz(az,alt),range:look.rangeSat,point};
}

export function sunlightAt(point,sun){
 // Cylindrical Earth shadow. The Sun vector points away from Earth toward the Sun.
 const length=Math.hypot(...sun);
 const along=(point.x*sun[0]+point.y*sun[1]+point.z*sun[2])/length;
 const radius2=point.x**2+point.y**2+point.z**2;
 return along>=0||radius2-along**2>6378.137**2;
}

export function nextPass(orbit,now,site){
 const elevation=time=>{
  const date=new Date(time);
  return skyPosition(orbit,date,site,globalThis.satellite.gstime(date))?.alt??NaN;
 };
 let last=elevation(now);
 const end=Math.min(now+2*day,orbit.epoch+maxOrbitAge);
 for(let t=now+30000;t<=end;t+=30000){
  const alt=elevation(t);
  if(last<0&&alt>=0){
   let lo=t-30000,hi=t;
   while(hi-lo>1000){const mid=(lo+hi)/2;if(elevation(mid)>=0)hi=mid;else lo=mid;}
   return new Date(hi);
  }
  last=alt;
 }
 return null;
}
