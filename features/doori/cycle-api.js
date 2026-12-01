// Reuse the app session without putting health data in notebooks, backups or notifications.
const dooriCycleRoute='/rest/v1/rpc/doori_cycle';
function dooriCycleCurrentContext() {
  const context=dooriContext();
  if(!remote.enabled||!context.instance||!context.userId||!context.pairId||remote.user?.id!==context.userId||remote.pair?.id!==context.pairId)return null;
  return {...context, archived:!!remote.pair.archived_at};
}
function dooriCycleContextMatches(context) {
  return !!context && dooriSameContext(context) && remote.user?.id===context.userId && remote.pair?.id===context.pairId && !!remote.pair.archived_at===context.archived;
}
async function dooriCycleRequest(action,payload={}) {
  const allowed=['state','settings','period_save','period_delete','intimacy_save','intimacy_delete','sharing'];
  const context=dooriCycleCurrentContext();
  if(!context)throw dooriFailure('공간을 연결한 뒤 기록할 수 있어요.',401);
  if(context.archived && action!=='state')throw dooriFailure('보관된 공간에서는 기록을 읽기만 할 수 있어요.');
  if(!allowed.includes(action)||!payload||typeof payload!=='object'||Array.isArray(payload))throw dooriFailure('요청한 기록을 확인해 주세요.');
  if(Object.hasOwn(payload,'pair_id')&&payload.pair_id!==context.pairId)throw dooriFailure('선택한 공간이 바뀌었어요. 다시 열어 주세요.');
  const requestPayload={...payload,pair_id:context.pairId};
  function ensureCurrent() {
    if(!dooriCycleContextMatches(context))throw dooriFailure('계정이나 선택한 공간이 바뀌었어요. 다시 열어 주세요.');
  }
  async function send(session) {
    ensureCurrent();
    const result=await dooriRequest(dooriCycleRoute,{action,payload:requestPayload},session.access);
    ensureCurrent();
    if(!result||result.pair_id!==context.pairId||!result.mine||!result.partner)throw dooriFailure('이 공간의 기록을 다시 불러와 주세요.');
    return result;
  }
  const session=await dooriFresh();
  ensureCurrent();
  try {return await send(session);} catch(error) {
    ensureCurrent();
    if(error.status===403 && error.authCode==='42501' && /로그인/.test(error.message)) {
      dooriStore(null);dooriActiveId=null;dooriClearDisplay();
      throw dooriFailure('다시 로그인해 주세요.',401);
    }
    if(error.status!==401)throw error;
    const renewed=await dooriFresh(session.access);
    ensureCurrent();
    return send(renewed);
  }
}
