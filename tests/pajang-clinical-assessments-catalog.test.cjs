const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const catalog=JSON.parse(fs.readFileSync(path.join(__dirname,'../features/pajang/assessments/catalog-clinical.json'),'utf8'));
const byId=id=>catalog.find(item=>item.id===id);

test('clinical instruments retain their official item counts, zero-based scales and private classification',()=>{
  for(const [id,count] of [['phq9',9],['gad7',7]]){
    const item=byId(id);
    assert.ok(item,id);
    assert.equal(item.clinical,true);
    assert.equal(item.sensitive,true);
    assert.equal(item.timeframe,'지난 2주 동안');
    assert.equal(item.scale.min,0);
    assert.equal(item.scale.max,3);
    assert.equal(item.scale.labels.length,4);
    assert.equal(item.questions.filter(q=>q.required!==false).length,count);
    assert.deepEqual(item.dimensions[0].items,Array.from({length:count},(_,i)=>({id:'q'+(i+1)})));
    assert.equal(item.dimensions[0].method,'sum');
    assert.match(item.source.url,/DC-TMD-Korean-Assessment-Instruments_2019_10_27\.pdf#page=(50|52)$/);
    assert.match(item.source.licenseUrl,/phqscreeners\.com\/.+instructions\.pdf#page=8$/);
  }
});

test('published PHQ-9 and GAD-7 severity boundaries cover their raw-score range exactly',()=>{
  const expected={phq9:[[0,4],[5,9],[10,14],[15,19],[20,27]],gad7:[[0,4],[5,9],[10,14],[15,21]]};
  for(const [id,ranges] of Object.entries(expected)){
    const item=byId(id),bands=item.interpretation.bands;
    assert.deepEqual(bands.map(({min,max})=>[min,max]),ranges);
    for(let score=0;score<=ranges.at(-1)[1];score++){
      assert.equal(bands.filter(b=>score>=b.min&&score<=b.max).length,1,`${id}: ${score}`);
    }
    assert.ok(bands.every(b=>b.dimension===item.dimensions[0].id));
    assert.match(item.interpretation.note,/진단이 아니에요/);
  }
});

test('life-interference responses are optional and excluded from clinical totals',()=>{
  for(const item of catalog){
    const question=item.questions.find(q=>q.id==='difficulty');
    assert.equal(question.required,false);
    assert.deepEqual(question.scale,{min:0,max:3,labels:['전혀 어렵지 않다.','다소 어렵다.','매우 어렵다.','극히 심하게 어렵다.']});
    assert.ok(item.dimensions.every(d=>d.items.every(q=>q.id!==question.id)));
  }
});

test('PHQ-9 ninth-item support is independent of the total score',()=>{
  const item=byId('phq9');
  assert.deepEqual(item.safety,{questionId:'q9',minValue:1,action:'self_harm_support'});
  assert.ok(item.questions.some(q=>q.id===item.safety.questionId&&q.required!==false));
  assert.ok(item.dimensions[0].items.some(q=>q.id==='q9'));
  assert.equal(byId('gad7').safety,undefined);
});
