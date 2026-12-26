const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {JSDOM,VirtualConsole}=require('jsdom');
const root=path.resolve(__dirname,'..');
const characterPhotos=require('../features/pajang/src/lib/character-photo-manifest.json');
function expectCharacterPhoto(figure,id){
  assert.ok(figure,'the member has a full character photograph');
  assert.equal(figure.getAttribute('data-character-id'),String(id));
  const image=figure.querySelector('.pj-character-photo-image');
  assert.ok(image,'the full figure contains its reviewed photo');
  const revision=characterPhotos.revisions?.[id]??characterPhotos.revision;
  assert.equal(new URL(image.src).pathname,`/features/pajang/assets/character-photos-${revision}/${id}.webp`);
}
const program=require('../features/pajang/node_modules/esbuild').buildSync({
  entryPoints:[path.join(root,'features/pajang/src/main.tsx')],bundle:true,write:false,
  format:'iife',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}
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
function fixture(t,url='https://ojjuda.test/features/pajang/station.html',{admin=false,radar=false,hidden=false,outfits=null,threadMessages=null,atlasLoad="ready"}={}){
  const errors=[];
  const console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM('<!doctype html><div id="station"></div>',{url,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console});
  const w=dom.window;
  // jsdom does not fetch image resources. Model the image-load boundary explicitly
  // so the portrait checks still verify the reviewed sprite after it loads.
  const pendingAtlases=[];
  w.Image=class {
    set src(value){
      this.url=value;
      if(atlasLoad==="delayed")pendingAtlases.push(this);
      else this.onload?.();
    }
  };
  const now=Date.parse('2026-11-19T01:00:00Z');
  w.Date.now=()=>now;
  t.after(()=>dom.window.close());
  w.scrollTo=(_x,y)=>{w.scrollY=y;w.dispatchEvent(new w.Event('scroll'));};
  w.HTMLElement.prototype.scrollTo=function(){};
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
  const state={day:'2026-11-19',slot:'am',question:{id:1,q:['오늘은 무엇을 하고 싶나요?']},nextAt:new Date(now+3600000).toISOString(),
    me,people:[peer,...sameCell],signals:[{src:'me',dst:'peer'},{src:'peer',dst:'me'}],messages:[],remaining:3,authenticated:true,
    locationEnabled:radar,locationVersion:0,locationChecked:radar,radarOn:radar};
  // Live radar responses use answer-location snapshots, not the general people
  // list. Keep the source answer and its location timestamp together.
  state.nearbyPeople=radar?state.people.map(person=>({...person,locationBasis:'last-answer',locationAt:now-60000,
    answers:[{kind:'question',day:state.day,slot:state.slot,question:state.question.q[0],body:person.body,at:now-60000}]})):[];
  const row={...peer,peer:peer.id,day:state.day,slot:state.slot,question:'오늘은 무엇을 하고 싶나요?',own:false,sent:true,received:true};
  w.pajangState=state;w.pajangArt={};
  w.OjjudaLocation={acceptPreference(){},subscribe(){return ()=>{};}};
  const calls=[],authListeners=new Set();
  let finishInquiry,session={access_token:'test-member-token',user:{id:'auth-member',is_anonymous:false}};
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
    else if(name==='submit_inquiry')result=new Promise(resolve=>{finishInquiry=()=>resolve({data:params.p_request_id});});
    else throw Error('Unexpected support operation '+name);
    result.setHeader=(key,value)=>{call.headers[key]=value;return result;};
    result.abortSignal=()=>result;
    return result;
  }}),rpc:(name,params)=>{
    calls.push({name,params});let data;
    if(name==='pajang_member')data=params.p_action==='thread'?(threadMessages??state.messages):state;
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
    else if(name==='pajang_assessment_peer')data={person:params.p_peer,intro:null,match:null,results:[],comparison:[]};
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
  async function readyPortrait(element){await until(()=>element?.dataset.atlasReady==="true");}
  async function click(selector,text){const element=byText(selector,text);assert.ok(element,'control '+text);element.click();await new Promise(resolve=>setTimeout(resolve,10));}
  function signOut(){session=null;for(const listener of authListeners)listener('SIGNED_OUT',null);}
  return {w,errors,calls,authListeners,signOut,readyPortrait,pendingAtlasCount:()=>pendingAtlases.length,finishAtlases(success){for(const image of pendingAtlases.splice(0))success?image.onload?.():image.onerror?.();},messages:state.messages,finishInquiry:()=>finishInquiry(),byText,until,click,menu:label=>click('nav a',label),modal:()=>w.document.querySelector('dialog[open]')};
}

// 대화 목록은 받은 신호와 함께 바로 보인다.
const chatList=async f=>{
  await f.until(()=>f.w.document.querySelector('.listperson [data-kind="chat"]'));
  assert.equal(f.w.document.querySelector('.inbox-page .seg'),null,'chat rows need no extra category tap');
};

test('the inbox shows received signals and pair-scoped conversation previews together',async t=>{
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html?tab=inbox'),{w}=f;
  const now=Date.now();
  w.pajangState.people.push({id:'incoming',name:'온유',avatarId:9,interest:'walk',region:'서울특별시'});
  w.pajangState.signals.push({src:'incoming',dst:'me',note:'산책 이야기를 나눠요.',at:now});
  f.messages.push(
    {id:'thread-old',src:'me',dst:'peer',body:'내 이전 메시지',at:now-4000},
    {id:'thread-latest',src:'peer',dst:'me',body:'다음에 같이 걸어요.',at:now-3000},
    {id:'another-owner',src:'someone-else',dst:'peer',body:'다른 회원의 비공개 대화',at:now-1000},
    {id:'another-peer',src:'me',dst:'another-peer',body:'내 다른 대화',at:now}
  );
  await f.until(()=>w.document.querySelector('.pj-visual-incoming')&&w.document.querySelector('[data-kind="chat"]'));
  assert.equal(w.document.querySelector('.inbox-page .seg'),null);
  const received=w.document.querySelector('.pj-visual-incoming');
  assert.equal(received.querySelector('strong').textContent,'온유');
  assert.equal(received.querySelector('p').textContent,'산책 이야기를 나눠요.');
  assert.equal(received.querySelector('[data-kind="received"]').disabled,false);
  const chat=w.document.querySelector('[data-kind="chat"]');
  assert.match(chat.textContent,/라온.*다음에 같이 걸어요\./);
  assert.doesNotMatch(chat.textContent,/내 이전 메시지|다른 회원의 비공개 대화|내 다른 대화/);
  assert.equal(chat.querySelector('time').dateTime,new Date(now-3000).toISOString());
  received.querySelector('.pj-visual-incoming-person').click();
  await f.until(()=>f.modal()?.querySelector('h2')?.textContent==='온유');
  assert.deepEqual(f.errors,[]);
});

test('returning from a loaded chat keeps its confirmed preview when station messages are empty',async t=>{
  const now=Date.now();
  const threadMessages=[
    {id:'old',src:'me',dst:'peer',body:'지난 인사',at:now-3000},
    {id:'latest',src:'peer',dst:'me',body:'다음 산책도 기대돼요.',at:now-2000},
    {id:'unrelated',src:'another-member',dst:'peer',body:'다른 회원의 비공개 문장',at:now}
  ];
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html?tab=inbox',{threadMessages}),{w}=f;
  await chatList(f);
  assert.deepEqual(f.messages,[],'the station payload supplies no thread preview');
  assert.doesNotMatch(w.document.querySelector('[data-kind="chat"]').textContent,/다음 산책도 기대돼요/);
  w.document.querySelector('[data-kind="chat"]').click();
  await f.until(()=>f.byText('.bubbleline p','다음 산책도 기대돼요.'));
  assert.doesNotMatch(w.document.querySelector('.chatlog').textContent,/다른 회원의 비공개 문장/);
  const reads=f.calls.filter(call=>call.name==='pajang_member'&&call.params.p_action==='thread').length;
  await f.menu('대화');await chatList(f);
  const chat=w.document.querySelector('[data-kind="chat"]');
  assert.match(chat.textContent,/다음 산책도 기대돼요\./);
  assert.doesNotMatch(chat.textContent,/지난 인사|다른 회원의 비공개 문장/);
  assert.equal(chat.querySelector('time').dateTime,new Date(now-2000).toISOString());
  assert.equal(f.calls.filter(call=>call.name==='pajang_member'&&call.params.p_action==='thread').length,reads,
    'the inbox reuses already-read messages without another thread request');
  assert.deepEqual(f.messages,[]);assert.deepEqual(f.errors,[]);
});

test('the React app closes its popup first and restores real tabs, including button-close and Forward',async t=>{
  const f=fixture(t),{w}=f;
  await f.until(()=>f.byText('nav a','오늘'));
  await f.menu('대화');await f.menu('내 정보');
  await f.click('.account-settings button .ojjuda-settings-label','사용법');
  await f.until(()=>f.modal());
  w.history.back();await f.until(()=>!f.modal());
  assert.equal(new URL(w.location.href).searchParams.get('tab'),'profile');
  w.history.back();await f.until(()=>new URL(w.location.href).searchParams.get('tab')==='inbox');
  w.history.forward();await f.until(()=>new URL(w.location.href).searchParams.get('tab')==='profile');
  await f.click('.account-settings button .ojjuda-settings-label','내가 남긴 답변');
  await f.until(()=>f.modal());
  f.modal().querySelector('[aria-label="닫기"]').click();await f.until(()=>!f.modal());
  w.history.back();await f.until(()=>new URL(w.location.href).searchParams.get('tab')==='inbox');
  w.history.forward();await f.until(()=>new URL(w.location.href).searchParams.get('tab')==='profile');
  w.history.forward();await f.until(()=>f.modal());
  assert.equal(f.modal().getAttribute('aria-label'),'내가 남긴 답변');
  assert.deepEqual(f.errors,[]);
});

test('character portraits keep the neutral fallback until the atlas loads',async t=>{
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html#answers',{atlasLoad:"delayed"}),{w}=f;
  const portrait=()=>w.document.querySelector('#answers .person .pj-character-portrait');
  await f.until(()=>portrait()?.dataset.atlasReady==="false"&&f.pendingAtlasCount()>0);
  assert.equal(portrait().style.backgroundImage,'none');
  await f.until(()=>{f.finishAtlases(true);return portrait()?.dataset.atlasReady==="true";});
  assert.match(portrait().style.backgroundImage,/avatars-20261125-03\.webp/);
});

test('a failed character atlas keeps the fallback instead of a broken portrait',async t=>{
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html#answers',{atlasLoad:"delayed"}),{w}=f;
  const portrait=()=>w.document.querySelector('#answers .person .pj-character-portrait');
  await f.until(()=>portrait()?.dataset.atlasReady==="false"&&f.pendingAtlasCount()>0);
  f.finishAtlases(false);
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(portrait().dataset.atlasReady,'false');
  assert.equal(portrait().style.backgroundImage,'none');
});

test('opening a chat from a feed profile returns to that feed instead of a fixed list or closed popup',async t=>{
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html#answers'),{w}=f;
  await f.until(()=>f.byText('#answers .person strong','라온'));
  await f.readyPortrait(w.document.querySelector('#answers .person .pj-character-portrait'));
  assert.match(w.document.querySelector('#answers .person .pj-character-portrait').style.backgroundImage,/avatars-20261125-03\.webp/);
  await f.click('#answers .person strong','라온');await f.until(()=>f.modal());
  const expanded=f.modal().querySelector('.pj-character-photo-preview');
  assert.match(expanded.getAttribute('aria-label'),/AI 사진/);
  expectCharacterPhoto(expanded.querySelector('.pj-character-figure'),9);
  await f.readyPortrait(expanded.querySelector('.pj-character-portrait'));
  assert.match(expanded.querySelector('.pj-character-portrait').style.backgroundImage,/avatars-20261125-03\.webp/);
  await f.click('dialog button','대화 열기');
  await f.until(()=>w.document.querySelector('.composer'));
  await f.readyPortrait(w.document.querySelector('.chatheader .pj-character-portrait'));
  assert.match(w.document.querySelector('.chatheader .pj-character-portrait').style.backgroundImage,/avatars-20261125-03\.webp/);
  assert.equal(new URL(w.location.href).searchParams.get('chat'),'peer');
  w.document.querySelector('.chatheader [aria-label="뒤로가기"]').click();
  await f.until(()=>!new URL(w.location.href).searchParams.has('tab'));
  assert.equal(f.modal(),null);assert.equal(w.document.querySelector('.composer'),null);
  w.history.forward();await f.until(()=>w.document.querySelector('.composer'));
  assert.equal(new URL(w.location.href).searchParams.get('chat'),'peer');
  assert.deepEqual(f.errors,[]);
});

test('own portrait and matched chat keep the selected photos through refresh and reentry', async t => {
  const f=fixture(t,undefined,{outfits:[205,202]}), {w}=f, doc=w.document;
  await f.until(()=>f.byText('nav a','내 정보'));
  await f.menu('내 정보');
  const portrait=doc.querySelector('.account-heading [role="img"]');
  assert.equal(portrait.dataset.genderTone,'male');
  await f.readyPortrait(portrait);
  assert.match(portrait.style.backgroundImage,/avatars-male-20261126-26\.webp/);

  await f.menu('대화');await chatList(f);
  await f.readyPortrait(doc.querySelector('.listperson .pj-character-portrait'));
  assert.match(doc.querySelector('.listperson .pj-character-portrait').style.backgroundImage,/avatars-20261126-26\.webp/);
  doc.querySelector('[data-kind="chat"]').click();
  const scenery=()=>doc.querySelector('.pj-chat-scenery');
  const photos=()=>[...scenery().querySelectorAll('.pj-character-photo-image')].map(image=>image.src);
  await f.until(()=>scenery()?.querySelectorAll('.pj-chat-photo-panel').length===2);
  const firstPhotos=photos();
  assert.equal(scenery().getAttribute('aria-hidden'),'true');
  expectCharacterPhoto(scenery().querySelector('.pj-chat-photo-panel.peer .full'),202);
  expectCharacterPhoto(scenery().querySelector('.pj-chat-photo-panel.self .full'),205);
  assert.equal(scenery().querySelector('.pj-chat-backdrop'),null,'photo panels do not mix in the retired backdrop');
  assert.equal(doc.querySelector('.chatlog').contains(scenery()),false);

  f.messages.push({id:'reply',src:'peer',dst:'me',body:'테스트 답장',at:123456789});
  doc.dispatchEvent(new w.Event('visibilitychange'));
  await f.until(()=>f.byText('.bubbleline p','테스트 답장'));
  assert.deepEqual(photos(),firstPhotos,'a message refresh keeps both member photos');
  await f.menu('대화');await chatList(f);
  doc.querySelector('[data-kind="chat"]').click();
  await f.until(()=>scenery()?.querySelectorAll('.pj-chat-photo-panel').length===2);
  assert.deepEqual(photos(),firstPhotos,'reopening cannot replace a selected outfit with another member photo');
  assert.deepEqual(f.errors,[]);
});

test('the neutral privacy costumes keep their fallback scene during messages and refresh it on reentry',async t=>{
  const f=fixture(t,undefined,{hidden:true}),{w}=f,doc=w.document;
  await f.until(()=>f.byText('nav a','대화'));
  w.Math.random=()=>0;
  await f.menu('대화');await chatList(f);doc.querySelector('[data-kind="chat"]').click();
  const scenery=()=>doc.querySelector('.pj-chat-scenery');
  const backdrop=()=>scenery()?.querySelector('.pj-chat-backdrop')?.style.backgroundImage;
  await f.until(backdrop);const firstScene=backdrop();
  assert.match(firstScene,/avatar-bg-20261125-[1-8]\.webp/);
  for(const side of ['peer','self'])assert.match(scenery().querySelector('.pj-chat-'+side+' .full').style.backgroundImage,/avatar-tree-20261125\.webp/);
  assert.equal(scenery().querySelector('.pj-character-photo-image'),null,'hidden gender never reveals a human photo');
  w.Math.random=()=>.999;
  f.messages.push({id:'private-reply',src:'peer',dst:'me',body:'사진 공개 없이 대화해요.',at:123456789});
  doc.dispatchEvent(new w.Event('visibilitychange'));await f.until(()=>f.byText('.bubbleline p','사진 공개 없이 대화해요.'));
  assert.equal(backdrop(),firstScene,'message reads preserve the existing fallback scene');
  await f.menu('대화');await chatList(f);doc.querySelector('[data-kind="chat"]').click();
  await f.until(backdrop);assert.notEqual(backdrop(),firstScene,'a new entry chooses another fallback scene');
  assert.deepEqual(f.errors,[]);
});

for(const [name,outfits,sheet] of [
  ['City Walk',[207,206],'avatars-city-walk-20261127.webp'],
  ['Pinstripe',[209,208],'avatars-pinstripe-20261128.webp'],
  ['Mocha',[211,210],'avatars-mocha-20261128.webp']
]){
  test(name+' keeps the correct portrait cells and corresponding member photos in chat',async t=>{
    const f=fixture(t,undefined,{outfits}), doc=f.w.document;
    await f.until(()=>f.byText('nav a','내 정보'));
    await f.menu('내 정보');
    const own=doc.querySelector('.account-heading [role="img"]');
    await f.readyPortrait(own);
    await f.menu('대화');await chatList(f);
    const peer=doc.querySelector('.listperson .pj-character-portrait');
    await f.readyPortrait(peer);
    doc.querySelector('[data-kind="chat"]').click();
    await f.until(()=>doc.querySelector('.pj-chat-scenery'));
    const scene=doc.querySelector('.pj-chat-scenery');
    const peerPanel=scene.querySelector('.pj-chat-photo-panel.peer'), ownPanel=scene.querySelector('.pj-chat-photo-panel.self');
    for(const figure of [own,peer]){
      assert.ok(figure.style.backgroundImage.includes(sheet));
    }
    const column=figure=>parseFloat(figure.style.backgroundPosition);
    assert.ok(column(own)>column(peer));
    expectCharacterPhoto(peerPanel.querySelector('.full'),outfits[1]);
    expectCharacterPhoto(ownPanel.querySelector('.full'),outfits[0]);
    assert.equal(peerPanel.querySelector('.pj-character-portrait').style.backgroundPosition,peer.style.backgroundPosition);
    assert.equal(ownPanel.querySelector('.pj-character-portrait').style.backgroundPosition,own.style.backgroundPosition);
  });
}

test('outgoing signal and its result show the same member portrait',async t=>{
  const f=fixture(t),{w}=f;
  await f.until(()=>f.byText('nav a','대화'));
  w.pajangState.signals=[{src:'me',dst:'peer'}];
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  await f.menu('대화');await f.click('button','보낸 신호 1');
  await f.until(()=>f.byText('button','상태 보기'));
  const listPortrait=w.document.querySelector('.listperson .pj-character-portrait');
  await f.readyPortrait(listPortrait);
  assert.match(listPortrait.style.backgroundImage,/avatars-20261125-03\.webp/);
  await f.click('button','상태 보기');await f.until(()=>f.modal());
  const result=f.modal().querySelector('.resultart .pj-character-portrait');
  await f.readyPortrait(result);
  assert.match(result.style.backgroundImage,/\/hd\/avatars-20261125-03\.webp/);
  assert.equal(result.style.backgroundPosition,listPortrait.style.backgroundPosition);
  assert.equal(result.getAttribute('aria-label'),listPortrait.getAttribute('aria-label'));
  assert.deepEqual(f.errors,[]);
});

test('members who hide gender wear the neutral tree on every public surface',async t=>{
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html#answers',{radar:true,hidden:true}),doc=f.w.document;
  async function treePortrait(scope){
    const portrait=doc.querySelector(scope+' .pj-character-portrait');
    assert.ok(portrait,scope+' has a portrait');
    assert.match(portrait.getAttribute('aria-label'),/나무/);
    assert.equal(portrait.getAttribute('data-gender-tone'),null);
    await f.readyPortrait(portrait);
    assert.match(portrait.style.backgroundImage,/tree/i);
  }
  await f.until(()=>f.byText('#answers .person strong','라온'));
  await treePortrait('#answers .person');
  await f.click('#answers .person strong','라온');await f.until(()=>f.modal());
  const expanded=f.modal().querySelector('.pj-character-preview');
  assert.match(expanded.getAttribute('aria-label'),/나무/);
  assert.equal(expanded.getAttribute('data-gender-tone'),null);
  assert.match(expanded.querySelector('.pj-character-preview-art').style.backgroundImage,/avatar-tree-20261125\.webp/);
  await f.click('dialog button','대화 열기');
  await f.until(()=>doc.querySelector('.composer'));
  await treePortrait('.chatheader');
  for(const side of ['peer','self']){
    const full=doc.querySelector('.pj-chat-'+side+' .pj-character-figure.full');
    assert.ok(full,'the neutral full-height costume is rendered on the '+side+' side');
    assert.match(full.style.backgroundImage,/tree/i);
  }
  await f.menu('대화');await chatList(f);await treePortrait('.listperson');
  await f.menu('내 정보');await treePortrait('.account-heading');
  await f.menu('오늘');await f.click('button','내 주변');
  await f.until(()=>doc.querySelector('.scope-person'));
  await treePortrait('.scope-self');
  const marker=doc.querySelector('.scope-person[aria-label^="라온"]');
  assert.equal(marker.getAttribute('data-gender-tone'),null);
  marker.click();await f.until(()=>f.byText('.radar-identity h2','라온'));
  await treePortrait('.radar-identity');
});

test('a directly opened chat replaces itself with its list and legal pages stay in the same tab',async t=>{
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html?tab=chat&chat=peer'),{w}=f;
  await f.until(()=>w.document.querySelector('.composer'));
  w.document.querySelector('.chatheader [aria-label="뒤로가기"]').click();
  await f.until(()=>new URL(w.location.href).searchParams.get('tab')==='inbox');
  assert.equal(w.history.length,1);
  w.eval(fs.readFileSync(path.join(root,'shared/brand/service-banners.js'),'utf8'));
  await f.menu('내 정보');
  const banners=w.document.querySelector('ojjuda-service-banners[current="pajang"]');
  assert.ok(banners);
  const links=banners.querySelectorAll('a[data-service]');
  assert.equal(links.length,1,'Pajang settings shows a single tester banner');
  const link=links[0];
  assert.equal(link.dataset.service,'tester');
  const url=new URL(link.href);
  assert.equal(url.pathname+url.search,'/tester/?from=pajang');
  assert.equal(link.target,'_top');
  for(const name of ['이용약관','개인정보처리방침'])assert.equal(f.byText('.account-settings a .ojjuda-settings-label',name).closest('a').target,'');
  assert.deepEqual(f.errors,[]);
});

test('the administrator app download stays tied to the current account through popup and tab history',async t=>{
  const f=fixture(t,undefined,{admin:true}),{w}=f;
  const adminEntry=()=>w.document.querySelector('.account-settings a[href="/admin/app/"]');
  await f.until(()=>f.byText('nav a','오늘')&&w.document.querySelector('.balance-hero'));
  // Likes watch the member for the lifetime of the app. Settings must add and
  // dispose its own permission watcher without replacing or leaking that one.
  const memberListeners=new Set(f.authListeners);
  assert.equal(memberListeners.size,1,'the mounted member app owns one likes account watcher');
  const permissionListeners=()=>[...f.authListeners].filter(listener=>!memberListeners.has(listener));
  await f.menu('내 정보');await f.until(adminEntry);
  assert.equal(adminEntry().target,'_top');
  assert.equal(adminEntry().querySelector('.ojjuda-settings-label').textContent,'오쭈다 관리자 앱 다운로드');
  assert.equal(permissionListeners().length,1,'settings adds exactly one administrator watcher');
  const firstPermissionListener=permissionListeners()[0];
  assert.deepEqual(f.authListeners,new Set([...memberListeners,firstPermissionListener]));
  const checks=f.calls.filter(call=>call.name==='is_admin').length;

  await f.click('.account-settings button .ojjuda-settings-label','사용법');
  await f.until(()=>f.modal());
  w.history.back();await f.until(()=>!f.modal());
  assert.ok(adminEntry(),'closing a popup keeps the current settings and permission check');
  assert.equal(f.calls.filter(call=>call.name==='is_admin').length,checks);
  assert.deepEqual(f.authListeners,new Set([...memberListeners,firstPermissionListener]),'popup history neither replaces nor duplicates auth watchers');

  await f.menu('오늘');await f.until(()=>permissionListeners().length===0);
  assert.deepEqual(f.authListeners,memberListeners,'leaving settings disposes only its administrator watcher');
  w.history.back();await f.until(adminEntry);
  assert.equal(new URL(w.location.href).searchParams.get('tab'),'profile');
  assert.equal(permissionListeners().length,1,'restored settings owns exactly one permission watcher');
  const restoredPermissionListener=permissionListeners()[0];
  assert.notEqual(restoredPermissionListener,firstPermissionListener,'the old settings watcher was disposed');
  assert.deepEqual(f.authListeners,new Set([...memberListeners,restoredPermissionListener]));
  assert.equal(f.calls.filter(call=>call.name==='is_admin').length,checks+1,'restored settings check the live account again');
  f.signOut();await f.until(()=>!adminEntry());
  assert.deepEqual(f.authListeners,new Set([restoredPermissionListener]),'sign-out invalidates and disposes the likes account watcher');
  await f.menu('오늘');await f.until(()=>f.authListeners.size===0);
  assert.deepEqual(f.errors,[]);
});

test('ordinary Pajang members do not see an administrator app download',async t=>{
  const f=fixture(t),{w}=f;
  await f.until(()=>f.byText('nav a','내 정보'));
  await f.menu('내 정보');
  await f.until(()=>f.calls.some(call=>call.name==='is_admin'));
  assert.ok(w.document.querySelector('.account-settings'));
  assert.equal(w.document.querySelector('.account-settings a[href="/admin/app/"]'),null);
  assert.equal(f.byText('.account-settings .ojjuda-settings-label','오쭈다 관리자 앱 다운로드'),undefined);
  assert.deepEqual(f.errors,[]);
});

test('individual radar markers preserve person selection through popup Back and the chat returns to the radar',async t=>{
  const f=fixture(t,'https://ojjuda.test/features/pajang/station.html?view=radar',{radar:true}),{w}=f;
  const markers=()=>[...w.document.querySelectorAll('.scope-person')];
  const select=async name=>{markers().find(node=>node.getAttribute('aria-label').startsWith(name+',')).click();await f.until(()=>f.byText('.radar-identity h2',name));};
  await f.until(()=>markers().length===3);
  await f.readyPortrait(w.document.querySelector('.scope-self .pj-character-portrait'));
  assert.match(w.document.querySelector('.scope-self .pj-character-portrait').style.backgroundImage,/avatars-male-20261125-25\.webp/);
  const separate=markers().find(node=>node.getAttribute('aria-label').startsWith('라온,'));
  await f.readyPortrait(separate.querySelector('.pj-character-portrait'));
  assert.match(separate.querySelector('.pj-character-portrait').style.backgroundImage,/avatars-20261125-03\.webp/);
  assert.deepEqual(markers().map(node=>node.querySelector('.scope-person-name').textContent).sort(),['도','라','소']);
  assert.equal(w.document.querySelectorAll('.scope-person.scope-same-cell').length,2);
  assert.equal(w.document.querySelectorAll('.scope-person.scope-same-cell .scope-person-dot').length,2);
  assert.ok(markers().filter(node=>node.classList.contains('scope-same-cell')).every(node=>node.querySelector('.scope-person-name').hidden),'crowded same-cell dots retain their full accessible names while hiding initials');
  assert.equal(w.document.querySelectorAll('.radar-links line').length,1,'same-cell markers never receive an invented bearing');
  await select('소담');
  await f.readyPortrait(w.document.querySelector('.radar-identity .pj-character-portrait'));
  assert.match(w.document.querySelector('.radar-identity .pj-character-portrait').style.backgroundImage,/avatars-20261125-01\.webp/,'older member data uses the white-shirt portrait');
  const positions=markers().map(node=>[node.style.left,node.style.top]);
  await f.click('button','공개 정보 보기');await f.until(()=>f.modal());
  assert.ok(f.byText('dialog h2','소담'));
  w.history.back();await f.until(()=>!f.modal());
  assert.ok(f.byText('.radar-identity h2','소담'));
  assert.deepEqual(markers().map(node=>[node.style.left,node.style.top]),positions);
  await select('라온');await f.click('button','공개 정보 보기');await f.until(()=>f.modal());
  await f.click('dialog button','대화 열기');await f.until(()=>w.document.querySelector('.composer'));
  w.document.querySelector('.chatheader [aria-label="뒤로가기"]').click();
  await f.until(()=>markers().length===3);
  assert.equal(new URL(w.location.href).searchParams.get('view'),'radar');
  assert.equal(f.modal(),null);
  w.history.forward();await f.until(()=>w.document.querySelector('.composer'));
  assert.equal(new URL(w.location.href).searchParams.get('chat'),'peer');
  assert.deepEqual(f.errors,[]);
});

test('support closes before the visited tab and withdrawal replaces it without resurrecting private support',async t=>{
  const f=fixture(t),{w}=f;
  const support=()=>w.document.querySelector('.note-support-layer:not([hidden])');
  await f.until(()=>f.byText('nav a','오늘'));await f.menu('대화');await f.menu('내 정보');
  assert.equal(f.byText('.account-settings button .ojjuda-settings-label','회원 탈퇴'),undefined);
  await f.click('.account-settings button .ojjuda-settings-label','문의·의견');
  await f.until(()=>w.document.querySelector('#note-inquiry-body'));
  w.history.back();await f.until(()=>!support());
  assert.equal(new URL(w.location.href).searchParams.get('tab'),'profile');
  w.history.forward();await f.until(()=>support());
  await f.click('.note-support-layer button','닫기');await f.until(()=>!support());
  await f.until(()=>w.history.state.pajangNavigation.modal===null);
  w.history.back();await f.until(()=>new URL(w.location.href).searchParams.get('tab')==='inbox');
  w.history.forward();await f.until(()=>new URL(w.location.href).searchParams.get('tab')==='profile');
  w.history.forward();await new Promise(resolve=>setTimeout(resolve,30));await f.until(()=>w.history.state.pajangNavigation.modal===null);
  assert.equal(support(),null,'Forward cannot reopen support owned by the previous settings mount');
  await f.click('.account-settings button .ojjuda-settings-label','문의·의견');
  await f.until(()=>w.document.querySelector('#note-inquiry-body'));
  const disclosure=w.document.querySelector('[data-support-account]');
  assert.equal(disclosure.open,false);
  await f.click('.note-support-layer button','회원 탈퇴 안내');
  assert.equal(f.modal(),null,'collapsed account guidance cannot open withdrawal');
  w.document.querySelector('[data-support-account-toggle]').click();
  assert.equal(disclosure.open,true);
  await f.click('.note-support-layer button','회원 탈퇴 안내');
  await f.until(()=>f.modal()?.getAttribute('aria-label')==='오쭈다 회원탈퇴');
  assert.equal(support(),null);
  await f.click('dialog button','취소');await f.until(()=>!f.modal());
  w.history.back();await f.until(()=>new URL(w.location.href).searchParams.get('tab')==='inbox');
  assert.equal(support(),null);assert.deepEqual(f.errors,[]);
});

test('Back during an inquiry send preserves its form and exact history entry until the request finishes',async t=>{
  const f=fixture(t),{w}=f;
  await f.until(()=>f.byText('nav a','오늘'));await f.menu('내 정보');
  await f.click('.account-settings button .ojjuda-settings-label','문의·의견');
  await f.until(()=>w.document.querySelector('#note-inquiry-body'));
  const field=w.document.querySelector('#note-inquiry-body'),state=structuredClone(w.history.state),length=w.history.length;
  field.value='작성 중 문의';field.form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await f.until(()=>!w.OjjudaNoteSupport.canLeave());
  w.history.back();
  await new Promise(resolve=>setTimeout(resolve,30));
  await f.until(()=>JSON.stringify(w.history.state)===JSON.stringify(state));
  assert.equal(JSON.stringify(w.history.state),JSON.stringify(state));assert.equal(w.history.length,length);
  assert.equal(w.document.querySelector('#note-inquiry-body'),field);assert.equal(field.value,'작성 중 문의');
  assert.equal(w.OjjudaNoteSupport.isOpen(),true);
  f.finishInquiry();await f.until(()=>w.OjjudaNoteSupport.canLeave());
  await f.click('.note-support-layer button','닫기');await f.until(()=>w.history.state.pajangNavigation.modal===null);
  w.history.back();await f.until(()=>!new URL(w.location.href).searchParams.has('tab'));
  assert.deepEqual(f.errors,[]);
});

test('question suggestions use one popup entry and pending submission keeps the form until confirmed',async t=>{
  const f=fixture(t),{w}=f;
  await f.until(()=>f.byText('nav a','오늘'));
  await f.menu('대화');await f.menu('오늘');
  await f.until(()=>!w.document.querySelector('.question-suggest').disabled);
  await f.click('button','이 질문 어때요?');await f.until(()=>f.modal());
  const length=w.history.length;
  assert.equal(w.history.state.pajangNavigation.resume,'suggestion');
  w.history.back();await f.until(()=>!f.modal());
  assert.equal(new URL(w.location.href).searchParams.get('tab'),null);
  w.history.forward();await f.until(()=>f.modal());
  const field=w.document.getElementById('question-suggestion-body');
  assert.equal(field.value,'');
  Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(field,'함께 나누고 싶은 행복은?');
  field.dispatchEvent(new w.Event('input',{bubbles:true}));
  await f.until(()=>!f.byText('dialog button','질문 보내기').disabled);
  await f.click('dialog button','질문 보내기');
  await f.until(()=>f.calls.some(call=>call.name==='submit_inquiry'));
  const state=JSON.stringify(w.history.state);
  assert.equal(f.modal().querySelector('[aria-label="닫기"]').disabled,true);
  w.history.back();await new Promise(resolve=>setTimeout(resolve,30));
  await f.until(()=>JSON.stringify(w.history.state)===state);
  assert.equal(w.document.getElementById('question-suggestion-body'),field);
  assert.equal(w.history.length,length);
  const submitted=f.calls.find(call=>call.name==='submit_inquiry');
  assert.equal(submitted.headers.Authorization,'Bearer test-member-token');
  assert.ok(!state.includes('함께 나누고 싶은 행복'));
  f.finishInquiry();await f.until(()=>!f.modal());
  w.history.back();await f.until(()=>new URL(w.location.href).searchParams.get('tab')==='inbox');
  assert.deepEqual(f.errors,[]);
});
