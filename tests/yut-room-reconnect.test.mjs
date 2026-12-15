import test from 'node:test';
import assert from 'node:assert/strict';
import {openRoom,roomIdentity} from '../games/yut/room.mjs';
import {newGame,activeSeat,FINISH,move} from '../games/yut/rules.mjs';

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check){
  for(let i=0;i<300;i++){if(check())return;await delay(3);}
  assert.fail('signed reconnect did not reach the expected state');
}
const pack=bytes=>Buffer.from(bytes).toString('base64url');

async function fixture(t,{state=null,count=3}={}){
  const identities=await Promise.all(Array.from({length:4},()=>roomIdentity()));
  const hostKey=identities[0].id,seatKeys=identities.slice(0,2).map(identity=>identity.id);
  const settings={count,offset:2,mode:'easy',counts:Array(count).fill(2),animals:Array.from({length:count},(_,i)=>i),teamMode:'individual',matchFormat:count===2?'best3':'single',boardTheme:'storybook'};
  const initial=state??{...newGame(count,2,'easy',2,count>2?[2]:[],settings.animals,settings),eventTiles:{},team:1,turnSeat:1,phase:'move',steps:1,pendingRolls:[1],revision:10};
  let now=Date.now(),host;
  t.mock.method(Date,'now',()=>now);
  const timers=new Map();let timerId=0;
  t.mock.method(globalThis,'setInterval',callback=>{const id=++timerId;timers.set(id,callback);return id;});
  t.mock.method(globalThis,'clearInterval',id=>timers.delete(id));
  const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage'),store=new Map();
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)}});
  store.set('island-yut:state:'+hostKey,JSON.stringify({seats:seatKeys,game:initial,setup:settings,preferences:{}}));
  const bus=new Set(),channels=new Map(),rooms=[],clocks=new Map(),messages=[],blockedState=new Set();
  async function deliver(payload,sender=null){
    messages.push(structuredClone(payload));clocks.set(payload.body.from,Math.max(clocks.get(payload.body.from)??0,payload.body.seq));
    await Promise.all([...bus].filter(channel=>channel!==sender&&!(payload.body.type==='state'&&blockedState.has(channel.seat))).map(channel=>channel.receive({payload:structuredClone(payload)})));
  }
  function transport(seat){return {
    channel(){
      const channel={seat,on(_event,_filter,receive){channel.receive=receive;return channel;},subscribe(status){channel.status=status;bus.add(channel);queueMicrotask(()=>status('SUBSCRIBED'));return channel;},
        async send({payload}){if(bus.has(channel))void deliver(payload,channel);return 'ok';}};
      channels.set(seat,channel);return channel;
    },async removeChannel(channel){bus.delete(channel);}
  };}
  async function open(seat){
    store.set('island-yut:key:'+hostKey,JSON.stringify(identities[seat].jwk));
    const room=await openRoom(hostKey,()=>{},()=>transport(seat));rooms.push(room);
    if(seat===0){host=room;host.timer=timerId;}
    return room;
  }
  t.after(async()=>{
    await Promise.allSettled(rooms.map(room=>room.close()));
    if(previous)Object.defineProperty(globalThis,'sessionStorage',previous);else delete globalThis.sessionStorage;
  });
  await open(0);const guest=await open(1);
  await until(()=>guest.view().game?.revision===initial.revision);
  async function signed(seat,type,data,{as=identities[seat].id}={}){
    const body={room:hostKey,from:as,type,data,seq:Math.max(Date.now()*100,(clocks.get(as)??0)+1)};
    const sig=pack(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},identities[seat].privateKey,new TextEncoder().encode(JSON.stringify(body))));
    const payload={body,sig};await deliver(payload);await delay(5);now++;return payload;
  }
  function disconnect(seat){const channel=channels.get(seat);bus.delete(channel);channel.status('CHANNEL_ERROR');}
  return {guest,identities,store,messages,signed,deliver,open,disconnect,get host(){return host;},
    async timeout(){disconnect(1);now+=19000;timers.get(host.timer)();await until(()=>host.view().game.computerTeams.includes(1));},
    reconnect(){const channel=channels.get(1);bus.add(channel);channel.status('SUBSCRIBED');},
    async restartHost(){disconnect(0);now++;return open(0);},
    blockState(seat,value){if(value)blockedState.add(seat);else blockedState.delete(seat);},
    heartbeat(){now+=4000;for(const callback of timers.values())callback();}
  };
}

test('a disconnected player regains only their own seat and invalidates queued computer and player actions',async t=>{
  const f=await fixture(t),original=structuredClone(f.host.view().game);
  await f.timeout();const takeover=f.host.view().game;
  assert.deepEqual(takeover.computerTeams,[2,1]);
  f.reconnect();
  await until(()=>!f.host.view().game.computerTeams.includes(1)&&!f.guest.view().game.computerTeams.includes(1));
  const resumed=f.host.view().game;
  assert.deepEqual(resumed.computerTeams,[2],'the original computer remains a computer');
  assert.deepEqual(resumed.pawns,original.pawns);assert.equal(resumed.roundId,original.roundId);
  assert.ok(resumed.revision>takeover.revision);
  assert.equal(f.host.computerAction({type:'move',index:0,steps:1},takeover.revision,takeover.roundId),false);
  await f.signed(1,'action',{roundId:original.roundId,revision:original.revision,action:{type:'move',index:0,steps:1}});
  assert.equal(f.host.view().game,resumed);
  assert.equal(f.guest.action({type:'move',index:0,steps:1}),true);
  await until(()=>f.host.view().game.revision===resumed.revision+1);
  const moved=f.host.view().game;
  await f.signed(1,'action',{roundId:resumed.roundId,revision:resumed.revision,action:{type:'move',index:0,steps:1}});
  assert.equal(f.host.view().game,moved,'an already committed move is not repeated');
});

test('a fresh signed recovery survives a host restart; old hellos, outsiders and forged identities cannot recover seats',async t=>{
  const f=await fixture(t),oldHello=await f.signed(1,'hi',null);
  await f.timeout();await f.restartHost();
  const takeover=f.host.view().game;
  await f.deliver(oldHello);await delay(5);
  assert.equal(f.host.view().game,takeover,'a pre-disconnection hello cannot claim the seat after host restart');
  const saved=JSON.parse(f.store.get('island-yut:state:'+f.host.view().host));
  const challenge=saved.temporaryComputers?.[f.identities[1].id];
  assert.equal(typeof challenge,'string');assert.ok(challenge.length>=16);
  await f.signed(2,'hi',{resume:challenge});
  await f.signed(2,'hi',{resume:challenge},{as:f.identities[1].id});
  assert.equal(f.host.view().game,takeover);assert.equal(f.host.view().seats.length,2);
  f.reconnect();await until(()=>!f.host.view().game.computerTeams.includes(1));
  const resumed=f.host.view().game;
  await f.signed(1,'hi',{resume:challenge});
  assert.equal(f.host.view().game,resumed,'a recovery can only apply once');
});

test('leaving explicitly turns a temporary computer into a permanent one, including after host restart',async t=>{
  const f=await fixture(t);await f.timeout();
  const saved=JSON.parse(f.store.get('island-yut:state:'+f.host.view().host));
  const challenge=saved.temporaryComputers?.[f.identities[1].id];
  await f.signed(1,'bye',null);
  await f.restartHost();
  const departed=f.host.view().game;
  await f.signed(1,'hi',{resume:challenge});f.reconnect();await delay(25);
  assert.equal(f.host.view().game,departed);assert.ok(departed.computerTeams.includes(1));
  assert.equal(f.guest.action({type:'move',index:0,steps:1}),false);
});

test('computer progress and the current turn are retained on recovery',async t=>{
  const f=await fixture(t);
  await f.timeout();const takeover=f.host.view().game;
  assert.equal(f.host.computerAction({type:'move',index:0,steps:1},takeover.revision,takeover.roundId),true);
  const advanced=structuredClone(f.host.view().game);
  f.reconnect();await until(()=>!f.host.view().game.computerTeams.includes(1));
  assert.deepEqual(f.host.view().game.pawns,advanced.pawns);
  assert.equal(activeSeat(f.host.view().game),activeSeat(advanced));
  assert.equal(f.guest.action({type:'roll'}),false,'the recovered player cannot take another seat’s turn');
});

test('a temporary seat remains recoverable across rounds without accepting the old round action',async t=>{
  const before={...newGame(2,2,'easy',2,[],[0,1],{matchFormat:'best3'}),eventTiles:{},phase:'move',team:0,steps:1,pendingRolls:[1],pawns:[[[0],[FINISH]],[[],[]]],revision:20};
  const finished=move(before,0,false,1),f=await fixture(t,{state:finished,count:2});
  await f.timeout();assert.equal(f.host.nextRound(),true);
  const next=f.host.view().game;
  assert.equal(next.series.round,2);assert.notEqual(next.roundId,finished.roundId);
  f.reconnect();await until(()=>!f.host.view().game.computerTeams.includes(1));
  const recovered=f.host.view().game;
  await f.signed(1,'action',{roundId:finished.roundId,revision:finished.revision,action:{type:'roll'}});
  assert.equal(f.host.view().game,recovered);assert.equal(recovered.series.round,2);
});

test('after a lost state response, reconnect waits for the authoritative state and cannot repeat a committed action',async t=>{
  const f=await fixture(t),before=f.guest.view().game;
  f.blockState(1,true);assert.equal(f.guest.action({type:'move',index:0,steps:1}),true);
  await until(()=>f.host.view().game.revision===before.revision+1);
  const committed=f.host.view().game;
  assert.equal(f.guest.view().game,before);
  f.disconnect(1);f.reconnect();await delay(5);
  await f.signed(0,'suggestion',null);
  assert.equal(f.guest.view().connected,false,'a suggestion or channel subscription is not a state acknowledgement');
  assert.equal(f.guest.action({type:'move',index:0,steps:1}),false);
  f.blockState(1,false);f.heartbeat();
  await until(()=>f.guest.view().connected&&f.guest.view().game.revision===committed.revision);
  await f.signed(1,'action',{roundId:before.roundId,revision:before.revision,action:{type:'move',index:0,steps:1}});
  assert.equal(f.host.view().game,committed);assert.deepEqual(f.guest.view().game.pawns,committed.pawns);
});
