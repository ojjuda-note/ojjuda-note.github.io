// Health records live only in this selected-space view and never in notebook or browser storage.
(() => {
  let snapshot=null, snapshotContext=null, loadedAt=0, epoch=0, revision=0;
  let loading=null, writing=null, selectedTab='mine', sheetScope=null, sheetView=null;
  const labels={period:'생리 기록',period_expected:'생리 예상',ovulation_expected:'배란 예상',intimacy:'잠자리'};
  const estimateNote='예상일은 실제와 다를 수 있어요. 피임 판단에는 사용하지 마세요.';
  const dateText=value=>String(value||'').replaceAll('-','.');
  const ownSheet=()=>body.querySelector('#dooriCycleSheet');
  const scope=()=>dooriCycleCurrentContext();
  const matches=context=>!!context && dooriCycleContextMatches(context) && !document.hidden;
  const validDate=value=>dooriCycleDay(value)!==null;
  const note=()=>'<p class="doori-cycle-estimate-note">'+estimateNote+'</p>';
  function action(name,label,id='',cls='secondary') {
    return '<button type="button" class="'+cls+'" data-action="'+name+'"'+(id?' data-id="'+esc(id)+'"':'')+'>'+label+'</button>';
  }
  function status(message) {
    const element=body.querySelector('#dooriCycleStatus');
    if(element)element.textContent=message;
  }
  function removeCalendarMarks() {
    for(const element of page.querySelectorAll('[data-cycle-label]')) {
      element.setAttribute('aria-label',element.dataset.cycleLabel);
      delete element.dataset.cycleLabel;
      element.classList.remove('doori-cycle-day');
    }
    for(const element of page.querySelectorAll('.doori-cycle-health'))element.remove();
    page.querySelector('.calendar')?.classList.remove('doori-cycle-calendar');
  }
  function purge() {
    epoch++;revision++;
    snapshot=null;snapshotContext=null;loadedAt=0;loading=null;writing=null;selectedTab='mine';
    removeCalendarMarks();
    if(ownSheet())close();
    sheetScope=null;sheetView=null;
  }
  function syncScope() {
    if((snapshotContext && !dooriCycleContextMatches(snapshotContext)) || (sheetScope && !dooriCycleContextMatches(sheetScope)))purge();
    return scope();
  }
  function normalize(value,context) {
    if(!value || value.pair_id!==context.pairId || !value.mine || !value.partner)throw Error('이 공간의 기록을 다시 불러와 주세요.');
    function person(source,isMine) {
      const sharing={periods:source.sharing?.periods===true,intimacy:source.sharing?.intimacy===true,rev:Number(source.sharing?.rev)||0};
      const settings=source.settings?{cycle_days:Number(source.settings.cycle_days),period_days:Number(source.settings.period_days),prediction_enabled:source.settings.prediction_enabled===true,rev:Number(source.settings.rev)||0}:null;
      const periods=(Array.isArray(source.periods)?source.periods:[]).filter(item=>validDate(item?.start)&&(!item.end||validDate(item.end)&&item.end>=item.start)&&(!isMine||typeof item.id==='string')).map(item=>({...(isMine?{id:item.id,rev:Number(item.rev)||0}:{}),start:item.start,end:item.end||null})).sort((a,b)=>b.start.localeCompare(a.start));
      const intimacy=(Array.isArray(source.intimacy)?source.intimacy:[]).filter(item=>validDate(item?.date)&&(!isMine||typeof item.id==='string')).map(item=>({...(isMine?{id:item.id,rev:Number(item.rev)||0}:{}),date:item.date})).sort((a,b)=>b.date.localeCompare(a.date));
      return {settings:isMine||sharing.periods?settings:null,periods:isMine||sharing.periods?periods:[],intimacy:isMine||sharing.intimacy?intimacy:[],sharing};
    }
    return {pair_id:value.pair_id,mine:person(value.mine,true),partner:{...person(value.partner,false),id:value.partner.id,name:String(value.partner.name||remote.pair?.partner.name||'상대')}};
  }
  function acceptSnapshot(result,context) {
    const next=normalize(result,context),previous=snapshot;
    snapshot=next;snapshotContext=context;loadedAt=Date.now();
    // Shared permissions and partner data may change while a tab or history control has focus.
    // Replace only the read-only person content, keeping the tab controls and editable forms intact.
    if(selectedTab!=='partner' || sheetView!=='overview' || !matches(sheetScope) || !ownSheet() ||
        JSON.stringify(previous?.partner)===JSON.stringify(next.partner))return;
    const region=body.querySelector('#dooriCyclePersonData');
    if(!region)return;
    const focused=document.activeElement,restore=region.contains(focused);
    const focusedAction=focused?.dataset?.action,focusedId=focused?.dataset?.id;
    region.innerHTML=personMarkup(next.partner,false);
    const tab=body.querySelector('[data-action="cycleTab"][data-id="partner"]');
    if(tab)tab.textContent=next.partner.name+'님의 공유 기록';
    if(restore) {
      const equivalent=focusedAction?Array.from(region.querySelectorAll('[data-action]')).find(element=>element.dataset.action===focusedAction && element.dataset.id===focusedId):null;
      (equivalent||tab||body.querySelector('#sheetTitle'))?.focus({preventScroll:true});
    }
  }
  function forecast(person) { return dooriCycleForecast(person?.settings,person?.periods,dooriCycleToday()); }
  function estimateSummary(person,name) {
    const result=forecast(person);
    if(result.reason)return '';
    return '<span>'+esc(name)+' · 생리 '+esc(dateText(result.next_period_start))+' 예상'+(result.overdue?' (예상일 지남)':'')+'<br>배란 '+esc(dateText(result.ovulation_date))+' 전후 예상</span>';
  }
  function paintEntry() {
    const entry=page.querySelector('#dooriCycleEntry');
    if(!entry)return;
    entry.querySelector('.doori-cycle-health')?.remove();
    if(!snapshot || !matches(snapshotContext))return;
    const lines=[estimateSummary(snapshot.mine,'나'),snapshot.partner.sharing.periods?estimateSummary(snapshot.partner,snapshot.partner.name):''].filter(Boolean);
    if(lines.length)entry.querySelector('.doori-cycle-entry-copy').insertAdjacentHTML('beforeend','<small class="doori-cycle-health doori-cycle-entry-summary">'+lines.join('')+'<span class="doori-cycle-entry-note">'+estimateNote+'</span></small>');
  }
  function marksForMonth(month) {
    if(!snapshot || !matches(snapshotContext))return [];
    return [{name:'나',person:snapshot.mine},{name:snapshot.partner.name,person:snapshot.partner}].flatMap(({name,person})=>dooriCycleCalendarMarks(person,month,dooriCycleToday()).filter(mark=>Object.hasOwn(labels,mark.kind)).map(mark=>({...mark,name})));
  }
  function paintCalendar() {
    removeCalendarMarks();
    if(current!=='calendar' || !snapshot || !matches(snapshotContext)) {paintEntry();return;}
    const calendar=page.querySelector('.calendar');
    if(!calendar)return;
    const month=key(new Date(calDate.getFullYear(),calDate.getMonth(),1)).slice(0,7), marks=marksForMonth(month);
    if(!marks.length) {paintEntry();return;}
    calendar.classList.add('doori-cycle-calendar');
    for(const day of calendar.querySelectorAll('[data-action="selectDay"]')) {
      const rows=marks.filter(mark=>mark.date===day.dataset.id);
      if(!rows.length)continue;
      day.dataset.cycleLabel=day.getAttribute('aria-label')||day.dataset.id;
      day.setAttribute('aria-label',day.dataset.cycleLabel+', '+rows.map(mark=>mark.name+' '+labels[mark.kind]).join(', '));
      day.classList.add('doori-cycle-day');
      const kinds=[...new Set(rows.map(mark=>mark.kind))];
      day.insertAdjacentHTML('beforeend','<span class="doori-cycle-health doori-cycle-marks" aria-hidden="true">'+kinds.map(kind=>'<i class="doori-cycle-mark" data-kind="'+kind+'"></i>').join('')+'</span>');
    }
    calendar.insertAdjacentHTML('afterend','<div class="doori-cycle-health doori-cycle-legend" aria-label="생리·잠자리 표시 설명">'+Object.entries(labels).map(([kind,label])=>'<span><i class="doori-cycle-mark" data-kind="'+kind+'" aria-hidden="true"></i>'+label+'</span>').join('')+'</div>');
    const chosen=marks.filter(mark=>mark.date===selected);
    if(chosen.length)calendar.parentElement.insertAdjacentHTML('afterend','<section class="paper doori-cycle-health doori-cycle-selected"><h3>'+esc(dateText(selected))+'</h3><ul>'+chosen.map(mark=>'<li><i class="doori-cycle-mark" data-kind="'+mark.kind+'" aria-hidden="true"></i>'+esc(mark.name+' · '+labels[mark.kind])+'</li>').join('')+'</ul></section>');
    if(marks.some(mark=>mark.kind.endsWith('_expected')))calendar.parentElement.insertAdjacentHTML('beforeend','<div class="doori-cycle-health">'+note()+'</div>');
    paintEntry();
  }
  function paintPage() {
    if(current==='calendar')paintCalendar();else paintEntry();
  }
  async function load(force=false) {
    const context=syncScope();
    if(!context || document.hidden)return null;
    if(snapshot && matches(snapshotContext) && (!force && Date.now()-loadedAt<30000 || writing))return snapshot;
    if(loading && matches(loading.context))return loading.promise;
    const request={context,epoch,revision,promise:null};
    loading=request;
    request.promise=(async()=>{
      const result=await dooriCycleRequest('state');
      if(request.epoch!==epoch || request.revision!==revision || !matches(context))return null;
      acceptSnapshot(result,context);
      paintPage();
      return snapshot;
    })();
    try {
      return await request.promise;
    } catch(error) {
      if(request.epoch===epoch && request.revision===revision && dooriCycleContextMatches(context) && [401,403].includes(error.status)) {
        const hadSheet=!!ownSheet();
        purge();
        if(hadSheet && matches(context))openView('생리·잠자리 기록','<p>'+esc(error.message||'기록을 확인할 권한이 없어요. 다시 연결해 주세요.')+'</p>'+action('cycleRefresh','다시 불러오기'),'error');
      }
      throw error;
    } finally {
      if(loading===request)loading=null;
    }
  }
  function openView(title,html,view) {
    sheetScope=scope();sheetView=view;
    openSheet(title,'<div id="dooriCycleSheet" data-cycle-view="'+view+'">'+html+'<p id="dooriCycleStatus" role="status"></p></div>');
    if(view==='overview'||view==='loading') {
      const heading=body.querySelector('#sheetTitle');heading.tabIndex=-1;heading.focus({preventScroll:true});body.scrollTop=0;
    }
    return ownSheet();
  }
  function connectedGate() {
    if(syncScope())return true;
    if(!canDismissSheet())return false;
    openSheet('생리·잠자리 기록','<p>공간을 연결한 뒤 기록할 수 있어요.</p>'+action('newSpace','함께 쓸 공간에 초대','','pink'));
    return false;
  }
  function estimateCard(person,editable) {
    const result=forecast(person);
    let copy='';
    if(result.reason)copy='<p class="doori-cycle-muted">'+(result.reason==='disabled'?'예상일 표시 꺼짐':result.reason==='no_records'?'생리 시작일을 기록하면 예상일을 볼 수 있어요.':'주기 설정을 확인해 주세요.')+'</p>';
    else copy='<div class="doori-cycle-estimates"><div><span>다음 생리 예상</span><strong>'+esc(dateText(result.next_period_start))+'</strong><small>~ '+esc(dateText(result.next_period_end))+'</small></div><div><span>배란 예상</span><strong>'+esc(dateText(result.ovulation_date))+' 전후</strong><small>'+esc(dateText(result.ovulation_from))+' ~ '+esc(dateText(result.ovulation_to))+'</small></div></div>'+(result.overdue?'<p class="doori-cycle-overdue">예상일이 지났어요. 실제 시작일을 기록해 주세요.</p>':'')+note();
    return '<section class="doori-cycle-section"><div class="doori-cycle-section-heading"><h3>주기·예상일</h3>'+(editable?action('cycleSettings','주기 설정'):'')+'</div>'+copy+'</section>';
  }
  function recordRows(records,kind,editable) {
    if(!records.length)return '<p class="doori-cycle-muted">아직 기록이 없어요.</p>';
    const isPeriod=kind==='period';
    const row=item=>'<div class="doori-cycle-record"><div><strong>'+esc(dateText(isPeriod?item.start:item.date))+'</strong>'+(isPeriod?'<small>'+(item.end?'~ '+esc(dateText(item.end)):'종료일 미기록')+'</small>':'')+'</div>'+(editable?'<div class="doori-cycle-record-actions">'+action(isPeriod?'cycleEditPeriod':'cycleEditIntimacy','수정',item.id)+action(isPeriod?'cycleDeletePeriod':'cycleDeleteIntimacy','삭제',item.id,'remove')+'</div>':'')+'</div>';
    return records.slice(0,5).map(row).join('')+(records.length>5?'<details class="doori-cycle-history"><summary>이전 기록 '+(records.length-5)+'개</summary>'+records.slice(5).map(row).join('')+'</details>':'');
  }
  function personMarkup(person,mine) {
    let html='';
    const editable=mine&&!dooriArchiveOpen();
    if(mine || person.sharing.periods)html+=estimateCard(person,editable)+'<section class="doori-cycle-section"><div class="doori-cycle-section-heading"><h3>'+(mine?'내 생리 기록':'공유받은 생리 기록')+'</h3>'+(editable?action('cycleAddPeriod','＋ 기록'):'')+'</div>'+recordRows(person.periods,'period',editable)+'</section>';
    else html+='<section class="doori-cycle-section"><h3>생리 기록</h3><p class="doori-cycle-muted">상대가 이 공간에 공유하지 않았어요.</p></section>';
    if(mine || person.sharing.intimacy)html+='<section class="doori-cycle-section"><div class="doori-cycle-section-heading"><h3>'+(mine?'내 잠자리 날짜':'공유받은 잠자리 날짜')+'</h3>'+(editable?action('cycleAddIntimacy','＋ 기록'):'')+'</div>'+recordRows(person.intimacy,'intimacy',editable)+'</section>';
    else html+='<section class="doori-cycle-section"><h3>잠자리 날짜</h3><p class="doori-cycle-muted">상대가 이 공간에 공유하지 않았어요.</p></section>';
    return html;
  }
  function overview() {
    if(!snapshot || !matches(snapshotContext))return;
    const person=selectedTab==='partner'?snapshot.partner:snapshot.mine, mine=selectedTab==='mine';
    const partnerName=snapshot.partner.name;
    let html='<div class="tabs doori-cycle-tabs">'+[['mine','내 기록'],['partner',partnerName+'님의 공유 기록']].map(([id,label])=>'<button type="button" class="tab '+(selectedTab===id?'on':'')+'" data-action="cycleTab" data-id="'+id+'" aria-pressed="'+(selectedTab===id)+'">'+esc(label)+'</button>').join('')+'</div>';
    html+='<div id="dooriCyclePersonData">'+personMarkup(person,mine)+'</div>';
    if(mine&&!dooriArchiveOpen())html+='<section class="doori-cycle-section"><h3>'+esc(partnerName)+'님에게 공유</h3><form id="dooriCycleSharingForm"><label class="doori-cycle-toggle"><span>생리 기록·예상일 공유</span><input type="checkbox" name="periods" '+(person.sharing.periods?'checked':'')+'></label><label class="doori-cycle-toggle"><span>잠자리 날짜 공유</span><input type="checkbox" name="intimacy" '+(person.sharing.intimacy?'checked':'')+'></label><p class="privacy">공유 설정은 이 공간에만 적용돼요.</p><button class="secondary doori-cycle-save-sharing" type="submit">공유 설정 저장</button></form></section>';
    html+='<div class="doori-cycle-bottom">'+action('cycleRefresh','새로 불러오기')+'</div>';
    const panel=openView('생리·잠자리 기록',html,'overview');
    const form=panel.querySelector('#dooriCycleSharingForm');
    if(form) {
      const context=scope(),rev=person.sharing.rev;
      form.onsubmit=event=>{
        event.preventDefault();
        return mutate('sharing',{rev,periods:form.elements.periods.checked,intimacy:form.elements.intimacy.checked},context,form,'공유 설정을 저장했어요.');
      };
    }
  }
  async function openRecords(force=true) {
    if(!connectedGate() || !canDismissSheet())return;
    if(writing)return status('현재 저장을 마친 뒤 다시 눌러 주세요.');
    const context=scope(),panel=openView('생리·잠자리 기록','<p>기록을 불러오고 있어요.</p>','loading');
    try {
      const result=await load(force);
      if(!result || !matches(context) || !panel.isConnected)return;
      overview();
    } catch(error) {
      if(matches(context) && panel.isConnected) {
        panel.innerHTML='<p>'+esc(error.message||'기록을 불러오지 못했어요.')+'</p>'+action('cycleRefresh','다시 불러오기')+'<p id="dooriCycleStatus" role="status"></p>';
      }
    }
  }
  async function mutate(actionName,payload,context,form,message) {
    if(!matches(context) || !form?.isConnected)return false;
    if(writing)return false;
    const operation={context,epoch};writing=operation;revision++;
    const submit=form.querySelector('[type="submit"]');
    if(submit)submit.disabled=true;
    try {
      const result=await dooriCycleRequest(actionName,payload);
      if(writing!==operation || operation.epoch!==epoch || !matches(context))return false;
      acceptSnapshot(result,context);
      paintPage();
      if(form.isConnected && ownSheet()) {selectedTab='mine';overview();status(message);}
      return true;
    } catch(error) {
      if(writing===operation && matches(context) && form.isConnected)status(error.message||'저장하지 못했어요. 다시 시도해 주세요.');
      return false;
    } finally {
      if(writing===operation)writing=null;
      if(form.isConnected && submit)submit.disabled=false;
    }
  }
  function recordForm(kind,id) {
    if(!connectedGate() || !snapshot || !matches(snapshotContext) || !canDismissSheet() || writing)return;
    const isPeriod=kind==='period',records=isPeriod?snapshot.mine.periods:snapshot.mine.intimacy;
    const record=id?records.find(item=>item.id===id):null;
    if(id&&!record)return status('기록을 다시 불러와 주세요.');
    const context=scope(),recordId=record?.id||crypto.randomUUID(),rev=record?.rev||0;
    const formId=isPeriod?'dooriCyclePeriodForm':'dooriCycleIntimacyForm';
    const initialDate=current==='calendar' && selected && validDate(selected) && selected<=dooriCycleToday()?selected:dooriCycleToday();
    const fields=isPeriod?'<label for="cycleStart">시작일</label><input id="cycleStart" type="date" name="start" required max="'+dooriCycleToday()+'" value="'+esc(record?.start||initialDate)+'"><label for="cycleEnd">종료일 (선택)</label><input id="cycleEnd" type="date" name="end" max="'+dooriCycleToday()+'" value="'+esc(record?.end||'')+'">':'<label for="cycleDate">날짜</label><input id="cycleDate" type="date" name="date" required max="'+dooriCycleToday()+'" value="'+esc(record?.date||initialDate)+'">';
    const panel=openView((isPeriod?'생리 기록':'잠자리 날짜')+(id?' 수정':' 추가'),'<p class="doori-cycle-context">'+(isPeriod?'내 생리 기록은 내 계정에서 관리해요.':esc(snapshot.partner.name)+'님과의 공간에만 기록해요.')+'</p><form id="'+formId+'">'+fields+'<button class="pink" type="submit">저장하기</button></form><div class="doori-cycle-bottom">'+action('cycleRecords','기록 목록으로')+'</div>',kind);
    const form=panel.querySelector('#'+formId);
    form.onsubmit=event=>{
      event.preventDefault();
      if(!matches(context) || !form.isConnected)return;
      const values=Object.fromEntries(new FormData(form));
      const start=isPeriod?values.start:values.date,end=isPeriod?(values.end||null):null;
      if(!validDate(start)||start>dooriCycleToday()||end&&(!validDate(end)||end>dooriCycleToday()||end<start))return status('오늘까지의 날짜를 입력하고 시작일과 종료일 순서를 확인해 주세요.');
      return mutate(isPeriod?'period_save':'intimacy_save',{id:recordId,rev,...(isPeriod?{start,end}:{date:start})},context,form,'기록을 저장했어요.');
    };
  }
  function settingsForm() {
    if(!connectedGate() || !snapshot || !matches(snapshotContext) || !canDismissSheet() || writing)return;
    const settings=snapshot.mine.settings||{cycle_days:28,period_days:5,prediction_enabled:false,rev:0},context=scope();
    const panel=openView('주기·예상일 설정','<form id="dooriCycleSettingsForm"><label for="cycleDays">평균 생리 주기 (일)</label><input id="cycleDays" type="number" name="cycle_days" min="15" max="90" step="1" required value="'+settings.cycle_days+'"><label for="periodDays">평균 생리 기간 (일)</label><input id="periodDays" type="number" name="period_days" min="1" max="30" step="1" required value="'+settings.period_days+'"><label class="doori-cycle-toggle"><span>예상일 표시</span><input type="checkbox" name="prediction_enabled" '+(settings.prediction_enabled?'checked':'')+'></label><p class="privacy">주기가 불규칙하거나 예상일이 필요하지 않으면 꺼 두세요.</p>'+note()+'<button class="pink" type="submit">저장하기</button></form><div class="doori-cycle-bottom">'+action('cycleRecords','기록 목록으로')+'</div>','settings');
    const form=panel.querySelector('#dooriCycleSettingsForm');
    form.onsubmit=event=>{
      event.preventDefault();
      if(!matches(context)||!form.isConnected)return;
      const cycle=Number(form.elements.cycle_days.value),period=Number(form.elements.period_days.value);
      if(!Number.isInteger(cycle)||cycle<15||cycle>90||!Number.isInteger(period)||period<1||period>30)return status('생리 주기는 15~90일, 생리 기간은 1~30일로 입력해 주세요.');
      return mutate('settings',{rev:settings.rev,cycle_days:cycle,period_days:period,prediction_enabled:form.elements.prediction_enabled.checked},context,form,'주기 설정을 저장했어요.');
    };
  }
  async function deleteRecord(kind,id) {
    if(!connectedGate() || !snapshot || !matches(snapshotContext) || !canDismissSheet() || writing)return;
    const record=(kind==='period'?snapshot.mine.periods:snapshot.mine.intimacy).find(item=>item.id===id);
    if(!record)return;
    if(!confirm(dateText(record.start||record.date)+' '+(kind==='period'?'생리 기록':'잠자리 날짜')+'를 삭제할까요?'))return;
    const panel=ownSheet();if(!panel)return;
    return mutate(kind==='period'?'period_delete':'intimacy_delete',{id:record.id,rev:record.rev},scope(),panel,'기록을 삭제했어요.');
  }
  function entryMarkup() {
    return '<button type="button" id="dooriCycleEntry" class="doori-cycle-entry" data-action="cycleRecords"><span class="doori-cycle-entry-icon" aria-hidden="true">'+icon('calendar')+'</span><span class="doori-cycle-entry-copy"><strong>생리·잠자리 기록</strong></span><span class="doori-cycle-chevron" aria-hidden="true">›</span></button>';
  }
  function attachEntry() {
    syncScope();
    page.insertAdjacentHTML('afterbegin',entryMarkup());
    paintPage();
    if(scope()&&!document.hidden)void load(false).catch(()=>{});
  }
  function refreshIdleOverview() {
    const focused=document.activeElement;
    const interacting=focused && body.contains(focused) && focused.matches('button,input,select,textarea,a,summary');
    if(ownSheet() && sheetView==='overview' && matches(sheetScope) && !hasUnsavedSheetChanges() && !interacting)overview();
  }
  const albumBase=renderAlbum;
  renderAlbum=function(){syncScope();albumBase();attachEntry();};
  const calendarBase=renderCalendar;
  renderCalendar=function(){syncScope();calendarBase();attachEntry();};
  const renderBase=render;
  render=function(){syncScope();renderBase();};
  const applyBase=apply;
  apply=function(value){syncScope();applyBase(value);syncScope();};
  const resetBase=dooriResetSpaceView;
  dooriResetSpaceView=function(){purge();return resetBase();};
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)purge();
    else if(scope()&&['album','calendar'].includes(current))void load(true).then(refreshIdleOverview).catch(()=>{});
  });
  window.addEventListener('pagehide',purge);
  window.addEventListener('pageshow',()=>{
    syncScope();if(!document.hidden&&scope()&&['album','calendar'].includes(current))void load(true).then(refreshIdleOverview).catch(()=>{});
  });
  window.addEventListener('storage',syncScope);
  setInterval(()=>{
    if(document.hidden||writing||!scope()||!(['album','calendar'].includes(current)||ownSheet()))return;
    void load(true).then(refreshIdleOverview).catch(()=>{});
  },30000);
  actions.cycleRecords=()=>openRecords(true);
  actions.cycleRefresh=()=>openRecords(true);
  actions.cycleTab=tab=>{syncScope();if(!snapshot||!matches(snapshotContext)||!['mine','partner'].includes(tab)||writing||!canDismissSheet())return;selectedTab=tab;overview();};
  actions.cycleAddPeriod=()=>recordForm('period');actions.cycleEditPeriod=id=>recordForm('period',id);actions.cycleDeletePeriod=id=>deleteRecord('period',id);
  actions.cycleAddIntimacy=()=>recordForm('intimacy');actions.cycleEditIntimacy=id=>recordForm('intimacy',id);actions.cycleDeleteIntimacy=id=>deleteRecord('intimacy',id);
  actions.cycleSettings=settingsForm;
})();
