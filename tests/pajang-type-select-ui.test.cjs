const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {JSDOM,VirtualConsole}=require('jsdom');
const esbuild=require('../features/pajang/node_modules/esbuild');
const root=path.resolve(__dirname,'..');
const typeTest=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog-types.json'),'utf8')).find(test=>test.id==='ipip_type_40');
const chart=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/type-compatibility.json'),'utf8'));
const bundle=esbuild.buildSync({stdin:{contents:`
  import React from 'react';import {createRoot} from 'react-dom/client';
  import {AssessmentHub,PeerAssessments} from './src/app/assessments';
  const root=createRoot(document.getElementById('test'));
  window.renderAssessment=(mode,props)=>root.render(React.createElement(mode==='peer'?PeerAssessments:AssessmentHub,props));
  window.unmountAssessment=()=>root.unmount();
`,resolveDir:path.join(root,'features/pajang'),loader:'tsx'},bundle:true,write:false,platform:'browser',jsx:'automatic'}).outputFiles[0].text;
const stamp='2026-12-01T08:00:00Z';
const manual=(typeCode='INFP',revision=1,shared=false)=>({testId:typeTest.id,version:1,revision,inputMethod:'self_selected',typeCode,
  answers:{},scores:[],shared,sharedUntil:shared?'2027-12-01T08:00:00Z':null,createdAt:stamp,updatedAt:stamp});
const scored=(answers,revision=1)=>({testId:typeTest.id,version:1,revision,answers,shared:false,sharedUntil:null,createdAt:stamp,updatedAt:stamp,
  scores:typeTest.dimensions.map(d=>{const raw=d.items.reduce((sum,item)=>sum+(item.reverse?6-answers[item.id]:answers[item.id]),0);
    return {id:d.id,label:d.label,raw,min:10,max:50,position:100*(raw-10)/40};})});
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));

async function fixture(t,{results=[],enabled=true,intercept}={}){
  const errors=[],calls=[],toasts=[],changes=[];
  const vc=new VirtualConsole();vc.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM('<!doctype html><div id="test"></div>',{url:'https://ojjuda.test/features/pajang/station.html',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
  const w=dom.window;
  t.after(()=>{w.unmountAssessment();w.close();assert.deepEqual(errors,[]);});
  const states=new Map();
  const stateFor=member=>{if(!states.has(member))states.set(member,{catalog:[{...structuredClone(typeTest),enabled}],results:[],intro:null});return states.get(member);};
  stateFor('member-a').results=structuredClone(results);
  let member='member-a';
  async function ordinary(name,args,requestMember){
    const state=stateFor(args?.p_person??requestMember);
    if(name==='pajang_assessments')return {data:structuredClone(state)};
    if(name==='pajang_assessment_type_select'){
      const old=state.results.find(row=>row.testId===typeTest.id);
      if(args.p_revision!==(old?.revision??0))return {error:{code:'40001',message:'결과가 변경되었어요. 내 결과를 다시 열어 주세요.'}};
      assert.ok(chart.rowTypes.includes(args.p_type));
      const result=manual(args.p_type,(old?.revision??0)+1);
      state.results=[result];return {data:structuredClone(result)};
    }
    if(name==='pajang_assessment_save'){
      assert.equal(args.p_test,typeTest.id);assert.equal(args.p_version,1);
      assert.equal(Object.keys(args.p_answers).length,40);
      const result=scored(args.p_answers,(state.results[0]?.revision??0)+1);
      state.results=[result];return {data:structuredClone(result)};
    }
    if(name==='pajang_assessment_share'){
      const result=state.results[0];assert.equal(args.p_revision,result.revision);
      result.revision++;result.shared=args.p_share;result.sharedUntil=args.p_share?'2027-12-01T08:00:00Z':null;
      return {data:structuredClone(result)};
    }
    if(name==='pajang_assessment_delete'){assert.equal(args.p_revision,state.results[0].revision);state.results=[];return {data:{deleted:true}};}
    if(name==='pajang_assessment_peer'){
      const result=manual('ENFJ',2,true);delete result.answers;
      return {data:{results:[{...result,title:typeTest.title,clinical:false,typeProfile:typeTest.typeProfile,dimensions:typeTest.dimensions,source:typeTest.source}],comparison:[],intro:null}};
    }
    throw Error('Unexpected RPC '+name);
  }
  w.OjjudaGetClient=async()=>({rpc:async(name,args)=>{
    const requestMember=member;calls.push({name,args:structuredClone(args)});
    const next=()=>ordinary(name,args,requestMember);
    const response=intercept?await intercept(name,args,next):undefined;
    return response===undefined?next():response;
  }});
  w.eval(bundle);
  const station={me:{id:member},day:'2026-12-01',remaining:3,authenticated:true};
  const render=(mode='hub',extra={})=>{
    if(extra.station?.me?.id)member=extra.station.me.id;
    w.renderAssessment(mode,{station:{...station,me:{id:member}},active:true,revision:0,onToast:text=>toasts.push(text),onChanged:()=>changes.push(member),onMatches:()=>{},...extra});
  };
  const byText=(text,selector='button')=>[...w.document.querySelectorAll(selector)].find(node=>node.textContent.trim()===text);
  const until=async check=>{for(let i=0;i<160;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,5));}assert.fail('Condition not reached: '+check+'\n'+w.document.body.textContent);};
  const click=async text=>{await until(()=>byText(text));byText(text).click();await tick();};
  const picker=()=>w.document.querySelector('.assessment-introduction select');
  const choose=async code=>{
    await until(picker);picker().value=code;picker().dispatchEvent(new w.Event('change',{bubbles:true}));await tick();
  };
  const open=async()=>{render();await click('검사하기');await until(picker);};
  const save=async code=>{await choose(code);await click('확인');await until(()=>w.document.querySelector('.assessment-result'));};
  const finishQuestions=async()=>{
    for(let i=0;i<typeTest.questions.length;i++){
      const q=typeTest.questions[i];await until(()=>w.document.querySelector(`input[name="assessment-${q.id}"]`));
      w.document.querySelector(`input[name="assessment-${q.id}"][value="3"]`).click();await tick();
      await click(i===typeTest.questions.length-1?'결과 저장하고 보기':'다음');
    }
    await until(()=>w.document.querySelector('.assessment-result'));
  };
  return {w,calls,toasts,changes,states,stateFor,render,byText,until,click,picker,choose,open,save,finishQuestions};
}

test('the native MBTI picker follows Start and confirms any of sixteen types without answering a question',async t=>{
  const f=await fixture(t);await f.open();
  const select=f.picker(),confirm=f.byText('확인'),start=f.byText('검사 시작');
  const choices=[...select.options].filter(option=>option.value).map(option=>option.value);
  assert.equal(choices.length,16);assert.deepEqual(choices.sort(),[...chart.rowTypes].sort());
  assert.equal(select.value,'');assert.equal(confirm.disabled,true);
  assert.ok([...select.labels].some(label=>label.textContent.includes('내 MBTI 선택'))||select.getAttribute('aria-label')==='내 MBTI 선택');
  assert.ok(start.compareDocumentPosition(select)&f.w.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(select.compareDocumentPosition(confirm)&f.w.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(confirm.compareDocumentPosition(f.w.document.querySelector('.assessment-source'))&f.w.Node.DOCUMENT_POSITION_FOLLOWING);
  select.value='XXXX';select.dispatchEvent(new f.w.Event('change',{bubbles:true}));await tick();
  assert.equal(confirm.disabled,true,'an absent or unknown choice cannot be submitted');
  await f.save('INFP');
  assert.deepEqual(f.calls.filter(call=>call.name==='pajang_assessment_type_select').map(call=>call.args),[{p_person:'member-a',p_type:'INFP',p_revision:0}]);
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_save'),false);
  assert.equal(f.w.document.querySelector('.assessment-questionnaire'),null);
  assert.equal(f.stateFor('member-a').results[0].shared,false);
  assert.deepEqual(f.stateFor('member-a').results[0].scores,[]);assert.deepEqual(f.stateFor('member-a').results[0].answers,{});
  const result=f.w.document.querySelector('.assessment-result');
  assert.match(result.textContent,/직접 선택한 MBTI/);assert.match(result.textContent,/INFP/);
  assert.doesNotMatch(result.textContent,/이번 응답의 유형 요약|점수는 답변 경향/);
  assert.equal(result.querySelector('meter'),null);assert.equal(result.querySelector('.assessment-type-axes'),null);
  assert.equal(result.querySelector('.assessment-source'),null,'self-report does not claim the questionnaire source');
});

test('a manually selected type stays private until the existing explicit publication consent and can be deleted',async t=>{
  const f=await fixture(t);await f.open();await f.save('INTJ');
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_share'),false);
  await f.click('공개하고 추천받기');assert.equal(f.byText('공개하기').disabled,true);
  f.w.document.querySelector('.assessment-confirm input[type=checkbox]').click();await f.until(()=>!f.byText('공개하기').disabled);
  await f.click('공개하기');await f.until(()=>f.byText('비공개로 바꾸기'));
  const call=f.calls.find(call=>call.name==='pajang_assessment_share');
  assert.deepEqual(call.args,{p_person:'member-a',p_test:typeTest.id,p_revision:1,p_version:1,p_share:true,p_sensitive_consent:true});
  assert.equal(f.stateFor('member-a').results[0].typeCode,'INTJ');
  await f.click('결과 삭제');assert.equal(f.stateFor('member-a').results.length,1);
  await f.click('삭제하기');await f.until(()=>f.byText('검사하기'));assert.equal(f.stateFor('member-a').results.length,0);
});

test('direct selection preserves large nonconsecutive server revisions through sharing, editing and deletion',async t=>{
  const revisions=[1000000007,1000000031,1000000089,1000000141,1000000179];
  const expected=[...revisions];
  const f=await fixture(t,{intercept:async(name,args,next)=>{
    if(name==='pajang_assessment_type_select'||name==='pajang_assessment_share'){
      const response=await next(),revision=revisions.shift();
      response.data.revision=revision;f.stateFor('member-a').results[0].revision=revision;
      return response;
    }
  }});
  const publish=async()=>{
    await f.click('공개하고 추천받기');
    f.w.document.querySelector('.assessment-confirm input[type=checkbox]').click();
    await f.until(()=>!f.byText('공개하기').disabled);
    await f.click('공개하기');await f.until(()=>f.byText('비공개로 바꾸기'));
  };
  await f.open();await f.save('INTJ');await publish();
  await f.click('비공개로 바꾸기');await f.until(()=>f.byText('공개하고 추천받기'));
  await f.click('유형 변경');await f.save('ENFP');await publish();
  await f.click('결과 삭제');await f.click('삭제하기');await f.until(()=>f.byText('검사하기'));
  const mutations=f.calls.filter(call=>['pajang_assessment_type_select','pajang_assessment_share','pajang_assessment_delete'].includes(call.name));
  assert.deepEqual(mutations.map(call=>call.args.p_revision),[0,...expected]);
  assert.deepEqual(mutations.map(call=>call.name),['pajang_assessment_type_select','pajang_assessment_share',
    'pajang_assessment_share','pajang_assessment_type_select','pajang_assessment_share','pajang_assessment_delete']);
  assert.equal(f.stateFor('member-a').results.length,0);
});

test('a scored questionnaire forwards large server revisions unchanged to publication and deletion',async t=>{
  const savedRevision=1000000999,sharedRevision=1000002013;
  const f=await fixture(t,{intercept:async(name,args,next)=>{
    if(name==='pajang_assessment_save'||name==='pajang_assessment_share'){
      const response=await next(),revision=name==='pajang_assessment_save'?savedRevision:sharedRevision;
      response.data.revision=revision;f.stateFor('member-a').results[0].revision=revision;
      return response;
    }
  }});
  await f.open();await f.click('검사 시작');await f.finishQuestions();
  await f.click('공개하고 추천받기');
  f.w.document.querySelector('.assessment-confirm input[type=checkbox]').click();
  await f.until(()=>!f.byText('공개하기').disabled);
  await f.click('공개하기');await f.until(()=>f.byText('비공개로 바꾸기'));
  await f.click('결과 삭제');await f.click('삭제하기');await f.until(()=>f.byText('검사하기'));
  assert.equal(f.calls.find(call=>call.name==='pajang_assessment_share').args.p_revision,savedRevision);
  assert.equal(f.calls.find(call=>call.name==='pajang_assessment_delete').args.p_revision,sharedRevision);
  assert.equal(f.stateFor('member-a').results.length,0);
});

test('failed direct saves keep the selected type and retry the same revision without a false result',async t=>{
  let failures=1;
  const f=await fixture(t,{intercept:async(name)=>{if(name==='pajang_assessment_type_select'&&failures-->0)return {error:{message:'선택을 저장하지 못했어요. 다시 시도해 주세요.'}};}});
  await f.open();await f.choose('ENTP');await f.click('확인');await f.until(()=>f.w.document.querySelector('[role=alert]'));
  assert.equal(f.stateFor('member-a').results.length,0);assert.equal(f.picker().value,'ENTP');assert.equal(f.byText('확인').disabled,false);
  assert.equal(f.toasts.length,0);assert.equal(f.w.document.querySelector('.assessment-result'),null);
  await f.click('확인');await f.until(()=>f.w.document.querySelector('.assessment-result'));
  const calls=f.calls.filter(call=>call.name==='pajang_assessment_type_select');assert.equal(calls.length,2);assert.deepEqual(calls[0].args,calls[1].args);
});

test('a background refresh cannot silently authorize a stale direct selection to overwrite a newer result',async t=>{
  const f=await fixture(t,{results:[manual('INFP',4)]});f.render();await f.click('내 결과 보기');await f.click('유형 변경');await f.choose('ENTP');
  f.stateFor('member-a').results=[manual('INTJ',5)];f.render('hub',{revision:1});
  await f.until(()=>f.calls.filter(call=>call.name==='pajang_assessments').length===2);await tick();await tick();
  await f.click('확인');await f.until(()=>f.w.document.querySelector('[role=alert]'));
  assert.match(f.w.document.querySelector('[role=alert]').textContent,/결과가 변경/);
  assert.equal(f.picker().value,'ENTP');assert.equal(f.stateFor('member-a').results[0].typeCode,'INTJ');
  assert.equal(f.w.document.querySelector('.assessment-result'),null);
  await f.click('확인');
  const calls=f.calls.filter(call=>call.name==='pajang_assessment_type_select');assert.equal(calls.length,2);
  assert.ok(calls.every(call=>call.args.p_revision===4),'a retry does not adopt a newer revision without leaving the edit');
  await f.click('목록 새로 확인');await f.click('내 결과 보기');await f.click('유형 변경');await f.until(f.picker);
  assert.equal(f.picker().value,'INTJ');await f.save('ENTP');
  assert.deepEqual(f.calls.filter(call=>call.name==='pajang_assessment_type_select').at(-1).args,{p_person:'member-a',p_type:'ENTP',p_revision:5});
  assert.equal(f.stateFor('member-a').results[0].revision,6);
});

test('changing a saved questionnaire result uses its revision, warns before replacement and returns to private selection',async t=>{
  const previous=scored(Object.fromEntries(typeTest.questions.map(q=>[q.id,3])),7);previous.shared=true;previous.sharedUntil='2027-12-01T08:00:00Z';
  const f=await fixture(t,{results:[previous]});f.render();await f.click('내 결과 보기');await f.click('다시 검사');await f.until(f.picker);
  assert.match(f.w.document.querySelector('.assessment-introduction').textContent,/기존.*(결과|답변)|저장된.*결과/);
  await f.save('ESFJ');
  assert.deepEqual(f.calls.find(call=>call.name==='pajang_assessment_type_select').args,{p_person:'member-a',p_type:'ESFJ',p_revision:7});
  const result=f.stateFor('member-a').results[0];assert.equal(result.revision,8);assert.equal(result.shared,false);assert.deepEqual(result.answers,{});assert.deepEqual(result.scores,[]);
  assert.ok(f.byText('공개하고 추천받기'));
  await f.click('유형 변경');await f.until(f.picker);assert.equal(f.picker().value,'ESFJ');
  await f.save('ISFP');
  const calls=f.calls.filter(call=>call.name==='pajang_assessment_type_select');
  assert.deepEqual(calls[1].args,{p_person:'member-a',p_type:'ISFP',p_revision:8});
  assert.equal(f.stateFor('member-a').results[0].revision,9);
});

test('a selected type can return to the forty-question flow with real answers and scored axes',async t=>{
  const f=await fixture(t,{results:[manual('INTP',4)]});f.render();await f.click('내 결과 보기');await f.click('질문으로 검사');
  await f.finishQuestions();
  const saved=f.calls.find(call=>call.name==='pajang_assessment_save');assert.equal(Object.keys(saved.args.p_answers).length,40);
  assert.ok(Object.values(saved.args.p_answers).every(value=>value===3));assert.equal(saved.args.p_person,'member-a');
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_type_select'),false);
  const result=f.stateFor('member-a').results[0];assert.equal(result.inputMethod,undefined);assert.equal(result.typeCode,undefined);
  assert.equal(result.revision,5);assert.equal(result.shared,false);assert.equal(result.scores.length,4);
  assert.equal(f.w.document.querySelector('.assessment-type-profile h4').textContent,'XXXX');assert.equal(f.w.document.querySelectorAll('meter').length,4);
});

test('duplicate taps start one save and a late response never moves another account into the first account result',async t=>{
  let release;const f=await fixture(t,{intercept:async(name,args,next)=>{
    if(name==='pajang_assessment_type_select'){await new Promise(resolve=>release=resolve);return next();}
  }});
  await f.open();await f.choose('ENFJ');const button=f.byText('확인');button.click();button.click();
  await f.until(()=>release);assert.equal(f.calls.filter(call=>call.name==='pajang_assessment_type_select').length,1);
  assert.equal(f.picker().disabled,true);assert.equal(f.byText('검사 시작').disabled,true);
  f.render('hub',{station:{me:{id:'member-b'},day:'2026-12-01',authenticated:true}});await f.until(()=>f.byText('검사하기'));
  release();await tick();await tick();
  assert.equal(f.w.document.querySelector('.assessment-result'),null);assert.equal(f.stateFor('member-b').results.length,0);
  assert.equal(f.toasts.length,0);assert.equal(f.changes.length,0);
  await f.click('검사하기');await f.until(f.picker);assert.equal(f.picker().value,'');
});

test('published self-selected types identify their source and do not invent measured axes in peer profiles',async t=>{
  const f=await fixture(t);f.render('peer',{person:'peer',viewer:'member-a'});
  await f.until(()=>f.w.document.querySelector('.assessment-peer-test'));
  const peer=f.w.document.querySelector('.assessment-peer-test');
  assert.match(peer.textContent,/직접 선택한 MBTI/);assert.match(peer.textContent,/ENFJ/);
  assert.equal(peer.querySelector('meter'),null);assert.equal(peer.querySelector('.assessment-type-axes'),null);
  assert.equal(peer.querySelector('.assessment-source'),null,'self-report is not attributed to the IPIP questionnaire');
  assert.doesNotMatch(peer.textContent,/이번 응답의 유형 요약/);
  assert.equal(f.calls.some(call=>/select|save|share/.test(call.name)),false);
});

test('a stopped type assessment cannot open a new picker or replace an existing result',async t=>{
  const f=await fixture(t,{enabled:false});f.render();await f.until(()=>f.byText('잠시 쉬는 검사'));
  assert.equal(f.byText('잠시 쉬는 검사').disabled,true);f.byText('잠시 쉬는 검사').click();await tick();assert.equal(f.picker(),null);
  f.stateFor('member-a').results=[manual('ISTJ',3)];f.render('hub',{revision:1});await f.click('내 결과 보기');
  assert.equal(f.byText('유형 변경').disabled,true);assert.equal(f.byText('질문으로 검사').disabled,true);
  assert.equal(f.calls.some(call=>call.name==='pajang_assessment_type_select'),false);
});
