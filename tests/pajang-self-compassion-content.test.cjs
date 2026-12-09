const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');

const root=path.resolve(__dirname,'..');
const catalog=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-self-compassion.json'),'utf8'));
const definition=catalog[0];

// Independent keys transcribed from Kristin Neff's current SCS information sheet,
// page 3. These are the original (unreversed) subscale memberships.
const sourceGroups={
  self_kindness:[5,12,19,23,26],
  self_judgment:[1,8,11,16,21],
  common_humanity:[3,7,10,15],
  isolation:[4,13,18,25],
  mindfulness:[9,14,17,22],
  over_identification:[2,6,20,24],
};
const negativeItems=[1,2,4,6,8,11,13,16,18,20,21,24,25];
const answers=value=>Object.fromEntries(Array.from({length:26},(_,i)=>['q'+(i+1),value]));

test('SCS preserves its complete Korean form, source provenance and research limits',()=>{
  assert.equal(catalog.length,1);
  assert.equal(definition.id,'self_compassion_26');
  assert.equal(definition.version,1);
  assert.equal(definition.category,'감정');
  assert.equal(definition.clinical,false);
  assert.equal(definition.sensitive,false);
  assert.equal(definition.recommendationEligible,false);
  assert.equal(definition.evidence.kind,'research');
  assert.match(definition.evidence.note,/대학생.*성인 여성/);
  assert.match(definition.evidence.note,/전체 규준/);
  assert.equal(definition.source.url,'https://self-compassion.org/wp-content/uploads/2018/05/KoreanSCS.pdf');
  assert.equal(definition.source.licenseUrl,'https://self-compassion.org/wp-content/uploads/2021/03/SCS-information.pdf');
  assert.ok(definition.source.validationUrls.includes('https://doi.org/10.17315/kjhp.2008.13.4.012'));
  assert.ok(definition.source.validationUrls.includes('https://self-compassion.org/wp-content/uploads/2016/06/Lee_Lee_2010_Korean.pdf'));
  assert.equal(definition.questions.length,26);
  assert.deepEqual(definition.questions.map(q=>q.id),Array.from({length:26},(_,i)=>'q'+(i+1)));
  assert.equal(new Set(definition.questions.map(q=>q.text)).size,26);
  assert.ok(definition.questions.every(q=>q.required!==false&&!q.scale));
  assert.deepEqual(definition.scale,{min:1,max:5,labels:['전혀 아니다','조금 그렇다','웬만큼 그렇다','자주 그렇다','거의 항상 그렇다']});
  assert.equal(definition.questions[10].text,'나는 내 성격 중에서 마음에 들지 않는 점을 견디거나 참기 어렵다.');
  assert.equal(definition.questions[25].text,'내 성격 중에서 마음에 들지 않는 부분에 대해 이해하고 견디어 내려고 한다.');
  assert.deepEqual(definition.interpretation.bands,[],'No clinical thresholds or invented Korean norms');
  assert.equal(definition.interpretation.sourceUrl,definition.source.licenseUrl);
  assert.equal(definition.matching,undefined);
});

test('six SCS domains retain original direction and only the total reverses negative items',()=>{
  assert.deepEqual(definition.dimensions.map(d=>d.id),['self_compassion',...Object.keys(sourceGroups)]);
  for(const [id,numbers] of Object.entries(sourceGroups)){
    const d=definition.dimensions.find(d=>d.id===id);
    assert.equal(d.method,'mean');
    assert.deepEqual(d.items,numbers.map(n=>({id:'q'+n})));
    assert.ok(d.lowDescription&&d.highDescription);
  }
  const total=definition.dimensions[0];
  assert.equal(total.method,'mean');
  assert.equal(total.offset??0,0);
  assert.equal(total.multiplier??1,1);
  assert.deepEqual(total.items.map(q=>q.id),Array.from({length:26},(_,i)=>'q'+(i+1)));
  assert.deepEqual(total.items.filter(q=>q.reverse).map(q=>Number(q.id.slice(1))),negativeItems);
  const fiveItemGroups=[...sourceGroups.self_kindness,...sourceGroups.self_judgment];
  for(const item of total.items){
    assert.equal(item.weight,fiveItemGroups.includes(Number(item.id.slice(1)))?4:5);
  }
  assert.equal(total.items.reduce((sum,item)=>sum+item.weight,0),120);
});

test('deployed SQL scorer matches hand-checked SCS means and unequal-length-domain vectors',async t=>{
  const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261201110114_pajang_assessments.sql'),'utf8');
  const scoreFunction=migration.match(/create function pajang_assessment_internal\.score\(p_definition jsonb,p_answers jsonb\)[\s\S]*?end; \$\$;/)?.[0];
  assert.ok(scoreFunction,'Exercise the actual PostgreSQL scorer, not a JavaScript copy');
  const db=new PGlite();t.after(()=>db.close());
  await db.exec('create schema pajang_assessment_internal;\n'+scoreFunction);
  const score=async values=>(await db.query('select pajang_assessment_internal.score($1::jsonb,$2::jsonb) as scores',[definition,values])).rows[0].scores;
  const raw=scores=>Object.fromEntries(scores.map(d=>[d.id,d.raw]));
  const allThree=await score(answers(3));
  assert.deepEqual(raw(allThree),{self_compassion:3,self_kindness:3,self_judgment:3,common_humanity:3,isolation:3,mindfulness:3,over_identification:3});
  assert.ok(allThree.every(d=>d.min===1&&d.max===5&&d.position===50));

  const most=answers(5);for(const n of negativeItems)most['q'+n]=1;
  const maximum=await score(most);
  assert.deepEqual(raw(maximum),{self_compassion:5,self_kindness:5,self_judgment:1,common_humanity:5,isolation:1,mindfulness:5,over_identification:1});
  assert.equal(maximum[0].position,100);
  const least=answers(1);for(const n of negativeItems)least['q'+n]=5;
  const minimum=await score(least);
  assert.deepEqual(raw(minimum),{self_compassion:1,self_kindness:1,self_judgment:5,common_humanity:1,isolation:5,mindfulness:1,over_identification:5});
  assert.equal(minimum[0].position,0);

  // Six source means are 5, 1, 2, 4, 3, 2. Reversing only the three
  // negative domain means gives (5+5+2+2+3+4)/6 = 3.5.
  // An incorrect flat mean of all 26 reversed items would be 94/26.
  const mixed=answers(3);
  for(const n of [5,12,19,23,26])mixed['q'+n]=5;
  for(const n of [1,8,11,16,21])mixed['q'+n]=1;
  for(const n of [3,7,10,15,2,6,20,24])mixed['q'+n]=2;
  for(const n of [4,13,18,25])mixed['q'+n]=4;
  assert.deepEqual(raw(await score(mixed)),{self_compassion:3.5,self_kindness:5,self_judgment:1,common_humanity:2,isolation:4,mindfulness:3,over_identification:2});

  // One two-point change contributes 2/5/6 or 2/4/6 to the overall
  // score. Negative items must move the overall score in reverse.
  for(const [question,expected] of [['q5',3.0667],['q3',3.0833],['q1',2.9333],['q4',2.9167]]){
    assert.equal((await score({...answers(3),[question]:5}))[0].raw,expected,question);
  }
  const incomplete=answers(3);delete incomplete.q26;
  await assert.rejects(()=>score(incomplete),/모든 필수 문항/);
  await assert.rejects(()=>score({...answers(3),q1:0}),/응답 범위/);
  await assert.rejects(()=>score({...answers(3),q1:3.5}),/응답 범위/);
});
