'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const ROOT=path.resolve(__dirname,'..');
const OWNER='11111111-1111-4111-8111-111111111111';
const AWARD='22222222-2222-4222-8222-222222222222';
const PEER='33333333-3333-4333-8333-333333333333';
let browser;
test.before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.OJJUDA_TEST_BROWSER||undefined});});
test.after(async()=>{await browser?.close();});
async function pageFor(t,route,options={}){
 const page=await browser.newPage({viewport:{width:390,height:844}});
 t.after(()=>page.close());
 const failures=[];page.on('pageerror',error=>failures.push(error.message));t.after(()=>assert.deepEqual(failures,[]));
 await page.route('**/*',async request=>{
  const url=new URL(request.request().url()),name=url.pathname;
  if(url.hostname==='cdn.jsdelivr.net')return request.fulfill({contentType:'application/javascript',body:''});
  if(name==='/config.js')return request.fulfill({contentType:'application/javascript',body:'window.OJJUDA_CONFIG={supabaseUrl:"https://mock.invalid",supabaseKey:"test"};'});
  if(name==='/notifications-fixture')return request.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><div data-notifications-slot></div><script src="/note/notifications.js"></script>'});
  if(name==='/message-fixture')return request.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body><script src="/features/friends/friend-messages.js"></script></body>'});
  if(name==='/admin/reward-coupon-reader.js')return request.fulfill({contentType:'application/javascript',body:'window.OjjudaCouponReader={async read(){return {code:"TESTCOUPON1234",expires:"2099-01-01",warnings:[]};}};'});
  const allowed=['/note/notifications.js','/gift.html','/features/rewards/reward-coupon.css','/shared/navigation/section-back.js','/features/rewards/reward-coupon.js','/admin/rewards.html','/admin/rewards.js','/admin/rewards.css','/admin/style.css','/admin/reward-coupon-parser.js','/admin/reward-coupon-batch.js','/admin/reward-coupon-manager.js','/features/friends/friend-messages.js'];
  if(!allowed.includes(name))return request.fulfill({status:404,body:''});
  const type=name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'application/javascript';
  return request.fulfill({contentType:type,body:await fs.readFile(path.join(ROOT,name))});
 });
 await page.addInitScript(({owner,award,peer,options})=>{
  const state=window.couponTest={user:owner,award,peer,uploads:[],calls:[],delivered:false,failOnce:!!options.failOnce,denied:!!options.denied,holdDownload:!!options.holdDownload,authCallback:()=>{}};
  state.switchUser=id=>{state.user=id;state.authCallback(id?'SIGNED_IN':'SIGNED_OUT',id?{user:{id}}:null);};
  const wallet=Array.from({length:options.walletSize||0},(_,i)=>{
    const id=i===0?award:'a0000000-0000-4000-8000-'+String(i).padStart(12,'0');
    return {id:'world:message:'+id,origin_app:'agit',kind:'world_message',source:'world',target_type:'message',target_id:id,
      created_at:'2026-11-30T12:00:00Z',coupon_history:i%2===1,coupon:{id,title:'같은 편의점 상품권',expires_on:'2099-01-01'}};
  });
  state.imageIds=[];state.cursors=[];state.downloads=[];
  const pending={id:award,nickname:'당첨자',month_start:'2026-10-01',game:'tank',amount:5000,blocked_reason:null};
  const client={auth:{getUser:async()=>({data:{user:state.user?{id:state.user}:null}}),onAuthStateChange:callback=>{state.authCallback=callback;return {data:{subscription:{unsubscribe(){}}}};}},
   schema(){return this;},
   storage:{from:()=>({upload:async(name,file)=>{state.uploads.push({name,size:file.size});return {data:{path:name}};},download:async(path)=>{
    state.downloads.push(path);
    if(state.holdDownload)await new Promise(resolve=>{state.releaseDownload=resolve;});
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;return {data:await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))};
   }})},
   rpc:async(name,args)=>{
    if(name==='app_notification_summary')return {data:{app:'agit',notifications:1,retention:0}};
    if(name==='list_app_notifications' && options.walletSize!=null && args.p_coupon_only){
     if(options.holdList)await new Promise(resolve=>{state.releaseList=resolve;});
     state.cursors.push(args.p_before_id);
     const start=args.p_before_id?wallet.findIndex(item=>item.id===args.p_before_id)+1:0;
     const items=wallet.slice(start,start+args.p_limit),last=items.at(-1),has_more=start+items.length<wallet.length;
     return {data:{app:'agit',items,has_more,next_cursor:has_more?{id:last.id,created_at:last.created_at}:null}};
    }
    if(name==='list_app_notifications')return {data:{app:'agit',has_coupon_notifications:true,as_of:'2026-10-22T01:00:01Z',has_more:false,unread_count:1,items:[
     {id:'world:message:'+peer,origin_app:'agit',source:'world',kind:'world_message',target_type:'message',target_id:peer,created_at:'2026-10-22T01:00:00Z',coupon:{id:award,title:'테스트 상품',expires_on:'2099-01-01'}},
     {id:'world:message:'+owner,origin_app:'agit',source:'world',kind:'world_message',target_type:'message',target_id:owner,created_at:'2026-10-21T01:00:00Z',read_at:'2026-10-21T02:00:00Z'}
    ].filter(item=>!args.p_coupon_only||item.coupon)}};
    if(name==='mark_app_notifications_read_state')return {data:{app:'agit',changed:1,shared:false}};
    if(name==='admin_reward_summary')return {data:{policy:{observation_days:14,active_days_required:7,referral_group_size:10,gift_label:'편의점 상품권 5,000원',referral_member_limit:500,referral_amount:5000,provider_status:'not_connected',dispatch_enabled:false},excluded_numbers:1,qualified_members:0,reserved_amount:0,sent_amount:0,referrers:[],awards:[],monthly_results:[],monthly_pending:state.delivered?[]:[pending],monthly_sent:state.delivered?[{...pending,title:'테스트 상품',expires_on:'2099-01-01',delivered_at:'2026-10-22T01:00:00Z'}]:[]}};
    if(name==='admin_send_reward_coupon'){
     state.calls.push(args);await new Promise(resolve=>setTimeout(resolve,70));
     if(state.failOnce){state.failOnce=false;return {error:{message:'temporary network error'}};}
     state.delivered=true;return {data:{ok:true,message_id:'test-message'}};
    }
    if(name==='my_reward_coupon' && options.walletSize!=null){
     state.imageIds.push(args.p_award);
     const item=wallet.find(row=>row.coupon.id===args.p_award);
     return item?{data:{...item.coupon,storage_path:'private/'+item.coupon.id+'.png'}}:{error:{message:'denied'}};
    }
    if(name==='my_reward_coupon')return state.denied?{error:{message:'coupon_unavailable'}}:{data:{title:'테스트 상품',expires_on:'2099-01-01',storage_path:'private/test.png'}};
    if(name==='friend_message_thread')return {data:{app:args.p_app,peer_id:peer,nickname:'관리자',can_send:false,items:[
     {id:'m1',app:'agit',sender_id:peer,recipient_id:owner,created_at:'2026-10-22T01:00:00Z',body:'선물\n기프티콘 확인: https://ojjuda.kr/gift.html?id='+award},
     {id:'m2',app:'agit',sender_id:peer,recipient_id:owner,created_at:'2026-10-22T01:00:01Z',body:'<img src=x onerror=alert(1)>\n기프티콘 확인: https://evil.invalid/gift.html?id='+award}
    ],has_more:false,next_cursor:null}};
    throw Error('Unexpected RPC: '+name);
   }};
  window.supabase={createClient:()=>client};state.client=client;
 },{owner:OWNER,award:AWARD,peer:PEER,options});
 await page.goto('https://coupon.test'+route);
 return page;
}
test('Admin retries use the same uploaded coupon and award; mobile form fits',async t=>{
 const page=await pageFor(t,'/admin/rewards.html',{failOnce:true});
 await page.locator('#coupon-form').waitFor({state:'visible'});
 await page.fill('#coupon-title','테스트 상품');
 const bytes=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=c.height=1;const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));return [...new Uint8Array(await blob.arrayBuffer())];});
 await page.setInputFiles('#coupon-file',{name:'test-pixel.png',mimeType:'image/png',buffer:Buffer.from(bytes)});
 await page.locator('.coupon-item[data-status="ready"]').waitFor({state:'visible'});
 assert.equal(await page.getByLabel('당첨자 배정 (1)',{exact:true}).inputValue(),AWARD);
 assert.equal(await page.getByLabel('쿠폰번호 (1)',{exact:true}).inputValue(),'TESTCOUPON1234');
 assert.equal(await page.getByLabel('사용기한 (1)',{exact:true}).inputValue(),'2099-01-01');
 await page.click('#coupon-send');
 await page.waitForFunction(()=>document.querySelector('.coupon-item[data-status="failed"] .coupon-item-error')?.textContent.includes('발송을 확인하지 못했어요')&&!document.querySelector('#coupon-send').disabled);
 await page.click('#coupon-send');
 await page.waitForFunction(()=>document.querySelector('.coupon-item[data-status="sent"] .coupon-item-note')?.textContent.includes('당첨자님에게 기프티콘 쪽지를 보냈어요')&&document.querySelector('#coupon-sent').textContent.includes('당첨자'));
 const state=await page.evaluate(()=>({uploads:couponTest.uploads,calls:couponTest.calls,delivered:couponTest.delivered,overflow:document.documentElement.scrollWidth>innerWidth}));
 assert.equal(state.uploads.length,1);assert.equal(state.calls.length,2);assert.deepEqual(state.calls[0],state.calls[1]);assert.equal(state.calls[0].p_path,state.uploads[0].name);assert.equal(state.calls[0].p_award,AWARD);assert.equal(Object.hasOwn(state.calls[0],'p_recipient'),false);assert.equal(state.delivered,true);assert.equal(state.overflow,false);
 assert.equal(await page.locator('#coupon-form').isVisible(),false);
 assert.equal(await page.locator('.coupon-item[data-status="sent"]').count(),1);
 await page.getByRole('tab',{name:/지급 완료/}).click();
 assert.equal(await page.locator('#coupon-sent-panel').isVisible(),true);
 assert.equal(await page.locator('#coupon-send').isDisabled(),true);
 assert.match(await page.locator('#coupon-sent').innerText(),/당첨자/);
});
test('Recipient can view/download an image and logout removes it',async t=>{
 const page=await pageFor(t,'/gift.html?id='+AWARD);
 await page.locator('#gift-content').waitFor({state:'visible'});
 assert.match(await page.locator('#gift-download').getAttribute('href'),/^blob:/);
 await page.evaluate(()=>couponTest.switchUser(null));
 assert.equal(await page.locator('#gift-content').isVisible(),false);
 assert.equal(await page.locator('#gift-image').getAttribute('src'),null);
 assert.equal(await page.locator('#gift-download').getAttribute('href'),null);
});
test('Denied viewer can retry, and an account switch discards an in-flight image',async t=>{
 const page=await pageFor(t,'/gift.html?id='+AWARD,{denied:true,holdDownload:true});
 await page.waitForFunction(()=>document.querySelector('#gift-status').textContent.includes('볼 수 없거나'));
 assert.equal(await page.locator('#gift-retry').isEnabled(),true);
 await page.evaluate(()=>{couponTest.denied=false;});await page.click('#gift-retry');
 await page.waitForFunction(()=>!!couponTest.releaseDownload);
 await page.evaluate(()=>{couponTest.switchUser('44444444-4444-4444-8444-444444444444');couponTest.releaseDownload();});
 await page.waitForFunction(()=>document.querySelector('#gift-status').textContent.includes('로그인이 바뀌었어요'));
 assert.equal(await page.locator('#gift-content').isVisible(),false);
 assert.equal(await page.locator('#gift-image').getAttribute('src'),null);
});
test('Private note exposes only the exact internal coupon link and escapes other text',async t=>{
 const page=await pageFor(t,'/message-fixture');
 await page.evaluate(async()=>{const ui=OjjudaFriendMessages.install({app:'agit',client:couponTest.client,getUserId:()=>couponTest.user});await ui.open(couponTest.peer);});
 const link=page.getByRole('link',{name:'기프티콘 열기'});
 assert.equal(await link.count(),1);assert.equal(await link.getAttribute('href'),'/gift.html?id='+AWARD);
 assert.equal(await page.locator('.fm-body img').count(),0);assert.match(await page.locator('.fm-body').last().innerText(),/<img/);
});

test('Recipient opens the coupon directly from a bell notification and enlarges its image on mobile',async t=>{
 const page=await pageFor(t,'/notifications-fixture');
 await page.setViewportSize({width:320,height:700});
 await page.evaluate(()=>OjjudaNotifications.install({app:'agit',client:couponTest.client,getUserId:()=>couponTest.user,onOpenWorld(){throw Error('unexpected message detour');}}).open());
 const coupon=page.locator('.nn-item').filter({has:page.getByRole('button',{name:'상품권 보기'})});
 await coupon.waitFor();
 assert.match(await coupon.innerText(),/테스트 상품/);
 assert.match(await coupon.innerText(),/사용기한 2099-01-01/);
 assert.equal(await page.getByRole('button',{name:'쪽지 읽기'}).count(),1);
 await page.getByRole('button',{name:'상품권만 보기'}).click();
 await page.getByRole('heading',{name:'받은 상품권 알림'}).waitFor();
 await coupon.waitFor();
 assert.equal(await page.getByRole('button',{name:'쪽지 읽기'}).count(),0);
 assert.equal(await page.getByRole('button',{name:'모두 읽음'}).count(),0);
 assert.equal(await page.getByRole('link',{name:'상품권 보관함 열기'}).getAttribute('href'),'/gift.html');
 await coupon.getByRole('button',{name:'상품권 보기'}).click();
 await page.waitForURL('**/gift.html?id='+AWARD);
 await page.locator('#gift-content').waitFor();
 const view=page.locator('#gift-view');
 await page.getByRole('button',{name:'크게 보기'}).click();
 assert.ok(await view.evaluate(el=>el.scrollWidth>=el.clientWidth*1.98));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByRole('button',{name:'원래 크기'}).click();
 assert.ok(await view.evaluate(el=>el.scrollWidth===el.clientWidth));
});

test('A recipient can browse every same-name coupon across pages and change the displayed barcode', async t=>{
 const page=await pageFor(t,'/gift.html',{walletSize:105});
 await page.setViewportSize({width:320,height:700});
 await page.getByText('전체 상품권 105장').waitFor();
 assert.equal(await page.locator('#gift-items a').count(),105);
 assert.deepEqual(await page.evaluate(()=>couponTest.imageIds),[]);
 assert.equal(await page.evaluate(()=>couponTest.cursors.length),2);
 const links=page.locator('#gift-items a'),last=await links.last().getAttribute('data-id');
 await links.nth(103).click();
 await page.locator('#gift-content').waitFor();
 assert.equal(await page.locator('#gift-position').textContent(),'104 / 105장');
 await page.getByRole('button',{name:'다음 상품권'}).click();
 await page.waitForFunction(id=>document.querySelector('#gift-download').download.includes(id),last);
 assert.equal(await page.evaluate(()=>couponTest.downloads.at(-1)),'private/'+last+'.png');
 assert.equal(await page.locator('#gift-position').textContent(),'105 / 105장');
 assert.equal(await page.locator('#gift-next').isDisabled(),true);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByRole('button',{name:'이전 상품권'}).click();
 await page.locator('#gift-list-title').click();
 await links.first().click();
 await page.waitForFunction(id=>document.querySelector('#gift-download').download.includes(id),AWARD);
 assert.equal(await page.locator('#gift-position').textContent(),'1 / 105장');
 assert.equal(await page.locator('#gift-prev').isDisabled(),true);
 await page.goBack();
 await page.waitForFunction(()=>!new URL(location.href).searchParams.has('id') && document.querySelector('#gift-list').open);
 assert.equal(await page.locator('#gift-content').isHidden(),true);
});
test('Late wallet results cannot show a previous account’s coupons',async t=>{
 const page=await pageFor(t,'/gift.html?id='+AWARD,{walletSize:3,holdList:true});
 await page.locator('#gift-content').waitFor();
 await page.evaluate(()=>{couponTest.switchUser(null);couponTest.releaseList();});
 await page.waitForFunction(()=>document.querySelector('#gift-status').textContent.includes('로그인이 바뀌었어요'));
 assert.equal(await page.locator('#gift-items li').count(),0);
 assert.equal(await page.locator('#gift-content').isHidden(),true);
});
test('The empty wallet asks for no barcode',async t=>{
 const page=await pageFor(t,'/gift.html',{walletSize:0});
 await page.getByText('아직 받은 상품권이 없어요.').waitFor();
 assert.deepEqual(await page.evaluate(()=>couponTest.imageIds),[]);
});
