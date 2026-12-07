import {newGame,planTeams,advance,simulateRepair,validateCommand,PLAYABLE_WEAPONS,NUCLEAR,STRAIGHT_PIERCE,DEFENSE_ITEMS,TANK_MODELS} from './engine.mjs';
import {computerCommand} from './computer.mjs';
const origins=new Set(['https://ojjuda.kr','https://www.ojjuda.kr','https://ojjuda-note.github.io']);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const errors=new Set(['not_signed_in','banned','room_in_progress','room_rate_limit','room_full','room_not_found','room_unavailable','room_already_started','not_room_owner','need_players','state_conflict','not_your_turn','invalid_move','invalid_options','invalid_request','coins','wallet_unavailable','already_eliminated','choose_models','model_locked','nuclear_locked','piercing_locked','defense_unavailable','repair_used','energy_full','team_full']);
const actions=new Set(['list','mine','create','join','read','start','fire','cpu','surrender','leave','choose_model','choose_team','repair']);
function view({room:r,seat,coins}){
 if(!r)return null;
 const computerSeats=r.computer_seats||[],label=(name,i)=>computerSeats.includes(i)&&i<r.names.length?name+' (컴퓨터)':name;
 let game=r.state&&computerSeats.length?{...r.state,names:r.state.names.map(label),tanks:r.state.tanks.map((tank,i)=>({...tank,name:label(tank.name,i)}))}:r.state;
 // A cached 1.18.0 client enables infantry whenever the room contains a soldiers array.
 if(game&&Object.hasOwn(game,'soldiers')){
  const {soldiers,...state}=game;
  game={...state,tanks:state.tanks.map(({crewPending,...tank})=>tank)};
 }
 return {id:r.id,code:r.code,title:r.title,capacity:r.capacity,teamBattle:r.team_battle===true,mode:r.mode||'online',names:r.names,seat,
  hostSeat:r.members.indexOf(r.host_id),status:r.status,version:r.version,deadline:r.deadline,
  teamPicks:r.team_battle&&r.status==='waiting'&&r.mode==='online'?r.members.map(id=>r.lobby_teams?.[id]??null):undefined,
  lobbyModels:r.status==='waiting'&&r.mode==='online'?r.members.map(id=>r.lobby_models?.[id]??null):undefined,serverTime:Date.now(),game,event:r.last_event,computerSeats,rankExcluded:r.rank_excluded||[],coins};
}
export function createHandler({env,fetchImpl=fetch,seed=()=>crypto.getRandomValues(new Uint32Array(1))[0]}){
 const url=env('SUPABASE_URL'),service=env('SUPABASE_SERVICE_ROLE_KEY'),anon=env('SUPABASE_ANON_KEY');
 return async request=>{
  const origin=request.headers.get('origin');
  const headers={'Content-Type':'application/json','Cache-Control':'no-store',Vary:'Origin',
   'Access-Control-Allow-Origin':origins.has(origin)?origin:'https://ojjuda.kr',
   'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS'};
  const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&!origins.has(origin))return reply({error:'origin_not_allowed'},403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return reply({error:'method_not_allowed'},405);
  const authorization=request.headers.get('authorization');
  if(!authorization?.startsWith('Bearer '))return reply({error:'not_signed_in'},401);
  if(!url||!service||!anon)return reply({error:'unavailable'},503);
  let body;
  try{
   const reader=request.body?.getReader();if(!reader)throw Error();
   const chunks=[];let size=0;
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();throw Error();}chunks.push(value);}
   const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
   body=JSON.parse(new TextDecoder().decode(bytes));
   if(!actions.has(body.action))throw Error();
   if(['read','start','fire','cpu','surrender','leave','choose_model','choose_team','repair'].includes(body.action)&&!uuid.test(body.room_id))throw Error();
   if(['create','start','fire','cpu','surrender','repair'].includes(body.action)&&!uuid.test(body.request_id))throw Error();
   if(['start','fire','cpu','surrender','choose_model','choose_team','repair'].includes(body.action)&&(!Number.isInteger(body.version)||body.version<0))throw Error();
   if(body.action==='join'&&(typeof body.code!=='string'||!/^[a-f0-9]{8}$/i.test(body.code)))throw Error();
   if(body.action==='fire')validateCommand(body.command);
   if(body.model!=null&&(!Object.hasOwn(TANK_MODELS,body.model)||typeof body.model!=='string'))throw Error();
   if(body.action==='choose_team'&&![0,1,null].includes(body.team))throw Error();
   if(body.teams!==undefined&&(!Array.isArray(body.teams)||body.teams.length>12||body.teams.some(t=>![null,0,1].includes(t))))throw Error();
   if(body.action==='choose_model'&&body.model==null)throw Error();
   if(body.models!==undefined&&(!Array.isArray(body.models)||body.models.length>12||body.models.some(m=>typeof m!=='string'||!Object.hasOwn(TANK_MODELS,m))))throw Error();
   if(body.action==='create'&&(!body.options||!Number.isInteger(body.options.capacity)||body.options.capacity<2||body.options.capacity>12||typeof body.options.title!=='string'||!body.options.title.trim()||[...body.options.title.trim()].length>40))throw Error();
   if(body.action==='create'&&body.options.teamBattle!==undefined&&typeof body.options.teamBattle!=='boolean')throw Error();
   if(body.action==='create'&&!['online','solo','local'].includes(body.options.mode??'online'))throw Error();
  }catch{return reply({error:'bad_request'},400);}
  const get=(path,options)=>fetchImpl(url+path,{signal:AbortSignal.timeout(12000),...options});
  try{
   const auth=await get('/auth/v1/user',{headers:{apikey:anon,authorization}});
   if(!auth.ok)return reply({error:'not_signed_in'},401);
   const user=await auth.json();if(!uuid.test(user.id)||user.is_anonymous)return reply({error:'not_signed_in'},401);
   const rpc=async(action,values={})=>{
    const endpoint=action==='choose_team'?'tank_team_service':action==='repair'?'tank_energy_service':['create','join','choose_model'].includes(action)?'tank_lobby_service':'tank_online_service';
    const response=await get('/rest/v1/rpc/'+endpoint,{method:'POST',headers:{apikey:service,Authorization:`Bearer ${service}`,'Content-Type':'application/json'},body:JSON.stringify({p_actor:user.id,p_action:action,...values})});
    const data=await response.json();if(!response.ok)throw Error(errors.has(data.message)?data.message:'unavailable');return data;
   };
   const catchUp=async result=>{
    if(!result.room||result.room.mode!=='online'||result.room.status!=='active'||Date.parse(result.room.deadline)>Date.now())return result;
    const command=computerCommand(result.room.state,Date.now()),next=advance(result.room.state,result.room.state.turn,command);
    const event={type:'fire',fromVersion:result.room.version,actor:result.room.state.turn,computer:true,timeout:true,command};
    try{return await rpc('commit',{p_room:result.room.id,p_expected:result.room.version,p_request:crypto.randomUUID(),p_next:{...next,event}});}
    catch(e){if(e.message!=='state_conflict'&&e.message!=='room_unavailable')throw e;return rpc('read',{p_room:result.room.id});}
   };
   let result;
   if(['start','fire','cpu','surrender','repair'].includes(body.action)){
    result=await rpc('read',{p_room:body.room_id});
    if(!result.room.requests.includes(body.request_id)){
     if(body.action==='fire'){
      const id=body.command.weapon,state=result.room.state;
      const emergency=state?.equipment===1&&(id===NUCLEAR||(id===STRAIGHT_PIERCE&&state.loadout===1));
      if(!PLAYABLE_WEAPONS.includes(id)&&!emergency)throw Error('invalid_move');
     }
     result=await catchUp(result);
     if(body.version!==result.room.version)throw Error('state_conflict');
     let next,event={type:body.action,actor:result.seat,fromVersion:body.version};
     if(result.room.mode==='local'&&result.room.computer_seats?.includes(result.room.state?.turn)&&['fire','repair','surrender'].includes(body.action))throw Error('not_your_turn');
     if(body.action==='repair'){
      if(result.room.status!=='active')throw Error('room_unavailable');
      const seat=result.room.mode==='local'?result.room.state.turn:result.seat;
      const repair=simulateRepair(result.room.state,seat,body.moves??[]);
      result=await rpc('repair',{p_room:body.room_id,p_expected:body.version,p_request:body.request_id,p_next:repair});
     }else if(body.action==='start'){
      if(result.room.host_id!==user.id||result.room.status!=='waiting')throw Error('not_room_owner');
      const names=result.room.mode==='local'?Array.from({length:result.room.capacity},(_,i)=>`플레이어 ${i+1}`):result.room.mode==='solo'?[result.room.names[0],...Array.from({length:result.room.capacity-1},(_,i)=>`컴퓨터 ${i+1}`)]:[...result.room.names];
      let models;
      if(result.room.mode==='online'){
       if(body.models!==undefined)throw Error('invalid_options');
       models=result.room.members.map(id=>result.room.lobby_models?.[id]);
       if(models.some(m=>!m))throw Error('choose_models');
      }else{
       models=body.models??[];
       if(body.models!==undefined&&models.length!==(result.room.mode==='solo'?1:names.length))throw Error('invalid_options');
      }
      const room=result.room;
      if(body.teams!==undefined&&(!room.team_battle||room.mode!=='local'||body.teams.length!==names.length))throw Error('invalid_options');
      let teams;
      if(room.team_battle){
       const picks=room.mode==='online'?room.members.map(id=>room.lobby_teams?.[id]??null):body.teams??names.map(()=>null);
       teams=planTeams(picks);
       const seats=names.length;
       for(let i=seats;i<teams.length;i++)names.push('컴퓨터 '+(room.mode==='solo'?i:i-seats+1));
      }
      next={state:newGame(names,room.id,seed(),Date.now(),body.battlefield??'random',models,room.team_battle===true,teams),price:0};
     }else if(body.action==='cpu'){
      if(result.room.status!=='active')throw Error('not_your_turn');
      const cpuTurn=result.room.mode==='solo'?result.room.state.turn!==result.seat:result.room.computer_seats?.includes(result.room.state.turn);
      if(!cpuTurn)throw Error('not_your_turn');
      const state=result.room.state,tank=state.tanks[state.turn];
      const command=computerCommand(state,Date.now());
      if(state.equipment===1&&tank.hp<80&&!tank.defense){
       const remaining=Object.keys(DEFENSE_ITEMS).filter(item=>!tank.usedDefense?.includes(item));
       if(remaining.length)command.defense=remaining[(state.shotNo+state.turn)%remaining.length];
      }
      next=advance(result.room.state,result.room.state.turn,command);
      event={type:'fire',actor:result.room.state.turn,fromVersion:body.version,computer:true,command};
     }else{
      if(result.room.status!=='active')throw Error('room_unavailable');
      // Ignore all client state, cost, weapon metadata and command.type fields.
      const seat=result.room.mode==='local'?result.room.state.turn:result.seat;
      if(body.action==='fire'&&body.command.model!==undefined&&body.command.model!==result.room.state.tanks[seat]?.model)throw Error('model_locked');
      const command=body.action==='surrender'?{type:'surrender'}:{type:'fire',weapon:body.command.weapon,basicWeapon:0,angle:body.command.angle,power:body.command.power,moves:body.command.moves,...(body.command.defense!==undefined?{defense:body.command.defense}:{}),windTime:Date.now()};
      next=advance(result.room.state,seat,command);event.actor=seat;event.command=command;
     }
     if(next){
      if(result.room.mode==='solo'&&!next.state.teamBattle&&next.state.tanks[0].hp<=0)next.state.over=true;
      result=await rpc(body.action==='start'?'start':'commit',{p_room:body.room_id,p_expected:body.version,p_request:body.request_id,p_next:{...next,event}});
     }
    }
   }else result=await rpc(body.action,{p_room:body.room_id??null,p_code:body.code??null,p_request:body.request_id??null,p_expected:body.version??null,p_options:{...(body.action==='create'?body.options:{}),...(body.action==='choose_team'?{team:body.team}:{}),model:body.model===undefined?'needle':body.model}});
   result=await catchUp(result);
   return reply({ok:true,room:view(result),rooms:result.rooms,coins:result.coins});
  }catch(e){const error=errors.has(e.message)?e.message:'unavailable';return reply({error},error==='unavailable'?503:409);}
 };
}
