const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {build}=require('../features/pajang/node_modules/esbuild');
const root=path.resolve(__dirname,'..');
const read=name=>JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments',name),'utf8'));
const canonical=read('catalog.json');
const copy=read('reading-copy.ko.json');

async function loadReading(data){
  const result=await build({entryPoints:[path.join(root,'features/pajang/src/lib/assessment-reading.ts')],
    bundle:true,write:false,format:'cjs',platform:'node',
    plugins:data?[{name:'reading-fixture',setup(context){
      context.onLoad({filter:/reading-copy\.ko\.json$/},()=>({contents:JSON.stringify(data),loader:'json'}));
    }}]:[]});
  const module={exports:{}};
  new Function('module','exports',result.outputFiles[0].text)(module,module.exports);
  return module.exports;
}
const reading=loadReading();
function freeze(value){
  if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}
  return value;
}
function keysWithin(value,allowed,context){
  assert.ok(value&&typeof value==='object'&&!Array.isArray(value),context);
  assert.ok(Object.keys(value).every(key=>allowed.includes(key)),context+': unexpected field');
}
function checkText(patch,source,context){
  keysWithin(patch,['source','text'],context);assert.equal(patch.source,source,context+': exact source');
  assert.equal(typeof patch.text,'string');assert.ok(patch.text.trim(),context+': nonempty text');
}
function checkScale(patch,scale,context){
  keysWithin(patch,['source','labels'],context);assert.deepEqual(patch.source,scale.labels,context+': exact source');
  assert.equal(patch.labels.length,scale.max-scale.min+1,context+': one label per numeric value');
  assert.ok(patch.labels.every(label=>typeof label==='string'&&label.trim()));
  assert.equal(new Set(patch.labels).size,patch.labels.length,context+': distinct choices');
}

test('reading copy targets exact catalog versions and sources without introducing scoring fields',()=>{
  keysWithin(copy,['revision','tests'],'reading document');assert.ok(typeof copy.revision==='string'&&copy.revision.trim());
  assert.ok(Object.keys(copy.tests).length>0);
  for(const [key,patch] of Object.entries(copy.tests)){
    const definition=canonical.find(item=>`${item.id}@${item.version}`===key);assert.ok(definition,key+': known version');
    keysWithin(patch,['instructions','description','scale','questions'],key);
    for(const field of ['instructions','description'])if(patch[field])checkText(patch[field],definition[field],key+'/'+field);
    if(patch.scale)checkScale(patch.scale,definition.scale,key+'/scale');
    for(const [id,item] of Object.entries(patch.questions??{})){
      const question=definition.questions.find(question=>question.id===id);assert.ok(question,key+'/'+id+': known question');
      keysWithin(item,['source','text','help','scale'],key+'/'+id);assert.equal(item.source,question.text,key+'/'+id+': exact source');
      if(definition.clinical)assert.equal(item.text,undefined,key+'/'+id+': official clinical text is retained');
      for(const field of ['text','help'])if(item[field]!==undefined)assert.ok(typeof item[field]==='string'&&item[field].trim());
      if(item.scale)checkScale(item.scale,question.scale??definition.scale,key+'/'+id+'/scale');
    }
  }
});

test('valid display copy is applied without mutating canonical definitions or numeric answer mappings',async()=>{
  const api=await reading;const definitions=freeze(structuredClone(canonical));const before=JSON.stringify(definitions);
  for(const definition of definitions){
    const patch=copy.tests[`${definition.id}@${definition.version}`];let changed=false;
    const description=patch?.description?.text??definition.description;
    const instructions=patch?.instructions?.text??definition.instructions;
    assert.equal(api.readingDescription(definition),description);assert.equal(api.readingInstructions(definition),instructions);
    changed=description!==definition.description||instructions!==definition.instructions;
    for(const question of definition.questions){
      const item=patch?.questions?.[question.id],scale=question.scale??definition.scale;
      const shared=patch?.scale&&JSON.stringify(patch.scale.source)===JSON.stringify(scale.labels)?patch.scale.labels:undefined;
      const labels=item?.scale?.labels??shared??scale.labels;
      const text=!definition.clinical&&item?.text?item.text:question.text;
      assert.deepEqual(api.readingQuestion(definition,question),{text,...(item?.help?{help:item.help}:{})});
      const actual=api.readingScaleLabels(definition,question);assert.deepEqual(actual,labels);
      assert.deepEqual(actual.map((_,index)=>scale.min+index),scale.labels.map((_,index)=>scale.min+index));
      changed||=text!==question.text||Boolean(item?.help)||JSON.stringify(labels)!==JSON.stringify(scale.labels);
      actual[0]='consumer edit';assert.deepEqual(api.readingScaleLabels(definition,question),labels,'returned arrays cannot alter source or copy');
    }
    assert.equal(api.hasReadingCopy(definition),changed);
  }
  assert.equal(JSON.stringify(definitions),before);
});

test('unknown versions and stale source text or labels fall back to the canonical display',async()=>{
  const definition=canonical.find(item=>!item.clinical),question=definition.questions[0];
  const data={revision:'test',tests:{[`${definition.id}@${definition.version}`]:{
    description:{source:definition.description,text:'Easy description'},
    instructions:{source:definition.instructions??'Absent instructions',text:'Easy instructions'},
    scale:{source:definition.scale.labels,labels:definition.scale.labels.map((_,index)=>'Choice '+index)},
    questions:{[question.id]:{source:question.text,text:'Easy question',help:'Helpful note'}},
  }}};
  const api=await loadReading(data);
  for(const unknown of [{...definition,id:'unknown_test'},{...definition,version:definition.version+1}]){
    assert.deepEqual(api.readingQuestion(unknown,question),{text:question.text});
    assert.deepEqual(api.readingScaleLabels(unknown,question),definition.scale.labels);
    assert.equal(api.readingDescription(unknown),unknown.description);assert.equal(api.readingInstructions(unknown),unknown.instructions);
    assert.equal(api.hasReadingCopy(unknown),false);
  }
  const staleQuestion={...question,text:question.text+' changed'};
  assert.deepEqual(api.readingQuestion(definition,staleQuestion),{text:staleQuestion.text});
  assert.equal(api.readingDescription({...definition,description:'New original'}),'New original');
  assert.equal(api.readingInstructions({...definition,instructions:'New instructions'}),'New instructions');
  const staleScale={...definition,scale:{...definition.scale,labels:definition.scale.labels.map((label,index)=>index?label:label+' changed')}};
  assert.deepEqual(api.readingScaleLabels(staleScale,question),staleScale.scale.labels);
  const changedRange={...definition,scale:{...definition.scale,max:definition.scale.max+1}};
  assert.deepEqual(api.readingScaleLabels(changedRange,question),definition.scale.labels);
});

test('clinical questions retain official text, and optional-item labels keep their own response scale',async()=>{
  const definition=canonical.find(item=>item.id==='phq9');
  const question=definition.questions[0],optional=definition.questions.find(item=>item.required===false);
  assert.ok(optional?.scale);
  const globalLabels=definition.scale.labels.map((_,index)=>'Frequency '+index);
  const localLabels=optional.scale.labels.map((_,index)=>'Difficulty '+index);
  const data={revision:'test',tests:{[`${definition.id}@${definition.version}`]:{
    scale:{source:definition.scale.labels,labels:globalLabels},
    questions:{
      [question.id]:{source:question.text,text:'Must never replace the official question',help:'Supplemental explanation',scale:{source:definition.scale.labels,labels:['Invalid count']}},
      [optional.id]:{source:optional.text,scale:{source:optional.scale.labels,labels:localLabels}},
    },
  }}};
  const api=await loadReading(data);
  assert.deepEqual(api.readingQuestion(definition,question),{text:question.text,help:'Supplemental explanation'});
  assert.deepEqual(api.readingScaleLabels(definition,question),globalLabels,'invalid per-item labels fall back to a valid matching source');
  assert.deepEqual(api.readingScaleLabels(definition,optional),localLabels);
  const staleOptional={...optional,text:optional.text+' changed'};
  assert.deepEqual(api.readingScaleLabels(definition,staleOptional),optional.scale.labels,'frequency labels cannot replace the distinct difficulty scale');
  assert.deepEqual(api.readingQuestion(definition,{...question,text:'Changed official item'}),{text:'Changed official item'});
});
