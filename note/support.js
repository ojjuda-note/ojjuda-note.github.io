(() => {
  'use strict';
  const el = (tag, text, cls) => { const x=document.createElement(tag); if(text!==undefined)x.textContent=text; if(cls)x.className=cls; return x; };
  const button = (text, action) => { const b=el('button',text,'btn button');b.type='button';b.addEventListener('click',action);return b; };
  const date = value => new Date(value).toLocaleString('ko-KR');
  const appNames={agit:'오쭈다 라운지',park:'오쭈다 마음',pajang:'오쭈다 소개팅'};
  let client, app, inquiryScope, getUserId=()=>null, panel, layer, content, message, focus, run=0, busy=false;
  let inertState=[],previousOverflow='',targetInquiry=null,source='note',getScreen=()=>source,getAppVersion=()=>'',tabs,title,view='inquiries';
  let onWithdrawal=null,withdrawalFooter,withdrawalDetails,withdrawalSummary,withdrawalButton,withdrawalOwner=null;
  let drafts=null;
  function rememberDrafts() {
    const owner=getUserId();
    if(!drafts||drafts.owner!==owner){
      drafts={owner,inquiry:'',requestId:null,feedback:'',kind:'bug'};
      return;
    }
    const inquiry=content.querySelector('#note-inquiry-body');
    const feedback=content.querySelector('#support-feedback-body');
    if(inquiry)drafts.inquiry=inquiry.value;
    if(feedback){
      drafts.feedback=feedback.value;
      drafts.kind=content.querySelector('input[name="support-feedback-kind"]:checked')?.value||'bug';
    }
  }
  const validId=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  const maskedTextLength=value=>[...String(value??'').replaceAll('❤️❤️','♥')].length;
  function limitText(field,limit) {
    const sync=()=>{
      field.maxLength=limit+field.value.length-maskedTextLength(field.value);
      field.setCustomValidity(maskedTextLength(field.value)>limit?`${limit.toLocaleString('ko-KR')}자 이내로 적어 주세요.`:'');
    };
    field.addEventListener('input',sync);sync();
  }
  function bugDiagnostics(kind) {
    if(kind!=='bug')return {};
    try { const diagnostics=window.OjjudaDiagnostics?.snapshot(source);return diagnostics?{diagnostics}:{}; }
    catch { return {}; }
  }
  async function rpc(name, args={}) { const {data,error}=await client.schema('ojjuda_note').rpc(name,args);if(error)throw error;return data; }
  function inquiryRpc(name,args={},requestedApp=inquiryScope) {return rpc(name,{...args,p_app:requestedApp});}
  const scopeError=error=>error?.message==='inquiry_app_mismatch'||/inquiry_app_required|invalid_inquiry_app/.test(error?.message||'');
  function validInquiry(item,requestedApp) {
    if(!item||item.app!==requestedApp||!validId(item.id))throw Error('inquiry_app_mismatch');
    return item;
  }
  function valid(epoch,user) {return epoch===run && user===getUserId() && !layer.hidden;}
  function keepFocus(epoch,user) {
    if(!valid(epoch,user))return;
    const active=document.activeElement;
    if(!panel.contains(active)||active?.disabled||!active?.getClientRects().length)panel.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  }
  function setBusy(value) {
    busy=value;
    if(withdrawalButton)withdrawalButton.disabled=value;
    if(withdrawalSummary)withdrawalSummary.setAttribute('aria-disabled',String(value));
    if(value&&withdrawalDetails)withdrawalDetails.open=false;
  }
  function syncWithdrawal() {
    if(!withdrawalFooter)return;
    withdrawalOwner=getUserId();
    withdrawalDetails.open=false;
    withdrawalFooter.hidden=layer.hidden||view==='report'||!withdrawalOwner||!onWithdrawal;
    withdrawalButton.disabled=busy;
  }
  function hasDraft() {
    rememberDrafts();
    return Boolean(drafts.inquiry.trim()||drafts.feedback.trim());
  }
  function closePolicyReader() {
    const reader=content.querySelector('.support-policy-reader');
    if(!reader)return false;
    reader.remove();
    if(!drafts?.inquiry.trim()&&drafts?.feedback.trim()){
      view='feedback';renderView();
    }
    const field=content.querySelector(view==='feedback'?'#support-feedback-body':'#note-inquiry-body');
    (field||panel.querySelector('button')).focus();
    return true;
  }
  function readPolicy(link) {
    let reader=content.querySelector('.support-policy-reader');
    if(reader?.previousElementSibling===link){reader.querySelector('button').focus();return;}
    reader?.remove();
    reader=el('section',undefined,'support-policy-reader');
    const title=link.dataset.supportPolicy;
    reader.setAttribute('aria-label',title);
    const back=button('작성 화면으로 돌아가기',closePolicyReader);
    const full=el('a','새 탭에서 읽기','support-document-link');
    full.href=link.href;full.target='_blank';full.rel='noopener noreferrer';
    const frame=el('iframe');frame.title=title+' 전문';frame.setAttribute('sandbox','allow-same-origin');
    frame.addEventListener('load',()=>{
      const doc=frame.contentDocument;
      if(!doc)return;
      const returnLink=doc.querySelector('main > [data-section-return]');
      if(returnLink){
        returnLink.textContent='작성 화면으로 돌아가기';
        returnLink.addEventListener('click',event=>{event.preventDefault();closePolicyReader();});
      }
      doc.addEventListener('keydown',event=>{
        if(event.key==='Escape'){event.preventDefault();closePolicyReader();}
      });
    });
    frame.src=link.href;
    reader.append(back,full,frame);link.after(reader);back.focus();
  }
  function close(force=false) {
    if(!layer||layer.hidden||(busy&&force!==true))return false;
    if(force!==true&&closePolicyReader())return false;
    if(force!==true&&hasDraft()&&!window.confirm('아직 보내지 않은 글이 있어요. 작성한 글을 지우고 닫을까요?'))return false;
    drafts=null;
    run++;setBusy(false);targetInquiry=null;inquiryScope=app;layer.hidden=true;content.replaceChildren();message.textContent='';
    withdrawalOwner=null;if(withdrawalFooter)withdrawalFooter.hidden=true;
    if(withdrawalDetails)withdrawalDetails.open=false;
    for(const [element,prior]of inertState)if(element.isConnected)element.inert=prior;
    inertState=[];document.body.style.overflow=previousOverflow;
    const restoreFocus=focus;focus=null;
    if(restoreFocus?.isConnected&&!restoreFocus.closest('[inert]')&&restoreFocus.getClientRects().length)restoreFocus.focus({preventScroll:true});
    return true;
  }
  function loginUrl() {
    return '/?auth=login&next='+source+(source==='world'&&getScreen()==='my'?'&from=agit-settings':'');
  }
  function show(inquiryId, nextView='inquiries') {
    if(busy)return;
    const requested=validId(inquiryId)?inquiryId:null;
    inquiryScope=app;
    if(!layer.hidden){targetInquiry=requested;view=nextView;void renderView();return;}
    targetInquiry=requested;view=nextView;
    focus=document.activeElement;previousOverflow=document.body.style.overflow;
    inertState=[...document.body.children].filter(element=>element!==layer&&element instanceof HTMLElement).map(element=>[element,element.inert]);
    for(const [element]of inertState)element.inert=true;
    layer.hidden=false;document.body.style.overflow='hidden';
    panel.querySelector('button').focus();void renderView();
  }
  function inquiryRow(item) {
    const row=el('article',undefined,'note-inquiry');
    row.dataset.inquiryId=item.id;row.tabIndex=-1;
    row.append(el('small',`${date(item.created_at)} · ${item.status==='resolved'?'답변 완료':'답변 대기'}`),el('p',item.body));
    if(item.reply){row.append(el('strong','관리자 답변'),el('p',item.reply));}
    return row;
  }
  function changeInquiryScope(next) {
    if(busy||next===inquiryScope||![app,'legacy'].includes(next))return;
    inquiryScope=next;targetInquiry=null;void home();
  }
  async function home() {
    rememberDrafts();
    const epoch=++run,user=getUserId(),requested=targetInquiry,requestedApp=inquiryScope;setBusy(false);message.textContent='';content.replaceChildren(el('p','불러오는 중이에요.'));
    content.dataset.inquiryApp=requestedApp;
    keepFocus(epoch,user);
    try {
      // Account inquiries remain usable when the public guidance request fails.
      const settings=await rpc('get_note_state').catch(()=>null);
      if(!valid(epoch,user))return;
      content.replaceChildren();
      for(const [key,title] of [['contact_text','문의처'],['guidelines','이용 안내'],['terms','이용약관'],['privacy','개인정보 처리방침']]) {
        const section=el('details'),summary=el('summary',title),value=typeof settings?.[key]==='string'?settings[key].trim():'';
        section.append(summary);
        if(key==='terms'||key==='privacy'){
          const link=el('a',`${title} 보기`,'support-document-link');
          const from = source === 'world' ? (getScreen()==='my' ? 'my' : 'hub') : source === 'note' ? 'park' : 'pajang';
          link.dataset.supportPolicy=title;
          link.href = '/' + key + '.html?from=' + from;
          section.append(link);
        }else if(value)section.append(el('p',value));
        else section.append(el('p',key==='contact_text'
          ? '문의는 로그인 후 아래 문의함에 남겨 주세요.'
          : '서로를 존중해 주세요. 신고는 해당 글·카드·프로필의 신고 버튼에서 접수할 수 있어요.'));
        content.append(section);
      }
      if (source === 'note') {
        const glass=el('a','스마트 글래스 미리보기','support-document-link');
        glass.href='/park/glasses.html';content.append(glass);
      }
      content.append(el('h3','내 문의'),el('p','문의는 본인과 운영팀만 볼 수 있어요.','support-help'));
      if(!user){const link=el('a','대문에서 로그인','button');link.href=loginUrl();content.append(link);return;}
      const scopes=el('div',undefined,'support-filter');scopes.setAttribute('aria-label','문의 목록');
      for(const [value,label] of [[app,appNames[app]+' 문의'],['legacy','이전 공통 문의']]){
        const control=button(label,()=>changeInquiryScope(value));control.dataset.inquiryScope=value;
        control.setAttribute('aria-pressed',String(value===requestedApp));scopes.append(control);
      }
      content.append(scopes);
      if(requestedApp==='legacy')content.append(el('p','이전 공통 문의와 답변은 읽기만 할 수 있어요.','support-help'));
      else {
      const form=el('form',undefined,'support-form'),label=el('label','문의 내용'),field=el('textarea');
      field.id='note-inquiry-body';field.value=drafts.inquiry;limitText(field,2000);field.required=true;field.rows=5;label.htmlFor=field.id;
      const send=el('button','문의 보내기','button primary');send.type='submit';
      form.append(label,field,el('small','2,000자 이내 · 24시간 동안 최대 3건'),send);content.append(form);
      const requestId=drafts.requestId??=crypto.randomUUID();
      form.addEventListener('submit',async event=>{
        event.preventDefault();if(busy||!field.value.trim()||!valid(epoch,user))return;
        setBusy(true);send.disabled=true;field.disabled=true;message.textContent='문의를 보내는 중이에요.';
        keepFocus(epoch,user);
        try {
          const saved=await inquiryRpc('submit_inquiry',{p_request_id:requestId,p_body:field.value.trim()},app);
          if(!valid(epoch,user))return;
          if(!validId(saved))throw Error('inquiry_not_confirmed');
          field.value='';drafts.inquiry='';drafts.requestId=null;
          const refreshedRun=run+1;await home();if(valid(refreshedRun,user)&&view==='inquiries')message.textContent='문의를 접수했어요. 이 화면에서 답변을 확인할 수 있어요.';
        } catch(error) {
          if(!valid(epoch,user))return;
          message.textContent=scopeError(error)?'새로고침한 뒤 다시 시도해 주세요.':error.code==='22023'?'24시간 동안 문의는 3건까지 보낼 수 있어요.':'보내지 못했어요. 작성한 내용은 유지됩니다. 다시 시도해 주세요.';
        } finally {if(valid(epoch,user)){setBusy(false);send.disabled=false;field.disabled=false;}}
      });
      }
      const rows=el('div');content.append(rows);
      const inquiries=await inquiryRpc('list_my_inquiries',{},requestedApp);if(!valid(epoch,user))return;
      if(!Array.isArray(inquiries))throw Error('inquiry_app_mismatch');
      inquiries.forEach(item=>validInquiry(item,requestedApp));
      // A recent answer can refer to an inquiry older than the recent list.
      if(requested&&!inquiries.some(item=>item.id===requested)){
        const older=await inquiryRpc('get_my_inquiry',{p_id:requested},requestedApp);if(!valid(epoch,user))return;
        if(older){validInquiry(older,requestedApp);if(older.id!==requested)throw Error('inquiry_app_mismatch');inquiries.unshift(older);}
      }
      if(!inquiries.length)rows.append(el('p','보낸 문의가 없어요.','support-help'));
      else inquiries.forEach(item=>rows.append(inquiryRow(item)));
      if(requested){
        const target=[...rows.children].find(row=>row.dataset.inquiryId===requested);
        if(target){target.scrollIntoView({block:'center',behavior:'auto'});target.focus({preventScroll:true});targetInquiry=null;}
        else message.textContent='해당 문의를 찾을 수 없어요.';
      }
    } catch(error) {if(valid(epoch,user)){rememberDrafts();content.replaceChildren(el('p',scopeError(error)?'문의 연결을 확인하지 못했어요. 새로고침한 뒤 다시 시도해 주세요.':'안내를 불러오지 못했어요.'),button('다시 시도',home));keepFocus(epoch,user);}}
  }
  function renderView() {
    if(view==='report')rememberDrafts();
    title.textContent='문의·의견';tabs.hidden=false;
    syncWithdrawal();
    for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.dataset.supportView===view));
    if(view==='report')return;return view==='feedback'?feedbackView():home();
  }
  function feedbackView() {
    rememberDrafts();
    const epoch=++run,user=getUserId();setBusy(false);message.textContent='';content.replaceChildren();
    content.append(el('p',`고장 난 곳, 불편한 점, 있었으면 하는 기능을 알려 주세요. ${appNames[app]||'오쭈다'} 운영팀이 확인해요.`,'support-help'));
    if(!user){const login=el('a','대문에서 로그인','btn button');login.href=loginUrl();content.append(login);return;}
    const form=el('form',undefined,'support-form'),choices=el('fieldset',undefined,'support-choices');
    choices.append(el('legend','의견 종류'));
    for(const [code,label]of[['bug','고장 났어요'],['idea','이런 기능이 있으면 좋겠어요'],['other','기타']]){
      const row=el('label'),input=el('input');input.type='radio';input.name='support-feedback-kind';input.value=code;input.checked=code===drafts.kind;row.append(input,el('span',label));choices.append(row);
    }
    const label=el('label','의견 내용'),field=el('textarea');field.id='support-feedback-body';field.value=drafts.feedback;label.htmlFor=field.id;limitText(field,2000);field.required=true;field.rows=5;
    field.placeholder='어느 화면에서 무엇을 했을 때 어떻게 됐는지 적어 주세요.';
    const diagnosticNotice=el('p','고장 신고에는 최근 5분의 오류 기록이 함께 전달돼요. 비밀번호와 입력 내용은 포함하지 않아요.','support-help');
    diagnosticNotice.id='support-diagnostics-notice';
    diagnosticNotice.hidden=drafts.kind!=='bug';
    choices.addEventListener('change',()=>{diagnosticNotice.hidden=choices.querySelector('input:checked')?.value!=='bug';});
    const send=el('button','보내기','btn button pri primary');send.type='submit';form.append(choices,diagnosticNotice,label,field,el('small','2,000자 이내 · 답변이 필요하면 문의·답변을 이용해 주세요.'),send);content.append(form);
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy||!valid(epoch,user)||!field.value.trim())return;
      const kind=choices.querySelector('input:checked')?.value||'other';
      setBusy(true);send.disabled=true;field.disabled=true;choices.disabled=true;message.textContent='의견을 보내는 중이에요.';keepFocus(epoch,user);
      try{
        const {error}=await client.from('feedback').insert({user_id:user,kind,body:field.value.trim(),screen:(source+':'+String(getScreen()||'')).slice(0,40),app_version:getAppVersion(),user_agent:navigator.userAgent.slice(0,400),...bugDiagnostics(kind)});
        if(error)throw error;if(!valid(epoch,user))return;
        drafts.feedback='';drafts.kind='bug';
        content.replaceChildren(el('p','고마워요! 의견을 잘 받았어요.'),button('닫기',close));message.textContent=`${appNames[app]||'오쭈다'} 운영팀이 의견을 확인합니다.`;keepFocus(epoch,user);
      }catch{if(valid(epoch,user))message.textContent='보내지 못했어요. 작성한 내용은 유지됩니다. 다시 시도해 주세요.';}
      finally{if(valid(epoch,user)){setBusy(false);send.disabled=false;field.disabled=false;choices.disabled=false;}}
    });
  }
  function showReport(options) {
    if(busy)return;
    show(null,'report');const epoch=++run,user=getUserId();view='report';tabs.hidden=true;title.textContent='신고하기';setBusy(false);message.textContent='';content.replaceChildren();
    if(!user){content.append(el('p','신고하려면 로그인해 주세요.'));return;}
    content.append(el('p','신고 내용은 운영팀만 볼 수 있고, 상대에게 알려지지 않아요.','support-help'));
    if(options.help)content.append(el('p',options.help,'support-help'));
    if(options.content)content.append(el('blockquote',String(options.content).slice(0,300),'support-quote'));
    const form=el('form',undefined,'support-form'),choices=el('fieldset',undefined,'support-choices');choices.append(el('legend','신고 사유'));
    const reasons=[['abuse','욕설·비방'],['sexual','음란·불쾌'],['spam','스팸·광고'],['impersonation','사칭'],['other','기타']];
    for(const [code,label]of reasons){const row=el('label'),input=el('input');input.type='radio';input.name='support-report-reason';input.value=code;input.checked=code==='abuse';row.append(input,el('span',label));choices.append(row);}
    const label=el('label','자세한 내용 (선택)'),field=el('textarea');field.id='support-report-detail';label.htmlFor=field.id;field.maxLength=450;field.rows=3;form.append(choices,label,field);
    let block;
    if(options.allowBlock){const row=el('label',undefined,'support-block');block=el('input');block.type='checkbox';row.append(block,el('span','이 사람 차단하기'));form.append(row);}
    const footer=el('div',undefined,'support-actions'),cancel=button('취소',close),send=el('button',options.submitLabel||'신고하기','btn button pri primary');send.type='submit';footer.append(cancel,send);form.append(footer);content.append(form);
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy||!valid(epoch,user))return;
      const reason=choices.querySelector('input:checked').value,detail=field.value.trim(),reasonText=reasons.find(item=>item[0]===reason)[1]+(detail?' · '+detail:'');
      setBusy(true);send.disabled=true;cancel.disabled=true;choices.disabled=true;field.disabled=true;if(block)block.disabled=true;message.textContent='신고를 접수하는 중이에요.';keepFocus(epoch,user);
      try{
        const result=await options.onSubmit({reason,detail,reasonText,block:!!block?.checked,isCurrent:()=>valid(epoch,user)});
        if(!valid(epoch,user))return;
        title.textContent='신고를 접수했어요';content.replaceChildren(el('p',result||'운영팀이 내용을 확인합니다.'),button('닫기',close));message.textContent='';keepFocus(epoch,user);
      }catch(error){if(valid(epoch,user))message.textContent=error?.userMessage||'신고하지 못했어요. 작성한 내용은 유지됩니다. 다시 시도해 주세요.';}
      finally{if(valid(epoch,user)){setBusy(false);send.disabled=false;cancel.disabled=false;choices.disabled=false;field.disabled=false;if(block)block.disabled=false;}}
    });
  }
  function install(options={}) {
    if(!Object.hasOwn(appNames,options.app)||!options.client)return;
    if(layer)return options.app===app?window.OjjudaNoteSupport:undefined;
    app=options.app;inquiryScope=app;
    client=options.client;getUserId=options.getUserId;source=['world','pajang'].includes(options.source)?options.source:'note';getScreen=options.getScreen||(()=>source);getAppVersion=options.getAppVersion||(()=>options.appVersion||'');
    onWithdrawal=typeof options.onWithdrawal==='function'?options.onWithdrawal:null;
    try { window.OjjudaDiagnostics?.bindAuth(client,getUserId); } catch { /* Reporting remains available without diagnostics. */ }
    layer=el('div',undefined,'dialog-backdrop note-support-layer');layer.hidden=true;
    panel=el('section',undefined,'management-dialog');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','note-support-title');
    const head=el('header',undefined,'management-head');title=el('h2','문의·의견');title.id='note-support-title';
    head.append(title,button('닫기',close));content=el('div',undefined,'management-body note-support-content');message=el('p','','management-message');message.setAttribute('role','status');
    tabs=el('nav',undefined,'support-tabs');tabs.setAttribute('aria-label','문의·의견 메뉴');
    for(const [key,label] of [['feedback','의견 보내기'],['inquiries','문의·답변']]) {const tab=button(label,()=>{if(!busy&&view!==key){view=key;void renderView();}});tab.dataset.supportView=key;tabs.append(tab);}
    withdrawalFooter=el('footer',undefined,'support-account-footer');withdrawalFooter.hidden=true;
    withdrawalDetails=el('details',undefined,'support-account-disclosure');
    withdrawalDetails.setAttribute('data-support-account','');
    withdrawalSummary=el('summary','계정 관리','support-account-toggle');
    withdrawalSummary.setAttribute('data-support-account-toggle','');
    withdrawalSummary.addEventListener('click',event=>{if(busy)event.preventDefault();});
    withdrawalButton=button('회원 탈퇴 안내',()=>{
      const owner=withdrawalOwner;
      if(busy||layer.hidden||view==='report'||!withdrawalDetails.open||!owner||owner!==getUserId()||!onWithdrawal)return;
      if(close()&&owner===getUserId())onWithdrawal();
    });
    withdrawalButton.setAttribute('data-support-withdrawal','');
    withdrawalDetails.append(withdrawalSummary,withdrawalButton);
    withdrawalFooter.append(withdrawalDetails);
    panel.append(head,tabs,content,message,withdrawalFooter);layer.append(panel);document.body.append(layer);
    document.addEventListener('click',event=>{if(event.target.closest('[data-note-feedback]')){event.preventDefault();show(null,'feedback');}});
    panel.addEventListener('click',event=>{
      const link=event.target.closest('a[href]');
      if(!link||link.target==='_blank'||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      if(busy){event.preventDefault();event.stopPropagation();return;}
      if(!hasDraft())return;
      if(link.dataset.supportPolicy){
        event.preventDefault();event.stopPropagation();readPolicy(link);return;
      }
      if(!window.confirm('이동하면 작성 중인 글이 사라질 수 있어요. 이동할까요?')){
        event.preventDefault();event.stopPropagation();
      }
    },true);
    layer.addEventListener('click',event=>{if(event.target===layer&&!busy)close();});
    layer.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
      if(event.key!=='Tab')return;
      event.stopPropagation();
      const items=[...panel.querySelectorAll('button:not(:disabled),textarea:not(:disabled),input:not(:disabled),summary,a[href]')].filter(x=>x.getClientRects().length);
      const first=items[0],last=items.at(-1);
      if(event.shiftKey&&(document.activeElement===first||!items.includes(document.activeElement))){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&(document.activeElement===last||!items.includes(document.activeElement))){event.preventDefault();first?.focus();}
    });
    let identity=getUserId();client.auth.onAuthStateChange((_event,session)=>{const next=session?.user?.id||null;if(next!==identity){identity=next;if(!layer.hidden)close(true);}});
  }
  async function renderAdmin({client:adminClient,container,onChanged=()=>{},isCurrent=()=>true}) {
    let epoch=0,offset=0,filter='open',pending=false,loading=false,alive=true,query='';
    let disabledState=[];
    const replyFields=new Map();
    const adminRpc=async(name,args={})=>{const {data,error}=await adminClient.schema('ojjuda_note').rpc(name,args);if(error)throw error;return data;};
    const current=n=>alive&&n===epoch&&isCurrent()&&container.isConnected;
    const hasDraft=()=>alive&&[...container.querySelectorAll('.support-form textarea')].some(field=>field.value!==field.defaultValue);
    const canLeave=()=>!pending&&!loading;
    const confirmLeave=()=>canLeave()&&(!hasDraft()||window.confirm('작성 중인 답변을 저장하지 않고 이동할까요?'));
    function lock(locked) {
      container.setAttribute('aria-busy',String(locked));
      if(locked){disabledState=[...container.querySelectorAll('button,input,textarea,select')].map(control=>[control,control.disabled]);for(const [control]of disabledState)control.disabled=true;}
      else {for(const [control,disabled]of disabledState)if(control.isConnected)control.disabled=disabled;disabledState=[];}
    }
    async function navigate(change) {if(!confirmLeave())return false;change?.();return load();}
    async function load(preserveDrafts=false) {
      if(pending||loading||!alive||!isCurrent()||!container.isConnected)return false;
      loading=true;
      // Saving one reply must not discard another reply draft or refresh its concurrency token.
      const drafts=preserveDrafts?new Map([...replyFields].filter(([,entry])=>entry.field.value!==entry.field.defaultValue)
        .map(([id,entry])=>[id,{value:entry.field.value,expectedUpdatedAt:entry.expectedUpdatedAt}])):new Map();
      const keepCurrent=preserveDrafts&&container.childElementCount>0;
      const previousEpoch=epoch,n=++epoch;if(keepCurrent)lock(true);else container.replaceChildren();
      const filters=el('div',undefined,'support-filter');
      for(const [value,label]of[['open','답변 대기'],['resolved','답변 완료'],['all','전체']]){const b=button(label,()=>void navigate(()=>{filter=value;offset=0;}));b.setAttribute('aria-pressed',String(filter===value));filters.append(b);}
      const search=el('input');search.type='search';search.maxLength=100;search.value=query;
      search.placeholder='이 페이지 문의·답변 검색';search.setAttribute('aria-label','이 페이지 문의·답변 검색');
      search.disabled=true;filters.append(search);
      const rows=el('div'),status=el('p','불러오는 중이에요.');status.setAttribute('role','status');if(!keepCurrent)container.append(filters,status,rows);
      const filterRows=[];
      function applySearch(){
        const needle=search.value.normalize('NFKC').trim().toLocaleLowerCase('ko-KR');
        let count=0;
        for(const {row,item} of filterRows){
          // Keep an unsaved reply visible regardless of filtering.
          const draft=replyFields.get(item.id)?.field;
          const editing=draft&&draft.value!==draft.defaultValue;
          row.hidden=!(editing||!needle||[item.body,item.reply,item.created_at].some(value=>String(value??'').normalize('NFKC').toLocaleLowerCase('ko-KR').includes(needle)));
          if(!row.hidden)count++;
        }
        status.textContent=filterRows.length?`${Math.floor(offset/30)+1}쪽 · 이 페이지 ${filterRows.length}건 · 표시 ${count}건`:'문의가 없어요.';
      }
      search.addEventListener('input',()=>{query=search.value;applySearch();});
      try {
        const data=await adminRpc('admin_inquiries',{p_status:filter,p_limit:30,p_offset:offset});if(!current(n))return;
        replyFields.clear();
        if(keepCurrent)container.replaceChildren(filters,status,rows);
        status.textContent=data?.length?'':'문의가 없어요.';
        for(const item of data||[]){
          const row=inquiryRow(item),form=el('form',undefined,'support-form'),label=el('label','답변'),field=el('textarea');
          const draft=drafts.get(item.id),expectedUpdatedAt=draft?draft.expectedUpdatedAt:item.updated_at;
          field.id=`reply-${item.id}`;label.htmlFor=field.id;field.defaultValue=item.reply||'';field.value=draft?draft.value:field.defaultValue;field.rows=4;limitText(field,2000);field.required=true;
          replyFields.set(item.id,{field,expectedUpdatedAt});
          const send=el('button',item.reply?'답변 수정':'답변 등록','button primary');send.type='submit';const feedback=el('p','');feedback.setAttribute('role','status');
          form.append(label,field,send,feedback);row.append(form);rows.append(row);filterRows.push({row,item});
          form.addEventListener('submit',async event=>{
            event.preventDefault();if(pending||!field.value.trim()||!current(n))return;
            const reply=field.value.trim();
            if(!window.confirm('이 답변을 문의 작성자에게 공개할까요?'))return;
            pending=true;lock(true);feedback.textContent='저장 중이에요.';let saved=false;
            try {
              await adminRpc('admin_reply_inquiry',{p_id:item.id,p_reply:reply,p_expected_updated_at:expectedUpdatedAt});
              if(!current(n))return;
              // The server may mask parts of the reply. A void save response is
              // not a canonical copy: show only the reply read back below.
              saved=true;field.defaultValue='';field.value='';
              field.placeholder='저장된 답변을 다시 불러오는 중이에요.';
              feedback.textContent='답변을 저장했어요. 저장된 내용을 불러오는 중이에요.';
              // A host refresh failure must not turn a committed reply into a save error.
              try {await onChanged();} catch {/* The reply has already been saved. */}
            }
            catch(error){if(current(n))feedback.textContent=error?.code==='40001'?'다른 관리자가 답변을 바꿨어요. 문의를 다시 불러와 주세요.':'답변을 저장하지 못했어요. 입력은 유지됩니다.';}
            finally {pending=false;if(current(n)){lock(false);if(saved){field.disabled=true;send.disabled=true;await load(true);}}}
          });
        }
        const pagination=el('div',undefined,'support-filter');
        if(offset)pagination.append(button('이전',()=>void navigate(()=>{offset=Math.max(0,offset-30);})));
        if(data?.length===30)pagination.append(button('다음',()=>void navigate(()=>{offset+=30;})));
        rows.append(pagination);
        search.disabled=false;applySearch();
        return true;
      }catch{if(current(n)){
        status.textContent=keepCurrent?'답변은 저장됐지만 목록을 다시 불러오지 못했어요. 다른 작성 내용은 유지됩니다.':'문의를 불러오지 못했어요. 관리자 권한을 확인해 주세요.';
        rows.append(button('다시 시도',()=>keepCurrent?load(true):navigate()));
        if(keepCurrent){for(const previous of container.querySelectorAll('[data-inquiry-reload-error]'))previous.remove();status.dataset.inquiryReloadError='';rows.dataset.inquiryReloadError='';container.append(status,rows);
          // The preserved forms still belong to the previous generation and remain usable.
          epoch=previousEpoch;lock(false);}
      }return false;}
      finally {loading=false;if(current(n))lock(false);}
    }
    await load();
    return {canLeave,hasDraft,refresh:()=>navigate(),destroy(){alive=false;epoch++;replyFields.clear();}};
  }
  window.OjjudaNoteSupport={install,renderAdmin,open:id=>{if(layer)show(id);},openFeedback:()=>{if(layer)show(null,'feedback');},report:options=>{if(layer)showReport(options);},isOpen:()=>!!layer&&!layer.hidden,canLeave:()=>!busy,close:()=>{if(layer&&!layer.hidden)close();}};
})();
