const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {fixture,wait}=require('./pajang-today-fixture.cjs');

const directory=path.join(__dirname,'../supabase/migrations');
const migrationName=fs.readdirSync(directory).find(name=>name.endsWith('_pajang_peer_answers.sql'));

test('the peer answer read is one authenticated function that keeps every existing access rule',()=>{
  assert.ok(migrationName,'the migration is created under supabase/migrations with supabase migration new');
  const sql=fs.readFileSync(path.join(directory,migrationName),'utf8');
  assert.match(sql,/create or replace function public\.pajang_peer_answers\(\s*p_peer uuid,/);
  assert.match(sql,/security definer set search_path=''/);
  assert.match(sql,/actor uuid := pajang_private\.balance_actor\(\)/,'the member, adult and participation checks stay in one place');
  assert.match(sql,/pajang_private\.clear_pair\(actor,p_peer\)/,'a blocked pair never opens the peer');
  assert.match(sql,/from pajang_private\.visible_answers a/,'moderated answers stay hidden');
  assert.match(sql,/pajang_private\.answer_is_visible\(a\.day,a\.slot,a\.archived,today,active\.slot,\s*a\.publication_window_days,a\.at\)/);
  assert.match(sql,/\(v\.day,v\.slot\)<=\(today,active\.slot\)/,'a choice from a window that has not opened yet is not read');
  assert.match(sql,/revoke all on function public\.pajang_peer_answers\(uuid,integer,integer\)\s*from public,anon,authenticated,service_role;/);
  assert.match(sql,/grant execute on function public\.pajang_peer_answers\(uuid,integer,integer\) to authenticated;/);
  assert.doesNotMatch(sql,/to anon/);
  assert.doesNotMatch(sql,/grant .* on table/,'it reads existing tables and adds no new one');
});

const rows=[
  {day:'2026-11-30',slot:'pm',kind:'question',question:'오늘의 질문',choices:[],choice:null,reason:'',
    body:'마음이 정리된 뒤에 따로 이야기해요.',at:2},
  {day:'2026-11-30',slot:'am',kind:'balance',question:'마음에 드는 사람이 생겼어요. 먼저 움직이는 쪽은?',
    choices:['내가 먼저 고백한다','상대가 올 때까지 기다린다','티만 내고 상대 반응을 본다'],choice:1,
    reason:'기다리다 놓친 적이 있어서요.',at:1},
];

async function openPeer(f){
  [...f.w.document.querySelectorAll('.station-nav a')].find(node=>node.textContent==='울림').click();
  await wait(()=>f.cards().length===2);
  f.cards()[0].querySelector('.person').click();
  await wait(()=>f.w.document.querySelector('dialog[open]'));
}

function expand(details){
  details.open=true;
  details.dispatchEvent(new details.ownerDocument.defaultView.Event('toggle'));
}

test('a peer profile lists every answer the member may already read, newest first',async t=>{
  const f=await fixture(t,{rpc(name,args){
    if(name!=='pajang_peer_answers')return undefined;
    const offset=args.p_offset??0;
    const items=offset===0?rows:[{...rows[0],day:'2026-11-29',body:'하루 더 생각했어요.'}];
    return {data:{items,total:3,next:offset===0?2:null},error:null};
  }});
  await openPeer(f);
  const section=f.w.document.querySelector('dialog[open] .peer-answers');
  assert.ok(section,'the profile offers the accumulated answers');
  assert.match(section.querySelector('summary').textContent,/지금까지 남긴 답변/);
  assert.match(section.querySelector('summary').textContent,/3/);
  expand(section);
  await wait(()=>section.querySelectorAll('.peer-answer').length===2);
  const first=section.querySelectorAll('.peer-answer')[0];
  assert.match(first.textContent,/2026\.11\.30/);
  assert.match(first.textContent,/오후/);
  assert.match(first.textContent,/오늘의 질문/);
  assert.match(first.textContent,/마음이 정리된 뒤에 따로 이야기해요\./);
  const second=section.querySelectorAll('.peer-answer')[1];
  assert.match(second.textContent,/오전/);
  assert.match(second.textContent,/선택 질문/);
  assert.match(second.textContent,/B\s*상대가 올 때까지 기다린다/);
  assert.match(second.textContent,/기다리다 놓친 적이 있어서요\./);
  const more=section.querySelector('.peer-answers-more');
  assert.ok(more,'the rest of a long history is one tap away');
  assert.match(more.textContent,/답변 1개 더 보기|더 보기/);
  more.click();
  await wait(()=>section.querySelectorAll('.peer-answer').length===3);
  assert.match(section.querySelectorAll('.peer-answer')[2].textContent,/하루 더 생각했어요\./);
  assert.equal(section.querySelector('.peer-answers-more'),null,'the last page removes the button');
});

test('an unreleased read leaves the profile exactly as it was, without a banner',async t=>{
  const f=await fixture(t,{rpc(name){
    if(name!=='pajang_peer_answers')return undefined;
    return {data:null,error:{code:'PGRST202',message:'Could not find the function public.pajang_peer_answers'}};
  }});
  await openPeer(f);
  const dialog=f.w.document.querySelector('dialog[open]');
  await wait(()=>dialog.querySelector('h2'));
  await new Promise(resolve=>setTimeout(resolve,80));
  assert.ok(!dialog.querySelector('.peer-answers'),'no empty section and no retry loop');
  assert.doesNotMatch(dialog.textContent,/답변을 불러오지 못했어요|다시 시도/, 'a missing release is not shown as an error');
  assert.match(dialog.textContent,/은하/,'the profile the member opened still stands');
});

test('the same quiet fallback covers a denied read',async t=>{
  const f=await fixture(t,{rpc(name){
    if(name!=='pajang_peer_answers')return undefined;
    return {data:null,error:{code:'42501',message:'이 프로필은 더 이상 볼 수 없어요.'}};
  }});
  await openPeer(f);
  const dialog=f.w.document.querySelector('dialog[open]');
  await wait(()=>dialog.querySelector('h2'));
  await new Promise(resolve=>setTimeout(resolve,80));
  assert.ok(!dialog.querySelector('.peer-answers'));
  assert.doesNotMatch(dialog.textContent,/답변을 불러오지 못했어요|다시 시도/);
});
