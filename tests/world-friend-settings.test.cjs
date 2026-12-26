const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM, VirtualConsole} = require('jsdom');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'world.html'), 'utf8');
let source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
  .replaceAll('import.meta.env', '({})')
  .replace('import { screw3d as screwGame } from "./games/screw/screw3d.js";', 'const screwGame={};');
source = source.slice(0, source.indexOf('j1(()=>H());gm('));
source += '\nwindow.friendTest={auth:D,state:g,model:P,actions:sr,render:H,load:ke,notice:openWorldNotification,openLinkedAccountSetting,startRealtime:fy,pendingCount:wd,setNotifier(value){worldNotifications=value;},setClient(client){S=client;}};';
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
async function until(condition) { for (let i=0; i<50; i++) { if(condition())return; await tick(); } assert.ok(condition(), 'friend UI finishes updating'); }

(async()=>{
 const errors=[], calls=[], messages=[], accountWrites=[],events=[];
 const virtualConsole = new VirtualConsole();virtualConsole.on('jsdomError', error=>errors.push(error.message));
 const dom = new JSDOM('<div id="app"></div><div id="modal-root"></div><div id="toast"></div>', {
  url:'https://ojjuda.kr/world.html?tab=my', runScripts:'outside-only', pretendToBeVisual:true, virtualConsole
 });
 try {
  const w=dom.window;
  w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  w.ResizeObserver=class{observe(){}disconnect(){}};
  w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.fetch=async()=>({ok:true,json:async()=>({}),text:async()=>''});
  w.eval(source);
  w.eval(fs.readFileSync(path.join(root,'app/world/world-deferred-features.js'),'utf8'));
  w.eval(fs.readFileSync(path.join(root,'note/support.js'),'utf8'));
  w.OjjudaAccountDeletion={run:async()=>{accountWrites.push('delete');}};
  const t=w.friendTest, doc=w.document;
  const profiles=['accepted','incoming','decline','outgoing','new','park-in','park-out','legacy-in'].map(id=>({id,nickname:id==='new'?'새 친구':id,bio:'함께 게임해요',mood:'😊'}));
  let rows=[['a','owner','accepted','accepted'],['b','incoming','owner','pending'],['c','decline','owner','pending'],['d','owner','outgoing','pending']]
    .map(([id,requester,addressee,status])=>({id,requester,addressee,status,app:'agit'}));
  rows.push({id:'park-in',requester:'park-in',addressee:'owner',status:'pending',app:'park'},
    {id:'park-out',requester:'owner',addressee:'park-out',status:'pending',app:'park'},
    {id:'legacy-in',requester:'legacy-in',addressee:'owner',status:'pending',app:'legacy'});
  let failNext=false, deferred=null;
  const client={
   channel(){const channel={on(type,filter,callback){events.push({filter,callback});return channel;},subscribe(){return channel;}};return channel;},
   auth:{onAuthStateChange(){},async signOut(){accountWrites.push('signOut');return{};}},
   schema(){return{rpc:async name=>{
    assert.ok(['get_note_state','list_my_inquiries'].includes(name),'support only reads guidance and the inquiry list');
    return{data:name==='get_note_state'?{}:[]};
   }};},
   from(table){
   assert.ok(['friendships','profiles'].includes(table), 'retired content must never be queried: '+table);
   calls.push(table);
   let action='select', value, ids, key, pattern, excluded;const filters=[];
   const query={select(){return this;},in(field,list){ids=list;return this;},ilike(field,text){pattern=text;return this;},neq(field,id){excluded=id;return this;},limit(){return this;},
    insert(item){action='insert';value=item;return this;},delete(){action='delete';return this;},eq(field,id){if(field==='id')key=id;filters.push([field,id]);return this;},
    then(resolve,reject){return Promise.resolve().then(async()=>{
     if(table==='friendships'&&action==='select'&&deferred){const pause=deferred;deferred=null;return await pause;}
     if(failNext){failNext=false;return {error:{message:'synthetic offline'}};}
     if(action==='insert'){assert.equal(value.app,'agit');if(rows.some(row=>row.app===value.app&&[row.requester,row.addressee].includes(value.requester)&&[row.requester,row.addressee].includes(value.addressee)))return {error:{code:'23505',message:'friendships_pair'}};rows.push({id:'new-request',...value,status:'pending'});messages.push('request');return {data:null};}
     if(action==='delete'){rows=rows.filter(row=>!filters.every(([field,value])=>row[field]===value));messages.push('delete:'+key);return {data:null};}
     if(table==='friendships')return {data:rows.filter(row=>(row.requester===t.auth.user.id||row.addressee===t.auth.user.id)&&filters.every(([field,value])=>row[field]===value))};
     return {data:profiles.filter(profile=>(!ids||ids.includes(profile.id))&&profile.id!==excluded&&(!pattern||profile.nickname.includes(pattern.slice(1,-1))))};
    }).then(resolve,reject);}
   };return query;
  },async rpc(name,args){assert.equal(name,'accept_friend');assert.equal(args.p_app,'agit');rows.find(row=>row.id===args.req_id).status='accepted';messages.push('accept');return {data:true};}};
  t.setClient(client);t.auth.online=true;t.auth.user={id:'owner'};t.state.tab='my';t.render();
  assert.equal(doc.querySelector('.topbar [data-act=feedback-open]').textContent,'오류 신고');
  const group=()=>doc.querySelector('[data-my-group="friends"]');
  const click=selector=>{const button=doc.querySelector(selector);assert.ok(button,selector);button.click();};
  assert.equal(calls.length,0,'closed settings do not fetch friends');
  assert.equal(doc.querySelector('.world-settings-header h2').textContent,'오쭈다 라운지 설정');
  const gps=doc.querySelector('[data-agit-gps="owner"][role="switch"]');
  assert.ok(gps);
  assert.match(gps.textContent,/오쭈다 라운지 위치 사용/);
  assert.equal(gps.getAttribute('aria-checked'),'true');
  assert.deepEqual([...doc.querySelectorAll('.world-settings-page .ojjuda-settings-heading')].map(node=>node.textContent),
   ['내 계정','이용 설정','이용 안내','계정 관리'],'settings retain the Park-style section order');
  const account=doc.querySelector('.ojjuda-settings-group[aria-label="내 계정"] > .ojjuda-settings-list');
  assert.equal(account.firstElementChild.dataset.act,'member-info-open','personal information opens directly from the first account row');
  assert.equal(account.querySelector('[data-my-group="profile"] [data-act="member-info-open"]'),null);
  assert.equal(group().closest('.ojjuda-settings-list'),account,'friend management stays in the account section');
  const close=doc.querySelector('.world-settings-close');
  assert.equal(close.dataset.act,'navigation-back','closing settings returns to the actual previous screen');
  assert.equal(doc.querySelector('.world-settings-page [data-act="account-delete-open"]'),null);
  for (const key of ['profile','notifications']) {
    t.openLinkedAccountSetting(new URL('/world.html?tab=my&setting='+key,w.location));
    const panel=doc.querySelector('[data-my-group="'+key+'"]');
    assert.equal(panel.open,true);
    const control=panel.querySelector(key==='profile'?'#p-nick':'[data-set="notify.friend"]');
    assert.ok(control);
    panel.open=false;
  }
  click('[data-act="support-open"]');
  await until(()=>doc.querySelector('#note-inquiry-body'));
  const support=doc.querySelector('.note-support-layer [role="dialog"]');
  const accountDisclosure=support.querySelector('[data-support-account]');
  const withdrawal=support.querySelector('[data-support-withdrawal]');
  assert.equal(withdrawal.closest('footer').hidden,false);
  assert.equal(support.lastElementChild,withdrawal.closest('footer'),'withdrawal follows all support content');
  assert.equal(accountDisclosure.open,false,'support starts with account management collapsed');
  withdrawal.click();
  assert.equal(w.OjjudaNoteSupport.isOpen(),true);
  assert.equal(doc.querySelector('#del-nick'),null,'a collapsed withdrawal control cannot open the form');
  support.querySelector('[data-support-account-toggle]').click();
  assert.equal(accountDisclosure.open,true);
  assert.equal(withdrawal.textContent,'회원 탈퇴 안내');
  assert.equal(doc.querySelector('#del-nick'),null,'opening account management does not start withdrawal');
  assert.deepEqual(accountWrites,[]);
  withdrawal.click();
  assert.equal(w.OjjudaNoteSupport.isOpen(),false);
  assert.ok(doc.querySelector('#del-nick'),'the existing World nickname confirmation opens');
  assert.equal(doc.querySelector('#del-nick').value,'');
  assert.deepEqual(accountWrites,[],'opening support and withdrawal has no destructive effect');
  click('#modal-root .mfoot [data-act="close"]');
  assert.equal(doc.querySelector('#del-nick'),null);
  assert.deepEqual(accountWrites,[],'cancelling withdrawal neither deletes nor signs out');
  click('[data-act="support-open"]');
  await until(()=>doc.querySelector('#note-inquiry-body'));
  assert.equal(accountDisclosure.open,false,'reopening support never leaves withdrawal expanded');
  w.OjjudaNoteSupport.close();
  t.openLinkedAccountSetting(new URL('/world.html?tab=my&setting=friends',w.location));await until(()=>doc.querySelector('#fr-q'));
  assert.equal(group().open,true);
  assert.ok(group().textContent.includes('친구 1명'));
  assert.ok(!group().textContent.includes('park-in')&&!group().textContent.includes('park-out')&&!group().textContent.includes('legacy-in'),'other-app pending relations stay hidden');
  assert.equal(await t.pendingCount(),2,'incoming badge counts only Agit pending rows');
  const cross=doc.querySelector('#fr-q');cross.value='park-in';cross.dispatchEvent(new w.Event('input',{bubbles:true}));
  doc.querySelector('#fr-search-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  const firstSearchCount=calls.filter(table=>table==='profiles').length;
  doc.querySelector('#fr-search-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(calls.filter(table=>table==='profiles').length,firstSearchCount,'concurrent identical queries share one search');
  await until(()=>doc.querySelector('[data-act="fr-request"][data-uid="park-in"]'));
  click('[data-act="fr-request"][data-uid="park-in"]');await tick();
  await until(()=>t.model.outgoing.some(item=>item.p.id==='park-in'));
  assert.equal(rows.filter(row=>[row.requester,row.addressee].includes('park-in')).length,2);
  assert.ok(messages.includes('request'));
  let refreshes=0;t.setNotifier({refresh(){refreshes++;},isOpen(){return false;},attach(){}});
  t.startRealtime();
  for(const app of ['park','legacy',undefined])for(const event of events)event.callback({new:{app,status:event.filter.event==='INSERT'?'pending':'accepted'}});
  assert.equal(refreshes,0,'other-app realtime changes do not show Agit alerts');
  rows.find(row=>row.id==='park-out').status='accepted';
  const beforePark=calls.length;events[1].callback({new:{...rows.find(row=>row.id==='park-out')}});await tick();assert.equal(calls.length,beforePark);await t.load();
  assert.ok(!t.model.friends.some(profile=>profile.id==='park-out'),'Park approval stays in Park');
  assert.equal(refreshes,0,'common friend refresh does not create a foreign-app notification');
  rows.find(row=>row.id==='park-out').status='pending';await t.load();
  events[0].callback({new:{app:'agit',status:'pending'}});await tick();assert.equal(refreshes,1);
  events[1].callback({new:{app:'agit',status:'accepted'}});await tick();assert.equal(refreshes,2);
  assert.equal(group().querySelector('[data-act="visit"]'),null);
  assert.deepEqual([...doc.querySelectorAll('.bottomnav [data-tab]')].map(item=>item.textContent.trim()),['오쭈다 라운지','오락실','나들이','설정']);

  const search=doc.querySelector('#fr-q');search.value='새 친구';search.dispatchEvent(new w.Event('input',{bubbles:true}));
  doc.querySelector('#fr-search-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>doc.querySelector('[data-act="fr-request"][data-uid="new"]'));
  click('[data-act="fr-request"][data-uid="new"]');await until(()=>t.model.outgoing.some(item=>item.p.id==='new'));
  assert.equal(group().open,true,'friend actions remain inside expanded settings');
  assert.equal(doc.querySelector('#fr-q').value,'새 친구','search draft survives an action');
  click('[data-act="fr-accept"][data-req="b"]');await until(()=>t.model.friends.length===2);
  click('[data-act="fr-decline"][data-req="c"]');await until(()=>t.model.incoming.length===0);
  click('[data-act="fr-cancel"][data-req="d"]');await until(()=>!t.model.outgoing.some(item=>item.req==='d'));
  click('[data-act="fr-remove"][data-req="a"]');assert.ok(doc.querySelector('#modal-root').textContent.includes('친구 목록에서 삭제'));
  click('[data-act="confirm-ok"]');await until(()=>!t.model.friends.some(item=>item.id==='accepted'));
  assert.ok(messages.includes('request')&&messages.includes('accept')&&messages.includes('delete:a'));

  t.actions.tab({tab:'arcade'});await t.notice('friends','b');
  assert.equal(t.state.tab,'my');assert.equal(group().open,true,'friend notifications open the settings section');
  t.model.at=0;failNext=true;t.actions['fr-retry']();await until(()=>doc.querySelector('[data-act="fr-retry"]'));
  click('[data-act="fr-retry"]');await until(()=>doc.querySelector('#fr-q'));

  let release;deferred=new Promise(resolve=>{release=resolve;});const oldLoad=t.load();await tick();
  t.auth.user={id:'other-owner'};t.render();
  assert.equal(t.model.friends.length,0);assert.equal(t.model.results,null);assert.equal(group().open,false);
  release({data:rows});await oldLoad;
  assert.equal(t.model.friends.length,0,'a previous account response cannot restore its friend list');
  group().open=true;await until(()=>t.model.loaded);assert.equal(t.model.friends.length,0);
  t.auth.online=false;t.auth.user=null;t.render();
  assert.equal(group(),null,'guests cannot manage a previous account');
  assert.deepEqual([...doc.querySelectorAll('[data-guest-account="agit"] a')].map(link=>[link.textContent,link.getAttribute('href')]),[['회원가입','/?auth=signup&next=world&from=agit-settings'],['로그인','/?auth=login&next=world&from=agit-settings']]);
  assert.deepEqual(errors,[]);
  console.log('PASS: settings entry, search, request, accept, decline, cancel, confirmed removal, notification route, retry and account isolation');
 } finally { dom.window.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
