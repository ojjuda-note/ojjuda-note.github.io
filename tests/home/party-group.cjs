// node --test tests/home/party-group.cjs
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const site=path.resolve(__dirname,'../..');
const user='10000000-0000-4000-8000-000000000001';
const first='20000000-0000-4000-8000-000000000001';
const second='20000000-0000-4000-8000-000000000002';
const room=id=>({id,name:id===first?'일요일':'화요일',member_count:3});
let browser;
before(async()=>{browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});});
after(async()=>{await browser?.close();});

async function fixture(t,rooms,{hash='',last,account=user,delay=false,invalid=false}={}){
 const page=await browser.newPage({viewport:{width:360,height:800}});
 page.setDefaultTimeout(5000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 t.after(async()=>{await page.close();assert.deepEqual(errors,[]);});
 await page.route('**/*',route=>{
  const file=new URL(route.request().url()).pathname;
  if(file==='/world.html')return route.fulfill({contentType:'text/html',body:'<body class="world-redesign"><main id="app"></main></body>'});
  if(file==='/groups/app.js')return route.fulfill({path:path.join(site,file)});
  if(file.endsWith('.css')||file.endsWith('.js'))return route.fulfill({contentType:file.endsWith('.css')?'text/css':'text/javascript',body:''});
  return route.abort();
 });
 await page.goto('https://test.invalid/world.html?tab=group'+hash);
 await page.addScriptTag({path:path.join(site,'app/world/world-group-tab.js')});
 await page.evaluate(async({rooms,account,last,user,first,delay,invalid})=>{
  if(last)localStorage.setItem('ojjuda:agit:last-group:'+user,last);
  window.requests=[];
  window.joined=rooms;
  const pending=new Promise(resolve=>{window.release=resolve;});
  const profile={id:account||user};
  window.OjjudaGetClient=async()=>({
   auth:{
    getUser:async()=>({data:{user:profile}}),getSession:async()=>({data:{session:invalid?null:{user:profile}}}),
    onAuthStateChange(callback){window.signOut=()=>callback('SIGNED_OUT',null);}
   },
   async rpc(name,{p_action,p_mine,p_payload,p_query}){
    requests.push([p_action||name,p_mine??p_payload?.room_id??null]);
    if(name==='group_home_sorted'){
     window.lastDirectoryQuery=p_query;
     if(delay)await pending;
     return {data:{rooms:joined,invitations:[],directory:p_mine||joined.length?joined.map(r=>({...r,is_member:true})):[{id:first,name:'새 모임',member_count:5,is_member:false}]}};
    }
    if(name==='group_covers')return {data:{}};
    if(p_action==='rooms')return {data:joined};
    if(p_action==='feed')return {data:window.testPosts||[]};
    if(p_action==='calendar')return {data:[{day:p_payload.month.slice(0,8)+'15',events:0,count:0}]};
    if(p_action==='preview_link')return {data:{group_name:'초대받은 모임'}};
    throw Error('Unexpected mutation or RPC '+name);
   }
  });
  OjjudaGroupTab.sync('group',account);
 },{rooms,account,last,user,first,delay,invalid});
 return page;
}

test('returning from another tab opens the list, while an explicit room uses real history',async t=>{
 const page=await fixture(t,[room(first),room(second)],{last:first});
 await page.waitForSelector('.mine-toggle[aria-pressed=false]');
 await page.click('[data-room="'+second+'"]');
 await page.waitForSelector('#feed .empty');
 await page.evaluate(id=>{
  OjjudaGroupTab.sync('place',id);
  history.pushState({},'', '/world.html?tab=arcade');
  OjjudaGroupTab.sync('group',id);
  history.pushState({},'', '/world.html?tab=group');
 },user);
 await page.waitForSelector('[data-room]');
 assert.equal(new URL(page.url()).hash,'');
 assert.deepEqual(await page.evaluate(()=>requests.filter(([type])=>type==='feed')),[['feed',second]]);
 await page.click('[data-room="'+first+'"]');
 await page.waitForSelector('#feed .empty');
 assert.equal(await page.evaluate(()=>OjjudaGroupTab.returnHome()),true);
 await page.waitForSelector('[data-room]');
 assert.equal(new URL(page.url()).hash,'');
 await page.goForward();
 await page.waitForSelector('#feed .empty');
 assert.equal(new URL(page.url()).hash,'#room='+first);
 assert.equal(await page.evaluate(()=>OjjudaGroupTab.back()),true);
 await page.waitForSelector('[data-room]');
 assert.equal(new URL(page.url()).hash,'');
});

test('one membership and a stored room hint never bypass the list or password gate',async t=>{
 const page=await fixture(t,[room(second)],{last:second});
 await page.waitForSelector('[data-room]');
 assert.equal(new URL(page.url()).hash,'');
 assert.deepEqual(await page.evaluate(()=>requests.filter(([type])=>type!=='group_covers')),[['group_home_sorted',false]]);
 const locked=await fixture(t,[{...room(first),password_confirmation_required:true}]);
 await locked.click('[data-room]');
 await locked.waitForSelector('[data-unlock-room]');
 assert.equal(await locked.evaluate(()=>requests.some(([name])=>name==='feed')),false);
});

test('no memberships leads to discovery, with no automatic joining or creation',async t=>{
 const page=await fixture(t,[]);
 await page.waitForSelector('[data-request]');
 assert.ok(await page.locator('[data-action=create]').isVisible());
 assert.deepEqual(await page.evaluate(()=>requests.filter(([type])=>type!=='group_covers')),[['group_home_sorted',false]]);
});

test('The directory search sends the group name without joining',async t=>{
 const page=await fixture(t,[]);
 await page.waitForSelector('[data-request]');
 await page.fill('#directory-query','새 모임');
 await page.press('#directory-query','Enter');
 await page.waitForFunction(()=>window.lastDirectoryQuery==='새 모임');
 assert.equal(await page.locator('.mine-toggle').getAttribute('aria-pressed'),'false');
 assert.equal(new URL(page.url()).hash,'');
 assert.equal(await page.evaluate(()=>requests.some(([name])=>name==='request'||name==='join')),false);
});

test('the member filter toggles on the same list without reopening a previous room',async t=>{
 const page=await fixture(t,[room(first)],{last:first,account:second});
 const mine=page.locator('[data-action=mine]');
 for(const filtered of [false,true,false]){
  if(await mine.getAttribute('aria-pressed')!==String(filtered))await mine.click();
  await page.waitForSelector('[data-room]');
  assert.equal(await mine.getAttribute('aria-pressed'),String(filtered));
  assert.equal(new URL(page.url()).hash,'');
 }
 assert.deepEqual(await page.evaluate(()=>requests.filter(([name])=>name==='group_home_sorted').map(([,value])=>value)),[false,true,false]);
});

test('an invitation hash restored in an existing directory previews exactly once',async t=>{
 const page=await fixture(t,[room(first)]);
 await page.waitForSelector('[data-room]');
 await page.evaluate(id=>{location.hash='#invite='+id;},second);
 await page.waitForSelector('dialog[open] [data-accept-link]');
 await page.click('[data-later]');
 await page.waitForFunction(()=>!history.state?.ojjudaGroupDialog);
 assert.equal(new URL(page.url()).hash,'');
 assert.deepEqual(await page.evaluate(()=>requests.filter(([action])=>action.endsWith('_link')).map(([action])=>action)),['preview_link']);
});

test('guest links retain their target until the member remount verifies the session',async t=>{
 for(const kind of ['room','invite']){
  const hash='#'+kind+'='+first;
  const page=await fixture(t,[room(first)],{hash,account:null});
  const link=page.locator('a.back');
  await link.waitFor();
  assert.equal(new URL(await link.getAttribute('href'),page.url()).searchParams.get(kind),first);
  assert.equal(await page.locator('.directory-actions').count(),0);
  assert.equal(await page.evaluate(()=>OjjudaGroupTab.back()),false);
  assert.deepEqual(await page.evaluate(()=>requests),[]);
  assert.equal(new URL(page.url()).hash,hash);
  await page.evaluate(id=>OjjudaGroupTab.sync('group',id),user);
  await page.waitForSelector(kind==='room'?'#feed .empty':'dialog[open] [data-accept-link]');
  assert.equal(await page.locator('#world-group-tab').count(),1);
  assert.equal(await page.locator('.directory-actions').count(),1);
  assert.equal(await page.evaluate(()=>requests.some(([key])=>key==='accept_link')),false);
 }
});

test('explicit room links, invitation previews and failed verification take priority',async t=>{
 const link=await fixture(t,[room(first),room(second)],{last:first,hash:'#room='+second});
 await link.waitForSelector('#feed .empty');
 assert.equal(new URL(link.url()).hash,'#room='+second);
 await link.goBack();
 await link.waitForSelector('[data-room]');
 assert.equal(new URL(link.url()).hash,'');
 await link.goForward();
 await link.waitForSelector('#feed .empty');
 assert.equal(new URL(link.url()).hash,'#room='+second);
 const invite=await fixture(t,[room(first)],{hash:'#invite='+second});
 await invite.waitForSelector('dialog[open] [data-accept-link]');
 assert.equal(new URL(invite.url()).hash,'');
 assert.deepEqual(await invite.evaluate(()=>requests.filter(([action])=>['preview_link','accept_link'].includes(action)).map(([action])=>action)),['preview_link']);
 const invalid=await fixture(t,[room(first)],{invalid:true});
 await invalid.waitForSelector('a.back');
 assert.deepEqual(await invalid.evaluate(()=>requests),[]);
});

test('a delayed result cannot navigate a hidden, revisited or signed-out tab',async t=>{
 for(const leave of ['arcade','return','logout']){
  const page=await fixture(t,[room(first)],{delay:true});
  await page.waitForFunction(()=>requests.length);
  await page.evaluate(({leave,user})=>{
   if(leave==='logout')signOut();
   else OjjudaGroupTab.sync('place',user);
   if(leave==='return')OjjudaGroupTab.sync('group',user);
   release();
  },{leave,user});
  await page.locator(leave==='logout'?'a.back':'[data-room]').waitFor({state:'attached'});
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(await page.evaluate(()=>requests.some(([name])=>name==='feed')),false);
 }
});

test('Calendar opens a private unsent draft on the selected day',async t=>{
 const page=await fixture(t,[room(first)]);
 await page.click('[data-room]');
 await page.click('[data-view=calendar]');
 const day=page.locator('[data-date]').first();
 await day.click();
 await page.waitForSelector('.day.selected');
 const date=await day.getAttribute('data-date');
 await page.click('[data-action=compose]');
 assert.equal(await page.locator('#composer [name=kind]').inputValue(),'event');
 assert.equal(await page.locator('#composer [name=starts_at]').inputValue(),date+'T12:00');
 assert.equal(await page.locator('#composer [name=ends_at]').inputValue(),date+'T13:00');
 assert.ok(await page.locator('#schedule-fields').isVisible());
});

test('Only an active owner can open a game invitation draft and no post is sent',async t=>{
 const page=await fixture(t,[room(first)]);
 await page.click('[data-room]');
 await page.waitForSelector('#feed .empty');
 await page.evaluate(async user=>{
   await OjjudaGroupTab.draftInvite('wrong',42,()=>true);
   await OjjudaGroupTab.draftInvite(user,42,()=>false);
 },user);
 assert.equal(await page.locator('#composer').count(),0);
 await page.evaluate(user=>OjjudaGroupTab.draftInvite(user,42,()=>true),user);
 assert.equal(await page.locator('#composer [name=body]').inputValue(),'https://test.invalid/world.html?tab=hub&partyRoom=42');
 assert.equal(await page.evaluate(()=>requests.some(([key])=>/create|insert|publish|save/.test(key))),false);
});
test('Group invitations only link to an exact local room, never unchecked post text',async t=>{
 const page=await fixture(t,[room(first)]);
 await page.waitForSelector('[data-room]');
 await page.evaluate(()=>{
   const time=new Date().toISOString();
   window.testPosts=[{id:'10000000-0000-4000-8000-000000000003',kind:'post',created_at:time,updated_at:time,
    author_name:'테스트',room_name:'그룹',media:[],body:['<script>window.unsafe=true</script>',
    location.origin+'/world.html?tab=hub&partyRoom=123',location.origin+'/world.html?tab=hub&partyRoom=901&x=1',
    'https://example.org/world.html?tab=hub&partyRoom=71'].join('\n')}];
 });
 await page.click('[data-room]');
 const link=page.locator('#feed .body a');
 await link.first().waitFor();
 assert.equal(await link.count(),1);
 assert.equal(await link.getAttribute('href'),'/world.html?tab=hub&partyRoom=123');
 assert.equal(await page.locator('#feed .body script').count(),0);
});

test('An outing carries a public place and day into an editable appointment, never posts it',async t=>{
 const page=await fixture(t,[room(first)]);
 await page.click('[data-room]');
 await page.waitForSelector('#feed .empty');
 await page.evaluate(actor=>OjjudaGroupTab.draftInvite(actor,null,()=>true,null,{day:'2026-12-29',name:'밤 산책',place:'한밭수목원'}),user);
 const get=name=>page.locator('#composer [name='+name+']').inputValue();
 assert.equal(await get('kind'),'event');
 assert.equal(await get('title'),'밤 산책');
 assert.equal(await get('location'),'한밭수목원');
 assert.equal(await get('starts_at'),'2026-12-29T12:00');
 assert.equal(await get('ends_at'),'2026-12-29T13:00');
 assert.equal(await get('body'),'');
});
test('A game invitation keeps the selected group and cannot silently switch to another',async t=>{
 const page=await fixture(t,[room(first),room(second)]);
 await page.waitForSelector('[data-room]');
 await page.evaluate(actor=>OjjudaGroupTab.draftInvite(actor,3210,()=>true,'gone'),user);
 assert.equal(await page.locator('#composer').count(),0);
 await page.evaluate(({actor,id})=>OjjudaGroupTab.draftInvite(actor,3210,()=>true,id),{actor:user,id:second});
 assert.equal(await page.locator('#composer [name=room_id]').inputValue(),second);
});
