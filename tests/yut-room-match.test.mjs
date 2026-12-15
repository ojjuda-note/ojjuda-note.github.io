import test from 'node:test';
import assert from 'node:assert/strict';
import {openRoom,roomIdentity} from '../games/yut/room.mjs';
import {newGame,move,activeSeat,canNextRound,firstSeatRemaining,FIRST_SEAT_SPIN_MS,FINISH} from '../games/yut/rules.mjs';

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const until=async(predicate,ms=5000)=>{
  const deadline=Date.now()+ms;
  while(Date.now()<deadline){if(predicate())return;await delay(5);}
  assert.fail('signed room did not reach the expected state');
};
const pairSetup={count:4,offset:12,mode:'easy',counts:[4,4,4,4],animals:[12,13,22,23],teamMode:'pairs',matchFormat:'best3',boardTheme:'winter'};
function match(patch={}){
  return {...newGame(4,12,'easy',4,[],pairSetup.animals,pairSetup),eventTiles:{},team:0,turnSeat:2,turn:3,revision:20,phase:'move',steps:1,pendingRolls:[1],...patch};
}
function nearWin(patch={}){
  return match({pawns:[[[0],[FINISH],[FINISH],[FINISH]],[[],[],[],[]]],...patch});
}
const pack=bytes=>Buffer.from(bytes).toString('base64url');

async function fixture(t,state=match(),settings=pairSetup){
  const identities=await Promise.all(Array.from({length:5},()=>roomIdentity()));
  const host=identities[0].id,seatKeys=identities.slice(0,4).map(identity=>identity.id);
  const directory={room_no:1901,title:'두 편이 함께',host,status:state?'playing':'waiting',revision:0,setup:structuredClone(settings),players:seatKeys.map((key,seat)=>({key,name:'회원 '+(seat+1),animal:settings.animals[seat],is_host:seat===0,departed:false}))};
  const bus=new Set(),messages=[],clocks=new Map(),store=new Map(),rooms=[],channels=[];
  const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)}});
  store.set('island-yut:state:'+host,JSON.stringify({seats:seatKeys,game:state,setup:settings,preferences:{},directoryRevision:0}));
  async function deliver(payload,sender=null){
    messages.push(structuredClone(payload));clocks.set(payload.body.from,Math.max(clocks.get(payload.body.from)??0,payload.body.seq));
    await Promise.all([...bus].filter(channel=>channel!==sender).map(channel=>channel.callback({payload:structuredClone(payload)})));
  }
  function transport(seat){return {
    channel(topic){
      const channel={topic,seat,on(_event,_filter,callback){channel.callback=callback;return channel;},subscribe(callback){bus.add(channel);queueMicrotask(()=>callback('SUBSCRIBED'));return channel;},async send({payload}){
        if(!bus.has(channel))return 'ok';
        // Supabase's acknowledgement is independent of the recipients' handlers.
        void deliver(payload,channel);return 'ok';
      }};channels.push(channel);return channel;
    },async removeChannel(channel){bus.delete(channel);}
  };}
  function access(seat){return {identity:identities[seat],initial:structuredClone(directory),
    async read(){return structuredClone(directory);},
    async start(keys,fillBots){assert.deepEqual(keys,seatKeys);assert.equal(seat,0);assert.equal(fillBots,false);directory.status='playing';directory.revision++;return structuredClone(directory);},
    async preference(animal){
      assert.equal(directory.status,'waiting');directory.setup.animals[seat]=animal;directory.players[seat].animal=animal;directory.revision++;return structuredClone(directory);
    },
    async leave(){if(seat===0)directory.status='closed';else directory.players[seat].departed=true;directory.revision++;}
  };}
  async function open(seat){const room=await openRoom(host,()=>{},()=>transport(seat),directory.setup,access(seat));rooms.push(room);return room;}
  t.after(async()=>{
    await Promise.allSettled(rooms.map(room=>room.close()));
    if(previous)Object.defineProperty(globalThis,'sessionStorage',previous);else delete globalThis.sessionStorage;
  });
  const hostRoom=await open(0),guests=await Promise.all([1,2,3].map(open)),players=[hostRoom,...guests];
  await until(()=>players.every(room=>room.view().seats.length===4&&(!state||room.view().game?.roundId===state.roundId)));
  async function signed(seat,type,data,{as=identities[seat].id,tamper=null}={}){
    const identity=identities[seat],body={room:host,from:as,type,data:structuredClone(data),seq:Math.max(Date.now()*100,(clocks.get(as)??0)+1)};
    const sig=pack(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},identity.privateKey,new TextEncoder().encode(JSON.stringify(body))));
    const payload={body,sig};if(tamper)tamper(payload);
    await deliver(payload);await delay(5);return payload;
  }
  return {players,host:hostRoom,directory,identities,store,messages,signed,deliver,open,disconnect:seat=>{for(const channel of channels)if(channel.seat===seat)bus.delete(channel);}};
}

const envelope=(game,action,patch={})=>({roundId:game.roundId,revision:game.revision,action,...patch});

test('only the active person can move shared pawns; outsider, stale and forged actions are ignored',async t=>{
  const f=await fixture(t),[host,opponent,partner]=f.players,initial=host.view().game;
  const action={type:'move',index:0,shortcut:false,steps:1};
  assert.equal(activeSeat(initial),2);assert.equal(initial.team,0);
  assert.equal(host.action(action),false,'a side number is not a player seat');
  assert.equal(host.computerAction(action,initial.revision),false,'a human turn cannot be driven as a computer');
  assert.equal(partner.nextRound(),false);assert.equal(host.nextRound(),false);
  await f.signed(1,'action',envelope(initial,action));
  await f.signed(4,'action',envelope(initial,action));
  await f.signed(4,'action',envelope(initial,action),{as:f.identities[2].id});
  await f.signed(2,'action',envelope(initial,action),{tamper:payload=>{payload.body.data.action.index=1;}});
  await f.signed(2,'action',envelope(initial,action,{roundId:'old-round'}));
  await f.signed(2,'action',envelope(initial,action,{revision:initial.revision-1}));
  await f.signed(2,'action',envelope(initial,{type:'next-round'}));
  assert.equal(host.view().game,initial);
  partner.action(action);await until(()=>host.view().game.revision===initial.revision+1);
  const moved=host.view().game;
  assert.deepEqual(moved.pawns[0][0],[1]);assert.equal(activeSeat(moved),3);
  const accepted=f.messages.findLast(message=>message.body.from===f.identities[2].id&&message.body.type==='action'&&message.body.data.revision===initial.revision&&message.body.data.roundId===initial.roundId&&message.body.data.action.index===0&&message.body.data.action.type==='move'&&message.sig);
  await f.deliver(accepted);await delay(10);
  assert.equal(host.view().game,moved,'a captured signed message cannot be replayed');
  await until(()=>opponent.view().game?.revision===moved.revision);
});

test('signed teammate move and board-pin suggestions do not mutate the board or appear to opponents',async t=>{
  const f=await fixture(t),[host,opponent,partner,other]=f.players,initial=structuredClone(host.view().game);
  assert.equal(host.view().canSuggest,true);assert.equal(partner.view().canSuggest,false);assert.equal(opponent.view().canSuggest,false);
  assert.equal(await opponent.suggestPin(5),false);assert.equal(await partner.suggestPin(5),false);
  assert.equal(await host.suggestMove({index:99,steps:1}),false);assert.equal(await host.suggestPin(-1),false);assert.equal(await host.suggestPin(FINISH+1),false);
  assert.equal(await host.suggestMove({index:0,steps:1}),true);
  await until(()=>partner.view().suggestion?.kind==='move');
  assert.deepEqual(partner.view().suggestion,{roundId:initial.roundId,revision:initial.revision,fromSeat:0,toSeat:2,from:f.identities[0].id,kind:'move',index:0,shortcut:false,steps:1,node:1});
  assert.equal(opponent.view().suggestion,null);assert.equal(other.view().suggestion,null);
  assert.deepEqual(host.view().game,initial,'a suggestion is not a move');
  const before=partner.view().suggestion;
  await f.signed(1,'suggest',{roundId:initial.roundId,revision:initial.revision,kind:'pin',node:10});
  await f.signed(4,'suggest',{roundId:initial.roundId,revision:initial.revision,kind:'pin',node:10});
  await f.signed(0,'suggest',{roundId:'previous-round',revision:initial.revision,kind:'pin',node:10});
  assert.deepEqual(partner.view().suggestion,before);
  await delay(210);
  assert.equal(await host.suggestPin(22),true);await until(()=>partner.view().suggestion?.kind==='pin');
  assert.equal(partner.view().suggestion.node,22);assert.deepEqual(host.view().game,initial);
  partner.action({type:'move',index:0,shortcut:false,steps:1});
  await until(()=>f.players.every(room=>room.view().game.revision===initial.revision+1));
  assert.equal(host.view().suggestion,null);assert.equal(partner.view().suggestion,null);
  await f.signed(0,'suggest',{roundId:initial.roundId,revision:initial.revision,kind:'pin',node:22});
  assert.equal(host.view().suggestion,null,'hints expire at the next accepted game action');
});

test('the host continues a finished round in the same room and old-round commands cannot act again',async t=>{
  const finished=move(nearWin(),0,false,1),f=await fixture(t,finished),[host,guest]=f.players;
  assert.equal(canNextRound(host.view().game),true);assert.deepEqual(host.view().game.series.scores,[1,0]);
  assert.equal(guest.nextRound(),false);
  await f.signed(2,'action',envelope(finished,{type:'next-round'}));
  assert.equal(host.view().game.roundId,finished.roundId);
  const seats=[...host.view().seats],settings=structuredClone(host.view().setup);
  assert.equal(host.nextRound(),true);
  const next=host.view().game;
  assert.equal(next.series.id,finished.series.id);assert.equal(next.series.round,2);assert.deepEqual(next.series.scores,[1,0]);
  assert.notEqual(next.roundId,finished.roundId);assert.ok(next.revision>finished.revision);
  assert.deepEqual(next.playerAnimals,settings.animals);assert.equal(next.boardTheme,'winter');assert.deepEqual(host.view().seats,seats);assert.deepEqual(host.view().setup,settings);
  assert.equal(f.directory.status,'playing');assert.equal(host.view().room_no,1901);assert.equal(host.nextRound(),false);
  await until(()=>f.players.every(room=>room.view().game.roundId===next.roundId));
  assert.equal(host.opening({type:'draw-first-seat',jar:1},finished.revision,finished.roundId),false);
  assert.equal(host.opening({type:'draw-first-seat',jar:1}),true);
  const opening=host.view().game;
  assert.equal(opening.firstSeatSpinMs,FIRST_SEAT_SPIN_MS);
  assert.equal(host.opening({type:'begin-play'}),false,'the signed host cannot skip the opening deadline');
  assert.equal(firstSeatRemaining(opening,opening.firstSeatAt+FIRST_SEAT_SPIN_MS-1),1);
  assert.equal(firstSeatRemaining(opening,opening.firstSeatAt+FIRST_SEAT_SPIN_MS),0);
  await delay(firstSeatRemaining(opening)+25);assert.equal(host.opening({type:'begin-play'}),true);
  const playing=host.view().game,seat=activeSeat(playing);
  await until(()=>f.players[seat].view().game.phase==='roll');
  await f.signed(seat,'action',envelope(playing,{type:'roll'},{roundId:finished.roundId}));
  await f.signed(seat,'action',envelope(playing,{type:'roll'},{revision:finished.revision}));
  assert.equal(host.view().game,playing);
  f.players[seat].action({type:'roll'});await until(()=>host.view().game.revision>playing.revision);
  const saved=structuredClone(host.view().game);f.disconnect(0);
  const restored=await f.open(0);
  assert.deepEqual(restored.view().game,saved,'host session recovery keeps the running series and revision');
  assert.deepEqual(restored.view().setup,settings);assert.deepEqual(restored.view().seats,seats);
});

test('a departed partner becomes a computer seat and stays a computer in the next round',async t=>{
  const f=await fixture(t,nearWin()),[host,,partner]=f.players,prior=host.view().game;
  await partner.close();await until(()=>host.view().game.computerTeams.includes(2));
  const takeover=host.view().game,action={type:'move',index:0,shortcut:false,steps:1};
  assert.equal(activeSeat(takeover),2);assert.equal(takeover.team,0);
  assert.equal(host.action(action),false,'the remaining partner cannot take the departed seat out of order');
  assert.equal(host.computerAction(action,prior.revision),false);
  await f.signed(2,'action',envelope(takeover,action));assert.equal(host.view().game,takeover);
  assert.equal(host.computerAction(action,takeover.revision,takeover.roundId),true);
  assert.equal(host.view().game.phase,'won');assert.equal(host.nextRound(),true);
  assert.deepEqual(host.view().game.computerTeams,[2]);assert.equal(host.view().game.series.round,2);
  assert.equal(host.view().players[2].departed,true);assert.equal(host.view().seats.length,4);assert.deepEqual(host.view().game.playerAnimals,[12,13,22,23]);
});

test('a completed series cannot be reset by a player or by repeated host next-round calls',async t=>{
  const first=move(nearWin(),0,false,1);
  const second=move(nearWin({series:{...first.series,round:2},roundId:crypto.randomUUID()}),0,false,1);
  assert.equal(second.series.winner,0);assert.deepEqual(second.series.scores,[2,0]);
  const f=await fixture(t,second),[host]=f.players;
  assert.equal(host.nextRound(),false);assert.equal(host.nextRound(),false);
  await f.signed(2,'action',envelope(second,{type:'next-round'}));
  assert.equal(host.view().game.roundId,second.roundId);assert.equal(host.view().game.series.winner,0);
  assert.equal(host.action({type:'next-round'}),false);assert.equal(host.opening({type:'draw-first-seat',jar:0}),false);
});

test('waiting-room character choices are signed, belong to the sender and survive host rejoin and start',async t=>{
  const f=await fixture(t,null),[host,,partner]=f.players;
  assert.equal(await partner.chooseCharacter(21),true);
  await until(()=>host.view().setup.animals[2]===21);
  await f.signed(2,'preference',{animal:1,seat:0});
  await f.signed(4,'preference',{animal:1,seat:0});
  assert.deepEqual(host.view().setup.animals,[12,13,21,23],'a signed message cannot replace the server-owned character choice');
  await assert.rejects(()=>partner.chooseCharacter(24),/캐릭터/);
  assert.equal(await host.chooseCharacter(22),true);
  await until(()=>f.players.every(room=>room.view().setup.animals[0]===22));
  f.disconnect(0);const restored=await f.open(0);
  assert.deepEqual(restored.view().setup.animals,[22,13,21,23]);assert.equal(restored.view().setup.boardTheme,'winter');
  const choosing=restored.chooseCharacter(20),starting=restored.start(2,'easy',4,false);
  await Promise.all([choosing,starting]);
  assert.equal(restored.view().game.phase,'opening');assert.deepEqual(restored.view().game.playerAnimals,[20,13,21,23]);
  assert.equal(restored.view().game.teamMode,'pairs');assert.equal(restored.view().game.matchFormat,'best3');
  await until(()=>partner.view().game?.phase==='opening');
  assert.equal(await partner.chooseCharacter(0),false);
  await f.signed(2,'preference',{animal:0});assert.deepEqual(restored.view().game.playerAnimals,[20,13,21,23]);
});
