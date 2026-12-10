import '../../shared/location/location.js?v=20261210-app-gps1';
import {openAccount} from './src/lib/account-actions.mjs';

// A submission owns its account and its fresh fix. It never updates the
// member's current radar location or reuses a previous answer's coordinates.
export async function openAnswerSubmission({account:existing,signal,isCurrent=()=>true}={}) {
  const controller=new AbortController();
  let account=existing,disposed=false;
  const page=globalThis.window??globalThis;
  const cancel=()=>controller.abort(signal?.reason);
  const leave=()=>controller.abort(new DOMException('답변 저장을 취소했어요.','AbortError'));
  signal?.addEventListener('abort',cancel,{once:true});
  page.addEventListener?.('pagehide',leave,{once:true});
  function check(){
    if(account&&!account.isCurrent())throw Error('account_changed');
    if(disposed||!isCurrent())throw new DOMException('답변 화면이 바뀌었어요.','AbortError');
    if(controller.signal.aborted)throw controller.signal.reason??new DOMException('취소했어요.','AbortError');
  }
  function dispose(){
    if(disposed)return;
    disposed=true;controller.abort();
    signal?.removeEventListener('abort',cancel);
    page.removeEventListener?.('pagehide',leave);
    if(!existing)account?.dispose();
  }
  try{
    if(signal?.aborted)cancel();
    check();
    if(!account)account=await openAccount(false,()=>controller.abort(Error('account_changed')));
    check();
  }catch(error){dispose();throw error;}
  async function session(){
    check();
    const {data,error}=await account.db.auth.getSession();
    check();if(error)throw error;
    const value=data?.session;
    if(value?.user?.id!==account.userId||value.user.is_anonymous||!value.access_token)throw Error('account_changed');
    return value;
  }
  async function capture({enabled=false}={}){
    await session();
    if(enabled!==true)return null;
    const service=globalThis.OjjudaLocation;
    if(!service?.preference||!service?.readPosition)return null;
    const gps=new AbortController(),cancelGPS=()=>gps.abort(controller.signal.reason);
    controller.signal.addEventListener('abort',cancelGPS,{once:true});
    const timeout=setTimeout(()=>gps.abort(new DOMException('위치 확인 시간이 초과됐어요.','TimeoutError')),6000);
    try{
      const preference=await service.preference(account.db,account.userId,{refresh:true,signal:gps.signal});
      check();if(!preference?.enabled)return null;
      const position=await service.readPosition({db:account.db,accountId:account.userId,signal:gps.signal,
        fresh:true,cache:false,coarseCache:false,automatic:true,park:false,notifyWeatherOnRead:false,lowPowerOnly:true});
      await session();
      const latest=await service.preference(account.db,account.userId,{refresh:true,signal:gps.signal});
      check();
      if(gps.signal.aborted||!latest?.enabled||latest.version!==preference.version)return null;
      const {latitude,longitude,capturedAt,accuracy}=position??{};
      if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180
        ||!Number.isFinite(accuracy)||accuracy<0||accuracy>2000||!Number.isFinite(capturedAt)
        ||Date.now()-capturedAt>120000||capturedAt-Date.now()>10000)return null;
      return {latCell:Math.round(latitude*100),lonCell:Math.round(longitude*100),capturedAt:Math.floor(capturedAt),
        locationVersion:latest.version,accountId:account.userId};
    }catch{
      // GPS and consent failures remove the location only. An account switch
      // or a closed/question-changed editor must also stop the answer itself.
      check();await session();return null;
    }finally{
      clearTimeout(timeout);controller.signal.removeEventListener('abort',cancelGPS);gps.abort();
    }
  }
  async function request(name,args){
    const identity=await session();check();
    const timeout=setTimeout(()=>controller.abort(new DOMException('저장 시간이 초과됐어요.','TimeoutError')),15000);
    try{
      const result=await account.db.rpc(name,args).setHeader('Authorization','Bearer '+identity.access_token)
        .abortSignal(controller.signal);
      check();if(result.error)throw Object.assign(Error(result.error.message),{code:result.error.code});
      return result.data;
    }finally{clearTimeout(timeout);}
  }
  return {capture,request,dispose};
}
