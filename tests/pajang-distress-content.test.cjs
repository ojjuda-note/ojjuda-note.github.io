const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const [scale]=JSON.parse(fs.readFileSync(path.join(__dirname,'../features/pajang/assessments/catalog-distress.json'),'utf8'));

test('K10 retains the official Korean four-week form and the Australian 1–5 coding',()=>{
  assert.equal(scale.id,'kessler_k10');
  assert.equal(scale.questions.length,10);
  assert.equal(scale.timeframe,'지난 4주 동안');
  assert.deepEqual(scale.scale,{min:1,max:5,labels:['전혀 없음','잠깐 그랬음','가끔 그랬음','대부분 그랬음','항상 그랬음']});
  assert.ok(scale.questions.every(q=>q.text.startsWith('지난 4주 동안 얼마나 자주 ')&&q.required!==false));
  assert.equal(scale.questions[8].text,'지난 4주 동안 얼마나 자주 아무것도 위로가 되지 않을 정도로 슬프다고 느꼈습니까?');
  assert.deepEqual(scale.dimensions[0].items,Array.from({length:10},(_,i)=>({id:'q'+(i+1)})));
  assert.equal(scale.dimensions[0].method,'sum');
  assert.equal(scale.clinical,true);assert.equal(scale.sensitive,true);assert.equal(scale.recommendationEligible,false);
  assert.match(scale.source.licenseUrl,/rckessler\.scholars\.harvard\.edu/);
  assert.match(scale.source.url,/nsw\.gov\.au/);
});

test('K10 reference bands cover exactly 10–50 without importing K6 or zero-based cutoffs',()=>{
  const bands=scale.interpretation.bands;
  assert.deepEqual(bands.map(b=>[b.min,b.max]),[[10,15],[16,21],[22,29],[30,50]]);
  for(let score=10;score<=50;score++)assert.equal(bands.filter(b=>score>=b.min&&score<=b.max).length,1);
  assert.equal(bands.filter(b=>0>=b.min&&0<=b.max).length,0);
  assert.ok(bands.every(b=>b.dimension==='distress'&&b.label.startsWith('보고한 고통')));
  assert.match(scale.evidence.note,/한국인 전체의 진단 기준이나 국내 표준화 결과를 뜻하지/);
  assert.match(scale.interpretation.note,/0–40점/);
  assert.match(scale.interpretation.note,/점수와 관계없이/);
});
