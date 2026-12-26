const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {JSDOM,VirtualConsole}=require('jsdom');
const esbuild=require('../features/pajang/node_modules/esbuild');
const root=path.resolve(__dirname,'..');
const definitions=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog.json'),'utf8'));
const typeDefinitions=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-types.json'),'utf8'));
const adultDefinitions=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-adult.json'),'utf8'));
const roleDefinitions=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-adult-roles.json'),'utf8'));
const distressDefinitions=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-distress.json'),'utf8'));
const researchDefinitions=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-self-compassion.json'),'utf8'));
const readingCopy=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/reading-copy.ko.json'),'utf8'));
const bundle=esbuild.buildSync({stdin:{contents:`
  import React from 'react';import {createRoot} from 'react-dom/client';
  import {AssessmentHub,PeerAssessments} from './src/app/assessments';
  import {MatchPeopleFeed} from './src/app/match';
  const root=createRoot(document.getElementById('test'));
  window.renderAssessment=(mode,props)=>root.render(React.createElement(mode==='peer'?PeerAssessments:mode==='matches'?MatchPeopleFeed:AssessmentHub,props));
  `,resolveDir:path.join(root,'features/pajang'),loader:'tsx'},bundle:true,write:false,platform:'browser',jsx:'automatic'}).outputFiles[0].text;

async function fixture(t,{catalog=definitions,failSave=false,reader=null}={}){
  const messages=[];const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>messages.push(error.message));
  const dom=new JSDOM('<!doctype html><div id="test"></div>',{url:'https://ojjuda.test/features/pajang/station.html',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole});
  const w=dom.window;t.after(()=>{dom.window.close();assert.deepEqual(messages,[]);});
  const state={catalog:structuredClone(catalog).map(item=>({...item,enabled:true})),results:[],intro:null};
  const calls=[],station={me:{id:'member-a'},day:'2026-12-01',remaining:3,authenticated:true};
  let failures=failSave?1:0;
  const scoresFor=(definition,answers)=>definition.dimensions.map(d=>{
    const raw=d.items.reduce((sum,item)=>sum+(item.reverse?definition.scale.min+definition.scale.max-answers[item.id]:answers[item.id]),0);
    const min=d.items.length*definition.scale.min,max=d.items.length*definition.scale.max;
    return {id:d.id,label:d.label,raw,min,max,position:100*(raw-min)/(max-min)};
  });
  w.OjjudaGetClient=async()=>({rpc:async(name,args)=>{
    calls.push({name,args:structuredClone(args)});
    if(reader){const data=await reader(name,args);if(data!==undefined)return {data};}
    if(name==='pajang_assessments')return {data:structuredClone(state)};
    if(name==='pajang_assessment_save'){
      if(failures-->0)return {error:{message:'저장 연결을 다시 확인해 주세요.'}};
      const def=state.catalog.find(x=>x.id===args.p_test);const old=state.results.find(x=>x.testId===args.p_test);
      const result={testId:def.id,version:1,revision:(old?.revision??0)+1,answers:args.p_answers,scores:scoresFor(def,args.p_answers),shared:false,sharedUntil:null,createdAt:'2026-12-01T05:00:00Z',updatedAt:'2026-12-01T05:00:00Z'};
      state.results=state.results.filter(x=>x.testId!==def.id).concat(result);return {data:structuredClone(result)};
    }
    if(name==='pajang_assessment_share'){
      const result=state.results.find(x=>x.testId===args.p_test);assert.equal(args.p_revision,result.revision);result.revision++;result.shared=args.p_share;result.sharedUntil=args.p_share?'2027-12-01T05:00:00Z':null;
      if(result.matchingRevision!=null){result.matchingEnabled=false;result.matchingUntil=null;}
      return {data:structuredClone(result)};
    }
    if(name==='pajang_assessment_matching'){
      const result=state.results.find(x=>x.testId===args.p_test),definition=state.catalog.find(x=>x.id===args.p_test);
      assert.equal(args.p_person,station.me.id);assert.equal(args.p_revision,result.revision);assert.equal(args.p_version,result.version);
      assert.equal(args.p_matching_revision,result.matchingRevision??0);assert.equal(args.p_consent,args.p_enabled);
      result.matchingRevision=(result.matchingRevision??0)+1;result.matchingEnabled=args.p_enabled;
      const origin=definition.clinical?Date.parse(result.updatedAt):Date.parse('2026-12-10T01:00:00Z');
      result.matchingUntil=args.p_enabled?new Date(origin+definition.compatibility.validDays*86400000).toISOString():null;
      return {data:structuredClone(result)};
    }
    if(name==='pajang_assessment_delete'){state.results=state.results.filter(x=>x.testId!==args.p_test);return {data:{deleted:true}};}
    if(name==='pajang_assessment_matches')return {data:{items:[],total:0,next:null}};
    throw Error('Unexpected RPC '+name);
  }});
  w.eval(bundle);
  const props={station,active:true,revision:0,onToast:()=>{},onChanged:()=>{},onMatches:()=>{}};
  const render=(mode='hub',extra={})=>w.renderAssessment(mode,{...props,...extra});
  const byText=(text,selector='button')=>[...w.document.querySelectorAll(selector)].find(x=>x.textContent.trim()===text);
  async function until(check){for(let i=0;i<150;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,5));}assert.fail('Condition not reached: '+check+'\n'+w.document.body.textContent);}
  const click=async(text)=>{await until(()=>byText(text));byText(text).click();await new Promise(resolve=>setTimeout(resolve,0));};
  const finishQuestions=async(testId,values={})=>{
    const def=catalog.find(x=>x.id===testId);
    for(let index=0;index<def.questions.length;index++){
      const q=def.questions[index];await until(()=>w.document.querySelector(`input[name="assessment-${q.id}"]`));
      if(q.required!==false||values[q.id]!=null){const scale=q.scale??def.scale;const value=values[q.id]??scale.min;const input=w.document.querySelector(`input[type=radio][value="${value}"]`);input.click();await new Promise(resolve=>setTimeout(resolve,0));}
      if(index<def.questions.length-1)await click(q.required===false&&values[q.id]==null?'건너뛰기':'다음');
    }
    await click('결과 저장하고 보기');
  };
  return {w,state,calls,station,render,byText,until,click,finishQuestions};
}

function questionViewport(f,{top,height=80,visual=null}={}){
  const w=f.w,doc=w.document,position={top,height},scrolls=[];
  const rectangle=(top,height)=>({top,bottom:top+height,left:0,right:390,width:390,height,x:0,y:top,toJSON(){}});
  const mast=doc.createElement('header'),footer=doc.createElement('nav');
  mast.className='pajang-mast';footer.className='station-nav';doc.body.prepend(mast);doc.body.append(footer);
  mast.getBoundingClientRect=()=>rectangle(0,64);footer.getBoundingClientRect=()=>rectangle(710,90);
  Object.defineProperty(w,'innerHeight',{configurable:true,value:800});
  if(visual)Object.defineProperty(w,'visualViewport',{configurable:true,value:visual});
  const original=w.HTMLElement.prototype.getBoundingClientRect;
  w.HTMLElement.prototype.getBoundingClientRect=function(){return this.id==='assessment-question-title'?rectangle(position.top,position.height):this.classList.contains('assessment-category-controls')?rectangle(130,40):original.call(this);};
  w.scrollBy=options=>{scrolls.push(structuredClone(options));position.top-=options.top;};
  const settled=()=>new Promise(resolve=>w.requestAnimationFrame(()=>w.requestAnimationFrame(resolve)));
  return {position,scrolls,settled};
}

test('legacy assessment categories preserve their grouping with sensitive flags taking priority',async t=>{
  const legacyIds=new Set(['ipip_type_40','ipip_big_five_50','ipip_love','ipip_forgiveness','ipip_positive_expressivity','ipip_emotion_awareness','ipip_emotion_decisions','smcl_48','phq9','gad7']);
  const catalog=definitions.filter(item=>legacyIds.has(item.id)).map(item=>item.adult||item.clinical?{...item,category:'관계'}:item);
  const f=await fixture(t,{catalog});const original=structuredClone(f.state.catalog);f.render();
  const titles=()=>[...f.w.document.querySelectorAll('.assessment-card h3')].map(node=>node.textContent);
  await f.until(()=>titles().length===2);
  const groups=[['성격',['ipip_type_40','ipip_big_five_50']],['관계',['ipip_love','ipip_forgiveness']],
    ['감정',['ipip_positive_expressivity','ipip_emotion_awareness','ipip_emotion_decisions']],['성인 취향',['smcl_48']],['마음 건강',['phq9','gad7']],['내 결과',[]]];
  assert.deepEqual([...f.w.document.querySelectorAll('.assessment-categories button')].map(node=>node.textContent.replace(/ \d+$/,'')),groups.map(([label])=>label));
  for(const [label,ids] of groups){
    await f.click(label==='내 결과'?'내 결과 0':label);
    assert.deepEqual(titles(),ids.map(id=>definitions.find(item=>item.id===id).title),label+' contains only its own tests');
    assert.equal(f.w.document.querySelector('.assessment-categories [aria-pressed=true]').textContent.replace(/ \d+$/,''),label);
  }
  assert.deepEqual(f.state.catalog,original);assert.deepEqual(f.state.results,[]);
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].name,'pajang_assessments','changing categories does not write or reload private results');
});

test('question transitions reveal covered headings and leave visible questions and answer input still',async t=>{
  const def=definitions.find(x=>x.id==='ipip_love');const f=await fixture(t,{catalog:[def]});
  const view=questionViewport(f,{top:24});f.render();await f.click('관계');await f.click('검사하기');await view.settled();
  assert.equal(view.scrolls.length,0,'opening an introduction does not move the document');
  await f.click('검사 시작');await view.settled();
  assert.equal(view.scrolls.length,1);assert.ok(view.position.top>=64,'the first question clears the sticky header');
  assert.equal(f.w.document.activeElement,f.w.document.querySelector('#assessment-question-title'));
  const input=f.w.document.querySelector('.assessment-options input[value="5"]');input.focus();input.click();await view.settled();
  assert.equal(input.checked,true);assert.equal(f.w.document.activeElement,input);assert.equal(view.scrolls.length,1,'answering does not recenter the question');
  Object.assign(view.position,{top:150,height:90});await f.click('다음');await view.settled();
  assert.ok(f.w.document.querySelector(`input[name="assessment-${def.questions[1].id}"]`));
  assert.equal(view.scrolls.length,1,'an entirely visible next heading does not move');
  Object.assign(view.position,{top:665,height:90});await f.click('이전');await view.settled();
  assert.equal(view.scrolls.length,2);assert.ok(view.position.top>=64&&view.position.top+view.position.height<=710,'the previous heading clears the bottom navigation');
  assert.equal(f.w.document.querySelector('.assessment-options input[value="5"]').checked,true,'scroll correction preserves the answer');
  assert.ok(view.scrolls.every(move=>move.behavior==='instant'&&move.left===0),'correction never forces smooth motion or horizontal movement');
});

test('question visibility respects a smaller visual viewport and keeps an oversized heading at its beginning',async t=>{
  const def=definitions.find(x=>x.id==='ipip_love');const f=await fixture(t,{catalog:[def]});
  const view=questionViewport(f,{top:450,height:100,visual:{offsetTop:100,height:400}});
  f.render();await f.click('관계');await f.click('검사하기');await f.click('검사 시작');await view.settled();
  assert.equal(view.scrolls.length,1);assert.ok(view.position.top>=100&&view.position.top+view.position.height<=500,'the heading fits the visible area rather than the layout viewport');
  f.w.document.querySelector('.assessment-options input').click();await view.settled();
  Object.assign(view.position,{top:100,height:600});await f.click('다음');await view.settled();
  assert.equal(view.scrolls.length,1,'a heading taller than the viewport keeps its readable beginning in place');
  Object.assign(view.position,{top:40,height:600});await f.click('이전');await view.settled();
  assert.equal(view.scrolls.length,2);assert.equal(view.position.top,100,'an oversized heading is restored from its beginning, not its hidden last line');
});

test('clinical flow requires explicit consent, preserves optional source item, and shows q9 support without exposing sharing',async t=>{
  const f=await fixture(t,{catalog:definitions.filter(x=>x.id==='phq9')});f.render();await f.click('마음 건강');await f.click('검사하기');
  assert.equal(f.byText('검사 시작').disabled,true);
  f.w.document.querySelector('input[type=checkbox]').click();await f.until(()=>!f.byText('검사 시작').disabled);await f.click('검사 시작');
  const original=definitions.find(x=>x.id==='phq9');
  assert.equal(f.w.document.querySelector('#assessment-question-title').textContent,original.questions[0].text);
  assert.match(f.w.document.querySelector('#assessment-question-help').textContent,/재미나 관심이 거의 느껴지지/);
  assert.equal(f.w.document.querySelector('.assessment-options').getAttribute('aria-describedby'),'assessment-question-help');
  assert.deepEqual([...f.w.document.querySelectorAll('.assessment-options input')].map(input=>input.value),['0','1','2','3']);
  assert.deepEqual([...f.w.document.querySelectorAll('.assessment-options label span')].map(span=>span.textContent),['전혀 없었다','며칠 있었다','절반 이상의 날에 있었다','거의 매일 있었다']);
  await f.finishQuestions('phq9',{q9:1});await f.until(()=>f.byText('다시 검사'));
  const call=f.calls.find(x=>x.name==='pajang_assessment_save');assert.equal(call.args.p_sensitive_consent,true);assert.equal(call.args.p_person,'member-a');
  assert.equal(Object.keys(call.args.p_answers).length,9);assert.equal(call.args.p_answers.q9,1);assert.equal(f.state.results[0].scores[0].raw,1);
  assert.ok(f.w.document.querySelector('a[href="tel:+82109?oai_link_source=model_response_hotline"]'));
  assert.equal(f.byText('공개하고 추천받기'),undefined);assert.match(f.w.document.body.textContent,/본인만 볼 수/);
});

test('plain-language questions and answer labels keep the exact numeric save payload and source version',async t=>{
  const def=definitions.find(x=>x.id==='ipip_love');
  const f=await fixture(t,{catalog:[def]});const originalCatalog=structuredClone(f.state.catalog[0]);
  f.render();await f.click('관계');await f.click('검사하기');await f.click('검사 시작');
  const plainQuestion=readingCopy.tests[`${def.id}@${def.version}`].questions[def.questions[0].id].text;
  assert.notEqual(plainQuestion,def.questions[0].text,'plain-language copy differs from the catalog wording');
  assert.equal(f.w.document.querySelector('#assessment-question-title').textContent,plainQuestion);
  assert.equal(f.w.document.querySelector('#assessment-question-help'),null);
  assert.deepEqual([...f.w.document.querySelectorAll('.assessment-options label span')].map(span=>span.textContent),
    ['전혀 그렇지 않다','대체로 그렇지 않다','어느 쪽도 아니다','대체로 그렇다','매우 그렇다']);
  assert.deepEqual([...f.w.document.querySelectorAll('.assessment-options input')].map(input=>input.value),['1','2','3','4','5']);
  const values=Object.fromEntries(def.questions.map((q,index)=>[q.id,index%2?1:5]));
  await f.finishQuestions(def.id,values);await f.until(()=>f.byText('공개하고 추천받기'));
  const saved=f.calls.find(call=>call.name==='pajang_assessment_save');
  assert.equal(saved.args.p_version,def.version);assert.deepEqual(saved.args.p_answers,values);
  assert.deepEqual(f.state.catalog[0],originalCatalog,'display copy never rewrites the catalog used by the scorer');
  assert.deepEqual(structuredClone(f.state.results[0].answers),values);
});

test('personality results save privately, publish only after consent, revoke on retest, and delete from the result list',async t=>{
  const def=definitions.find(x=>x.id==='ipip_love');const f=await fixture(t,{catalog:[def]});f.render();await f.click('관계');await f.click('검사하기');await f.click('검사 시작');
  await f.finishQuestions(def.id,Object.fromEntries(def.questions.map(q=>[q.id,3])));await f.until(()=>f.byText('공개하고 추천받기'));
  assert.equal(f.state.results[0].shared,false);await f.click('공개하고 추천받기');assert.equal(f.byText('공개하기').disabled,true);
  f.w.document.querySelector('input[type=checkbox]').click();await f.until(()=>!f.byText('공개하기').disabled);await f.click('공개하기');await f.until(()=>f.byText('비공개로 바꾸기'));
  const published=f.calls.find(x=>x.name==='pajang_assessment_share');assert.equal(published.args.p_sensitive_consent,true);assert.equal(published.args.p_version,1);assert.equal(published.args.p_person,'member-a');
  await f.click('다시 검사');await f.click('검사 시작');await f.finishQuestions(def.id);await f.until(()=>f.byText('공개하고 추천받기'));assert.equal(f.state.results[0].shared,false);
  await f.click('결과 삭제');assert.equal(f.state.results.length,1);await f.click('삭제하기');await f.until(()=>f.byText('검사하기'));assert.equal(f.state.results.length,0);
});

test('failed saves retain answers for a real retry and never show a false saved result',async t=>{
  const def=definitions.find(x=>x.id==='ipip_love');const f=await fixture(t,{catalog:[def],failSave:true});f.render();await f.click('관계');await f.click('검사하기');await f.click('검사 시작');await f.finishQuestions(def.id);
  await f.until(()=>f.w.document.querySelector('[role=alert]'));assert.equal(f.state.results.length,0);assert.equal(f.byText('다시 검사'),undefined);
  await f.click('결과 저장하고 보기');await f.until(()=>f.byText('다시 검사'));assert.equal(f.calls.filter(x=>x.name==='pajang_assessment_save').length,2);
  assert.deepEqual(f.calls.filter(x=>x.name==='pajang_assessment_save').map(x=>x.args.p_answers)[0],f.calls.filter(x=>x.name==='pajang_assessment_save').map(x=>x.args.p_answers)[1]);
});

test('an exit confirmation pauses questionnaire controls and preserves answers until continue or discard',async t=>{
  const def=definitions.find(x=>x.id==='ipip_love');const f=await fixture(t,{catalog:[def]});
  f.render();await f.click('관계');await f.click('검사하기');await f.click('검사 시작');
  f.w.document.querySelector('.assessment-options input[value="3"]').click();await f.click('다음');
  const selected=f.w.document.querySelector('.assessment-options input[value="4"]');selected.click();
  await f.click('그만하기');
  assert.equal(f.w.document.querySelector('.assessment-options').disabled,true);
  assert.equal(f.byText('이전').disabled,true);assert.equal(f.byText('다음').disabled,true);
  f.w.document.querySelector('.assessment-options input[value="1"]').click();
  f.byText('이전').click();f.byText('다음').click();await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(selected.checked,true);assert.ok(f.w.document.querySelector(`input[name="assessment-${def.questions[1].id}"]`));
  await f.click('계속하기');assert.equal(f.w.document.querySelector('.assessment-options').disabled,false);
  assert.equal(selected.checked,true);await f.click('이전');
  assert.equal(f.w.document.querySelector('.assessment-options input[value="3"]').checked,true);
  await f.click('그만하기');
  f.w.document.querySelector('[aria-label="검사 종료 확인"] .secondary').click();
  await f.until(()=>f.byText('검사하기'));
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_save'),false);assert.equal(f.state.results.length,0);
});

test('an exit confirmation blocks the final save and a pending save cannot be cancelled as an unsaved draft',async t=>{
  let release;
  const def=definitions.find(x=>x.id==='ipip_love');
  const f=await fixture(t,{catalog:[def],reader:async name=>{
    if(name==='pajang_assessment_save')await new Promise(resolve=>release=resolve);
  }});
  f.render();await f.click('관계');await f.click('검사하기');await f.click('검사 시작');
  for(let index=0;index<def.questions.length;index++){
    f.w.document.querySelector('.assessment-options input[value="3"]').click();
    if(index<def.questions.length-1)await f.click('다음');
  }
  await f.click('그만하기');assert.equal(f.byText('결과 저장하고 보기').disabled,true);
  f.byText('결과 저장하고 보기').click();await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_save'),false);
  await f.click('계속하기');await f.click('결과 저장하고 보기');await f.until(()=>release);
  assert.equal(f.byText('그만하기').disabled,true);assert.equal(f.byText('이전').disabled,true);
  f.byText('그만하기').click();f.byText('저장 중…').click();await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(f.w.document.querySelector('[aria-label="검사 종료 확인"]'),null);
  assert.equal(f.calls.filter(call=>call.name==='pajang_assessment_save').length,1);
  release();await f.until(()=>f.byText('공개하고 추천받기'));
  assert.deepEqual(structuredClone(f.state.results[0].answers),Object.fromEntries(def.questions.map(question=>[question.id,3])));
  assert.equal(f.state.results[0].shared,false);
});

test('account change discards pending private reads and questionnaire drafts',async t=>{
  let pending;let first=true;const def=definitions.find(x=>x.id==='ipip_love');
  const f=await fixture(t,{catalog:[def],reader:async name=>{if(name==='pajang_assessments'&&first){first=false;return await new Promise(resolve=>pending=resolve);}}});
  f.render();await f.until(()=>pending);f.render('hub',{station:{...f.station,me:{id:'member-b'}}});await f.until(()=>f.calls.length===2);await f.click('관계');await f.until(()=>f.byText('검사하기'));
  pending({catalog:[],results:[],intro:{body:'previous private account'}});await new Promise(resolve=>setTimeout(resolve,20));assert.doesNotMatch(f.w.document.body.textContent,/previous private account/);assert.ok(f.byText('검사하기'));
});

test('short intro refresh keeps a newer draft and immediately reflects the canonical saved body',async t=>{
  let reads=0,finishRead,savedBody;
  const f=await fixture(t,{reader:async(name,args)=>{
    if(name==='pajang_assessments'&&++reads>1)return new Promise(resolve=>finishRead=resolve);
    if(name==='pajang_assessment_intro_save'){
      savedBody=args.p_body.replace('masked phrase','❤️❤️');return {body:savedBody};
    }
  }});
  f.state.intro={body:'Original introduction'};f.render();
  await f.until(()=>f.w.document.querySelector('#assessment-intro-body'));
  await new Promise(resolve=>f.w.requestAnimationFrame(resolve));
  const input=f.w.document.querySelector('#assessment-intro-body');
  const fill=value=>{Object.getOwnPropertyDescriptor(f.w.HTMLTextAreaElement.prototype,'value').set.call(input,value);input.dispatchEvent(new f.w.Event('input',{bubbles:true}));};
  fill('First saved change');await f.until(()=>!f.byText('소개 저장').disabled);
  await f.click('소개 저장');await f.until(()=>finishRead&&!input.disabled);
  fill('A newer unsaved draft');await new Promise(resolve=>setTimeout(resolve,0));
  finishRead({...structuredClone(f.state),intro:{body:savedBody}});
  await f.until(()=>f.calls.filter(call=>call.name==='pajang_assessments').length===2);
  await new Promise(resolve=>f.w.requestAnimationFrame(resolve));
  assert.equal(input.value,'A newer unsaved draft');
  assert.equal(f.byText('소개 저장').disabled,false);
  finishRead=null;fill('A masked phrase in the introduction');
  await f.click('소개 저장');await f.until(()=>finishRead&&!input.disabled);
  assert.equal(input.value,'A ❤️❤️ in the introduction','server masking is reflected without waiting for a second read');
  assert.equal(f.byText('소개 저장').disabled,true,'the successful save becomes the new edit baseline');
  finishRead({...structuredClone(f.state),intro:{body:savedBody}});
  assert.deepEqual(f.calls.filter(call=>call.name==='pajang_assessment_intro_save').map(call=>call.args),[
    {p_person:'member-a',p_body:'First saved change'},
    {p_person:'member-a',p_body:'A masked phrase in the introduction'},
  ]);
});

test('a short intro save completing after an account change cannot replace the new account draft',async t=>{
  let finishSave;const toasts=[];
  const f=await fixture(t,{reader:async(name)=>name==='pajang_assessment_intro_save'?new Promise(resolve=>finishSave=resolve):undefined});
  f.state.intro={body:'First account introduction'};f.render('hub',{onToast:text=>toasts.push(text)});
  await f.until(()=>f.w.document.querySelector('#assessment-intro-body'));
  await new Promise(resolve=>f.w.requestAnimationFrame(resolve));
  const first=f.w.document.querySelector('#assessment-intro-body');
  Object.getOwnPropertyDescriptor(f.w.HTMLTextAreaElement.prototype,'value').set.call(first,'Pending first account save');
  first.dispatchEvent(new f.w.Event('input',{bubbles:true}));await f.until(()=>!f.byText('소개 저장').disabled);
  await f.click('소개 저장');await f.until(()=>finishSave);
  f.state.intro={body:'Second account introduction'};
  f.render('hub',{station:{...f.station,me:{id:'member-b'}},onToast:text=>toasts.push(text)});
  await f.until(()=>f.w.document.querySelector('#assessment-intro-body')?.value==='Second account introduction');
  const reads=f.calls.filter(call=>call.name==='pajang_assessments').length;
  finishSave({body:'Pending first account save'});await new Promise(resolve=>f.w.requestAnimationFrame(resolve));
  assert.equal(f.w.document.querySelector('#assessment-intro-body').value,'Second account introduction');
  assert.deepEqual(toasts,[]);assert.equal(f.calls.filter(call=>call.name==='pajang_assessments').length,reads);
  assert.equal(f.calls.find(call=>call.name==='pajang_assessment_intro_save').args.p_person,'member-a');
});

test('malformed short intro save responses preserve the draft and allow a valid retry',async t=>{
  let malformed=true;const toasts=[];
  const f=await fixture(t,{reader:async(name,args)=>name==='pajang_assessment_intro_save'?(malformed?{}:{body:args.p_body}):undefined});
  f.render('hub',{onToast:text=>toasts.push(text)});
  await f.until(()=>f.w.document.querySelector('#assessment-intro-body'));
  await new Promise(resolve=>f.w.requestAnimationFrame(resolve));
  const input=f.w.document.querySelector('#assessment-intro-body');
  Object.getOwnPropertyDescriptor(f.w.HTMLTextAreaElement.prototype,'value').set.call(input,'Keep this unsaved introduction');
  input.dispatchEvent(new f.w.Event('input',{bubbles:true}));await f.until(()=>!f.byText('소개 저장').disabled);
  await f.click('소개 저장');await f.until(()=>f.w.document.querySelector('.assessment-intro [role=alert]'));
  assert.equal(input.value,'Keep this unsaved introduction');assert.equal(input.disabled,false);
  assert.equal(f.byText('소개 저장').disabled,false);assert.deepEqual(toasts,[]);
  assert.equal(f.calls.filter(call=>call.name==='pajang_assessments').length,1,'an invalid acknowledgement cannot trigger a saved refresh');
  malformed=false;await f.click('소개 저장');await f.until(()=>toasts.length===1);
  assert.equal(input.value,'Keep this unsaved introduction');assert.equal(f.byText('소개 저장').disabled,true);
  assert.equal(f.w.document.querySelector('.assessment-intro [role=alert]'),null);
  assert.deepEqual(f.calls.filter(call=>call.name==='pajang_assessment_intro_save').map(call=>call.args),[
    {p_person:'member-a',p_body:'Keep this unsaved introduction'},
    {p_person:'member-a',p_body:'Keep this unsaved introduction'},
  ]);
});

test('peer score displays consume public result metadata without rendering private matching comparison payloads',async t=>{
  const def=definitions.find(x=>x.id==='ipip_love');const score={id:def.dimensions[0].id,label:def.dimensions[0].label,raw:27,min:9,max:45,position:50};
  const f=await fixture(t,{reader:async name=>name==='pajang_assessment_peer'?{intro:{body:'반가워요'},results:[{testId:def.id,version:1,title:def.title,dimensions:def.dimensions,source:def.source,clinical:false,scores:[score]}],comparison:[{testId:def.id,title:def.title,scores:[{...score,mine:30,peer:27}]}]}:undefined});
  f.render('peer',{person:'member-b',viewer:'member-a'});await f.until(()=>f.w.document.querySelector('.assessment-peer-test'));
  assert.equal(f.w.document.querySelector('.assessment-peer-test summary').textContent,def.title);
  assert.equal(f.w.document.querySelector('.assessment-peer-comparison'),null);assert.doesNotMatch(f.w.document.body.textContent,/나 30 \/ 상대 27점/);
  assert.equal(f.w.document.querySelector('meter').min,9);assert.equal(f.w.document.querySelector('meter').max,45);assert.equal(f.w.document.querySelector('meter').value,27);
});

test('recommendations start with actual shared-test API and empty state opens the assessment hub',async t=>{
  let opened=0;const f=await fixture(t);f.render('matches',{onPeople:()=>{},onProfile:()=>{},onSignal:()=>{},onChat:()=>{},onAssessments:()=>opened++});
  await f.click('성향검사 시작하기');assert.equal(opened,1);assert.ok(f.calls.some(x=>x.name==='pajang_assessment_matches'&&x.args.p_gender==='all'));assert.equal(f.calls.some(x=>x.name==='pajang_match_people'),false);
});

test('all forty IPIP type responses produce ESTJ with the original four dimension scores',async t=>{
  const def=typeDefinitions.find(x=>x.id==='ipip_type_40');
  const f=await fixture(t,{catalog:[def]});f.render();await f.click('검사하기');await f.click('검사 시작');
  // Independent source-key vector: EI high, SN low, TF low, JP high, including reversed items.
  const cycle=[5,1,1,5,1,5,5,1];
  const answers=Object.fromEntries(def.questions.map((question,index)=>[question.id,cycle[index%cycle.length]]));
  await f.finishQuestions(def.id,answers);await f.until(()=>f.byText('다시 검사'));
  const saved=f.calls.find(x=>x.name==='pajang_assessment_save');
  assert.equal(saved.args.p_test,def.id);assert.equal(saved.args.p_person,'member-a');
  assert.equal(Object.keys(saved.args.p_answers).length,40);assert.deepEqual(saved.args.p_answers,answers);
  assert.deepEqual(Object.fromEntries(f.state.results[0].scores.map(score=>[score.id,score.raw])),{EI:50,SN:10,TF:10,JP:50});
  assert.equal(f.state.results[0].shared,false);
  const profile=f.w.document.querySelector('.assessment-type-profile');
  assert.equal(profile.querySelector('h4').textContent,'ESTJ');
  assert.deepEqual([...profile.querySelectorAll('.assessment-type-axes strong')].map(node=>node.textContent),['E','S','T','J']);
  assert.match(profile.textContent,/정식 MBTI 검사는 아니에요/);
});

test('neutral responses retain XXXX and explain all four midpoint dimensions without forcing a type',async t=>{
  const def=typeDefinitions.find(x=>x.id==='ipip_type_40');
  const f=await fixture(t,{catalog:[def]});f.render();await f.click('검사하기');await f.click('검사 시작');
  await f.finishQuestions(def.id,Object.fromEntries(def.questions.map(question=>[question.id,3])));
  await f.until(()=>f.byText('다시 검사'));
  assert.deepEqual(f.state.results[0].scores.map(score=>({raw:score.raw,position:score.position})),Array.from({length:4},()=>({raw:30,position:50})));
  const profile=f.w.document.querySelector('.assessment-type-profile');
  assert.equal(profile.querySelector('h4').textContent,'XXXX');
  assert.deepEqual([...profile.querySelectorAll('.assessment-type-axes small')].map(node=>node.textContent),Array(4).fill('중간에 가까움'));
  assert.match(profile.textContent,/중간에 가까운 성향은 다시 검사할 때 글자가 달라질 수 있어요/);
  assert.match(profile.textContent,/X는 정확히 중간인 성향이에요/);
});

test('adult preferences stay in their own category and require separate sensitive saving and public sharing consent',async t=>{
  const def=adultDefinitions.find(x=>x.id==='smcl_48');
  const type=typeDefinitions.find(x=>x.id==='ipip_type_40'),clinical=definitions.find(x=>x.id==='phq9');
  const f=await fixture(t,{catalog:[type,def,clinical]});f.render();
  const cardTitles=()=>[...f.w.document.querySelectorAll('.assessment-card h3')].map(node=>node.textContent);
  await f.until(()=>cardTitles().length===1);assert.deepEqual(cardTitles(),[type.title]);
  await f.click('마음 건강');assert.deepEqual(cardTitles(),[clinical.title]);
  await f.click('성인 취향');assert.deepEqual(cardTitles(),['SM 성향검사']);
  await f.click('검사하기');
  const saveConsent=f.w.document.querySelector('.assessment-consent');
  assert.match(saveConsent.textContent,/성생활·성인 취향 정보/);
  assert.equal(saveConsent.querySelector('input').checked,false);assert.equal(f.byText('검사 시작').disabled,true);
  f.byText('검사 시작').click();assert.equal(f.w.document.querySelector('#assessment-question-title'),null);
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_save'),false);
  saveConsent.querySelector('input').click();await f.until(()=>!f.byText('검사 시작').disabled);await f.click('검사 시작');
  const answers=Object.fromEntries(def.questions.map(question=>[question.id,question.id.startsWith('dominance_')?4:0]));
  await f.finishQuestions(def.id,answers);await f.until(()=>f.byText('공개하고 추천받기'));
  const saved=f.calls.find(call=>call.name==='pajang_assessment_save');
  assert.equal(saved.args.p_sensitive_consent,true);assert.equal(saved.args.p_person,'member-a');
  assert.equal(Object.keys(saved.args.p_answers).length,48);assert.deepEqual(saved.args.p_answers,answers);
  assert.deepEqual(Object.fromEntries(f.state.results[0].scores.map(score=>[score.id,score.raw])),{dominance:96,submission:0});
  assert.equal(f.state.results[0].shared,false);assert.match(f.w.document.body.textContent,/나만 보기/);
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_share'),false);
  await f.click('공개하고 추천받기');
  const publicConsent=f.w.document.querySelector('[aria-label="검사 결과 공개 동의"]');
  assert.match(publicConsent.querySelector('label').textContent,/성생활·성인 취향 정보/);
  assert.equal(publicConsent.querySelector('input').checked,false);assert.equal(f.byText('공개하기').disabled,true);
  f.byText('공개하기').click();assert.equal(f.calls.some(call=>call.name==='pajang_assessment_share'),false);
  publicConsent.querySelector('input').click();await f.until(()=>!f.byText('공개하기').disabled);await f.click('공개하기');
  await f.until(()=>f.byText('비공개로 바꾸기'));assert.equal(f.state.results[0].shared,true);
  const published=f.calls.find(call=>call.name==='pajang_assessment_share');
  assert.equal(published.args.p_share,true);assert.equal(published.args.p_sensitive_consent,true);assert.equal(published.args.p_person,'member-a');
  await f.click('비공개로 바꾸기');await f.until(()=>f.byText('공개하고 추천받기'));
  assert.equal(f.state.results[0].shared,false);assert.deepEqual(f.calls.filter(call=>call.name==='pajang_assessment_share').map(call=>call.args.p_share),[true,false]);
  await f.click('결과 삭제');assert.equal(f.state.results.length,1);await f.click('삭제하기');
  await f.until(()=>f.byText('검사하기'));assert.equal(f.state.results.length,0);assert.deepEqual(cardTitles(),[def.title]);
});

test('peer inline metadata renders public type and role results without exposing reciprocal mapping or clinical data',async t=>{
  const type=typeDefinitions.find(x=>x.id==='ipip_type_40'),adult=adultDefinitions.find(x=>x.id==='smcl_48');
  const typeScores=type.dimensions.map((dimension,index)=>({id:dimension.id,label:dimension.label,raw:[50,10,10,50][index],min:10,max:50,position:[100,0,0,100][index]}));
  const adultScores=adult.dimensions.map((dimension,index)=>({id:dimension.id,label:dimension.label,raw:index===0?96:0,min:0,max:96,position:index===0?100:0}));
  const f=await fixture(t,{reader:async name=>name==='pajang_assessment_peer'?{
    results:[
      {testId:type.id,version:1,title:type.title,clinical:false,dimensions:type.dimensions,typeProfile:type.typeProfile,source:type.source,scores:typeScores},
      {testId:adult.id,version:1,title:adult.title,clinical:false,sensitive:true,adult:true,dimensions:adult.dimensions,source:adult.source,scores:adultScores},
      {testId:'phq9',version:1,title:'PRIVATE_CLINICAL_RESULT',clinical:true,scores:[{id:'depression',label:'PRIVATE_CLINICAL_SCORE',raw:18,min:0,max:27,position:67}]},
    ],
    comparison:[{testId:adult.id,title:adult.title,scores:[
      {id:'dominance',label:'주도 역할의 즐거움',peerId:'submission',peerLabel:'받는 역할의 즐거움',mode:'reciprocal',mine:96,peer:72,min:0,max:96},
      {id:'submission',label:'받는 역할의 즐거움',peerId:'dominance',peerLabel:'주도 역할의 즐거움',mode:'reciprocal',mine:0,peer:12,min:0,max:96},
    ]}],
  }:undefined});
  f.render('peer',{person:'member-b',viewer:'member-a'});await f.until(()=>f.w.document.querySelectorAll('.assessment-peer-test').length===2);
  assert.equal(f.w.document.querySelector('.assessment-type-profile h4').textContent,'ESTJ');
  assert.deepEqual([...f.w.document.querySelectorAll('.assessment-peer-test > summary')].map(node=>node.textContent),[type.title,adult.title]);
  assert.doesNotMatch(f.w.document.body.textContent,/PRIVATE_CLINICAL/);
  assert.equal(f.w.document.querySelector('.assessment-peer-comparison'),null);
  assert.doesNotMatch(f.w.document.body.textContent,/상대의 받는 역할의 즐거움 72|상대의 주도 역할의 즐거움 12/);
  const adultMeters=[...f.w.document.querySelectorAll('.assessment-peer-test')][1].querySelectorAll('meter');
  assert.equal(adultMeters.length,2);assert.deepEqual([...adultMeters].map(meter=>({min:meter.min,max:meter.max})),[{min:0,max:96},{min:0,max:96}]);
});

test('evidence labels distinguish official screening, research scales and the original role survey',async t=>{
  const phq=definitions.find(item=>item.id==='phq9'),role=roleDefinitions[0],distress=distressDefinitions[0],research=researchDefinitions[0];
  const f=await fixture(t,{catalog:[phq,distress,research,role]});f.render();
  await f.click('마음 건강');
  assert.deepEqual([...f.w.document.querySelectorAll('.assessment-card .assessment-evidence')].map(node=>node.textContent),['전문 선별검사',distress.evidence.label]);
  await f.click('감정');assert.equal(f.w.document.querySelector('.assessment-card .assessment-evidence').textContent,research.evidence.label);
  await f.click('성인 취향');assert.equal(f.w.document.querySelector('.assessment-card .assessment-evidence').textContent,'역할·취향 탐색');
  await f.click('검사하기');
  assert.equal(f.w.document.querySelector('.assessment-introduction > .assessment-evidence').textContent,'역할·취향 탐색');
  assert.match(f.w.document.querySelector('.assessment-introduction > .assessment-evidence-note').textContent,/자체 설문.*전문 심리척도.*아니/);
  assert.match(f.w.document.querySelector('.assessment-source .assessment-evidence-note').textContent,/자체 설문/);
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_save'),false,'reading provenance never stores a result');
});

test('all 42 role answers save privately and display independent tied scores before separate publication consent',async t=>{
  const def=roleDefinitions[0],f=await fixture(t,{catalog:[def]});f.render();await f.click('성인 취향');await f.click('검사하기');
  assert.equal(f.byText('검사 시작').disabled,true);
  const storageConsent=f.w.document.querySelector('.assessment-consent input');assert.equal(storageConsent.checked,false);storageConsent.click();
  await f.until(()=>!f.byText('검사 시작').disabled);await f.click('검사 시작');
  assert.equal(f.w.document.querySelector('#assessment-question-title').textContent,def.questions[0].text);
  assert.deepEqual([...f.w.document.querySelectorAll('.assessment-options input')].map(input=>input.value),['0','1','2','3','4']);
  const answers=Object.fromEntries(def.questions.map(question=>[question.id,/^(caregiver|little)_/.test(question.id)?4:question.id.startsWith('masochist_')?3:question.id.startsWith('switch_')?2:0]));
  await f.finishQuestions(def.id,answers);await f.until(()=>f.byText('결과 공개'));
  const saved=f.calls.find(call=>call.name==='pajang_assessment_save');
  assert.deepEqual(saved.args.p_answers,answers);assert.equal(saved.args.p_sensitive_consent,true);assert.equal(saved.args.p_version,1);
  assert.equal(f.state.results[0].shared,false);
  const cards=[...f.w.document.querySelectorAll('.assessment-role-score')];assert.equal(cards.length,14);
  assert.deepEqual(cards.slice(0,4).map(card=>card.dataset.role),['caregiver','little','masochist','switch']);
  assert.deepEqual(cards.slice(0,4).map(card=>card.querySelector('meter').value),[12,12,9,6]);
  assert.ok(cards.every(card=>card.querySelector('meter').min===0&&card.querySelector('meter').max===12));
  assert.equal(f.w.document.querySelector('.assessment-type-profile'),null,'no single role is declared the winner');
  assert.ok(cards.every(card=>card.querySelector('details > summary')&&card.querySelectorAll('details > p').length===2));
  assert.equal(f.w.document.querySelector('.assessment-result > .assessment-evidence').textContent,'역할·취향 탐색');
  assert.match(f.w.document.querySelector('.assessment-recommendation-note').textContent,/공개해도 사람 추천 점수에는 사용하지 않아요/);
  assert.equal(f.byText('공개하고 추천받기'),undefined);
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_share'),false);
  await f.click('결과 공개');
  const consent=f.w.document.querySelector('[aria-label="검사 결과 공개 동의"]');
  assert.equal(consent.querySelector('input').checked,false);assert.equal(f.byText('공개하기').disabled,true);
  assert.doesNotMatch(consent.querySelector('label').textContent,/추천/);
  assert.match(consent.querySelector('label').textContent,/성생활·성인 취향 정보.*공개에 동의/);
  assert.doesNotMatch(consent.querySelector('p').textContent,/추천/);
  consent.querySelector('input').click();await f.until(()=>!f.byText('공개하기').disabled);await f.click('공개하기');
  await f.until(()=>f.byText('비공개로 바꾸기'));
  const publication=f.calls.find(call=>call.name==='pajang_assessment_share');assert.equal(publication.args.p_sensitive_consent,true);assert.equal(publication.args.p_share,true);
  await f.click('비공개로 바꾸기');await f.until(()=>f.byText('결과 공개'));assert.equal(f.state.results[0].shared,false);
});

test('zero and midpoint role results retain every tie without assigning an identity',async t=>{
  const def=roleDefinitions[0];
  for(const [raw,message] of [[0,'모든 역할이 0점이에요.'],[6,'모든 역할 점수가 범위의 중간이에요.']]){
    const f=await fixture(t,{catalog:[def]});
    f.state.results=[{testId:def.id,version:1,revision:1,shared:false,createdAt:'2026-12-10T02:00:00Z',updatedAt:'2026-12-10T02:00:00Z',scores:def.dimensions.map(d=>({id:d.id,label:d.label,raw,min:0,max:12,position:raw/12*100}))}];
    f.render();await f.click('성인 취향');await f.click('내 결과 보기');await f.until(()=>f.w.document.querySelector('.assessment-role-scores'));
    const cards=[...f.w.document.querySelectorAll('.assessment-role-score')];
    assert.deepEqual(cards.map(card=>card.dataset.role),def.dimensions.map(d=>d.id));
    assert.ok(cards.every(card=>card.querySelector('meter').value===raw));
    assert.ok(f.w.document.querySelector('.assessment-role-overview').textContent.includes(message));
    assert.equal(f.w.document.querySelector('.assessment-type-profile'),null);
    assert.equal(f.calls.some(call=>call.name==='pajang_assessment_save'||call.name==='pajang_assessment_share'),false);
  }
});

test('peer role metadata shows the public exploration badge and excludes every matching comparison payload',async t=>{
  const def=roleDefinitions[0],adult=adultDefinitions[0];
  const f=await fixture(t,{reader:async name=>name==='pajang_assessment_peer'?{
    results:[{testId:def.id,version:1,title:def.title,clinical:false,adult:true,sensitive:true,evidence:def.evidence,recommendationEligible:false,dimensions:def.dimensions,source:def.source,scores:def.dimensions.map(d=>({id:d.id,label:d.label,raw:6,min:0,max:12,position:50}))}],
    comparison:[
      {testId:def.id,title:'EXCLUDED_ROLE_COMPARISON',scores:[{id:'little',label:'EXCLUDED_ROLE_SCORE',mine:6,peer:6,min:0,max:12}]},
      {testId:adult.id,title:adult.title,scores:[{id:'dominance',label:'주도 역할',mine:12,peer:24,min:0,max:96}]}
    ]
  }:undefined});
  f.render('peer',{person:'member-b',viewer:'member-a'});await f.until(()=>f.w.document.querySelector('.assessment-peer-test'));
  assert.equal(f.w.document.querySelector('.assessment-peer-test .assessment-evidence').textContent,'역할·취향 탐색');
  assert.equal(f.w.document.querySelectorAll('.assessment-role-score').length,14);
  assert.match(f.w.document.querySelector('.assessment-peer-test .assessment-evidence-note').textContent,/자체 설문/);
  assert.match(f.w.document.querySelector('.assessment-peer-test .assessment-recommendation-note').textContent,/추천 점수에는 사용하지 않/);
  assert.equal(f.w.document.querySelector('.assessment-peer-comparison'),null);
  assert.doesNotMatch(f.w.document.body.textContent,/EXCLUDED_ROLE/);
});

const separateIds=new Set(['phq9','gad7','kessler_k10','ipip_neo_trust_10','ipip_neo_self_efficacy_10','self_compassion_26','pajang_sm_roles_42']);
const allMatchingDefinitions=definitions.map(definition=>({...structuredClone(definition),compatibility:{
  available:true,requiresConsent:separateIds.has(definition.id),clinical:definition.clinical,
  policyVersion:'2026-12-10-all-tests-v1',validDays:definition.id==='kessler_k10'?28:definition.clinical?14:365
}}));
function savedMatchingResult(definition,extra={}){
  return {testId:definition.id,version:definition.version,revision:3,shared:false,sharedUntil:null,
    matchingEnabled:false,matchingUntil:null,matchingRevision:0,createdAt:'2026-12-10T01:00:00Z',updatedAt:'2026-12-10T01:00:00Z',
    answers:Object.fromEntries(definition.questions.filter(q=>q.required!==false).map(q=>[q.id,(q.scale??definition.scale).min])),
    scores:definition.dimensions.map(d=>{
      const count=d.method==='mean'?1:d.items.length,min=definition.scale.min*count,max=definition.scale.max*count;
      return {id:d.id,label:d.label,raw:(min+max)/2,min,max,position:50};
    }),...extra};
}
async function openSaved(f,definition){
  f.render();
  if(definition.clinical)await f.click('마음 건강');
  else if(definition.adult)await f.click('성인 취향');
  else if(['관계','감정'].includes(definition.category))await f.click(definition.category);
  await f.click('내 결과 보기');await f.until(()=>f.byText('다시 검사'));
}

test('all 15 test results expose the authorized compatibility path without changing old source definitions',async t=>{
  assert.equal(allMatchingDefinitions.length,15);
  for(const definition of allMatchingDefinitions){
    const f=await fixture(t,{catalog:[definition]});f.state.results=[savedMatchingResult(definition)];
    const before=structuredClone(f.state);
    await openSaved(f,definition);
    if(separateIds.has(definition.id)){
      assert.ok(f.byText('궁합에 반영하기'),definition.id);
      assert.equal(f.byText('공개하고 추천받기'),undefined,definition.id+' needs separate matching consent');
    }else{
      assert.ok(f.byText('공개하고 추천받기'),definition.id);
      assert.equal(f.byText('궁합에 반영하기'),undefined,definition.id+' keeps existing published matching consent');
    }
    assert.deepEqual(f.state,before,'reading must not migrate or opt in '+definition.id);
    assert.ok(f.calls.every(call=>call.name==='pajang_assessments'));
    assert.doesNotMatch(f.w.document.body.textContent,/공개해도 사람 추천 점수에는 사용하지 않아요|결과는 회원 추천이나 궁합에 사용하지 않아요/);
    assert.doesNotMatch(f.w.document.body.textContent,/유형\s*조합표|(?:궁합|추천)[^.!?\n]*(?:가중치|계산식|산식)|검사별[^.!?\n]*기여도|반영\s*비율/,'member copy does not describe the matching formula');
    if(definition.id==='pajang_sm_roles_42'){
      assert.match(f.w.document.querySelector('.assessment-source').textContent,/별도로 동의한 경우에만 궁합에 반영해요/);
      assert.match(definition.interpretation.note,/결과는 회원 추천이나 궁합에 사용하지 않아요/,'immutable source policy text remains stored verbatim');
      assert.match(f.w.document.querySelector('.assessment-source').textContent,/하나의 유형을 확정하지 않(?:으며|고).*실제 역할과 활동은 성인 파트너/);
    }
  }
});

test('each clinical result requires separate unchecked matching consent and can revoke it without publishing or changing scores',async t=>{
  for(const definition of allMatchingDefinitions.filter(item=>item.clinical)){
    const f=await fixture(t,{catalog:[definition]});f.state.results=[savedMatchingResult(definition)];
    const original=structuredClone(f.state.results[0]);
    await openSaved(f,definition);await f.click('궁합에 반영하기');
    const consent=f.w.document.querySelector('[aria-label="궁합 반영 동의"]');
    assert.equal(consent.querySelector('input').checked,false);assert.equal(f.byText('동의하고 반영하기').disabled,true);
    assert.match(consent.textContent,new RegExp('최근 검사일부터 '+definition.compatibility.validDays+'일'));
    assert.match(consent.textContent,/궁합 점수에서 마음 상태가 추정될 수 있어요/);
    assert.match(consent.textContent,/동의하지 않았다는 이유로 감점하지 않아요/);
    assert.match(consent.textContent,/공개 설정을 바꾸면 다시 동의/);
    assert.equal(f.calls.some(call=>call.name==='pajang_assessment_matching'),false);
    consent.querySelector('input').click();await f.until(()=>!f.byText('동의하고 반영하기').disabled);
    await f.click('동의하고 반영하기');await f.until(()=>f.byText('궁합 반영 끄기'));
    assert.deepEqual(f.calls.find(call=>call.name==='pajang_assessment_matching').args,{
      p_person:'member-a',p_test:definition.id,p_version:definition.version,p_revision:3,p_enabled:true,p_consent:true,p_matching_revision:0
    });
    const enabled=f.state.results[0];assert.equal(enabled.shared,false);assert.equal(enabled.sharedUntil,null);
    assert.deepEqual(enabled.scores,original.scores);assert.deepEqual(enabled.answers,original.answers);assert.equal(enabled.revision,3);
    assert.equal(enabled.matchingUntil,new Date(Date.parse(original.updatedAt)+definition.compatibility.validDays*86400000).toISOString());
    assert.equal(f.w.document.querySelector('.assessment-result-title .assessment-privacy').textContent,'나만 보기');
    assert.equal(f.byText('결과 공개'),undefined);
    await f.click('궁합 반영 끄기');await f.until(()=>f.byText('궁합에 반영하기'));
    assert.deepEqual(f.calls.filter(call=>call.name==='pajang_assessment_matching').at(-1).args,{
      p_person:'member-a',p_test:definition.id,p_version:definition.version,p_revision:3,p_enabled:false,p_consent:false,p_matching_revision:1
    });
    assert.equal(f.state.results[0].matchingEnabled,false);assert.equal(f.state.results[0].matchingUntil,null);
    assert.deepEqual(f.state.results[0].scores,original.scores);assert.deepEqual(f.state.results[0].answers,original.answers);
    assert.equal(f.calls.some(call=>call.name==='pajang_assessment_share'||call.name==='pajang_assessment_save'),false);
    await f.click('궁합에 반영하기');assert.equal(f.w.document.querySelector('[aria-label="궁합 반영 동의"] input').checked,false);
  }
});

test('new nonclinical matching is independent of publication and consent never carries between the two actions',async t=>{
  for(const definition of allMatchingDefinitions.filter(item=>separateIds.has(item.id)&&!item.clinical)){
    const f=await fixture(t,{catalog:[definition]});f.state.results=[savedMatchingResult(definition)];await openSaved(f,definition);
    await f.click('궁합에 반영하기');f.w.document.querySelector('[aria-label="궁합 반영 동의"] input').click();
    await f.click('결과 공개');
    assert.equal(f.w.document.querySelector('[aria-label="검사 결과 공개 동의"] input').checked,false,'matching consent cannot preselect publication consent');
    f.w.document.querySelector('[aria-label="검사 결과 공개 동의"] input').click();
    await f.click('궁합에 반영하기');
    const choice=f.w.document.querySelector('[aria-label="궁합 반영 동의"]');assert.equal(choice.querySelector('input').checked,false);
    choice.querySelector('input').click();await f.click('동의하고 반영하기');await f.until(()=>f.byText('궁합 반영 끄기'));
    assert.equal(f.state.results[0].shared,false);assert.equal(f.calls.some(call=>call.name==='pajang_assessment_share'),false);
    await f.click('결과 공개');f.w.document.querySelector('[aria-label="검사 결과 공개 동의"] input').click();
    await f.click('공개하기');await f.until(()=>f.byText('비공개로 바꾸기'));
    assert.equal(f.state.results[0].matchingEnabled,false,'publishing updates the source revision and needs a fresh matching consent');
    assert.ok(f.byText('궁합에 반영하기'));
    const matches=f.calls.filter(call=>call.name==='pajang_assessment_matching');assert.equal(matches.length,1);
  }
});

test('legacy shared newly eligible results do not silently acquire matching consent',async t=>{
  const definition=allMatchingDefinitions.find(item=>item.id==='ipip_neo_trust_10');
  const f=await fixture(t,{catalog:[definition]});f.state.results=[savedMatchingResult(definition,{shared:true,sharedUntil:'2027-12-10T01:00:00Z'})];
  await openSaved(f,definition);assert.ok(f.byText('궁합에 반영하기'));assert.ok(f.byText('비공개로 바꾸기'));
  assert.match(f.w.document.body.textContent,/궁합에 반영하지 않음/);
  assert.ok(f.calls.every(call=>call.name==='pajang_assessments'));
  assert.equal(f.state.results[0].matchingRevision,0);
});

test('malformed or stale matching acknowledgements do not report success and retain an explicit retry',async t=>{
  const definition=allMatchingDefinitions.find(item=>item.id==='phq9');let malformed=true;
  const f=await fixture(t,{catalog:[definition],reader:async name=>{
    if(name==='pajang_assessment_matching'&&malformed)return savedMatchingResult(definition,{matchingEnabled:true,matchingUntil:'2026-12-24T01:00:00Z'});
  }});f.state.results=[savedMatchingResult(definition)];let changes=0;f.render('hub',{onChanged:()=>changes++});
  await f.click('마음 건강');await f.click('내 결과 보기');await f.click('궁합에 반영하기');
  f.w.document.querySelector('[aria-label="궁합 반영 동의"] input').click();await f.click('동의하고 반영하기');
  await f.until(()=>f.w.document.querySelector('[role="alert"]'));
  assert.equal(changes,0);assert.equal(f.state.results[0].matchingEnabled,false);assert.equal(f.byText('궁합 반영 끄기'),undefined);
  assert.equal(f.w.document.querySelector('[aria-label="궁합 반영 동의"] input').checked,true);
  malformed=false;await f.click('동의하고 반영하기');await f.until(()=>f.byText('궁합 반영 끄기'));assert.equal(changes,1);
});

test('pending matching saves lock duplicate actions and cannot hydrate another account',async t=>{
  const definition=allMatchingDefinitions.find(item=>item.id==='gad7');let finish;
  const f=await fixture(t,{catalog:[definition],reader:async name=>name==='pajang_assessment_matching'?new Promise(resolve=>finish=resolve):undefined});
  f.state.results=[savedMatchingResult(definition)];let changes=0;f.render('hub',{onChanged:()=>changes++});
  await f.click('마음 건강');await f.click('내 결과 보기');await f.click('궁합에 반영하기');
  f.w.document.querySelector('[aria-label="궁합 반영 동의"] input').click();
  await f.until(()=>!f.byText('동의하고 반영하기').disabled);
  f.byText('동의하고 반영하기').click();f.byText('동의하고 반영하기').click();await f.until(()=>finish);
  assert.equal(f.calls.filter(call=>call.name==='pajang_assessment_matching').length,1);
  assert.equal(f.byText('다시 검사').disabled,true);assert.equal(f.byText('결과 삭제').disabled,true);
  assert.equal(f.w.document.querySelector('[aria-label="궁합 반영 동의"] input').disabled,true);
  f.state.results=[];f.render('hub',{station:{...f.station,me:{id:'member-b'}},onChanged:()=>changes++});
  await f.until(()=>f.calls.filter(call=>call.name==='pajang_assessments').length>=2);
  finish(savedMatchingResult(definition,{matchingEnabled:true,matchingUntil:'2026-12-24T01:00:00Z',matchingRevision:1}));
  await new Promise(resolve=>f.w.requestAnimationFrame(resolve));
  assert.equal(changes,0);assert.equal(f.state.results.length,0);assert.doesNotMatch(f.w.document.body.textContent,/궁합 반영 중/);
});

test('peer details show both overall directions and never render clinical raw data even when flags are missing',async t=>{
  const role=allMatchingDefinitions.find(item=>item.id==='pajang_sm_roles_42');
  const f=await fixture(t,{reader:async name=>name==='pajang_assessment_peer'?{
    match:{combinedScore:64.5,scoreStatus:'provisional',directionalScores:{mine:85,peer:55}},
    results:[{...savedMatchingResult(role,{shared:true}),title:role.title,clinical:false,evidence:role.evidence,
      recommendationEligible:false,compatibility:role.compatibility,dimensions:role.dimensions,source:role.source},
      {testId:'phq9',version:1,title:'SECRET_CLINICAL_RESULT',clinical:false,scores:[{id:'depression',label:'SECRET_CLINICAL_SCORE',raw:18,min:0,max:27,position:67}]}],
    comparison:[{testId:role.id,title:role.title,scores:[{id:'caregiver',label:'돌보는 역할',peerLabel:'돌봄받는 역할',mode:'reciprocal',mine:9,peer:9,min:0,max:12}]},
      {testId:'gad7',title:'SECRET_ANXIETY',scores:[{id:'anxiety',label:'SECRET_ANXIETY_SCORE',mine:2,peer:9,min:0,max:21}]}]
  }:undefined});
  f.render('peer',{person:'member-b',viewer:'member-a'});await f.until(()=>f.w.document.querySelector('[aria-label="양쪽 입장의 궁합"]'));
  const directions=f.w.document.querySelector('[aria-label="양쪽 입장의 궁합"]');
  assert.match(directions.textContent,/내 입장 85점 · 상대 입장 55점/);
  assert.match(directions.textContent,/오쭈다 소개팅의 계산 기준.*성공 확률을 뜻하지 않아요/);
  assert.match(f.w.document.querySelector('[aria-label="인연점수"]').textContent,/65점/);
  assert.doesNotMatch(f.w.document.body.textContent,/SECRET_/);
  assert.doesNotMatch(f.w.document.body.textContent,/나의 돌보는 역할 9 \/ 상대의 돌봄받는 역할 9점/,'reciprocal policy details stay hidden');
  assert.equal(f.w.document.querySelectorAll('.assessment-peer-test').length,1);
});

test('unknown or malformed directional scores do not invent numbers on a profile',async t=>{
  for(const match of [
    {combinedScore:null,scoreStatus:'unknown',directionalScores:{mine:null,peer:null}},
    {combinedScore:50,scoreStatus:'provisional',directionalScores:{mine:101,peer:50}},
    {combinedScore:50,scoreStatus:'provisional',directionalScores:{mine:50,peer:null}},
  ]){
    const f=await fixture(t,{reader:async name=>name==='pajang_assessment_peer'?{match,results:[],comparison:[]}:undefined});
    f.render('peer',{person:'member-b',viewer:'member-a'});await f.until(()=>f.w.document.querySelector('.assessment-peer'));
    assert.equal(f.w.document.querySelector('[aria-label="양쪽 입장의 궁합"]'),null);
    assert.doesNotMatch(f.w.document.body.textContent,/NaN|undefined|null점|101점/);
  }
});
