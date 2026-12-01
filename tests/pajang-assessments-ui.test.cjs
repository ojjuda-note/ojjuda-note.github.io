const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {JSDOM,VirtualConsole}=require('jsdom');
const esbuild=require('../features/pajang/node_modules/esbuild');
const root=path.resolve(__dirname,'..');
const definitions=JSON.parse(fs.readFileSync(path.join(root,'features/pajang/assessments/catalog.json'),'utf8'));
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
      const result=state.results.find(x=>x.testId===args.p_test);assert.equal(args.p_revision,result.revision);result.revision++;result.shared=args.p_share;result.sharedUntil=args.p_share?'2027-12-01T05:00:00Z':null;return {data:structuredClone(result)};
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
      const q=def.questions[index];await until(()=>w.document.querySelector('h3#assessment-question-title')?.textContent===q.text);
      if(q.required!==false||values[q.id]!=null){const scale=q.scale??def.scale;const value=values[q.id]??scale.min;const input=w.document.querySelector(`input[type=radio][value="${value}"]`);input.click();await new Promise(resolve=>setTimeout(resolve,0));}
      if(index<def.questions.length-1)await click(q.required===false&&values[q.id]==null?'건너뛰기':'다음');
    }
    await click('결과 저장하고 보기');
  };
  return {w,state,calls,station,render,byText,until,click,finishQuestions};
}

test('clinical flow requires explicit consent, preserves optional source item, and shows q9 support without exposing sharing',async t=>{
  const f=await fixture(t,{catalog:definitions.filter(x=>x.id==='phq9')});f.render();await f.click('마음 건강');await f.click('검사하기');
  assert.equal(f.byText('검사 시작').disabled,true);
  f.w.document.querySelector('input[type=checkbox]').click();await f.until(()=>!f.byText('검사 시작').disabled);await f.click('검사 시작');
  await f.finishQuestions('phq9',{q9:1});await f.until(()=>f.byText('다시 검사'));
  const call=f.calls.find(x=>x.name==='pajang_assessment_save');assert.equal(call.args.p_sensitive_consent,true);assert.equal(call.args.p_person,'member-a');
  assert.equal(Object.keys(call.args.p_answers).length,9);assert.equal(call.args.p_answers.q9,1);assert.equal(f.state.results[0].scores[0].raw,1);
  assert.ok(f.w.document.querySelector('a[href="tel:+82109?oai_link_source=model_response_hotline"]'));
  assert.equal(f.byText('공개하고 추천받기'),undefined);assert.match(f.w.document.body.textContent,/본인만 볼 수/);
});

test('personality results save privately, publish only after consent, revoke on retest, and delete from the result list',async t=>{
  const def=definitions.find(x=>x.id==='ipip_love');const f=await fixture(t,{catalog:[def]});f.render();await f.click('검사하기');await f.click('검사 시작');
  await f.finishQuestions(def.id,Object.fromEntries(def.questions.map(q=>[q.id,3])));await f.until(()=>f.byText('공개하고 추천받기'));
  assert.equal(f.state.results[0].shared,false);await f.click('공개하고 추천받기');assert.equal(f.byText('공개하기').disabled,true);
  f.w.document.querySelector('input[type=checkbox]').click();await f.until(()=>!f.byText('공개하기').disabled);await f.click('공개하기');await f.until(()=>f.byText('비공개로 바꾸기'));
  const published=f.calls.find(x=>x.name==='pajang_assessment_share');assert.equal(published.args.p_sensitive_consent,true);assert.equal(published.args.p_version,1);assert.equal(published.args.p_person,'member-a');
  await f.click('다시 검사');await f.click('검사 시작');await f.finishQuestions(def.id);await f.until(()=>f.byText('공개하고 추천받기'));assert.equal(f.state.results[0].shared,false);
  await f.click('결과 삭제');assert.equal(f.state.results.length,1);await f.click('삭제하기');await f.until(()=>f.byText('검사하기'));assert.equal(f.state.results.length,0);
});

test('failed saves retain answers for a real retry and never show a false saved result',async t=>{
  const def=definitions.find(x=>x.id==='ipip_love');const f=await fixture(t,{catalog:[def],failSave:true});f.render();await f.click('검사하기');await f.click('검사 시작');await f.finishQuestions(def.id);
  await f.until(()=>f.w.document.querySelector('[role=alert]'));assert.equal(f.state.results.length,0);assert.equal(f.byText('다시 검사'),undefined);
  await f.click('결과 저장하고 보기');await f.until(()=>f.byText('다시 검사'));assert.equal(f.calls.filter(x=>x.name==='pajang_assessment_save').length,2);
  assert.deepEqual(f.calls.filter(x=>x.name==='pajang_assessment_save').map(x=>x.args.p_answers)[0],f.calls.filter(x=>x.name==='pajang_assessment_save').map(x=>x.args.p_answers)[1]);
});

test('account change discards pending private reads and questionnaire drafts',async t=>{
  let pending;let first=true;const def=definitions.find(x=>x.id==='ipip_love');
  const f=await fixture(t,{catalog:[def],reader:async name=>{if(name==='pajang_assessments'&&first){first=false;return await new Promise(resolve=>pending=resolve);}}});
  f.render();await f.until(()=>pending);f.render('hub',{station:{...f.station,me:{id:'member-b'}}});await f.until(()=>f.byText('검사하기'));
  pending({catalog:[],results:[],intro:{body:'previous private account'}});await new Promise(resolve=>setTimeout(resolve,20));assert.doesNotMatch(f.w.document.body.textContent,/previous private account/);assert.ok(f.byText('검사하기'));
});

test('peer score displays consume server inline metadata and compare only supplied shared results',async t=>{
  const def=definitions.find(x=>x.id==='ipip_love');const score={id:def.dimensions[0].id,label:def.dimensions[0].label,raw:27,min:9,max:45,position:50};
  const f=await fixture(t,{reader:async name=>name==='pajang_assessment_peer'?{intro:{body:'반가워요'},results:[{testId:def.id,version:1,title:def.title,dimensions:def.dimensions,source:def.source,clinical:false,scores:[score]}],comparison:[{testId:def.id,title:def.title,scores:[{...score,mine:30,peer:27}]}]}:undefined});
  f.render('peer',{person:'member-b',viewer:'member-a'});await f.until(()=>f.w.document.querySelector('.assessment-peer-test'));
  assert.equal(f.w.document.querySelector('.assessment-peer-test summary').textContent,def.title);assert.match(f.w.document.querySelector('.assessment-peer-comparison').textContent,/나 30 \/ 상대 27점/);assert.equal(f.w.document.querySelector('meter').min,9);assert.equal(f.w.document.querySelector('meter').max,45);
});

test('recommendations start with actual shared-test API and empty state opens the assessment hub',async t=>{
  let opened=0;const f=await fixture(t);f.render('matches',{onPeople:()=>{},onProfile:()=>{},onSignal:()=>{},onChat:()=>{},onAssessments:()=>opened++});
  await f.click('성향검사 시작하기');assert.equal(opened,1);assert.ok(f.calls.some(x=>x.name==='pajang_assessment_matches'&&x.args.p_gender==='all'));assert.equal(f.calls.some(x=>x.name==='pajang_match_people'),false);
});
