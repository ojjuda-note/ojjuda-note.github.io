const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const {JSDOM} = require('jsdom');
const read = path => readFileSync(join(__dirname, '..', path), 'utf8');
const tour = read('world.html').split('\n').find(line => line.includes('window.OjjudaTourGame.open({'));
const tick = () => new Promise(resolve => setImmediate(resolve));

for (const member of [true, false]) test(`round size reaches the correct RPC for ${member ? 'members' : 'guests'}`, async t => {
  const {window} = new JSDOM('', {url:'https://fixture.test', runScripts:'outside-only'});
  const owner = member ? randomUUID() : null;
  const calls = [];
  const save = (name, args) => {
    calls.push({name, ...args});
    return {ok:true};
  };
  const client = {
    rpc:(name, args) => ({abortSignal:async () => ({data:save(name, args)})}),
    auth:{getSession:async () => ({data:{session:member ? {user:{id:owner}} : null}})}
  };
  window.OJJUDA_CONFIG = {supabaseUrl:'https://fixture.test', supabaseKey:'fixture'};
  window.supabase = {createClient:() => client};
  window.OjjudaGetClient = () => client;
  window.AbortSignal = AbortSignal;
  window.eval(read('shared/games/guest-game-scores.js'));
  t.after(() => window.close());
  const token = member ? null : 'c'.repeat(64);
  if (token) window.localStorage.setItem('ojjuda.guest-ranking.v1',token);

  // Five local teams with different numbers of pieces, including computer seats.
  const {roundSummary} = await import('../games/yut/results.mjs');
  const {newGame} = await import('../games/yut/rules.mjs');
  const state = newGame(5,2,'island',[2,4,2,3,3],[1,2,4]);
  state.winner = 3;
  globalThis.window = window;
  globalThis.document = window.document;
  t.after(() => {delete globalThis.window; delete globalThis.document;});
  roundSummary(state,3);
  roundSummary(state,3);
  await tick();
  assert.deepEqual(calls, [{name:'record_yut_result', p_round:state.roundId, p_won:true, p_guest_token:token, p_players:5}]);

  let onScore;
  window.OjjudaTourGame = {open:options => {onScore = options.onScore;}};
  runInNewContext('(function(){'+tour+'})()', {
    t:'tour', window, D:{online:member,user:{id:owner}}, $:{me:{nick:'테스트'}},
    S:client, options:{}, worldRewardRequest:() => ({owner}), vl:save, CustomEvent:window.CustomEvent
  });
  const id = randomUUID();
  assert.equal((await onScore(false,id,8)).ok,true);
  assert.deepEqual(calls[1],{name:'record_marble_result', p_round:id, p_won:false, p_guest_token:token, p_players:8});
});
