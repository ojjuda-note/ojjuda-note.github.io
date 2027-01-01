const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('new meal entries choose a meal by Korean time, saved entries keep their choice',()=>{
  const source=read('features/lifetime/health/dashboard-ui.mjs');
  const fn=vm.runInNewContext(source.match(/function defaultMeal\(tm\)\{[\s\S]*?\n\}/)[0]+';defaultMeal');
  assert.equal(fn('08:00'),'아침');assert.equal(fn('12:00'),'점심');assert.equal(fn('20:35'),'저녁');assert.equal(fn('23:00'),'간식');
  assert.match(source,/v\|\|\(k==='meal'\?defaultMeal\(tm\):o.items\[0\]\)/);
});
test('Lounge room dialog is opaque and the directory stays independent',()=>{
  const css=read('features/home/party-rooms.css'),home=read('app/world/world-group-tab.js');
  assert.match(css,/dialog\.party-sheet\[open\][\s\S]*?background: #fffaf2; color: #352a22; opacity: 1/);
  assert.match(home,/<agit-sky directory>/);
  assert.doesNotMatch(home,/<ojjuda-directory|<ojjuda-app-switcher/);
});
test('Sleep prioritizes verified media and never displays a planned sound duration for pending items',()=>{
  const sleep=read('sleep/app.mjs');
  assert.match(sleep,/ready\.filter\(item=>!picks\.includes\(item\)\),\.\.\.pending/);
  assert.match(sleep,/ready && item.layers/);
  assert.match(sleep,/available \? available\+'개 재생 가능' : '준비 중'/);
  assert.match(read('star/guitar-music.js'),/localStorage.getItem\(preference\) === 'on'/);
});

test('Independent app entry pages have no app switch launcher; common skin is visual only',()=>{
  const paths=['world.html','park/index.html','features/pajang/index.html','features/pajang/station.html','star/index.html','star/sleep.html','lifetime/index.html','lifetime-journal/index.html','focus/index.html','admin/index.html'];
  for(const path of paths){
    const html=read(path);
    assert.doesNotMatch(html,/<ojjuda-app-switcher\b/,path);
    assert.match(html,/\/shared\/brand\/independent-ui\.css\?v=20270101-independent2/,path);
  }
  const lounge=read('features/home/agit-hub.js');
  assert.doesNotMatch(lounge,/<ojjuda-app-switcher\b/);
  assert.doesNotMatch(lounge,/<ojjuda-directory|href="\/star\/"/);
  const health=read('features/lifetime/health/dashboard-ui.mjs');
  assert.doesNotMatch(health,/<ojjuda-app-switcher\b/);
  assert.match(health,/tracked\.slice\(1\)\.filter\(k=>amount\(x,k,day\)!=null\)\.map\(mini\)/);
  assert.match(health,/action\('metric:steps'/,'automatic step status stays visible');
  assert.match(read('shared/brand/independent-ui.css'),/prefers-reduced-motion:reduce/);
});
test('Pending and empty screens keep distinct states and real next actions',()=>{
  const home=read('app/world/world-group-tab.js'),board=read('groups/app.js');
  assert.match(home,/data-group-loading role="status"[\s\S]*?class="oj-skeleton"/);
  assert.match(home,/그룹 다시 불러오기/);
  assert.match(board,/data-action="refresh">다시 불러오기/);
  assert.match(board,/data-action="create"/);
  assert.match(read('note/preview.js'),/!more && !shown && !feedTerm[\s\S]*?write\.dataset\.compose = 'new'/);
  assert.match(read('star/orbit.css'),/\.sky-load:has\(#skyLoadRetry:not\(\[hidden\]\)\) \.sky-load-skeleton\{display:none\}/);
  assert.match(read('features/pajang/member-v3.css'),/#matches \.notice\[role="status"\]/);
  assert.match(read('admin/service-workspace-common.mjs'),/일부 통계를 확인하지 못했어요[\s\S]*?button\('다시 확인',refresh\)/);
  const camera=read('focus/index.html');
  assert.match(camera,/설치까지 세 단계/);
  assert.match(camera,/https:\/\/play\.google\.com\/apps\/testing\/kr\.framenote\.camera\.studio/);
  assert.doesNotMatch(camera,/location\.replace|http-equiv="refresh"/);
});
