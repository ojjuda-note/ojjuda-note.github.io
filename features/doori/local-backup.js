// A restore commits the guest notebook and its local hearts together in a single storage write.
const guestBackups = (() => {
  const format = 'doori-guest-notebook';
  const maxSize = 12 * 1024 * 1024;
  const photoKeys = new Set(['sunset','me','partner','diary','trip','date','anniv','daily','couple']);
  const primary = 'doori-v1';
  const ledger = 'guestHeartItems';
  let pendingFile;
  let fileSelection = 0;

  const guest = () => !remote.user && !(typeof dooriGetSession === 'function' && dooriGetSession());
  function reject() { throw new Error('파일에 올바르지 않은 기록이 있어요. 오쭈다 같이에서 내보낸 백업인지 확인해 주세요.'); }
  function object(x) { if (!x || typeof x !== 'object' || Array.isArray(x)) reject(); return x; }
  function text(x, limit) { if (typeof x !== 'string' || x.length > limit) reject(); return x; }
  function count(x, min=0, max=100000000000) {
    if (!Number.isSafeInteger(x) || x<min || x>max) reject();
    return x;
  }
  function id(x) { if (typeof x!=='string' || !/^[A-Za-z0-9_-]{1,90}$/.test(x)) reject(); return x; }
  function day(x) {
    if (typeof x!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(x) || key(parse(x))!==x) reject();
    return x;
  }
  function imageValue(x) {
    if (typeof x!=='string' || x.length>maxSize) reject();
    if (x==='' || photoKeys.has(x) || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(x)) return x;
    reject();
  }
  function rows(entries, convert, limit=10000) {
    if (!Array.isArray(entries) || entries.length>limit) reject();
    const seen=new Set();
    return entries.map(entry=>{
      const row=convert(object(entry));
      if (row.id) { if (seen.has(row.id)) reject(); seen.add(row.id); }
      return row;
    });
  }
  function fields(entry, specs) {
    const out={};
    for (const [k,spec] of Object.entries(specs)) {
      if (entry[k]===undefined) continue;
      if (typeof spec==='number') out[k]=text(entry[k],spec);
      else if (typeof spec==='function') out[k]=spec(entry[k]);
      else if (spec===true && typeof entry[k]==='boolean') out[k]=entry[k];
      else if (Array.isArray(spec) && spec.includes(entry[k])) out[k]=entry[k];
      else reject();
    }
    return out;
  }
  function monthly(value,convert) {
    const entries=Object.entries(object(value||{}));
    if (entries.length>1800) reject();
    return Object.fromEntries(entries.map(([month,v])=>{
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))reject();
      return [month,convert(v)];
    }));
  }
  function records(raw) {
    const data=object(raw),p=object(data.profile),g=object(data.goal);
    function named(x) { return {id:id(x.id),title:text(x.title,200),date:day(x.date)}; }
    const diaries=rows(data.diaries,d=>({...named(d),text:text(d.text,3000),
      ...fields(d,{photo:imageValue,mood:80,partnerMood:80}),comments:rows(d.comments||[],c=>({
        name:text(c.name,80),text:text(c.text,400)
      }),3000)}));
    const albums=rows(data.albums,x=>({...named(x),category:text(x.category,100),photo:imageValue(x.photo),
      ...fields(x,{memo:500,favorite:true})}));
    const events=rows(data.events,x=>({...named(x),category:text(x.category,100),
      ...fields(x,{repeat:true,done:true,place:160,memo:500,remind:['0','1','3','7','off'],
        time:v=>{if(typeof v!=='string'||v!==''&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))reject();return v;}})}));
    const expenses=rows(data.expenses,x=>{
      if(!['me','partner'].includes(x.payer)||!['개인','공동'].includes(x.kind))reject();
      return {...named(x),amount:count(x.amount,1),category:text(x.category,100),payer:x.payer,kind:x.kind,
        ...fields(x,{memo:500,flow:['수입','지출']})};
    });
    return {profile:{me:text(p.me,80),partner:text(p.partner,80),start:day(p.start),motto:text(p.motto,240)},
      diaries,albums,events,expenses,goal:{title:text(g.title,200),target:count(g.target,1),saved:count(g.saved)},
      budgets:monthly(data.budgets,v=>count(v)),settlements:monthly(data.settlements,v=>({ratio:count(object(v).ratio,0,100)}))};
  }
  function heartRecords(v) {
    return rows(v,h=>{
      if(h.user_id!=='local'||typeof h.kind!=='string'||!Object.hasOwn(hearts,h.kind)||!Number.isFinite(h.created)||h.created<0||h.created>253402300799)reject();
      return {id:id(h.id),kind:h.kind,text:text(h.text||'',200),user_id:'local',created:h.created,
        reply_to:h.reply_to==null?null:id(h.reply_to)};
    },100);
  }
  function decoded(raw) {
    if(raw?.format!==format || raw?.version!==1)throw new Error('오쭈다 같이 체험 기록 백업 파일을 선택해 주세요.');
    return {records:records(raw.records),hearts:heartRecords(raw.hearts||[])};
  }
  function counts(saved) {
    const entries=[['일기',saved.records.diaries.length],['사진',saved.records.albums.length],
      ['일정',saved.records.events.length],['가계부',saved.records.expenses.length],['마음',saved.hearts.length]];
    return entries.map(([name,n])=>name+' '+n+'개').join(' · ');
  }

  function restore(wanted) {
    if(!guest())throw new Error('체험 공간에서만 복원할 수 있어요.');
    // No other key is touched here. A quota/access failure leaves the previous notebook intact.
    const result={...wanted.records,[ledger]:wanted.hearts};
    localStorage.setItem(primary,JSON.stringify(result));
    state=result;
    localHearts=result[ledger];
  }
  function exportGuest() {
    if(!guest())return;
    try {
      const archive={format,version:1,created:new Date().toISOString(),records:records(state),hearts:heartRecords(localHearts)};
      const file=new Blob([JSON.stringify(archive)],{type:'application/json'});
      if(file.size>maxSize)throw new Error('백업 파일이 12MB를 넘어요.');
      v4Download(file,'doori-guest-'+key(new Date())+'.json');
      toast('체험 기록 백업 파일을 만들었어요.');
    } catch(e) {toast(e.message || '이 기기의 기록을 내보낼 수 없어요.');}
  }
  function menu() {
    if(!guest())return;
    pendingFile=null;
    fileSelection++;
    openSheet('체험 기록 백업·복원','<p>일기, 사진, 일정, 가계부와 마음 기록을 한 파일에 담아요.</p>'+
      button('exportGuest','백업 파일 저장')+'<label for="dooriImportFile">복원할 백업 파일 선택</label>'+
      '<input type="file" id="dooriImportFile" accept=".json,application/json">');
    $('#dooriImportFile').onchange=async e=>{
      const selectedFile=e.target.files?.[0];
      if(!selectedFile)return;
      const selection=++fileSelection;
      const input=e.target;
      try {
        if(selectedFile.size>maxSize)throw new Error('12MB 이하의 백업을 선택해 주세요.');
        let raw;
        try {raw=JSON.parse(await selectedFile.text());} catch {throw new Error('백업 파일을 읽을 수 없어요.');}
        if(!input.isConnected||selection!==fileSelection||!guest())return;
        pendingFile=decoded(raw);
        openSheet('체험 기록 복원', '<p><b>복원할 기록</b></p><p>'+counts(pendingFile)+'</p>'+
          '<p class="privacy">프로필, 저축 목표, 예산도 함께 복원해요. 저장하면 이 기기의 기존 체험 기록을 바꿔요.</p>'+
          button('confirmGuestRestore','이 기기의 기록 바꾸기')+button('backupGuest','취소','secondary'));
      } catch(e){input.value='';pendingFile=null;toast(e.message);}
    };
  }

  actions.backupGuest=menu;
  actions.exportGuest=exportGuest;
  actions.confirmGuestRestore=()=>{
    if(!pendingFile||!guest())return;
    try {
      restore(pendingFile);pendingFile=null;close();render();toast('이 기기에 체험 기록을 복원했어요.');
    } catch {toast('복원할 저장 공간이나 브라우저 저장 권한을 확인해 주세요.');}
  };
  const renderMoreBase=renderMore;
  renderMore=function(){
    renderMoreBase();
    if(guest())page.querySelector('.moregrid')?.insertAdjacentHTML('beforeend',
      '<button data-action="backupGuest">'+icon('album')+'체험 기록 백업·복원</button>');
  };

  // Older notebooks use the original separate local heart store. An imported notebook
  // uses its embedded heart list so that restore is atomic even at the storage quota.
  function loadGuestHearts(view) {
    if(Array.isArray(view?.[ledger])) localHearts=view[ledger];
  }
  loadGuestHearts(state);
  const readDemo=demoState;
  demoState=function(){const view=readDemo();loadGuestHearts(view);return view;};
  const legacyStore=storeHearts;
  storeHearts=function(){
    if(!remote.user && Array.isArray(state[ledger]) && state[ledger]!==localHearts) {
      const prior=state[ledger];
      state[ledger]=localHearts;
      if(saveLocal())return true;
      state[ledger]=prior;
      return false;
    }
    return legacyStore();
  };
  return {decoded,records,heartRecords,restore,format};
})();
