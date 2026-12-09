const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const catalog=JSON.parse(fs.readFileSync(path.join(__dirname,'../features/pajang/assessments/catalog-adult-roles.json'),'utf8'));
const instrument=catalog.find(item=>item.id==='pajang_sm_roles_42');
const roles=['dominant','submissive','sadist','masochist','caregiver','little','brat_tamer','brat','rigger','rope_bunny','owner','pet','switch','vanilla'];
const ids=role=>[1,2,3].map(n=>`${role}_${String(n).padStart(2,'0')}`);
const response=value=>Object.fromEntries(instrument.questions.map(q=>[q.id,value]));
const score=answers=>Object.fromEntries(instrument.dimensions.map(d=>[d.id,d.items.reduce((sum,item)=>sum+answers[item.id],0)]));
const totals=value=>Object.fromEntries(roles.map(role=>[role,value]));

test('role exploration has 14 independently scored roles and all 42 original Korean questions',()=>{
  assert.equal(catalog.length,1);
  assert.equal(instrument.version,1);
  assert.deepEqual(instrument.dimensions.map(d=>d.id),roles);
  assert.equal(instrument.questions.length,42);
  assert.equal(new Set(instrument.questions.map(q=>q.id)).size,42);
  assert.equal(new Set(instrument.questions.map(q=>q.text)).size,42);
  const questions=new Map(instrument.questions.map(q=>[q.id,q]));
  assert.deepEqual([...questions.keys()].sort(),roles.flatMap(ids).sort());
  for(const d of instrument.dimensions){
    assert.equal(d.method,'sum');
    assert.deepEqual(d.items,ids(d.id).map(id=>({id})));
    assert.match(d.label,/[가-힣]/);
    assert.match(d.label,/[A-Za-z]/);
    assert.ok(d.lowDescription&&d.highDescription);
    assert.equal(d.offset,undefined);
    assert.equal(d.multiplier,undefined);
    for(const item of d.items){
      const q=questions.get(item.id);
      assert.match(q.text,/[가-힣]/);
      assert.equal(q.required,undefined,'every answer is needed; no imputed role scores');
      assert.equal(q.scale,undefined);
      assert.equal(q.original,undefined,'Korean originals are not represented as imported translations');
    }
  }
  for(let round=0;round<3;round++)assert.deepEqual(
    instrument.questions.slice(round*14,round*14+14).map(q=>q.id),
    roles.map(role=>ids(role)[round]),'each round separates repeated questions about a role');
});

test('zero, middle and maximum answers preserve independent 0–12 raw scores',()=>{
  assert.deepEqual(instrument.scale,{min:0,max:4,labels:['전혀 그렇지 않다','별로 그렇지 않다','어느 쪽도 아니다','대체로 그렇다','매우 그렇다']});
  assert.deepEqual(score(response(0)),totals(0));
  assert.deepEqual(score(response(2)),totals(6));
  assert.deepEqual(score(response(4)),totals(12));
  for(const role of roles){
    const answers=response(0);
    for(const id of ids(role))answers[id]=4;
    assert.deepEqual(score(answers),{...totals(0),[role]:12},`${role} must not imply any other role`);
  }
  const switches=response(0);
  for(const id of [...ids('dominant'),...ids('submissive')])switches[id]=4;
  assert.deepEqual(score(switches),{...totals(0),dominant:12,submissive:12},'switch is explicitly asked, not inferred from two high scores');
  const mixed=response(0);
  [1,2,4].forEach((value,i)=>{mixed[ids('masochist')[i]]=value;});
  assert.deepEqual(score(mixed),{...totals(0),masochist:7},'pain preference is not submission or a fixed category');
});

test('own exploratory content is honestly distinguished from validated instruments and recommendations',()=>{
  assert.equal(instrument.clinical,false);
  assert.equal(instrument.adult,true);
  assert.equal(instrument.sensitive,true);
  assert.equal(instrument.sensitiveLabel,'성생활·성인 취향 정보');
  assert.equal(instrument.recommendationEligible,false);
  assert.equal(instrument.evidence.kind,'exploration');
  assert.equal(instrument.evidence.label,'역할·취향 탐색');
  assert.match(instrument.evidence.note,/자체 설문/);
  assert.match(instrument.evidence.note,/표준화.*검증.*아니/);
  assert.match(instrument.source.name,/자체 작성/);
  assert.match(instrument.source.translationNote,/한국어로 새로 작성/);
  assert.match(instrument.source.translationNote,/임상 진단/);
  assert.doesNotMatch(instrument.source.license,/CC BY|Public domain|공인|인증/);
  assert.equal(instrument.source.url,instrument.source.licenseUrl);
  assert.match(instrument.source.url,/SM_ROLE_EXPLORATION\.md$/);
  assert.deepEqual(instrument.interpretation.bands,[]);
  assert.equal(instrument.typeProfile,undefined);
  assert.equal(instrument.matching,undefined);
  assert.equal(instrument.typology,undefined);
  assert.match(instrument.interpretation.note,/0–12점/);
  assert.match(instrument.interpretation.note,/추천.*사용하지 않/);
  assert.match(instrument.interpretation.note,/백분위.*확률/);
});

test('consenting adults, individual boundaries and stopping remain conditions rather than scored consent',()=>{
  assert.match(instrument.instructions,/서로 동의한 성인/);
  assert.match(instrument.instructions,/언제든 중단/);
  assert.match(instrument.instructions,/실제 거절.*중단 의사/);
  assert.match(instrument.instructions,/답변.*동의를 뜻하지 않/);
  const text=instrument.questions.map(q=>q.text).join('\n');
  assert.doesNotMatch(text,/미성년|어린이|아동|유아|학생|아기|부모|딸|아들|목을 조|질식|의식을 잃|피를|상처를 내/);
  const little=instrument.questions.filter(q=>q.id.startsWith('little_')).map(q=>q.text).join('\n');
  const caregiver=instrument.questions.filter(q=>q.id.startsWith('caregiver_')).map(q=>q.text).join('\n');
  const pet=instrument.questions.filter(q=>q.id.startsWith('pet_')).map(q=>q.text).join('\n');
  assert.match(little,/성인 파트너/);
  assert.match(caregiver,/성인 파트너/);
  assert.match(pet,/성인끼리/);
  assert.match(instrument.dimensions.find(d=>d.id==='little').highDescription,/성인/);
  assert.match(instrument.dimensions.find(d=>d.id==='brat').highDescription,/거절.*중단/);
});
