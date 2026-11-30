const slotName = {am:'오전', pm:'오후'};

export function mountQuestionCatalog({container, client, isCurrent}) {
  const root = document.createElement('section');
  root.className = 'pj-catalog';
  root.innerHTML = `
    <div class="pj-row"><h3>질문 목록</h3><button type="button" data-add>질문 추가</button></div>
    <section aria-label="날짜별 질문"><label>게시 일정 <input type="date" data-date></label>
      <div data-calendar></div></section>
    <form data-editor hidden><h4></h4>
      <label>질문<textarea name="prompt" maxlength="220" required rows="2"></textarea></label>
      <fieldset><legend>객관식 보기</legend>
        ${[1,2,3].map(n=>`<label>보기 ${n}<input name="choice${n}" maxlength="220" required></label>`).join('')}
      </fieldset>
      <div class="pj-row"><label>게시 날짜 (선택)<input name="day" type="date"></label>
        <label>게시 시간<select name="slot"><option value="am">오전 0시</option><option value="pm">낮 12시</option></select></label></div>
      <small data-hint></small><p data-error role="alert"></p>
      <div class="pj-row"><button type="submit">저장</button><button type="button" data-cancel>취소</button></div>
    </form>
    <form data-search class="pj-row"><label>질문 검색<input type="search" name="search" placeholder="질문 내용"></label>
      <button type="submit">검색</button></form>
    <p data-status role="status" aria-live="polite"></p><button type="button" data-retry hidden>다시 불러오기</button>
    <ul data-list></ul><div class="pj-row" data-pages><button type="button" data-prev>이전</button>
      <span data-page></span><button type="button" data-next>다음</button></div>`;
  container.replaceChildren(root);
  const get = selector => root.querySelector(selector);
  const form = get('[data-editor]'), fields = form.elements;
  const status = get('[data-status]'), dayPicker = get('[data-date]');
  let alive = true, ticket = 0, offset = 0, search = '', editing = null, key = null;
  let saving = false, dirty = false;
  const active = () => alive && root.isConnected && isCurrent();
  const message = error => error?.code === '42501' ? '관리자 계정으로 다시 로그인해 주세요.'
    : ['22023','PT409'].includes(error?.code) ? error.message : '연결을 확인하고 다시 시도해 주세요.';

  function closeEditor() {
    dirty = false; editing = null; key = null; form.reset(); form.hidden = true;
    get('[data-error]').textContent = '';
  }
  function canDiscard() {
    return !saving && (!dirty || window.confirm('작성한 내용을 저장하지 않고 닫을까요?'));
  }
  function edit(item) {
    if (!active() || !canDiscard()) return;
    closeEditor(); editing = item; key = item ? null : crypto.randomUUID();
    form.hidden = false;
    form.querySelector('h4').textContent = item ? '질문 수정' : '질문 추가';
    fields.prompt.value = item?.prompt || '';
    for (let i=0;i<3;i++) fields['choice'+(i+1)].value = item?.samples[i] || '';
    fields.day.value = item?.day || '';
    fields.slot.value = item?.slot || 'am';
    fields.slot.disabled = !fields.day.value;
    get('[data-hint]').textContent = '한국 시간 기준이에요. 직접 추가한 질문은 날짜를 지정하면 게시돼요.';
    fields.prompt.focus();
  }
  function button(label, action) {
    const node = document.createElement('button');
    node.type = 'button'; node.textContent = label; node.onclick = action; return node;
  }
  function draw(data) {
    const list = get('[data-list]'), calendar = get('[data-calendar]');
    list.replaceChildren(); calendar.replaceChildren(); dayPicker.value = data.date;
    for (const w of data.calendar) {
      const row = document.createElement('div'), caption = document.createElement('span');
      row.className = 'pj-row'; caption.textContent = slotName[w.slot]+' · '+(w.prompt || '게시된 질문이 없어요.');
      row.append(caption);
      if (w.item) row.append(button('수정', () => edit(w.item)));
      calendar.append(row);
    }
    for (const item of data.items) {
      const row = document.createElement('li'), title = document.createElement('strong');
      const detail = document.createElement('small'), actions = document.createElement('div');
      title.textContent = item.prompt;
      detail.textContent = [item.kind,item.day ? item.day+' '+slotName[item.slot] :
        item.kind==='직접 추가' ? '날짜 미지정' : item.kind==='이전 질문' ? '' : '자동 출제'].filter(Boolean).join(' · ');
      actions.className = 'pj-row'; actions.append(button('수정',()=>edit(item)),button('삭제',()=>remove(item)));
      row.append(detail,title,actions); list.append(row);
    }
    status.textContent = data.total ? '총 '+data.total.toLocaleString('ko-KR')+'개' : '일치하는 질문이 없어요.';
    get('[data-pages]').hidden = data.total<=30;
    get('[data-page]').textContent = (1+Math.floor(offset/30))+' / '+Math.ceil(data.total/30);
    get('[data-prev]').disabled = offset===0; get('[data-next]').disabled = offset+30>=data.total;
  }
  async function refresh(notice='') {
    if (!active()) return;
    const run = ++ticket;
    status.textContent = '질문을 불러오는 중이에요.'; get('[data-retry]').hidden = true;
    try {
      const {data,error} = await client.rpc('admin_pajang_question_list',{p_search:search,p_offset:offset,p_date:dayPicker.value || null});
      if (!active() || run!==ticket) return;
      if (error) throw error;
      if (!data.items.length && offset>0) { offset=Math.max(0,Math.floor((data.total-1)/30)*30); return refresh(notice); }
      draw(data);
      if (notice) status.textContent = notice+' '+status.textContent;
    } catch(error) {
      if (!active() || run!==ticket) return;
      get('[data-calendar]').replaceChildren(); get('[data-list]').replaceChildren(); get('[data-pages]').hidden = true;
      status.textContent = message(error); get('[data-retry]').hidden = false;
    }
  }
  async function write(action,item,values={}) {
    if (!active() || saving) return;
    saving = true; root.inert = true;
    const errorBox = action==='delete' ? status : get('[data-error]');
    errorBox.textContent = '';
    try {
      const {error} = await client.rpc('admin_pajang_question_write',{
        p_action:action,p_id:item?.id ?? null,p_revision:item?.revision ?? null,
        p_prompt:null,p_samples:null,p_day:null,p_slot:null,p_key:null,...values
      });
      if (!active()) return;
      if (error) throw error;
      closeEditor();
      if (action==='add') { offset=0; search=''; get('[data-search]').elements.search.value=''; }
      if (values.p_day) dayPicker.value=values.p_day;
      await refresh(action==='delete' ? '질문을 삭제했어요.' : '질문을 저장했어요.');
    } catch(error) { if (active()) errorBox.textContent = message(error); }
    finally { saving=false; root.inert=false; }
  }
  function remove(item) {
    if (!active() || !canDiscard() || !window.confirm('이 질문을 삭제할까요?\n'+item.prompt+'\n이미 게시된 회차와 기존 답변은 보존돼요.')) return;
    void write('delete',item);
  }
  get('[data-add]').onclick = () => edit(null);
  get('[data-cancel]').onclick = () => { if (canDiscard()) closeEditor(); };
  form.oninput = () => { dirty=true; fields.slot.disabled=!fields.day.value; };
  fields.day.onchange = () => { fields.slot.disabled=!fields.day.value; dirty=true; };
  form.onsubmit = event => {
    event.preventDefault();
    const samples = [1,2,3].map(n=>fields['choice'+n].value.trim());
    if (!fields.prompt.value.trim() || samples.some(s=>!s) || new Set(samples).size!==3) {
      get('[data-error]').textContent='질문과 서로 다른 보기 3개를 입력해 주세요.'; return;
    }
    void write(editing?'edit':'add',editing,{p_prompt:fields.prompt.value.trim(),p_samples:samples,
      p_day:fields.day.value||null,p_slot:fields.day.value?fields.slot.value:null,p_key:key});
  };
  get('[data-search]').onsubmit = event => {
    event.preventDefault(); search=event.currentTarget.elements.search.value.trim(); offset=0; void refresh();
  };
  dayPicker.onchange = () => void refresh();
  get('[data-prev]').onclick = () => { offset=Math.max(0,offset-30); void refresh(); };
  get('[data-next]').onclick = () => { offset+=30; void refresh(); };
  get('[data-retry]').onclick = () => void refresh();
  void refresh();
  return {refresh:()=>refresh(),hasDraft:()=>dirty,canLeave:()=>!saving,destroy(){alive=false;root.remove();}};
}
