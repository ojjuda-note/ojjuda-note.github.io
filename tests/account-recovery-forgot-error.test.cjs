const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const html = fs.readFileSync(process.env.OJJUDA_WORLD_AUTH_SOURCE || path.join(__dirname, '../world.html'), 'utf8');
function section(start, end) {
  const first = html.indexOf(start), last = html.indexOf(end, first);
  assert.ok(first >= 0 && last > first, start + ' is available');
  return html.slice(first, last);
}
// The real forgot-password handler runs here. `import.meta` exists only inside the
// page's module script, so the site-URL probe is swapped for an inline object and
// every other line (validation, request, error branch, success screen) stays real.
const source = section('async function Ub(', 'async function Yb(')
  .replace('(import.meta.env||{})', '({ env: undefined })');
// The page's own message mapper stays real so a rate-limit notice is compared with
// the wording the product already ships.
const mapper = section('function zr(', 'function xc(');

function fixture({ response = { error: null }, reject, email = 'member@example.test' } = {}) {
  const screens = [], notices = [], remembered = [], requests = [];
  const button = { disabled: false }, errorLine = { textContent: '' };
  const context = vm.createContext({
    Promise, String, Number, Error, RegExp, Object, console,
    location: { origin: 'https://ojjuda.test', pathname: '/world.html', search: '', hash: '' },
    window: {},
    document: {
      getElementById: id => (id === 'a-submit' ? button : id === 'a-err' ? errorLine : null)
    },
    S: {
      auth: {
        resetPasswordForEmail: async (address, options) => {
          requests.push({ address, options });
          if (reject) throw reject.value;
          return response;
        }
      }
    },
    // Stand-ins for the page helpers the handler calls: the error line and submit
    // button are what the visitor actually sees, so the fixture keeps their effects.
    ge(message) { notices.push(message); errorLine.textContent = message; button.disabled = false; },
    xc(address) { remembered.push(address); },
    nr(mode) { screens.push(mode); }
  });
  vm.runInContext(mapper, context);
  const handler = vm.runInContext('(' + source + ')', context);
  const form = { querySelector: selector => ({ value: selector === '#f-email' ? email : '' }) };
  return { button, errorLine, screens, notices, remembered, requests, run: () => handler(form) };
}

test('a successful request still shows the safe sent screen with the reset link address', async () => {
  const app = fixture();
  await app.run();
  assert.deepEqual(app.screens, ['sent-reset']);
  assert.deepEqual(app.remembered, ['member@example.test']);
  assert.deepEqual(app.notices, []);
  assert.equal(app.requests.length, 1);
  assert.equal(app.requests[0].address, 'member@example.test');
  assert.equal(app.requests[0].options.redirectTo, 'https://ojjuda.test/world.html?reset=1');
});

test('rate limiting keeps its own retryable notice instead of claiming the link was sent', async () => {
  const app = fixture({ response: { error: { message: 'Email rate limit exceeded', status: 429 } } });
  await app.run();
  assert.deepEqual(app.screens, []);
  assert.deepEqual(app.notices, ['요청이 너무 많아요. 잠시 뒤에 다시 시도해 주세요.']);
  assert.equal(app.button.disabled, false, 'the submit button must be retryable');
  assert.equal(app.errorLine.textContent, app.notices[0]);
});

test('network, server, address and unknown failures show a retryable notice without a false success', async () => {
  const cases = [
    [{ message: 'Failed to fetch' }, /서버에 연결하지 못했어요/],
    [{ message: 'NetworkError when attempting to fetch resource.' }, /서버에 연결하지 못했어요/],
    [{ message: 'Internal Server Error', status: 500 }, /서버가 잠시 응답하지 않아요/],
    [{ message: 'Service Unavailable', status: 503 }, /서버가 잠시 응답하지 않아요/],
    [{ message: 'Error sending recovery email', status: 400 }, /링크를 보내지 못했어요/],
    [{ message: 'Email link is invalid or has expired', status: 403 }, /링크를 보내지 못했어요/],
    [{ message: 'redirect_to is not allowed', status: 400 }, /링크를 보내지 못했어요/]
  ];
  for (const [error, expected] of cases) {
    const app = fixture({ response: { error } });
    await app.run();
    assert.deepEqual(app.screens, [], `${error.message} must not reach the sent screen`);
    assert.equal(app.notices.length, 1, `${error.message} must show one notice`);
    assert.match(app.notices[0], expected);
    assert.equal(app.button.disabled, false, `${error.message} must leave the form usable`);
    assert.equal(app.errorLine.textContent, app.notices[0]);
  }
});

test('an error never reveals whether the address is registered', async () => {
  for (const message of ['User not found', 'Email not confirmed', 'User already registered', 'Signups not allowed for this instance']) {
    const app = fixture({ response: { error: { message, status: 400 } } });
    await app.run();
    assert.deepEqual(app.screens, []);
    assert.deepEqual(app.notices, ['링크를 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.']);
    assert.doesNotMatch(app.notices[0], /가입|없는|존재|registered|not found|confirmed/i);
  }
});

test('a thrown request neither reports success nor leaves the submit button locked', async () => {
  for (const value of [new TypeError('Failed to fetch'), new Error('aborted'), 'network down', null]) {
    const app = fixture({ reject: { value } });
    await app.run();
    assert.deepEqual(app.screens, []);
    assert.equal(app.notices.length, 1);
    assert.match(app.notices[0], /서버에 연결하지 못했어요|링크를 보내지 못했어요|서버가 잠시/);
    assert.equal(app.button.disabled, false);
  }
});

test('an invalid address is rejected before any request is made', async () => {
  const app = fixture({ email: 'not-an-address' });
  await app.run();
  assert.deepEqual(app.screens, []);
  assert.deepEqual(app.notices, ['이메일 주소를 확인해 주세요.']);
  assert.deepEqual(app.requests, []);
  assert.equal(app.button.disabled, false);
});
