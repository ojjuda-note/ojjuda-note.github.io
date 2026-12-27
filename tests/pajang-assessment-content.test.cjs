const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=file=>JSON.parse(fs.readFileSync(path.join(__dirname,'..',file),'utf8'));
const personality=read('features/pajang/assessments/catalog-personality.json');
const clinical=read('features/pajang/assessments/catalog-clinical.json');
const catalog=[...personality,...clinical];
const vectors=read('tests/fixtures/pajang-assessment-source-vectors.json');

// These are the signs printed by the original IPIP keys, in their source order.
// They are fixed independently of the application scoring code and catalog.
const sourceKeys={
  ipip_big_five_50:{extraversion:'+++++-----',agreeableness:'++++++----',conscientiousness:'++++++----',emotional_stability:'++--------',intellect_imagination:'+++++++---'},
  ipip_love:{love:'++++++---'},
  ipip_forgiveness:{forgiveness:'+++++++--'},
  ipip_positive_expressivity:{positive_expressivity:'++++++---'},
  ipip_emotion_awareness:{emotion_awareness:'+++++-----'},
  ipip_emotion_decisions:{emotion_decisions:'+++++----'},
};

test('eight imported instruments have complete question-to-score mappings and valid scales',()=>{
  assert.equal(catalog.length,8);
  assert.equal(new Set(catalog.map(t=>t.id)).size,catalog.length);
  assert.equal(personality.reduce((sum,t)=>sum+t.questions.length,0),96);
  assert.equal(catalog.reduce((sum,t)=>sum+t.questions.filter(q=>q.required!==false).length,0),112);
  for(const t of catalog){
    assert.equal(t.version,1,t.id);
    const questions=new Map(t.questions.map(q=>[q.id,q]));
    assert.equal(questions.size,t.questions.length,`${t.id}: duplicate question`);
    for(const q of t.questions){
      assert.ok(q.text.trim());
      const scale=q.scale??t.scale;
      assert.ok(Number.isInteger(scale.min)&&Number.isInteger(scale.max)&&scale.max>scale.min);
      assert.equal(scale.labels.length,scale.max-scale.min+1,`${t.id}/${q.id}: response labels`);
      assert.equal(new Set(scale.labels).size,scale.labels.length);
    }
    const scored=t.dimensions.flatMap(d=>{
      assert.equal(d.method,'sum',`${t.id}/${d.id}: keep published sum scoring`);
      assert.equal(d.offset??0,0);
      assert.equal(d.multiplier??1,1);
      return d.items.map(item=>{
        assert.ok(questions.has(item.id),`${t.id}/${d.id}: unknown question ${item.id}`);
        assert.equal(item.weight??1,1,`${t.id}/${d.id}: unapproved item weight`);
        return item.id;
      });
    });
    assert.equal(new Set(scored).size,scored.length,`${t.id}: repeated scoring`);
    assert.deepEqual([...scored].sort(),t.questions.filter(q=>q.required!==false).map(q=>q.id).sort(),`${t.id}: missing or optional scored item`);
  }
});

test('IPIP item signs match the original published keys, including emotional stability direction',()=>{
  assert.deepEqual(personality.map(t=>t.id).sort(),Object.keys(sourceKeys).sort());
  for(const t of personality){
    assert.equal(t.clinical,false);
    assert.equal(t.sensitive,false);
    assert.deepEqual(t.interpretation.bands,[],`${t.id}: IPIP supplies no universal cutoffs`);
    assert.equal(t.scale.min,1);
    assert.equal(t.scale.max,5);
    for(const d of t.dimensions){
      assert.equal(d.items.map(i=>i.reverse?'-':'+').join(''),sourceKeys[t.id][d.id],`${t.id}/${d.id}: source key changed`);
      assert.ok(d.lowDescription&&d.highDescription,`${t.id}/${d.id}: show both directions`);
    }
    assert.equal(new Set(t.questions.map(q=>q.original)).size,t.questions.length,`${t.id}: repeated source item`);
    assert.ok(t.questions.every(q=>typeof q.original==='string'&&q.original.trim()));
  }
  const b=personality.find(t=>t.id==='ipip_big_five_50');
  const s=b.dimensions.find(d=>d.id==='emotional_stability');
  assert.equal(s.label,'정서적 안정성');
  assert.equal(b.questions.find(q=>q.id===s.items[0].id).original,'Am relaxed most of the time.');
  assert.equal(b.questions.find(q=>q.id===s.items[2].id).original,'Get stressed out easily.');
  assert.equal(s.items[0].reverse,undefined);
  assert.equal(s.items[2].reverse,true);
});

test('published short scales contain all retained items and none of the explicitly omitted items',()=>{
  const love=personality.find(t=>t.id==='ipip_love');
  const forgiveness=personality.find(t=>t.id==='ipip_forgiveness');
  assert.equal(love.questions.length,9);
  assert.equal(forgiveness.questions.length,9);
  assert.ok(!love.questions.some(q=>q.original==='Could never stop loving my family and close friends, no matter what they did.'));
  assert.ok(!forgiveness.questions.some(q=>q.original==='Am unwilling to accept apologies.'));
  assert.ok(love.questions.some(q=>q.original==='Have difficulty accepting love from anyone.'));
  assert.ok(forgiveness.questions.some(q=>q.original==='Do not give anyone a second chance to hurt me.'));
});

test('fixed source score vectors catch wrong reversals, sign loss and optional-item contamination',()=>{
  assert.equal(vectors.length,28);
  for(const v of vectors){
    const t=catalog.find(t=>t.id===v.test);
    assert.ok(t);
    const answers=Object.fromEntries(t.questions.filter(q=>q.required!==false).map(q=>[q.id,v.fill]));
    Object.assign(answers,v.overrides);
    const scores=Object.fromEntries(t.dimensions.map(d=>[d.id,d.items.reduce((sum,item)=>{
      const q=t.questions.find(q=>q.id===item.id),scale=q.scale??t.scale,value=answers[item.id];
      return sum+(item.reverse?scale.min+scale.max-value:value);
    },0)]));
    assert.deepEqual(scores,v.expected,`${v.test}: fill=${v.fill}, overrides=${JSON.stringify(v.overrides??{})}`);
  }
});

test('all IPIP sources preserve commercial permission, raw-score explanations and translation provenance',()=>{
  for(const t of personality){
    assert.equal(new URL(t.source.url).hostname,'ipip.ori.org');
    assert.equal(t.source.licenseUrl,'https://ipip.ori.org/newPermission.htm');
    assert.match(t.source.license,/Public domain/);
    assert.equal(t.interpretation.sourceUrl,'https://ipip.ori.org/newScoringInstructions.htm');
    assert.match(t.interpretation.note,/원점수/);
    assert.match(t.source.translationNote,t.id==='ipip_big_five_50'?/In-Sue Oh/:/오쭈다 소개팅 번역/);
  }
});
