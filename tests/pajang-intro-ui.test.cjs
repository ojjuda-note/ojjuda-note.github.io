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

async function fixture(t,{remaining=2,purchasing=true}={}){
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
    remaining,freeRemaining:remaining,paidRemaining:0,purchasingEnabled:purchasing,
    locationEnabled:false,locationVersion:0,radarOn:false};
  const intros={
    'pajang-a':{id:'pajang-a',name:'은하',region:'서울특별시',interest:'book',gender:'female',avatarId:9,
      body:'주말엔 동네 서점을 돌아다녀요. 조용한 산책 친구를 찾고 있어요.',at:'2026-11-30T10:00:00.123456+00:00',
      sent:false,received:false},
    'pajang-b':{id:'pajang-b',name:'단비',region:'부산광역시',interest:'walk',gender:'male',avatarId:12,
      body:'바다와 산책, 그리고 필름 카메라를 좋아해요.',at:'2026-11-29T09:00:00.123456+00:00',
      sent:false,received:false},
  };
  let mine=null;
  const calls=[];const unknown=new Set();
  const board=()=>({mine:mine?clone(mine):null,
    items:Object.values(intros).filter(row=>row.id!==me.id).map(clone),total:2,next:null});
  const db={auth:{getSession:async()=>({data:{session:{access_token:'member-token',user:{id:'account-one',is_anonymous:false}}},error:null}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    rpc(name,args){
      calls.push({name,args:clone(args??{})});
      let payload;
      if(name==='pajang_member')payload=state;
      else if(name==='pajang_balance_day')payload={day:state.day,questionIndex:1,today:state.day,mine:{},
        total:0,skipped:0,choices:[0,1,2,3].map(index=>({index,count:0})),
        same:{count:0,items:[]},other:{count:0,items:[]},remaining:state.remaining};
      else if(name==='pajang_balance_feed')payload={day:state.day,questionIndex:1,mine:{choice:null},
        items:[],total:0,next:null,remaining:state.remaining};
      else if(name==='pajang_intros_list')payload=board();
      else if(name==='pajang_intro_upsert'){
        mine={body:args.p_body,createdAt:'2026-11-30T00:00:00+00:00',updatedAt:new Date().toISOString()};
        payload=clone(mine);
      }else if(name==='pajang_intro_delete'){mine=null;payload={deleted:true};}
      else if(name==='pajang_intro_signal'){
        state.remaining=Math.max(0,state.remaining-1);
        payload={sent:true,match:false,remaining:state.remaining};
      }else if(name==='pajang_pick_days')payload={today:state.day,firstDay:'2026-11-17',items:[]};
      else if(name==='pajang_pick_day')payload={day:args?.p_day??state.day,today:state.day,kind:'balance',
        questionIndex:1,choices:[],questions:[],total:0,offset:0,next:null,items:[]};
      else if(name==='pajang_match_people')payload={day:state.day,windowDays:30,items:[],total:0,next:null};
      else if(name==='pajang_match_of')payload={percent:null,common:0,agree:0};
      else if(name==='is_admin')payload=false;
      else{unknown.add(name);return Promise.resolve({data:null,error:null});}
      return Promise.resolve({data:clone(payload),error:null});
    }};
  w.stationState=state;
  w.OjjudaGetClient=async()=>db;
  w.eval(await program());
  t.after(()=>{w.unmountStationApp();w.close();});
  const tab=label=>[...w.document.querySelectorAll('.feed-tabs [role=tab]')].find(button=>button.textContent===label);
  const openIntro=async()=>{const button=tab('자기소개');assert.ok(button,'the intro tab should render');button.click();
    await wait(()=>w.document.querySelector('#intros .intro-write-button, #intros .intro-own-bar'));};
  const cards=()=>[...w.document.querySelectorAll('#intros .introcard')];
  const type=(field,value)=>{
    const setter=Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set;
    setter.call(field,value);field.dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  await wait(()=>w.document.querySelector('.balance-hero'));
  return {w,state,calls,unknown,intros,tab,openIntro,cards,type,
    introCalls:name=>calls.filter(call=>call.name===name),
    mine:()=>mine};
}

test('the feed shows 모두의 선택 first and the 자기소개 tab loads the board with the shared filters',async t=>{
  const f=await fixture(t);
  const tabs=[...f.w.document.querySelectorAll('.feed-tabs [role=tab]')];
  assert.deepEqual(tabs.map(button=>button.textContent),['모두의 선택','자기소개']);
  assert.equal(tabs[0].getAttribute('aria-selected'),'true');
  assert.equal(f.w.document.querySelector('#feed-panel-balance').hidden,false);
  assert.equal(f.w.document.querySelector('#feed-panel-intro').hidden,true);
  assert.equal(f.introCalls('pajang_intros_list').length,0,'the intro board waits for its tab');

  await f.openIntro();
  assert.equal(f.w.document.querySelector('#feed-panel-balance').hidden,true);
  assert.equal(f.w.document.querySelector('#feed-panel-intro').hidden,false);
  assert.equal(f.tab('자기소개').getAttribute('aria-selected'),'true');
  await wait(()=>f.cards().length===2);
  assert.deepEqual(f.introCalls('pajang_intros_list')[0].args,{p_gender:'all',p_order:'latest',p_offset:0});
  assert.ok(f.w.document.querySelector('.intro-write-button'),'a member without an introduction is invited to write one');

  const sort=f.w.document.querySelector('#intros .sort select');
  const setter=Object.getOwnPropertyDescriptor(f.w.HTMLSelectElement.prototype,'value').set;
  setter.call(sort,'local');sort.dispatchEvent(new f.w.Event('change',{bubbles:true}));
  await wait(()=>f.introCalls('pajang_intros_list').some(call=>call.args.p_order==='local'));
  assert.equal(f.introCalls('pajang_intros_list').at(-1).args.p_order,'local');
  assert.equal(f.unknown.size,0,'no unexpected RPC was requested: '+[...f.unknown]);
});

test('writing a 300-character introduction saves it and swaps the button for 수정·삭제',async t=>{
  const f=await fixture(t);
  await f.openIntro();
  f.w.document.querySelector('.intro-write-button').click();
  await wait(()=>f.w.document.querySelector('#intro-body'));
  const field=f.w.document.querySelector('#intro-body');
  assert.equal(field.getAttribute('maxlength'),'300');
  assert.equal(f.w.document.querySelector('.intro-composer button[type=submit]').disabled,true,'an empty introduction cannot be saved');

  f.type(field,'가'.repeat(301));
  assert.equal(f.w.document.querySelector('#intro-counter').textContent,'301 / 300');
  assert.equal(f.w.document.querySelector('.intro-composer button[type=submit]').disabled,true,
    'a body over 300 characters cannot be saved');

  f.type(field,'주말엔 동네 서점을 돌아다녀요. 조용한 산책 친구를 찾고 있어요.');
  await wait(()=>!f.w.document.querySelector('.intro-composer button[type=submit]').disabled);
  f.w.document.querySelector('.intro-composer').requestSubmit();
  await wait(()=>f.introCalls('pajang_intro_upsert').length===1);
  assert.equal(f.introCalls('pajang_intro_upsert')[0].args.p_body,
    '주말엔 동네 서점을 돌아다녀요. 조용한 산책 친구를 찾고 있어요.');
  await wait(()=>f.w.document.querySelector('#intros .intro-own-bar'));
  assert.equal(f.w.document.querySelector('#intro-body'),null,'the composer closes after saving');
  const actions=[...f.w.document.querySelectorAll('.intro-own-actions button')].map(button=>button.textContent);
  assert.deepEqual(actions,['내 자기소개 수정','삭제']);
  assert.match(f.w.document.querySelector('.intro-own-copy p').textContent,/동네 서점/);
  await wait(()=>f.w.document.querySelector('.toast'));
  assert.match(f.w.document.querySelector('.toast').textContent,/자기소개를 저장했어요/);
});

test('editing keeps the save button still until the text changes, and deleting asks once',async t=>{
  const f=await fixture(t);
  await f.openIntro();
  f.w.document.querySelector('.intro-write-button').click();
  await wait(()=>f.w.document.querySelector('#intro-body'));
  f.type(f.w.document.querySelector('#intro-body'),'처음 남긴 소개예요.');
  await wait(()=>!f.w.document.querySelector('.intro-composer button[type=submit]').disabled);
  f.w.document.querySelector('.intro-composer').requestSubmit();
  await wait(()=>f.w.document.querySelector('#intros .intro-own-bar'));

  [...f.w.document.querySelectorAll('.intro-own-actions button')][0].click();
  await wait(()=>f.w.document.querySelector('#intro-body'));
  assert.equal(f.w.document.querySelector('#intro-body').value,'처음 남긴 소개예요.');
  assert.equal(f.w.document.querySelector('.intro-composer button[type=submit]').disabled,true,
    'an unchanged introduction is not saved again');
  f.type(f.w.document.querySelector('#intro-body'),'고쳐 쓴 소개예요.');
  await wait(()=>!f.w.document.querySelector('.intro-composer button[type=submit]').disabled);
  f.w.document.querySelector('.intro-composer').requestSubmit();
  await wait(()=>f.introCalls('pajang_intro_upsert').length===2);
  assert.equal(f.introCalls('pajang_intro_upsert')[1].args.p_body,'고쳐 쓴 소개예요.');

  [...f.w.document.querySelectorAll('.intro-own-actions button')][1].click();
  await wait(()=>f.w.document.querySelector('.intro-confirm'));
  assert.equal(f.introCalls('pajang_intro_delete').length,0,'one tap asks before deleting');
  f.w.document.querySelector('.intro-confirm .secondary').click();
  await wait(()=>f.introCalls('pajang_intro_delete').length===1);
  await wait(()=>f.w.document.querySelector('.intro-write-button'));
  assert.equal(f.mine(),null);
  await wait(()=>f.w.document.querySelector('.toast'));
  assert.match(f.w.document.querySelector('.toast').textContent,/삭제했어요/);
});

test('an introduction card carries its body, date and a signal that keeps the introduction in view',async t=>{
  const f=await fixture(t);
  await f.openIntro();
  await wait(()=>f.cards().length===2);
  const [first]=f.cards();
  assert.equal(first.querySelector('.person strong').textContent,'은하');
  assert.equal(first.querySelector('.person small').textContent,'서울특별시 · 독서');
  assert.match(first.querySelector('.intro-body').textContent,/동네 서점/);
  assert.equal(first.querySelector('.intro-date').textContent,'2026.11.30');
  assert.equal(first.querySelector('.intro-date').getAttribute('datetime'),'2026-11-30T10:00:00.123456+00:00');
  first.querySelector('.sendlink').click();
  await wait(()=>f.w.document.querySelector('dialog[open] #editor'));
  const dialog=f.w.document.querySelector('dialog[open]');
  assert.match(dialog.textContent,/자기소개/);
  assert.match(dialog.textContent,/동네 서점을 돌아다녀요/);
  assert.match(dialog.querySelector('h2').textContent,/은하님에게 신호 보내기/);
  const note=dialog.querySelector('#editor');
  f.type(note,'산책 같이 하고 싶어요');
  await wait(()=>!dialog.querySelector('form button').disabled);
  dialog.querySelector('form').requestSubmit();
  await wait(()=>f.introCalls('pajang_intro_signal').length===1);
  assert.equal(f.introCalls('pajang_intro_signal')[0].args.p_peer,'pajang-a');
  assert.equal(f.introCalls('pajang_intro_signal')[0].args.p_note,'산책 같이 하고 싶어요');
  await wait(()=>f.w.document.querySelector('.toast'));
  assert.match(f.w.document.querySelector('.toast').textContent,/남은 신호 1개/);
});

test('a member with no signals left cannot send one from an introduction',async t=>{
  const f=await fixture(t,{remaining:0,purchasing:false});
  await f.openIntro();
  await wait(()=>f.cards().length===2);
  const button=f.cards()[0].querySelector('.sendlink');
  assert.equal(button.disabled,true);
  assert.match(button.textContent,/신호 보내기/);
});

test('the introduction panel answers the gender dots and a card may open the profile sheet',async t=>{
  const f=await fixture(t);
  await f.openIntro();
  await wait(()=>f.cards().length===2);
  const female=f.w.document.querySelector('#intros .answer-gender.female input');
  female.click();
  await wait(()=>f.introCalls('pajang_intros_list').some(call=>call.args.p_gender==='female'));
  assert.equal(f.introCalls('pajang_intros_list').at(-1).args.p_gender,'female');

  f.cards()[1].querySelector('.person').click();
  await wait(()=>f.w.document.querySelector('dialog[open] .questionbox'));
  const dialog=f.w.document.querySelector('dialog[open]');
  assert.match(dialog.textContent,/바다와 산책/);
  assert.equal(dialog.querySelector('.primary.wide').textContent.startsWith('신호 보내기'),true);
});
