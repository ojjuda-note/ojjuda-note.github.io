const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');

const root=path.resolve(__dirname,'..');
const catalogue=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/content/balance-365.json'),'utf8'));
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261130210000_pajang_balance_365.sql'),'utf8');

test('365 days hold one distinct question each, mixed value balances and psychological games',()=>{
  assert.equal(catalogue.length,365);
  assert.deepEqual(catalogue.map(row=>row.index),Array.from({length:365},(_,i)=>i+1));
  assert.equal(new Set(catalogue.map(row=>row.prompt)).size,365,'no question repeats');
  const kinds=catalogue.reduce((all,row)=>(all[row.kind]=(all[row.kind]??0)+1,all),{});
  assert.deepEqual(Object.keys(kinds).sort(),['가치관','심리']);
  assert.ok(kinds['가치관']>=150&&kinds['심리']>=150,'both kinds carry the year: '+JSON.stringify(kinds));
  // The two kinds alternate so a member never gets the same kind two days running.
  for(let i=1;i<catalogue.length;i++)assert.notEqual(catalogue[i].kind,catalogue[i-1].kind,`day ${i+1}`);
});

test('every question offers 3-4 short, distinct choices that fit the hero',()=>{
  const widths=catalogue.reduce((all,row)=>(all[row.choices.length]=(all[row.choices.length]??0)+1,all),{});
  assert.deepEqual(Object.keys(widths).map(Number).sort(),[3,4],'every question is a 3-4 way balance');
  assert.ok(widths[4]>=20,'some questions carry a fourth, less obvious side: '+JSON.stringify(widths));
  for(const row of catalogue){
    assert.ok(3<=row.choices.length&&row.choices.length<=4,`day ${row.index} choices`);
    assert.equal(new Set(row.choices).size,row.choices.length,`day ${row.index} repeats a choice`);
    assert.ok(row.prompt.length>=8&&row.prompt.length<=70,`day ${row.index} prompt ${row.prompt.length}`);
    for(const choice of row.choices)
      assert.ok(choice.length>=1&&choice.length<=26,`day ${row.index} choice too long: ${choice}`);
    assert.ok(row.category&&row.category.length<=10,`day ${row.index} category`);
  }
});

test('a psychological game explains each choice while a value balance does not',()=>{
  for(const row of catalogue){
    if(row.kind==='심리'){
      assert.ok(Array.isArray(row.notes),`day ${row.index} needs a read per choice`);
      assert.equal(row.notes.length,row.choices.length,`day ${row.index} notes per choice`);
      for(const note of row.notes)assert.ok(note.length>=4&&note.length<=30,`day ${row.index} note: ${note}`);
    }else{
      assert.equal(row.notes,undefined,`day ${row.index} is a balance, not a read`);
    }
  }
  const categories=new Set(catalogue.filter(row=>row.kind==='심리').map(row=>row.category));
  for(const needed of ['연애 심리','갈등 심리','나 자신 심리','이별 심리'])
    assert.ok(categories.has(needed),'psychological games cover '+needed);
});

test('the SQL rotation agrees with the day that the client asks for today',()=>{
  assert.match(migration,/p_day - date '2026-01-01'/);
  assert.match(migration,/% 365/);
  const index=day=>((Date.parse(day+'T00:00:00Z')-Date.parse('2026-01-01T00:00:00Z'))/86400000%365+365)%365+1;
  assert.equal(index('2026-01-01'),1);
  assert.equal(index('2026-11-30'),334);
  assert.equal(index('2026-12-31'),365);
  assert.equal(index('2027-01-01'),1);
  const day334=catalogue.find(row=>row.index===334);
  assert.equal(day334.kind,'심리');
  assert.equal(catalogue.find(row=>row.index===333).kind,'가치관');
});
