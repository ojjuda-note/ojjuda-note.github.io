// node --test tests/home/party-group.cjs
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const site=path.resolve(__dirname,'../..');
const user='10000000-0000-4000-8000-000000000001';
const first='20000000-0000-4000-8000-000000000001';
const second='20000000-0000-4000-8000-000000000002';
const room=id=>({id,name:id===first?'일요일':'화요일',member_count:3,is_member:true});
let browser;
before(async()=>{browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});});
after(async()=>{await browser?.close();});

async function fixture(t,rooms,{hash='',last,account=user,action='openParty',delay=false,invalid=false}={}){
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
 await page.evaluate(async({rooms,account,last,user,first,action,delay,invalid})=>{
  if(last)localStorage.setItem('ojjuda:agit:last-group:'+user,last);
  window.requests=[];
  window.joined=rooms;
  const pending=new Promise(resolve=>{window.release=resolve;});
  const profile={id:account};
  window.OjjudaGetClient=async()=>({
   auth:{
    getUser:async()=>({data:{user:profile}}),getSession:async()=>({data:{session:invalid?null:{user:profile}}}),
    onAuthStateChange(callback){window.signOut=()=>callback('SIGNED_OUT',null);}
   },
   async rpc(name,{p_action,p_mine,p_payload}){
    requests.push([p_action||name,p_mine??p_payload?.room_id??null]);
    if(name==='group_home_sorted'){
     if(delay)await pending;
     return {data:{rooms:joined,invitations:[],directory:p_mine||joined.length?joined:[{id:first,name:'새 모임',member_count:5}]}};
    }
    if(name==='group_covers')return {data:{}};
    if(p_action==='rooms')return {data:joined};
    if(p_action==='feed')return {data:[]};
    if(p_action==='preview_link')return {data:{group_name:'초대받은 모임'}};
    throw Error('Unexpected mutation or RPC '+name);
   }
  });
  OjjudaGroupTab.sync('group',account);
  if(action)await OjjudaGroupTab[action]();
 },{rooms,account,last,user,first,action,delay,invalid});
 return page;
}

test('shortcut resumes a joined room after a real visit, without another list of memberships',async t=>{
 const page=await fixture(t,[room(first),room(second)]);
 await page.waitForSelector('.mine-toggle[aria-pressed=true]');
 await page.click('[data-room="'+second+'"]');
 await page.waitForSelector('#feed .empty');
 assert.equal(await page.evaluate(id=>localStorage.getItem('ojjuda:agit:last-group:'+id),user),second);
 await page.click('[data-action=home]');
 await page.waitForSelector('[data-room]');
 await page.evaluate(id=>{
  OjjudaGroupTab.sync('hub',id);OjjudaGroupTab.sync('group',id);void OjjudaGroupTab.openParty();
 },user);
 await page.waitForSelector('#feed .empty');
 assert.equal(new URL(page.url()).hash,'#room='+second);
 assert.deepEqual(await page.evaluate(()=>requests.filter(([type])=>['rooms','feed'].includes(type))),[['feed',second],['feed',second]]);
});

test('one membership opens immediately, stale ID ignored and password gate respected',async t=>{
 const page=await fixture(t,[room(second)],{last:first});
 await page.waitForSelector('#feed .empty');
 assert.equal(new URL(page.url()).hash,'#room='+second);
 assert.deepEqual(await page.evaluate(()=>requests.filter(([type])=>type!=='group_covers')),[['group_home_sorted',true],['feed',second]]);
 const locked=await fixture(t,[{...room(first),password_confirmation_required:true}]);
 await locked.waitForSelector('[data-unlock-room]');
 assert.equal(await locked.evaluate(()=>requests.some(([name])=>name==='feed')),false);
});

test('no memberships leads to discovery, with no automatic joining or creation',async t=>{
 const page=await fixture(t,[]);
 await page.waitForSelector('[data-request]');
 assert.ok(await page.locator('[data-action=create]').isVisible());
 assert.deepEqual(await page.evaluate(()=>requests.filter(([type])=>type!=='group_covers')),[['group_home_sorted',true],['group_home_sorted',false]]);
});

test('openMine and regular entry keep the list, no history leaks across accounts',async t=>{
 for(const action of ['openMine',null,'openParty']){
  const page=await fixture(t,action==='openParty'?[room(first),room(second)]:[room(first)],{last:first,account:second,action});
  await page.waitForSelector('[data-room]');
  assert.equal(await page.locator('.mine-toggle').getAttribute('aria-pressed'),String(!!action));
  assert.equal(new URL(page.url()).hash,'');
 }
});

test('explicit room links, invitation previews and failed verification take priority',async t=>{
 const link=await fixture(t,[room(first),room(second)],{last:first,hash:'#room='+second});
 await link.waitForSelector('#feed .empty');
 assert.equal(new URL(link.url()).hash,'#room='+second);
 const invite=await fixture(t,[room(first)],{hash:'#invite='+second});
 await invite.waitForSelector('dialog[open] [data-accept-link]');
 assert.equal(new URL(invite.url()).hash,'#invite='+second);
 const invalid=await fixture(t,[room(first)],{invalid:true});
 await invalid.waitForSelector('a.back');
 assert.deepEqual(await invalid.evaluate(()=>requests),[]);
});

test('a delayed result cannot navigate a hidden, revisited or signed-out tab',async t=>{
 for(const leave of ['hub','return','logout']){
  const page=await fixture(t,[room(first)],{delay:true});
  await page.waitForFunction(()=>requests.length);
  await page.evaluate(({leave,user})=>{
   if(leave==='logout')signOut();
   else OjjudaGroupTab.sync('hub',user);
   if(leave==='return')OjjudaGroupTab.sync('group',user);
   release();
  },{leave,user});
  await page.locator(leave==='logout'?'a.back':'[data-room]').waitFor({state:'attached'});
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(await page.evaluate(()=>requests.some(([name])=>name==='feed')),false);
 }
});
