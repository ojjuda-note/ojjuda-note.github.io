const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=file=>JSON.parse(fs.readFileSync(path.join(__dirname,'..',file),'utf8'));
const catalog=read('features/pajang/assessments/catalog-types.json');
const definition=catalog[0];
const id=number=>'typ-'+String(number).padStart(2,'0');

// Fixed English roster: the existing B5 Holding 40-item selection, checked
// against https://ipip.ori.org/AlphabeticalItemList.htm on 2026-12-01.
// Item 31 restores IPIP's original "that", omitted on the B5 web form.
const originals=[
  'Make friends easily.', 'Have a vivid imagination.', "Feel others' emotions.", 'Like order.',
  'Prefer to be alone.', 'Am not interested in abstract ideas.', 'Seldom get emotional.', 'Like to act on a whim.',
  'Love large parties.', 'Like to get lost in thought.', "Suffer from others' sorrows.", 'Do things according to a plan.',
  'Seek quiet.', 'Prefer to stick with things that I know.', 'Tend to dislike soft-hearted people.', 'Often make last-minute plans.',
  'Talk to a lot of different people at parties.', 'Prefer variety to routine.', 'Value cooperation over competition.', 'Love order and regularity.',
  'Avoid crowds.', 'Avoid philosophical discussions.', 'Am not easily affected by my emotions.', 'Leave my belongings around.',
  'Enjoy being part of a group.', 'Enjoy thinking about things.', "Can't stand confrontations.", 'Get chores done right away.',
  'Keep in the background.', 'Am attached to conventional ways.', 'Believe that people should fend for themselves.', 'Postpone decisions.',
  'Feel comfortable around people.', 'Love to daydream.', 'Experience my emotions intensely.', 'Stick to my chosen path.',
  'Am hard to get to know.', 'Am not interested in theoretical discussions.', "Don't understand people who get emotional.", 'Jump into things without thinking.',
];

// The response-choice scores published in the existing test fix these signs.
// High scores point toward E/N/F/J, not toward the first letter of every pair.
const sourceKeys={
  EI:{positive:[1,9,17,25,33],reverse:[5,13,21,29,37]},
  SN:{positive:[2,10,18,26,34],reverse:[6,14,22,30,38]},
  TF:{positive:[3,11,19,27,35],reverse:[7,15,23,31,39]},
  JP:{positive:[4,12,20,28,36],reverse:[8,16,24,32,40]},
};

function rawScores(answers){
  return Object.fromEntries(definition.dimensions.map(dimension=>[dimension.id,
    dimension.items.reduce((sum,item)=>sum+(item.reverse?6-answers[item.id]:answers[item.id]),0)]));
}

test('the 16-type catalog preserves all 40 existing IPIP items and required five-point responses',()=>{
  assert.equal(catalog.length,1);
  assert.equal(definition.id,'ipip_type_40');
  assert.equal(definition.version,1);
  assert.equal(definition.title,'16유형 성격검사');
  assert.equal(definition.clinical,false);
  assert.equal(definition.sensitive,false);
  assert.equal(definition.questions.length,40);
  assert.deepEqual(definition.questions.map(question=>question.id),originals.map((_,index)=>id(index+1)));
  assert.deepEqual(definition.questions.map(question=>question.original),originals);
  assert.equal(new Set(definition.questions.map(question=>question.original)).size,40);
  assert.ok(definition.questions.every(question=>question.required!==false&&question.text.trim()));
  assert.equal(definition.scale.min,1);
  assert.equal(definition.scale.max,5);
  assert.equal(definition.scale.labels.length,5);
  assert.equal(new Set(definition.scale.labels).size,5);
});

test('all four source keys retain five direct and five reversed items with E/N/F/J high directions',()=>{
  assert.deepEqual(definition.dimensions.map(dimension=>dimension.id),['EI','SN','TF','JP']);
  const used=[];
  for(const dimension of definition.dimensions){
    assert.equal(dimension.method,'sum');
    assert.equal(dimension.offset??0,0);
    assert.equal(dimension.multiplier??1,1);
    assert.equal(dimension.items.length,10);
    assert.deepEqual(dimension.items.filter(item=>!item.reverse).map(item=>item.id),sourceKeys[dimension.id].positive.map(id));
    assert.deepEqual(dimension.items.filter(item=>item.reverse).map(item=>item.id),sourceKeys[dimension.id].reverse.map(id));
    assert.ok(dimension.items.every(item=>(item.weight??1)===1));
    assert.ok(dimension.lowDescription&&dimension.highDescription);
    used.push(...dimension.items.map(item=>item.id));
  }
  assert.deepEqual(used.sort(),definition.questions.map(question=>question.id).sort());
  assert.deepEqual(definition.typeProfile,{
    axes:[{dimension:'EI',low:'I',high:'E'},{dimension:'SN',low:'S',high:'N'},
      {dimension:'TF',low:'T',high:'F'},{dimension:'JP',low:'P',high:'J'}],
    midpoint:50,balancedMin:45,balancedMax:55,
  });
});

test('fixed source vectors preserve the 10–50 range and exact midpoint and near-midpoint positions',()=>{
  for(const fill of [1,3,5]){
    const answers=Object.fromEntries(originals.map((_,index)=>[id(index+1),fill]));
    assert.deepEqual(rawScores(answers),{EI:30,SN:30,TF:30,JP:30},'uniform responses must not force a type');
  }
  for(const [positiveValue,reverseValue,expected] of [[5,1,50],[1,5,10]]){
    const answers={};
    for(const key of Object.values(sourceKeys)){
      for(const number of key.positive)answers[id(number)]=positiveValue;
      for(const number of key.reverse)answers[id(number)]=reverseValue;
    }
    assert.deepEqual(rawScores(answers),{EI:expected,SN:expected,TF:expected,JP:expected});
  }
  const boundaryVectors=[
    [{1:1,9:2},27,42.5,false],
    [{1:1},28,45,true],
    [{1:2},29,47.5,true],
    [{},30,50,true],
    [{1:4},31,52.5,true],
    [{1:5},32,55,true],
    [{1:5,9:4},33,57.5,false],
  ];
  for(const [overrides,raw,position,balanced] of boundaryVectors){
    const answers=Object.fromEntries(originals.map((_,index)=>[id(index+1),3]));
    for(const [number,value] of Object.entries(overrides))answers[id(Number(number))]=value;
    assert.equal(rawScores(answers).EI,raw);
    const normalized=100*(rawScores(answers).EI-10)/40;
    assert.equal(normalized,position);
    assert.equal(normalized>=definition.typeProfile.balancedMin&&normalized<=definition.typeProfile.balancedMax,balanced);
  }
});

test('source and translation scope preserve public-domain rights and an explicitly independent type display',()=>{
  assert.equal(definition.source.url,'https://bigfive-test.com/tests/personality-type/about');
  assert.equal(definition.source.licenseUrl,'https://ipip.ori.org/newPermission.htm');
  assert.match(definition.source.license,/Public domain/);
  assert.match(definition.source.translationNote,/8문항.*In-Sue Oh/);
  assert.match(definition.source.translationNote,/32문항.*오쭈다 소개팅 번역/);
  assert.match(definition.source.translationNote,/별도 타당화 검증은 하지 않았/);
  assert.match(definition.interpretation.note,/X로 표시하는 오쭈다 소개팅의 표시 규칙/);
  assert.match(definition.interpretation.note,/정식 MBTI나 검증된 MBTI 변환 검사가 아니/);
  assert.deepEqual(definition.interpretation.bands,[],'type display must not introduce clinical severity bands');
  const published=read('features/pajang/assessments/catalog-personality.json').find(item=>item.id==='ipip_big_five_50');
  for(const number of [2,3,4,17,24,28,29,33]){
    const question=definition.questions.find(item=>item.id===id(number));
    assert.equal(question.text,published.questions.find(item=>item.original===question.original).text);
  }
  assert.match(definition.questions.find(item=>item.id==='typ-06').text,/추상적인 생각/);
});
