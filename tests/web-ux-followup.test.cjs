const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const code=['population','research','estimate','conditions','survival','clock-scenery','clock-display','clock'].map(f=>read('features/lifetime/'+f+'.js')).join('\n');
const key='life-clock-settings-v3', local='1992-03-15', remote='1988-01-10';
const session=id=>id?{user:{id},access_token:'token-'+id}:null;
async function setup(t,{date=null,owner='alice',writeError=null,hold=null}={}){
  const {window:w}=new JSDOM(read('lifetime-journal/index.html'),{url:'https://ojjuda.kr/lifetime-journal/',runScripts:'outside-only',pretendToBeVisual:true});
  t.after(()=>w.close());
  const id=n=>w.document.getElementById(n),calls=[];
  let current=session(owner),onAuth;
  w.matchMedia=()=>({matches:true});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.localStorage.setItem(key,JSON.stringify({birth:local,fields:{}}));
  w.OjjudaGetClient=async()=>({
    auth:{getSession:async()=>({data:{session:current}}),onAuthStateChange(fn){onAuth=fn;}},
    rpc(name,args){return {async setHeader(header,value){
      calls.push({name,args,header,value});
      if(name==='get_my_member_identity'){if(hold)await hold;return {data:{birth_date:date}};}
      return writeError?{error:{message:writeError}}:{data:{}};
    }};}
  });
  w.eval(code);w.eval(read('features/lifetime/member-birth.js'));
  const settle=()=>new Promise(resolve=>setTimeout(resolve,25));
  await settle();
  return {w,id,calls,settle,change(id){current=session(id);onAuth('SIGNED_IN',current);},save(date,check=false){
    id('birth').value=date;id('birth-account-save').checked=check;
    id('birth-form').dispatchEvent(new w.Event('submit',{cancelable:true}));
  },memberLocal:()=>JSON.parse(w.localStorage.getItem(key+':member:alice')||'null')?.birth,local:()=>JSON.parse(w.localStorage.getItem(key)).birth};
}
test('account birthday locks, survives edits, and never replaces guest local birthday',async t=>{
  const s=await setup(t,{date:remote});
  assert.equal(s.id('birth').value,remote);assert.equal(s.id('birth').readOnly,true);
  assert.equal(s.id('birth-account-consent').hidden,true);
  s.save('2000-02-01',true);assert.equal(s.id('birth').value,remote);
  assert.equal(s.local(),local);assert.equal(s.calls.length,1);
  s.change(null);assert.equal(s.id('birth').value,local);assert.equal(s.id('birth').readOnly,false);
});
test('local save is default; only explicit consent sends a birth-only authenticated RPC',async t=>{
  const s=await setup(t);
  assert.equal(s.id('birth').value,'');assert.equal(s.w.lifetimePanel.hasBirth,false);assert.equal(s.id('birth-account-consent').hidden,false);assert.equal(s.id('birth-account-save').checked,false);
  s.save('1995-04-20');await s.settle();assert.equal(s.calls.length,1);assert.equal(s.memberLocal(),'1995-04-20');assert.equal(s.local(),local);
  s.save('1995-04-21',true);await s.settle();
  assert.equal(s.calls.length,2);
  assert.deepEqual(JSON.parse(JSON.stringify(s.calls[1])),{name:'complete_my_member_identity',args:{p_birth_six:'1995-04-21',p_gender_code:null,p_phone:null,p_consent:true},header:'Authorization',value:'Bearer token-alice'});
  assert.equal(s.id('birth').readOnly,true);assert.equal(s.memberLocal(),'1995-04-21');assert.equal(s.local(),local);
});
for(const error of ['member_identity_locked','network unavailable'])test('account save failure keeps local birth: '+error,async t=>{
  const s=await setup(t,{writeError:error});
  s.save('1993-07-17',true);await s.settle();
  assert.equal(s.memberLocal(),'1993-07-17');assert.equal(s.local(),local);assert.equal(s.id('birth').readOnly,false);
  assert.match(s.id('birth-account-status').textContent,/이 기기에만 저장/);
  assert.equal(s.id('birth-account-save').checked,false);
});
test('account birthday remains checking until the member read completes',async t=>{
  let release;const hold=new Promise(resolve=>release=resolve);
  const s=await setup(t,{date:remote,hold});
  assert.equal(s.w.lifetimePanel.card.state,'checking');
  release();await s.settle();
  assert.equal(s.w.lifetimePanel.card.state,'ready');
  assert.equal(s.id('birth').value,remote);
});
test('signed-out or stale account result cannot set a birthday',async t=>{
  let release;const hold=new Promise(resolve=>release=resolve);
  const s=await setup(t,{date:remote,hold});
  s.change(null);release();await s.settle();
  assert.equal(s.id('birth').value,local);assert.equal(s.id('birth').readOnly,false);assert.equal(s.id('birth-account-consent').hidden,true);
});
test('both clock pages, guest entrance, outing status and Park write labels keep the intended web contracts',()=>{
  for(const page of ['lifetime/index.html','lifetime-journal/index.html']){
    const doc=new JSDOM(read(page)).window.document;
    assert.equal(doc.getElementById('birth-account-save').checked,false);
    assert.ok(doc.querySelector('script[src*="member-birth.js?v="]'));
  }
  const star=new JSDOM(read('star/index.html')).window.document;
  assert.equal(star.getElementById('gpsSwitch').checked,false);
  assert.equal(star.getElementById('coords').hidden,true);
  assert.match(star.getElementById('dayPreview').textContent,/낮이에요.*미리보기/);
  assert.ok(star.getElementById('satellitePicker').getAttribute('aria-label'));
  const template=new JSDOM(read('features/pajang/index.html')).window.document.getElementById('pajang-public-invitation').content;
  assert.match(template.querySelector('.pajang-entry-hero .pajang-entry-access').textContent,/만 19세/);
  assert.equal(template.querySelectorAll('.pajang-entry-member-menu a[href*="auth=login"]').length,3);
  assert.ok(template.querySelector('.pajang-entry-hero .pajang-public-settings summary'));
  const park=new JSDOM(read('park/index.html')).window.document;
  assert.equal(park.querySelector('#park-guest-entry [data-compose="new"]').textContent,'카드 쓰기');
  assert.equal(park.getElementById('publish-card').textContent,'등록');
  assert.match(read('park/entry-design.css'),/\.composer\[data-guest\] #convert-calligraphy\{display:none/);
  assert.match(read('doori/index.html'),/id="outing-load" role="status"/);
  assert.match(read('features/doori/explore.js'),/finally\{loading=false;.*outing-load.*hidden=true/);
});
