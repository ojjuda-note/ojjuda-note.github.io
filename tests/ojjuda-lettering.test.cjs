const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file));
test('Service and account pages load the shared display font', () => {
  for (const file of [
    "world.html",
    "park/index.html",
    "features/pajang/index.html",
    "features/pajang/station.html",
    "star/index.html",
    "lifetime/index.html",
    "lifetime-journal/index.html",
    "admin/index.html",
    "doori/index.html",
    "index.html",
    "focus/index.html"
]) {
    assert.match(read(file).toString(), /href="\/shared\/brand\/lettering\.css\?v=[^"]+"/, file);
  }
  assert.match(read('shared/brand/lettering.css').toString(), /ojjuda_round\.ttf\?v=/);
});
test('Focus and web use the same Ojjuda outlines', () => {
  const font = read('shared/brand/ojjuda_round.ttf');
  assert.equal(font.readUInt32BE(0), 0x00010000);
  assert.deepEqual(read('features/focus/app/src/main/res/font/ojjuda_round.ttf'), font);
});
