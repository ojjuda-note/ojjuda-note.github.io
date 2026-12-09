const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');

const root=path.resolve(__dirname,'..');
const migrationDir=path.join(root,'supabase/migrations');
const migrations=fs.readdirSync(migrationDir).filter(name=>name.endsWith('.sql')).sort();

// The deck of past days used to stop at a fortnight. The newest definition of
// the reader decides how far back a member can turn the pages.
const latestPickDays=()=>[...migrations].reverse()
  .map(name=>({name,sql:fs.readFileSync(path.join(migrationDir,name),'utf8')}))
  .find(row=>row.sql.includes('function public.pajang_pick_days('));

test('the day reader reaches the year the answers stay published',()=>{
  const {name,sql}=latestPickDays();
  assert.match(sql,/p_days is null or p_days<1 or p_days>365/,'the newest day reader allows a year: '+name);
  assert.doesNotMatch(sql,/p_days>14/,'the fortnight cap is gone: '+name);
  assert.match(sql,/today-364/,'the floor stays the published year');
  assert.match(sql,/grant execute on function public\.pajang_pick_days\(integer\) to authenticated/,
    'the reader stays member only');
});

test('the harmony screen asks for a week first and reaches further on request',()=>{
  const source=['station-app.tsx','answer-picker.tsx']
    .map(file=>fs.readFileSync(path.join(root,'features/pajang/src/app',file),'utf8')).join('\n');
  assert.match(source,/pajang_pick_days",\{p_days:pickDaysWant\}/,'the deck asks for as many days as it shows');
  assert.match(source,/useState\(8\)/,'the first page is a handful of days');
  assert.match(source,/value\+20/,'each request reaches further back');
  assert.match(source,/Math\.min\(365/,'never past the published year');
  assert.match(source,/지난 질문 더 보기/,'the way back is named on the sheet');
  assert.match(source,/day=\{item\} slot=\{answerView\.slot\} active=\{active\}/,'a past question is read only when it is chosen');
});
