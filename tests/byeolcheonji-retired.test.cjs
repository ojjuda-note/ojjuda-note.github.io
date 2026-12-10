'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('retired vacancy alerts are not offered in the Arcade or guide', () => {
  const world = read('world.html');
  assert.doesNotMatch(world, /byeolcheonji|별천지 빈방/);
  assert.doesNotMatch(read('guide.html'), /별천지 빈방/);

  const appVersion = world.match(/var Go="([^"]+)"/)?.[1];
  assert.equal(appVersion, JSON.parse(read('version.json')).version);
});

test('the retired vacancy page is removed from the site', () => {
  assert.equal(fs.existsSync(path.join(root, 'byeolcheonji')), false);
  assert.doesNotMatch(read('shared/navigation/short-links.json'), /byeolcheonji/);
});
