// 공원 글쓰기 위치 스위치: 공원만의 설정으로 저장되고, 켜짐은 저장이 먼저이며,
// 측위 실패·권한 미허용이 설정을 끄지 않는다. 파장의 위치 설정과는 주고받지 않는다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
const toolbarSource = fs.readFileSync(path.join(root, 'note/composer-tools.js'), 'utf8');
const sharedLocationSource = fs.readFileSync(path.join(root, 'shared/location/location.js'), 'utf8');
const source = fs.readFileSync(path.join(root, 'note/preview.js'), 'utf8');
const authBoot = source.lastIndexOf('\nif (client) {\n  client.auth.onAuthStateChange');
const afterAuthBoot = source.indexOf("\ndocument.addEventListener('ojjuda:decoration-style'", authBoot);
assert.ok(authBoot > 0 && afterAuthBoot > authBoot, 'the fixture keeps the real post-auth scripts');
const fixtureSource = source.slice(0, authBoot) + source.slice(afterAuthBoot);
const html = fs.readFileSync(path.join(root, 'park/index.html'), 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
const owner = 'account-a';
const settingsKey = `ojjuda-note-composer-settings-v1:${owner}`;
const parkKey = `ojjuda.park.location-enabled:${owner}`;
const settle = () => new Promise(resolve => setImmediate(resolve));
const flush = async (turns = 6) => { for (let i = 0; i < turns; i++) await settle(); };

(async () => {
  let dom, window, document;
  const errors = [];
  const preferences = new Map();
  const calls = { shared: 0 };
  const geo = { permission: 'granted', mode: 'ok', calls: 0, pending: [], failed: 0 };
  const fix = () => ({ coords: { latitude: 36.3501, longitude: 127.4311, accuracy: 25 }, timestamp: Date.now() });
  const stored = () => JSON.parse(window.localStorage.getItem(settingsKey) || 'null');
  const parkStored = () => JSON.parse(window.localStorage.getItem(parkKey) || 'null');
  const run = code => new vm.Script(code).runInContext(dom.getInternalVMContext());
  const switchState = () => document.getElementById('card-location-button').getAttribute('aria-checked');
  const status = () => document.getElementById('card-location-status');

  function boot({ enabled = true, version = 0, parkSaved = null, settingsSaved = null } = {}) {
    dom?.window.close();
    dom = new JSDOM(html, { url: 'https://note.test/note/', runScripts: 'outside-only', pretendToBeVisual: true });
    window = dom.window; document = window.document;
    window.addEventListener('error', event => errors.push(event.error?.message || event.message));
    window.confirm = () => true;
    window.scrollTo = () => {};
    window.HTMLElement.prototype.scrollTo = () => {};
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    preferences.clear(); calls.shared = 0;
    preferences.set(owner, { enabled, version });
    geo.calls = 0; geo.pending = []; geo.failed = 0; geo.mode = 'ok'; geo.permission = 'granted'; geo.failCode = 1;
    window.localStorage.removeItem(settingsKey);
    window.localStorage.removeItem(parkKey);
    if (parkSaved !== null) window.localStorage.setItem(parkKey, JSON.stringify(parkSaved));
    if (settingsSaved !== null) window.localStorage.setItem(settingsKey, JSON.stringify(settingsSaved));
    Object.defineProperty(window.navigator, 'permissions', { configurable: true,
      value: { query: async () => ({ state: geo.permission, addEventListener() {}, removeEventListener() {} }) } });
    Object.defineProperty(window.navigator, 'geolocation', { configurable: true, value: {
      getCurrentPosition(ok, fail) {
        geo.calls++;
        if (geo.mode === 'ok') queueMicrotask(() => ok(fix()));
        else if (geo.mode === 'fail') queueMicrotask(() => fail({ code: geo.failCode, message: 'failed' }));
        else geo.pending.push({ ok, fail });
      },
      watchPosition(ok, fail) { geo.calls++; geo.pending.push({ ok, fail }); return 1; },
      clearWatch() {}
    } });
    window.OJJUDA_CONFIG = { supabaseUrl: 'https://fixture.invalid', supabaseKey: 'fixture' };
    window.supabase = { createClient: () => ({
      auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: run('session') } }) },
      schema: () => ({ rpc: async () => ({ data: [] }) }),
      rpc: async (name, args = {}) => {
        if (name === 'get_my_member_identity') return { data: { gender: run('myGender') } };
        if (name === 'park_guardian_location_allowed') return { data: true };
        // Park must never read or write the Pajang radar preference.
        if (name === 'ojjuda_location_preference') { calls.shared++; }
        else return { data: null };
        const account = args.p_account_id;
        let preference = preferences.get(account) || { enabled: true, version: 0 };
        if (typeof args.p_enabled === 'boolean' || (args.p_legacy_disabled && preference.version === 0 && preference.enabled)) {
          if (args.p_expected_version != null && args.p_expected_version !== preference.version)
            return { error: { code: 'PT412', message: '다른 화면에서 위치 설정이 바뀌었어요.' } };
          preference = { enabled: args.p_enabled ?? false, version: preference.version + 1 };
          preferences.set(account, preference);
        }
        return { data: preference };
      }
    }) };
    run(sharedLocationSource);
    run(fs.readFileSync(path.join(root, 'shared/location/park.js'), 'utf8'));
    run(toolbarSource);
    run(fixtureSource);
    run(`session = { user: { id: ${JSON.stringify(owner)} } }; authKnown = true; ready = true;
      myIdentity = { gender: 'male' }; myIdentityReady = true; myGender = 'male'; window.restorePayload = null;
      draftController = null; prepareCardPhotoEdit = async () => {};`);
  }

  const open = async () => { const pending = run("openComposer('memo')"); await pending; await flush(); };
  const close = () => run('closeComposer(false)');
  const click = async () => {
    const button = document.getElementById('card-location-button');
    assert.equal(button.disabled, false);
    button.click(); await flush();
  };
  const preparePost = async ({enabled=true, mode='ok', permission='granted'}={}) => {
    boot({parkSaved:{enabled,version:1}});
    geo.mode=mode;geo.permission=permission;
    const posted=[];
    const db=run('client');
    db.auth.getUser=async()=>({data:{user:{id:owner}}});
    db.schema=()=>({rpc:async(name,args)=>{
      if(name==='publish_card'){
        posted.push({...args});
        return {data:{card_id:'00000000-0000-4000-8000-000000000020'}};
      }
      return {data:[]};
    }});
    run('noteState={is_restricted:false};composerPhotoOverflows=cardPhotoOverflows=()=>false;selectCollection=async()=>true;');
    await open();
    run("autoTagMode=false;text.value='공원 글쓰기';updateComposer()");
    assert.equal(run('submit.disabled'),false);
    return {posted, send:()=>run('publishCard()'), message:()=>run('featureMessage.textContent')};
  };

  try {
    // 저장값 없는 회원은 기본 꺼짐이고 권한이 있어도 측위하지 않는다.
    boot();
    await open();
    assert.equal(switchState(), 'false');
    assert.equal(geo.calls, 0);
    boot({settingsSaved:{locationEnabled:true}});
    await open();
    assert.equal(switchState(), 'true', 'a member with a saved opt-in opens the writer with location on');
    assert.equal(run('writingPosition.latitude'), 36.3501);
    assert.equal(geo.calls, 1);
    assert.equal(status().textContent, '이 카드에 확인된 위치를 함께 저장해요.');

    // 직접 끈 경우: 공원 설정으로 저장되고, 다시 열어도 꺼진 상태이며 GPS를 부르지 않는다.
    await click();
    assert.equal(switchState(), 'false');
    assert.deepEqual(parkStored(), { enabled: false, version: 1 }, 'the Park switch is saved on its own');
    assert.equal(stored().locationEnabled, false);
    assert.equal(calls.shared, 0, 'Park never writes the Pajang radar preference');
    assert.deepEqual(preferences.get(owner), { enabled: true, version: 0 }, 'the Pajang setting is untouched');
    assert.equal(status().textContent, '오쭈다 마음 위치를 껐어요.');
    const callsAfterOff = geo.calls;
    close(); await open();
    assert.equal(switchState(), 'false', 'a saved off choice still opens off');
    assert.equal(geo.calls, callsAfterOff, 'a saved off choice never asks for a location');

    // 파장에서 위치를 껐어도 공원 스위치는 켜진 채로 남는다.
    run("window.OjjudaLocation.acceptPreference(session.user.id,{enabled:false,version:4})");
    run("window.OjjudaLocation.parkChoice(session.user.id)");
    await click();
    assert.equal(switchState(), 'true', 'the Pajang radar switch does not decide the Park switch');
    await click();
    assert.equal(switchState(), 'false');
    assert.equal(calls.shared, 0);

    // 끈 뒤 다시 켜기: 휴대폰이 늦게 답해도 켜짐이 먼저 저장된다.
    geo.mode = 'hold';
    await click();
    assert.equal(switchState(), 'true', 'the switch shows on as soon as the member turns it on');
    assert.deepEqual(parkStored(), { enabled: true, version: 4 }, 'the on choice is saved before the phone answers');
    assert.equal(stored().locationEnabled, true);
    assert.equal(geo.pending.length, 1, 'the phone was asked after the choice was saved');
    close();
    assert.equal(parkStored().enabled, true, 'closing the writer while the phone is pending keeps the setting');
    geo.mode = 'ok';
    await open();
    assert.equal(switchState(), 'true', 'the saved on choice survives closing the writer mid-fix');
    assert.equal(run('writingPosition.latitude'), 36.3501);

    // A fresh fix is reused. Clear both caches before exercising GPS failure and permission prompts.
    const cachedCalls=geo.calls;
    close(); await open();
    assert.equal(geo.calls,cachedCalls);
    assert.equal(run('writingPosition.latitude'),36.3501);
    // 휴대폰 위치 확인이 실패해도 스위치는 켜짐을 지키고 위치 없이 공개됨을 알린다.
    run('nearbyPosition=null;window.OjjudaLocation.forget(session.user.id)');   // 최근에 받은 위치를 버리고 휴대폰에 다시 묻는다
    geo.mode = 'fail'; geo.failCode = 1;
    close(); await open();
    assert.equal(switchState(), 'true', 'a failed fix leaves the switch on');
    assert.equal(status().hidden, false);
    assert.match(status().textContent, /현재 위치 미확인.*위치 없이 공개/);
    assert.equal(run('writingPosition'), null, 'a failed fix saves no location with the card');
    assert.equal(parkStored().enabled, true);
    geo.mode = 'ok';
    close(); await open();
    assert.equal(switchState(), 'true', 'the saved on choice survives a failed fix');
    assert.equal(run('writingPosition.latitude'), 36.3501);

    // 브라우저 위치 권한이 아직 허용 전이어도 설정은 켜짐이고, 한 번 누르면 확인한다.
    run('nearbyPosition=null;window.OjjudaLocation.forget(session.user.id)');
    geo.permission = 'prompt';
    const callsBeforePrompt = geo.calls;
    close(); await open();
    assert.equal(geo.calls, callsBeforePrompt, 'an unapproved permission is not asked in the background');
    assert.equal(switchState(), 'true', 'an unapproved permission is not a switch-off');
    assert.equal(parkStored().enabled, true);
    assert.equal(status().hidden, false);
    assert.match(status().textContent, /다시 확인하거나 스위치를 꺼/);
    assert.equal(document.getElementById('card-location-retry').hidden,false);
    geo.permission = 'granted';
    await click();
    assert.equal(switchState(),'false','the enabled switch can be switched off even before permission');
    assert.equal(parkStored().enabled,false);
    assert.equal(geo.calls,callsBeforePrompt);
    await click();
    assert.equal(geo.calls, callsBeforePrompt + 1, 'turning back on asks for a fresh fix');
    assert.equal(switchState(), 'true');
    assert.equal(run('writingPosition.latitude'), 36.3501);
    assert.equal(parkStored().enabled, true);

    // 다시 끄면 꺼짐이 유지된다.
    await click();
    assert.equal(switchState(), 'false');
    assert.equal(parkStored().enabled, false);
    close(); await open();
    assert.equal(switchState(), 'false');

    // 이 스위치가 생기기 전에 글쓰기에서 꺼 두었던 설정도 그대로 꺼진 채로 열린다.
    boot({ parkSaved: null, settingsSaved: { locationEnabled: false } });
    await open();
    assert.equal(switchState(), 'false', 'a composer turn-off saved before this switch still opens off');
    assert.equal(geo.calls, 0);
    assert.equal(status().textContent, '오쭈다 마음 위치가 꺼져 있어요.');

    // Publishing waits for the existing card request, not another service's cache.
    let post=await preparePost({mode:'hold'});
    let sending=post.send();await flush();
    assert.equal(post.posted.length,0);
    assert.equal(geo.calls,1,'submit joins the pending fix');
    geo.pending[0].ok(fix());
    await sending;
    assert.equal(post.posted[0].p_lat,36.3501);
    assert.doesNotMatch(post.message(),/위치는 함께 저장하지 못/);

    post=await preparePost();
    run("writingPosition.capturedAt=Date.now()-125000;window.OjjudaLocation.forget(session.user.id)");
    const previousCalls=geo.calls;
    await post.send();
    assert.equal(geo.calls,previousCalls+1,'a stale fix is refreshed at submit');
    assert.equal(post.posted[0].p_lat,36.3501);

    post=await preparePost({enabled:false,mode:'hold'});
    await post.send();
    assert.equal(geo.calls,0,'an intentionally hidden location never starts GPS');
    assert.equal(post.posted[0].p_lat,null);
    assert.doesNotMatch(post.message(),/위치는 함께 저장하지 못/);

    post=await preparePost({permission:'prompt'});
    await post.send();
    assert.equal(geo.calls,0,'submitting cannot trigger a new permission dialog');
    assert.equal(post.posted[0].p_lon,null);
    assert.match(post.message(),/위치는 함께 저장하지 못/);

    post=await preparePost({mode:'hold'});
    let releaseTimeout;
    const schedule=window.setTimeout.bind(window);
    window.setTimeout=(fn,delay,...args)=>delay===2000?(releaseTimeout=fn,0):schedule(fn,delay,...args);
    sending=post.send();await flush();
    assert.equal(post.posted.length,0);
    releaseTimeout();await sending;
    assert.equal(post.posted[0].p_lat,null);
    assert.match(post.message(),/위치는 함께 저장하지 못/);
    geo.pending[0].ok(fix());await flush();
    assert.equal(run('writingPosition'),null,'a late result cannot attach after publication');
    assert.equal(parkStored().enabled,true,'the missing fix leaves the Park choice alone');

    post=await preparePost();
    const client=run('client'), rpc=client.rpc;
    let first=true;
    client.rpc=async(name,...args)=>{
      if(name==='park_guardian_location_allowed'&&first){
        first=false;
        return {error:{message:'temporary connection failure'}};
      }
      return rpc(name,...args);
    };
    const warn=window.console.warn;
    window.console.warn=()=>{};
    try { await post.send(); } finally { window.console.warn=warn; }
    assert.equal(post.posted.length,0);
    assert.equal(run('backdrop.hidden'),false);
    assert.equal(status().hidden,false);
    assert.match(status().textContent,/다시 확인/);
    assert.match(run('composeMessage.textContent'),/다시 등록/);
    await post.send();
    assert.equal(post.posted[0].p_lat,36.3501,'retry rechecks the enabled location after a transient failure');

    post=await preparePost({mode:'hold'});
    sending=post.send();await flush();
    run("identityEpoch++;session={user:{id:'account-b'}};composerRun++;");
    geo.pending[0].ok(fix());await sending;
    assert.equal(post.posted.length,0,'a late position cannot publish under a different account');

    assert.deepEqual(errors, []);
    console.log('PASS: Park keeps its own location switch, saves the choice before the phone answers, lets only a direct tap turn it off, and never touches the Pajang radar setting.');
  } finally { dom?.window.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
