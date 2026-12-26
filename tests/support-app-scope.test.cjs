const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync(path.join(__dirname,'../note/support.js'),'utf8');
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const settle=async()=>{await new Promise(setImmediate);await new Promise(setImmediate);};
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const inquiry=(app,n=1)=>({app,id:id(n),body:app+'에서 보낸 문의',reply:app+' 문의 답변',status:'resolved',created_at:'2026-12-01T00:00:00Z'});

function fixture(t,{app='park',handle,install=true}={}){
  const dom=new JSDOM('<main></main>',{url:'https://inquiries.test/',runScripts:'outside-only',pretendToBeVisual:true});
  t.after(()=>dom.window.close());
  const w=dom.window,calls=[],rows={agit:[inquiry('agit',1)],park:[inquiry('park',2)],pajang:[inquiry('pajang',3)],legacy:[inquiry('legacy',4)]};
  let user=id(10),authChanged;
  w.confirm=()=>true;w.HTMLElement.prototype.scrollIntoView=()=>{};
  const client={auth:{onAuthStateChange(callback){authChanged=callback;}},schema(){return{rpc:async(name,args={})=>{
    calls.push({name,args,user});
    if(handle){const handled=await handle(name,args,user);if(handled!==undefined)return handled;}
    if(name==='get_note_state')return {data:{}};
    assert.ok(['submit_inquiry','list_my_inquiries','get_my_inquiry'].includes(name));
    assert.ok(['agit','park','pajang','legacy'].includes(args.p_app));
    if(name==='list_my_inquiries')return {data:rows[args.p_app].slice()};
    if(name==='get_my_inquiry')return {data:rows[args.p_app].find(item=>item.id===args.p_id)||null};
    assert.equal(args.p_app,app);
    rows[app].push({...inquiry(app,99),body:args.p_body});
    return {data:id(99)}; // The inquiry ID is deliberately different from the retry request ID.
  }};}};
  w.eval(source);
  const options={app,client,getUserId:()=>user,source:app==='agit'?'world':app==='park'?'note':'pajang'};
  if(install)w.OjjudaNoteSupport.install(options);
  return {w,doc:w.document,calls,rows,client,options,
    async open(target){w.OjjudaNoteSupport.open(target);await settle();},
    async scope(value){w.document.querySelector(`[data-inquiry-scope="${value}"]`).click();await settle();},
    async send(body){const field=w.document.querySelector('#note-inquiry-body');field.value=body;field.form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await settle();},
    user(next){user=next;authChanged?.('SIGNED_IN',{user:{id:next}});},
    text:()=>w.document.querySelector('.note-support-content')?.textContent||''
  };
}

test('support requires an explicit app and does not reinstall its fixed app',async t=>{
  const f=fixture(t,{install:false});
  for(const app of [undefined,'legacy','invalid'])f.w.OjjudaNoteSupport.install({...f.options,app});
  assert.equal(f.doc.querySelector('.note-support-layer'),null);
  f.w.OjjudaNoteSupport.install(f.options);
  assert.equal(f.w.OjjudaNoteSupport.install({...f.options,app:'agit'}),undefined);
  await f.open();
  assert.equal(f.calls.find(call=>call.name==='list_my_inquiries').args.p_app,'park');
});

test('each app lists and submits only its own inquiries and accepts a distinct saved UUID',async t=>{
  for(const app of ['agit','park','pajang']){
    const f=fixture(t,{app});await f.open();
    assert.match(f.text(),new RegExp(app+'에서 보낸 문의'));
    for(const other of ['agit','park','pajang','legacy'].filter(value=>value!==app))assert.ok(!f.text().includes(other+'에서 보낸 문의'));
    await f.send('이 앱에서 작성한 새 문의');
    const write=f.calls.find(call=>call.name==='submit_inquiry');
    assert.equal(write.args.p_app,app);assert.notEqual(write.args.p_request_id,id(99));
    assert.match(f.text(),/이 앱에서 작성한 새 문의/);
    assert.match(f.doc.querySelector('.management-message').textContent,/접수했어요/);
  }
});

test('legacy inquiries are an explicit read-only view and returning restores the current app',async t=>{
  const f=fixture(t);await f.open();
  const stale=f.doc.querySelector('#note-inquiry-body').form;
  await f.scope('legacy');
  assert.match(f.text(),/legacy에서 보낸 문의/);assert.match(f.text(),/읽기만/);
  assert.ok(!f.text().includes('park에서 보낸 문의'));
  assert.equal(f.doc.querySelector('#note-inquiry-body'),null);
  stale.dispatchEvent(new f.w.Event('submit',{bubbles:true,cancelable:true}));await settle();
  assert.equal(f.calls.filter(call=>call.name==='submit_inquiry').length,0);
  await f.scope('park');assert.ok(f.doc.querySelector('#note-inquiry-body'));
  assert.ok(!f.text().includes('legacy에서 보낸 문의'));
  await f.scope('legacy');f.w.OjjudaNoteSupport.close();await f.open();
  assert.equal(f.doc.querySelector('.note-support-content').dataset.inquiryApp,'park');
});

test('switching archives preserves an unsent inquiry',async t=>{
  const f=fixture(t);await f.open();
  f.doc.querySelector('#note-inquiry-body').value='아직 보내지 않은 문의';
  f.w.confirm=()=>assert.fail('switching lists must keep the draft');
  await f.scope('legacy');
  assert.equal(f.doc.querySelector('#note-inquiry-body'),null);
  await f.scope('park');
  assert.equal(f.doc.querySelector('#note-inquiry-body').value,'아직 보내지 않은 문의');
});

test('inquiry and feedback keep separate drafts and a close can be cancelled',async t=>{
  const f=fixture(t,{app:'agit'});await f.open();
  const feedback=()=>f.doc.querySelector('[data-support-view=feedback]').click();
  const inquiries=async()=>{f.doc.querySelector('[data-support-view=inquiries]').click();await settle();};
  f.doc.querySelector('#note-inquiry-body').value='문의 초안';
  feedback();
  f.doc.querySelector('#support-feedback-body').value='의견 초안';
  f.doc.querySelector('input[value=idea]').click();
  await inquiries();
  assert.equal(f.doc.querySelector('#note-inquiry-body').value,'문의 초안');
  await f.send('문의 초안');
  assert.equal(f.doc.querySelector('#note-inquiry-body').value,'');
  f.w.confirm=()=>false;
  f.w.OjjudaNoteSupport.close();
  assert.equal(f.w.OjjudaNoteSupport.isOpen(),true);
  feedback();
  assert.equal(f.doc.querySelector('#support-feedback-body').value,'의견 초안');
  assert.equal(f.doc.querySelector('input[value=idea]').checked,true);
  assert.equal(f.doc.querySelector('#support-diagnostics-notice').hidden,true);
  f.w.confirm=()=>true;f.w.OjjudaNoteSupport.close();
  f.w.OjjudaNoteSupport.openFeedback();
  assert.equal(f.doc.querySelector('#support-feedback-body').value,'');
});

test('feedback names the current team before and after submission',async t=>{
  for(const [app,team] of Object.entries({pajang:'오쭈다 소개팅',park:'오쭈다 마음',agit:'오쭈다 라운지'})){
    const f=fixture(t,{app});
    let submissions=0;
    f.client.from=table=>{
      assert.equal(table,'feedback');
      return {insert:async()=>{submissions++;return {error:null}}};
    };
    f.w.OjjudaNoteSupport.openFeedback();
    const field=f.doc.querySelector('#support-feedback-body');
    assert.ok(f.text().includes(team+' 운영팀이 확인해요.'));
    field.value='테스트 의견입니다.';
    field.form.requestSubmit();
    await settle();
    assert.equal(submissions,1);
    assert.ok(f.doc.body.textContent.includes(team+' 운영팀이 의견을 확인합니다.'));
  }
});

test('read real policies while retaining private drafts, including with popups blocked', async t=>{
  const f=fixture(t,{app:'agit'});await f.open();
  assert.equal(f.doc.querySelector('a[href="/park/glasses.html"]'),null);
  f.w.confirm=()=>assert.fail('reading a policy does not discard a draft');
  f.w.open=()=>assert.fail('reading in the support window needs no popup');
  for(const mode of ['inquiry','feedback']){
    if(mode==='feedback')f.w.OjjudaNoteSupport.openFeedback();
    const selector=mode==='inquiry'?'#note-inquiry-body':'#support-feedback-body';
    f.doc.querySelector(selector).value='작성 중인 글';
    if(mode==='feedback')await f.open();
    const [terms,privacy]=f.doc.querySelectorAll('[data-support-policy]');
    terms.click();terms.click();
    assert.equal(f.doc.querySelectorAll('.support-policy-reader iframe').length,1);
    privacy.click();
    assert.equal(f.doc.querySelectorAll('.support-policy-reader iframe').length,1);
    const reader=f.doc.querySelector('.support-policy-reader');
    assert.match(reader.querySelector('iframe').src,/privacy\.html\?from=hub$/);
    assert.equal(reader.querySelector('a').target,'_blank');
    reader.querySelector('button').click();
    assert.equal(f.doc.querySelector('.support-policy-reader'),null);
    assert.equal(f.doc.activeElement,f.doc.querySelector(selector));
    assert.equal(f.doc.querySelector(selector).value,'작성 중인 글');
    f.doc.querySelector(selector).value='';
  }
  const park=fixture(t,{app:'park'});await park.open();
  assert.ok(park.doc.querySelector('a[href="/park/glasses.html"]'));
});

test('a changed account never inherits drafts or a pending submit identifier',async t=>{
  const f=fixture(t,{app:'agit',handle:name=>name==='submit_inquiry'?{error:{message:'offline'}}:undefined});
  await f.open();await f.send('첫 계정 문의');
  f.w.OjjudaNoteSupport.openFeedback();
  f.doc.querySelector('#support-feedback-body').value='첫 계정 의견';
  await f.open();await f.send('첫 계정 문의');
  const attempts=()=>f.calls.filter(x=>x.name==='submit_inquiry').map(x=>x.args.p_request_id);
  assert.equal(attempts()[0],attempts()[1]);
  f.w.confirm=()=>assert.fail('changing account must clear old drafts without prompting');
  f.user(id(11));await f.open();
  assert.equal(f.doc.querySelector('#note-inquiry-body').value,'');
  f.w.OjjudaNoteSupport.openFeedback();assert.equal(f.doc.querySelector('#support-feedback-body').value,'');
  await f.open();await f.send('새 문의');
  assert.notEqual(attempts()[2],attempts()[0]);
});

test('missing or mixed inquiry app responses fail closed without an unscoped fallback',async t=>{
  for(const response of [{data:[{...inquiry('park'),app:undefined}]},{data:[inquiry('park'),inquiry('agit',2)]},
    {error:{code:'22023',message:'inquiry_app_required'}},{error:{code:'PGRST202',message:'missing scoped inquiry function'}}]){
    const f=fixture(t,{handle:name=>name==='list_my_inquiries'?response:undefined});await f.open();
    assert.ok(!f.text().includes('에서 보낸 문의'));
    assert.equal(f.calls.filter(call=>call.name==='list_my_inquiries').length,1);
    assert.equal(f.calls.find(call=>call.name==='list_my_inquiries').args.p_app,'park');
    if(response.error?.code!=='PGRST202')assert.match(f.text(),/새로고침/);
  }
});

test('notification inquiry targets are fetched in the current app and reject another app response',async t=>{
  for(const returned of [inquiry('park',8),inquiry('agit',8),{...inquiry('park',8),app:undefined}]){
    const f=fixture(t,{handle:(name,args)=>name==='get_my_inquiry'?{data:returned}:undefined});
    await f.open(id(8));
    assert.equal(f.calls.find(call=>call.name==='get_my_inquiry').args.p_app,'park');
    assert.equal(f.doc.querySelector(`[data-inquiry-id="${id(8)}"]`)!==null,returned.app==='park');
    assert.ok(!f.text().includes('agit에서 보낸 문의'));
  }
});

test('late inquiry responses cannot replace the selected archive or another account',async t=>{
  const pending=deferred();let delayed=true;
  const f=fixture(t,{handle:(name,args)=>name==='list_my_inquiries'&&args.p_app==='park'&&delayed?pending.promise:undefined});
  await f.open();await f.scope('legacy');
  pending.resolve({data:[inquiry('park',7)]});await settle();
  assert.match(f.text(),/legacy에서 보낸 문의/);assert.ok(!f.text().includes('park에서 보낸 문의'));
  delayed=false;await f.scope('park');
  f.user(id(11));assert.equal(f.w.OjjudaNoteSupport.isOpen(),false);assert.equal(f.text(),'');
});
