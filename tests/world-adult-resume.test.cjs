const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
const world = fs.readFileSync(path.join(root, 'world.html'), 'utf8');
const start = world.indexOf('function worldMatgoButton(){');
const end = world.indexOf('var worldMemberEntry=null;', start);
assert.ok(start > 0 && end > start);
const catalogStart = world.indexOf('var _r=');
const catalogEnd = world.indexOf(',Z=360', catalogStart);
const menuStart = world.indexOf('function Df(){');
const menuEnd = world.indexOf('function eo(){', menuStart);
assert.ok(catalogStart > 0 && catalogEnd > catalogStart && menuStart > 0 && menuEnd > menuStart);
const hubMenuStart = world.indexOf('const renderArcadeMenuOriginal=Df;');
const hubMenuEnd = world.indexOf('// Keep the new Agit tab', hubMenuStart);
assert.ok(hubMenuStart > 0 && hubMenuEnd > hubMenuStart);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(test, message, timeout = 2600) {
  const limit = Date.now() + timeout;
  while (!test() && Date.now() < limit) await wait(20);
  assert.ok(test(), message);
}
(async () => {
  const dom = new JSDOM('<div id="ppanel"></div>', {
    url: 'https://fixture.test/world.html', runScripts: 'outside-only', pretendToBeVisual: true
  });
  try {
    const w = dom.window;
    w.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    w.ResizeObserver = class { observe() {} disconnect() {} };
    let hidden = false, callback, identityError = false, authError = false, age = 19, reads = 0;
    Object.defineProperty(w.document, 'hidden', { get: () => hidden });
    w.D = { online: true, user: { id: 'adult' } };
    w.g = { tab: 'place', place: { id: 'arcade', ch: 1 }, bdInvites: 0 };
    w.Pt = { arcade: { chat: true, arcade: true } };
    w.worldPlacePresenceText = () => '지금 1명';
    w.eval(fs.readFileSync(path.join(root, 'games/matgo/matgo-access.js'), 'utf8'));
    const access = w.OjjudaMatgoAccess;
    access.configure({
      auth: {
        getUser: async () => authError ? { error: { name: 'AuthRetryableFetchError', status: 0 } } : { data: { user: w.D.user } },
        onAuthStateChange: cb => { callback = cb; return { data: { subscription: { unsubscribe() {} } } }; }
      },
      rpc: async () => { reads++; return identityError ? { error: { message: 'offline' } } : { data: { age, adult_eligible: age >= 19, locked: true } }; }
    });
    const adultGames = ['matgo','photo_ttang'];
    w.eval(world.slice(start, end));
    w.eval(world.slice(catalogStart, catalogEnd) + ';');
    w.eval(world.slice(menuStart, menuEnd));
    w.eval(world.slice(hubMenuStart, hubMenuEnd));
    w.eval(fs.readFileSync(path.join(root, 'features/home/agit-hub.js'), 'utf8'));
    const panel = w.document.querySelector('#ppanel');
    panel.innerHTML = w.Df() + '<input id="pmsg">';
    const adultIds = [...adultGames, 'drinking'];
    const buttonId = button => button.dataset.act === 'matgo-open' ? 'matgo' : button.dataset.v;
    const headings = host => [...host.querySelectorAll('h2')].map(heading => heading.textContent.trim());
    const adultSection = () => panel.querySelector('[data-arcade-adult]');
    const testIds = ['group','restaurants','festival'];
    assert.deepEqual([...testIds].sort(), Object.entries(w._r).filter(([, game]) => game.test).map(([id]) => id).sort(), 'daily cards remain the complete registered set');
    const assertDailyInHub = host => {
      assert.equal(host.querySelector('[data-arcade-games=test]'), null, 'daily tools no longer appear in Arcade');
      assert.equal(host.querySelector('[data-arcade-test-heading]'), null, 'no orphan daily heading remains');
      assert.equal(host.querySelectorAll('[data-arcade-games=solo] [data-v=archery]').length, 1, 'released archery belongs to solo play');
      assert.equal(host.querySelector('[data-arcade-games=solo] [data-v=archery] .game-test-badge'), null);
      const hub = w.document.createElement('div');hub.innerHTML = w.OjjudaAgitHub.markup({},w._r);
      assert.ok(hub.querySelector('a[href="/doori/"]'), 'Hub keeps the shared outing entrance across access changes');
      for (const id of testIds) {
        assert.equal(host.querySelectorAll(`[data-arcade-games] [data-v="${id}"]`).length, 0, id + ' is not duplicated in Arcade');
      }
      assert.equal(hub.querySelectorAll('[data-act=agit-fan]').length, 1, 'Hub also retains the fanpage link');
    };
    const noAdultMenu = (host = panel) => {
      assert.equal(host.querySelector('[data-arcade-adult]'), null, 'access loss removes the complete adult section');
      assert.deepEqual(headings(host), ['나만의 플레이', '함께하는 플레이'], 'no orphan adult heading remains');
      assert.deepEqual([...host.querySelectorAll('[data-arcade-games]')].map(grid => grid.dataset.arcadeGames), ['solo', 'multi']);
      assert.equal([...host.querySelectorAll('.gbtn')].filter(button => adultIds.includes(buttonId(button))).length, 0, 'restricted games are absent from every category');
      assertDailyInHub(host);
    };
    const completeAdultMenu = () => {
      assert.equal(panel.querySelectorAll('[data-arcade-adult]').length, 1);
      assert.deepEqual(headings(panel), ['나만의 플레이', '함께하는 플레이', '어른들 플레이']);
      assert.deepEqual([...panel.querySelectorAll('[data-arcade-games]')].map(grid => grid.dataset.arcadeGames), ['solo', 'multi', 'adult'], 'restored adult games follow multiplayer');
      assertDailyInHub(panel);
      const section = adultSection();
      assert.equal(section.getAttribute('aria-label'), '어른들 플레이');
      assert.notEqual(w.getComputedStyle(section).display, 'none');
      assert.deepEqual([...section.querySelectorAll('.gbtn')].map(buttonId), adultIds, 'adult games keep their display order');
      for (const id of adultIds) {
        const buttons = [...panel.querySelectorAll('.gbtn')].filter(button => buttonId(button) === id);
        assert.equal(buttons.length, 1, id + ' has exactly one menu entry');
        assert.ok(section.contains(buttons[0]), id + ' belongs only to the adult section');
        assert.match(buttons[0].getAttribute('aria-label'), /성인 회원 전용/);
      }
    };
    assert.deepEqual(['matgo', ...Object.entries(w._r).filter(([, game]) => game.age >= 19).map(([id]) => id)].sort(), [...adultGames].sort(), 'the adult section covers the ranked 19+ game catalog');
    const matgo = () => w.document.querySelector('[data-act="matgo-open"]');
    const photoVisible = () => { const button = panel.querySelector('[data-v="photo_ttang"]'); return !!button && w.getComputedStyle(button).display !== 'none'; };
    noAdultMenu();
    identityError = true; await w.refreshWorldMatgoAccess();
    await until(() => reads > 0, 'the initial age check runs');
    identityError = false; await w.refreshWorldMatgoAccess();
    assert.ok(matgo() && photoVisible());
    assert.equal(matgo().nextElementSibling?.dataset.v,'photo_ttang','photo game refreshes beside Matgo');
    completeAdultMenu();
    // A cached age grant alone cannot render an offline or missing-user entry.
    const adultUser = w.D.user;
    for (const auth of [{ online: false, user: adultUser }, { online: true, user: null }]) {
      Object.assign(w.D, auth);
      const guest = w.document.createElement('div'); guest.innerHTML = w.Df();
      noAdultMenu(guest);
    }
    Object.assign(w.D, { online: true, user: adultUser });
    const draft = w.document.querySelector('#pmsg');
    draft.value = '작성 중인 대화'; draft.focus(); draft.setSelectionRange(2, 4);
    const ordinary = panel.querySelector('[data-arcade-games=solo] [data-v=mines]');
    await w.refreshWorldMatgoAccess();
    completeAdultMenu();

    // A check can fail while the phone is backgrounded. Returning restores the whole section.
    hidden = true;
    w.document.dispatchEvent(new w.Event('visibilitychange'));
    identityError = true;
    await assert.rejects(access.check());
    assert.ok(!matgo() && !photoVisible());
    noAdultMenu();
    identityError = false; hidden = false;
    const beforeResume = reads;
    w.document.dispatchEvent(new w.Event('visibilitychange'));
    w.dispatchEvent(new w.Event('focus'));
    w.dispatchEvent(new w.PageTransitionEvent('pageshow', { persisted: true }));
    await until(() => matgo() && photoVisible(), 'returning restores the adult section without reload');
    assert.equal(reads, beforeResume + 1, 'resume events share one check');
    completeAdultMenu();
    assert.equal(matgo().nextElementSibling?.dataset.v,'photo_ttang','resume preserves the card game order');
    assert.equal(w.document.querySelectorAll('[data-v=poker],[data-v=roulette]').length,0,'retired games stay absent on refresh');
    assert.equal(draft.value, '작성 중인 대화');
    assert.equal(w.document.activeElement, draft);
    assert.equal(draft.selectionStart, 2);
    assert.equal(panel.querySelector('[data-arcade-games=solo] [data-v=mines]'), ordinary);

    // Auth may still be reconnecting when the first resume check runs.
    authError = true;
    w.dispatchEvent(new w.Event('focus'));
    await until(() => !access.visible(), 'temporary auth failure is denied');
    authError = false;
    await until(() => matgo() && photoVisible(), 'transient resume failure retries automatically');

    for (const event of [new w.Event('online'), new w.PageTransitionEvent('pageshow', { persisted: true })]) {
      identityError = true; await assert.rejects(access.check()); identityError = false;
      w.dispatchEvent(event);
      await until(() => matgo() && photoVisible(), 'network and page-cache return restore games');
    }

    age = 18; w.D.user = { id: 'minor' }; callback('SIGNED_IN', { user: w.D.user });
    assert.ok(!matgo() && !photoVisible(), 'account changes immediately hide adult games');
    noAdultMenu();
    w.dispatchEvent(new w.Event('focus'));
    const beforeMinor = reads;
    await until(() => reads > beforeMinor, 'minor is checked');
    await wait(1700);
    assert.equal(reads, beforeMinor + 1, 'underage results are not retried');
    assert.ok(!matgo() && !photoVisible());
    noAdultMenu();
    const minor = w.document.createElement('div'); minor.innerHTML = w.Df();
    noAdultMenu(minor);

    age = 19; w.D.user = { id: 'adult-again' }; callback('SIGNED_IN', { user: w.D.user });
    await w.refreshWorldMatgoAccess();
    completeAdultMenu();
    w.dispatchEvent(new w.Event('focus'));
    w.D.online = false; w.D.user = null; callback('SIGNED_OUT', null);
    const beforeLogout = reads;
    await wait(200);
    assert.equal(reads, beforeLogout, 'queued resume does not check after logout');
    assert.ok(!matgo() && !photoVisible());
    noAdultMenu();
    const beforeGuest = reads;
    await w.refreshWorldMatgoAccess();
    assert.equal(reads, beforeGuest, 'guests never fetch member identity');
    const guest = w.document.createElement('div'); guest.innerHTML = w.Df();
    noAdultMenu(guest);
    w.D.online = true; w.D.user = { id: 'anonymous-guest', is_anonymous: true };
    callback('SIGNED_IN', { user: w.D.user });
    await w.refreshWorldMatgoAccess();
    assert.equal(reads, beforeGuest, 'anonymous guests never fetch member identity');
    noAdultMenu();
    console.log('PASS: actual arcade catalog, one adult section after multiplayer, active 19+ games, guest/minor denial, revoke/reauth, app return, reconnect retry and draft/focus preservation');
  } finally { dom.window.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
