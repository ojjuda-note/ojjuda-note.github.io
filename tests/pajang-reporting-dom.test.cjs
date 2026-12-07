const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {JSDOM,VirtualConsole}=require('jsdom');
const root=path.resolve(__dirname,'..');
const program=require('../features/pajang/node_modules/esbuild').buildSync({
  entryPoints:[path.join(root,'features/pajang/src/main.tsx')],bundle:true,write:false,format:'iife',platform:'browser',
  jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}
}).outputFiles[0].text;
// JSDOM does not load styles here. Preload the actual helper URLs so changing
// a cache key cannot leave support waiting for a stylesheet load event forever.
const supportSource=fs.readFileSync(path.join(root,'features/pajang/src/lib/account-support.mjs'),'utf8');
const supportStyles=[...supportSource.matchAll(/\bloadStyle\(\s*(['"])([^'"]+)\1\s*\)/g)].map(match=>match[2]);
const supportPaths=supportStyles.map(href=>new URL(href,'https://ojjuda.test').pathname);
assert.deepEqual(supportPaths,['/note/support.css','/features/pajang/support.css'],'preload both actual support styles');
for(const pathname of supportPaths)assert.ok(fs.statSync(path.join(root,pathname)).isFile(),'support stylesheet exists: '+pathname);

// Exercise the built React member program with real DOM/history events. The
// network boundary is an in-memory member fixture, never a live user account.
function fixture(t,url='https://ojjuda.test/features/pajang/station.html',{admin=false,radar=false,hidden=false,outfits=null}={}){
  const errors=[];
  const console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM('<!doctype html><div id="station"></div>',{url,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console});
  const w=dom.window;
  t.after(()=>dom.window.close());
  w.scrollTo=(_x,y)=>{w.scrollY=y;w.dispatchEvent(new w.Event('scroll'));};
  w.HTMLElement.prototype.scrollIntoView=function(){};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  for(const href of supportStyles){
    const link=w.document.createElement('link');link.rel='stylesheet';link.href=href;
    Object.defineProperty(link,'sheet',{value:{}});w.document.head.append(link);
  }
  const me={id:'me',name:'보리',gender:'male',avatarId:200,interest:'book',body:'내 답변',at:1};
  const peer={id:'peer',name:'라온',avatarId:9,interest:'walk',body:'함께 걸어요.',at:1,range:3,bearing:315};
  if(outfits){[me.avatarId,peer.avatarId]=outfits;}
  if(hidden){
    Object.assign(me,{gender:null,avatarId:201});
    Object.assign(peer,{gender:null,avatarId:201});
  }
  const sameCell=radar?['도담','소담'].map((name,i)=>({id:'nearby'+i,name,interest:'book',body:'같은 동네에서 책을 읽어요.',range:1,sameCell:true})):[];
  const state={day:'2026-11-19',slot:'am',question:{id:1,q:['오늘은 무엇을 하고 싶나요?']},nextAt:new Date(Date.now()+3600000).toISOString(),
    me,people:[peer,...sameCell],signals:[{src:'me',dst:'peer'},{src:'peer',dst:'me'}],messages:[],remaining:3,authenticated:true,
    locationEnabled:radar,locationVersion:0,locationChecked:radar,radarOn:radar};
  const row={...peer,peer:peer.id,day:state.day,slot:state.slot,question:'오늘은 무엇을 하고 싶나요?',own:false,sent:true,received:true};
  w.pajangState=state;w.pajangArt={};
  w.OjjudaLocation={acceptPreference(){},subscribe(){return ()=>{};}};
  const calls=[],authListeners=new Set();
  let finishInquiry,inquiryError=null,session={access_token:'test-member-token',user:{id:'auth-member',is_anonymous:false}};
  const db={auth:{
    getSession:async()=>({data:{session}}),
    getUser:async()=>({data:{user:session?.user||null}}),
    onAuthStateChange(listener){authListeners.add(listener);return {data:{subscription:{unsubscribe(){authListeners.delete(listener);}}}};}
  },from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{nickname:'보리'}})})})}),
  schema:()=>({rpc:(name,params)=>{
    const call={name,params,headers:{}};calls.push(call);
    let result;
    if(name==='get_note_state')result=Promise.resolve({data:{}});
    else if(name==='list_my_inquiries'){assert.equal(params.p_app,'pajang');result=Promise.resolve({data:[]});}
    else if(name==='submit_inquiry')result=new Promise(resolve=>{finishInquiry=()=>resolve({data:inquiryError?null:params.p_request_id,error:inquiryError});});
    else throw Error('Unexpected support operation '+name);
    result.setHeader=(key,value)=>{call.headers[key]=value;return result;};
    result.abortSignal=()=>result;
    return result;
  }}),rpc:(name,params)=>{
    calls.push({name,params});let data;
    if(name==='pajang_member')data=params.p_action==='thread'?state.messages:state;
    else if(name==='pajang_discovery_feed')data={items:[row],nextCursor:null,total:1,remaining:3};
    else if(name==='pajang_balance_day')data={day:state.day,questionIndex:346,today:state.day,mine:{},
      total:1,skipped:0,choices:[{index:0,count:1},{index:1,count:0}],same:{count:0,items:[]},
      other:{count:1,items:[{...peer,choice:1,reason:'',sent:true,received:true}]},remaining:3};
    else if(name==='pajang_balance_feed')data={day:state.day,questionIndex:346,mine:{},
      items:[{...peer,choice:0,reason:'함께 걸어요.',sent:true,received:true,at:'2026-11-19T09:00:00.000+00:00'}],
      total:1,next:null,remaining:3};
    else if(name==='pajang_balance_signal'){state.remaining-=1;data={sent:true,match:true,remaining:state.remaining};}
    else if(name==='pajang_assessments')data={person:me.id,catalog:[],results:[],intro:null};
    else if(name==='pajang_assessment_matches')data={items:[],total:0,next:null};
    else if(name==='pajang_assessment_peer')data={person:params.p_peer,intro:null,results:[],comparison:[],match:null};
    else if(name==='pajang_pick_days')data={today:state.day,firstDay:state.day,items:[]};
    else if(name==='pajang_exchange')data={myCount:0,peerCount:0,eligible:false,profile:'none',photos:'none'};
    else if(name==='is_admin')data=admin;
    else throw Error('Unexpected member operation '+name);
    const result=Promise.resolve({data:structuredClone(data)});result.abortSignal=()=>result;return result;
  }};
  w.OjjudaGetClient=async()=>db;
  w.eval(program);
  const byText=(selector,text)=>[...w.document.querySelectorAll(selector)].find(el=>el.textContent.trim()===text);
  async function until(check){
    for(let i=0;i<100;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,10));}
    assert.fail('DOM condition not reached: '+check.toString()+'\n'+w.document.body.textContent);
  }
  async function click(selector,text){const element=byText(selector,text);assert.ok(element,'control '+text);element.click();await new Promise(resolve=>setTimeout(resolve,10));}
  function signOut(){session=null;for(const listener of authListeners)listener('SIGNED_OUT',null);}
  return {w,errors,calls,authListeners,signOut,messages:state.messages,setInquiryError:error=>{inquiryError=error;},finishInquiry:()=>finishInquiry(),byText,until,click,menu:label=>click('nav a',label),modal:()=>w.document.querySelector('dialog[open]')};
}

test('profile and answer report buttons submit visible target metadata without blocking the peer',async t=>{
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html#answers'),{w}=f;
  await f.until(()=>f.byText('#answers .person strong','라온'));
  await f.click('#answers .person strong','라온');await f.until(()=>f.modal());
  await f.click('dialog button','이 답변 신고');
  await f.until(()=>f.byText('dialog button','신고하기')&&!f.byText('dialog button','신고하기').disabled);
  assert.equal(w.document.querySelectorAll('dialog[open]').length,1,'report replaces the profile dialog');
  const report=w.document.querySelector('.pajang-report');
  assert.match(report.textContent,/함께 걸어요/);
  const detail=report.querySelector('textarea');Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(detail,'테스트 사유');
  detail.dispatchEvent(new w.Event('input',{bubbles:true}));
  await new Promise(resolve=>setTimeout(resolve,0));
  report.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await f.until(()=>f.calls.some(c=>c.name==='submit_inquiry'));
  const call=f.calls.find(c=>c.name==='submit_inquiry');
  assert.equal(call.params.p_app,'pajang');
  assert.match(call.params.p_body,/파장 신고 · 답변/);
  assert.match(call.params.p_body,/대상 파장 프로필: peer/);
  assert.match(call.params.p_body,/2026-11-19 · 모두의 선택 · 선택 1/);
  assert.match(call.params.p_body,/테스트 사유/);
  assert.equal(call.headers.Authorization,'Bearer test-member-token');
  report.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(f.calls.filter(c=>c.name==='submit_inquiry').length,1,'a second pending submit cannot create a request');
  assert.equal(f.modal().querySelector('[aria-label="닫기"]').disabled,true);
  f.finishInquiry();await f.until(()=>f.modal().textContent.includes('신고를 접수했어요'));
  assert.match(f.modal().textContent,/문의·의견/);
  assert.equal(f.calls.filter(c=>c.name==='pajang_member'&&c.params?.p_action==='block').length,0);
  f.modal().querySelector('[aria-label="닫기"]').click();await f.until(()=>!f.modal());
  await f.click('#answers .person strong','라온');await f.until(()=>f.modal());
  await f.click('dialog button','이 프로필 신고');
  await f.until(()=>f.byText('dialog button','신고하기')&&!f.byText('dialog button','신고하기').disabled);
  assert.match(f.modal().textContent,/프로필 신고/);assert.deepEqual(f.errors,[]);
});

test('only received messages expose reporting and include the exact message ID',async t=>{
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html?tab=inbox'),{w}=f;
  f.messages.push({id:'incoming-1',src:'peer',dst:'me',body:'받은 메시지',at:Date.now()},
    {id:'outgoing-1',src:'me',dst:'peer',body:'내 메시지',at:Date.now()});
  await f.until(()=>w.document.querySelector('.seg'));
  [...w.document.querySelectorAll('.seg button')].find(button=>button.textContent.trim().startsWith('대화')).click();
  await f.until(()=>f.byText('button','대화 열기'));await f.click('button','대화 열기');
  await f.until(()=>w.document.querySelector('.message-report'));
  assert.equal(w.document.querySelectorAll('.message-report').length,1);
  w.document.querySelector('.message-report').click();
  await f.until(()=>f.byText('dialog button','신고하기')&&!f.byText('dialog button','신고하기').disabled);
  assert.match(f.modal().textContent,/받은 메시지/);
  await f.click('dialog button','신고하기');
  const call=f.calls.find(c=>c.name==='submit_inquiry');
  assert.equal(call.params.p_app,'pajang');
  assert.match(call.params.p_body,/메시지 ID: incoming-1/);
  assert.match(call.params.p_body,/확인한 내용 \(발췌\):\n받은 메시지/);
  f.finishInquiry();await f.until(()=>f.modal().textContent.includes('신고를 접수했어요'));
  assert.deepEqual(f.errors,[]);
});

test('quota failure stays a failure and retry reuses the same request ID',async t=>{
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html?chat=peer'),{w}=f;
  await f.until(()=>f.byText('.chatheader button','신고'));await f.click('.chatheader button','신고');
  await f.until(()=>f.byText('dialog button','신고하기')&&!f.byText('dialog button','신고하기').disabled);
  f.setInquiryError({code:'22023'});await f.click('dialog button','신고하기');f.finishInquiry();
  await f.until(()=>f.modal().querySelector('[role="alert"]'));
  assert.match(f.modal().querySelector('[role="alert"]').textContent,/24시간.*3건/);
  assert.doesNotMatch(f.modal().textContent,/신고를 접수했어요/);
  const requestId=f.calls.find(c=>c.name==='submit_inquiry').params.p_request_id;
  f.setInquiryError(null);await f.click('dialog button','신고하기');
  assert.equal(f.calls.filter(c=>c.name==='submit_inquiry').at(-1).params.p_request_id,requestId);
  f.finishInquiry();await f.until(()=>f.modal().textContent.includes('신고를 접수했어요'));
  assert.deepEqual(f.errors,[]);
});

test('signout while a report is open removes its private excerpt and releases the close button',async t=>{
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html?chat=peer');
  f.messages.push({id:'private-incoming',src:'peer',dst:'me',body:'이전 계정의 대화 발췌',at:Date.now()});
  await f.until(()=>f.w.document.querySelector('.message-report'));f.w.document.querySelector('.message-report').click();
  await f.until(()=>f.byText('dialog button','신고하기')&&!f.byText('dialog button','신고하기').disabled);
  f.signOut();await f.until(()=>!f.byText('dialog button','신고하기'));
  assert.match(f.modal().textContent,/계정이 바뀌었어요/);
  assert.doesNotMatch(f.modal().textContent,/이전 계정의 대화 발췌/);
  assert.equal(f.modal().querySelector('[aria-label="닫기"]').disabled,false);
  assert.equal(f.calls.filter(c=>c.name==='submit_inquiry').length,0);
  assert.deepEqual(f.errors,[]);
});
