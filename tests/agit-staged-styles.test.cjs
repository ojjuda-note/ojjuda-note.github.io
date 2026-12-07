const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { resolve, join } = require('node:path');
const { createHash } = require('node:crypto');

test('published shell combines adjacent blocking styles in cascade order and keeps asset URLs valid', t => {
  const site = mkdtempSync(join(tmpdir(), 'agit-staged-css-'));
  t.after(() => rmSync(site, {recursive: true, force: true}));
  for (const dir of ['app/world', 'features/one', 'features/two']) mkdirSync(join(site, dir), {recursive: true});
  const link = (file, extra = '') => '<link rel="stylesheet" href="' + file + '?v=1"' + extra + '>';
  const a = '/features/one/base.css', b = '/features/two/entry.css', c = '/features/two/later.css';
  const printed = link(c, ' media="print" onload="this.media=\'all\'"');
  const imported = '/features/two/imported.css';
  const start = [
    link(a), link(b), '<style>.overlay{z-index:2}</style>', printed, link(c),
    '<style>.next{color:red}</style>', link('/features/two/base.css'), link(c),
    '<style>.last{color:green}</style>', link(imported), link(c)
  ];
  writeFileSync(join(site, 'world.html'), [...start, '<script type="module">void 0;</script>'].join('\n'));
  writeFileSync(join(site, imported), '@import "./entry.css"; .later{color:purple}');
  writeFileSync(join(site, a), '.first{color:red;background:url(images/first.svg?v=7#dot)}');
  writeFileSync(join(site, b), '.second{color:blue;background:url(./second.svg)}');
  writeFileSync(join(site, c), '.overlay{color:green}');
  writeFileSync(join(site, 'features/two/base.css'), '.other{width:44px}');
  execFileSync(process.execPath, [resolve(__dirname, '../scripts/build-agit-shell.mjs'), site]);
  const html = readFileSync(join(site, 'world.html'), 'utf8');
  const match = html.match(/<link rel="stylesheet" href="([^"?]+styles-base-[\da-f]{12}\.css)\?v=([\da-f]{16})">/);
  assert.ok(match, 'the merged sheet still blocks first render');
  const css = readFileSync(join(site, match[1]), 'utf8');
  assert.equal(match[2], createHash('sha256').update(css).digest('hex').slice(0, 16));
  assert.ok(css.includes('.first{') && css.indexOf('.first{') < css.indexOf('.second{'));
  assert.ok(css.includes('/features/one/images/first.svg?v=7#dot'));
  assert.ok(css.includes('/features/two/second.svg'));
  const paths = [...html.matchAll(/href="([^"?]+styles-base-[\da-f]{12}\.css)\?v=/g)].map(m => m[1]);
  assert.equal(new Set(paths).size, 2, 'same-named source files have distinct public bundles');
  assert.ok(readFileSync(join(site, paths[1]), 'utf8').includes('.other{'));
  assert.ok(html.includes(['<style>.overlay{z-index:2}</style>', printed, link(c)].join('\n')));
  assert.ok(html.includes([link(imported), link(c)].join('\n')), 'keep authored CSS import order intact');
});
