const assert=require('node:assert/strict');
const test=require('node:test');
const {fixture,wait,clone}=require('./pajang-today-fixture.cjs');

const turn=()=>new Promise(resolve=>setTimeout(resolve,15));
const preferences=()=>({relationship_intents:[],meeting_styles:[],relationship_values:[],affection_styles:[],life_priorities:[],
  custom:{meeting_styles:[],relationship_values:[],affection_styles:[],life_priorities:[]}});
const profile=(person,name)=>({person,name,region:'서울특별시',interest:'book',fields:{bio:'저장한 소개'},
  age:35,gender:'남성',showAge:false,showGender:true,avatar:{id:101,form:'full',bg:0},avatarCollection:'male',
  ownedCharacters:[],characterCoins:20,preferences:preferences(),preferencesVersion:1});

// Render the production station and editor against synthetic profile RPCs.
// These checks do not read a real account or upload any member photo.
async function setup(t,{hash='#profile'}={}){
  const records=new Map([['pajang-me',profile('pajang-me','보리')],['pajang-next',profile('pajang-next','단비')]]);
  const replies=[],pending=[];
  const f=await fixture(t,{hash,pointerEvents:true,rpc(name,args,state){
    if(name==='pajang_photos')return {data:[],error:null};
    if(name!=='pajang_profile_details')return;
    if(args.p_action==='mine')return {data:clone(records.get(state.me?.id)??null),error:null};
    assert.equal(args.p_action,'save');
    const person=args.p_data.profilePerson,reply=replies.shift()??{};
    return (async()=>{
      if(reply.hold)await new Promise(resolve=>pending.push(resolve));
      if(reply.error)return {data:null,error:reply.error};
      const previous=records.get(person),data=args.p_data;
      assert.ok(previous,'the save targets an existing synthetic member');
      assert.equal(data.preferencesVersion,previous.preferencesVersion);
      const next={...previous,name:data.name.trim(),region:data.region,interest:data.interest,fields:clone(data.fields),
        avatar:data.avatar??previous.avatar,showAge:data.showAge??previous.showAge,showGender:data.showGender??previous.showGender,
        preferences:{...previous.preferences,...clone(data.preferences)},preferencesVersion:previous.preferencesVersion+1};
      records.set(person,next);
      if(state.me?.id===person)Object.assign(state.me,{name:next.name,region:next.region,interest:next.interest});
      return {data:clone(next),error:null};
    })();
  }});
  const doc=f.w.document;
  const control=label=>{
    const node=[...doc.querySelectorAll('.unified-profile-editor input,.unified-profile-editor select,.unified-profile-editor textarea')]
      .find(input=>input.getAttribute('aria-label')===label||[...(input.labels??[])].some(item=>item.textContent.trim().startsWith(label)));
    assert.ok(node,'missing profile field: '+label);return node;
  };
  async function set(label,value){
    const node=control(label);
    if(node.type==='checkbox'){if(node.checked!==value)node.click();}
    else{
      const prototype=node.tagName==='TEXTAREA'?f.w.HTMLTextAreaElement.prototype:
        node.tagName==='SELECT'?f.w.HTMLSelectElement.prototype:f.w.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype,'value').set.call(node,value);
      node.dispatchEvent(new f.w.Event(node.tagName==='SELECT'?'change':'input',{bubbles:true}));
    }
    await turn();
  }
  async function ready(){await wait(()=>doc.querySelector('.unified-profile-editor input[name="nickname"]'));}
  async function go(label){
    [...doc.querySelectorAll('.station-nav a')].find(node=>node.textContent===label).click();
    await wait(()=>doc.querySelector('.station-nav [aria-current="page"]')?.textContent===label);
    if(label==='내 정보')await ready();
  }
  const reads=()=>f.calls.filter(call=>call.name==='pajang_profile_details'&&call.args.p_action==='mine');
  const saves=()=>f.calls.filter(call=>call.name==='pajang_profile_details'&&call.args.p_action==='save');
  const submit=()=>doc.querySelector('.unified-profile-editor').requestSubmit();
  async function changeOwner(person){
    f.state.authenticated=Boolean(person);
    f.state.me=person?{id:person,name:records.get(person).name,region:'서울특별시',interest:'book',avatarId:101,gender:'male'}:null;
    doc.dispatchEvent(new f.w.Event('visibilitychange'));
    await wait(()=>!doc.querySelector('.station-account'));
    await turn();
  }
  if(hash==='#profile')await ready();
  return {...f,doc,records,replies,pending,control,set,ready,go,reads,saves,submit,changeOwner};
}

function swipe(f,dx){
  f.w.matchMedia=()=>({matches:true});
  const target=f.doc.querySelector('.station-content');
  for(const [type,x] of [['touchstart',200],['touchmove',200+dx],['touchend',200+dx]]){
    const point={identifier:1,clientX:x,clientY:100,target};
    const event=new f.w.Event(type,{bubbles:true,cancelable:true});
    Object.defineProperties(event,{touches:{value:type==='touchend'?[]:[point]},changedTouches:{value:[point]}});
    target.dispatchEvent(event);
  }
}

test('profile drafts survive tabs, history and swipes without saving or keeping private UI on another page',async t=>{
  const f=await setup(t,{hash:'#today'});
  assert.equal(f.reads().length,0,'profiles are still loaded only after opening My Info');
  await f.go('내 정보');
  let confirmations=0;f.w.confirm=()=>{confirmations++;return false;};
  await f.set('닉네임','작성하던이름');
  await f.set('자기소개','아직 저장하지 않은 소개');
  await f.set('공개할 활동 지역 시·도','부산광역시');
  await f.set('나이',true);await f.set('성별',false);
  await f.set('만남 스타일 직접 입력','함께 전시 보러 가기');
  f.doc.querySelector('.intent-choices button[aria-label="친구"]').click();await turn();
  const check=()=>{
    assert.equal(f.control('닉네임').value,'작성하던이름');
    assert.equal(f.control('자기소개').value,'아직 저장하지 않은 소개');
    assert.equal(f.control('공개할 활동 지역 시·도').value,'부산광역시');
    assert.equal(f.control('만남 스타일 직접 입력').value,'함께 전시 보러 가기');
    assert.equal(f.control('나이').checked,true);assert.equal(f.control('성별').checked,false);
    assert.equal(f.doc.querySelector('.intent-choices button[aria-label="친구"]').getAttribute('aria-pressed'),'true');
  };
  await f.go('검사');
  assert.equal(f.doc.querySelector('.unified-profile-editor'),null);
  assert.equal(f.doc.querySelector('.exchange-photos'),null,'photo bytes and their view are not retained by the draft fix');
  assert.equal(f.doc.querySelector('.account-settings'),null);
  f.w.history.back();await wait(()=>f.doc.querySelector('.station-nav [aria-current="page"]')?.textContent==='내 정보');
  await f.ready();check();
  f.w.history.forward();await wait(()=>f.doc.querySelector('.station-nav [aria-current="page"]')?.textContent==='검사');
  swipe(f,-100);await f.ready();check();
  swipe(f,100);await wait(()=>f.doc.querySelector('.station-nav [aria-current="page"]')?.textContent==='검사');
  await f.go('내 정보');check();
  assert.equal(f.reads().length,1,'returning cannot overwrite an in-progress draft with another read');
  assert.equal(f.saves().length,0);assert.equal(confirmations,0);
});

test('a failed save stays editable after navigation and a retry replaces the draft with the confirmed response',async t=>{
  const f=await setup(t);
  await f.set('닉네임','다시입력이름  ');await f.set('자기소개','수정한 소개');
  await f.set('성별',false);await f.set('나이',true);
  f.replies.push({error:{code:'XX000',message:'연결이 끊겼어요. 다시 시도해 주세요.'}});
  f.submit();await wait(()=>f.doc.querySelector('.unified-profile-editor [role="alert"]'));
  await f.go('오늘');await f.go('내 정보');
  assert.equal(f.control('닉네임').value,'다시입력이름  ');
  assert.equal(f.control('자기소개').value,'수정한 소개');
  assert.match(f.doc.querySelector('.unified-profile-editor [role="alert"]').textContent,/연결이 끊겼어요/);
  f.submit();await wait(()=>f.saves().length===2&&!f.doc.querySelector('.unified-profile-editor button[type="submit"]').disabled);
  assert.equal(f.control('닉네임').value,'다시입력이름','the canonical trimmed response replaces the submitted draft');
  assert.equal(f.doc.querySelector('.unified-profile-editor [role="alert"]'),null);
  assert.equal(f.records.get('pajang-me').showAge,true);assert.equal(f.records.get('pajang-me').showGender,false);
  assert.equal(f.saves()[1].args.p_data.showAge,true);assert.equal(f.saves()[1].args.p_data.showGender,false);
  await f.go('검사');await f.go('내 정보');
  assert.equal(f.control('닉네임').value,'다시입력이름');assert.equal(f.reads().length,1);
});

test('a save can finish while another tab is open without mounting or focusing the private form there',async t=>{
  const f=await setup(t);
  await f.set('닉네임','저장중이름  ');
  f.replies.push({hold:true});f.submit();await wait(()=>f.pending.length===1);
  await f.go('검사');f.pending.shift()();
  await wait(()=>f.records.get('pajang-me').name==='저장중이름');await turn();
  assert.equal(f.doc.querySelector('.unified-profile-editor'),null);
  assert.equal(f.doc.activeElement?.closest('.station-account'),null);
  await f.go('내 정보');
  assert.equal(f.control('닉네임').value,'저장중이름');
  assert.equal(f.doc.querySelector('.unified-profile-editor button[type="submit"]').disabled,false);
  assert.equal(f.saves().length,1);
});

test('switching members or signing out discards the previous draft and ignores its late save response',async t=>{
  const f=await setup(t);
  await f.set('닉네임','이전회원초안');
  f.replies.push({hold:true});f.submit();await wait(()=>f.pending.length===1);
  await f.go('검사');await f.changeOwner('pajang-next');
  await f.go('내 정보');assert.equal(f.control('닉네임').value,'단비');
  await f.set('닉네임','새회원초안');f.pending.shift()();await turn();
  assert.equal(f.control('닉네임').value,'새회원초안','a completed old-member save cannot replace the new draft');
  assert.equal(f.state.me.id,'pajang-next');
  await f.go('검사');await f.changeOwner(null);await f.changeOwner('pajang-next');
  await f.go('내 정보');assert.equal(f.control('닉네임').value,'단비','signing in again starts from the saved profile');
  assert.equal(f.control('자기소개').value,'저장한 소개');
  assert.equal(f.reads().length,3);
});

test('a version conflict offers an explicit refresh and does not silently discard the retained draft',async t=>{
  const f=await setup(t);
  await f.set('닉네임','남겨둔초안');
  f.replies.push({error:{code:'PT412',message:'다른 화면에서 프로필을 변경했어요. 다시 열어 주세요.'}});
  f.submit();await wait(()=>f.doc.querySelector('.unified-profile-editor [role="alert"] button'));
  f.records.get('pajang-me').name='다른화면저장';f.records.get('pajang-me').preferencesVersion++;
  await f.go('검사');await f.go('내 정보');
  let confirmations=0;f.w.confirm=()=>{confirmations++;return false;};
  f.doc.querySelector('.unified-profile-editor [role="alert"] button').click();await turn();
  assert.equal(f.control('닉네임').value,'남겨둔초안');assert.equal(f.reads().length,1);
  f.w.confirm=()=>{confirmations++;return true;};
  f.doc.querySelector('.unified-profile-editor [role="alert"] button').click();
  await wait(()=>f.doc.querySelector('.unified-profile-editor input[name="nickname"]')?.value==='다른화면저장');
  assert.equal(confirmations,2);assert.equal(f.reads().length,2);assert.equal(f.saves().length,1);
});
