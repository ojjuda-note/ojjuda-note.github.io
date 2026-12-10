const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const directory = path.join(__dirname, '../features/pajang');
const read = file => fs.readFileSync(path.join(directory, file), 'utf8');

const page = read('index.html');
const landing = read('public-landing.mjs');
const migrationFile = fs.readdirSync(path.join(__dirname, '../supabase/migrations'))
  .find(name => name.endsWith('_pajang_public_question.sql'));
const migration = fs.readFileSync(path.join(__dirname, '../supabase/migrations', migrationFile), 'utf8');

test('the public entrance shows today\'s question and a taste before any member code runs', () => {
  assert.match(page, /<template id="pajang-public-invitation">/);
  assert.match(page, /data-pajang-question-list/);
  assert.match(page, /data-pajang-taste-panel/);
  assert.match(page, /data-pajang-taste="now"/);
  assert.match(page, /<h1 class="pajang-entry-title" id="pajang-entry-title">마음이 닿는<br><span>오늘의 한마디\.<\/span><\/h1>/);
  // The hero must not repeat the account links: the footer keeps the one canonical pair.
  assert.equal((page.match(/class="ojjuda-guest-account-signup"/g) || []).length, 1);
  assert.equal((page.match(/class="ojjuda-guest-account-login"/g) || []).length, 1);
  assert.match(page, /data-pajang-signup/);
});

test('the landing reads the published question with the public key and writes nothing', () => {
  assert.doesNotMatch(landing, /themeFor|questions\.mjs/, 'a missing publication must not recycle bundled sample questions');
  assert.match(landing, /db\.rpc\('pajang_public_question'\)/);
  assert.match(landing, /새 질문을 준비하고 있어요/);
  // A guest preview must not store answers, ask for a location or post anything.
  assert.doesNotMatch(landing, /localStorage|sessionStorage|indexedDB|navigator\.geolocation|sendBeacon/);
  assert.doesNotMatch(landing, /\bfetch\(/);
  assert.match(landing, /pajangNotice/, 'an access notice keeps the preview out of the way');
});

test('the public question endpoint exposes only the published prompt and samples', () => {
  assert.ok(migrationFile, 'a migration publishes the guest question');
  assert.match(migration, /create or replace function public\.pajang_public_question\(\)/);
  assert.match(migration, /grant execute on function public\.pajang_public_question\(\) to anon, authenticated/);
  assert.match(migration, /pajang_private\.question_for_window\(today, this_slot\)/);
  assert.match(migration, /pajang_private\.question_for_window\(today, 'am'\)/);
  // A question that has not opened yet must not ride along.
  assert.match(migration, /if this_slot = 'pm' then/);
  assert.doesNotMatch(migration, /question_for_window\(today, 'pm'\)/);
  // Nothing personal may leave the private schema through this entry point.
  assert.doesNotMatch(migration, /pajang_private\.(people|answers|messages|locations|signals|character_ownership)/);
  assert.doesNotMatch(migration, /\binsert\b|\bupdate\b|\bdelete\b/i);
});

test('both Pajang pages load the same entry styles version', () => {
  const styles = /href="(\.\/entry-design\.css\?v=\d{8}-[a-z0-9-]+)"/;
  assert.equal(read('station.html').match(styles)?.[1], page.match(styles)?.[1]);
});
