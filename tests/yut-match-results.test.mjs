import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {newGame,FINISH} from '../games/yut/rules.mjs';
import {roundOutcome,roundSummary} from '../games/yut/results.mjs';

function finished(side=1){
  const game=newGame(4,12,'easy',4,[],[12,14,20,23],{teamMode:'pairs'});
  game.phase='won';game.team=game.winner=side;
  game.pawns[side]=game.pawns[side].map(()=>[FINISH]);
  return game;
}
function documentFor(t){
  const dom=new JSDOM('<!doctype html><body></body>');
  const oldWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
  const oldDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'window',{value:dom.window,configurable:true});
  Object.defineProperty(globalThis,'document',{value:dom.window.document,configurable:true});
  t.after(()=>{
    if(oldWindow)Object.defineProperty(globalThis,'window',oldWindow);else delete globalThis.window;
    if(oldDocument)Object.defineProperty(globalThis,'document',oldDocument);else delete globalThis.document;
    dom.window.close();
  });
  return dom.window;
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('round outcomes map both partner seats to the winning side while counting all four players',()=>{
  const game=finished(1);
  assert.deepEqual([0,1,2,3].map(seat=>roundOutcome(game,seat).won),[false,true,false,true]);
  assert.deepEqual([0,1,2,3].map(seat=>roundOutcome(game,seat).players),[4,4,4,4]);
  assert.equal(roundOutcome(game,3).side,1);
  for(const seat of [-1,4,1.5,null])assert.equal(roundOutcome(game,seat),null);
  assert.equal(roundOutcome({...game,phase:'move'},1),null);
  assert.equal(roundOutcome({...game,winner:null},1),null);
  const legacy={...newGame(2),phase:'won',winner:0};delete legacy.seatSides;
  assert.equal(roundOutcome(legacy,0).won,true);assert.equal(roundOutcome(legacy,1).players,2);
});

test('a winning partner sends one authenticated result per round, including after revisiting an earlier round',async t=>{
  const w=documentFor(t),calls=[];
  const client={auth:{async getSession(){return {data:{session:{user:{id:'member-a',is_anonymous:false}}}};}},
    rpc(name,args){calls.push({name,args});return {abortSignal:async()=>({data:{ok:true}})};}};
  w.OjjudaGetClient=async()=>client;
  let savedEvents=0;w.addEventListener('ojjuda:game-record-saved',()=>savedEvents++);
  const first=finished(),section=roundSummary(first,3);
  await flush();
  assert.equal(section.querySelectorAll('li').length,2);
  assert.match(section.textContent,/민국 팀 승리 · 월간 기록 저장됨/);
  assert.deepEqual(calls,[{name:'record_yut_result',args:{p_round:first.roundId,p_won:true,p_guest_token:null,p_players:4}}]);
  roundSummary(first,3);await flush();assert.equal(calls.length,1);
  const second=finished();roundSummary(second,3);await flush();assert.equal(calls.length,2);
  roundSummary(first,3);await flush();assert.equal(calls.length,2);assert.equal(savedEvents,2);
});

test('guest partner results use their shared winning side and spectators never submit',async t=>{
  const w=documentFor(t),calls=[];
  w.OjjudaGetClient=async()=>({auth:{async getSession(){return {data:{session:null}};}}});
  w.OjjudaGuestScores={async yut(...args){calls.push(args);return {ok:true};}};
  const game=finished(0),section=roundSummary(game,2);
  await flush();assert.deepEqual(calls,[[game.roundId,true,4]]);assert.match(section.textContent,/대한 팀 승리/);
  const watching=roundSummary(finished(),-1);await flush();
  assert.equal(calls.length,1);assert.equal(watching.querySelector('[role=status]'),null);
});

test('retry cannot record the previous account’s result under a different member',async t=>{
  const w=documentFor(t);let owner='member-a',requests=0;
  w.OjjudaGetClient=async()=>({auth:{async getSession(){return {data:{session:{user:{id:owner}}}};}},
    rpc(){requests++;return {abortSignal:async()=>{throw Error('offline');}};}});
  const section=roundSummary(finished(0),2);
  await flush();const retry=section.querySelector('button');assert.equal(retry.hidden,false);assert.equal(requests,1);
  owner='member-b';await retry.onclick();
  assert.equal(requests,1);assert.match(section.textContent,/이 플레이어의 월간 기록을 저장할 수 없어요/);
  assert.equal(retry.hidden,true);
});

test('admin previews keep all round result writes disabled',async t=>{
  const w=documentFor(t);let called=false;
  w.OjjudaAdminPreview={isEnabled:()=>true};w.OjjudaGetClient=async()=>{called=true;throw Error('unexpected');};
  const section=roundSummary(finished(),3);await flush();
  assert.equal(called,false);assert.equal(section.querySelector('[role=status]').textContent,'');
});
