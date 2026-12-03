// Only this device opts in. Nothing from the heart message appears on its lock screen.
const dooriPushDBName = 'doori-notification-device-v1';
let dooriPushDevice = null;
let dooriPushBusy = false;
let dooriPushEpoch = 0;
let dooriPushStopping = null;
const dooriInitialNotification = ['#spaces','#hearts'].includes(location.hash);
function dooriResetNotificationSelection() {
  dooriSelectedSpace = null; dooriSelectionGeneration++; dooriRevision++; dooriRememberSpace();
}
// Clear a restored room before start.js can issue its first state request.
if (dooriInitialNotification) dooriResetNotificationSelection();
function dooriPushStore(mode, value, expected) {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open(dooriPushDBName,1);
    req.onupgradeneeded = () => req.result.createObjectStore('device');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('device',mode);
      const store = tx.objectStore('device');
      let cleared = false;
      const query = mode === 'readonly' || expected ? store.get('active') : value ? store.put(value,'active') : store.delete('active');
      if (expected) query.onsuccess = () => {
        const saved = query.result;
        if (saved?.instance === expected.instance && saved?.endpoint === expected.endpoint) {store.delete('active'); cleared = true;}
      };
      tx.oncomplete = () => {db.close(); resolve(mode === 'readonly' ? (query.result || null) : expected ? cleared : undefined);};
      tx.onabort = tx.onerror = () => {db.close(); reject(tx.error || new Error('저장 공간을 확인해 주세요.'));};
    };
  });
}
function dooriPushSupport() {
  return window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window &&
    'Notification' in window && 'indexedDB' in window;
}
async function dooriPushCall(action, payload, session, keepalive = false) {
  const initial = dooriGetSession();
  const s = session || await dooriFresh();
  if (!session && initial?.instance !== dooriGetSession()?.instance) throw Error('로그인 상태가 바뀌었어요.');
  return dooriRequest('/functions/v1/doori-push',{action,...payload},s.access,keepalive);
}
const dooriSWURL = new URL('./doori-sw.js',location.href);
const dooriSWScope = new URL('./',dooriSWURL).href;
async function dooriRegistration(create = false) {
  const currentReg = await navigator.serviceWorker.getRegistration(dooriSWScope);
  let reg = currentReg?.scope === dooriSWScope ? currentReg : null;
  if (!create) return reg;
  if (!reg) reg = await navigator.serviceWorker.register(dooriSWURL.href,{scope:dooriSWScope,updateViaCache:'none'});
  if (reg.active) return reg;
  const worker = reg.installing || reg.waiting;
  if (!worker) throw Error('알림 기능을 준비하지 못했어요. 다시 시도해 주세요.');
  await new Promise((resolve,reject) => {
    const finish = err => {clearTimeout(timer); worker.removeEventListener('statechange',changed); err?reject(err):resolve();};
    const changed = () => {
      if (worker.state === 'activated') finish();
      else if (worker.state === 'redundant') finish(Error('알림 기능을 다시 준비해 주세요.'));
    };
    const timer = setTimeout(()=>finish(Error('알림 준비가 지연돼요. 다시 시도해 주세요.')),12000);
    worker.addEventListener('statechange',changed); changed();
  });
  return reg;
}
function dooriPushKey(key) {
  const text = atob(key.replace(/-/g,'+').replace(/_/g,'/'));
  return Uint8Array.from(text,c=>c.charCodeAt(0));
}
function dooriPushMatches(device,session = dooriGetSession()) {
  return device && session && device.user === session.user && device.scope === 'account' &&
    device.instance === session.instance;
}
async function dooriPushDisable(options = {}) {
  const identity = options.ifInstance || options.session?.instance || dooriGetSession()?.instance || '';
  if (dooriPushStopping?.identity === identity) return dooriPushStopping.promise;
  const operation = {identity,promise:null};
  dooriPushStopping = operation;
  operation.promise = (async () => {
  const generation = ++dooriPushEpoch;
  const session = options.session || dooriGetSession();
  const old = dooriPushDevice || await dooriPushStore('readonly').catch(()=>null);
  if (options.ifInstance && old?.instance !== options.ifInstance) return;
  if (generation !== dooriPushEpoch) return;
  dooriPushDevice = null;
  if (old && !await dooriPushStore('readwrite',null,old).catch(()=>false)) return;
  if (generation !== dooriPushEpoch) return;
  if (old && session?.user === old.user) {
    void dooriPushCall('unsubscribe',{endpoint:old.endpoint},session,true).catch(()=>{});
  }
  const reg = await dooriRegistration().catch(()=>null);
  const subscription = await reg?.pushManager.getSubscription().catch(()=>null);
  if (subscription && old?.endpoint === subscription.endpoint && generation === dooriPushEpoch) {
    await subscription.unsubscribe().catch(()=>{});
  }
  for (const notification of await reg?.getNotifications({tag:'doori-heart'}).catch(()=>[]) || []) notification.close();
  })();
  try { return await operation.promise; }
  finally { if (dooriPushStopping === operation) dooriPushStopping = null; }
}
async function dooriPushEnable() {
  if (!remote.user || !dooriPushSupport()) return;
  const membership = remote.pair?.id || remote.spaces?.[0]?.id;
  if (!membership) throw Error('함께 쓸 공간을 연결한 뒤 기기 알림을 켜 주세요.');
  // Mobile browsers require the permission request in the original tap handler.
  const permissionPromise = Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
  const generation = ++dooriPushEpoch;
  const session = dooriGetSession();
  if (await permissionPromise !== 'granted') throw Error('알림 권한을 허용한 뒤 다시 켜 주세요.');
  const [reg,config] = await Promise.all([dooriRegistration(true),dooriPushCall('publicKey',{})]);
  if (!config?.publicKey) throw Error('알림 서버를 준비 중이에요.');
  const serverKey = dooriPushKey(config.publicKey);
  if (serverKey.length !== 65) throw Error('알림 설정을 확인할 수 없어요.');
  const obsolete = () => generation !== dooriPushEpoch || session?.instance !== dooriGetSession()?.instance;
  if (obsolete()) return;
  let subscription = await reg.pushManager.getSubscription();
  const actualKey = subscription?.options?.applicationServerKey;
  if (actualKey && (actualKey.byteLength !== serverKey.length || !new Uint8Array(actualKey).every((n,i)=>n === serverKey[i]))) {
    await subscription.unsubscribe();
    subscription = null;
  }
  if (!subscription) subscription = await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:serverKey});
  const device = {endpoint:subscription.endpoint,user:session.user,scope:'account',instance:session.instance};
  try {
    if (obsolete()) throw Error('계정이 바뀌었어요. 다시 로그인해 주세요.');
    await dooriPushCall('subscribe',{endpoint:device.endpoint,pair_id:membership});
    if (obsolete()) throw Error('알림 설정이 변경됐어요.');
    await dooriPushStore('readwrite',device);
    if (obsolete()) {
      const stored = await dooriPushStore('readonly');
      if (stored?.instance === device.instance && stored?.endpoint === device.endpoint) await dooriPushStore('readwrite',null,device);
      throw Error('알림 설정이 변경됐어요.');
    }
    dooriPushDevice = device;
  } catch(error) {
    await subscription.unsubscribe().catch(()=>{});
    void dooriPushCall('unsubscribe',{endpoint:device.endpoint},session,true).catch(()=>{});
    throw error;
  }
}
const dooriHeartSettings = heartSettings;
heartSettings = function() {
  dooriHeartSettings();
  const oldCaption = body.querySelector('p.privacy');
  if (oldCaption) oldCaption.textContent = '화면 알림과 진동 설정은 이 기기에 저장돼요. 진동은 지원되는 기기에서 작동해요.';
  const section = document.createElement('section');
  section.className = 'paper';
  const text = !remote.user || !remote.spaces?.length ? '로그인하고 함께 쓸 공간을 연결하면 이 기기에서 받을 수 있어요.' :
    !dooriPushSupport() ? '기기 알림을 지원하는 브라우저에서 열어 주세요. 아이폰은 오쭈다 같이를 홈 화면에 추가해 열어 주세요.' :
    Notification.permission === 'denied' ? '브라우저의 이 사이트 알림 권한을 허용하면 켤 수 있어요.' :
    '함께 쓰는 모든 공간의 마음을 이 기기에서 받아요. 앱을 닫아도 알림이 오고, 잠금 화면에는 이름과 내용이 표시되지 않아요.';
  section.innerHTML = '<h3>앱을 닫아도 마음 알림 받기</h3><p class="privacy">'+text+'</p>';
  body.append(section);
  if (!remote.user || !remote.spaces?.length || !dooriPushSupport()) return;
  const settingsSession = dooriGetSession()?.instance;
  const button = document.createElement('button');
  button.className='secondary'; button.disabled=true; button.textContent='기기 설정 확인 중'; section.append(button);
  function paint() {
    const enabled = !!dooriPushMatches(dooriPushDevice);
    button.disabled = dooriPushBusy || !enabled && Notification.permission === 'denied';
    button.textContent = enabled ? '이 기기 알림 끄기' : dooriPushDevice && dooriPushDevice.scope !== 'account' ? '모든 공간 알림 받기' : '이 기기 알림 켜기';
    button.setAttribute('aria-pressed',String(enabled));
  }
  Promise.all([dooriPushStore('readonly'),dooriRegistration()]).then(async ([saved,reg]) => {
    const subscription = await reg?.pushManager.getSubscription();
    if (settingsSession !== dooriGetSession()?.instance || !section.isConnected) return;
    if (saved && saved.user === dooriGetSession()?.user && saved.instance === settingsSession && subscription?.endpoint === saved.endpoint && Notification.permission === 'granted') dooriPushDevice = saved;
    else if (saved) await dooriPushDisable({ifInstance:saved.instance});
    paint();
  }).catch(()=>{button.textContent='이 브라우저에서 알림 설정을 열 수 없어요.';});
  button.onclick = async () => {
    if (dooriPushBusy || settingsSession !== dooriGetSession()?.instance) return;
    dooriPushBusy=true; button.disabled=true;
    try {
      if (dooriPushMatches(dooriPushDevice)) {await dooriPushDisable(); toast('이 기기 마음 알림을 껐어요.');}
      else {await dooriPushEnable(); if (dooriPushMatches(dooriPushDevice)) toast('이 기기에서 마음 알림을 받아요.');}
    } catch(error) {
      toast(error.name === 'NotAllowedError' ? '브라우저 알림 권한을 확인해 주세요.' : /[가-힣]/.test(error.message)?error.message:'알림을 설정할 수 없어요. 다시 시도해 주세요.');
    } finally {dooriPushBusy=false; paint();}
  };
};
const dooriAPIWithPush = api;
api = async function(action,payload) {
  if (action === 'logout' && dooriPushSupport()) {
    const session = dooriGetSession();
    if (session) void dooriPushDisable({session,ifInstance:session.instance}).catch(()=>{});
  }
  const context = dooriContext();
  const result = await dooriAPIWithPush(action,payload);
  if (action === 'heart' && dooriSameContext(context) && result?.pair?.id === payload.pair_id) {
    void dooriPushCall('deliver',{pair_id:payload.pair_id,heart_id:payload.id},dooriGetSession(),true).catch(()=>{});
  }
  return result;
};
let dooriPushSession = dooriGetSession()?.instance || null;
window.addEventListener('storage',event => {
  if (!dooriPushSupport() || event.key !== dooriSessionKey && event.key !== null) return;
  const prior = dooriPushSession;
  dooriPushSession = dooriGetSession()?.instance || null;
  if (prior && dooriPushSession !== prior) void dooriPushDisable({ifInstance:prior}).catch(()=>{});
});
const dooriClearBeforeNotifications = dooriClearDisplay;
dooriClearDisplay = function() {
  const prior = dooriPushSession;
  dooriClearBeforeNotifications();
  if (prior && prior !== dooriGetSession()?.instance && dooriPushSupport()) {
    void dooriPushDisable({ifInstance:prior}).catch(()=>{});
  }
};
const dooriCheckPushIdentity = apply;
apply = function(snapshot) {
  dooriCheckPushIdentity(snapshot);
  dooriPushSession = dooriGetSession()?.instance || null;
};
async function dooriNotificationSpaces() {
  const opened = await showSpaces();
  if (opened === false) return false;
  if (!remote.user && dooriGetSession()) {
    // The saved session may still be restoring when a notification opens this tab.
    dooriResetNotificationSelection();
    dooriBackoffUntil = 0; void poll();
  }
  return true;
}
async function dooriOpenSpaceLink() {
  if (!['#spaces','#hearts'].includes(location.hash)) return;
  // A generic notification never chooses a person or a previously open room.
  const opened = await dooriNotificationSpaces();
  if (opened !== false) history.replaceState(history.state,'',location.pathname+location.search);
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message',event => {
  if (['doori-open-spaces','doori-open-hearts'].includes(event.data) && event.source?.scriptURL === dooriSWURL.href) void dooriNotificationSpaces();
});
window.addEventListener('hashchange',dooriOpenSpaceLink);
if (dooriInitialNotification) document.addEventListener('DOMContentLoaded',()=>void dooriOpenSpaceLink(),{once:true});
