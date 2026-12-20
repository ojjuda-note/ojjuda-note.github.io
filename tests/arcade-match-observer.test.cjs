// Exercise local migrations and game handlers only. No network or production accounts.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const tank = require('./tank-online-fixture.cjs');
const tour = require('./ojjuda-tour-online-fixture.cjs');
const cards = require('./onecard-online-fixture.cjs');
const yut = require('./yut-public-room-fixture.cjs');

function ok(response) {
  assert.equal(response.status ?? response.httpStatus, 200, response.error);
  assert.equal(response.ok, true);
  assert.ok(response.room);
  return response.room;
}
const read = (f, user, room) => f.call(user,{action:'read', room_id:room.id}).then(ok);
const resume = (f, user) => f.call(user,{action:'mine'}).then(ok);
const spectate = (f, user, room, request_id = randomUUID()) =>
  f.call(user,{action:'surrender', room_id:room.id, version:room.version, request_id}).then(ok);
const command = (actor, room, f, action, options={}) =>
  f.call(actor,{action,room_id:room.id,version:room.version,request_id:randomUUID(),...options});

for (const [name,scenario,move,out] of [
  ['Tank',tank, {weapon:0,angle:90,power:50,moves:[]}, game=>game.tanks[2].hp===0],
  ['Marble',tour, {type:'roll'}, game=>game.players[2].bankrupt],
]) {
  test(name + ' | a third seat spectates live after surrender, reconnects, and sees the final result', async t=>{
    const f = await scenario.fixture();
    t.after(()=>f.close());
    const [host,opponent,viewer,visitor]=scenario.ids;
    let room=ok(await f.create(host,3));
    room=ok(await f.join(opponent,room));
    room=ok(await f.join(viewer,room));
    room=ok(await f.start(host,room));
    assert.equal(room.status,'active');
    assert.equal(room.game.turn,0);
    const before=room, request=randomUUID();
    room=await spectate(f,viewer,room,request);
    assert.equal(room.seat,2);
    assert.equal(room.status,'active');
    assert.ok(out(room.game));
    assert.equal((await spectate(f,viewer,before,request)).version,room.version,'retried surrender is a no-op');
    assert.equal((await f.move(viewer,room,move)).error,'not_your_turn');
    assert.equal((await f.call(visitor,{action:'read',room_id:room.id})).error,'room_not_found');
    const checked=await read(f,host,room);
    assert.equal(checked.version,room.version);
    assert.deepEqual(checked.game,room.game);
    if (scenario===tour) f.dice(0,1);
    room=ok(await f.move(host,checked,move));
    assert.equal(room.status,'active');
    assert.ok(room.version>checked.version);
    assert.ok(out(room.game));
    assert.equal((await f.call(viewer,{action:'mine'})).room,null, 'surrender releases the active seat');
    const watch=await read(f,viewer,room);
    assert.equal(watch.id,room.id);
    assert.equal(watch.seat,2);
    assert.equal(watch.version,room.version);
    assert.deepEqual(watch.game,room.game);
    assert.deepEqual((await read(f,opponent,room)).game,room.game);
    assert.equal((await f.move(viewer,watch,move)).error,'not_your_turn');
    const result=await spectate(f,opponent,room);
    assert.equal(result.status,'finished');
    const seen=await read(f,viewer,result);
    assert.equal(seen.status,'finished');
    assert.deepEqual(seen.game,result.game);
    assert.equal(seen.version,result.version);
  });
}

test('One Card | a player eliminated by drawing cards rejoins as a viewer without seeing other hands',async t=>{
  const f=await cards.fixture();
  t.after(()=>f.close());
  const [host,...members]=f.users.slice(0,5);
  let room=ok(await f.call(host,{action:'create',request_id:randomUUID(),options:{capacity:5}}));
  for (const user of members) room=ok(await f.call(user,{action:'join',code:room.code}));
  room=ok(await command(host,room,f,'start'));
  // Move cards within the same shuffled deck to reach the limit without hundreds of random turns.
  const {state}=(await f.db.query('select state from ojjuda_onecard_internal.rooms where id=$1',[room.id])).rows[0];
  const seat=state.turn, player=state.players[seat], viewer=player.id;
  player.hand.push(...state.deck.splice(0,19-player.hand.length));
  state.pendingDraw=2;
  await f.db.query('update ojjuda_onecard_internal.rooms set state=$2,version=version+1 where id=$1',[room.id,state]);
  const draw=(actor,current)=>command(actor,current,f,'move',{command:{type:'draw'}});
  room=ok(await draw(viewer,await read(f,viewer,room)));
  assert.equal(room.status,'active');
  assert.equal(room.game.players[seat].active,false);
  assert.equal((await draw(viewer,room)).error,'invalid_move');
  const next=room.game.players[room.game.turn].id;
  const nextView=await read(f,next,room);
  assert.equal(nextView.version,room.version);
  const moved=ok(await draw(next,nextView));
  assert.ok(moved.version>room.version);
  const seen=await resume(f,viewer);
  assert.equal(seen.id,room.id);
  assert.equal(seen.version,moved.version);
  assert.equal(seen.seat,seat);
  assert.equal(seen.game.turn,moved.game.turn);
  assert.deepEqual(seen.game.legalCardIds,[]);
  assert.equal(seen.game.players[seat].active,false);
  for (const p of seen.game.players) if (p.id!==viewer) assert.equal(p.hand,undefined);
  for (const e of seen.game.lastEvents) if (e.type==='deal'&&e.playerId!==viewer) assert.equal(e.cardId,undefined);
  for (const key of ['deck','discard','seed','rng']) assert.equal(seen.game[key],undefined);
  assert.equal((await draw(viewer,seen)).error,'invalid_move');
});

test('Yut | an active room preserves both seats across heartbeats and rejects a late viewer as a player',async t=>{
  const f=await yut.fixture();
  t.after(()=>f.close());
  const [a,b,c]=f.users;
  const keys=[1,2,3].map(i=>'B'+String(i).padStart(86,'A'));
  const {room}=await f.call(a,'create',null,{capacity:2,title:'두 팀',key:keys[0],request_id:randomUUID()});
  const no=room.room_no;
  await f.call(b,'join',no,{key:keys[1]});
  const game=(await f.call(a,'start',no,{keys:keys.slice(0,2)})).room;
  assert.equal(game.status,'playing');
  await assert.rejects(()=>f.call(c,'join',no,{key:keys[2]}),/room_already_started/);
  await assert.rejects(()=>f.call(c,'heartbeat',no),/not_room_member/);
  const before=game.players.map(p=>p.key);
  for (const user of [a,b,b,a]) {
    const synced=(await f.call(user,'heartbeat',no)).room;
    assert.equal(synced.status,'playing');
    assert.deepEqual(synced.players.map(p=>p.key),before);
  }
  await f.call(b,'leave',no);
  const remaining=(await f.call(a,'heartbeat',no)).room;
  assert.equal(remaining.players[1].departed,true);
  assert.equal(remaining.players[1].key,keys[1]);
  await assert.rejects(()=>f.call(b,'join',no,{key:keys[1]}),/room_unavailable/);
});

