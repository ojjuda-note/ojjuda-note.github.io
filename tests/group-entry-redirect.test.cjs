const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../groups/index.html'), 'utf8');
const source = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const room = '10000000-0000-4000-8000-000000000001';
const invite = '20000000-0000-4000-8000-000000000002';
const ref = '30000000-0000-4000-8000-000000000003';

function redirect(pathname, frame) {
  const calls = [], link = {};
  const location = { href:'https://ojjuda.test' + pathname, replace:href => calls.push({frame:'self', href}) };
  const window = { location };
  window.top = frame ? {location:{origin:frame === 'foreign' ? 'https://other.test' : 'https://ojjuda.test',
    replace:href => { if (frame === 'blocked') throw Error('Navigation blocked'); calls.push({frame:'top', href}); }}} : window;
  if (frame === 'foreign') Object.defineProperty(window.top, 'location', {get() {throw Error('Cross-origin frame');}});
  vm.runInNewContext(source, {window, location, URL, URLSearchParams, document:{getElementById:() => link}});
  assert.equal(calls.length, 1);
  assert.equal(link.href, calls[0].href, 'manual navigation keeps the same invitation');
  const target = new URL(calls[0].href);
  assert.equal(target.origin, 'https://ojjuda.test');
  assert.equal(target.pathname, '/world.html');
  assert.equal(target.searchParams.get('tab'), 'group');
  return {target, frame:calls[0].frame};
}

test('old group URLs always enter the one Agit group screen', () => {
  for (const route of ['/groups/', '/groups/index.html', '/groups/?standalone=1', '/groups/?unknown=1&tab=park']) {
    const {target} = redirect(route);
    assert.equal(target.href, 'https://ojjuda.test/world.html?tab=group');
  }
  assert.doesNotMatch(html, /<script\b[^>]+src=|rel="stylesheet"|group-main-nav|id="app"/);
});

test('shared rooms, invitations, referral and campaign values survive the redirect', () => {
  const query = new URLSearchParams({standalone:'1', ref, play_store:'1', campaign:'winter-room',
    utm_source:'kakao', utm_medium:'social', utm_campaign:'winter-room', utm_content:'invitation'});
  for (const [kind, id] of [['room', room], ['invite', invite]]) {
    const {target} = redirect('/groups/?' + query + '#' + kind + '=' + id);
    assert.equal(target.hash, '#' + kind + '=' + id);
    for (const [key, value] of query) if (key !== 'standalone') assert.equal(target.searchParams.get(key), value);
  }
  for (const [key, id, hash] of [['group', room, 'room'], ['room', room, 'room'], ['invite', invite, 'invite']]) {
    const {target} = redirect('/groups/?' + key + '=' + id);
    assert.equal(target.searchParams.get(key), id);
    assert.equal(target.hash, '#' + hash + '=' + id);
  }
  assert.equal(redirect('/groups/?group=' + room + '#invite=' + invite).target.hash, '#invite=' + invite);
});

test('invalid or ambiguous identifiers cannot change the destination or become a valid invite', () => {
  const {target} = redirect('/groups/?group=invalid&invite=' + invite + '&invite=' + room + '&ref=bad&play_store=other&next=https://other.test#access_token=secret');
  assert.equal(target.href, 'https://ojjuda.test/world.html?tab=group');
});

test('embedded group pages leave a same-origin shell instead of nesting another shell', () => {
  for (const frame of ['same', 'foreign', 'blocked']) {
    const result = redirect('/groups/?standalone=1&ref=' + ref + '#invite=' + invite, frame);
    assert.equal(result.frame, frame === 'same' ? 'top' : 'self');
    assert.equal(result.target.hash, '#invite=' + invite);
    assert.equal(result.target.searchParams.get('ref'), ref);
    assert.equal(result.target.searchParams.has('standalone'), false);
  }
});
