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
  let client, member = null, authorized = false, tab = 'detail';
  // 수동 상세보정 state
  let chosen, epoch = 0, busy = false, readable = false;
  // 참고 사진 state
  let refChosen, refEpoch = 0, refBusy = false;
  const say = value => { el('status').textContent = value; };

  function clearPhoto() {
    ++epoch;
    chosen = null;
    readable = false;
    el('approve').disabled = true;
    el('comparison').hidden = true;
    el('before').removeAttribute('src');
    el('after').removeAttribute('src');
    el('settings').replaceChildren();
  }
  function clearReference() {
    ++refEpoch;
    refChosen = null;
    el('ref-approve').disabled = true;
    el('ref-preview').hidden = true;
    el('ref-photo').removeAttribute('src');
    el('ref-look').replaceChildren();
  }
  function lock(value) {
    busy = value;
    for (const id of ['queue','refresh','reject']) el(id).disabled = value;
    el('approve').disabled = value || !readable;
  }
  function refLock(value) {
    refBusy = value;
    for (const id of ['ref-queue','ref-refresh','ref-reject']) el(id).disabled = value;
    el('ref-approve').disabled = value || !refChosen;
  }
  function showError(text) { say(text); el('retry').hidden = false; }
  async function rpc(method,args = {}) {
    const {data,error} = await client.rpc('focus_detail_'+method,args);
    if (error) throw error;
    return data;
  }
  async function refRpc(method,args = {}) {
    const {data,error} = await client.rpc('focus_reference_'+method,args);
    if (error) throw error;
    return data;
  }
  const percent = value => typeof value === 'number' ? Math.round(value*100)+'%' : '—';
  const signed = value => typeof value === 'number' ? (value>0?'+':'')+value.toFixed(2) : '—';

  async function display(id, note = '') {
    clearPhoto();
    const version = epoch;
    if (!id) {say(note || '검토할 사진이 없어요.'); return;}
    say((note ? note+' ' : '')+'비교 사진을 불러오고 있어요.');
    try {
      const item = await rpc('preview',{p_request:id});
      if (epoch !== version) return;
      for (const [key,value] of Object.entries(item.settings)) {
        if (!value || !Object.hasOwn(labels,key)) continue;
        const dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = labels[key]; dd.textContent = value > 0 ? '+'+value : String(value);
        el('settings').append(dt,dd);
      }
      el('before').src = 'data:image/jpeg;base64,'+item.before;
      el('after').src = 'data:image/jpeg;base64,'+item.photo;
      try {
        await Promise.all([el('before').decode(),el('after').decode()]);
      } catch {
        if (version !== epoch) return;
        chosen = id;
        el('comparison').hidden = false;
        showError('비교 사진을 표시할 수 없어요. 새로고침하거나 이 요청을 반려해 주세요.');
        return;
      }
      if (version !== epoch) return;
      chosen = id;
      readable = true;
      el('approve').disabled = busy;
      el('comparison').hidden = false;
      say((note ? note+' ' : '')+'두 사진과 변경한 항목을 확인해 주세요.');
    } catch {
      if (version !== epoch) return;
      clearPhoto(); showError('비교 사진을 열 수 없어요. 목록을 새로 불러와 주세요.');
    }
  }
  async function load(note = '') {
    clearPhoto();
    const version = epoch;
    el('retry').hidden = true;
    say(note || '검토할 사진을 불러오고 있어요.');
    try {
      const rows = await rpc('queue');
      if (epoch !== version) return;
      const choices = rows.map((row,i) => new Option((i+1)+'. '+scenes[row.scene]+' · '+dates.format(new Date(row.created_at)),row.id));
      el('queue').replaceChildren(...choices);
      await display(rows[0]?.id,note && !rows.length ? note+' 검토할 사진이 없어요.' : note);
    } catch {
      if (version === epoch) showError('검토 목록을 불러오지 못했어요. 다시 시도해 주세요.');
    }
  }

  async function refDisplay(id, note = '') {
    clearReference();
    const version = refEpoch;
    if (!id) {say(note || '검토할 참고 사진이 없어요.'); return;}
    say((note ? note+' ' : '')+'참고 사진을 불러오고 있어요.');
    try {
      const item = await refRpc('preview',{p_request:id});
      if (refEpoch !== version) return;
      const look = item.look || {};
      const rows = [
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
      for (const [label,value] of rows) {
        const dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = label; dd.textContent = String(value);
        el('ref-look').append(dt,dd);
      }
      el('ref-photo').src = 'data:image/jpeg;base64,'+item.photo;
      try {
        await el('ref-photo').decode();
      } catch {
        if (refEpoch !== version) return;
        refChosen = id;
        el('ref-preview').hidden = false;
        showError('참고 사진을 표시할 수 없어요. 새로고침하거나 이 요청을 반려해 주세요.');
        return;
      }
      if (refEpoch !== version) return;
      refChosen = id;
      el('ref-approve').disabled = refBusy;
      el('ref-preview').hidden = false;
      say((note ? note+' ' : '')+'축소본과 구도·색감 정보를 확인해 주세요.');
    } catch {
      if (refEpoch !== version) return;
      clearReference(); showError('참고 사진을 열 수 없어요. 목록을 새로 불러와 주세요.');
    }
  }
  async function refLoad(note = '') {
    clearReference();
    const version = refEpoch;
    el('retry').hidden = true;
    say(note || '검토할 참고 사진을 불러오고 있어요.');
    try {
      const rows = await refRpc('queue');
      if (refEpoch !== version) return;
      const choices = rows.map((row,i) => new Option((i+1)+'. '+(kinds[row.scene]||row.scene)+' · '+dates.format(new Date(row.created_at)),row.id));
      el('ref-queue').replaceChildren(...choices);
      await refDisplay(rows[0]?.id,note && !rows.length ? note+' 검토할 참고 사진이 없어요.' : note);
    } catch {
      if (version === refEpoch) showError('참고 사진 목록을 불러오지 못했어요. 다시 시도해 주세요.');
    }
  }

  function signedOut() {
    authorized = false;
    clearPhoto(); clearReference();
    el('queue').replaceChildren(); el('ref-queue').replaceChildren();
    el('panel-detail').hidden = true; el('panel-reference').hidden = true;
    el('login').hidden = false; el('retry').hidden = true;
    say('관리자 계정으로 로그인해 주세요.');
  }
  function selectTab(next) {
    tab = next;
    el('tab-detail').setAttribute('aria-selected',String(next==='detail'));
    el('tab-reference').setAttribute('aria-selected',String(next==='reference'));
    clearPhoto(); clearReference();
    el('retry').hidden = true;
    if (!authorized) {say('관리자 계정으로 로그인해 주세요.'); return;}
    el('panel-detail').hidden = next!=='detail';
    el('panel-reference').hidden = next!=='reference';
    if (next==='detail') load(); else refLoad();
  }
  async function check() {
    clearPhoto(); clearReference();
    el('panel-detail').hidden = true; el('panel-reference').hidden = true;
    el('login').hidden = true; el('retry').hidden = true;
    const version = epoch;
    try {
      const {data,error} = await client.rpc('is_admin');
      if (version !== epoch) return;
      if (error) throw error;
      if (data !== true) {signedOut(); return;}
      authorized = true;
      el('panel-detail').hidden = tab!=='detail';
      el('panel-reference').hidden = tab!=='reference';
      await (tab==='detail' ? load() : refLoad());
    } catch {
      if (version === epoch) showError('관리자 권한을 확인하지 못했어요. 다시 시도해 주세요.');
    }
  }
  async function decide(action) {
    if (busy || !chosen || (action==='approve' && !readable)) return;
    const id = chosen, version = epoch;
    lock(true);
    try {
      const result = await rpc('decide',{p_request:id,p_action:action});
      if (version !== epoch) return;
      await load(result.status==='approved' ? '승인한 조절값을 학습에 반영했어요.' : '반려했어요.');
    } catch {
      if (version === epoch) await load('처리 결과를 확인할 수 없어 목록을 다시 불러왔어요.');
    } finally {lock(false);}
  }
  async function refDecide(action) {
    if (refBusy || !refChosen) return;
    const id = refChosen, version = refEpoch;
    refLock(true);
    try {
      const result = await refRpc('decide',{p_request:id,p_action:action});
      if (version !== refEpoch) return;
      await refLoad(result.status==='approved' ? '승인한 구도·색감 정보를 공동 학습 자료로 보관했어요.' : '반려했어요.');
    } catch {
      if (version === refEpoch) await refLoad('처리 결과를 확인할 수 없어 목록을 다시 불러왔어요.');
    } finally {refLock(false);}
  }

  el('retry').onclick = () => client ? check() : location.reload();
  el('refresh').onclick = () => load();
  el('ref-refresh').onclick = () => refLoad();
  el('queue').onchange = () => display(el('queue').value);
  el('ref-queue').onchange = () => refDisplay(el('ref-queue').value);
  el('approve').onclick = () => decide('approve');
  el('reject').onclick = () => decide('reject');
  el('ref-approve').onclick = () => refDecide('approve');
  el('ref-reject').onclick = () => refDecide('reject');
  el('tab-detail').onclick = () => selectTab('detail');
  el('tab-reference').onclick = () => selectTab('reference');
  window.addEventListener('pagehide',() => {clearPhoto();clearReference();});
  window.addEventListener('pageshow',e => { if (e.persisted && client) check(); });
  try {
    client = await window.OjjudaGetClient();
    client.auth.onAuthStateChange((event,session) => {
      const next = session?.user?.id || null;
      if (event==='SIGNED_OUT') {member=null;signedOut();return;}
      if (event==='INITIAL_SESSION') {member=next;return;}
      if (next!==member) {
        member=next;clearPhoto();clearReference();
        el('panel-detail').hidden=true;el('panel-reference').hidden=true;
        setTimeout(check,0);
      }
    });
    await check();
  } catch {showError('관리 화면에 연결하지 못했어요. 다시 시도해 주세요.');}
})();
