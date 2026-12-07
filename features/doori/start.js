// Only offer account entry when the server has this app's published schema.
// The version check uses no session and sends no user data.
const accountWhenReady = account;
let readinessCheck;
let serviceAvailable = false;
async function discoverCoupleService() {
  if (serviceAvailable) return true;
  if (readinessCheck) return readinessCheck;
  readinessCheck = (async () => {
    const response = await fetch(dooriService+'/rest/v1/rpc/doori_spaces_ready',{
      method:'POST', headers:{apikey:dooriPublicKey,'Content-Type':'application/json'},
      credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store',
      body:JSON.stringify({}),
      signal:AbortSignal.timeout(7000)
    });
    const result = await response.json();
    if (response.ok && result === 1) {
      serviceAvailable=true;return true;
    }
    if(response.status===404&&result.code==='PGRST202')return false;
    throw Error('서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.');
  })();
  try{return await readinessCheck}finally{readinessCheck=null}
}
account = async function() {
  if (remote.user || serviceAvailable) return accountWhenReady();
  openSheet('함께 쓸 공간','<p id="connectionStatus" role="status">공유 서버를 확인하고 있어요.</p>');
  const status=$('#connectionStatus');
  try {
    const available=await discoverCoupleService();
    if(!status.isConnected || sheet.hidden)return;
    if(available)return accountWhenReady();
    status.textContent='공간 공유는 서버 적용을 기다리고 있어요. 지금은 일기·앨범·일정·가계부를 이 기기에 저장할 수 있어요.';
  }catch(error){
    if(status.isConnected)status.textContent='공유 서버에 연결할 수 없어요. 기기 기록은 계속 사용할 수 있어요.';
  }
};
actions.account=account;
render();
void poll();
