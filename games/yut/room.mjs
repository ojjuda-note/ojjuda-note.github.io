import {TEAMS,validTeamCount,defaultTeamAnimal,DEFAULT_MODE,DEFAULT_PIECES,BOARD_THEMES,DEFAULT_BOARD_THEME,newMatch,act,restoreGame,activeSeat,sideForSeat,canNextRound,moves,pendingRolls,FINISH} from './rules.mjs?v=20261216-yut-ai1';
import {ANIMAL_COUNT} from './characters.mjs?v=20261215-yut-quality1';

const encoder=new TextEncoder();
const curve={name:'ECDSA',namedCurve:'P-256'};
const signing={name:'ECDSA',hash:'SHA-256'};
const pack=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const unpack=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const validId=s=>typeof s==='string'&&/^B[A-Za-z0-9_-]{86}$/.test(s);
const validAnimal=n=>Number.isInteger(n)&&n>=0&&n<ANIMAL_COUNT;
const saved=key=>{try{return JSON.parse(sessionStorage.getItem('island-yut:'+key));}catch{return null;}};
const save=(key,value)=>{try{sessionStorage.setItem('island-yut:'+key,JSON.stringify(value));}catch{}};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function roomSetup(value){
  if(value==null)return null;
  if(typeof value!=='object'||Array.isArray(value)||!validTeamCount(value.count))throw Error('초대방 정원은 2~'+TEAMS.length+'명이에요.');
  const {count}=value,mode=value.mode??DEFAULT_MODE,offset=value.offset??2;
  const teamMode=value.teamMode??'individual',matchFormat=value.matchFormat??'single',boardTheme=value.boardTheme??DEFAULT_BOARD_THEME;
  if(!['island','easy'].includes(mode)||!validAnimal(offset)||!['individual','pairs'].includes(teamMode)||!['single','best3'].includes(matchFormat)||!BOARD_THEMES.includes(boardTheme))throw Error('놀이 설정을 다시 확인해 주세요.');
  if(teamMode==='pairs'&&count!==4)throw Error('2대2는 네 명이 함께해요.');
  if(matchFormat==='best3'&&teamMode==='individual'&&count!==2)throw Error('3판 2선승은 두 편이 겨뤄요.');
  let counts=Array.isArray(value.counts)?[...value.counts]:Array(count).fill(value.counts??DEFAULT_PIECES);
  if(teamMode==='pairs'&&counts.length===2)counts=[...counts,...counts];
  const animals=value.animals??Array.from({length:count},(_,i)=>defaultTeamAnimal(i,offset));
  if(counts.length!==count||!counts.every(n=>[2,3,4].includes(n))||!Array.isArray(animals)||animals.length!==count||!animals.every(validAnimal))throw Error('말과 캐릭터를 다시 골라 주세요.');
  if(teamMode==='pairs'&&(counts[0]!==counts[2]||counts[1]!==counts[3]))throw Error('같은 편은 같은 말을 함께 움직여요.');
  return {count,mode,offset,counts,animals:[...animals],teamMode,matchFormat,boardTheme};
}

export async function roomIdentity(jwk){
  let privateKey,publicKey;
  if(jwk){
    privateKey=await crypto.subtle.importKey('jwk',jwk,curve,true,['sign']);
    const pub={...jwk,key_ops:['verify']};delete pub.d;
    publicKey=await crypto.subtle.importKey('jwk',pub,curve,true,['verify']);
  }else{
    ({privateKey,publicKey}=await crypto.subtle.generateKey(curve,true,['sign','verify']));
    jwk=await crypto.subtle.exportKey('jwk',privateKey);
  }
  return {jwk,privateKey,id:pack(await crypto.subtle.exportKey('raw',publicKey))};
}
export function roomCode(value){
  const raw=String(value??'').trim();
  if(validId(raw))return raw;
  const hash=raw.indexOf('#');
  const code=new URLSearchParams(hash>=0?raw.slice(hash+1):raw).get('room');
  return validId(code)?code:null;
}

/** The signed host owns game state. Public seats and waiting-room choices are
 * additionally bound to authenticated directory membership. Suggestions are
 * signed, ephemeral messages; they never run a game action or change a pawn. */
export async function openRoom(invite,update,clientFactory=()=>window.OjjudaGetClient(),setup=null,access=null){
  if(invite!=null&&!validId(invite))throw Error('초대 링크를 다시 확인해 주세요.');
  setup=roomSetup(setup);
  const me=access?.identity||await roomIdentity(invite?saved('key:'+invite):null);
  const host=invite||me.id,isHost=host===me.id;
  if(!access)save('key:'+host,me.jwk);
  const topic=pack(await crypto.subtle.digest('SHA-256',encoder.encode(host)));
  const keys=new Map(),seen=new Map(),online=new Map(),hintTimes=new Map();
  let closed=false,connected=false,awaitingState=!isHost,timer=0,lastHost=Date.now(),notice='',clock=0,atHost=0,reading=null,lastRead=0,starting=false,closing=null,choosing=null,suggestion=null;
  let directory=access?.initial??null,directoryError='',terminal=false;
  const initial={seats:directory?.players.filter(p=>!p.departed).map(p=>p.key)||[host],game:null,setup:roomSetup(directory?.setup??setup),preferences:{},directoryRevision:directory?.revision??0};
  const prior=isHost?saved('state:'+host):null;
  let snapshot=isHost&&Array.isArray(prior?.seats)?prior:isHost?initial:{...initial,seats:[]};
  if(directory&&isHost&&directory.status==='playing'&&!snapshot.game)throw Error('게임을 이어갈 정보가 없어요. 방을 새로 만들어 주세요.');
  if(directory&&isHost&&directory.status==='waiting')snapshot=initial;
  snapshot={...snapshot,setup:roomSetup(snapshot.setup),preferences:snapshot.preferences??{},temporaryComputers:snapshot.temporaryComputers??{},game:restoreGame(snapshot.game)};
  const client=await clientFactory(),channel=client.channel('island-yut-v1-'+topic,{config:{broadcast:{ack:true,self:false}}});
  const limit=()=>snapshot.setup?.count??TEAMS.length;
  const ownSeat=()=>snapshot.seats.indexOf(me.id);
  const binding=game=>({roundId:game.roundId??null,revision:game.revision});
  const current=data=>!!snapshot.game&&data?.roundId===(snapshot.game.roundId??null)&&data?.revision===snapshot.game.revision;
  const authorized=id=>!directory||directory.players.some(p=>p.key===id&&!p.departed);
  const usable=()=>!closing&&!closed&&!terminal&&!directoryError&&connected&&(isHost||!awaitingState&&Date.now()-lastHost<14000);

  function visibleSuggestion(){
    if(!suggestion||!current(suggestion))return null;
    const seat=ownSeat(),g=snapshot.game;
    if(g.teamMode!=='pairs'||activeSeat(g)!==suggestion.toSeat||sideForSeat(g,seat)!==g.team||![suggestion.fromSeat,suggestion.toSeat].includes(seat))return null;
    return suggestion;
  }
  function maySuggest(seat){
    const g=snapshot.game,toSeat=g?activeSeat(g):-1;
    return !!(usable()&&g?.teamMode==='pairs'&&['roll','move'].includes(g.phase)&&seat>=0&&seat!==toSeat&&sideForSeat(g,seat)===g.team&&!!snapshot.seats[toSeat]&&!g.computerTeams?.includes(toSeat)&&!g.computerTeams?.includes(seat)&&authorized(snapshot.seats[seat]));
  }
  const view=()=>{
    const settings=snapshot.setup??directory?.setup??null;
    return {host,isHost,seats:snapshot.seats,seat:ownSeat(),game:snapshot.game,setup:settings,suggestion:visibleSuggestion(),canSuggest:maySuggest(ownSeat()),
      ...(directory?{directory:true,closed:terminal,room_no:directory.room_no,title:directory.title,names:Object.fromEntries(directory.players.map(p=>[p.key,p.name])),players:directory.players.map((p,index)=>{
        const seat=snapshot.seats.includes(p.key)?snapshot.seats.indexOf(p.key):index;
        return {...p,seat,animal:settings?.animals?.[seat]??p.animal,side:settings?.teamMode==='pairs'?seat%2:seat};
      })}:{}),
      status:notice||directoryError||(!connected?'방에 연결 중이에요.':!isHost&&(awaitingState||Date.now()-lastHost>14000)?'최신 게임 상태를 확인하고 있어요.':!isHost&&!snapshot.seats.includes(me.id)?'방장의 응답을 기다리고 있어요.':''),
      connected:connected&&!directoryError&&!terminal&&(isHost||!awaitingState&&Date.now()-lastHost<14000)};
  };
  function render(){if(!closed)update(view());}
  async function send(type,data){
    if(!connected||closed)return;
    const body={room:host,from:me.id,type,data,seq:Math.max(Date.now()*100,clock+1)};clock=body.seq;
    const sig=pack(await crypto.subtle.sign(signing,me.privateKey,encoder.encode(JSON.stringify(body))));
    if(!closed)await channel.send({type:'broadcast',event:'game',payload:{body,sig}});
  }
  function broadcast(){return send('state',snapshot);}
  function hello(){
    const resume=snapshot.temporaryComputers?.[me.id];
    return send('hi',typeof resume==='string'?{resume}:null);
  }
  function changed(){
    if(suggestion&&!current(suggestion))suggestion=null;
    save('state:'+host,snapshot);render();void broadcast().catch(()=>{});
  }
  function addComputers(seats,temporary=false){
    if(!snapshot.game)return;
    const bots=[...new Set([...(snapshot.game.computerTeams||[]),...seats])];
    const pending={...snapshot.temporaryComputers};
    for(const seat of seats){
      const id=snapshot.seats[seat];if(!id)continue;
      if(!temporary)delete pending[id];
      else if(!snapshot.game.computerTeams?.includes(seat)){
        // Only this signed player can return the fresh challenge. A hello
        // recorded before a disconnect cannot reclaim a seat after a reload.
        pending[id]=pack(crypto.getRandomValues(new Uint8Array(18)));
      }
    }
    if(bots.length!==(snapshot.game.computerTeams||[]).length||!same(pending,snapshot.temporaryComputers)){
      snapshot={...snapshot,temporaryComputers:pending,game:{...snapshot.game,computerTeams:bots,revision:snapshot.game.revision+1}};changed();
    }
  }
  function recoverComputer(id,data){
    const seat=snapshot.seats.indexOf(id),challenge=snapshot.temporaryComputers?.[id],game=snapshot.game;
    if(access||!usable()||seat<0||typeof challenge!=='string'||data?.resume!==challenge||!game?.computerTeams?.includes(seat))return false;
    const pending={...snapshot.temporaryComputers};delete pending[id];
    snapshot={...snapshot,temporaryComputers:pending,game:{...game,computerTeams:game.computerTeams.filter(index=>index!==seat),revision:game.revision+1}};
    changed();return true;
  }
  function acceptDirectory(next){
    if(!next||next.host!==host||next.room_no!==directory?.room_no)throw Error('방 정보를 다시 확인해 주세요.');
    if((next.revision??0)<(directory?.revision??0))return directory;
    directory=next;directoryError='';
    if(!snapshot.game){
      const settings=roomSetup(next.setup),revision=next.revision??0;
      if(isHost){
        const seats=next.players.filter(p=>!p.departed).map(p=>p.key);
        if(!same(seats,snapshot.seats)||!same(settings,snapshot.setup)||revision!==snapshot.directoryRevision){
          snapshot={...snapshot,seats,setup:settings,directoryRevision:revision};changed();
        }
      }else if(revision>=(snapshot.directoryRevision??0))snapshot={...snapshot,setup:settings,directoryRevision:revision};
    }else if(isHost){
      // Seats never move between rounds. A departed person's own seat becomes a
      // computer, including when that person shares a side with a human.
      addComputers(snapshot.seats.flatMap((key,i)=>next.players.some(p=>p.key===key&&!p.departed)?[]:[i]));
    }
    render();return next;
  }
  function refreshDirectory(force=false){
    if(!access||closed||terminal)return Promise.resolve(directory);
    if(reading)return reading;
    if(!force&&Date.now()-lastRead<1000)return Promise.resolve(directory);
    lastRead=Date.now();
    reading=access.read().then(next=>{if(!closed)return acceptDirectory(next);return next;}).catch(error=>{
      if(!closed){
        directoryError=error.message||'방 연결을 다시 확인하고 있어요.';
        if(['room_unavailable','not_room_member','not_signed_in','banned'].includes(error.code)){
          terminal=true;stopResume();clearInterval(timer);void client.removeChannel(channel);
        }
        render();
      }throw error;
    }).finally(()=>{reading=null;});return reading;
  }
  function apply(action){
    const next=act(snapshot.game,{...action,...binding(snapshot.game)});
    if(next!==snapshot.game){snapshot={...snapshot,game:next};changed();return true;}
    return false;
  }
  function take(id,data){
    const g=snapshot.game,seat=snapshot.seats.indexOf(id);
    if(!usable()||!authorized(id)||!g||!['roll','move'].includes(g.phase)||seat!==activeSeat(g)||g.computerTeams?.includes(seat)||!current(data)||!['roll','move'].includes(data.action?.type))return false;
    return apply(data.action);
  }
  function privatePreferences(){
    if(!snapshot.setup)return;
    const animals=snapshot.setup.animals.map((animal,seat)=>snapshot.preferences?.[snapshot.seats[seat]]??animal);
    snapshot={...snapshot,setup:{...snapshot.setup,animals}};
  }
  async function takePreference(id,data){
    if(!usable()||snapshot.game||!authorized(id)||!snapshot.seats.includes(id)||!validAnimal(data?.animal))return false;
    if(access){
      await refreshDirectory(true);
      return !snapshot.game&&directory.players.some(p=>p.key===id&&!p.departed&&p.animal===data.animal);
    }
    if(!snapshot.setup)return false;
    snapshot={...snapshot,preferences:{...snapshot.preferences,[id]:data.animal}};
    privatePreferences();changed();return true;
  }
  function hintData(id,data){
    const seat=snapshot.seats.indexOf(id),g=snapshot.game;
    if(!current(data)||!maySuggest(seat))return null;
    const result={...binding(g),fromSeat:seat,toSeat:activeSeat(g),from:id,kind:data.kind};
    if(data.kind==='pin'&&Number.isInteger(data.node)&&data.node>=0&&data.node<=FINISH)return {...result,node:data.node};
    if(data.kind==='move'&&Number.isInteger(data.index)&&typeof data.shortcut==='boolean'&&pendingRolls(g).includes(data.steps)){
      const option=moves(g,data.steps).find(m=>m.index===data.index&&m.shortcut===data.shortcut);
      if(option)return {...result,index:option.index,shortcut:option.shortcut,steps:data.steps,node:option.to};
    }
    return null;
  }
  function takeSuggestion(id,data){
    const next=hintData(id,data),now=Date.now();
    if(!next||now-(hintTimes.get(id)??0)<200)return false;
    hintTimes.set(id,now);suggestion=next;render();void send('suggestion',next).catch(()=>{});return true;
  }
  async function receive({payload}){
    try{
      if(closed||terminal)return;
      const {body,sig}=payload;if(!body||body.room!==host||!validId(body.from)||!Number.isSafeInteger(body.seq)||typeof sig!=='string')return;
      if(!isHost&&body.from!==host)return;
      if(isHost&&!['hi','action','bye','preference','suggest'].includes(body.type))return;
      if(body.seq<=(seen.get(body.from)||0)||Math.abs(body.seq/100-Date.now())>300000)return;
      if(!keys.has(body.from))keys.set(body.from,crypto.subtle.importKey('raw',unpack(body.from),curve,false,['verify']));
      if(!await crypto.subtle.verify(signing,await keys.get(body.from),unpack(sig),encoder.encode(JSON.stringify(body))))return;
      if(closed||body.seq<=(seen.get(body.from)||0))return;
      seen.set(body.from,body.seq);
      if(!isHost){
        lastHost=Date.now();
        if(body.type==='state'&&Array.isArray(body.data?.seats)&&body.data.seats.length<=TEAMS.length&&body.data.seats.every(validId)){
          const next={...body.data,setup:roomSetup(body.data.setup),game:restoreGame(body.data.game)};
          if(next.game&&snapshot.game&&next.game.series?.id===snapshot.game.series?.id&&next.game.revision<snapshot.game.revision)return;
          if(!next.game&&(next.directoryRevision??0)<(directory?.revision??0))next.setup=roomSetup(directory.setup);
          snapshot=next;if(suggestion&&!current(suggestion))suggestion=null;
          awaitingState=false;
          if(access&&(snapshot.directoryRevision??0)>(directory?.revision??0))void refreshDirectory(true).catch(()=>{});
          notice=snapshot.seats.includes(me.id)?'':snapshot.game?'이미 시작한 방이에요.':snapshot.seats.length>=limit()?'자리가 모두 찼어요.':'';
          if(snapshot.temporaryComputers?.[me.id])void hello().catch(()=>{});
        }else if(body.type==='suggestion'){
          if(access&&!authorized(body.data?.from))await refreshDirectory(true);
          const next=hintData(body.data?.from,body.data);
          if(next)suggestion=next;
        }else if(body.type==='closed'){
          notice='방장이 방을 닫았어요.';
          if(access){directoryError=notice;terminal=true;stopResume();clearInterval(timer);void client.removeChannel(channel);}
        }
        render();return;
      }
      const id=body.from;
      if(access&&!authorized(id))await refreshDirectory();
      if(!authorized(id))return;
      if(body.type==='hi'){
        online.set(id,Date.now());
        if(!access&&!snapshot.game&&!snapshot.seats.includes(id)&&snapshot.seats.length<limit()){
          snapshot={...snapshot,seats:[...snapshot.seats,id]};privatePreferences();changed();
        }else if(!recoverComputer(id,body.data)&&(snapshot.temporaryComputers?.[id]||!snapshot.seats.includes(id)||!atHost||Date.now()-atHost>700)){atHost=Date.now();void broadcast().catch(()=>{});}
      }
      if(body.type==='bye'&&!access){
        if(!snapshot.game){snapshot={...snapshot,seats:snapshot.seats.filter(s=>s!==id)};privatePreferences();changed();}
        else if(snapshot.seats.includes(id))addComputers([snapshot.seats.indexOf(id)]);
      }
      if(body.type==='bye'&&access)void refreshDirectory(true).catch(()=>{});
      if(body.type==='action')take(id,body.data);
      if(body.type==='preference')await takePreference(id,body.data);
      if(body.type==='suggest')takeSuggestion(id,body.data);
    }catch{/* Ignore incomplete, stale or malformed network messages. */}
  }
  try{
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('연결이 늦어지고 있어요. 다시 시도해 주세요.')),14000);
      channel.on('broadcast',{event:'game'},receive).subscribe(status=>{
        if(closed)return;
        if(!isHost)awaitingState=true;
        connected=status==='SUBSCRIBED';
        if(connected){clearTimeout(timeout);resolve();if(!isHost)void hello().catch(()=>{});}
        else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){clearTimeout(timeout);reject(Error('방에 연결하지 못했어요. 다시 시도해 주세요.'));}
        render();
      });
    });
  }catch(e){closed=true;void client.removeChannel(channel);throw e;}
  snapshot.seats.forEach(id=>online.set(id,Date.now()));
  // A resumed guest asks for a snapshot. Never replay a roll or a move.
  let resumedAt=-Infinity;
  // A suspended host cannot infer that everyone else disconnected.
  // Allow two heartbeat exchanges after this device regains the network.
  let recoverUntil=0;
  function grace(){recoverUntil=Date.now()+10000}
  function regain(){grace();resumeRoom()}
  globalThis.addEventListener?.('offline',grace);
  globalThis.addEventListener?.('online',regain);
  globalThis.addEventListener?.('pageshow',regain);
  globalThis.document?.addEventListener?.('visibilitychange',grace);
  function resumeRoom(){
    if(closing||closed||terminal||globalThis.document?.hidden||!connected)return;
    if(Date.now()-resumedAt<450)return;
    resumedAt=Date.now();
    if(access)void refreshDirectory().catch(()=>{});
    if(isHost)void broadcast().catch(()=>{});
    else void hello().catch(()=>{});
    render();
  }
  function stopResume(){
    globalThis.removeEventListener?.('offline',grace);
    globalThis.removeEventListener?.('online',regain);
    globalThis.removeEventListener?.('pageshow',regain);
    globalThis.document?.removeEventListener?.('visibilitychange',grace);
    globalThis.document?.removeEventListener?.('visibilitychange',resumeRoom);
  }
  globalThis.document?.addEventListener?.('visibilitychange',resumeRoom);
  timer=setInterval(()=>{
    if(access)void refreshDirectory(true).catch(()=>{});
    if(isHost&&connected){
      if(!access&&!globalThis.document?.hidden&&globalThis.navigator?.onLine!==false&&Date.now()>=recoverUntil){
        const missing=snapshot.seats.filter(s=>s!==host&&Date.now()-(online.get(s)||0)>=18000);
        if(!snapshot.game&&missing.length){snapshot={...snapshot,seats:snapshot.seats.filter(s=>!missing.includes(s))};privatePreferences();changed();}
        else if(snapshot.game)addComputers(missing.map(s=>snapshot.seats.indexOf(s)),true);
      }
      void broadcast().catch(()=>{});
    }else if(connected)void hello().catch(()=>{});
    render();
  },4000);
  render();
  function beginGame(zodiacOffset,mode,pieceCounts,fillBots){
    if(!usable()||!isHost||snapshot.game)return;
    const humans=snapshot.seats.length,settings=snapshot.setup,count=settings?.count??humans;
    if(count<2||humans>count||(!fillBots&&humans<count))return;
    const bots=Array.from({length:count-humans},(_,i)=>humans+i);
    const game=newMatch(count,settings?.offset??zodiacOffset,settings?.mode??mode,settings?.counts??pieceCounts,bots,settings?.animals,settings??{});
    snapshot={...snapshot,game};changed();
  }
  function sendSuggestion(data){
    if(!snapshot.game)return Promise.resolve(false);
    const payload={...data,...binding(snapshot.game)};
    if(!hintData(me.id,payload))return Promise.resolve(false);
    return isHost?Promise.resolve(takeSuggestion(me.id,payload)):send('suggest',payload).then(()=>true);
  }
  return {view,
    start(zodiacOffset=2,mode=DEFAULT_MODE,pieceCounts=DEFAULT_PIECES,fillBots=false){
      if(!access)return choosing?Promise.resolve(choosing).then(()=>beginGame(zodiacOffset,mode,pieceCounts,fillBots)):beginGame(zodiacOffset,mode,pieceCounts,fillBots);
      if(!usable()||!isHost||snapshot.game||starting)return Promise.resolve();
      starting=true;
      return Promise.resolve(choosing).then(()=>refreshDirectory(true)).then(()=>access.start(snapshot.seats,fillBots)).then(next=>{
        if(closed)return;acceptDirectory(next);beginGame(zodiacOffset,mode,pieceCounts,fillBots);
      }).finally(()=>{starting=false;});
    },
    opening(action,revision=snapshot.game?.revision,roundId=snapshot.game?.roundId??null){
      if(usable()&&isHost&&snapshot.game?.phase==='opening'&&current({revision,roundId})&&['draw-first-seat','begin-play'].includes(action?.type))return apply(action);
      return false;
    },
    computerAction(action,revision,roundId=snapshot.game?.roundId??null){
      const g=snapshot.game;
      if(usable()&&isHost&&g&&['roll','move'].includes(g.phase)&&current({revision,roundId})&&g.computerTeams?.includes(activeSeat(g))&&['roll','move'].includes(action?.type))return apply(action);
      return false;
    },
    action(action){
      const g=snapshot.game,seat=ownSeat();
      if(!usable()||!g||!['roll','move'].includes(g.phase)||seat!==activeSeat(g)||g.computerTeams?.includes(seat)||!authorized(me.id)||!['roll','move'].includes(action?.type))return false;
      const data={...binding(snapshot.game),action};
      if(isHost)return take(me.id,data);
      void send('action',data).catch(()=>{});return true;
    },
    nextRound(){
      if(!usable()||!isHost||!canNextRound(snapshot.game))return false;
      return apply({type:'next-round'});
    },
    chooseCharacter(animal){
      if(!validAnimal(animal))return Promise.reject(Error('캐릭터를 다시 골라 주세요.'));
      if(!usable()||snapshot.game||starting||ownSeat()<0)return Promise.resolve(false);
      const choice=Promise.resolve(choosing).catch(()=>{}).then(async()=>{
        if(!usable()||snapshot.game)return false;
        if(access){const next=await access.preference(animal);if(closed)return false;acceptDirectory(next);}
        if(isHost)return takePreference(me.id,{animal});
        await send('preference',{animal});return true;
      });
      choosing=choice;choice.finally(()=>{if(choosing===choice)choosing=null;}).catch(()=>{});return choice;
    },
    suggestMove({index,shortcut=false,steps}={}){return sendSuggestion({kind:'move',index,shortcut,steps});},
    suggestPin(node){return sendSuggestion({kind:'pin',node});},
    async close(){
      if(closed)return;
      if(closing)return closing;
      stopResume();clearInterval(timer);
      closing=(async()=>{
        try{if(access)await access.leave();await send(isHost?'closed':'bye',null);}
        finally{closed=true;connected=false;await client.removeChannel(channel);}
      })();return closing;
    }
  };
}
