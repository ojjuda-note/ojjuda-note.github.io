const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const markup = read('park/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
const push = read('shared/pwa/push-notifications.js');
const banner = '#ojjuda-push-banner';
const dismissed = 'ojjuda_push_prompt_dismissed_v2:park';

async function fixture(t) {
  const browser = await chromium.launch({headless:true});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:313,height:696}, isMobile:true, hasTouch:true});
  page.setDefaultTimeout(5000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://fixture.test') return route.abort();
    if (url.pathname === '/park/') return route.fulfill({contentType:'text/html', body:markup});
    if (/^\/[\w/.-]+\.css$/.test(url.pathname) && fs.existsSync(path.join(root, url.pathname))) {
      return route.fulfill({contentType:'text/css', body:read(url.pathname)});
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    window.actions = [];
    window.PushManager = class {};
    window.Notification = {
      permission:'default',
      requestPermission:() => new Promise(resolve => {
        actions.push('ask');
        window.reply = state => {Notification.permission = state; resolve(state);};
      })
    };
    const reg = {pushManager:{getSubscription:async () => ({
      endpoint:'https://example.invalid/push', toJSON:() => ({keys:{}})
    })}};
    Object.defineProperty(navigator, 'serviceWorker', {value:{
      register:async () => reg, ready:Promise.resolve(reg), getRegistration:async () => reg
    }});
    window.fetch = async (_, {body}) => {
      const {action,app} = JSON.parse(body);
      actions.push(action + '/' + app);
      return {ok:!window.fail, json:async () => ({})};
    };
  });
  await page.goto('https://fixture.test/park/');
  return page;
}

async function attachMenu(page) {
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend',
      '<div id="note-notification-dialog"><div class="nn-toolbar-actions"></div></div>');
  });
  await page.waitForSelector('#ojjuda-push-modal-btn', {state:'attached'});
  assert.equal(await page.locator(banner).count(), 0);
}

test('Park prompt fits narrow screens and closing survives refresh and reload for this app only', async t => {
  const page = await fixture(t);
  await page.addScriptTag({content:push});
  const prompt = page.locator(banner);
  for (const width of [313, 320, 360, 412]) {
    await page.setViewportSize({width,height:696});
    const layout = await prompt.evaluate(el => {
      const [text, ok, close] = Array.from(el.children, child => child.getBoundingClientRect());
      const box = el.getBoundingClientRect();
      return {
        inline: el.parentElement.classList.contains('feed-column') && getComputedStyle(el).position !== 'fixed',
        fits: box.left >= 0 && box.right <= innerWidth && el.scrollWidth <= el.clientWidth,
        readable: text.height > 0 && text.height <= 62 && text.bottom <= ok.top,
        targets: ok.height >= 44 && close.height >= 44 && ok.right <= close.left,
        clear: ['.bottomnav','.write-fab'].every(s => {
          const r = document.querySelector(s).getBoundingClientRect();
          // The member write button is now inline above the prompt; verify no overlap in either direction.
          return r.height === 0 || r.bottom <= box.top || r.top >= box.bottom || r.right <= box.left || r.left >= box.right;
        }),
      };
    });
    assert.deepEqual(layout, {inline:true, fits:true, readable:true, targets:true, clear:true}, String(width));
  }
  await prompt.getByText('닫기').tap();
  assert.deepEqual(await page.evaluate(() => actions), []);
  await attachMenu(page);
  await page.reload();
  await page.addScriptTag({content:push});
  assert.equal(await prompt.count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('ojjuda_push_prompt_dismissed_v2:agit')), null);
  await page.evaluate(key => localStorage.setItem(key, Date.now() - 8 * 86400000), dismissed);
  await page.reload();
  await page.addScriptTag({content:push});
  assert.equal(await prompt.count(), 0);
});

test('Accept removes the prompt before permission resolves, including cancellation, denial and offline registration', async t => {
  const page = await fixture(t);
  for (const state of ['default', 'denied', 'offline', 'granted']) {
    await page.reload();
    await page.evaluate(fail => {localStorage.clear(); window.fail = fail;}, state === 'offline');
    await page.addScriptTag({content:push});
    await page.locator(banner).getByText('알림 켜기').tap();
    assert.equal(await page.locator(banner).count(), 0);
    assert.deepEqual(await page.evaluate(() => actions), ['ask']);
    await attachMenu(page);
    await page.evaluate(value => reply(value), state === 'offline' ? 'granted' : state);
    await page.waitForSelector('#ojjuda-push-toast');
    assert.equal(await page.locator(banner).count(), 0);
    assert.equal(await page.evaluate(() => window.OjjudaPush.isSubscribed()), state === 'granted');
    const expected = state === 'granted' ? ['subscribe/park','test/park'] : state === 'offline' ? ['subscribe/park'] : [];
    assert.deepEqual(await page.evaluate(() => actions), ['ask', ...expected]);
  }
});

test('A late menu refresh cannot reopen a closed prompt when saving preferences is blocked', async t => {
  const page = await fixture(t);
  await page.evaluate(() => {Storage.prototype.setItem = () => {throw Error('blocked');};});
  await page.addScriptTag({content:push});
  await page.locator(banner).getByText('닫기').tap();
  await attachMenu(page);
});

test('A replaced notification toolbar gets one working control without repeating a dismissed prompt', async t => {
  const page = await fixture(t);
  await page.addScriptTag({content:push});
  await page.locator(banner).getByText('닫기').tap();
  await attachMenu(page);
  await page.evaluate(() => {
    const toolbar = document.querySelector('.nn-toolbar-actions');
    toolbar.replaceWith(toolbar.cloneNode(false));
  });
  const button = page.locator('.nn-toolbar-actions #ojjuda-push-modal-btn');
  await button.waitFor({state:'attached',timeout:1500});
  assert.equal(await button.count(), 1);
  assert.equal(await button.textContent(), '휴대폰 알림 켜기');
  assert.equal(await page.locator(banner).count(), 0);
  assert.deepEqual(await page.evaluate(() => actions), []);
});

test('Direct member and story pages include the same app-specific push controls', () => {
  for (const folder of ['features/pajang', 'star']) {
    const script = file => read(folder + '/' + file).match(/src="(\/shared\/pwa\/push-notifications\.js\?v=[^"]+)"/g);
    const entry = script('index.html');
    assert.equal(entry.length, 1);
    assert.deepEqual(script(folder === 'star' ? 'stories.html' : 'station.html'), entry);
  }
});

test('The banner and inbox cannot request permission twice during a single choice', async t => {
  const page = await fixture(t);
  await page.addScriptTag({content:push});
  await page.locator(banner).getByText('알림 켜기').tap();
  await attachMenu(page);
  const control = page.locator('#ojjuda-push-modal-btn');
  assert.equal(await control.isDisabled(),true);
  await control.evaluate(button => button.click());
  assert.deepEqual(await page.evaluate(() => actions),['ask']);
  await page.evaluate(() => reply('granted'));
  await page.waitForFunction(() => {
    const button = document.getElementById('ojjuda-push-modal-btn');
    return !button.disabled && button.textContent === '휴대폰 알림 끄기';
  });
  assert.deepEqual(await page.evaluate(() => actions),['ask','subscribe/park','test/park']);
});

test('two Park tabs order delivery changes without holding up Agit', async t => {
  const browser = await chromium.launch({headless:true});
  t.after(() => browser.close());
  const context = await browser.newContext();
  await context.route('**/*', route => route.fulfill({contentType:'text/html',body:'<body></body>'}));
  const writes = [];
  let release;
  const hold = new Promise(resolve => {release=resolve;});
  await context.exposeFunction('writeSetting', async (app,action) => {
    writes.push([app,action]);
    if (app==='park' && action==='subscribe') await hold;
  });
  async function screen(path) {
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto('https://fixture.test/'+path);
    await page.evaluate(() => {
      window.Notification={permission:'granted'};
      window.PushManager=class {};
      const sub={endpoint:'https://example.invalid/shared',toJSON:()=>({keys:{}})};
      const reg={pushManager:{getSubscription:async()=>sub}};
      Object.defineProperty(navigator,'serviceWorker',{value:{
        register:async()=>reg,getRegistration:async()=>reg,ready:Promise.resolve(reg)
      }});
      window.fetch=async (_,options)=>{
        const {app,action}=JSON.parse(options.body);
        await writeSetting(app,action);
        return {ok:true,json:async()=>({ok:true})};
      };
    });
    return page;
  }
  const first=await screen('park/'), second=await screen('park/'), agit=await screen('world.html');
  await first.evaluate(()=>localStorage.setItem('ojjuda_push_enabled_v2:park','1'));
  await first.addScriptTag({content:push});
  await first.waitForFunction(async()=> (await navigator.locks.query()).held.some(l=>l.name.endsWith(':park')));
  await second.addScriptTag({content:push});
  await second.evaluate(()=>{window.off=OjjudaPush.disable();});
  await second.waitForFunction(async()=> (await navigator.locks.query()).pending.filter(l=>l.name.endsWith(':park')).length===2);
  await agit.addScriptTag({content:push});
  await agit.evaluate(()=>{window.on=OjjudaPush.enable({sendTest:false});});
  await agit.waitForFunction(()=>localStorage.getItem('ojjuda_push_enabled_v2:agit')==='1');
  assert.deepEqual(writes,[['park','subscribe'],['agit','subscribe']]);
  release();
  await second.evaluate(()=>window.off);
  await first.waitForFunction(async()=>!(await OjjudaPush.isSubscribed()));
  assert.equal(writes.at(-1)[1],'unsubscribe');
  assert.equal(await agit.evaluate(()=>OjjudaPush.isSubscribed()),true);
});
