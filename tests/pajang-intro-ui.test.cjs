const assert=require('node:assert/strict');
const path=require('node:path');
const {createRequire}=require('node:module');
const test=require('node:test');
const {JSDOM}=require('jsdom');

const feature=path.resolve(__dirname,'../features/pajang');
const {build}=createRequire(path.join(feature,'package.json'))('esbuild');
const turn=()=>new Promise(resolve=>setTimeout(resolve,10));
const wait=async(check,message='condition should be met')=>{
  for(let i=0;i<300;i++){if(check())return;await turn();}
  assert.ok(check(),message);
};
const clone=value=>JSON.parse(JSON.stringify(value));
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};

let bundle;
function program(){
  bundle??=build({stdin:{resolveDir:feature,loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import StationApp from './src/app/station-app';
    let root;
    window.mountStationApp=()=>{root=createRoot(document.getElementById('root'));root.render(<StationApp initialStation={window.stationState}/>);};
    window.unmountStationApp=()=>{root?.unmount();root=null;};
    window.mountStationApp();
  `},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"'}}).then(result=>result.outputFiles[0].text);
  return bundle;
}

async function fixture(t,{intro=null,maskBody=body=>body}={}){
  const dom=new JSDOM('<!doctype html><header class="pajang-mast"><button data-notifications-open><span data-notification-dot hidden></span></button><button data-ju-charge-open><span data-pajang-balance>129,447</span></button></header><div id="root"></div>',
    {url:'https://intro.test/features/pajang/station.html',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;
  w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){if(this.open){this.open=false;this.dispatchEvent(new w.Event('close'));}};
  w.OjjudaLocation={acceptPreference(){},subscribe(){return ()=>{};}};
  w.pajangArt={};
  const me={id:'pajang-me',name:'보리',region:'서울특별시',interest:'book',avatarId:101,gender:'male'};
  const state={day:'2026-11-30',slot:'pm',nextAt:new Date(Date.now()+3600000).toISOString(),
    question:{id:1,q:['오늘의 질문']},me,people:[],signals:[],messages:[],authenticated:true,
    remaining:2,freeRemaining:2,paidRemaining:0,purchasingEnabled:true,
    locationEnabled:false,locationVersion:0,radarOn:false};
  const intros=new Map([[me.id,intro]]),calls=[],unknown=new Set();
  let handler=null;
  const db={auth:{getSession:async()=>({data:{session:{access_token:'member-token',user:{id:'account-one',is_anonymous:false}}},error:null}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    async rpc(name,args={}){
      calls.push({name,args:clone(args)});
      const intercepted=handler?await handler(name,args):undefined;
      if(intercepted!==undefined)return intercepted;
      let payload;
      if(name==='pajang_member')payload=state;
      else if(name==='pajang_balance_day')payload={day:state.day,questionIndex:1,today:state.day,mine:{},
        total:0,skipped:0,choices:[0,1,2,3].map(index=>({index,count:0})),
        same:{count:0,items:[]},other:{count:0,items:[]},remaining:state.remaining};
      else if(name==='pajang_balance_feed')payload={day:state.day,questionIndex:1,mine:{choice:null},
        items:[],total:0,next:null,remaining:state.remaining};
      else if(name==='pajang_assessments')payload={catalog:[],results:[],intro:intros.get(state.me.id)??null};
      else if(name==='pajang_assessment_intro_save'){
        assert.equal(args.p_person,state.me.id,'writes include the current Pajang person');
        payload={body:maskBody(args.p_body),updatedAt:'2026-12-01T00:00:00+00:00'};
        intros.set(args.p_person,payload);
      }else if(name==='pajang_assessment_intro_delete'){
        assert.equal(args.p_person,state.me.id,'deletion includes the current Pajang person');
        intros.set(args.p_person,null);payload={deleted:true};
      }else if(name==='pajang_pick_days')payload={today:state.day,firstDay:'2026-11-17',items:[]};
      else if(name==='pajang_pick_day')payload={day:args?.p_day??state.day,today:state.day,kind:'balance',
        questionIndex:1,choices:[],questions:[],total:0,offset:0,next:null,items:[]};
      else if(name==='pajang_match_people')payload={day:state.day,windowDays:30,items:[],total:0,next:null};
      else if(name==='pajang_assessment_matches')payload={items:[],total:0,next:null};
      else if(name==='pajang_match_of')payload={percent:null,common:0,agree:0};
      else if(name==='is_admin')payload=false;
      else{unknown.add(name);return {data:null,error:null};}
      return {data:clone(payload),error:null};
    }};
  w.stationState=state;w.OjjudaGetClient=async()=>db;w.eval(await program());
  t.after(()=>{w.unmountStationApp();w.close();});
  const select=selector=>w.document.querySelector(selector);
  const tab=label=>[...w.document.querySelectorAll('.feed-tabs [role=tab]')].find(button=>button.textContent===label);
  const openIntro=async()=>{const button=tab('성향검사');assert.ok(button,'the assessment hub tab should render');button.click();
    await wait(()=>select('.assessment-intro'));select('.assessment-intro').open=true;await turn();};
  const type=(field,value)=>{
    const setter=Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set;
    setter.call(field,value);field.dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  await wait(()=>select('.balance-hero'));
  return {w,state,calls,unknown,tab,openIntro,type,select,
    introCalls:name=>calls.filter(call=>call.name===name),
    mine:()=>intros.get(state.me.id)??null,setHandler:value=>{handler=value;},
    async switchMember(id,body){
      w.unmountStationApp();state.me={...state.me,id};intros.set(id,body?{body}:null);
      w.stationState=state;w.mountStationApp();await wait(()=>select('.balance-hero'));
    }};
}

test('the 성향검사 hub loads lazily and preserves the existing introduction without the retired community board',async t=>{
  const body='예전에 남긴 소개예요.\n책과 산책, ❤️❤️도 그대로 남겨요.';
  const f=await fixture(t,{intro:{body,updatedAt:'2026-11-30T00:00:00+00:00'}});
  const tabs=[...f.w.document.querySelectorAll('.feed-tabs [role=tab]')];
  assert.deepEqual(tabs.map(button=>button.textContent),['모두의 선택','성향검사']);
  assert.equal(tabs[0].getAttribute('aria-selected'),'true');
  assert.equal(f.introCalls('pajang_assessments').length,0,'private state waits for the assessment tab');
  await f.openIntro();
  assert.equal(f.select('#feed-panel-balance').hidden,true);
  assert.equal(f.select('#feed-panel-intro').hidden,false);
  assert.equal(f.tab('성향검사').getAttribute('aria-selected'),'true');
  assert.equal(f.select('.assessment-intro summary').textContent,'짧은 소개 수정');
  assert.equal(f.select('#assessment-intro-body').value,body);
  assert.deepEqual(f.introCalls('pajang_assessments')[0].args,{});
  assert.equal(f.select('.assessment-intro button[type=submit]').disabled,true);
  assert.equal(f.select('#intros, .introcard'),null);
  assert.equal(f.introCalls('pajang_intros_list').length,0);
  assert.equal(f.introCalls('pajang_assessment_intro_save').length,0,'opening preserved text does not rewrite it');
  assert.equal(f.unknown.size,0,'no unexpected RPC was requested: '+[...f.unknown]);
});

test('the short introduction enforces 300 characters and saves through the person-scoped RPC',async t=>{
  const f=await fixture(t);await f.openIntro();
  const field=f.select('#assessment-intro-body'),submit=f.select('.assessment-intro button[type=submit]');
  assert.equal(f.select('.assessment-intro summary').textContent,'짧은 소개 남기기');
  assert.equal(field.getAttribute('maxlength'),'300');assert.equal(submit.disabled,true);
  f.type(field,'가'.repeat(301));await wait(()=>f.select('.assessment-intro .counter').textContent==='301 / 300');
  assert.equal(submit.disabled,true,'over-limit introductions cannot be submitted');
  const body='가'.repeat(300);f.type(field,body);await wait(()=>!submit.disabled);
  f.select('.assessment-intro form').requestSubmit();
  await wait(()=>f.select('.assessment-intro summary').textContent==='짧은 소개 수정');
  assert.deepEqual(f.introCalls('pajang_assessment_intro_save').map(call=>call.args),[{p_person:'pajang-me',p_body:body}]);
  assert.equal(f.mine().body,body);assert.equal(f.select('#assessment-intro-body').value,body);
  assert.equal(f.select('.assessment-intro button[type=submit]').disabled,true,'the saved text is no longer dirty');
  assert.match(f.select('.toast').textContent,/소개글을 저장했어요/);
});

test('a saved mask counts as one character and remains editable at the 300-character boundary',async t=>{
  const original='가'.repeat(299)+'❤️❤️';const f=await fixture(t,{intro:{body:original}});await f.openIntro();
  const field=f.select('#assessment-intro-body');
  assert.equal(field.value,original);assert.equal(f.select('.assessment-intro .counter').textContent,'300 / 300');
  assert.equal(field.maxLength,303,'HTML UTF-16 allowance preserves the four-unit saved mask');
  assert.equal(f.select('.assessment-intro button[type=submit]').disabled,true);
  const edited='나'+original.slice(1);f.type(field,edited);await wait(()=>!f.select('.assessment-intro button[type=submit]').disabled);
  f.select('.assessment-intro form').requestSubmit();await wait(()=>f.mine()?.body===edited);
  await wait(()=>f.select('.assessment-intro button[type=submit]').disabled&&!f.select('#assessment-intro-body').disabled);
  assert.equal(f.introCalls('pajang_assessment_intro_save')[0].args.p_body,edited);
  assert.equal(f.select('#assessment-intro-body').value,edited);
});

test('editing reloads the server-saved masked text while retaining the surrounding introduction',async t=>{
  const f=await fixture(t,{intro:{body:'처음 남긴 소개예요.'},maskBody:body=>body.replaceAll('가려질말','❤️❤️')});
  await f.openIntro();assert.equal(f.select('.assessment-intro button[type=submit]').disabled,true);
  f.type(f.select('#assessment-intro-body'),'산책과 가려질말, 책을 좋아해요.');
  await wait(()=>!f.select('.assessment-intro button[type=submit]').disabled);
  f.select('.assessment-intro form').requestSubmit();
  await wait(()=>f.select('#assessment-intro-body').value==='산책과 ❤️❤️, 책을 좋아해요.');
  assert.deepEqual(f.introCalls('pajang_assessment_intro_save')[0].args,{p_person:'pajang-me',p_body:'산책과 가려질말, 책을 좋아해요.'});
  assert.equal(f.mine().body,'산책과 ❤️❤️, 책을 좋아해요.');
  assert.equal(f.introCalls('pajang_assessments').length,2,'the canonical saved value comes from a fresh state read');
});

test('deleting an introduction requires explicit confirmation and preserves it on cancel',async t=>{
  const f=await fixture(t,{intro:{body:'삭제하기 전 소개예요.'}});await f.openIntro();
  const deleteButton=()=>[...f.select('.assessment-intro form').querySelectorAll('button')].find(button=>button.textContent==='삭제');
  deleteButton().click();await wait(()=>f.select('.assessment-intro .assessment-confirm'));
  assert.equal(f.introCalls('pajang_assessment_intro_delete').length,0);
  f.select('.assessment-confirm .textbtn').click();await wait(()=>!f.select('.assessment-intro .assessment-confirm'));
  assert.equal(f.mine().body,'삭제하기 전 소개예요.');
  deleteButton().click();await wait(()=>f.select('.assessment-intro .assessment-confirm'));
  f.select('.assessment-intro .assessment-confirm .secondary').click();
  await wait(()=>f.select('.assessment-intro summary').textContent==='짧은 소개 남기기');
  assert.deepEqual(f.introCalls('pajang_assessment_intro_delete').map(call=>call.args),[{p_person:'pajang-me'}]);
  assert.equal(f.mine(),null);await wait(()=>f.select('#assessment-intro-body').value==='');
  assert.match(f.select('.toast').textContent,/소개글을 삭제했어요/);
});

test('a pending save cannot duplicate and a failed save keeps the draft for retry',async t=>{
  const gate=deferred(),f=await fixture(t);await f.openIntro();
  f.setHandler(name=>name==='pajang_assessment_intro_save'?gate.promise:undefined);
  f.type(f.select('#assessment-intro-body'),'다시 저장할 소개');await wait(()=>!f.select('.assessment-intro button[type=submit]').disabled);
  const form=f.select('.assessment-intro form');form.requestSubmit();form.requestSubmit();
  await wait(()=>f.introCalls('pajang_assessment_intro_save').length===1);
  assert.equal(f.select('#assessment-intro-body').disabled,true);
  gate.resolve({data:null,error:{code:'network',message:'연결을 확인해 주세요.'}});
  await wait(()=>f.select('.assessment-intro [role=alert]'));
  assert.equal(f.mine(),null);assert.equal(f.select('#assessment-intro-body').value,'다시 저장할 소개');
  assert.equal(f.select('.toast'),null,'a rejected write must not show a saved toast');
  f.setHandler(null);f.select('.assessment-intro form').requestSubmit();
  await wait(()=>f.select('.assessment-intro summary').textContent==='짧은 소개 수정');
  assert.equal(f.introCalls('pajang_assessment_intro_save').length,2);
  assert.deepEqual(f.introCalls('pajang_assessment_intro_save')[0].args,f.introCalls('pajang_assessment_intro_save')[1].args);
});

test('a stale introduction save cannot update or notify a newly mounted member',async t=>{
  const gate=deferred(),f=await fixture(t);await f.openIntro();
  f.setHandler(name=>name==='pajang_assessment_intro_save'?gate.promise:undefined);
  f.type(f.select('#assessment-intro-body'),'이전 회원이 작성한 소개');await wait(()=>!f.select('.assessment-intro button[type=submit]').disabled);
  f.select('.assessment-intro form').requestSubmit();await wait(()=>f.introCalls('pajang_assessment_intro_save').length===1);
  assert.equal(f.introCalls('pajang_assessment_intro_save')[0].args.p_person,'pajang-me');
  await f.switchMember('pajang-other','새 회원의 기존 소개');await f.openIntro();
  const reads=f.introCalls('pajang_assessments').length;
  gate.resolve({data:{body:'이전 회원이 작성한 소개'},error:null});await turn();await turn();
  assert.equal(f.select('#assessment-intro-body').value,'새 회원의 기존 소개');
  assert.equal(f.select('.toast'),null);
  assert.equal(f.introCalls('pajang_assessments').length,reads,'a stale completion does not reload the next member');
});
