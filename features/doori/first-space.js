// The empty first space lives on the landing page, without opening a sample room.
function dooriFirstSpaceContent(view) {
  const menus = [['diary','일기'],['album','사진 앨범'],['calendar','일정'],['location','위치 공유'],['radio','마음 보내기'],['wallet','가계부']];
  const avatar = name => '<div class="person"><div class="portrait initials" aria-hidden="true">'+name+'</div><b>'+name+'</b></div>';
  const empty = (name, title) => '<section class="paper doori-first-empty"><div class="doori-first-empty-icon" aria-hidden="true">'+icon(name)+'</div><h4>'+title+'</h4></section>';
  const date = new Date();
  const month = date.getFullYear()+'년 '+(date.getMonth()+1)+'월';
  if(view==='home')return '<section class="doori-room-hero" tabindex="-1" aria-label="둘만의 공간"><div class="pair">'+avatar('나')+'<span class="heartline" aria-hidden="true">♡</span>'+avatar('상대')+'</div><p class="doori-room-motto">우리 둘만의 이야기 ♡</p></section>'+
    '<div class="tiles">'+menus.map(([id,label])=>'<button class="tile" type="button" data-action="firstSpacePage" data-id="'+id+'">'+icon(id)+'<span>'+label+'</span></button>').join('')+'</div>'+
    '<section class="paper"><div class="row"><h3>다가오는 일정</h3><span class="schedule-count">0건</span></div><p class="emptymsg">아직 일정이 없어요.</p></section>';
  if(view==='diary')return '<p class="doori-first-date">'+date.toLocaleDateString('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'short'})+'</p>'+empty('diary','아직 일기가 없어요.');
  if(view==='album')return button('cycleRecords','생리·잠자리 기록','secondary doori-cycle-entry')+'<div class="subhead"><strong>전체 사진</strong><span class="small">0장</span></div>'+empty('album','아직 사진이 없어요.');
  if(view==='calendar') {
    let cells='일월화수목금토'.split('').map(label=>'<span class="weekday">'+label+'</span>').join('');
    cells+='<span class="day empty" aria-hidden="true"></span>'.repeat(new Date(date.getFullYear(),date.getMonth(),1).getDay());
    const count=new Date(date.getFullYear(),date.getMonth()+1,0).getDate();
    for(let number=1;number<=count;number++)cells+='<span class="day '+(number===date.getDate()?'today selected':'')+'"'+(number===date.getDate()?' aria-current="date"':'')+'>'+number+'</span>';
    return button('cycleRecords','생리·잠자리 기록','secondary doori-cycle-entry')+'<section class="paper"><h4>'+month+'</h4><div class="calendar doori-first-calendar" aria-label="'+month+' 달력, 일정 0건">'+cells+'</div></section><section class="paper"><h4>'+month+' 일정 · 0건</h4><p class="emptymsg">등록된 일정이 없어요.</p></section>';
  }
  if(view==='location')return '<section class="paper"><h4>둘의 위치 확인</h4><p class="doori-first-status">위치 공유 꺼짐</p>'+['나','상대'].map(name=>'<div class="entry"><div class="grow"><b>'+name+'</b><span class="small">공유 대기 중</span></div></div>').join('')+'</section>';
  if(view==='radio')return '<section class="heart-hero"><h4>마음을 전하는 순간 ♡</h4><div class="doori-first-heart" aria-hidden="true">'+icon('heart')+'</div></section><section class="paper"><div class="row"><h4>주고받은 마음</h4><span class="small">0개</span></div><p class="emptymsg">아직 마음 기록이 없어요.</p></section>';
  if(view==='wallet')return '<p class="doori-first-date">'+month+'</p><section class="paper"><div class="v4moneygrid"><div><span class="small">수입</span><b class="v4income">0원</b></div><div><span class="small">지출</span><b class="v4out">0원</b></div><div><span class="small">차액</span><b>0원</b></div></div><p class="doori-first-budget">공동 월 예산 · 미설정</p></section>'+empty('wallet','내역이 없어요.');
  return '';
}
function dooriFirstSpaceHome() { return dooriFirstSpaceContent('home'); }
actions.firstSpacePage = view => {
  const titles={home:'공간 홈',diary:'함께 쓰는 일기',album:'사진 앨범',calendar:'함께 보는 일정',location:'위치 공유',radio:'마음 보내기',wallet:'함께 쓰는 가계부'};
  const canvas=document.querySelector('#dooriFirstSpaceCanvas');
  if(!canvas || !Object.hasOwn(titles,view) || current!=='home' || !sheet.hidden || remote.pair || (remote.user && remote.spaces?.length))return;
  canvas.innerHTML=(view==='home'?'':'<button class="secondary doori-first-back" type="button" data-action="firstSpacePage" data-id="home">‹ 공간 홈으로</button><h3 class="doori-first-page-title" tabindex="-1">'+titles[view]+'</h3>')+dooriFirstSpaceContent(view);
  (canvas.querySelector('.doori-first-page-title') || canvas.querySelector('.doori-room-hero'))?.focus({preventScroll:true});
  window.scrollTo(0,0);
};
