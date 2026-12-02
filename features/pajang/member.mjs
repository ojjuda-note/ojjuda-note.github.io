let verifiedUser;
export async function sameMember(db) {
  const expected=verifiedUser;
  if(!expected)return false;
  const {data,error}=await db.auth.getSession();
  return !error && verifiedUser===expected && data.session?.user?.id===expected && !data.session.user.is_anonymous;
}
export function client(){
  // The Agit entry frame and its host share the same signed-in client.
  if(window.parent!==window && location.search.includes('embed=1')){
    try{
      const host=window.parent;
      if(host.location.origin===location.origin && host.location.pathname==='/world.html' &&
         window.frameElement?.closest('dialog.agit-pajang-dialog') && host.OjjudaGetClient){
        return host.OjjudaGetClient();
      }
    }catch{/* A standalone or cross-origin embed uses its own client. */}
  }
  return window.OjjudaGetClient();
}
export async function call(action, data = {}) {
  const expected=action==='participate'?verifiedUser:undefined;
  const db = await client();
  let token;
  if(action==='participate'){
    const changed=()=>Object.assign(new Error('회원 정보를 다시 확인해 주세요.'),{code:'account_changed'});
    if(!expected||verifiedUser!==expected)throw changed();
    const {data:current,error}=await db.auth.getSession();
    if(error)throw error;
    const session=current?.session;
    if(verifiedUser!==expected||session?.user?.id!==expected||session.user.is_anonymous||!session.access_token)throw changed();
    token=session.access_token;
  }
  const query=db.rpc('pajang_member',{p_action:action,p_data:data});
  // The consent belongs to the account that opened onboarding. Pin that JWT so
  // an Auth switch before the request starts cannot create the next user's profile.
  const result = await (token?query.setHeader('Authorization','Bearer '+token):query);
  if(result.error) throw Object.assign(new Error(result.error.message),{code:result.error.code});
  return result.data;
}
export function showGate(message,login = false) {
  const gate=document.getElementById('gate');
  for(const id of ['welcome','station']){const area=document.getElementById(id);if(area)area.hidden=true;}
  gate.hidden=false;
  const title=document.createElement('strong'),line=document.createElement('p');
  title.textContent='파장 · 회원 전용 소개팅';
  line.textContent=message;
  gate.replaceChildren(title,line);
  if(login){
    const account=document.createElement('div'),actions=document.createElement('div');
    account.className='ojjuda-guest-account';account.dataset.guestAccount='pajang';
    account.setAttribute('role','group');account.setAttribute('aria-label','회원가입 및 로그인');
    actions.className='ojjuda-guest-account-actions';
    for(const [mode,label] of [['signup','회원가입'],['login','로그인']]){
      const link=document.createElement('a');
      link.className='ojjuda-guest-account-'+mode;
      link.href='/?auth='+mode+'&next=pajang';link.target='_top';link.textContent=label;
      actions.append(link);
    }
    account.append(actions);gate.append(account);
  }else{
    const link=document.createElement('a');
    link.href='/features/pajang/';link.target='_top';link.textContent='파장 처음으로';
    gate.append(link);
  }
}
function accountData({data,error}) {
  if (error && (!error.status || error.status >= 500 || error.status === 408 || error.status === 429)) throw error;
  return error ? null : data;
}

export async function requireMember(action='entry',onSession,onResult) {
  verifiedUser=undefined;
  try {
    const db=await client();
    const session=accountData(await db.auth.getSession())?.session;
    if(!session?.user||session.user.is_anonymous){
      showGate('만 19세 이상 회원만 이용할 수 있어요. 로그인해 주세요.',true);return;
    }
    const expected=session.user.id;
    if(typeof action==='function')action=action(expected);
    let changed=false;
    const {data:{subscription}}=db.auth.onAuthStateChange((_event,current)=>{
      if(!current||current.user?.id!==expected||current.user.is_anonymous){
        changed=true;verifiedUser=undefined;
        showGate('회원 정보를 다시 확인하고 있어요.');
        if(!current)(window.top||window).location.replace('/features/pajang/');
        else location.reload();
      }
    });
    window.addEventListener('pagehide',event=>{
      changed=true;verifiedUser=undefined;subscription.unsubscribe();
      if(event.persisted)showGate('회원 정보를 다시 확인하고 있어요.');
    },{once:true});
    window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
    const [identity,initialResult]=await Promise.all([
      db.auth.getUser(),db.rpc('pajang_member',{p_action:action,p_data:{}})
    ]);
    if(changed)return;
    const user=accountData(identity)?.user;
    if(!user||user.is_anonymous||user.id!==expected){
      showGate('회원 정보를 다시 확인해 주세요.',true);return;
    }
    let result=initialResult;
    if(result.error?.code==='42501' && result.error.message==='member_unavailable'){
      // The shared signup can finish identity setup before creating profiles.
      // Repair only a confirmed missing own row, then let Pajang's unchanged
      // server checks decide age, restrictions, and participation again.
      async function recoverySession(){
        const current=accountData(await db.auth.getSession())?.session;
        if(changed)return;
        if(current?.user?.id!==expected || current.user.is_anonymous || !current.access_token){
          changed=true;showGate('회원 정보를 다시 확인해 주세요.',true);return;
        }
        return current;
      }
      const lookupSession=await recoverySession();
      if(!lookupSession)return;
      const profile=await db.from('profiles').select('id').eq('id',expected).maybeSingle()
        .setHeader('Authorization','Bearer '+lookupSession.access_token);
      if(changed)return;
      if(profile.error)throw profile.error;
      if(profile.data!==null)throw result.error;
      const writeSession=await recoverySession();
      if(!writeSession)return;
      const prepared=await db.rpc('ensure_member_for_note',{
        p_nickname:String(user.user_metadata?.nickname||'').trim()
      }).setHeader('Authorization','Bearer '+writeSession.access_token);
      if(changed)return;
      if(prepared.error||prepared.data!==true)throw prepared.error||Error('missing_member_profile');
      const retrySession=await recoverySession();
      if(!retrySession)return;
      result=await db.rpc('pajang_member',{p_action:action,p_data:{}})
        .setHeader('Authorization','Bearer '+retrySession.access_token);
      if(!await recoverySession())return;
    }
    if(result.error){
      if(action==='state' && result.error.code==='42501' && result.error.message==='먼저 파장에 참여해 주세요.'){
        const entry=await db.rpc('pajang_member',{p_action:'entry',p_data:{}});
        if(changed)return;
        if(entry.error||!entry.data)throw entry.error||Error('missing_member_response');
        verifiedUser=user.id;
        return {joined:false};
      }
      throw result.error;
    }
    if(!result.data)throw Error('missing_member_response');
    verifiedUser=user.id;
    onSession?.(db);
    onResult?.(result.data);
    if(changed)return;
    return result.data;
  }catch(e){
    if(e.code==='42501' && e.message==='파장은 만 19세 이상 회원만 이용할 수 있어요.'){
      showGate('파장은 만 19세 이상 회원만 이용할 수 있어요.');
    }else if((e.code==='42501' && ['sign_in_required','회원 로그인이 필요해요.'].includes(e.message)) || ['PGRST301','PGRST303'].includes(e.code)){
      showGate('로그인 정보를 다시 확인해 주세요.',true);
    }else{
      showGate('회원 정보를 확인하지 못했어요. 잠시 후 다시 열어 주세요.');
    }
  }
}
