const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const guide = read('guide.html');
const terms = read('terms.html');
const rankings = read('features/arcade/monthly-ranking.js');
const rankingPage = read('features/arcade/monthly-ranking.html');
const world = read('world.html');
const version = JSON.parse(read('version.json')).version;

const sections = ['start', 'games', 'together', 'rankings', 'park', 'zu',
  'settings', 'account', 'discover', 'fortune', 'fanpages', 'pajang', 'focus', 'faq'];
for (const id of sections) {
  assert.match(guide, new RegExp('href="#' + id + '"'), id + ' menu link');
  assert.match(guide, new RegExp('<section id="' + id + '"'), id + ' section');
}

const focus = guide.match(/<section id="focus"[\s\S]*?<\/section>/)[0];
for (const link of ['/assets/guide/focus-settings.webp', '/features/focus/privacy.html']) {
  assert.ok(focus.includes('href="' + link + '"') && fs.existsSync(path.join(root, link)), link);
}
const duration = /최대\s*(\d+)일/;
const pajang = guide.match(/<section id="pajang"[\s\S]*?<\/section>/)[0];
assert.equal(pajang.match(duration)[1], read('features/pajang/src/app/station-app.tsx').match(duration)[1],
  'public guide matches the answer visibility period shown when answering');

const cards = [...guide.matchAll(/<details class="game-card" id="([^"]+)" data-game>/g)];
assert.equal(cards.length, 24, 'all 24 current game guides, including One Card and drinking games');
assert.equal(new Set(cards.map(match => match[1])).size, cards.length, 'unique game guide IDs');
for (const id of ['game-chacha', 'game-solitaire', 'game-archery', 'game-sacheonseong', 'game-onecard', 'game-bang', 'game-yut', 'game-drinking']) {
  assert.ok(cards.some(match => match[1] === id), id + ' help is present');
}
for (const id of ['game-poker','game-roulette']) assert.ok(!cards.some(match => match[1] === id));
for (const match of guide.matchAll(/<summary><img src="(\/assets\/design\/games\/[^"]+)"/g)) {
  const assetPath = new URL(match[1], 'https://ojjuda.test').pathname;
  assert.ok(fs.existsSync(path.join(root, assetPath)), match[1] + ' icon exists');
}

assert.match(rankingPage, /monthly-ranking\.js\?v=[^"\s]+/, 'canonical ranking JS remains cache-versioned');
assert.match(rankingPage, /monthly-ranking\.css\?v=[^"\s]+/, 'canonical ranking CSS remains cache-versioned');
assert.ok(world.includes('Go="' + version + '";'), 'world and portal version agree');

for (const link of ['/world.html?tab=group', '/world.html?game=festival',
  '/world.html?game=restaurants', '/?auth=signup&amp;next=world']) {
  assert.ok(guide.includes('href="' + link + '"'), link + ' is in guide');
}
assert.match(terms, /그룹의 글·일정·댓글·사진·동영상/, 'terms cover group content');
assert.match(terms, /행사·맛집 안내/, 'terms cover event and restaurant guide');
assert.match(terms, /datetime="2026-11-20"/, 'planned policy effective date is unchanged');

async function verifyGuestSignup(){
 for(const user of [null,{id:'anonymous-fixture',is_anonymous:true}]){
  const dom=new JSDOM(rankingPage,{url:'https://ojjuda.test/features/arcade/monthly-ranking.html',runScripts:'outside-only'});
  try{
   const w=dom.window;let reads=0;
   w.OJJUDA_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseKey:'fixture'};
   w.supabase={createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session:user?{user}:null}})},rpc(){reads++;throw Error('guest ranking read');}})};
   w.eval(rankings);await new Promise(setImmediate);
   const signup=w.document.querySelector('#ranking-status a[href="/?auth=signup&next=world"]');
   assert.ok(signup,'guest canonical rankings show direct signup');
   assert.equal(signup.textContent,'회원가입','signup link is named');
   assert.equal(w.document.querySelector('#ranking-status a[href="/?auth=login&next=world"]').textContent,'로그인');
   assert.equal(reads,0,'signup invitation does not expose member rankings');
  }finally{dom.window.close();}
 }
 console.log('PASS: 24 game guides, account and discovery links, guest signup CTA, cache/version sync and current policy scope');
}
verifyGuestSignup().catch(error=>{console.error(error);process.exitCode=1;});
