// Store compact shot inputs, never opponent names, account ids or rendered frames.
const kinds={pool8:16,carom4:4,carom3:3,eight:16,nine:10};
const limit={recent:3,miss:3,pinned:6};
export function snapshot(s,kind,angle,power,contact,source){
 if(s.online||s.winner!=null||s.missionPocket)return;
 const row={turn:s.turn,shots:s.shots,team:s.team.slice(),points:s.points?.slice()??null,
  balls:s.balls.map(({n,x,z,out})=>[n,x,z,!!out]),angle,power,contact:contact.slice(),scored:false};
 // Untagged shots predate sliding banks. Rebuild them with the old rails.
 if(s.bankV===1||s.bankV===2)row.bankV=s.bankV;
 // Preserve the engine's unrounded coordinates, even after many rebounds.
 if(s.embedded&&source){
  row.raw=source.balls.map(b=>[b.x,b.y]);
  row.breakShot=!!source.breakShot
 }
 // Local world cue placement goes through integer screen coordinates.
 if(s.embedded&&s.hand){
  const b=row.balls[0];
  b[1]=Math.round(b[1]*10+250)/10-25;b[2]=Math.round(b[2]*10+500)/10-50;b[3]=false;
  if(row.raw)row.raw[0]=[Math.round(b[1]*10+250),Math.round(b[2]*10+500)]
 }
 return valid(row,kind)?row:undefined
}
function valid(r,kind){
 const size=kinds[kind],carom=size===3||size===4;
 const pair=(a,max)=>Array.isArray(a)&&a.length===2&&a.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=max);
 if(!r||![0,1].includes(r.turn)||!Number.isSafeInteger(r.shots)||r.shots<0||!pair(r.team,2)||
  (carom?!pair(r.points,1000):r.points!==null)||typeof r.scored!=='boolean'||
  !Array.isArray(r.balls)||r.balls.length!==size||!Number.isFinite(r.angle)||!Number.isFinite(r.power)||r.power<=0||r.power>1||
  !Array.isArray(r.contact)||r.contact.length!==3||!r.contact.every(Number.isFinite)||
  Math.hypot(r.contact[0],r.contact[1])>1.001||r.contact[2]<0||r.contact[2]>90)return false;
 if(r.raw&&(!Array.isArray(r.raw)||r.raw.length!==size||typeof r.breakShot!=='boolean'))return false;
 const seen=new Set();
 for(const [i,b] of r.balls.entries()){
  if(!Array.isArray(b)||b.length!==4)return false;
  const [n,x,z,out]=b;
  if(!Number.isInteger(n)||n<0||n>=size||seen.has(n)||(!i||carom)&&n!==i||
   !Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>100||Math.abs(z)>150||typeof out!=='boolean'||
   out&&(!i||carom))return false;
  if(r.raw){
   const pos=r.raw[i];
   if(!Array.isArray(pos)||pos.length!==2||!pos.every(Number.isFinite)||
    Math.abs(pos[0]/10-25-x)>1e-6||Math.abs(pos[1]/10-50-z)>1e-6)return false
  }
  seen.add(n)
 }
 return true
}
export function rebuild(r,kind,simulate){
 if(!valid(r,kind))return;
 const carom=kind==='carom3'||kind==='carom4',embedded=carom||kind==='pool8';
 const base={rule:kind==='nine'?9:8,turn:r.turn,cue:carom?r.turn:0,team:r.team.slice(),points:r.points?.slice(),
  bankV:!embedded&&r.bankV===2?2:r.bankV===1?1:0,raw:r.raw,breakShot:r.breakShot,hand:false,shots:r.shots,winner:null,carom,embedded,online:false,
  balls:r.balls.map(([n,x,z,out])=>({n,x,z,out}))};
 if(embedded)base.preview=(a,p,x,y,_cx,_cz,stroke)=>simulate(base,a,p,x,y,stroke,true);
 return base
}
const identity=r=>JSON.stringify([r.balls,r.turn,r.team,r.points,r.shots,r.angle,r.power,r.contact,r.bankV===2?2:r.bankV===1]);
export function notebook(kind,storage){
 const prefix='ojjuda.billiards.notebook.v1.'+kind+'.';
 const memory=new Map();
 function read(section){
  if(memory.has(section))return memory.get(section);
  try{
   const rows=JSON.parse(storage.getItem(prefix+section));
   if(Array.isArray(rows))return rows.slice(0,limit[section]).filter(r=>valid(r,kind))
  }catch{}
  return []
 }
 function write(section,rows){
  try{storage.setItem(prefix+section,JSON.stringify(rows));memory.delete(section)}
  catch{memory.set(section,rows)}
 }
 const without=(section,row)=>read(section).filter(r=>identity(r)!==identity(row));
 function add(section,row){
  const rows=without(section,row);
  if(section==='pinned'&&rows.length>=limit.pinned)return false;
  write(section,[row,...rows].slice(0,limit[section]));return true
 }
 return {
  read,get saved(){return memory.size===0},
  record(row,scored){
   if(!valid(row,kind))return;
   const shot={...row,scored:!!scored};
   add('recent',shot);if(!scored)add('miss',shot)
  },
  pinned:row=>read('pinned').some(r=>identity(r)===identity(row)),
  pin:row=>valid(row,kind)&&add('pinned',row),
  unpin:row=>write('pinned',without('pinned',row))
 }
}
