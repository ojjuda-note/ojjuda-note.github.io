const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const source = name => fs.readFileSync(path.join(root, name), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

test('Agit child session opens the scoped home from deep links and skips tracking on the home and notices', () => {
  const config = source('config.js');
  function enter(pathname, role) {
    const redirects = [], appended = [];
    const location = { pathname, hostname:'ojjuda.kr', replace: url => redirects.push(url) };
    vm.runInNewContext(config, {
      URL, location, window:{}, localStorage:{ getItem:() => JSON.stringify({user:{role}}) },
      document:{ createElement:() => ({}), head:{append: s => appended.push(s)} }
    });
    return { redirects, appended };
  }
  for (const location of ['/world.html', '/doori/', '/date/', '/games/certified-restaurants/', '/park/', '/features/pajang/']) {
    assert.deepEqual(enter(location, 'agit_junior').redirects, ['/agit/junior/']);
    assert.deepEqual(enter(location, 'authenticated').redirects, []);
  }
  for (const location of ['/agit/junior/', '/agit/guardian/', '/terms.html', '/privacy.html']) {
    const result = enter(location, 'agit_junior');
    assert.deepEqual(result.redirects, []); assert.deepEqual(result.appended, []);
  }
});

test('junior reads existing all-ages group summaries, blocks a group and reports safely', async () => {
  const dom = new JSDOM(source('agit/junior/index.html'), { runScripts:'outside-only', url:'https://ojjuda.kr/agit/junior/' });
  try {
    const w = dom.window, d = w.document, calls = [];
    const junior = { id:'fixture-child',role:'agit_junior' };
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    w.OjjudaGetClient = async () => ({
      auth:{getSession:async () => ({data:{session:{user:junior}}}), getUser:async () => ({data:{user:junior}})},
      rpc:async (name, args) => {
        calls.push([name, args]);
        return {data:name === 'agit_junior_group_directory' ? [
          {id:'a',name:'그림 모임',description:'우리 모임 소개'}, {id:'b',name:'<img src=x>',description:'소개 두 번째'}
        ] : null};
      }
    });
    w.eval(source('agit/junior/page.js')); await settle();
    assert.equal(d.querySelectorAll('#groups li').length, 2);
    assert.equal(d.querySelector('#groups img'), null, 'group names render as text only');
    d.querySelector('#groups li button').click(); await settle();
    assert.equal(d.querySelectorAll('#groups li').length, 1);
    d.querySelector('#groups li button:last-child').click();
    const report = d.getElementById('report');
    report.returnValue = 'report'; d.getElementById('reason').value = 'personal_info';
    report.dispatchEvent(new w.Event('close')); await settle();
    assert.deepEqual(calls.map(([name]) => name), [
      'agit_junior_group_directory','agit_junior_hide_group','agit_junior_report_group'
    ]);
    assert.equal(calls[1][1].p_group_id, 'a'); assert.equal(calls[2][1].p_reason, 'personal_info');
    assert.equal(d.querySelectorAll('#groups li').length, 0);
    assert.match(d.getElementById('status').textContent, /신고했어요/);
    assert.equal(d.querySelector('textarea,input[type=text]'), null);
    assert.equal(d.querySelector('a[href*="pajang"],a[href*="park"],a[href*="doori"]'), null);
    d.getElementById('upgrade').click(); await settle();
    assert.equal(calls.length, 3, 'upgrade requires affirmative consent');
  } finally { dom.window.close(); }
});
