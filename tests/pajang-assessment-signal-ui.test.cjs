const assert=require('node:assert/strict');
const {test}=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');

// The fixture builds the complete StationApp in memory (esbuild write:false).
// Only RPC boundaries are replaced. Profile-to-modal routing, React locks,
// navigation and the actual input/form events run unchanged.
async function assessmentFixture(t,{received=false,matched=false,delayState=false}={}){
  let initialized=false,finishSignal,serverSent=false;
  const stateReaders=[];
  const peer={id:'assessment-peer',name:'성향 친구',region:'서울특별시',interest:'book',gender:'female',avatarId:9,
    sent:matched,received:received||matched,match:null,matchCommon:0,commonTests:1,
    reasons:[{id:'extraversion',label:'외향성',mine:30,peer:32,min:10,max:50,testId:'ipip_big_five_50',testTitle:'빅파이브 성격'}],
    activity:{kind:'assessment',text:'공개한 성향검사 1개를 함께 비교했어요.',at:'2026-12-01T09:00:00Z'}};
  const f=await fixture(t,{hash:'#harmony',day:'2026-12-01',quiet:true,rpc(name,args,state){
    if(!initialized){
      initialized=true;state.people=[clone(peer)];
      if(received||matched)state.signals.push({src:peer.id,dst:state.me.id,day:state.day,note:'반가워요',at:1});
      if(matched)state.signals.push({src:state.me.id,dst:peer.id,day:state.day,note:'',at:2});
    }
    const ok=data=>({data:clone(data),error:null});
    if(name==='pajang_assessment_matches')return ok({items:[peer],total:1,next:null});
    if(name==='pajang_assessments')return ok({person:state.me.id,catalog:[],results:[],intro:null});
    if(name==='pajang_assessment_peer')return ok({person:peer.id,intro:null,
      results:[{testId:'ipip_big_five_50',version:1,revision:2,title:'빅파이브 성격',shared:true,
        scores:[{id:'extraversion',label:'외향성',raw:32,min:10,max:50,position:55}],dimensions:[],
        source:{name:'IPIP',url:'https://ipip.ori.org/'}}],
      comparison:[{testId:'ipip_big_five_50',version:1,title:'빅파이브 성격',
        scores:[{id:'extraversion',label:'외향성',mine:30,peer:32,min:10,max:50,minePosition:50,peerPosition:55}]}]});
    if(name==='pajang_profile_preferences')return ok({person:args.p_peer??state.me.id,version:1,preferences:{},gender:'female',avatarId:9});
    if(name==='pajang_match_of')return ok({percent:null,common:0,agree:0});
    if(name==='pajang_member'){
      if(args.p_action!=='thread'&&delayState&&serverSent)return new Promise(resolve=>stateReaders.push(()=>resolve(ok(state))));
      return ok(args.p_action==='thread'?[]:state);
    }
    if(name==='pajang_exchange')return ok({myCount:0,peerCount:0,eligible:false,profile:'none',photos:'none',peerProfile:null});
    if(name==='pajang_assessment_signal')return new Promise(resolve=>{
      finishSignal=()=>{
        state.remaining-=1;state.freeRemaining=state.remaining;
        state.signals.push({src:state.me.id,dst:peer.id,day:state.day,note:args.p_note,at:3});
        peer.sent=true;
        serverSent=true;
        resolve(ok({sent:true,match:received||matched,remaining:state.remaining,freeRemaining:state.remaining,paidRemaining:0,purchasingEnabled:true}));
      };
    });
  }});
  await wait(()=>f.cards().length===1,'source-backed recommendation is visible');
  return {...f,peer,finishSignal:()=>{assert.equal(typeof finishSignal,'function');finishSignal();},
    stateReaders,finishState:()=>{for(const resolve of stateReaders.splice(0))resolve();},
    assessmentSignals:()=>f.calls.filter(call=>call.name==='pajang_assessment_signal')};
}

function fill(w,element,value){
  Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(element,value);
  element.dispatchEvent(new w.Event('input',{bubbles:true}));
}

test('full station preserves assessment routing through profile and guards double signal submission',async t=>{
  const f=await assessmentFixture(t);const {w}=f;
  assert.deepEqual(f.calls.find(call=>call.name==='pajang_assessment_matches').args,{p_gender:'all',p_offset:0});
  assert.doesNotMatch(f.cards()[0].textContent,/성향검사\s*\d+개\s*비교/);
  assert.equal(f.cards()[0].querySelector('.match-badge'),null,'test similarity is not rendered as a relationship percentage');
  f.cards()[0].querySelector('.person').click();
  await wait(()=>w.document.querySelector('dialog[open] .assessment-peer-test'));
  const profile=w.document.querySelector('dialog[open]');
  assert.match(profile.textContent,/외향성32 \/ 50점/);
  assert.equal(profile.querySelector('.assessment-peer-comparison'),null);
  const start=[...profile.querySelectorAll('button')].find(button=>button.textContent.trim()==='신호 보내기');
  assert.ok(start);start.click();
  await wait(()=>w.document.querySelector('dialog[open] #editor'));
  const dialog=w.document.querySelector('dialog[open]');
  assert.match(dialog.textContent,/공개 성향 비교/);
  fill(w,dialog.querySelector('#editor'),'비슷한 성향이라 반가워요');
  await wait(()=>!dialog.querySelector('form button').disabled);
  const form=dialog.querySelector('form');
  form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await wait(()=>f.assessmentSignals().length===1);
  assert.deepEqual(f.assessmentSignals()[0].args,{p_person:'pajang-me',p_peer:'assessment-peer',p_note:'비슷한 성향이라 반가워요'});
  assert.equal(f.signalCalls().length,0,'the recommendation does not call the old answer-activity signal RPC');
  await wait(()=>dialog.querySelector('form button').disabled);
  assert.equal(f.state.remaining,2,'a pending network result does not pretend to spend a signal');
  f.finishSignal();
  await wait(()=>w.document.querySelector('.toast')?.textContent.includes('남은 신호 1개'));
  assert.equal(f.state.remaining,1);assert.equal(f.assessmentSignals().length,1);
});

test('accepting an incoming recommendation signal uses the assessment RPC and opens the existing chat',async t=>{
  const f=await assessmentFixture(t,{received:true,delayState:true});const {w}=f;
  const action=f.cards()[0].querySelector('.sendlink');assert.match(action.textContent,/신호 수락하기/);
  action.click();action.click();
  await wait(()=>f.assessmentSignals().length===1);
  assert.equal(w.document.querySelector('dialog[open] #editor'),null,'the card accepts directly without a second submit');
  assert.deepEqual(f.assessmentSignals()[0].args,{p_person:'pajang-me',p_peer:'assessment-peer',p_note:''});
  assert.equal(f.state.remaining,2,'pending acceptance does not spend quota locally');
  f.finishSignal();
  await wait(()=>f.stateReaders.length>0);
  await new Promise(resolve=>setTimeout(resolve,40));
  assert.equal(new URL(w.location.href).searchParams.has('chat'),false,'chat waits for confirmed mutual member state');
  assert.notEqual(new URL(w.location.href).searchParams.get('tab'),'inbox','a slow refresh must not bounce the accepted pair into the inbox');
  f.finishState();
  await wait(()=>new URL(w.location.href).searchParams.get('chat')==='assessment-peer').catch(error=>{
    throw new Error(error.message+'; URL='+w.location.href+'; dialogs='+[...w.document.querySelectorAll('dialog[open]')].map(x=>x.textContent).join('|')
      +'; toast='+w.document.querySelector('.toast')?.textContent+'; recent RPCs='+JSON.stringify(f.calls.slice(-8)),{cause:error});
  });
  await wait(()=>w.document.querySelector('.chatheader')&&w.document.querySelector('.composer'));
  assert.match(w.document.querySelector('.chatheader').textContent,/성향 친구/);
  assert.equal(f.signalCalls().length,0);
  assert.ok(f.calls.some(call=>call.name==='pajang_member'&&call.args.p_action==='thread'&&call.args.p_data.peer==='assessment-peer'));
});

test('an already mutual recommendation opens chat directly without sending or spending again',async t=>{
  const f=await assessmentFixture(t,{matched:true});const {w}=f;
  const action=f.cards()[0].querySelector('.sendlink');assert.match(action.textContent,/대화하기/);
  action.click();
  await wait(()=>new URL(w.location.href).searchParams.get('chat')==='assessment-peer');
  assert.equal(f.assessmentSignals().length,0);assert.equal(f.signalCalls().length,0);assert.equal(f.state.remaining,2);
});
