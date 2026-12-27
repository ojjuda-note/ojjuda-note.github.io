const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = file => fs.readFileSync(file, 'utf8');
const names = {아지트:'라운지', 공원:'마음', 파장:'소개팅', 수명시계:'건강노트', 별보기:'별밤', 포커스:'카메라'};

test('launch board snapshot and legacy admin labels agree with the public service names', () => {
  const window = {};
  vm.runInNewContext(read('admin/service-display.js'), {window});
  const {copy, label} = window.OjjudaServiceDisplay;
  const board = read('admin/launch-board/index.html');
  const directory = read('shared/brand/app-directory.js');
  for (const [old, current] of Object.entries(names)) {
    const title = '오쭈다 ' + current;
    assert.ok(board.includes('<h3>' + title + '</h3>'));
    assert.ok(directory.includes("'" + title + "'"));
    for (const input of [old, '오쭈다 ' + old, title]) assert.equal(label(input), title);
  }
  assert.equal(copy('포커스·별보기·수명시계·아지트'), '카메라·별밤·건강노트·라운지');
  assert.equal(copy('공원카드게시팀'), '마음카드게시팀');
  assert.equal(copy('수명시계 계산·결과'), '수명시계 계산·결과');
  assert.equal(copy('놀이공원'), '놀이공원');
  assert.equal(copy('kr.ojjuda.park'), 'kr.ojjuda.park');
});

test('outings and games name the lounge while places and feature names stay literal', () => {
  assert.match(read('date/index.html'), /카페·공원·관광명소/);
  assert.match(read('world.html'), /park:\{name:"오쭈다 마음"/);
  assert.match(read('doori/index.html'), /aria-label="오쭈다 라운지로 돌아가기"/);
  assert.match(read('features/doori/explore.js'), /라운지 위치 설정/);
  for (const path of ['features/doori/agit-swipe.js','games/ojjuda-tour/game.json','shared/games/arcade-music.js','agit/guardian/notice-v1.txt']) {
    assert.doesNotMatch(read(path), /아지트/, path);
    assert.match(read(path), /라운지/, path);
  }
  assert.match(read('park/guardian/notice-v1.txt'), /오쭈다 마음 법정대리인/);
  assert.match(read('star/assets/credits.txt'), /오쭈다 별밤/);
  assert.match(read('features/lifetime/health/dashboard-ui.mjs'), /수명시계 보기/);
  assert.doesNotMatch(read('guide.html'), /오쭈다포커스/);
  assert.match(read('guide.html'), /‘오쭈다 카메라’ 앨범/);
});
