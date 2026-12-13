const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../shared/pwa/push-notifications.js'), 'utf8');
const appsKey = 'ojjuda_push_subscribed_apps_v1';

function setup(fetch) {
  const stored = new Map([
    [appsKey, JSON.stringify({ park: true, agit: true })],
    ['ojjuda_push_device_token_v1', 'test-device'],
    ['ojjuda_push_prompt_dismissed_v2:park', String(Date.now())]
  ]);
  const requests = [];
  let browserUnsubscribeCalls = 0;
  const subscription = {
    endpoint: 'https://push.example.test/subscription',
    async unsubscribe() { browserUnsubscribeCalls += 1; }
  };
  const window = { PushManager: {}, Notification: { permission: 'granted' } };
  const context = {
    window, Notification: window.Notification, location: { pathname: '/park/' },
    navigator: { serviceWorker: { async getRegistration() {
      return { pushManager: { async getSubscription() { return subscription; } } };
    } } },
    localStorage: {
      getItem(key) { return stored.get(key) ?? null; },
      setItem(key, value) { stored.set(key, value); },
      get length() { return stored.size; },
      key(index) { return [...stored.keys()][index]; }
    },
    document: { readyState: 'loading', addEventListener() {}, querySelector() { return null; } },
    async fetch(url, options) {
      const body = JSON.parse(options.body);
      requests.push(body);
      return fetch(body);
    },
    setTimeout, clearTimeout
  };
  vm.runInNewContext(source, context, { filename: 'push-notifications.js' });
  return {
    api: window.OjjudaPush, requests, stored,
    saved: () => JSON.parse(stored.get(appsKey)),
    browserUnsubscribeCalls: () => browserUnsubscribeCalls
  };
}

test('a failed unsubscribe retains the active setting and reports failure for retry', async () => {
  for (const fetch of [
    async () => { throw Error('network unavailable'); },
    async () => ({ ok: false, json: async () => ({ error: 'server unavailable' }) })
  ]) {
    const app = setup(fetch);
    assert.equal(await app.api.isSubscribed(), true);
    await assert.rejects(app.api.disable(), /unavailable/);
    assert.equal(await app.api.isSubscribed(), true);
    assert.deepEqual(app.saved(), { park: true, agit: true });
    assert.equal(app.requests.length, 1);
    assert.equal(app.requests[0].action, 'unsubscribe');
    assert.equal(app.browserUnsubscribeCalls(), 0);
  }
});

test('a confirmed unsubscribe disables only Park, leaving the shared subscription usable', async () => {
  const app = setup(async () => ({ ok: true, json: async () => ({ ok: true }) }));
  assert.equal(await app.api.disable(), true);
  assert.equal(await app.api.isSubscribed(), false);
  assert.deepEqual(app.saved(), { park: true, agit: true }); // legacy data stays untouched
  assert.equal(app.stored.get('ojjuda_push_enabled_v2:park'), '0');
  assert.equal(app.stored.has('ojjuda_push_enabled_v2:agit'), false);
  assert.equal(app.requests[0].app, 'park');
  assert.equal(app.requests[0].device_token, 'test-device');
  assert.equal(app.browserUnsubscribeCalls(), 0);
});
