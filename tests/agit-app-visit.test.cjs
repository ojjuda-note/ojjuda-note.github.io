const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const hub = require('../features/home/agit-hub.js');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const script = 'features/home/app-visit.js';
const day = '2026-12-04';

test('other pages never exchange visits or publication receipts with Lounge',()=>{
  for(const page of ['doori','park','features/pajang','lifetime','lifetime-journal','star','tester']) {
    assert.ok(!read(page+'/index.html').includes(script), page);
  }
  // Older HTML can still fetch this script. No session or storage access.
  vm.runInNewContext(read(script), {});
  assert.doesNotMatch(read('world.html'),/ojjuda:agit-(app-visit|park-card):|syncAgitParkMission|onCardPublished:/);
  assert.doesNotMatch(read('park/integration.js'),/ojjuda:agit-park-card:|ojjuda:park-card-published/);
  assert.match(read('world.html'),/markAgitPageVisit\('apps'\)/);
});

test('the visit mission names its destination and opens the outing tab with one tap',()=>{
  assert.match(hub.markup({}, {}, day),/class="agit-quest-name">나들이</);
  const src=read('world.html');
  const tabs=[];
  const context={sr:{tab:action=>tabs.push(action.tab)},isAgitMember:()=>true,
    window:{OjjudaAgitHub:{visitTarget:()=>hub.visitTarget(day)}}};
  vm.runInNewContext(src.slice(src.indexOf("sr['agit-visit']=function"),src.indexOf('function openAgitPuzzle(')),context);
  context.sr['agit-visit']();
  assert.deepEqual(tabs,['together']);
});
