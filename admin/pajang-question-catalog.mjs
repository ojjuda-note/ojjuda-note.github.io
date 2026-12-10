const slotName = {am:'오전', pm:'오후'};
const contentName = {question:'일반 질문', balance:'선택 질문'};
const isBalance = item => item?.content_kind === 'balance';
const canEdit = item => item?.deleted !== true && item?.editable !== false;
const canDelete = item => item?.deleted !== true && item?.deletable !== false;

export function mountQuestionCatalog({container, client, isCurrent}) {
  const root = document.createElement('section');
  root.className = 'pj-catalog';
  root.innerHTML = `
    <div class="pj-row"><h3>질문 목록</h3><button type="button" data-add>질문 추가</button></div>
    <section aria-label="날짜별 질문"><label>게시 일정 <input type="date" data-date></label>
      <div data-calendar></div></section>
    <form data-editor hidden><h4></h4>
      <label>질문<textarea name="prompt" maxlength="220" required rows="2"></textarea></label>
      <fieldset><legend data-choice-title>답변 예시 3개</legend>
        ${[1,2,3,4].map(n=>`<label data-choice="${n}"><span></span><input name="choice${n}" maxlength="220" required></label>`).join('')}
      </fieldset>
      <div class="pj-row" data-schedule><label>게시 날짜 (선택)<input name="day" type="date"></label>
        <label>게시 시간<select name="slot"><option value="am">오전 0시</option><option value="pm">낮 12시</option></select></label></div>
      <small data-hint></small><p data-schedule-status role="status" aria-live="polite"></p>
      <button type="button" data-schedule-retry hidden>게시 시간 다시 확인</button><p data-error role="alert"></p>
      <div class="pj-row"><button type="submit">저장</button><button type="button" data-cancel>취소</button></div>
    </form>
    <form data-search class="pj-row"><label>질문 검색<input type="search" name="search" placeholder="질문 내용"></label>
      <label>질문 종류<select name="kind"><option value="all">전체 질문</option><option value="question">일반 질문</option><option value="balance">선택 질문</option></select></label>
      <button type="submit">검색</button></form>
    <p data-status role="status" aria-live="polite"></p><button type="button" data-retry hidden>다시 불러오기</button>
    <ul data-list></ul><div class="pj-row" data-pages><button type="button" data-prev>이전</button>
      <span data-page></span><button type="button" data-next>다음</button></div>`;
  container.replaceChildren(root);
  const get = selector => root.querySelector(selector);
  const form = get('[data-editor]'), fields = form.elements;
  const status = get('[data-status]'), dayPicker = get('[data-date]');
  let alive = true, ticket = 0, scheduleTicket = 0, offset = 0, search = '', kind = 'all', editing = null, key = null;
  let schedule = null, choiceCount = 3;
  let saving = false, dirty = false;
  const active = () => alive && root.isConnected && isCurrent();
  const message = error => error?.code === '42501' ? '관리자 계정으로 다시 로그인해 주세요.'
    : ['22023','PT409'].includes(error?.code) ? error.message : '연결을 확인하고 다시 시도해 주세요.';

  function closeEditor() {
    scheduleTicket++; schedule = null;
    dirty = false; editing = null; key = null; form.reset(); form.hidden = true;
    get('[data-error]').textContent = '';
  }
  function canDiscard() {
    return !saving && (!dirty || window.confirm('작성한 내용을 저장하지 않고 닫을까요?'));
  }
  function edit(item) {
    if (!active() || !canEdit(item) || !canDiscard()) return;
    closeEditor(); editing = item; key = item ? null : crypto.randomUUID();
    const balance = isBalance(item);
    choiceCount = balance && item.samples?.length === 4 ? 4 : 3;
    form.hidden = false;
    form.querySelector('h4').textContent = balance ? '선택 질문 수정' : item ? '일반 질문 수정' : '일반 질문 추가';
    fields.prompt.value = item?.prompt || '';
    get('[data-choice-title]').textContent = (balance ? '선택지 ' : '답변 예시 ') + choiceCount + '개';
    for (let n=1;n<=4;n++) {
      const label = get('[data-choice="'+n+'"]'), field = fields['choice'+n];
      label.hidden = n>choiceCount; label.querySelector('span').textContent = (balance ? '선택지 ' : '예시 ') + n;
      field.disabled = n>choiceCount; field.required = n<=choiceCount; field.value = item?.samples?.[n-1] || '';
    }
    fields.day.value = item?.day || '';
    fields.slot.value = item?.slot || 'am';
    fields.day.disabled = balance; get('[data-schedule]').hidden = balance;
    get('[data-hint]').textContent = balance ? '정해진 순서로 출제돼요. 이미 참여한 회원이 있거나 현재 출제 중인 질문은 수정할 수 없어요.'
      : '한국 시간 기준이에요. 직접 추가한 질문은 일반 질문 시간에만 예약할 수 있어요.';
    void checkSchedule();
    fields.prompt.focus();
  }
  function updateSchedule() {
    const balance = isBalance(editing), date = fields.day.value;
    const ready = schedule?.day === date && schedule.phase === 'ready';
    const allowed = balance || !date || ready && schedule.kinds[fields.slot.value] === 'question';
    fields.slot.disabled = balance || !date || !ready;
    for (const option of fields.slot.options) {
      const windowKind = ready ? schedule.kinds[option.value] : null;
      option.disabled = !!date && !balance && (!ready || windowKind !== 'question');
      option.textContent = (option.value === 'am' ? '오전 0시' : '낮 12시')
        + (windowKind === 'balance' ? ' · 선택 질문 (예약 불가)' : windowKind === 'question' ? ' · 일반 질문' : '');
    }
    get('[data-schedule-retry]').hidden = balance || !date || schedule?.phase !== 'error';
    get('[data-schedule-status]').textContent = balance || !date ? '' : schedule?.phase === 'error'
      ? '게시 시간을 확인하지 못했어요. 다시 확인한 뒤 저장해 주세요.' : !ready
        ? '게시 가능한 시간을 확인하고 있어요.' : !allowed
          ? '선택 질문 시간에는 일반 질문을 예약할 수 없어요. 다른 시간을 선택해 주세요.'
          : slotName[fields.slot.value]+'에 일반 질문을 예약할 수 있어요.';
    form.querySelector('[type="submit"]').disabled = saving || !allowed;
    return allowed;
  }
  async function checkSchedule() {
    const run = ++scheduleTicket, date = fields.day.value;
    schedule = null;
    if (isBalance(editing) || !date || form.hidden) { updateSchedule(); return; }
    schedule = {day:date,phase:'loading'}; updateSchedule();
    try {
      const {data,error} = await client.rpc('admin_pajang_question_list_filtered',{p_search:'',p_offset:0,p_date:date,p_kind:'all'});
      if (!active() || run!==scheduleTicket || form.hidden || fields.day.value!==date) return;
      if (error) throw error;
      const kinds = Object.fromEntries((data?.calendar || []).map(w=>[w.slot,w.kind]));
      if (data?.date!==date || !['am','pm'].every(slot=>['question','balance'].includes(kinds[slot]))) throw Error('invalid_schedule');
      schedule = {day:date,phase:'ready',kinds};
    } catch(error) {
      if (!active() || run!==scheduleTicket || form.hidden || fields.day.value!==date) return;
      schedule = {day:date,phase:'error'};
    }
    updateSchedule();
  }
  function button(label, action) {
    const node = document.createElement('button');
    node.type = 'button'; node.textContent = label; node.onclick = action; return node;
  }
  function editControls(item, target, allowDelete=false) {
    const editButton = button('수정',()=>edit(item));
    editButton.disabled = !canEdit(item); editButton.dataset.edit = '';
    target.append(editButton);
    if (allowDelete) {
      const deleteButton = button('삭제',()=>remove(item));
      deleteButton.disabled = !canDelete(item); deleteButton.dataset.delete = ''; target.append(deleteButton);
    }
    const reasons = [];
    if (!canEdit(item)) reasons.push(item.edit_block_reason || (item.deleted ? '삭제된 질문이에요.' : '이미 사용 중인 질문이라 수정할 수 없어요.'));
    if (allowDelete && !canDelete(item)) reasons.push(item.delete_block_reason || (item.deleted ? '삭제된 질문이에요.' : '이 질문은 삭제할 수 없어요.'));
    for (const text of new Set(reasons)) {
      const reason = document.createElement('small'); reason.className = 'pj-lock';
      reason.textContent = text; target.append(reason);
    }
  }
  function draw(data) {
    const list = get('[data-list]'), calendar = get('[data-calendar]');
    list.replaceChildren(); calendar.replaceChildren(); dayPicker.value = data.date;
    for (const w of data.calendar) {
      const row = document.createElement('div'), caption = document.createElement('span');
      row.className = 'pj-row'; caption.textContent = slotName[w.slot]+' · '+(contentName[w.kind] || '일반 질문')+' · '+(w.prompt || '게시된 질문이 없어요.');
      row.append(caption);
      if (w.item) editControls(w.item,row,true);
      calendar.append(row);
    }
    for (const item of data.items) {
      const row = document.createElement('li'), title = document.createElement('strong');
      const detail = document.createElement('small'), actions = document.createElement('div');
      row.dataset.contentKind = isBalance(item) ? 'balance' : 'question';
      title.textContent = item.prompt;
      detail.textContent = [contentName[row.dataset.contentKind],item.kind,item.day ? item.day+' '+slotName[item.slot] :
        item.kind==='직접 추가' ? '날짜 미지정' : item.kind==='이전 질문' ? '' : '자동 출제'].filter(Boolean).join(' · ');
      actions.className = 'pj-row'; editControls(item,actions,true);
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
      const {data,error} = await client.rpc('admin_pajang_question_list_filtered',{p_search:search,p_offset:offset,p_date:dayPicker.value || null,p_kind:kind});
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
    if (!active() || saving || (action==='delete' ? !canDelete(item) : !canEdit(item))
      || isBalance(item) && !['edit','delete'].includes(action)) return;
    saving = true; root.inert = true;
    const errorBox = action==='delete' ? status : get('[data-error]');
    errorBox.textContent = '';
    try {
      const {error} = isBalance(item) ? action==='delete' ? await client.rpc('admin_pajang_balance_question_delete',{
        p_index:item.balanceIndex,p_revision:item.revision
      }) : await client.rpc('admin_pajang_balance_question_write',{
        p_index:item.balanceIndex,p_revision:item.revision,p_prompt:values.p_prompt,p_samples:values.p_samples
      }) : await client.rpc('admin_pajang_question_write',{
        p_action:action,p_id:item?.id ?? null,p_revision:item?.revision ?? null,
        p_prompt:null,p_samples:null,p_day:null,p_slot:null,p_key:null,...values
      });
      if (!active()) return;
      if (error) throw error;
      closeEditor();
      if (action==='add') {
        offset=0; search=''; get('[data-search]').elements.search.value='';
        if (kind==='balance') {kind='question';get('[data-search]').elements.kind.value=kind;}
      }
      if (values.p_day) dayPicker.value=values.p_day;
      await refresh(action==='delete' ? '질문을 삭제했어요.' : '질문을 저장했어요.');
    } catch(error) { if (active()) errorBox.textContent = message(error); }
    finally { saving=false; root.inert=false; if (active()) updateSchedule(); }
  }
  function remove(item) {
    if (!active() || !canDelete(item) || !canDiscard()) return;
    const effect = isBalance(item) ? '목록에서 삭제하고 내일부터 출제에서 제외해요. 기존 질문과 답변 기록은 보존돼요.'
      : '이미 게시된 회차와 기존 답변은 보존돼요.';
    if (!window.confirm('이 질문을 삭제할까요?\n'+item.prompt+'\n'+effect)) return;
    void write('delete',item);
  }
  get('[data-add]').onclick = () => edit(null);
  get('[data-cancel]').onclick = () => { if (canDiscard()) closeEditor(); };
  form.oninput = () => { dirty=true; };
  fields.day.onchange = () => { dirty=true; void checkSchedule(); };
  fields.slot.onchange = () => { dirty=true; updateSchedule(); };
  get('[data-schedule-retry]').onclick = () => void checkSchedule();
  form.onsubmit = event => {
    event.preventDefault();
    if (!active() || saving || form.hidden || !updateSchedule()) return;
    const samples = Array.from({length:choiceCount},(_,n)=>fields['choice'+(n+1)].value.trim());
    if (!fields.prompt.value.trim() || samples.some(s=>!s) || new Set(samples).size!==choiceCount) {
      get('[data-error]').textContent='질문과 서로 다른 '+(isBalance(editing)?'선택지 ':'답변 예시 ')+choiceCount+'개를 입력해 주세요.'; return;
    }
    void write(editing?'edit':'add',editing,{p_prompt:fields.prompt.value.trim(),p_samples:samples,
      p_day:fields.day.value||null,p_slot:fields.day.value?fields.slot.value:null,p_key:key});
  };
  get('[data-search]').onsubmit = event => {
    event.preventDefault(); search=event.currentTarget.elements.search.value.trim();
    kind=event.currentTarget.elements.kind.value; offset=0; void refresh();
  };
  dayPicker.onchange = () => void refresh();
  get('[data-prev]').onclick = () => { offset=Math.max(0,offset-30); void refresh(); };
  get('[data-next]').onclick = () => { offset+=30; void refresh(); };
  get('[data-retry]').onclick = () => void refresh();
  void refresh();
  return {refresh:()=>refresh(),hasDraft:()=>dirty,canLeave:()=>!saving,destroy(){alive=false;ticket++;scheduleTicket++;root.remove();}};
}
