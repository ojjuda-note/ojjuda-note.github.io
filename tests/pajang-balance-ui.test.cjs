const assert=require('node:assert/strict');
const path=require('node:path');
const {createRequire}=require('node:module');
const test=require('node:test');
const {JSDOM}=require('jsdom');

const feature=path.resolve(__dirname,'../features/pajang');
const {build}=createRequire(path.join(feature,'package.json'))('esbuild');
const catalogue=require(path.join(feature,'content/balance-365.json'));
const byIndex=new Map(catalogue.map(row=>[row.index,row]));
const turn=()=>new Promise(resolve=>setTimeout(resolve,10));
const wait=async(check,message='condition should be met')=>{
  for(let i=0;i<300;i++){if(check())return;await turn();}
  assert.ok(check(),message);
};
const clone=value=>JSON.parse(JSON.stringify(value));
const indexFor=day=>((Date.parse(day+'T00:00:00Z')-Date.parse('2026-01-01T00:00:00Z'))/86400000%365+365)%365+1;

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

async function fixture(t,{day='2026-11-30',remaining=2,feed,error}={}){
  const dom=new JSDOM('<!doctype html><header class="pajang-mast"><button data-notifications-open><span data-notification-dot hidden></span></button><button data-ju-charge-open><span data-pajang-balance>129,447</span></button></header><div id="root"></div>',
    {url:'https://balance.test/features/pajang/station.html',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;
  w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){if(this.open){this.open=false;this.dispatchEvent(new w.Event('close'));}};
  w.OjjudaLocation={acceptPreference(){},subscribe(){return ()=>{};}};
  w.pajangArt={};
  const me={id:'pajang-me',name:'보리',region:'서울특별시',interest:'book',avatarId:101,gender:'male'};
  const state={day,slot:'pm',nextAt:new Date(Date.now()+3600000).toISOString(),
    question:{id:1,q:['오늘의 질문']},me,people:[],signals:[],messages:[],authenticated:true,
    remaining,freeRemaining:remaining,paidRemaining:0,purchasingEnabled:true,
    locationEnabled:false,locationVersion:0,radarOn:false};
  const peers={
    'pajang-a':{id:'pajang-a',name:'은하',region:'서울특별시',interest:'book',gender:'female',avatarId:9,choice:0,reason:'그쪽이 더 솔직해 보여서요.',sent:false,received:false,at:'2026-11-30T10:00:00.123456+00:00'},
    'pajang-b':{id:'pajang-b',name:'단비',region:'부산광역시',interest:'walk',gender:'male',avatarId:12,choice:1,reason:'',sent:false,received:false,at:'2026-11-30T09:00:00.123456+00:00'},
  };
  const tally={choice:null,skipped:false,reason:''};
  const questionIndex=indexFor(day);
  const question=byIndex.get(questionIndex);
  const calls=[];const unknown=new Set();
  const totals={};
  function dayPayload(){
    const counts=(question.choices??[]).map((_,index)=>({index,count:index===1?1:index===0?1:0}));
    return {day,questionIndex:indexFor(day),today:day,mine:tally.choice===null&&!tally.skipped?{}:
      {choice:tally.choice,skipped:tally.skipped,reason:tally.reason},
      total:2,skipped:0,choices:counts,
      same:{count:tally.choice===0?1:0,items:tally.choice===0?[peers['pajang-a']]:[]},
      other:{count:tally.choice===1?1:0,items:tally.choice===1?[peers['pajang-b']]:[]},
      remaining:state.remaining};
  }
  const db={auth:{getSession:async()=>({data:{session:{access_token:'member-token',user:{id:'account-one',is_anonymous:false}}},error:null}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    rpc(name,args){
      calls.push({name,args:clone(args??{})});
      let payload;
      if(name==='pajang_member')payload=state;
      else if(name==='pajang_balance_day'){
        if(error)return Promise.resolve({data:null,error});
        payload=dayPayload();
      }else if(name==='pajang_balance_vote_with_location'){
        tally.choice=args.p_skip?null:args.p_choice;
        tally.skipped=Boolean(args.p_skip);
        tally.reason=args.p_reason??'';
        payload=dayPayload();
      }else if(name==='pajang_balance_feed'){
        if(args.p_side!=='all'&&tally.choice===null&&!tally.skipped)
          return Promise.resolve({data:null,error:{message:'먼저 오늘의 선택을 남겨 주세요.',code:'42501'}});
        const rows=Object.values(peers).filter(row=>
          (args.p_side==='all')||(args.p_side==='same'?row.choice===tally.choice:row.choice!==tally.choice));
        payload={...dayPayload(),items:clone(feed??rows),total:rows.length,next:null,mine:{choice:tally.choice}};
      }else if(name==='pajang_pick_days'){
        payload={today:day,firstDay:'2026-11-17',items:[]};
      }else if(name==='pajang_pick_day'){
        payload={day:args?.p_day??day,today:day,kind:'balance',questionIndex:indexFor(day),choices:[],questions:[],total:0,offset:0,next:null,items:[]};
      }else if(name==='pajang_assessments'){
        payload={person:me.id,catalog:[],results:[],intro:null};
      }else if(name==='pajang_assessment_matches'){payload={items:[],total:0,next:null};
      }else if(name==='pajang_assessment_peer'){payload={person:args.p_peer,intro:null,results:[],comparison:[],match:null};
      }else if(name==='pajang_match_people'){
        payload={day,windowDays:30,items:[],total:0,next:null};
      }else if(name==='pajang_match_of'){
        payload={percent:null,common:0,agree:0};
      }else if(name==='pajang_balance_signal'){
        state.remaining-=1;
        payload={sent:true,match:false,remaining:state.remaining};
      }else if(name==='is_admin')payload=false;
      else{unknown.add(name);return Promise.resolve({data:null,error:null});}
      return Promise.resolve({data:clone(payload),error:null});
    }};
  const callRpc=db.rpc.bind(db);
  db.rpc=(...args)=>{const query=callRpc(...args);query.setHeader=()=>query;query.abortSignal=()=>query;return query;};
  w.stationState=state;
  w.OjjudaGetClient=async()=>db;
  w.eval(await program());
  t.after(()=>{w.unmountStationApp();w.close();});
  await wait(()=>w.document.querySelector('.balance-hero'));
  const q=()=>w.document.querySelector('.balance-hero h1')?.textContent;
  const choices=()=>[...w.document.querySelectorAll('.balance-hero .balance-choice')];
  const cards=()=>[...w.document.querySelectorAll('#answers .choicecard:not(.mycard)')];
  const mineCards=()=>[...w.document.querySelectorAll('#answers .mycard')];
  const openFeed=async()=>{
    [...w.document.querySelectorAll('.station-nav a')].find(link=>link.textContent==='사람').click();
    await wait(()=>w.document.getElementById('harmony-tab-answers'));
    w.document.getElementById('harmony-tab-answers').click();
    await wait(()=>w.document.querySelector('#harmony-panel-answers')?.hidden===false);
    await wait(()=>w.document.querySelector('#answers'));
  };
  const chosen=async index=>{
    [...w.document.querySelectorAll('.station-nav a')].find(link=>link.textContent==='오늘').click();
    await wait(()=>!w.document.querySelector('.today-page').hidden);
const button=choices()[index];assert.ok(button,'choice '+index+' should render');button.click();return wait(()=>w.document.querySelector('.balance-results'))};
  return {w,q,choices,cards,mineCards,chosen,openFeed,calls,state,tally,unknown,question,
    ready:()=>wait(()=>w.document.querySelector('.balance-hero h1')),
    voteCalls:()=>calls.filter(call=>call.name==='pajang_balance_vote_with_location'),
    feedCalls:()=>calls.filter(call=>call.name==='pajang_balance_feed'),
    signalCalls:()=>calls.filter(call=>call.name==='pajang_balance_signal')};
}

test('the hero asks today\'s value balance and keeps the signal budget on its date line',async t=>{
  const f=await fixture(t,{day:'2026-11-29'}); // an odd day index: 가치관
  await f.ready();
  assert.equal(indexFor('2026-11-29')%2,1);
  assert.equal(f.question.kind,'가치관');
  assert.equal(f.q(),f.question.prompt);
  assert.equal(f.w.document.querySelector('.letter-date-name').textContent,'오늘의 가치관');
  const budget=f.w.document.querySelector('.letter-date .signal-budget');
  assert.ok(budget,'the budget sits on the question date line');
  assert.equal(budget.querySelector('.budget b').textContent,'2 / 3');
  assert.equal(f.w.document.querySelectorAll('#answers .signal-budget').length,0,'the feed no longer holds the budget');
  assert.deepEqual(f.choices().map(button=>button.textContent.replace(/^[A-D]/,'')),
    f.question.choices);
  assert.equal(f.w.document.querySelectorAll('.balance-hero img').length,0,
    'a balance question without a reviewed scene does not invent answer imagery');
  assert.ok(f.w.document.querySelector('.past-questions-open'));
  assert.ok(f.w.document.querySelector('.question-suggest'));
  assert.equal(f.unknown.size,0,'no unexpected RPC was requested: '+[...f.unknown]);
});

test('a psychological day shows the read for the chosen side and keeps a one-line heart',async t=>{
  const f=await fixture(t,{day:'2026-11-30'});
  await f.ready();
  assert.equal(indexFor('2026-11-30')%2,0);
  assert.equal(f.question.kind,'심리');
  assert.equal(f.w.document.querySelector('.letter-date-name').textContent,'오늘의 심리');
  await f.chosen(0);
  assert.equal(f.voteCalls()[0].args.p_choice,0);
  const rows=[...f.w.document.querySelectorAll('.balance-row')];
  assert.equal(f.w.document.querySelectorAll('.balance-row img').length,0,
    'abstract result choices retain their words and actual percentages without fallback photos');
  assert.equal(rows[0].querySelector('.balance-mine').textContent,'내 선택');
  assert.match(rows[0].querySelector('.balance-label > b').textContent,/50%/,'A is half of the two votes');
  assert.equal(f.w.document.querySelector('.balance-read').textContent.includes(f.question.notes[0]),true,
    'the chosen side gets its short read');
  const field=f.w.document.querySelector('.balance-reason textarea');
  assert.ok(field,'a member may leave a heart of up to 200 characters');
  assert.equal(field.getAttribute('maxlength'),null,'native UTF-16 limits must not truncate logical characters');
  assert.equal(field.getAttribute('rows'),'2','the heart takes more than one line');
  const setter=Object.getOwnPropertyDescriptor(f.w.HTMLTextAreaElement.prototype,'value').set;
  setter.call(field,'🙂'.repeat(201));
  field.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  await wait(()=>f.w.document.querySelector('.balance-reason button').disabled);
  assert.equal(field.value,'🙂'.repeat(201),'an over-limit composition stays intact for editing');
  assert.equal(f.voteCalls().length,1,'an over-limit heart must not save');
  setter.call(field,'이쪽이 더 솔직해서');
  field.dispatchEvent(new f.w.Event('input',{bubbles:true}));
  await wait(()=>!f.w.document.querySelector('.balance-reason button').disabled);
  f.w.document.querySelector('.balance-reason button').click();
  await wait(()=>f.voteCalls().length===2);
  assert.equal(f.voteCalls()[1].args.p_reason,'이쪽이 더 솔직해서');
  assert.equal(f.voteCalls()[1].args.p_choice,0);
  assert.match(f.w.document.querySelector('.balance-reason textarea').value,/이쪽이 더 솔직해서/,'the saved heart stays in the box');
});

test('skipping clears the choice and lets the member vote again',async t=>{
  const f=await fixture(t);
  await f.ready();
  await f.chosen(1);
  [...f.w.document.querySelectorAll('.balance-actions .textbtn')][0].click();
  await wait(()=>f.w.document.querySelector('.balance-choice'));
  f.w.document.querySelector('.balance-skiprow .textbtn').click();
  await wait(()=>f.voteCalls().length===2);
  assert.equal(f.voteCalls()[1].args.p_skip,true);
  assert.equal(f.voteCalls()[1].args.p_choice,null);
  await wait(()=>f.w.document.querySelector('.balance-actions .textbtn'));
  assert.match(f.w.document.querySelector('.balance-actions .textbtn').textContent,/다시 고르기/);
});

test('the feed lists the same question choices, the one-line heart and the signal link',async t=>{
  const f=await fixture(t);
  await f.ready();await f.openFeed();
  assert.equal(f.w.document.querySelector('#answers .history-heading h2').textContent,'모두의 선택');
  await wait(()=>f.cards().length===2);
  const [first,second]=f.cards();
  assert.match(first.querySelector('.choice-badge').textContent,new RegExp(f.question.choices[0]));
  assert.match(first.querySelector('.choice-badge').textContent,/^A/);
  assert.equal(first.querySelector('.quote').textContent,'그쪽이 더 솔직해 보여서요.');
  assert.equal(second.querySelector('.quote.quiet').textContent,'속마음은 남기지 않았어요.');
  const same=f.w.document.querySelector(".balance-sides.chips button[aria-pressed='false']:nth-of-type(2)");
  assert.equal(f.w.document.querySelectorAll('.balance-sides.chips button')[1].disabled,true,
    'same/other needs my own choice first');
  first.querySelector('.sendlink').click();
  await wait(()=>f.signalCalls().length===1);
  assert.equal(f.w.document.querySelector('dialog[open] #editor'),null,'the choice card sends without a second submit');
  assert.equal(f.signalCalls()[0].args.p_peer,'pajang-a');
  assert.equal(f.signalCalls()[0].args.p_day,'2026-11-30');
  assert.equal(f.signalCalls()[0].args.p_note,'','a direct signal uses an empty optional note');
  await wait(()=>f.w.document.querySelector('.toast'));
  assert.match(f.w.document.querySelector('.toast').textContent,/남은 신호 1개/);
});

test('my own choice stays on top of my page without an empty box or a signal link',async t=>{
  const f=await fixture(t,{feed:[]});
  await f.ready();await f.openFeed();
  await wait(()=>f.w.document.querySelector('#answers .deck-empty'),'an unvoted member keeps the quiet empty board');
  assert.equal(f.mineCards().length,0,'no card before I choose');
  await f.chosen(0);await f.openFeed();
  await wait(()=>f.mineCards().length===1,'my card appears once I chose');
  const card=f.mineCards()[0];
  assert.equal(card.getAttribute('aria-label'),'내 선택');
  assert.match(card.querySelector('.mine-tag').textContent,/내 선택/);
  assert.match(card.querySelector('.choice-badge').textContent,new RegExp('^내 선택A'+f.question.choices[0]));
  assert.equal(card.querySelector('.quote.quiet').textContent,'속마음은 남기지 않았어요.');
  assert.equal(card.querySelector('.sendlink'),null,'my own card offers no signal');
  assert.equal(f.w.document.querySelector('#answers .deck-empty'),null,'the big empty box steps aside for my card');
  assert.equal(f.w.document.querySelector('#answers .cardgrid').firstElementChild,card,'my card is the first card of the board');
  const next=f.w.document.querySelector('#answers .feed-next');
  assert.ok(next,'one quiet line follows my card');
  assert.match(next.textContent,/다른 사람이 고르면 이 아래로 이어져요/);
  assert.ok(next.querySelector('.textbtn'),'the line keeps a way into the past days: '+next.textContent);
  assert.match(next.querySelector('.textbtn').textContent,/지난 질문 보기/);
  const chips=[...f.w.document.querySelectorAll('.balance-sides.chips button')];
  chips[2].click();
  await wait(()=>f.mineCards().length===0,'my card is left out under 다른 선택');
  chips[1].click();
  await wait(()=>f.mineCards().length===1,'내 선택 comes back under 같은 선택');
});

test('choosing a side narrows the feed and the same badge is marked',async t=>{  const f=await fixture(t);
  await f.ready();
  await f.chosen(0);await f.openFeed();
  await wait(()=>!f.w.document.querySelectorAll('.balance-sides.chips button')[1].disabled,
    'a member who voted may filter by side');
  const chips=[...f.w.document.querySelectorAll('.balance-sides.chips button')];
  chips[1].click();
  await wait(()=>f.feedCalls().some(call=>call.args.p_side==='same'));
  assert.equal(f.feedCalls().at(-1).args.p_side,'same');
  await wait(()=>f.cards().length===1);
  assert.ok(f.cards()[0].querySelector('.choice-badge.same'),'the same side is marked');
});

test('a refused adult gate shows the server message instead of a broken hero',async t=>{
  const f=await fixture(t,{error:{message:'가치관 밸런스는 만 19세 이상 회원만 열 수 있어요.',code:'42501'}});
  await wait(()=>f.w.document.querySelector('.balance-hero .notice'));
  assert.match(f.w.document.querySelector('.balance-hero .notice').textContent,/만 19세 이상/);
  assert.equal(f.w.document.querySelector('.balance-hero h1'),null);
});
