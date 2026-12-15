const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./yut-public-room-fixture.cjs');
const key=i=>'B'+String(i).padStart(86,'A');
test('public Yut directory enforces member seats, capacity, ownership and public projections',async()=>{
  const f=await fixture(),[A,B,C,D,E,F,G,H,I,J,BANNED,ANON]=f.users;
  const create=(actor,seed,extra={})=>f.call(actor,'create',null,{title:'윷놀이 badword',capacity:2,key:key(seed),request_id:crypto.randomUUID(),...extra});
  try{
    await assert.rejects(()=>create(null,1),/not_signed_in/);
    await assert.rejects(()=>create(BANNED,1),/banned/);
    await assert.rejects(()=>create(ANON,1),/not_signed_in/);
    await assert.rejects(()=>f.call(A,'list',null,{},'anon'),/permission denied/);
    await assert.rejects(()=>f.as(A,'select * from ojjuda_yut_internal.rooms'),/permission denied/);
    const request=crypto.randomUUID(),a=(await create(A,1,{request_id:request})).room;
    assert.equal(a.room_no,1001);assert.equal(a.title,'윷놀이 ❤️❤️');
    assert.equal(a.players[0].name,'하나 ❤️❤️');assert.equal(a.players[0].key,key(1));
    assert.deepEqual(a.setup,{count:2,mode:'island',offset:2,counts:[4,4],animals:[2,5],teamMode:'individual',matchFormat:'single',boardTheme:'storybook'});
    const again=(await create(A,1,{title:'ignored',request_id:request})).room;
    assert.deepEqual(again,a,'a lost create response reuses the same public room');
    await assert.rejects(()=>create(A,9,{request_id:request}),/room_identity_mismatch/);
    await assert.rejects(()=>create(A,9),/room_in_progress/);
    await assert.rejects(()=>create(B,2,{capacity:9}),/invalid_capacity/);
    await assert.rejects(()=>create(B,2,{title:'가'.repeat(41)}),/invalid_title/);
    await assert.rejects(()=>create(B,2,{setup:{counts:[1,4]}}),/invalid_options/);
    await assert.rejects(()=>create(B,2,{setup:{animals:[1,24]}}),/invalid_options/);
    const listed=await f.list(B);
    assert.deepEqual(listed.filter(r=>r.kind!=='yut').map(r=>r.kind),['poker','bang','roulette','onecard']);
    const card=listed.find(r=>r.kind==='yut');
    assert.equal(card.players,1);assert.equal(card.capacity,2);assert.equal(card.native,true);
    assert.equal(card.code,String(a.room_no));assert.equal(card.is_member,false);
    assert.ok(!JSON.stringify(card).includes(key(1))&&!JSON.stringify(card).includes(A),'spectator projection exposes no signing keys or UUIDs');
    assert.equal((await f.call(A,'list')).mine.room_no,a.room_no);
    await assert.rejects(()=>f.call(C,'heartbeat',a.room_no),/not_room_member/);
    await assert.rejects(()=>f.call(C,'leave',a.room_no),/not_room_member/);
    const joined=(await f.call(B,'join',a.room_no,{key:key(2)})).room;
    assert.deepEqual(joined.players.map(p=>p.key),[key(1),key(2)]);
    assert.equal((await f.call(B,'join',a.room_no,{key:key(2)})).room.players.length,2);
    await assert.rejects(()=>f.call(B,'join',a.room_no,{key:key(3)}),/room_identity_mismatch/);
    await assert.rejects(()=>f.call(C,'join',a.room_no,{key:key(3)}),/room_full/);
    await assert.rejects(()=>f.call(B,'start',a.room_no,{keys:[key(1),key(2)]}),/not_room_owner/);
    await assert.rejects(()=>f.call(A,'start',a.room_no,{keys:[key(1)]}),/state_conflict/);
    const started=(await f.call(A,'start',a.room_no,{keys:[key(1),key(2)]})).room;
    assert.equal(started.status,'playing');
    await assert.rejects(()=>f.call(C,'join',a.room_no,{key:key(3)}),/room_already_started/);
    await f.call(B,'leave',a.room_no);
    const left=(await f.call(A,'heartbeat',a.room_no)).room;
    assert.equal(left.players[1].departed,true);assert.equal(left.players[1].key,key(2),'active seat order stays fixed');
    await assert.rejects(()=>f.call(B,'join',a.room_no,{key:key(2)}),/room_unavailable/);
    await f.call(A,'leave',a.room_no);
    assert.equal((await f.call(C,'list')).rooms.length,0);
    await assert.rejects(()=>f.call(B,'heartbeat',a.room_no),/room_unavailable/);
    const b=(await create(B,4,{capacity:3})).room;
    await f.call(C,'join',b.room_no,{key:key(5)});
    await f.call(C,'leave',b.room_no);
    assert.equal((await f.call(B,'heartbeat',b.room_no)).room.players.length,1);
    await assert.rejects(()=>f.call(B,'start',b.room_no,{keys:[key(4)]}),/need_players/);
    assert.equal((await f.call(B,'start',b.room_no,{keys:[key(4)],fill_bots:true})).room.status,'playing');
    const c=(await create(C,6)).room;
    await f.db.query('insert into fixture.blocks values($1,$2)',[C,D]);
    assert.ok(!(await f.call(D,'list')).rooms.some(r=>r.room_no===c.room_no));
    await assert.rejects(()=>f.call(D,'join',c.room_no,{key:key(7)}),/room_unavailable/);
    await f.call(E,'join',c.room_no,{key:key(8)});
    await f.db.query("update ojjuda_yut_internal.members set expires_at=clock_timestamp()-interval '1 second' where user_id=$1",[E]);
    const reclaimed=(await f.call(F,'join',c.room_no,{key:key(9)})).room;
    assert.deepEqual(reclaimed.players.map(p=>p.key),[key(6),key(9)],'expired waiting seats can be reclaimed');
    await f.db.query("update ojjuda_yut_internal.rooms set expires_at=clock_timestamp()-interval '1 second' where room_no=$1",[c.room_no]);
    await assert.rejects(()=>f.call(C,'heartbeat',c.room_no),/room_unavailable/);
    assert.ok(!(await f.call(G,'list')).rooms.some(r=>r.room_no===c.room_no));
    const d=(await create(H,10)).room;
    await f.call(I,'join',d.room_no,{key:key(11)});
    await assert.rejects(()=>create(I,12),/room_in_progress/);
    await f.call(H,'start',d.room_no,{keys:[key(10),key(11)]});
    await f.db.query("update ojjuda_yut_internal.members set expires_at=clock_timestamp()-interval '1 second' where user_id=$1",[I]);
    assert.equal((await f.call(H,'heartbeat',d.room_no)).room.players[1].departed,true,'disconnected players release their active seats to the computer');
    await f.db.query('insert into fixture.bans values($1)',[H]);
    assert.ok(!(await f.call(J,'list')).rooms.some(r=>r.room_no===d.room_no));
    await assert.rejects(()=>f.call(I,'heartbeat',d.room_no),/room_unavailable/);
  }finally{await f.close();}
});

test('match options validate two sides, themes, paired pieces and all 24 characters',async()=>{
  const f=await fixture(),[A,B,C]=f.users;
  const create=(actor,capacity,setup={},extra={})=>f.call(actor,'create',null,{title:'협동 윷놀이',capacity,key:key(actor.slice(-2)),request_id:crypto.randomUUID(),setup,...extra});
  try{
    const invalid=[
      [2,{teamMode:'pairs'}],[3,{teamMode:'pairs'}],[8,{teamMode:'pairs'}],
      [3,{matchFormat:'best3'}],[8,{matchFormat:'best3'}],
      [2,{teamMode:'unknown'}],[2,{matchFormat:'best5'}],[2,{boardTheme:'unknown'}],
      [2,{teamMode:null}],[2,{matchFormat:1}],[2,{boardTheme:{name:'forest'}}],
      [2,{offset:24}],[2,{animals:[-1,0]}],[2,{animals:[0,24]}],
      [2,{animals:[0,1.5]}],[2,{animals:[0,'23']}],[2,{count:4}],
      [4,{teamMode:'pairs',counts:[4,4,2,4]}],[4,{teamMode:'pairs',counts:[4,4,4]}]
    ];
    for(const [capacity,setup] of invalid)await assert.rejects(()=>create(A,capacity,setup),/invalid_options/,JSON.stringify(setup));
    const duo=(await create(A,2,{matchFormat:'best3',boardTheme:'moonlight',animals:[22,23]})).room;
    assert.equal(duo.setup.matchFormat,'best3');assert.equal(duo.setup.boardTheme,'moonlight');assert.deepEqual(duo.setup.animals,[22,23]);
    const pair=(await create(B,4,{teamMode:'pairs',matchFormat:'best3',boardTheme:'forest',offset:23,counts:[4,4],animals:[23,22,21,20]})).room;
    assert.deepEqual(pair.setup,{count:4,mode:'island',offset:23,counts:[4,4,4,4],animals:[23,22,21,20],teamMode:'pairs',matchFormat:'best3',boardTheme:'forest'});
    const card=(await f.call(C,'list')).rooms.find(room=>room.room_no===pair.room_no);
    assert.equal(card.teamMode,'pairs');assert.equal(card.matchFormat,'best3');assert.equal(card.boardTheme,'forest');
    assert.deepEqual(card.setup,{count:4,mode:'island',teamMode:'pairs',matchFormat:'best3',boardTheme:'forest'});
    assert.ok(!JSON.stringify(card).includes(key(B.slice(-2)))&&!JSON.stringify(card).includes(B));
    for(const [i,boardTheme] of ['storybook','winter','seaside','wood'].entries()){
      const theme=(await create(f.users[i+3],2,{boardTheme,offset:23})).room;
      assert.equal(theme.setup.boardTheme,boardTheme);assert.deepEqual(theme.setup.animals,[23,2]);
    }
    await assert.rejects(()=>f.as(C,"select ojjuda_yut_internal.normalize_setup('{}', 2)"),/permission denied/);
  }finally{await f.close();}
});

test('a member owns their character choice across rejoin, waiting-seat changes and match start',async()=>{
  const f=await fixture(),[A,B,C,D,E]=f.users,request=crypto.randomUUID();
  const createOptions={title:'네 명이 함께',capacity:4,key:key(1),request_id:request,setup:{teamMode:'pairs',matchFormat:'best3',boardTheme:'winter',animals:[12,13,14,15]}};
  try{
    const created=(await f.call(A,'create',null,createOptions)).room,id=created.room_no;
    await f.call(B,'join',id,{key:key(2)});await f.call(C,'join',id,{key:key(3)});await f.call(D,'join',id,{key:key(4)});
    await assert.rejects(()=>f.call(E,'preference',id,{key:key(5),animal:23}),/not_room_member/);
    await assert.rejects(()=>f.call(B,'preference',id,{key:key(3),animal:23}),/room_identity_mismatch/);
    for(const animal of [-1,24,1.2,'23',null,{},[]])await assert.rejects(()=>f.call(C,'preference',id,{key:key(3),animal}),/invalid_character/);
    const selected=(await f.call(C,'preference',id,{key:key(3),animal:23,seat:0})).room;
    assert.deepEqual(selected.setup.animals,[12,13,23,15],'a supplied seat cannot change another member');
    assert.equal(selected.players[2].animal,23);assert.equal(selected.revision,4);
    assert.equal((await f.call(C,'preference',id,{key:key(3),animal:23})).room.revision,selected.revision,'a repeated choice is idempotent');
    const rejoined=(await f.call(C,'join',id,{key:key(3)})).room;
    assert.equal(rejoined.setup.animals[2],23);
    const retried=(await f.call(A,'create',null,{...createOptions,setup:{animals:[0,0,0,0],boardTheme:'wood'}})).room;
    assert.deepEqual(retried.setup,selected.setup,'retrying create preserves rules and each member choice');
    await f.call(B,'leave',id);
    const moved=(await f.call(A,'heartbeat',id)).room;
    assert.deepEqual(moved.players.map(player=>[player.key,player.animal]),[[key(1),12],[key(3),23],[key(4),15]]);
    assert.deepEqual(moved.setup.animals,[12,23,15,15]);
    await f.call(E,'join',id,{key:key(5)});
    const keys=[key(1),key(3),key(4),key(5)];
    await assert.rejects(()=>f.call(C,'start',id,{keys}),/not_room_owner/);
    const started=(await f.call(A,'start',id,{keys})).room;
    assert.equal(started.status,'playing');assert.equal(started.setup.matchFormat,'best3');assert.equal(started.setup.boardTheme,'winter');
    assert.deepEqual(started.setup.animals,[12,23,15,15]);
    const frozenRevision=started.revision;
    assert.equal((await f.call(A,'start',id,{keys})).room.revision,frozenRevision,'a lost start response does not reset the match');
    await assert.rejects(()=>f.call(C,'preference',id,{key:key(3),animal:0}),/room_already_started/);
    const liveRejoin=(await f.call(C,'join',id,{key:key(3)})).room;
    assert.deepEqual(liveRejoin.setup,started.setup);assert.deepEqual(liveRejoin.players.map(p=>p.key),keys);
    await f.call(C,'leave',id);
    const left=(await f.call(A,'heartbeat',id)).room;
    assert.equal(left.players[1].departed,true);assert.equal(left.players[1].animal,23);assert.deepEqual(left.players.map(p=>p.key),keys);
    assert.deepEqual(left.setup,started.setup,'departed seats and original match settings stay fixed');
  }finally{await f.close();}
});

test('the upgrade preserves existing waiting and playing rooms with safe defaults',async()=>{
  const f=await fixture({upgrade:false}),[A,B,C]=f.users;
  try{
    const waiting=(await f.call(A,'create',null,{title:'기존 대기방',capacity:3,key:key(1),request_id:crypto.randomUUID(),setup:{mode:'easy',animals:[11,9,5],counts:[2,3,4]}})).room;
    const playing=(await f.call(B,'create',null,{title:'기존 놀이방',capacity:2,key:key(2),request_id:crypto.randomUUID(),setup:{animals:[8,7]}})).room;
    await f.call(B,'start',playing.room_no,{keys:[key(2)],fill_bots:true});
    await f.upgrade();
    for(const [actor,original,status] of [[A,waiting,'waiting'],[B,playing,'playing']]){
      const room=(await f.call(actor,'heartbeat',original.room_no)).room;
      assert.equal(room.status,status);assert.equal(room.host,original.host);assert.equal(room.revision,0);
      assert.deepEqual(room.setup,{...original.setup,teamMode:'individual',matchFormat:'single',boardTheme:'storybook'});
      assert.equal(room.players[0].animal,original.setup.animals[0]);
    }
    const card=(await f.call(C,'list')).rooms.find(room=>room.room_no===waiting.room_no);
    assert.equal(card.teamMode,'individual');assert.equal(card.matchFormat,'single');assert.equal(card.boardTheme,'storybook');
    const choice=(await f.call(A,'preference',waiting.room_no,{key:key(1),animal:22})).room;
    assert.equal(choice.setup.animals[0],22);assert.equal(choice.revision,1);
  }finally{await f.close();}
});
