const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const catalog=JSON.parse(fs.readFileSync(path.join(__dirname,'../features/pajang/assessments/catalog-adult.json'),'utf8'));
const instrument=catalog.find(item=>item.id==='smcl_48');
const roleIds=role=>Array.from({length:24},(_,index)=>role+'_'+String(index+1).padStart(2,'0'));

// Independently read against the publisher's Appendix 1/2 images, printed pages
// 743/744 (PDF pages 9/10). Whitespace between printed lines is one space.
// Keep the original typographical errors: hart, thers and "of suffocated".
// https://link.springer.com/article/10.1007/s10508-016-0789-0
const originalDigests={
  submission:'18e97daac6030272796449802d4579edba0f0c527e83967cf60de48cf9e7964d',
  dominance:'096f99f505c852e660bbd0854314a0d591a23ce605249aea5ea640afe97b6294'
};

test('SMCL preserves all 48 published English pleasure items and the original appendix order',()=>{
  assert.equal(catalog.length,1);
  assert.equal(instrument.version,1);
  assert.equal(instrument.questions.length,48);
  assert.deepEqual(instrument.questions.map(q=>q.id),[...roleIds('submission'),...roleIds('dominance')]);
  for(const role of ['submission','dominance']){
    const questions=instrument.questions.filter(q=>q.id.startsWith(role+'_'));
    const digest=createHash('sha256').update(questions.map(q=>q.original).join('\n')).digest('hex');
    assert.equal(digest,originalDigests[role],role+' must retain the source wording');
    for(const question of questions){
      assert.match(question.text,/[가-힣]/,question.id+' requires the Korean rendering');
      assert.equal(question.required,undefined,'all pleasure items are part of the full scale');
      assert.equal(question.scale,undefined,'no item-specific experience scale is collected');
      assert.doesNotMatch(question.original,/age[ -]?play|underage|\bminor\b|\bchild\b|\binfant\b/i);
    }
  }
});

test('the five pleasure response options keep the numbered middle values and both original endpoints',()=>{
  assert.deepEqual(instrument.scale,{min:0,max:4,labels:['0 · 전혀 없음','1','2','3','4 · 매우 큼']});
  assert.equal(instrument.dimensions.length,2);
  for(const role of ['dominance','submission']){
    const dimension=instrument.dimensions.find(item=>item.id===role);
    assert.equal(dimension.method,'sum');
    assert.deepEqual(dimension.items,roleIds(role).map(id=>({id})));
    assert.equal(dimension.offset,undefined);assert.equal(dimension.multiplier,undefined);
  }
  const scored=instrument.dimensions.flatMap(dimension=>dimension.items.map(item=>item.id));
  assert.equal(new Set(scored).size,48,'each pleasure item is included in one role only');
  assert.deepEqual([...scored].sort(),instrument.questions.map(q=>q.id).sort());
});

test('zero, maximum and mixed response vectors retain the two independent 0–96 role totals',()=>{
  const scores=answers=>Object.fromEntries(instrument.dimensions.map(dimension=>[dimension.id,
    dimension.items.reduce((sum,item)=>sum+answers[item.id],0)]));
  const answers=(submission,dominance)=>Object.fromEntries(instrument.questions.map((q,index)=>[q.id,
    q.id.startsWith('submission_')?submission(index+1):dominance(index-23)]));
  assert.deepEqual(scores(answers(()=>0,()=>0)),{dominance:0,submission:0});
  assert.deepEqual(scores(answers(()=>4,()=>4)),{dominance:96,submission:96});
  assert.deepEqual(scores(answers(()=>0,()=>4)),{dominance:96,submission:0});
  assert.deepEqual(scores(answers(()=>4,()=>0)),{dominance:0,submission:96});
  assert.deepEqual(scores(answers(index=>index%5,index=>index%2?4:0)),{dominance:48,submission:50});
});

test('adult sensitive classification and attribution distinguish the pleasure component from diagnosis and experience',()=>{
  assert.equal(instrument.title,'SM 성향검사');
  assert.equal(instrument.category,'성인 관계 취향');
  assert.equal(instrument.adult,true);assert.equal(instrument.sensitive,true);assert.equal(instrument.clinical,false);
  assert.equal(instrument.sensitiveLabel,'성생활·성인 취향 정보');
  assert.equal(instrument.source.url,'https://link.springer.com/article/10.1007/s10508-016-0789-0');
  assert.equal(instrument.source.licenseUrl,'https://creativecommons.org/licenses/by/4.0/');
  assert.match(instrument.source.license,/CC BY 4\.0/);
  assert.match(instrument.source.name,/Roland Weierstall & Gilda Giebel/);
  assert.match(instrument.source.translationNote,/검증된 한국어 표준화판이 아닙니다/);
  assert.match(instrument.source.translationNote,/경험 여부\(prior experience\) 열은 수집하거나 합산하지 않습니다/);
  assert.match(instrument.instructions,/만 19세 이상 성인끼리 서로 동의한 관계/);
  assert.match(instrument.instructions,/동의했다는 뜻도, 그 행동을 해 보라는 권유도 아니에요/);
});

test('there are no invented type cutoffs and reciprocal matching leaves original role scores unchanged',()=>{
  assert.deepEqual(instrument.interpretation.bands,[]);
  assert.equal(instrument.typology,undefined);
  assert.deepEqual(instrument.matching,{mode:'reciprocal',pairs:[
    {mine:'dominance',peer:'submission'},{mine:'submission',peer:'dominance'}
  ]});
  assert.match(instrument.interpretation.note,/경험 점수나 세부 영역 점수는 계산하지 않아요/);
  assert.match(instrument.interpretation.note,/교차 역할 비교는 오쭈다 소개팅이 따로 계산한 참고 값/);
  assert.match(instrument.interpretation.note,/원척도에서 검증된 궁합은 아니에요/);
});
