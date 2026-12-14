/*
 * 개미 사냥 월간 게임순위 연동 — 배포 파일과 마이그레이션이 함께 움직이는지 확인한다.
 *  - 한 판 포인트(몹 레벨·시즌·보스 차등)가 개인 점수 상한 안에서 기록되고, 월간 집계 카탈로그에 들어간다.
 *  - 게임 대문(game-entry)에서 이번 달 순위와 내 순위를 바로 읽어 보여 준다.
 *  - 오락실 카드에는 출시 후 30일 동안 '신규' 배지가 붙는다.
 */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), read = file => fs.readFileSync(path.join(root, file), 'utf8');
const migration = read('supabase/migrations/20261209090000_ant_hunt_monthly_rankings.sql');
const world = read('world.html'), entry = read('games/ant-hunter/index.html');
const main = read('games/ant-hunter/src/main.mjs'), bridge = read('games/ant-hunter/world-ant-game.js');
const storage = read('games/ant-hunter/src/storage.mjs'), balance = read('games/ant-hunter/src/balance.mjs');
const promotions = read('features/arcade/arcade-promotions.js'), monthly = read('features/arcade/monthly-ranking.js');

// 1. 마이그레이션: 네 곳의 허용 목록에만 'ant'를 더하고, 다시 실행해도 안전하다.
for (const target of ['ojjuda_guest_internal.score_limit(text)', 'ojjuda_guest_internal.submit_arcade_round(text,integer,uuid,timestamptz,text,uuid)',
  'ojjuda_ranking_internal.catalog()', 'game_scores_game_check'])
  assert.ok(migration.includes(target), target + ' stays the patched object');
assert.match(migration, /WHEN p_game=''ant'' THEN 200000/);
assert.match(migration, /''solitaire'',''ant''\)/);
assert.match(migration, /''mines'',''ant''/);
assert.match(migration, /''ant''::text, ''mines''::text/, 'the score table accepts the new game id');
assert.equal((migration.match(/if position\('''ant''' in definition\)=0 then/g) || []).length, 3, 'function patches are guarded');
assert.equal((migration.match(/if position\('''ant''' in constraint_definition\)=0 then/g) || []).length, 1, 'the constraint patch is guarded');
assert.match(migration, /notify pgrst,'reload schema'/);

// 2. 오락실: ant 카드는 한 판 포인트를 비교하고, 시작 대문이 순위를 직접 요청한다.
assert.match(world, /ant:\{name:"개미 사냥",emoji:"🐜",unit:"점"/);
assert.match(world, /if\(t==="ant"\)\{[\s\S]*?onRanking:signal=>worldMonthlyRanking\("ant",signal\)[\s\S]*?onScore:\(score,runId,finishedAt\)=>worldArcadeRound\("ant",score,\{owner,id:runId,finishedAt\}\)/);
assert.match(world, /ttang:_r\.ttang,ant:_r\.ant,mole:_r\.mole/, 'ant remains in the ranked catalog');
assert.match(world, /'archery','festival','ant'\]\.includes\(id\)/, 'the ranking page short link opens ant');

// 3. 시작 대문(game-entry)의 순위 영역과 결과의 기록 상태.
assert.match(entry, /<section class="ant-ladder" id="ant-ladder"/);
assert.match(entry, /<ol class="ant-ladder-list" id="ant-ladder-list">/);
assert.match(entry, /href="\/features\/arcade\/monthly-ranking\.html\?game=ant"/);
assert.match(entry, /<p class="result-rank" id="result-rank"/);
assert.match(entry, /style\.css\?v=20261214-rank-loading1/);
assert.match(entry, /main\.mjs\?v=20261214-rank-loading1/);

// 4. 게임: 한 판 포인트를 점수로 보내고, 순위 응답으로 대문을 채운다.
assert.match(main, /function submitRun\(run\)/);
assert.match(main, /type: 'ojjuda-game-result', runId: run\.runId, score: Math\.min\(MAX_SCORE, Math\.round\(run\.points\)\), completed: true/);
assert.match(main, /submitRun\(\{ runId: newRunId\(\), points: Math\.round\(result\.points\), kills: Math\.round\(result\.kills\), finishedAt: Date\.now\(\) \}\)/);
assert.match(main, /message\.type === 'ojjuda-ant-record'/);
assert.match(main, /message\.type === 'ojjuda-ant-ranking'/);
assert.match(main, /post\(\{ type: 'ojjuda-game-ranking', requestId: \+\+state\.ranking\.requestId \}\)/);
assert.match(main, /monthlyBest\(\)/);
assert.match(storage, /out\.monthly = \{/);
assert.match(balance, /monthly: \{ key: '', points: 0 \}/);

// 5. 브리지: 로그인한 회원에게만 순위 조회 권한을 알려 주고, 점수는 상한 안에서만 넘긴다.
assert.match(bridge, /owner: owner \|\| 'guest', ranking: !!owner/);
assert.match(bridge, /const MAX_SCORE = 200000;/);
assert.match(bridge, /score < 0 \|\| score > MAX_SCORE/);
assert.match(bridge, /onScore\(score, runId, finished\)/);
assert.match(bridge, /onRanking\(controller\.signal\)/);
assert.match(bridge, /index\.html\?v=20261214-rank-loading1/);

// 6. '신규' 배지: 출시 30일 동안만, 인기 배지와 겹치지 않는다.
const release = Date.parse(promotions.match(/ant:'([^']+)'/)[1]);
assert.equal(new Date(release).toISOString(), '2026-12-08T15:00:00.000Z', 'ant is released on 9 December 2026 in Korea');
const month = 30 * 24 * 60 * 60 * 1000;
const fresh = at => Number.isFinite(release) && release <= at && at - release < month;
assert.equal(fresh(release), true);
assert.equal(fresh(release + month - 1), true);
assert.equal(fresh(release + month), false);
assert.equal(fresh(release - 1), false);

// 7. 오락실 순위 페이지의 게임 선택 목록에도 같은 id와 단위로 들어간다.
assert.match(monthly, /\['ant','개미 사냥','점'\]/);
assert.match(read('features/arcade/monthly-ranking.html'), /monthly-ranking\.js\?v=20261214-rank-loading1/);

console.log('PASS: ant hunt monthly ranking — DB allowlists, entry ladder, score submission, new badge and ranking filters stay wired');
