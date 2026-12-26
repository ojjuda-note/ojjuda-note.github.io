const ageNotice='한국 시간 기준으로 만 19세가 되는 해의 1월 1일부터 오쭈다 소개팅을 이용할 수 있어요.';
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
      if(host.location.origin===location.origin && ['/world.html','/agit/app.html'].includes(host.location.pathname) &&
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
export function showGate(message,login = false,{retry=false} = {}) {
  const gate=document.getElementById('gate');
  for(const id of ['welcome','station']){const area=document.getElementById(id);if(area)area.hidden=true;}
  gate.hidden=false;
  const title=document.createElement('strong'),line=document.createElement('p');
  title.textContent='오쭈다 소개팅 · 회원 전용 소개팅';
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
  }else if(retry){
    const button=document.createElement('button');
    button.type='button';button.className='pajang-retry';
    button.textContent='다시 시도';
    button.addEventListener('click',()=>location.reload());
    gate.append(button);
  }else{
    const link=document.createElement('a');
    link.href='/features/pajang/';link.target='_top';link.textContent='오쭈다 소개팅 처음으로';
    gate.append(link);
  }
}
function accountData({data,error}) {
  if (error && (!error.status || error.status >= 500 || error.status === 408 || error.status === 429)) throw error;
  return error ? null : data;
}
function nicknameIssue(error) {
  return error?.code==='23505'||error?.code==='22023';
}
function correctMissingNickname(candidate,error,save,signal) {
  if(signal.aborted)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    showGate('회원가입을 마무리하려면 닉네임을 정해 주세요.');
    const gate=document.getElementById('gate'),form=document.createElement('form');
    const label=document.createElement('label'),input=document.createElement('input');
    const notice=document.createElement('p'),button=document.createElement('button');
    form.className='pajang-nickname-recovery';form.dataset.pajangNicknameRecovery='';
    label.textContent='닉네임';input.name='nickname';input.autocomplete='nickname';input.required=true;input.maxLength=48;
    input.value=candidate;input.setAttribute('aria-describedby','pajang-nickname-status');
    notice.id='pajang-nickname-status';notice.setAttribute('role','alert');
    button.type='submit';button.textContent='저장하고 계속하기';
    const length=value=>[...value.replaceAll('❤️❤️','♥')].length;
    const explain=problem=>{notice.textContent=problem?.code==='23505'
      ?'이미 사용 중인 닉네임이에요. 다른 이름을 입력해 주세요.'
      :'닉네임을 1~12글자로 입력해 주세요.';};
    let busy=false,settled=false;
    function finish(result,cause){
      if(settled)return;settled=true;
      form.removeEventListener('submit',submit);
      signal.removeEventListener('abort',cancel);
      input.disabled=true;button.disabled=true;form.setAttribute('aria-busy','false');
      if(cause)reject(cause);else resolve(result);
    }
    function cancel(){input.value='';finish();}
    async function submit(event){
      event.preventDefault();
      if(busy||settled||signal.aborted)return;
      const name=input.value.trim();
      if(length(name)<1||length(name)>12){explain();input.focus();return;}
      busy=true;input.disabled=true;button.disabled=true;button.textContent='저장 중…';
      form.setAttribute('aria-busy','true');notice.textContent='';
      try{
        const result=await save(name);
        if(settled||signal.aborted)return;
        if(nicknameIssue(result?.error)){explain(result.error);return;}
        finish(result);
      }catch(cause){if(!settled&&!signal.aborted)finish(undefined,cause);}
      finally{
        busy=false;
        if(!settled&&!signal.aborted){input.disabled=false;button.disabled=false;
          button.textContent='저장하고 계속하기';form.setAttribute('aria-busy','false');input.focus();}
      }
    }
    explain(error);label.append(input);form.append(label,notice,button);
    gate.insertBefore(form,gate.querySelector('a'));
    form.addEventListener('submit',submit);
    signal.addEventListener('abort',cancel,{once:true});input.focus({preventScroll:true});
  });
}

// Only an account with missing private registration fields gets this form.
// No program is warmed before a fresh server authorization after the save.
function showIdentityCompletion(db, expected, identity, signal) {
  showGate('오쭈다 소개팅 이용에 필요한 생년월일과 성별을 확인해 주세요.');
  const gate=document.getElementById('gate'), form=document.createElement('form');
  form.className='pajang-nickname-recovery'; form.dataset.pajangIdentityCompletion='';
  const addField=(labelText,control)=>{const label=document.createElement('label');label.textContent=labelText;label.append(control);form.append(label);return control;};
  let birth,gender;
  if(!identity?.birth_date){birth=document.createElement('input');birth.type='date';birth.min='1900-01-01';birth.required=true;birth.name='birth_date';addField('생년월일',birth);}
  if(!identity?.gender){gender=document.createElement('select');gender.name='gender';gender.required=true;
    for(const [value,text] of [['','선택'],['male','남성'],['female','여성']]){const option=document.createElement('option');option.value=value;option.textContent=text;gender.append(option);}addField('성별',gender);}
  const consent=document.createElement('input');consent.type='checkbox';consent.required=true;addField('입력 정보의 비공개 저장에 동의해요.',consent);
  const status=document.createElement('p');status.setAttribute('role','alert');const button=document.createElement('button');button.type='submit';button.textContent='저장하고 계속하기';form.append(status,button);gate.insertBefore(form,gate.querySelector('a'));
  let saving=false;
  signal.addEventListener('abort',()=>{if(birth)birth.value='';if(gender)gender.value='';for(const input of form.elements)input.disabled=true;},{once:true});
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(saving||signal.aborted||!form.reportValidity()||!consent.checked)return;
    saving=true;button.disabled=true;status.textContent='저장 중…';
    try{
      const current=accountData(await db.auth.getSession())?.session;
      if(signal.aborted||current?.user?.id!==expected||current.user.is_anonymous||!current.access_token)return;
      const write=db.rpc('complete_my_member_identity',{p_birth_six:birth?.value||null,p_gender_code:gender?.value||null,p_phone:null,p_consent:true});
      const result=await write.setHeader('Authorization','Bearer '+current.access_token);
      if(signal.aborted)return;
      if(result.error)throw result.error;
      const after=accountData(await db.auth.getSession())?.session;
      if(!signal.aborted&&after?.user?.id===expected)location.reload();
    }catch(error){if(!signal.aborted)status.textContent=/signup_age_14|invalid_birth/.test(error.message||'')?'생년월일을 확인해 주세요.': '저장하지 못했어요. 다시 시도해 주세요.';}
    finally{saving=false;if(!signal.aborted)button.disabled=false;}
  });
  (birth||gender)?.focus({preventScroll:true});
}

export async function requireMember(action='entry',onSession,onResult) {
  verifiedUser=undefined;
  try {
    const db=await client();
    const session=accountData(await db.auth.getSession())?.session;
    if(!session?.user||session.user.is_anonymous){
      showGate(ageNotice+' 로그인해 주세요.',true);return;
    }
    const expected=session.user.id;
    if(typeof action==='function')action=action(expected);
    let changed=false;
    const recovery=new AbortController();
    const {data:{subscription}}=db.auth.onAuthStateChange((_event,current)=>{
      if(!current||current.user?.id!==expected||current.user.is_anonymous){
        changed=true;verifiedUser=undefined;recovery.abort();
        showGate('회원 정보를 다시 확인하고 있어요.');
        if(!current)(window.top||window).location.replace('/features/pajang/');
        else location.reload();
      }
    });
    window.addEventListener('pagehide',event=>{
      changed=true;verifiedUser=undefined;recovery.abort();subscription.unsubscribe();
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
          changed=true;recovery.abort();showGate('회원 정보를 다시 확인해 주세요.',true);return;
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
      async function prepareNickname(nickname){
        const writeSession=await recoverySession();
        if(!writeSession)return;
        const prepared=await db.rpc('ensure_member_for_note',{p_nickname:nickname})
          .setHeader('Authorization','Bearer '+writeSession.access_token);
        if(!await recoverySession())return;
        return prepared;
      }
      const nickname=String(user.user_metadata?.nickname||'').trim();
      let prepared=await prepareNickname(nickname);
      if(changed||!prepared)return;
      if(nicknameIssue(prepared.error)){
        prepared=await correctMissingNickname(nickname,prepared.error,prepareNickname,recovery.signal);
      }
      if(changed||!prepared)return;
      if(prepared.error||prepared.data!==true)throw prepared.error||Error('missing_member_profile');
      const retrySession=await recoverySession();
      if(!retrySession)return;
      result=await db.rpc('pajang_member',{p_action:action,p_data:{}})
        .setHeader('Authorization','Bearer '+retrySession.access_token);
      if(!await recoverySession())return;
    }
    if(result.error){
      if(result.error.code==='42501' && ['파장은 성인 회원만 이용할 수 있어요.','파장은 만 19세 이상 회원만 이용할 수 있어요.'].includes(result.error.message)){
        const current=accountData(await db.auth.getSession())?.session;
        if(changed||current?.user?.id!==expected||current.user.is_anonymous||!current.access_token)return;
        const lookup=db.rpc('get_my_member_identity');
        const own=await (typeof lookup.setHeader==='function'?lookup.setHeader('Authorization','Bearer '+current.access_token):lookup);
        const after=accountData(await db.auth.getSession())?.session;
        if(changed||after?.user?.id!==expected)return;
        if(!own.error && (own.data===null || (own.data && ('birth_date' in own.data) && (!own.data.birth_date || !own.data.gender)))){
          showIdentityCompletion(db,expected,own.data,recovery.signal);return;
        }
      }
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
    if(e.code==='42501' && ['파장은 성인 회원만 이용할 수 있어요.','파장은 만 19세 이상 회원만 이용할 수 있어요.'].includes(e.message)){
      showGate(ageNotice);
    }else if((e.code==='42501' && ['sign_in_required','회원 로그인이 필요해요.'].includes(e.message)) || ['PGRST301','PGRST303'].includes(e.code)){
      showGate('로그인 정보를 다시 확인해 주세요.',true);
    }else{
      showGate('회원 정보를 확인하지 못했어요.',false,{retry:true});
    }
  }
}
