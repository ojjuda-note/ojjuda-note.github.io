// node --test tests/home/party-rooms.cjs
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
let browser;
before(async () => {
  browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined});
});
after(async () => { await browser?.close(); });

// Exercise the real directory, polling and native dialog in a browser, with
// an in-memory backend. No request leaves the browser context.
async function screen(t, query = '', guest = false) {
  const page = await browser.newPage({viewport:{width:360,height:780}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  page.setDefaultTimeout(4000);
  await page.route('**/*', route => route.fulfill({contentType:'text/html',body:'<body></body>'}));
  await page.goto('https://fixture.test/world.html?tab=group' + query);
  for (const file of ['arcade/arcade-rooms.js','home/party-rooms.js']) {
    await page.addScriptTag({path:path.resolve(__dirname, '../../features', file)});
  }
  await page.evaluate(guest => {
    window.calls = [];
    window.items = [12, 312].map(room_no => ({
      room_no, kind:'yut', title:'<img onerror=bad> #12', host_name:'나', status:'waiting',
      native:true, players:1, capacity:4, code:'private-code'
    }));
    window.user = guest ? null : 'a';
    window.rooms = OjjudaArcadeRooms.create({
      getUserId:() => user,
      client:{rpc:async (name,args) => {
        calls.push([name,args.p_action]);
        return {data:{ok:true,rooms:items}};
      }},
      onOpen:room => calls.push(['open',room.room_no,document.querySelector('dialog').open]),
      renderModal:html => { document.getElementById('modal-root').innerHTML=html; },
      canOpen:() => true, notify:text => calls.push(['notify',text])
    });
    window.draw = () => {
      document.body.innerHTML = '<button id="lobby">함께 게임하기</button>' +
        OjjudaPartyRooms.panelMarkup({guest:!user}) + '<div id="modal-root"></div>';
      document.querySelector('#lobby').onclick = () => OjjudaPartyRooms.open();
      rooms.sync();
      OjjudaPartyRooms.sync(rooms);
    };
    draw();
  }, guest);
  return page;
}

test('one directory suspends after the first read, resumes on tap, and delegates creation', async t => {
  const page = await screen(t);
  await page.waitForFunction(() => !document.querySelector('[data-arcade-rooms]'));
  assert.equal(await page.locator('dialog').isVisible(), false);
  assert.deepEqual(await page.evaluate(() => calls), [['arcade_room_service','list']]);
  await page.click('#lobby');
  assert.equal(await page.locator('.arcade-room-card:visible').count(), 2);
  assert.equal(await page.locator('.arcade-room-copy img').count(), 0);
  await page.fill('[data-room-search]', '312');
  assert.equal(await page.locator('.arcade-room-card:visible').count(), 1);
  await page.locator('[data-room-search]').blur();
  await page.keyboard.press('Escape');
  await page.click('#lobby');
  await page.click('#party-room-panel [data-arcade-action="create"]');
  assert.equal(await page.locator('dialog').isVisible(), false);
  await page.locator('#arcade-room-form select[name="kind"]').selectOption('yut');
  assert.equal(await page.locator('#arcade-room-form input[name="title"]').inputValue(), '윷놀이 같이 한 판 해요');
});

test('an invite filters to one exact room, never joins until tapped and closes before handoff', async t => {
  const page = await screen(t, '&partyRoom=12');
  await page.waitForSelector('.arcade-room-card:visible');
  assert.equal(await page.locator('.arcade-room-card:visible').count(), 1);
  assert.equal(await page.locator('[data-room-search]').inputValue(), '#12');
  assert.deepEqual(await page.evaluate(() => calls), [['arcade_room_service','list']]);
  await page.click('[data-room="12"]');
  await page.waitForFunction(() => calls.some(call => call[0] === 'open'));
  assert.deepEqual(await page.evaluate(() => calls.find(call => call[0] === 'open')), ['open', 12, false]);
});

test('guest invitation survives explicit login and rejects partial matches', async t => {
  const page = await screen(t, '&partyRoom=31', true);
  assert.equal(await page.locator('.party-room-login').isVisible(), true);
  assert.deepEqual(await page.evaluate(() => calls), []);
  await page.evaluate(() => {
    const login = document.querySelector('.party-room-login');
    login.onclick = event => event.preventDefault();
    login.click();
    user = 'a';
    draw();
  });
  await page.waitForSelector('.arcade-room-card', {state:'attached'});
  assert.equal(await page.locator('.arcade-room-card:visible').count(), 0);
  assert.equal(await page.locator('[data-room-search]').inputValue(), '#31');
  await page.fill('[data-room-search]', '');
  assert.equal(await page.locator('.arcade-room-card:visible').count(), 2);
});

test('a waiting member shares only the public room number; account change clears it', async t => {
  const page = await screen(t, '&ref=private&play_store=1');
  await page.click('#lobby');
  await page.evaluate(async () => {
    items[0].is_member = items[0].is_host = true;
    await rooms.refresh();
    document.querySelector('dialog').close();
    Object.defineProperty(navigator, 'share', {value:async data => { window.shared = data; }});
  });
  await page.click('#lobby');
  assert.equal(await page.locator('[data-party-invite]').count(),1,'one invitation action for the waiting member');
  assert.equal(await page.locator('[data-act=party-invite-group]').count(),1);
  await page.click('[data-party-invite]');
  assert.equal(await page.evaluate(() => shared.url), 'https://fixture.test/world.html?tab=hub&partyRoom=12');
  await page.click('[data-party-current]');
  assert.equal(await page.locator('[data-room-search]').inputValue(), '#12');
  await page.evaluate(() => { items = []; user = 'b'; draw(); });
  assert.equal(await page.locator('[data-party-return]').isVisible(), false);
});

test('ambiguous invites are ignored and a filtered lobby cannot hide my waiting room on return', async t => {
  const page = await screen(t, '&partyRoom=12&partyRoom=312');
  assert.equal(await page.locator('dialog').isVisible(), false);
  await page.click('#lobby');
  await page.evaluate(async () => {
    items[0].is_member = items[0].is_host = true;
    await rooms.refresh();
  });
  await page.click('[data-arcade-action="toggle-available"]');
  assert.equal(await page.locator('.arcade-room-card.mine').count(), 0);
  await page.keyboard.press('Escape');
  await page.click('#lobby');
  await page.waitForSelector('[data-party-invite]');
  await page.evaluate(async () => {
    items[0].status = 'playing';
    await rooms.refresh();
  });
  assert.equal(await page.locator('[data-party-invite]').count(), 0);
  assert.equal(await page.locator('[data-party-current]').isVisible(), true);
});

test('sharing falls back to a selectable public link if the clipboard is unavailable', async t => {
  const page = await screen(t);
  await page.click('#lobby');
  await page.evaluate(async () => {
    items[0].is_member = items[0].is_host = true;
    await rooms.refresh();
    document.querySelector('dialog').close();
    Object.defineProperty(navigator, 'share', {value:undefined});
    Object.defineProperty(navigator, 'clipboard', {value:undefined});
  });
  await page.click('#lobby');
  await page.click('[data-party-invite]');
  const input = page.locator('[data-party-return] input');
  assert.equal(await input.inputValue(), 'https://fixture.test/world.html?tab=hub&partyRoom=12');
  assert.equal(await input.evaluate(node => node.readOnly && node.selectionEnd === node.value.length), true);
});
