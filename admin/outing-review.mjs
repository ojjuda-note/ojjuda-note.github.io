// Restricted to the Agit workspace. The server verifies the reviewer on every RPC.
export function mount({container, rpc, isCurrent}) {
  let kind = 'restaurant', scope = 'review', offset = 0, request = 0, saving = false;
  const el = (name, text) => {
    const node = document.createElement(name);
    if (text != null) node.textContent = text;
    return node;
  };
  const button = (label, run) => {
    const b = el('button', label);
    b.type = 'button';
    b.onclick = () => { if (!saving && isCurrent()) run(); };
    return b;
  };
  const bar = el('div'), list = el('div'), status = el('p');
  status.setAttribute('role', 'status');
  container.classList.add('outing-review');
  container.append(el('h2', '나들이 추천 검토'), bar, status, list);
  const select = (title, pairs, change) => {
    const field = el('select');
    field.setAttribute('aria-label', title);
    for (const [value, label] of pairs) {
      const option = el('option', label);
      option.value = value;
      field.append(option);
    }
    field.onchange = () => {
      if (!saving && isCurrent()) { change(field.value); offset = 0; refresh(); }
    };
    return field;
  };
  bar.append(select('분류', [['restaurant','맛집'],['festival','축제'],['date','데이트']], value => kind = value),
    select('공개 상태', [['review','검토 대기'],['moderate','공개 중']], value => scope = value),
    button('새로고침', refresh));
  function item(row, token) {
    const card = el('article'), actions = el('div'), message = el('p');
    message.setAttribute('role','status');
    card.append(el('h3', row.name), el('p',row.address));
    if (row.start) card.append(el('p',row.start + ' ~ ' + row.end));
    card.append(el('p', row.reason));
    let photoReady = !row.has_photo;
    const pending = scope === 'review';
    const amount = el('input');
    amount.type = 'number';
    amount.min = '0';
    amount.max = '1000000';
    amount.value = '0';
    amount.setAttribute('aria-label','승인 시 지급할 ZU');
    async function decide(approve) {
      const reward = approve ? Number(amount.value) : 0;
      if (approve && (!photoReady || row.mine)) return;
      if (!Number.isSafeInteger(reward) || reward < 0 || reward > 1000000) {
        message.textContent = '0부터 1,000,000까지 정수로 입력해 주세요.';
        amount.focus();
        return;
      }
      const action = approve ? '공개하고 '+reward.toLocaleString('ko-KR')+' ZU를 지급할까요?'
        : pending ? '추천을 반려할까요?' : '공개를 중단할까요? 이미 지급한 ZU는 유지됩니다.';
      if (!window.confirm(row.name+'\n'+action+(!approve && row.has_photo ? '\n첨부 사진은 삭제됩니다.' : ''))) return;
      saving = true;
      const fields = [...container.querySelectorAll('button,select,input')].filter(v => !v.disabled);
      fields.forEach(v => v.disabled = true);
      let ok = false;
      try {
        ok = await rpc('outing_review',{p_id:row.id,p_approve:approve,p_reward:reward}) === true;
      } catch {}
      finally { saving = false; }
      if (!isCurrent() || token !== request) return;
      fields.forEach(v => v.disabled = false);
      if (ok) return refresh();
      message.textContent = '처리 결과를 확인할 수 없어요. 새로고침 후 다시 확인해 주세요.';
    }
    const accept = button('승인', () => decide(true));
    accept.disabled = !photoReady;
    if (row.has_photo) {
      const photo = button('사진 보기', async () => {
        photo.disabled = true;
        try {
          const url = await rpc('outing_suggestion_photo',{p_id:row.id});
          if (!isCurrent() || token !== request) return;
          if (typeof url !== 'string' || !url.startsWith('data:image/jpeg;base64,')) throw Error();
          const img = el('img');
          img.alt = '추천에 첨부한 사진';
          img.src = url;
          await img.decode();
          if (!isCurrent() || token !== request) return;
          photo.replaceWith(img);
          photoReady = true;
          accept.disabled = false;
        } catch {
          photo.disabled = false;
          photo.textContent = '사진 다시 보기';
        }
      });
      card.append(photo);
    }
    if (pending && !row.mine) {
      const label = el('label','지급할 ZU ');
      label.append(amount);
      actions.append(label,accept);
    } else if (pending) actions.append(el('span','직접 쓴 추천은 다른 관리자가 승인해야 합니다.'));
    actions.append(button(pending ? '반려' : '공개 중단', () => decide(false)));
    card.append(actions, message);
    return card;
  }
  async function refresh() {
    if (saving || !isCurrent()) return;
    const token = ++request;
    list.replaceChildren();
    status.textContent = '추천을 불러오는 중이에요.';
    try {
      const rows = await rpc('outing_suggestions',{p_kind:kind,p_scope:scope,p_offset:offset});
      if (!isCurrent() || token !== request) return;
      if (!Array.isArray(rows)) throw Error();
      status.textContent = rows.length ? '' : '표시할 추천이 없어요.';
      list.append(...rows.map(row => item(row,token)));
      if (offset) list.append(button('이전', () => { offset -= 20; refresh(); }));
      if (rows.length === 20) list.append(button('다음', () => { offset += 20; refresh(); }));
    } catch {
      if (isCurrent() && token === request) status.textContent = '추천을 불러오지 못했어요. 새로고침을 눌러 주세요.';
    }
  }
  refresh();
  return {refresh, canLeave:() => !saving, destroy:() => { ++request; container.replaceChildren(); }};
}
