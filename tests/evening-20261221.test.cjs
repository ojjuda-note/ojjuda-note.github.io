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
test('Agit modal is opaque and focus is a distinct Korean Play link, not a change to the tester banner',()=>{
  const css=read('features/home/party-home.css'),home=read('features/home/party-home.js');
  assert.match(css,/dialog\.party-sheet\[open\][\s\S]*?background: #fffaf2; color: #352a22; opacity: 1/);
  assert.match(home,/play\.google\.com\/store\/apps\/details\?id=kr\.framenote\.camera\.studio&amp;hl=ko/);
  assert.match(home,/<ojjuda-directory current="agit"/);assert.doesNotMatch(home,/오쭈다 카메라 테스터 신청/);
});
test('Sleep prioritizes verified media and never displays a planned sound duration for pending items',()=>{
  const sleep=read('sleep/app.mjs');
  assert.match(sleep,/ready\.filter\(item=>!picks\.includes\(item\)\),\.\.\.pending/);
  assert.match(sleep,/ready && item.layers/);
  assert.match(sleep,/available \? available\+'개 재생 가능' : '준비 중'/);
  assert.match(read('star/guitar-music.js'),/localStorage.getItem\(preference\) === 'on'/);
});
