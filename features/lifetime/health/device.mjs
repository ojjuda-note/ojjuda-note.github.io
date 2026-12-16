import {today} from './data.mjs?v=20261216-integrations1';
import {dateInKorea,valid} from './route.mjs';

// Data from the private Android store is held in memory, never in the web journal.
export function deviceSnapshot(bridge,change,focused){
 const state={enabled:!!bridge,connected:false,gps:false,walking:false,linked:false,steps:{},date:'',points:[],status:''};
 if(!bridge)return state;
 let offset=0,revision=-1,stamp='',requested='';
 function refresh(){
  if(document.hidden)return;
  const dt=focused()||today();
  const selection=dt<=today()?dt:today();
  if(selection!==requested){requested=selection;offset=0;revision=-1}
  bridge.read(requested,offset,revision);
 }
 state.refresh=refresh;
 bridge.onReady(refresh,raw=>{
  let data;
  try{data=JSON.parse(raw)}catch{return}
  const {kind,d,rev,points,steps}=data||{};
  if(kind!=='lifetime.activity.1'||d!==requested||!Number.isInteger(rev)||
    !Array.isArray(points)||points.length>240||!steps||typeof steps!=='object'||Object.keys(steps).length>31)return;
  const received={};
  for(const [day,record] of Object.entries(steps)){
    if(!/^\d{4}-\d\d-\d\d$/.test(day)||!record||!Number.isInteger(record.v)||record.v<0||record.v>200000)return;
    received[day]={v:record.v,phone:record.phone===true};
  }
  if(data.offset!==0 && (rev!==revision||data.offset!==offset||state.date!==d))return;
  if(!points.every(p=>valid(p)&&dateInKorea(p.t)===d))return;
  if(data.offset===0){state.points=[];offset=0}
  state.points.push(...points);
  offset+=points.length;revision=rev;
  Object.assign(state,{connected:true,date:d,steps:received,walking:data.walking===true,gps:data.gps===true,
    status:typeof data.status==='string'?data.status.slice(0,70):'',linked:data.linked===true});
  if(data.more===true&&points.length===240&&offset<86400){setTimeout(refresh,10);return}
  const updated=JSON.stringify([d,offset,rev,state.gps,state.walking,state.linked,state.status,received]);
  if(stamp!==updated){stamp=updated;change()}
 });
 document.addEventListener('visibilitychange',refresh);
 window.addEventListener('pageshow',refresh);
 window.addEventListener('focus',refresh);
 setInterval(refresh,4500);
 return state;
}
