const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {fixture}=require('./yut-public-room-fixture.cjs');
const key=index=>'B'+String(index).padStart(86,'A');

function migration(){
  const directory=path.join(__dirname,'../supabase/migrations');
  const names=fs.readdirSync(directory).filter(name=>name.endsWith('_yut_taegeuk_board_theme.sql'));
  if(process.env.YUT_TAEGEUK_MIGRATION_PATH)return fs.readFileSync(process.env.YUT_TAEGEUK_MIGRATION_PATH,'utf8');
  assert.equal(names.length,1,'the applied Taegeuk theme migration must be recorded exactly once');
  return fs.readFileSync(path.join(directory,names[0]),'utf8');
}

test('the Taegeuk migration preserves private validation and existing rooms while enabling public matches',async t=>{
  const f=await fixture(),[A,B,C,D,E,F,G,H]=f.users;
  const create=(actor,number,capacity,setup={},request_id=crypto.randomUUID())=>f.call(actor,'create',null,
    {title:'태극기 윷놀이',capacity,setup,key:key(number),request_id});
  const normalize=async(setup,capacity=2)=>(await f.db.query(
    'select ojjuda_yut_internal.normalize_setup($1::jsonb,$2::integer) value',[setup,capacity])).rows[0].value;
  const metadata=async()=>(await f.db.query(`select p.oid::text as oid,p.proowner::text as owner,
    p.prorettype::text as result,p.proargtypes::text as arguments,p.provolatile,p.prosecdef,p.proconfig,p.proacl::text as acl
    from pg_proc p where p.oid='ojjuda_yut_internal.normalize_setup(jsonb,integer)'::regprocedure`)).rows[0];
  try{
    const waiting=(await create(A,1,2,{boardTheme:'forest',mode:'easy',counts:[2,3],animals:[12,22]})).room;
    const original=(await create(B,2,2,{boardTheme:'winter',matchFormat:'best3',animals:[20,23]})).room;
    await f.call(C,'join',original.room_no,{key:key(3)});
    const playing=(await f.call(B,'start',original.room_no,{keys:[key(2),key(3)]})).room;
    const beforeMetadata=await metadata();
    const oldOptions=['storybook','forest','moonlight','winter','seaside','wood'].map(boardTheme=>
      [{boardTheme,offset:23},2]);
    oldOptions.push([{},2],[{mode:'easy',teamMode:'pairs',matchFormat:'best3',counts:[2,3],animals:[12,14,20,23]},4]);
    const oldNormalized=await Promise.all(oldOptions.map(([setup,count])=>normalize(setup,count)));

    await t.test('the deployed six-theme normalizer rejects the new theme before the migration',async()=>{
      await assert.rejects(()=>create(D,4,2,{boardTheme:'taegeuk'}),/invalid_options/);
      await assert.rejects(()=>create(D,4,4,{boardTheme:'taegeuk',teamMode:'pairs'}),/invalid_options/);
    });

    await f.db.exec(migration());

    await t.test('function ownership, ACL, immutable behavior and schema access stay unchanged',async()=>{
      assert.deepEqual(await metadata(),beforeMetadata);
      assert.equal(beforeMetadata.provolatile,'i');assert.equal(beforeMetadata.prosecdef,false);
      assert.deepEqual(beforeMetadata.proconfig,['search_path=pg_catalog']);
      for(const role of ['authenticated','anon'])await assert.rejects(()=>f.as(H,
        "select ojjuda_yut_internal.normalize_setup('{\"boardTheme\":\"taegeuk\"}',2)",[],role),/permission denied/);
      await assert.rejects(()=>f.as(H,'select * from ojjuda_yut_internal.rooms'),/permission denied/);
    });

    await t.test('all earlier settings normalize identically and invalid settings remain rejected',async()=>{
      assert.deepEqual(await Promise.all(oldOptions.map(([setup,count])=>normalize(setup,count))),oldNormalized);
      assert.equal((await normalize({boardTheme:'taegeuk'})).boardTheme,'taegeuk');
      const invalid=[
        [null,2],[[],2],[{boardTheme:null},2],[{boardTheme:{}},2],[{boardTheme:'unknown'},2],
        [{boardTheme:'taegeuk',count:4},2],[{boardTheme:'taegeuk',mode:'unknown'},2],
        [{boardTheme:'taegeuk',teamMode:'pairs'},2],[{boardTheme:'taegeuk',matchFormat:'best3'},3],
        [{boardTheme:'taegeuk',matchFormat:'best5'},2],[{boardTheme:'taegeuk',offset:24},2],
        [{boardTheme:'taegeuk',counts:[1,4]},2],[{boardTheme:'taegeuk',animals:[12,24]},2],
        [{boardTheme:'taegeuk',teamMode:'pairs',counts:[2,4,4,4]},4]
      ];
      for(const [setup,count] of invalid)await assert.rejects(()=>normalize(setup,count),/invalid_options/,JSON.stringify(setup));
      for(const cap of [null,1,9])await assert.rejects(()=>normalize({boardTheme:'taegeuk'},cap),/invalid_capacity/);
    });

    await t.test('already waiting and playing rooms retain their setups, players and status',async()=>{
      assert.deepEqual((await f.call(A,'heartbeat',waiting.room_no)).room,waiting);
      assert.deepEqual((await f.call(B,'heartbeat',playing.room_no)).room,playing);
    });

    await t.test('the new theme survives public create, retry, directory, joins, member choice, start and rejoin',async()=>{
      const request=crypto.randomUUID(),setup={boardTheme:'taegeuk',teamMode:'pairs',matchFormat:'best3',animals:[12,14,20,23]};
      const created=(await create(D,4,4,setup,request)).room,id=created.room_no;
      assert.equal(created.setup.boardTheme,'taegeuk');assert.deepEqual(created.setup.animals,setup.animals);
      const retry=(await create(D,4,4,{...setup,boardTheme:'wood'},request)).room;
      assert.deepEqual(retry,created,'a retry cannot replace the original board selection');
      for(const [actor,index] of [[E,5],[F,6],[G,7]]){
        const joined=(await f.call(actor,'join',id,{key:key(index)})).room;
        assert.equal(joined.setup.boardTheme,'taegeuk');
      }
      const selected=(await f.call(F,'preference',id,{key:key(6),animal:21})).room;
      assert.equal(selected.setup.boardTheme,'taegeuk');assert.deepEqual(selected.setup.animals,[12,14,21,23]);
      const card=(await f.call(H,'list')).rooms.find(room=>room.room_no===id);
      assert.equal(card.boardTheme,'taegeuk');assert.equal(card.setup.boardTheme,'taegeuk');
      assert.ok(!JSON.stringify(card).includes(key(4))&&!JSON.stringify(card).includes(D));
      const keys=[4,5,6,7].map(key);
      await assert.rejects(()=>f.call(E,'start',id,{keys}),/not_room_owner/);
      const started=(await f.call(D,'start',id,{keys})).room;
      assert.equal(started.status,'playing');assert.equal(started.setup.boardTheme,'taegeuk');
      assert.equal(started.setup.teamMode,'pairs');assert.equal(started.setup.matchFormat,'best3');
      assert.deepEqual(started.setup.counts,[4,4,4,4]);assert.deepEqual(started.setup.animals,[12,14,21,23]);
      const rejoined=(await f.call(E,'join',id,{key:key(5)})).room;
      assert.deepEqual(rejoined.setup,started.setup);assert.deepEqual(rejoined.players.map(player=>player.key),keys);
      assert.deepEqual((await f.call(D,'heartbeat',id)).room.setup,started.setup);
    });
  }finally{await f.close();}
});
