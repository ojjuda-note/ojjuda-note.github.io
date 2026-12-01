// A read-only preview: never reads or replaces account, room, record or invitation state.
(() => {
  let active = null;
  const menus = [['diary','일기'],['album','사진 앨범'],['calendar','일정'],['location','위치 공유'],['radio','마음 보내기'],['wallet','가계부']];
  const titles = {home:'공간 홈',diary:'함께 쓰는 일기',album:'사진 앨범',calendar:'함께 보는 일정',location:'위치 공유',radio:'마음 보내기',wallet:'함께 쓰는 가계부'};
  const avatar = name => '<div class="person"><div class="portrait initials">'+name+'</div><b>'+name+'</b></div>';
  const pair = () => '<div class="pair">'+avatar('나')+'<span class="heartline" aria-hidden="true">♡</span>'+avatar('상대')+'</div>';
  const empty = (name, title, detail='') => '<section class="paper doori-preview-empty"><div class="doori-preview-empty-icon" aria-hidden="true">'+icon(name)+'</div><h4>'+title+'</h4>'+(detail?'<p>'+detail+'</p>':'')+'</section>';

  function content(view, date) {
    const month = date.getFullYear()+'년 '+(date.getMonth()+1)+'월';
    const day = date.toLocaleDateString('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'short'});
    if(view==='home')return '<section class="doori-room-hero"><p class="doori-eyebrow">OUR SPACE</p>'+pair()+
      '<p class="doori-room-motto">우리 둘만의 이야기 ♡</p><span class="doori-room-days">D+ 1일 · 오늘 시작</span>'+
      '<p class="doori-preview-relation">나만 보는 분류 · 분류 안 함</p></section>'+
      '<div class="tiles">'+menus.map(([key,label])=>'<button class="tile" type="button" data-preview-page="'+key+'">'+icon(key)+'<span>'+label+'</span></button>').join('')+'</div>'+
      '<section class="paper"><div class="row"><h3>다가오는 일정</h3><span class="schedule-count">0건</span></div><p class="emptymsg">아직 일정이 없어요.</p></section>';
    if(view==='diary')return '<p class="doori-preview-date">'+day+'</p>'+empty('diary','기록이 없어요.','오늘의 추억부터 함께 남길 수 있어요.');
    if(view==='album')return '<div class="subhead"><strong>전체 사진</strong><span class="small">0장</span></div>'+empty('album','아직 사진이 없어요.','함께 모은 사진이 이곳에 보여요.');
    if(view==='calendar') {
      let cells='일월화수목금토'.split('').map(label=>'<span class="weekday">'+label+'</span>').join('');
      cells+='<span class="day empty" aria-hidden="true"></span>'.repeat(new Date(date.getFullYear(),date.getMonth(),1).getDay());
      const count=new Date(date.getFullYear(),date.getMonth()+1,0).getDate();
      for(let number=1;number<=count;number++)cells+='<span class="day '+(number===date.getDate()?'today selected':'')+'"'+(number===date.getDate()?' aria-current="date"':'')+'>'+number+'</span>';
      return '<section class="paper"><h4>'+month+'</h4><div class="calendar doori-preview-calendar" aria-label="'+month+' 달력, 일정 0건">'+cells+'</div></section>'+
        '<section class="paper"><h4>'+month+' 일정 · 0건</h4><p class="emptymsg">등록된 일정이 없어요.</p></section>';
    }
    if(view==='location')return '<section class="paper"><h4>둘의 위치 확인</h4><p class="doori-preview-status">위치 공유 꺼짐</p>'+['나','상대'].map(name=>'<div class="entry"><div class="grow"><b>'+name+'</b><span class="small">공유 대기 중</span></div></div>').join('')+'<p class="privacy">두 사람 모두 위치 공유를 켜야 서로 볼 수 있어요.</p></section>';
    if(view==='radio')return '<section class="heart-hero"><h4>마음을 전하는 순간 ♡</h4><div class="doori-preview-heart" aria-hidden="true">'+icon('heart')+'</div><p>상대에게 마음을 전할 수 있어요.</p></section>'+
      '<section class="paper"><div class="row"><h4>주고받은 마음</h4><span class="small">최근 0개</span></div><p class="emptymsg">아직 마음 기록이 없어요.</p></section>';
    return '<p class="doori-preview-date">'+month+'</p><section class="paper"><div class="v4moneygrid"><div><span class="small">수입</span><b class="v4income">0원</b></div><div><span class="small">지출</span><b class="v4out">0원</b></div><div><span class="small">차액</span><b>0원</b></div></div><p class="doori-preview-budget">공동 월 예산 · 미설정</p></section>'+empty('wallet','내역이 없어요.','공동 내역은 함께 보고, 개인 내역은 본인만 봐요.');
  }
  function showPage(session, view, focus=true) {
    if(active!==session || !Object.hasOwn(titles,view))return;
    session.view=view;
    session.pane.innerHTML=(view==='home'?'':'<button class="secondary doori-preview-back" type="button" data-preview-page="home">‹ 공간 홈으로</button><h3 class="doori-preview-page-title" tabindex="-1">'+titles[view]+'</h3>')+content(view,session.date)+
      '<p class="doori-preview-footnote">미리보기 · 기록은 저장되지 않아요.</p>';
    session.pane.scrollTop=0;
    if(focus)(session.pane.querySelector('.doori-preview-page-title') || session.title).focus({preventScroll:true});
  }
  function buttons(session) {
    return Array.from(session.dialog.querySelectorAll('button:not([disabled]),[href],[tabindex]')).filter(element=>element.tabIndex>=0 && !element.closest('[hidden]'));
  }
  function restoreFocus(session) {
    const original=session.trigger;
    if(original?.isConnected && !original.disabled && !original.closest('[inert]') && !original.inert && !original.closest('[hidden]')) {
      original.focus({preventScroll:true});
      if(document.activeElement===original)return;
    }
    const sheet=document.querySelector('#sheet');
    const target=sheet && !sheet.hidden ? sheet.querySelector('input:not([type=hidden]),button,textarea,select') : document.querySelector('#left');
    if(target && !target.disabled)target.focus({preventScroll:true});
  }
  function finish(session) {
    if(active!==session)return;
    active=null;
    document.removeEventListener('keydown',session.keydown,true);
    document.removeEventListener('focusin',session.focusin,true);
    for(const saved of session.background) {
      const element=saved.element;
      if(!element.isConnected)continue;
      // Auth changes can close or replace the underlying sheet while the preview is open.
      const sheet=document.querySelector('#sheet');
      const value=element.id==='app' && sheet ? !sheet.hidden : saved.inert;
      if(value===undefined)delete element.inert;else element.inert=value;
      if(element.id==='app' && sheet) {
        if(value)element.setAttribute('inert','');else element.removeAttribute('inert');
      } else if(saved.attribute===null)element.removeAttribute('inert');else element.setAttribute('inert',saved.attribute);
    }
    if(!session.scrollWasLocked)document.documentElement.classList.remove('doori-preview-open');
    session.layer.remove();
    restoreFocus(session);
  }
  function closePreview(session) {
    if(active!==session)return;
    if(session.native && session.dialog.open) {
      try {session.dialog.close();} catch {}
    }
    finish(session);
  }
  function openPreview() {
    if(active) {active.title.focus({preventScroll:true});return;}
    const layer=document.createElement('div');layer.id='dooriFirstSpacePreviewLayer';layer.className='doori-preview-layer';
    const dialog=document.createElement('dialog');dialog.id='dooriFirstSpacePreview';dialog.className='doori-first-preview';
    dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','dooriPreviewTitle');dialog.setAttribute('aria-describedby','dooriPreviewDescription');
    dialog.innerHTML='<div class="doori-preview-top"><div><p class="doori-preview-label">연결 후 미리보기</p><h2 id="dooriPreviewTitle" tabindex="-1">연결하면 이렇게 시작해요</h2></div><button class="remove" type="button" data-preview-close aria-label="미리보기 닫기">닫기 ✕</button></div>'+
      '<p id="dooriPreviewDescription" class="doori-preview-description">메뉴를 눌러 첫 화면을 둘러보세요.</p><div class="doori-preview-pane"></div>';
    layer.append(dialog);
    const session={layer,dialog,title:dialog.querySelector('#dooriPreviewTitle'),pane:dialog.querySelector('.doori-preview-pane'),trigger:document.activeElement,date:new Date(),view:'home',background:[],native:false,scrollWasLocked:document.documentElement.classList.contains('doori-preview-open')};
    active=session;
    session.keydown=event=>{
      if(active!==session || !['Escape','Tab'].includes(event.key))return;
      event.preventDefault();event.stopImmediatePropagation();
      if(event.key==='Escape')return closePreview(session);
      const focusable=buttons(session),index=focusable.indexOf(document.activeElement);
      if(!focusable.length)return session.title.focus();
      const next=index<0?(event.shiftKey?focusable.length-1:0):(index+(event.shiftKey?-1:1)+focusable.length)%focusable.length;
      focusable[next].focus();
    };
    session.focusin=event=>{
      if(active===session && !dialog.contains(event.target)) {event.stopImmediatePropagation();session.title.focus({preventScroll:true});}
    };
    document.addEventListener('keydown',session.keydown,true);
    document.addEventListener('focusin',session.focusin,true);
    dialog.addEventListener('cancel',event=>{event.preventDefault();event.stopImmediatePropagation();closePreview(session);});
    dialog.addEventListener('close',()=>finish(session));
    dialog.addEventListener('click',event=>{
      event.stopPropagation();
      const button=event.target.closest('button');
      if(button?.hasAttribute('data-preview-close'))closePreview(session);
      else if(button?.dataset.previewPage)showPage(session,button.dataset.previewPage);
      else if(event.target===dialog) {
        const bounds=dialog.getBoundingClientRect();
        if(event.clientX<bounds.left || event.clientX>bounds.right || event.clientY<bounds.top || event.clientY>bounds.bottom)closePreview(session);
      }
    });
    layer.addEventListener('click',event=>{if(event.target===layer)closePreview(session);});
    document.body.append(layer);
    showPage(session,'home',false);
    document.documentElement.classList.add('doori-preview-open');
    if(typeof dialog.showModal==='function') {
      try {dialog.showModal();session.native=true;} catch {}
    }
    if(!session.native) {
      layer.classList.add('doori-preview-fallback');dialog.setAttribute('open','');
      for(const element of Array.from(document.body.children)) {
        if(element===layer || ['SCRIPT','STYLE','LINK'].includes(element.tagName))continue;
        session.background.push({element,inert:element.inert,attribute:element.getAttribute('inert')});
        element.inert=true;element.setAttribute('inert','');
      }
    }
    session.title.focus({preventScroll:true});
  }
  actions.previewFirstSpace=openPreview;
})();
