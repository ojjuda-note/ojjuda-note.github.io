/* Member picks for Agit's outing map. Never read GPS or persist a draft. */
(() => {
  'use strict';
  const trigger = document.getElementById('outing-picks');
  if (!trigger) return;
  const labels = {restaurant:'맛집', festival:'축제', date:'데이트'};
  const kinds = {food:'restaurant', event:'festival', date:'date'};
  const statuses = {pending:'검토 중', approved:'게시됨', rejected:'반려됨'};
  const normalize = v => String(v || '').toLowerCase().replace(/\s+/g,'');
  const today = () => new Date(Date.now() + 32400000).toISOString().slice(0,10);
  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const btn = (text, fn, cls) => {
    const b = el('button', text, cls);
    b.type = 'button';
    b.onclick = fn;
    return b;
  };
  const failure = err => ({
    duplicate_place:'같은 주소에 이미 추천된 곳이에요. 추천 목록이나 내 추천을 확인해 주세요.',
    daily_limit:'오늘 보낼 수 있는 추천을 모두 보냈어요. 내일 다시 시도해 주세요.',
    invalid_dates:'오늘 이후에 끝나는 축제인지 날짜를 확인해 주세요.',
    invalid_place:'이름과 주소, 추천 이유를 확인해 주세요.',
    invalid_location:'위치를 확인하지 못했어요. 주소를 직접 입력해 주세요.',
    invalid_photo:'사진을 확인해 주세요. JPG, PNG, WebP 파일을 사용할 수 있어요.',
    unavailable:'현재 볼 수 없는 추천이에요. 목록을 다시 열어 주세요.',
    sign_in_required:'다시 로그인해 주세요.',
    member_unavailable:'지금은 추천을 이용할 수 없어요.'
  }[err?.message] || '연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.');
  let catalog = [];
  addEventListener('ojjuda:outing-catalog', ({detail}) => {
    if (Array.isArray(detail)) catalog = detail;
  });
  async function jpeg(file) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 16*1024*1024) throw Error('invalid_photo');
    const img = await createImageBitmap(file);
    try {
      const canvas = el('canvas');
      for (const edge of [640,480,320]) {
        const ratio = Math.min(1, edge / Math.max(img.width, img.height));
        canvas.width = Math.max(1,Math.round(img.width*ratio));
        canvas.height = Math.max(1,Math.round(img.height*ratio));
        const ctx = canvas.getContext('2d', {alpha:false});
        ctx.fillStyle = 'white';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const data = canvas.toDataURL('image/jpeg',.78);
        if (data.startsWith('data:image/jpeg;base64,') && data.length <= 132000) return data;
      }
      throw Error('invalid_photo');
    } finally { img.close(); }
  }
  async function open() {
    if (document.querySelector('dialog.op-sheet[open]')) return;
    let kind = kinds[document.querySelector('#kinds [aria-pressed=true]')?.dataset.kind] || 'restaurant';
    let client, owner, subscription, screen = 0, view = 'public', busy = false;
    async function session() {
      let timer;
      try {
        return await Promise.race([client.auth.getSession(),new Promise((_,reject) => {
          timer = setTimeout(() => reject(Error('timeout')),12000);
        })]);
      } finally { clearTimeout(timer); }
    }
    const dialog = el('dialog', null, 'op-sheet');
    dialog.dataset.worldSwipe = 'off';
    const title = el('h2','추천해요');
    title.id = 'op-heading';
    dialog.setAttribute('aria-labelledby', title.id);
    const close = btn('닫기', () => dialog.requestClose ? dialog.requestClose() : askClose());
    const header = el('div',null,'op-header');
    header.append(title,close);
    const nav = el('div',null,'op-nav');
    const alert = el('p',null,'op-alert');
    alert.setAttribute('role','status');
    const body = el('div','추천을 불러오고 있어요.','op-body');
    dialog.append(header,nav,alert,body);
    document.body.append(dialog);
    const stop = () => {
      screen++;
      subscription?.unsubscribe();
      removeEventListener('pagehide',stop);
      dialog.remove();
    };
    function mayLeave() {
      return !busy && (!body.querySelector('form[data-edited]') || confirm('작성 중인 추천을 지울까요?'));
    }
    function askClose() { if (mayLeave()) dialog.close(); }
    dialog.oncancel = e => { if (!mayLeave()) e.preventDefault(); };
    dialog.onclose = stop;
    addEventListener('pagehide',stop,{once:true});
    dialog.showModal();
    function current(seq) { return dialog.open && dialog.isConnected && seq === screen; }
    async function rpc(name, args, seq) {
      const abort = new AbortController();
      const timeout = setTimeout(() => abort.abort(), 18000);
      try {
        const {data, error} = await session();
        if (error || data?.session?.user?.id !== owner || !current(seq)) throw Error('sign_in_required');
        const result = await client.rpc(name,args).abortSignal(abort.signal);
        if (result.error) throw result.error;
        if (!current(seq)) throw Error('stale');
        return result.data;
      } finally { clearTimeout(timeout); }
    }
    function pickCard(row, seq) {
      const card = el('article',null,'op-card');
      const name = el('h3',row.name);
      const address = el('a',row.address + ' ↗','op-address');
      const coords = Number.isFinite(row.lat) && Number.isFinite(row.lng);
      address.href = coords
        ? 'https://map.kakao.com/link/map/'+encodeURIComponent(row.name)+','+row.lat+','+row.lng
        : 'https://map.kakao.com/?q='+encodeURIComponent(row.address+' '+row.name);
      address.target = '_blank';
      address.rel = 'noopener noreferrer';
      if (row.mine) card.append(el('small',(statuses[row.status] || '내 추천') + (row.reward > 0 ? ' · '+row.reward+' ZU 지급' : '')));
      card.append(name,address);
      if (row.start) card.append(el('p', row.start + (row.end && row.end!==row.start?' ~ '+row.end:''),'op-date'));
      if (row.has_photo) {
        const photo = btn('사진 보기',async () => {
          photo.disabled = true;
          try {
            const src = await rpc('outing_suggestion_photo',{p_id:row.id},seq);
            if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src) || src.length>140000) throw Error();
            const img = el('img');
            img.alt = row.name+' 추천 사진';
            img.onerror = () => { img.replaceWith(photo); photo.textContent = '사진 다시 보기'; };
            img.src = src;
            photo.replaceWith(img);
          } catch { photo.textContent = '사진 다시 보기'; }
          finally { photo.disabled = false; }
        },'op-photo');
        card.append(photo);
      }
      card.append(el('p',row.reason,'op-reason'));
      const actions = el('div',null,'op-actions');
      function draw() {
        actions.replaceChildren();
        if (row.status === 'approved') for (const [key,label] of [['want','가보고 싶어요'],['visited','다녀왔어요']]) {
          const text = label+' '+Number(row[key] || 0);
          if (row.mine) { actions.append(el('span',text)); continue; }
          const action = btn(text,async () => {
            for (const b of actions.children) b.disabled = true;
            try {
              const state = await rpc('outing_react',{p_id:row.id,p_reaction:row.reaction===key?null:key},seq);
              Object.assign(row,state);
              alert.textContent = '';
            } catch (err) { if (current(seq)) alert.textContent = failure(err); }
            finally { draw(); }
          });
          action.setAttribute('aria-pressed',String(row.reaction===key));
          actions.append(action);
        }
        if (row.mine) actions.append(btn('삭제',async e => {
          if (!confirm('이 추천을 삭제할까요?')) return;
          const b = e.currentTarget;
          b.disabled = true;
          try {
            if (!await rpc('outing_suggestion_delete',{p_id:row.id},seq)) throw Error('unavailable');
            show(view,'추천을 삭제했어요.');
          } catch (err) { b.disabled = false; if (current(seq)) alert.textContent = failure(err); }
        },'op-delete'));
      }
      draw();
      card.append(actions);
      return card;
    }
    async function list(seq, offset=0) {
      const progress = el('p','추천을 불러오고 있어요.','op-note');
      body.append(progress);
      try {
        const rows = await rpc('outing_suggestions',{p_scope:view,p_kind:kind,p_offset:offset},seq);
        if (!Array.isArray(rows)) throw Error();
        const cards = rows.map(row => pickCard(row,seq));
        progress.remove();
        body.append(...cards);
        if (!offset && !rows.length) body.append(el('p',view==='mine'?'아직 보낸 추천이 없어요.':'아직 '+labels[kind]+' 추천이 없어요. 먼저 소개해 보세요.','op-note'));
        if (rows.length === 20) body.append(btn('더 보기',e => { e.currentTarget.remove(); list(seq,offset+20); },'op-more'));
      } catch (err) {
        progress.textContent = failure(err);
        progress.append(btn('다시 시도',() => { progress.remove(); list(seq,offset); }));
      }
    }
    function editor(seq) {
      const form = el('form',null,'op-form');
      const atFestival = kind === 'festival';
      const field = (label, placeholder, min, max, type='text') => {
        const wrap = el('label',label);
        const input = el(type==='textarea'?'textarea':'input');
        if (type!=='textarea') input.type = type;
        input.placeholder = placeholder;
        input.required = min>0;
        if (type==='text' || type==='textarea') {
          input.minLength = min;
          input.maxLength = max;
          input.autocomplete = 'off';
        }
        wrap.append(input);
        form.append(wrap);
        return input;
      };
      const name = field(atFestival?'축제 이름':'장소 이름','이름으로 찾거나 직접 입력해 주세요.',1,80);
      const matches = el('div',null,'op-matches');
      form.append(matches);
      const address = field('주소','예) 대전광역시 유성구 대학로 99',3,180);
      let start,end,selected=null;
      if (atFestival) {
        start = field('시작일','',1,0,'date');
        end = field('종료일 · 하루면 생략','',0,0,'date');
        end.min = today();
        start.onchange = () => { end.min = [today(),start.value].sort().pop(); };
      }
      const reason = field('추천 이유','어떤 점이 좋았나요? 세 글자 이상 적어 주세요.',3,200,'textarea');
      reason.rows = 3;
      const photo = field('사진 한 장 · 선택','',0,0,'file');
      photo.accept = 'image/jpeg,image/png,image/webp';
      const preview = el('div',null,'op-preview');
      const submit = el('button','추천 보내기','op-primary');
      submit.type = 'submit';
      const validation = el('p',null,'op-problem');
      validation.setAttribute('role','alert');
      form.append(preview,el('p','직접 찍은 사진만 올려 주세요. 승인된 추천은 다른 회원에게 공개돼요. 개인정보는 적지 마세요.','op-muted'),validation,submit);
      body.append(form);
      let coords=null, photoData=null, encoding=0, id=null;
      const edit = () => {
        form.dataset.edited='1';
        id = null;
        validation.textContent = '';
      };
      form.oninput = edit;
      name.oninput = () => {
        matches.replaceChildren();
        const needle = normalize(name.value);
        if (selected) {
          if (address.value===selected.address) address.value='';
          if (atFestival && start.value===selected.start && end.value===selected.end) {
            start.value = end.value = '';
            start.onchange();
          }
        }
        selected = coords = null;
        if (needle.length<2) return;
        for (const item of catalog) {
          const p = item.p;
          if (kinds[item.kind]!==kind || !normalize(p.name).includes(needle) || !p.address || p.address.length>180 || p.name.length>80) continue;
          if (atFestival && (p.end || p.start) && (p.end || p.start)<today()) continue;
          const option = btn('',() => {
            edit();
            name.value=p.name;
            address.value=p.address;
            selected={address:p.address,start:p.start || '',end:p.end || ''};
            if (!p.geoApprox && p.lat>=32 && p.lat<=40 && p.lng>=124 && p.lng<=132) coords={lat:+p.lat,lng:+p.lng};
            if (atFestival) {
              start.value = p.start || '';
              end.value = p.end || '';
              start.onchange();
            }
            matches.replaceChildren();
            reason.focus();
          });
          option.append(el('strong',p.name),el('span',p.address));
          matches.append(option);
          if (matches.childElementCount===4) break;
        }
      };
      address.oninput = () => { coords=selected=null; matches.replaceChildren(); };
      photo.onchange = async () => {
        const file=photo.files[0];
        const rev = ++encoding;
        photoData=null;
        edit();
        preview.replaceChildren();
        if (!file) { submit.disabled=false; return; }
        submit.disabled=true;
        preview.textContent='사진을 정리하고 있어요.';
        try {
          const data=await jpeg(file);
          if (!current(seq) || rev!==encoding) return;
          photoData=data;
          const img=el('img');
          img.src = data;
          img.alt='올릴 사진 미리보기';
          preview.replaceChildren(img,btn('사진 빼기',()=>{ photo.value=''; photo.onchange(); }));
        } catch {
          if (!current(seq) || rev!==encoding) return;
          photo.value='';
          preview.textContent='사진을 열지 못했어요. 16MB 이하의 JPG, PNG, WebP를 선택해 주세요.';
        } finally {
          if (rev===encoding) submit.disabled=false;
        }
      };
      form.onsubmit = async e => {
        e.preventDefault();
        if (busy || submit.disabled || !current(seq)) return;
        if (!name.value.trim() || address.value.trim().length<3 || reason.value.trim().length<3) {
          validation.textContent='이름을 입력하고 주소와 추천 이유는 각각 세 글자 이상 적어 주세요.';
          return;
        }
        if (atFestival && ((end.value || start.value)<today() || (end.value && end.value<start.value))) {
          validation.textContent='종료일은 오늘과 시작일보다 이르면 안 돼요.';
          return;
        }
        busy=true;
        const controls=[...form.elements,...nav.querySelectorAll('button,select'),close];
        controls.forEach(n=>n.disabled=true);
        submit.textContent='보내고 있어요…';
        let saved=false;
        try {
          id ||= crypto.randomUUID();
          const data = await rpc('outing_suggest',{
            p_id:id,p_kind:kind,p_name:name.value.trim(),p_address:address.value.trim(),p_reason:reason.value.trim(),
            p_lat:coords?.lat ?? null,p_lng:coords?.lng ?? null,p_start:start?.value || null,p_end:end?.value || null,p_photo:photoData
          },seq);
          if (!data?.id) throw Error();
          saved=true;
        } catch (err) { validation.textContent=failure(err); }
        finally {
          busy=false;
          controls.forEach(n=>n.disabled=false);
          submit.textContent='추천 보내기';
        }
        if (saved && current(seq)) show('mine','추천을 보냈어요. 내 추천에서 검토 결과를 확인할 수 있어요.');
      };
    }
    function show(next,message='') {
      const seq=++screen;
      dialog.dataset.kind=kind;
      view=next;
      alert.textContent=message;
      body.replaceChildren();
      body.scrollTop=0;
      nav.replaceChildren();
      const type=el('select');
      type.setAttribute('aria-label','추천 분야');
      for (const [key,label] of Object.entries(labels)) type.add(new Option(label,key,false,key===kind));
      type.onchange=() => {
        if (!mayLeave()) { type.value=kind; return; }
        kind=type.value;
        show(view);
      };
      nav.append(type);
      for (const [key,label] of [['public','모두'],['mine','내 추천'],['write','추천 쓰기']]) {
        const b=btn(label,() => {if (key!==view && mayLeave()) show(key);},key==='write'?'op-primary':'');
        b.setAttribute('aria-pressed',String(view===key));
        nav.append(b);
      }
      if (view==='write') editor(seq);
      else list(seq);
    }
    async function login() {
      body.textContent='회원 정보를 확인하고 있어요.';
      try {
        client = window.parent.ojjudaSupabase || await window.OjjudaGetClient();
        const {data,error}=await session();
        if (!current(0)) return;
        if (error) throw error;
        if (!data.session?.user?.id || data.session.user.is_anonymous) {
          const link = el('a','로그인','op-primary');
          link.href='/?auth=login&next=world';
          link.target='_top';
          body.replaceChildren(el('p','로그인하면 회원 추천을 보고, 나만 아는 곳도 소개할 수 있어요.','op-note'),link);
          return;
        }
        owner=data.session.user.id;
        subscription=client.auth.onAuthStateChange((_,session) => {
          if (session?.user?.id!==owner) dialog.close();
        }).data.subscription;
        show('public');
      } catch {
        if (current(0)) body.replaceChildren(el('p','회원 정보를 불러오지 못했어요.','op-note'),btn('다시 시도',login,'op-more'));
      }
    }
    await login();
  }
  trigger.onclick = open;
  trigger.hidden = false;
})();
