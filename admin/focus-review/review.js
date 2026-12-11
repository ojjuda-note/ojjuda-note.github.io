(async () => {
  'use strict';
  const el = id => document.getElementById(id);
  const labels = {
    eye_size:'눈 크기', eye_spacing:'눈 간격', nose_width:'코 너비', lip_size:'입술 크기', jaw_width:'턱선',
    skin_tone:'피부톤', face_size:'얼굴 크기', shoulder_width:'어깨너비', chest_size:'가슴 볼륨',
    waist_width:'허리', hip_width:'골반', leg_width:'다리 굵기', leg_length:'다리 길이',
    eye_tilt:'눈꼬리 각도', nose_length:'코 길이', mouth_width:'입 너비', mouth_corners:'입꼬리',
    chin_length:'턱 길이', skin_warmth:'피부 온기', lip_vibrance:'입술 생기', under_eye_light:'눈 밑 밝기',
    upper_arm_width:'위팔 굵기', forearm_width:'아래팔 굵기', thigh_width:'허벅지 굵기',
    calf_width:'종아리 굵기', shoulder_slope:'어깨 기울기'
  };
  const scenes = {face:'얼굴', body:'체형', mixed:'얼굴·체형'};
  const kinds = {color:'색감·풍경', portrait:'인물 상반신', full:'인물 전신', horizon:'지평선', layout:'배치'};
  const dates = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const percent = value => typeof value === 'number' ? Math.round(value*100)+'%' : '—';
  const signed = value => typeof value === 'number' ? (value>0?'+':'')+value.toFixed(2) : '—';
  const say = message => { el('status').textContent=message; };
  let client, member=null, authorized=false, generation=0, selected=null, readable=false, busy=false;
  let inbox=[];

  async function rpc(kind,method,args={}){
    const {data,error}=await client.rpc('focus_'+kind+'_'+method,args);
    if(error)throw error;
    return data;
  }
  function clear(){
    generation++;
    selected=null;readable=false;busy=false;
    el('preview').hidden=true;
    for(const id of ['before','after','ref-photo'])el(id).removeAttribute('src');
    el('settings').replaceChildren();
    el('retry').hidden=true;
    controls();
  }
  function controls(){
    el('queue').disabled=busy;el('refresh').disabled=busy;
    el('approve').disabled=busy||!readable;el('reject').disabled=busy||!selected;
  }
  function referenceFields(item){
    const look=item.look;
      return [
        ['장면', kinds[look.kind] || kinds[item.scene] || item.scene],
        ['밝기', percent(look.light)],
        ['명암 폭', percent(look.range)],
        ['색온도', signed(look.warm)],
        ['색조', signed(look.tint)],
        ['채도', percent(look.saturation)],
        ['인물 가로 위치', percent(look.x)],
        ['인물 세로 위치', percent(look.y)],
        ['인물 크기', percent(look.size)],
        ['셔터', look.shutter_rate ? '1/'+look.shutter_rate+'초' : '—'],
        ['조리개', look.f_number ? 'f/'+look.f_number : '—'],
        ['측정 밝기', item.luma == null ? '—' : item.luma+' / 255']
      ];
  }
  function detailFields(item){
    return Object.entries(item.settings)
      .filter(([key,value])=>value&&Object.hasOwn(labels,key))
      .map(([key,value])=>[labels[key],value>0?'+'+value:value]);
  }
  const gallery=window.OjjudaFocusGallery?.create({
    rpc, referenceFields, detailFields, kinds, scenes
  });
  window.OjjudaFocusAdd?.create({rpc, onAdded: () => gallery?.invalidateApproved()});
  function appendFields(entries){
    for(const [key,value] of entries){
      const dt=document.createElement('dt'), dd=document.createElement('dd');
      dt.textContent=key;dd.textContent=String(value);el('settings').append(dt,dd);
    }
  }
  async function display(row,note=''){
    clear();
    const version=generation;
    if(!row){say([note,'검토할 사진이 없어요.'].filter(Boolean).join(' '));return;}
    say(note||'사진을 불러오고 있어요.');
    try{
      const item=await rpc(row.kind,'preview',{p_request:row.id});
      if(version!==generation)return;
      const ref=row.kind==='reference';
      el('comparison').hidden=ref;el('reference').hidden=!ref;
      el('fields').textContent=ref?'구도·색감':'직접 바꾼 조절값';
      appendFields(ref?referenceFields(item):detailFields(item));
      const photos=ref?[['ref-photo',item.photo]]:[['before',item.before],['after',item.photo]];
      selected=row;
      await Promise.all(photos.map(([id,jpeg])=>{
        el(id).src='data:image/jpeg;base64,'+jpeg;return el(id).decode();
      }));
      if(version!==generation)return;
      readable=true;el('preview').hidden=false;controls();
      say(note||'사진을 확인한 뒤 AI 학습에 추가할 수 있어요.');
    }catch{
      if(version!==generation)return;
      el('preview').hidden=!selected;controls();el('retry').hidden=false;
      say('사진을 확인할 수 없어요. 다시 불러와 주세요.');
    }
  }
  async function load(note=''){
    clear();
    const version=generation;
    inbox=[];el('queue').replaceChildren();say(note||'접수 목록을 불러오고 있어요.');
    try{
      const groups=await Promise.all(['reference','detail'].map(async kind=>
        (await rpc(kind,'queue')).map(row=>({...row,kind}))));
      if(version!==generation)return;
      inbox=groups.flat().sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||a.id.localeCompare(b.id));
      el('queue').replaceChildren(...inbox.map((row,i)=>new Option(
        (row.kind==='reference'?'참고 사진 · '+kinds[row.scene]:'수동 보정 · '+scenes[row.scene])
        +' · '+dates.format(new Date(row.created_at)),String(i))));
      await display(inbox[0],note);
    }catch{
      if(version!==generation)return;
      el('retry').hidden=false;say('목록을 불러오지 못했어요.');
    }
  }
  function lockInbox(){
    gallery?.lock();
    clear();authorized=false;inbox=[];el('queue').replaceChildren();el('inbox').hidden=true;
  }
  async function check(){
    lockInbox();const version=generation;el('login').hidden=true;
    try{
      const {data,error}=await client.rpc('is_admin');
      if(version!==generation)return;
      if(error)throw error;
      if(data!==true){el('login').hidden=false;say('관리자 계정으로 로그인해 주세요.');return;}
      authorized=true;el('inbox').hidden=false;gallery?.unlock();await load();
    }catch{
      if(version!==generation)return;
      el('retry').hidden=false;say('관리자 권한을 확인할 수 없어요.');
    }
  }
  async function decide(action){
    if(!authorized||busy||!selected||(action==='approve'&&!readable))return;
    const row=selected,version=generation;
    busy=true;controls();
    try{
      const result=await rpc(row.kind,'decide',{p_request:row.id,p_action:action});
      if(version!==generation)return;
      if(result.id!==row.id||result.status!==(action==='approve'?'approved':'rejected'))throw new Error();
      if(action==='approve')gallery?.invalidateApproved();
      await load(action==='approve'?'AI 학습에 추가했어요.':'반려했어요.');
    }catch{
      if(version===generation)await load('처리 결과를 확인할 수 없어 목록을 다시 불러왔어요.');
    }
  }
  el('retry').onclick=()=>client?check():location.reload();
  el('refresh').onclick=()=>load();
  el('queue').onchange=()=>display(inbox[el('queue').selectedIndex]);
  el('approve').onclick=()=>decide('approve');
  el('reject').onclick=()=>decide('reject');
  window.addEventListener('pagehide',lockInbox);
  window.addEventListener('pageshow',e=>{if(e.persisted&&client)check();});
  try{
    client=await window.OjjudaGetClient();
    client.auth.onAuthStateChange((event,session)=>{
      const next=session?.user?.id||null;
      if(event==='INITIAL_SESSION'){member=next;return;}
      if(event==='SIGNED_OUT'||next!==member){
        member=next;lockInbox();
        if(next)setTimeout(check,0);
        else{el('login').hidden=false;say('관리자 계정으로 로그인해 주세요.');}
      }
    });
    await check();
  }catch{el('retry').hidden=false;say('관리 화면에 연결할 수 없어요.');}
})();
