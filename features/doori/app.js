
'use strict';
const $=s=>document.querySelector(s), page=$('#page'), sheet=$('#sheet'), body=$('#sheetbody');
// Reuse the original photo pack. Existing saved albums refer to its named photos.
const builtinPhotos = ['sunset','me','partner','diary','trip','date','anniv','daily','couple'];
const AS = Object.create(null);
const artReady = (async () => {
  try {
    const response = await fetch('/features/doori/design-v4.txt?v=20261204-photo-pack1', {credentials:'omit'});
    if (!response.ok) return;
    const pack = await response.text();
    const entries = pack.match(/^const AS=\{([^\r\n]+)\};$/m)?.[1] || '';
    const photoEntry = /([a-z]+):'(data:image\/jpeg;base64,[A-Za-z0-9+/]+=*)'/g;
    for (const [,name,value] of entries.matchAll(photoEntry)) {
      if (builtinPhotos.includes(name)) AS[name] = value;
    }
        for (const element of document.querySelectorAll('img[data-art]')) {
      if (AS[element.dataset.art]) element.src = AS[element.dataset.art];
    }
  } catch {
    // A connection failure loading the sample photos does not affect saved records.
  }
})();
const paths={home:'<path d="M3 11 12 3l9 8v10h-6v-6H9v6H3z"/>',diary:'<path d="M12 5C9 2 5 3 2 4v16c4-2 7-1 10 1 3-2 6-3 10-1V4c-3-1-7-2-10 1v16"/><path d="M5 8h4m-4 4h4m6-4h4m-4 4h4"/>',album:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="2"/><path d="m3 18 6-6 4 4 3-3 5 5"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6m10-6v6M3 10h18m-9 8-3-3a2 2 0 0 1 3-2 2 2 0 0 1 3 2z"/>',location:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="3"/>',radio:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/><path d="M3 12h5l2-3 3 6 2-3h6"/>',wallet:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 8l14-6v3m4 7h-6a3 3 0 0 0 0 6h6"/><path d="M16 15h.1"/>',more:'<circle cx="4" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="20" cy="12" r="1.5"/>',back:'<path d="m15 5-7 7 7 7"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',bell:'<path d="M18 8a6 6 0 0 0-12 0c0 8-3 8-3 10h18c0-2-3-2-3-10m-9 13h6"/>',plus:'<path d="M12 5v14M5 12h14"/>',mic:'<rect x="9" y="2" width="6" height="13" rx="3" fill="currentColor"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="m12 2 2 3 3 1 3-1 2 4-2 3 2 3-2 4-3-1-3 1-2 3-2-3-3-1-3 1-2-4 2-3-2-3 2-4 3 1 3-1z"/>',chart:'<path d="M3 21h18M6 17V9m6 8V3m6 14v-5"/>',coin:'<circle cx="12" cy="12" r="9"/><path d="m6 8 3 9 3-7 3 7 3-9M5 12h14"/>',heart:'<path d="M12 21 3.5 12.5a5.5 5.5 0 0 1 8-7.5l.5.6.5-.6a5.5 5.5 0 0 1 8 7.5z"/>',pin:'<path d="M12 2v20M2 12h20"/><circle cx="12" cy="12" r="7"/>',headset:'<path d="M3 13v-2a9 9 0 0 1 18 0v2M3 13h4v7H3zm14 0h4v7h-4z"/>',speaker:'<path d="M3 9h4l5-5v16l-5-5H3zm13-2a7 7 0 0 1 0 10m3-13a11 11 0 0 1 0 16"/>'};
function icon(n){return '<svg class="svg" viewBox="0 0 24 24" aria-hidden="true">'+(paths[n]||paths.heart)+'</svg>'}function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}function key(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}function parse(s){return new Date(s+'T00:00:00')}function fmt(s){let d=parse(s);return d.getFullYear()+'년 '+(d.getMonth()+1)+'월 '+d.getDate()+'일 ('+'일월화수목금토'[d.getDay()]+')'}function won(n){return Number(n).toLocaleString('ko-KR')+'원'}const now=new Date(),today=key(now), month=today.slice(0,7),uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2,10);function offset(n){let d=parse(today);d.setDate(d.getDate()+n);return key(d)}
const demo={profile:{me:'민준',partner:'지연',start:offset(-427),motto:'함께라서 더 특별한 하루 ♡'},diaries:[{id:'d1',date:today,title:'오늘도, 우리 ♡',text:'오늘은 같이 카페에 가서\n따뜻한 라떼도 마시고, 산책도 했어.\n별거 아닌 하루였는데도\n네가 함께라서 정말 행복했어 ♡',mood:'좋아요 😊',photo:'diary',comments:[{name:'지연',text:'나도 오늘 너무 좋았어 ♡ 다음엔 영화 보러 가자! 🎬'}]}],albums:[{id:'a1',title:'제주 여행',category:'여행',date:offset(-35),photo:'trip'},{id:'a2',title:'데이트',category:'데이트',date:offset(-10),photo:'date'},{id:'a3',title:'기념일',category:'기념일',date:offset(-7),photo:'anniv'},{id:'a4',title:'일상',category:'일상',date:offset(-3),photo:'daily'},{id:'a5',title:'우리 둘 ♡',category:'일상',date:today,photo:'couple'}],events:[{id:'e1',title:'제주 여행',date:offset(14),category:'계획'},{id:'e2',title:'생일',date:offset(23),category:'기념일'},{id:'e3',title:'우리 500일 ♡',date:offset(72),category:'기념일'}],expenses:[{id:'x1',title:'데이트(저녁)',amount:54000,date:today,payer:'me',category:'식사',kind:'공동'},{id:'x2',title:'카페',amount:12000,date:today,payer:'partner',category:'카페',kind:'공동'},{id:'x3',title:'영화',amount:28000,date:today,payer:'me',category:'문화',kind:'공동'}],goal:{title:'제주 여행',target:500000,saved:150000}};
let state;try{state=JSON.parse(localStorage.getItem('doori-v1'))||structuredClone(demo)}catch{state=structuredClone(demo)};let current='home',diaryDate=today,calDate=new Date(now.getFullYear(),now.getMonth(),1),selected=today,eventFilter='전체',albumFilter='전체',expenseFilter='전체',expenseMonth=month,loc=null,recording=null,stream=null,chunks=[],lastAudio=null,hold=false,recordRequest=false,stopRequested=false;
function save(){try{localStorage.setItem('doori-v1',JSON.stringify(state));return true}catch{toast('저장 공간이 부족하거나 이 브라우저의 저장 기능이 제한되어 있어요.');return false}}function toast(s){const el=$('#toast');el.textContent=s;el.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>el.hidden=true,2800)}function photo(x){if(typeof x!=='string')return '';if(Object.hasOwn(AS,x))return AS[x];return /^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(x)?x:''}
function img(x,cls='',alt=''){const src=photo(x);if(!src&&builtinPhotos.includes(x))return '<img class="'+esc(cls)+'" data-art="'+esc(x)+'" alt="'+esc(alt)+'">';return src?'<img class="'+esc(cls)+'" src="'+esc(src)+'" alt="'+esc(alt)+'">':''}
function person(which){return '<div class="person">'+img(which,'portrait',which==='me'?'나의 예시 프로필':'상대의 예시 프로필')+'<b>'+esc(state.profile[which])+' ♡</b></div>'}function pair(){return '<div class="pair">'+person('me')+'<div class="heartline">─♥─</div>'+person('partner')+'</div>'}function days(){return Math.max(1,Math.round((parse(today)-parse(state.profile.start))/86400000)+1)}function upcoming(){return state.events.filter(e=>e.date>=today).sort((a,b)=>a.date.localeCompare(b.date))}function dday(s){let d=Math.round((parse(s)-parse(today))/86400000);return d===0?'D-DAY':d>0?'D-'+d:'D+'+(-d)}function eventEmoji(c){return c==='기념일'?'💗':c==='계획'?'✈️':'📅'}function eventRow(e,editable=false){return '<div class="entry"><span>'+eventEmoji(e.category)+'</span><div class="grow"><b>'+esc(e.title)+'</b><span class="small">'+esc(e.date)+' · '+esc(e.category)+'</span></div><span class="dday">'+dday(e.date)+'</span>'+(editable?'<button class="remove" data-action="delEvent" data-id="'+e.id+'" aria-label="일정 삭제">삭제</button>':'')+'</div>'}const features=[['diary','함께 쓰는 일기'],['album','사진 앨범'],['calendar','일정관리'],['location','위치 확인'],['radio','두근두근'],['wallet','함께 쓰는 가계부']];const names={home:'오쭈다 같이♡',diary:'함께 쓰는 일기',album:'사진 앨범',calendar:'일정관리',location:'위치 확인',radio:'두근두근',wallet:'함께 쓰는 가계부',more:'더보기'};
if (Object.hasOwn(names, history.state?.dooriPage)) current = history.state.dooriPage;
history.replaceState({...history.state, dooriPage:current}, '');
function setPage(p, recordHistory=true) {
  if (!Object.hasOwn(names, p)) return;
  if (recordHistory && p !== current) {
    const url = new URL(location.href);
    if (p === 'date') url.searchParams.set('view','date');
    else if (current === 'date') {
      if (url.searchParams.get('view') === 'date') url.searchParams.delete('view');
      url.searchParams.delete('dateSpot');
      url.searchParams.delete('dateDrive');
      if (url.hash === '#date') url.hash = '';
    }
    const route = {...history.state, dooriPage:p};
    if (p==='date') route.dooriPlannerFrom=current;
    else delete route.dooriPlannerFrom;
    const address=url.pathname + url.search + url.hash;
    if(recordHistory==='replace') history.replaceState(route,'',address);
    else history.pushState(route,'',address);
  }
  current = p;
  render();
  window.scrollTo(0, 0);
}
function button(action,label,cls='pink'){return '<button class="'+cls+'" data-action="'+action+'">'+label+'</button>'}function tabList(list,active,action){return '<div class="tabs">'+list.map(v=>'<button class="tab '+(v===active?'on':'')+'" data-action="'+action+'" data-id="'+esc(v)+'" aria-pressed="'+(v===active)+'">'+esc(v)+'</button>').join('')+'</div>'}function arrow(action,label){return '<button class="icon-btn" data-action="'+action+'" aria-label="'+label+'">'+(label==='이전'?'‹':'›')+'</button>'}
paths.info = '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>';
// One visual language for every record view. These helpers never create record data.
Object.assign(paths, {
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6m10-6v6M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  send:'<path d="m21 3-7 18-4-7-7-4 18-7ZM10 14 21 3"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon:'<path d="M20 14A8.5 8.5 0 0 1 10 4a8.5 8.5 0 1 0 10 10Z"/>',
  message:'<path d="M21 11a8 8 0 0 1-8 8H7l-4 3V11a9 9 0 0 1 18 0Z"/><path d="M8 10h8m-8 4h5"/>',
  spark:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/>'
});
function dooriEmpty(kind,title,description,action,label) {
  return '<section class="doori-empty"><span class="doori-empty-symbol" aria-hidden="true">'+icon(kind)+'</span><h3>'+esc(title)+'</h3>'+(action?button(action,esc(label)):'')+'</section>';
}
function dooriHeartIcon(kind) {
  return icon(({morning:'sun',night:'moon',think:'message',custom:'mail',cheer:'spark',tired:'spark',help:'info',thanks:'spark',sorry:'message',hug:'heart',kiss:'heart',miss:'heart',love:'heart'})[kind]||'mail');
}

function render() {
  $('#heading').textContent = names[current];
  $('#left').innerHTML = icon(current === 'home' ? 'menu' : 'back');
  $('#left').setAttribute('aria-label', current === 'home' ? '메뉴' : '홈으로');
  const rightButton = {
    home:['bell','알림'], diary:['plus','일기 쓰기'], album:['plus','사진 추가'],
    calendar:['plus','일정 추가'], location:['info','위치 공유 안내'],
    radio:['settings','두근두근 설정'], wallet:['plus','지출 입력'], more:['settings','공간 설정']
  }[current];
  $('#right').innerHTML = icon(rightButton[0]);
  $('#right').setAttribute('aria-label', rightButton[1]);
  $('#nav').innerHTML = [['home','홈'],['diary','일기'],['album','앨범'],['calendar','일정'],['more','더보기']]
    .map(([p,n]) => {
      const active = current === p || p === 'more' && ['location','radio','wallet'].includes(current);
      return '<button data-page="'+p+'" class="'+(active?'active':'')+'"'+(active?' aria-current="page"':'')+'>'+icon(p)+esc(n)+'</button>';
    }).join('');
  page.className='page '+(current==='home'?'home':current==='radio'?'ptt-page':'');if(remote.user&&!remote.pair&&['diary','album','calendar','wallet'].includes(current)){
  page.innerHTML='<section class="paper"><h2>'+esc(names[current])+'</h2><p>연인을 연결하면 둘만의 기록을 함께 쓸 수 있어요.</p>'+button('account','연인 연결하기')+'</section>';
  return;
}const renders={home:renderHome,diary:renderDiary,album:renderAlbum,calendar:renderCalendar,location:renderLocation,radio:renderRadio,wallet:renderWallet,more:renderMore};renders[current]();}
function renderHome(){page.innerHTML='<div class="hero">'+pair()+'<div class="days">D+ '+days()+'일</div><div class="motto">“'+esc(state.profile.motto)+'”</div></div><p class="demo">오쭈다 같이 · 웹 체험판 / 예시 데이터</p><div class="tiles">'+features.map(([p,n])=>'<button class="tile" data-page="'+p+'">'+icon(p)+'<span>'+n+'</span></button>').join('')+'</div><section class="paper"><div class="row"><h2 style="margin:0">'+icon('calendar')+' 다가오는 일정</h2><span class="schedule-count">'+upcoming().length+'건</span></div>'+ (upcoming().slice(0,3).map(e=>eventRow(e)).join('')||'<p class="emptymsg">아직 일정이 없어요.</p>')+'</section><div class="dark-note">♡ 둘이 함께 기록하는 오늘, 내일, 그리고 더 오래.<br>체험판은 이 기기에만 저장됩니다. 실제 개인정보는 입력하지 마세요.</div>'}
function renderDiary(){const ds=state.diaries.filter(d=>d.date===diaryDate);page.innerHTML='<div class="subhead">'+arrow('prevDiary','이전')+'<strong>'+fmt(diaryDate)+'</strong>'+arrow('nextDiary','다음')+'</div>'+ds.map(d=>'<article class="paper">'+img(d.photo,'diary-photo','일기 사진')+'<h2 class="diary-title">'+esc(d.title)+'</h2><p style="white-space:pre-line">'+esc(d.text)+'</p><div class="moods"><div class="mood">💙 '+esc(state.profile.me)+'의 오늘 기분<br><b>'+esc(d.mood)+'</b></div><div class="mood">'+esc(state.profile.partner)+'의 오늘 기분<br><b>연결 후 공유</b></div></div>'+d.comments.map(c=>'<div class="comment"><div class="commentline">'+(remote.user?'':img(c.name===state.profile.me?'me':'partner','','예시 프로필'))+'<b>'+esc(c.name)+'</b></div><p>'+esc(c.text)+'</p></div>').join('')+'<form class="commentform" data-comment="'+d.id+'"><input name="comment" aria-label="댓글" placeholder="댓글 남기기..." required maxlength="400"><button class="pink" type="submit" aria-label="댓글 보내기">➤</button></form><div class="row" style="margin-top:12px"><button class="secondary" data-action="editDiary" data-id="'+d.id+'">수정</button><button class="remove" data-action="delDiary" data-id="'+d.id+'">삭제</button></div></article>').join('')+(!ds.length?'<section class="paper"><p class="emptymsg">둘의 오늘을 기록해 보세요 ♡</p></section>':'')+button('addDiary','＋ 오늘의 일기 쓰기')}
function renderAlbum(){let a=state.albums.filter(x=>albumFilter==='전체'||x.category===albumFilter);page.innerHTML=tabList(['전체','여행','데이트','일상','기념일'],albumFilter,'albumFilter')+'<div class="album-grid">'+a.map(x=>'<button class="album-card" data-action="viewAlbum" data-id="'+x.id+'">'+img(x.photo,'',x.title)+'<div class="album-label"><b>'+esc(x.title)+'</b><small>'+esc(x.date)+' · '+esc(x.category)+'</small></div></button>').join('')+'</div>'+(!a.length?'<div class="paper emptymsg">사진을 추가해 보세요.</div>':'')+'<div style="text-align:right;margin-top:17px">'+button('addPhoto','＋ 사진 추가')+'</div>'}
function renderCalendar(){let y=calDate.getFullYear(),m=calDate.getMonth(),start=new Date(y,m,1).getDay(),end=new Date(y,m+1,0).getDate(),items=state.events.filter(e=>e.date.startsWith(y+'-'+String(m+1).padStart(2,'0'))&&(eventFilter==='전체'||eventFilter===e.category)).sort((a,b)=>a.date.localeCompare(b.date));let daysHtml='일월화수목금토'.split('').map(d=>'<span class="weekday">'+d+'</span>').join('')+'<span class="day empty"></span>'.repeat(start);for(let d=1;d<=end;d++){let k=key(new Date(y,m,d));daysHtml+='<button class="day '+((start+d-1)%7===0?'sun ':'')+(k===today?'today ':'')+(k===selected?'selected ':'')+(items.some(e=>e.date===k)?'dot':'')+'" data-action="selectDay" data-id="'+k+'" aria-label="'+esc(fmt(k))+(items.some(e=>e.date===k)?', 일정 있음':'')+'" aria-pressed="'+(k===selected)+'"'+(k===today?' aria-current="date"':'')+'>'+d+'</button>'}page.innerHTML=tabList(['전체','약속','계획','기념일'],eventFilter,'eventFilter')+'<section class="paper"><div class="subhead" style="margin:0">'+arrow('prevMonth','이전')+'<strong>'+y+'년 '+(m+1)+'월</strong>'+arrow('nextMonth','다음')+'</div><div class="calendar">'+daysHtml+'</div><div class="row" style="margin-top:10px"><span class="small">선택: '+esc(selected)+'</span>'+button('addEvent','＋ 일정 추가')+'</div></section><section class="paper"><h2>'+(m+1)+'월 일정 ('+items.length+'건)</h2>'+ (items.map(e=>eventRow(e,true)).join('')||'<p class="emptymsg">등록된 일정이 없어요.</p>')+'</section>'}
function renderLocation(){page.innerHTML='<div class="tabs"><button class="tab on">실시간 위치</button><button class="tab" data-action="locationHelp">위치 공유 안내</button></div><div class="map"><svg viewBox="0 0 360 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="360" height="320" fill="#e9ecd9"/><path d="M-20 240Q100 140 160 185T380 70" stroke="#a7cfe6" stroke-width="52" fill="none"/><g stroke="#fff" fill="none" stroke-width="8"><path d="M-5 18 360 240M-15 110 310 330M50 -5 380 170M-5 290 250 0M60 330 340 -10M200 330 380 100"/><path d="M0 52 360 95M5 265 360 285M105 0 70 320M230 0 255 320" stroke-width="5"/></g><g stroke="#f3cc79" fill="none" stroke-width="4"><path d="M-10 310 370 32M-5 60 365 265"/></g><g fill="#b8d7ad"><rect x="22" y="34" width="43" height="32" rx="6"/><rect x="275" y="224" width="65" height="30" rx="8"/><rect x="143" y="78" width="35" height="23" rx="5"/></g></svg><span class="map-note">지도 디자인 예시 · 실시간 위치 아님</span><span class="map-mark" style="left:70%;top:35%">♡ 연인</span><span class="map-mark second" style="left:30%;top:69%">나</span></div><section class="paper" style="margin-top:13px"><div class="entry">'+img('me','', '예시 프로필').replace('<img ','<img style="width:42px;height:42px;border-radius:50%;flex:none" ')+'<div class="grow"><b>'+esc(state.profile.me)+'</b><span class="small">'+(loc?'현재 좌표: '+loc.lat.toFixed(5)+', '+loc.lng.toFixed(5):'위치 권한을 허용하면 확인 가능')+'</span></div></div><div class="entry">'+img('partner','','예시 프로필').replace('<img ','<img style="width:42px;height:42px;border-radius:50%;flex:none" ')+'<div class="grow"><b>'+esc(state.profile.partner)+'</b><span class="small">연인 연결 전 · 위치 공유 안 됨</span></div></div><div class="row" style="margin-top:14px">'+button('myLocation','내 위치 확인')+(loc?button('openMap','실제 지도','secondary'):'')+'</div><p class="privacy">위치 확인을 누를 때만 기기의 권한을 요청합니다. 이 체험판은 위치를 서버에 보내거나 상대에게 공유하지 않습니다.</p></section>'}
function renderRadio(){renderHearts()}
function renderWallet(){let all=state.expenses.filter(e=>e.date.startsWith(expenseMonth)),show=all.filter(e=>expenseFilter==='전체'||expenseFilter==='공동'&&e.kind==='공동'||expenseFilter==='me'&&e.payer==='me'||expenseFilter==='partner'&&e.payer==='partner'),sum=x=>x.reduce((a,e)=>a+Number(e.amount),0),tabs=[['전체','전체'],['공동','공동'],['me',state.profile.me],['partner',state.profile.partner]];page.innerHTML='<div class="subhead">'+arrow('prevWallet','이전')+'<strong>'+expenseMonth.slice(0,4)+'년 '+Number(expenseMonth.slice(5))+'월</strong>'+arrow('nextWallet','다음')+'</div><div class="tabs">'+tabs.map(([v,n])=>'<button class="tab '+(expenseFilter===v?'on':'')+'" data-action="expenseFilter" data-id="'+v+'">'+esc(n)+'</button>').join('')+'</div><section class="paper summary"><div><span class="small">이번 달 지출</span><div class="money">'+won(sum(show))+'</div></div><div class="money-sub">💗 공동 지출<br><b>'+won(sum(all.filter(e=>e.kind==='공동')))+'<br></b>💙 개인 지출<br><b>'+won(sum(all.filter(e=>e.kind==='개인')))+'</b></div></section><section class="paper">'+(show.length?show.sort((a,b)=>b.date.localeCompare(a.date)).map(e=>'<div class="entry"><span style="font-size:21px">'+({식사:'🍽️',카페:'☕',문화:'🎬',여행:'✈️',선물:'🎁',기타:'💰'}[e.category]||'💰')+'</span><div class="grow"><b>'+esc(e.title)+'</b><span class="small">'+esc(e.date)+' · '+esc(e.kind)+' · '+esc(state.profile[e.payer])+' 결제</span></div><span class="amount">'+won(e.amount)+'</span><button class="remove" data-action="delExpense" data-id="'+e.id+'">삭제</button></div>').join(''):'<p class="emptymsg">지출 내역이 없습니다.</p>')+'</section><section class="paper actions"><button data-action="addExpense">'+icon('plus')+'지출 입력</button><button data-action="settle">'+icon('coin')+'정산하기</button><button data-action="goal">'+icon('heart')+'목표 저축</button><button data-action="stats">'+icon('chart')+'통계 보기</button></section><div class="dark-note">개인/공동 지출 구분을 지원합니다. 체험판은 내 기기에만 저장되며 다른 사용자와 공유하지 않습니다.</div>'}
function renderMore(){page.innerHTML='<section class="paper"><div class="row">'+(remote.user?'':img('me','','프로필')).replace('<img ','<img style="width:52px;height:52px;border-radius:50%;flex:none" ')+'<div style="flex:1"><b>'+esc(state.profile.me)+' ♥ '+esc(state.profile.partner)+'</b><p class="small" style="margin:4px 0">D+ '+days()+'일 · '+(remote.pair?'커플 연결됨':remote.user?'연결 전':'체험 공간')+'</p></div>'+button('profile','설정','secondary')+'</div></section><div class="moregrid">'+features.map(([p,n])=>'<button data-page="'+p+'">'+icon(p)+n+'</button>').join('')+'<button data-action="profile">'+icon('settings')+'공간 설정</button><button data-action="reset">'+icon('heart')+'예시 데이터 초기화</button></div><p class="muted" style="margin-top:18px">오쭈다 같이 v0.1 · 디자인 체험판<br>서버 연결, 초대, 동기화는 아직 적용되지 않았습니다.</p>'}
let sheetTrigger, sheetInitialValues = '', sheetContext = null;
function sheetFormValues() {
  return JSON.stringify(Array.from(body.querySelectorAll('form input, form textarea, form select'))
    .map(input => [input.name, input.value, input.checked]));
}
function hasUnsavedSheetChanges() {
  return !sheet.hidden && sheetFormValues() !== sheetInitialValues;
}
function canDismissSheet() {
  return !hasUnsavedSheetChanges() || confirm('작성 중인 내용이 있어요. 저장하지 않고 닫을까요?');
}
function dismissSheet() {
  if (canDismissSheet()) {
    close();
    if (typeof dooriResumeInvite === 'function') dooriResumeInvite();
  }
}
function openSheet(title, content) {
  sheetContext = dooriRecordContext();
  if (sheet.hidden) sheetTrigger = document.activeElement;
  body.innerHTML = '<div class="row"><h2 id="sheetTitle">'+esc(title)+'</h2><button class="remove" data-action="close">닫기 ✕</button></div>'+content;
  sheet.hidden = false;
  $('#app').inert = true;
  document.documentElement.classList.add('sheet-open');
  sheetInitialValues = sheetFormValues();
  (body.querySelector('input:not([type=file]),textarea,select') || body.querySelector('button') || body).focus();
}
function close() {
  sheet.hidden = true;
  body.innerHTML = '';
  $('#app').inert = false;
  document.documentElement.classList.remove('sheet-open');
  if (sheetTrigger?.isConnected) sheetTrigger.focus();
  sheetTrigger = null;
  sheetInitialValues = '';
}
window.addEventListener('popstate', event => {
  const nextPage = event.state?.dooriPage;
  if (!Object.hasOwn(names, nextPage)) return;
  if (!canDismissSheet()) {
    history.pushState({...history.state, dooriPage:current}, '');
    return;
  }
  close();
  setPage(nextPage, false);
});
window.addEventListener('beforeunload', event => {
  if (!hasUnsavedSheetChanges()) return;
  event.preventDefault();
  event.returnValue = '';
});
function dooriRecordContext() {
  return typeof dooriContext === 'function' ? dooriContext() : {userId:remote.user?.id || null, pairId:remote.pair?.id || null};
}
function dooriRecordContextCurrent(context) {
  return typeof dooriSameContext === 'function' ? dooriSameContext(context) :
    context.userId === (remote.user?.id || null) && context.pairId === (remote.pair?.id || null);
}
function dooriRecordAudience() {
  return remote.pair ? '<p class="doori-record-audience">'+esc(remote.pair.partner.name)+'님과 쓰는 공간에 저장해요.</p>' :
    '<p class="doori-record-audience">체험 기록 · 이 기기에만 저장해요.</p>';
}
function form(title, fields, callback) {
  return v4SaveForm(title, fields, callback, 'form');
}
function field(n,label,value='',type='text',extra=''){return '<label for="f_'+n+'">'+esc(label)+'</label><input id="f_'+n+'" name="'+n+'" type="'+type+'" value="'+esc(value)+'" '+extra+' required>'}function select(n,label,opts,v){return '<label for="f_'+n+'">'+esc(label)+'</label><select id="f_'+n+'" name="'+n+'">'+opts.map(([a,b])=>'<option value="'+esc(a)+'" '+(a===v?'selected':'')+'>'+esc(b)+'</option>').join('')+'</select>'}function choices(xs){return xs.map(x=>[x,x])}function diaryForm(id){let d=state.diaries.find(x=>x.id===id)||{date:diaryDate,title:'',text:'',mood:'좋아요 😊',comments:[]};form(id?'일기 수정':'함께 쓰는 일기 쓰기',field('date','날짜',d.date,'date')+field('title','제목',d.title,'text','maxlength="80"')+'<label for="f_text">일기 내용</label><textarea id="f_text" name="text" required maxlength="3000" placeholder="오늘 함께한 일은?">'+esc(d.text)+'</textarea>'+select('mood','오늘 기분',choices(['좋아요 😊','행복해요 ♡','보고 싶어요','평범해요','속상해요']),d.mood)+select('photo','앨범 사진 첨부',[['','사진 없음'],...state.albums.map(a=>[a.photo,a.title]),...(d.photo&&!state.albums.some(a=>a.photo===d.photo)?[[d.photo,'기존 사진']]:[])],d.photo||''),v=>{if(id)Object.assign(d,v);else state.diaries.unshift({...v,id:uid(),comments:[]});diaryDate=v.date})}function eventForm(){form('일정 추가',field('title','일정 이름','','text','maxlength="80"')+field('date','날짜',selected,'date')+select('category','종류',choices(['약속','계획','기념일']),'약속'),v=>{state.events.push({...v,id:uid()});selected=v.date;calDate=parse(v.date.slice(0,7)+'-01')})}function expenseForm(){form('지출 입력',field('title','지출 내용','','text','maxlength="80"')+field('amount','금액(원)','','number','min="1" max="1000000000" step="1"')+field('date','날짜',today,'date')+select('category','분류',choices(['식사','카페','문화','여행','선물','기타']),'식사')+select('payer','결제한 사람',[['me',state.profile.me],['partner',state.profile.partner]],'me')+select('kind','공동/개인 지출',choices(['공동','개인']),'공동'),v=>{if(remote.user&&v.kind==='개인')v.payer='me';state.expenses.push({...v,amount:Number(v.amount),id:uid()});expenseMonth=v.date.slice(0,7)})}function monthShift(s,n){let d=parse(s+'-01');d.setMonth(d.getMonth()+n);return key(d).slice(0,7)}
let recordWritePending = false;
async function removeItem(list, id) {
  if (remote.busy || recordWritePending) return;
  const operationState = state;
  const items = operationState[list];
  const index = items.findIndex(item => item.id === id);
  if (index < 0) return toast('기록을 찾을 수 없어요. 목록을 다시 확인해 주세요.');
  if (!confirm('이 기록을 삭제할까요?')) return;
  const removed = items[index];
  const remaining = items.filter(item => item.id !== id);
  const userId = remote.user?.id || null, pairId = remote.pair?.id || null;
  const context = dooriRecordContext();
  const sameAccount = () => dooriRecordContextCurrent(context) && (remote.user?.id || null) === userId && (remote.pair?.id || null) === pairId;
  const trigger = document.activeElement;
  const disableTrigger = trigger?.tagName === 'BUTTON' && trigger.dataset.id === id;
  const wasDisabled = trigger?.disabled;
  function rollback() {
    if (state !== operationState || !sameAccount() || state[list] !== remaining) return;
    if (!remaining.some(item => item.id === id)) remaining.splice(Math.min(index, remaining.length), 0, removed);
  }
  recordWritePending = true;
  if (disableTrigger) trigger.disabled = true;
  try {
    operationState[list] = remaining;
    if (!await save()) {
      rollback();
      return;
    }
    if (sameAccount() && (userId || state === operationState)) {
      close(); render(); toast('삭제했어요');
    }
  } catch {
    rollback();
    if (sameAccount()) toast('삭제 내용을 저장하지 못했어요. 다시 시도해 주세요.');
  } finally {
    recordWritePending = false;
    if (disableTrigger) trigger.disabled = wasDisabled;
  }
}
const actions={close:dismissSheet,prevDiary:()=>{let d=parse(diaryDate);d.setDate(d.getDate()-1);diaryDate=key(d);render()},nextDiary:()=>{let d=parse(diaryDate);d.setDate(d.getDate()+1);diaryDate=key(d);render()},addDiary:()=>diaryForm(),editDiary:diaryForm,delDiary:id=>removeItem('diaries',id),albumFilter:v=>{albumFilter=v;render()},viewAlbum:id=>{let a=state.albums.find(x=>x.id===id);if(a)openSheet(a.title,img(a.photo,'',a.title)+'<p>'+esc(a.date)+' · '+esc(a.category)+'</p><button class="secondary" data-action="delAlbum" data-id="'+a.id+'">사진 삭제</button>')},delAlbum:id=>removeItem('albums',id),addPhoto:()=>$('#photoInput').click(),eventFilter:v=>{eventFilter=v;render()},prevMonth:()=>{calDate.setMonth(calDate.getMonth()-1);selected=key(calDate);render()},nextMonth:()=>{calDate.setMonth(calDate.getMonth()+1);selected=key(calDate);render()},selectDay:v=>{selected=v;render()},addEvent:eventForm,delEvent:id=>removeItem('events',id),myLocation:()=>{if(!navigator.geolocation)return toast('이 브라우저에서 위치를 지원하지 않아요.');navigator.geolocation.getCurrentPosition(p=>{loc={lat:p.coords.latitude,lng:p.coords.longitude};if(current==='location')render();toast('내 위치를 확인했어요')},()=>toast('위치 확인 실패 · 기기 위치 권한을 확인해 주세요.'),{enableHighAccuracy:true,timeout:12000,maximumAge:0})},openMap:()=>{if(loc)window.open('https://www.openstreetmap.org/?mlat='+loc.lat+'&mlon='+loc.lng+'#map=16/'+loc.lat+'/'+loc.lng,'_blank','noopener,noreferrer')},locationHelp:()=>openSheet('위치 공유 안내','<p class="privacy">실제 서비스에서는 양쪽의 명시적 동의 후에만 위치를 공유하며, 어느 한쪽이 언제든 즉시 중지할 수 있도록 설계합니다. 현재는 서버와 연결되지 않았습니다.</p>'),radioHelp:()=>heartSettings(),prevWallet:()=>{expenseMonth=monthShift(expenseMonth,-1);render()},nextWallet:()=>{expenseMonth=monthShift(expenseMonth,1);render()},expenseFilter:v=>{expenseFilter=v;render()},addExpense:expenseForm,delExpense:id=>removeItem('expenses',id),settle:()=>{let shared=state.expenses.filter(e=>e.kind==='공동'&&e.date.startsWith(expenseMonth)),me=shared.filter(e=>e.payer==='me').reduce((a,e)=>a+e.amount,0),p=shared.filter(e=>e.payer==='partner').reduce((a,e)=>a+e.amount,0),due=Math.round(Math.abs(me-p)/2);openSheet('이번 달 공동 지출 정산','<div class="paper"><p>'+esc(state.profile.me)+' 결제: <b>'+won(me)+'</b></p><p>'+esc(state.profile.partner)+' 결제: <b>'+won(p)+'</b></p><p>50:50 기준 · '+(due?esc(state.profile[me>p?'partner':'me'])+' → '+esc(state.profile[me>p?'me':'partner'])+' <b>'+won(due)+'</b>':'정산할 금액이 없어요')+'</p></div>')},goal:()=>{let g=state.goal;form('목표 저축',field('title','저축 목표',g.title)+field('target','목표 금액',g.target,'number','min="1" step="1"')+field('saved','현재 모은 금액',g.saved,'number','min="0" step="1"')+'<p class="privacy">달성률 '+Math.min(100,Math.round(g.saved/g.target*100))+'%</p><progress style="width:100%;accent-color:var(--rose)" value="'+g.saved+'" max="'+g.target+'"></progress>',v=>state.goal={title:v.title,target:Number(v.target),saved:Number(v.saved)})},stats:()=>{let rows=Object.entries(state.expenses.filter(e=>e.date.startsWith(expenseMonth)).reduce((a,e)=>(a[e.category]=(a[e.category]||0)+e.amount,a),{})).sort((a,b)=>b[1]-a[1]),total=rows.reduce((a,[k,v])=>a+v,0);openSheet('월별 소비 통계',rows.map(([k,v])=>'<div style="margin:14px 0"><div class="row"><b>'+esc(k)+'</b><span>'+won(v)+'</span></div><div style="height:9px;background:var(--line);border-radius:8px;margin-top:7px"><div style="width:'+v/total*100+'%;height:100%;border-radius:8px;background:var(--rose)"></div></div></div>').join('')||'<p>아직 지출이 없어요.</p>')},profile:()=>form('공간 설정',field('me','내 이름',state.profile.me,'text','maxlength="16"')+field('partner','상대 이름',state.profile.partner,'text','maxlength="16"')+field('start','함께 기록하기 시작한 날',state.profile.start,'date','max="'+today+'"')+field('motto','둘만의 한마디',state.profile.motto,'text','maxlength="60"'),v=>state.profile=v),reset:()=>{if(confirm('내 기기에 저장된 오쭈다 같이 체험 데이터를 모두 초기화할까요?')){state=structuredClone(demo);save();render();toast('초기화했어요')}}};
document.addEventListener('click',e=>{let b=e.target.closest('button[data-page],button[data-action]');if(!b)return;if(b.dataset.page){setPage(b.dataset.page)}else actions[b.dataset.action]?.(b.dataset.id)});document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.dataset.comment) return;
  event.preventDefault();
  if (remote.busy || recordWritePending) return;
  const value = String(new FormData(form).get('comment') || '').trim();
  if (!value) return;
  const operationState = state;
  const entry = operationState.diaries.find(item => item.id === form.dataset.comment);
  if (!entry) return toast('일기를 찾을 수 없어요. 목록을 다시 확인해 주세요.');
  const userId = remote.user?.id || null, pairId = remote.pair?.id || null;
  const context = dooriRecordContext();
  const sameAccount = () => dooriRecordContextCurrent(context) && (remote.user?.id || null) === userId && (remote.pair?.id || null) === pairId;
  const comment = {name:operationState.profile.me, text:value, ...(userId ? {user:userId} : {})};
  const pendingComments = [...(entry.comments || []), comment];
  const submit = form.querySelector('button[type="submit"]');
  const wasDisabled = submit?.disabled;
  function rollback() {
    if (state !== operationState || !sameAccount() || !state.diaries.includes(entry) || entry.comments !== pendingComments) return;
    const index = pendingComments.indexOf(comment);
    if (index >= 0) pendingComments.splice(index, 1);
  }
  recordWritePending = true;
  if (submit) submit.disabled = true;
  try {
    entry.comments = pendingComments;
    if (!await save()) {
      rollback();
      return;
    }
    if (sameAccount() && (userId || state === operationState) && form.isConnected) render();
  } catch {
    rollback();
    if (sameAccount()) toast('댓글을 저장하지 못했어요. 다시 보내 주세요.');
  } finally {
    recordWritePending = false;
    if (submit) submit.disabled = wasDisabled;
  }
});$('#left').onclick=()=>{setPage(current==='home'?'more':'home')};$('#right').onclick=()=>({home:()=>openSheet('다가오는 일정',upcoming().map(e=>'<div class="entry"><div class="grow"><b>'+esc(e.title)+'</b><span class="small">'+e.date+'</span></div><span class="dday">'+dday(e.date)+'</span></div>').join('')||'<p>예정된 일정이 없어요.</p>'),diary:()=>diaryForm(),album:actions.addPhoto,calendar:eventForm,location:actions.locationHelp,radio:actions.radioHelp,wallet:expenseForm,more:actions.profile}[current])();sheet.addEventListener('click', event => { if (event.target === sheet) dismissSheet(); });
document.addEventListener('keydown', event => {
  if (sheet.hidden) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    dismissSheet();
    return;
  }
  if (event.key !== 'Tab') return;
  const focusable = Array.from(body.querySelectorAll('button, input, textarea, select, a[href], [tabindex]'))
    .filter(element => element.tabIndex >= 0 && !element.disabled && element.getClientRects().length);
  const first = focusable[0], last = focusable[focusable.length - 1];
  if (!first) {
    event.preventDefault();
    body.focus();
    return;
  }
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !body.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !body.contains(active))) {
    event.preventDefault();
    first.focus();
  }
});
function readPhoto(f){return new Promise((resolve,reject)=>{let r=new FileReader();r.onerror=reject;r.onload=()=>{let im=new Image();im.onerror=reject;im.onload=()=>{let c=document.createElement('canvas'),scale=Math.min(1,1000/Math.max(im.width,im.height));c.width=Math.round(im.width*scale);c.height=Math.round(im.height*scale);c.getContext('2d').drawImage(im,0,0,c.width,c.height);resolve(c.toDataURL('image/jpeg',.76))};im.src=r.result};r.readAsDataURL(f)})}$('#photoInput').onchange=async e=>{const files=Array.from(e.target.files).slice(0,10);e.target.value='';if(!files.length)return;try{const photos=await Promise.all(files.map(readPhoto));form('사진 추가',field('title','앨범 제목','우리의 추억','text','maxlength="80"')+select('category','분류',choices(['여행','데이트','일상','기념일']),'일상')+field('date','날짜',today,'date'),v=>{state.albums.unshift(...photos.map((p,i)=>({...v,id:uid(),title:v.title+(photos.length>1?' '+(i+1):''),photo:p})));albumFilter='전체'})}catch{toast('사진을 불러올 수 없어요. 다른 사진을 선택해 주세요.')}};

const remote={enabled:false,user:null,pair:null,spaces:[],snap:null,busy:false,watch:null,point:null,timer:null,voiceTimer:null};
const blank=()=>({profile:{me:'나',partner:'상대',start:today,motto:'우리 둘만의 이야기 ♡'},diaries:[],albums:[],events:[],expenses:[],goal:{title:'우리의 목표',target:100000,saved:0}});
function demoState(){try{return JSON.parse(localStorage.getItem('doori-v1'))||structuredClone(demo)}catch{return structuredClone(demo)}}
let api;
function clearLoc(){if(remote.watch!==null)navigator.geolocation.clearWatch(remote.watch);remote.watch=null;clearInterval(remote.timer);remote.timer=null;remote.point=null;loc=null}
function clearVoice(){clearHeartNotice()}
function settlementPrimary() {
  return remote.user.id < remote.pair.partner.id;
}
function myRatio(ratio) {
  return settlementPrimary() ? ratio : 100 - ratio;
}

function apply(s) {
  const previousPair = remote.pair?.id;
  const previousUser = remote.user?.id;
  remote.user = s.user;
  remote.pair = s.pair;
  remote.spaces = Array.isArray(s.spaces) ? s.spaces : [];
  remote.snap = s;
  if (previousPair !== s.pair?.id || previousUser !== s.user?.id) {
    if (typeof dooriResetSpaceView === 'function') dooriResetSpaceView();
    clearLoc();
    clearVoice();
    close();
  }
  if (seenPair !== s.pair?.id) {
    seenPair = s.pair?.id || null;
    seenIds = new Set((s.hearts || []).map(heart => heart.id));
  }
  if (remote.watch !== null && !s.location?.mine) clearLoc();

  const view = blank();
  view.profile.me = s.user.name;
  view.profile.partner = s.pair?.partner.name || '상대';
  view.budgets = {};
  view.settlements = {};
  for (const row of s.pair ? (s.records || []) : []) {
    const data = structuredClone(row.data);
    switch (row.kind) {
      case 'settings':
        if (data.start) view.profile.start = data.start;
        if (typeof data.motto === 'string') view.profile.motto = data.motto;
        break;
      case 'goal':
        view.goal = data;
        break;
      case 'budget':
        view.budgets[row.id] = data.amount;
        break;
      case 'settlement':
        view.settlements[row.id] = {ratio: myRatio(data.ratio)};
        break;
      case 'diaries':
        data.comments = (data.comments || []).map(c => ({
          ...c, name: c.user === s.user.id ? s.user.name : c.user === s.pair?.partner.id ? s.pair.partner.name : '이전 기록'
        }));
        view.diaries.push({...data, id: row.id});
        break;
      case 'expenses':
        if (data.kind === '개인' && data.payer !== s.user.id) break;
        data.payer = data.payer === s.user.id ? 'me' : 'partner';
        view.expenses.push({...data, id: row.id});
        break;
      case 'albums':
      case 'events':
        view[row.kind].push({...data, id: row.id});
        break;
    }
  }
  state = view;
}
function account(){if(!remote.enabled){openSheet('커플 연결','<p class="privacy">웹 디자인 체험판입니다. 실제 커플 연결은 정식 서버 배포 후 사용할 수 있어요. 실제 개인정보는 입력하지 마세요.</p>');return}if(!remote.user){openSheet('오쭈다 같이 시작하기','<form id="accountForm"><label>이메일</label><input name="email" type="email" required><label>비밀번호 (10자 이상)</label><input name="password" type="password" required minlength="10" maxlength="128"><label>이름 (가입 시)</label><input name="name" maxlength="16"><p class="privacy">개발용 계정입니다. 실제 개인정보와 다른 서비스 비밀번호는 사용하지 마세요.</p><button class="pink" type="submit" value="login">로그인</button><button class="secondary" type="submit" value="register">테스트 계정 만들기</button></form>');$('#accountForm').onsubmit=async e=>{e.preventDefault();if(remote.busy)return;remote.busy=true;try{apply(await api(e.submitter.value,Object.fromEntries(new FormData(e.target))));close();render();account()}catch(x){toast(x.message)}finally{remote.busy=false}};return}if(!remote.pair){openSheet('연인 연결하기','<p class="privacy">내 초대 코드를 직접 전달하거나 상대방의 코드를 입력하세요. 코드는 15분간 한 번만 사용할 수 있습니다.</p><button class="pink" data-action="invite">초대 코드 만들기</button><div id="inviteResult"></div><form id="joinForm"><label>연인의 초대 코드</label><input name="code" required maxlength="128"><button class="pink" type="submit">동의하고 커플 연결</button></form><button class="secondary" data-action="logout">로그아웃</button>');$('#joinForm').onsubmit=async e=>{e.preventDefault();if(remote.busy)return;remote.busy=true;try{apply(await api('join',{code:new FormData(e.target).get('code').trim()}));close();render();toast('둘이 연결되었어요 ♡')}catch(x){toast(x.message)}finally{remote.busy=false}};return}openSheet('커플 연결 관리','<div class="paper"><b>'+esc(remote.user.name)+' ♡ '+esc(remote.pair.partner.name)+'</b><p>연결 완료</p></div><p class="privacy">연결 해제하면 두 사람의 공동 기록과 이 공간에 기록한 개인 지출, 위치 및 마음 기록이 서버에서 삭제됩니다.</p><button class="secondary" data-action="unpair">커플 연결 해제</button><button class="secondary" data-action="logout">로그아웃</button>')}
function canonical(view) {
  const records = [];
  for (const kind of ['diaries', 'albums', 'events', 'expenses']) {
    for (const {id, ...values} of view[kind]) {
      const data = structuredClone(values);
      if (kind === 'expenses') {
        data.payer = data.payer === 'me' ? remote.user.id : remote.pair.partner.id;
      }
      if (kind === 'diaries') {
        data.comments = (data.comments || []).map(c => {
          const {name, ...entry} = c;
          return entry;
        });
      }
      records.push({kind, id, data});
    }
  }
  records.push({kind:'settings', id:'settings', data:{start:view.profile.start, motto:view.profile.motto}});
  records.push({kind:'goal', id:'goal', data:view.goal});
  for (const [id, amount] of Object.entries(view.budgets || {})) {
    records.push({kind:'budget', id, data:{amount}});
  }
  for (const [id, item] of Object.entries(view.settlements || {})) {
    records.push({kind:'settlement', id, data:{ratio:myRatio(item.ratio)}});
  }
  return records;
}

const saveLocal = save;
save = async function (context = dooriRecordContext()) {
  if (!dooriRecordContextCurrent(context)) return false;
  if (!remote.user) return saveLocal();
  if (!remote.pair) {
    apply(remote.snap);
    account();
    return false;
  }
  if (remote.busy) {
    apply(remote.snap);
    toast('현재 저장을 마친 뒤 다시 시도해 주세요.');
    return false;
  }
  remote.busy = true;
  const snapshot = remote.snap;
  const pairId = remote.pair.id;
  const intended = state;
  const sameAccount = () => dooriRecordContextCurrent(context) && remote.pair?.id === pairId && remote.user?.id === snapshot.user.id;
  try {
    apply(snapshot);
    const before = canonical(state);
    const keyFor = r => r.kind + ':' + r.id;
    const prior = new Map(before.map(r => [keyFor(r), r]));
    const saved = new Map(snapshot.records.map(r => [keyFor(r), r]));
    const after = canonical(intended);
    const remaining = new Set(after.map(keyFor));
    const updates = [];
    for (const item of after) {
      const key = keyFor(item);
      if (JSON.stringify(prior.get(key)?.data) !== JSON.stringify(item.data)) {
        updates.push({...item, rev:saved.get(key)?.rev || 0});
      }
    }
    for (const item of before) {
      const key = keyFor(item);
      if (!remaining.has(key) && saved.has(key)) {
        updates.push({id:item.id, kind:item.kind, rev:saved.get(key).rev, delete:true});
      }
    }
    let result = updates.length ? await api('sync', {pair_id:pairId, ops:updates}) : snapshot;
    if (!sameAccount()) return false;
    if (intended.profile.me !== snapshot.user.name) {
      result = await api('profile', {pair_id:pairId, name:intended.profile.me});
    }
    if (!sameAccount()) return false;
    apply(result);
    return true;
  } catch (error) {
    if (!sameAccount()) return false;
    let latest;
    try { latest = await api('state', {pair_id:pairId}); } catch { latest = snapshot; }
    if (!sameAccount() || latest.user?.id !== snapshot.user.id) return false;
    apply(latest);
    close();
    render();
    toast(error.message);
    return false;
  } finally {
    if (sameAccount()) remote.busy = false;
  }
};
async function stopShare(){let id=remote.pair?.id;clearLoc();if(id)try{let s=await api('location',{pair_id:id,mode:'off'});if(remote.pair?.id===id)remote.snap.location=s.location}catch{toast('연결 실패 · 마지막 위치는 2분 후 만료돼요.')}if(current==='location')render()}
async function sendPoint(){if(!remote.pair||!remote.point||remote.watch===null||document.hidden)return;let id=remote.pair.id;try{let s=await api('location',{pair_id:id,mode:'point',...remote.point});if(remote.pair?.id===id&&remote.watch!==null){remote.snap.location=s.location;if(current==='location')render()}}catch(e){clearLoc();toast(e.message);if(current==='location')render()}}
async function startShare(){if(!remote.pair)return account();if(!navigator.geolocation)return toast('위치 공유를 지원하지 않아요.');if(!confirm('양쪽 모두 켰을 때만 내 위치가 상대에게 공유됩니다. 동의할까요?'))return;try{let s=await api('location',{pair_id:remote.pair.id,mode:'on'});remote.snap.location=s.location;remote.watch=navigator.geolocation.watchPosition(p=>{remote.point={lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy};sendPoint()},()=>{stopShare();toast('위치 권한을 확인해 주세요.')},{enableHighAccuracy:true,maximumAge:10000,timeout:15000});remote.timer=setInterval(sendPoint,25000);render()}catch(e){toast(e.message)}}
function visiblePoints() {
  const l = remote.snap?.location;
  if (!remote.pair || !l?.mine || !l.theirs) return [];
  return l.points.filter(p => Date.now()/1000 - p.updated < 120);
}
function locView(){let l=remote.snap.location;let ps=visiblePoints();let a=ps.find(x=>x.user_id===remote.user.id),b=ps.find(x=>x.user_id===remote.pair.partner.id);function item(p,name,w){return '<div class="entry"><div class="grow"><b>'+esc(name)+'</b><span class="small">'+(p?'갱신 '+new Date(p.updated*1000).toLocaleTimeString('ko-KR')+' · 정확도 약 '+Math.round(p.accuracy)+'m':'공유 대기 중')+'</span></div>'+(p?'<button class="secondary" data-action="pointMap" data-id="'+w+'">지도 보기</button>':'')+'</div>'}let dist='';if(a&&b){let rad=x=>x*Math.PI/180,h=Math.sin(rad(b.lat-a.lat)/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lng-a.lng)/2)**2;dist=(6371*2*Math.asin(Math.min(1,Math.sqrt(h)))).toFixed(2)+'km'}page.innerHTML='<section class="paper"><h2>둘의 위치 확인</h2><p>'+(l.mine&&l.theirs?'서로 위치 공유 중 ♡':l.mine?'상대가 위치 공유를 켜기를 기다리고 있어요':'위치 공유 꺼짐')+'</p>'+item(a,state.profile.me,'me')+item(b,state.profile.partner,'partner')+(dist?'<p><b>직선 거리 '+dist+'</b></p>':'')+button(l.mine?'stopShare':'startShare',l.mine?'위치 공유 끄기':'위치 공유 켜기')+'<p class="privacy">화면을 닫거나 다른 앱으로 이동하면 공유를 중지합니다. 연결이 끊겨도 2분 뒤 표시되지 않으며 이동 경로는 저장하지 않습니다.</p></section>'}
const originalRender=render;render=function(){originalRender();if(current==='home'){let d=$('.demo');d.textContent=remote.user?(remote.pair?'커플 연결 완료 · 공동 기록 동기화':'로그인 완료 · 연인 연결 전'):'오쭈다 같이 · 웹 체험판 / 예시 데이터';let a=document.createElement('div');a.style.cssText='text-align:center;margin:0 0 12px';a.innerHTML=button('account',remote.user?(remote.pair?'♡ 커플 연결 관리':'♡ 연인 연결하기'):'♡ 오쭈다 같이 시작하기','secondary');d.after(a)}if(current==='more'){let p=page.querySelector('p.muted');if(p)p.innerHTML='오쭈다 같이 v0.3 · 두근두근 개발판<br>초대 링크로 연인과 연결하세요.';let g=page.querySelector('.moregrid');g.insertAdjacentHTML('afterbegin','<button data-action="account">'+icon('heart')+'커플 연결 관리</button>');if(remote.user)g.querySelector('[data-action="reset"]')?.remove()}if(remote.user){let note=page.querySelector('.dark-note');if(note&&current==='home')note.textContent=remote.pair?'♡ 둘만의 공간 · 함께 저장하는 기록':'연인을 연결하면 함께 기록할 수 있어요.';if(note&&current==='wallet')note.textContent='공동 내역과 월 예산은 함께 봐요. 개인 내역은 본인에게만 보여요.';}};
const originalPerson=person;person=function(w){if(!remote.user)return originalPerson(w);return '<div class="person"><div class="portrait initials">'+esc(state.profile[w].slice(0,1))+'</div><b>'+esc(state.profile[w])+' ♡</b></div>'};
const oldProfile=actions.profile;actions.profile=()=>{if(!remote.user)return oldProfile();if(!remote.pair)return account();form('공간 설정',field('me','내 이름 (모든 공간에 적용)',state.profile.me,'text','maxlength="16"')+field('start','함께 기록하기 시작한 날',state.profile.start,'date','max="'+today+'"')+field('motto','둘만의 한마디',state.profile.motto,'text','maxlength="60"'),v=>Object.assign(state.profile,v))};
const oldReset=actions.reset;actions.reset=()=>{if(!remote.user)oldReset()};actions.account=account;
actions.invite=async()=>{if(remote.busy)return;remote.busy=true;try{let x=await api('invite',{});$('#inviteResult').innerHTML='<p class="privacy">초대 코드 · 15분 유효</p><input id="inviteCode" readonly value="'+esc(x.code)+'"><button class="secondary" data-action="copyInvite">복사하기</button>'}catch(e){toast(e.message)}finally{remote.busy=false}};
actions.copyInvite=async()=>{try{await navigator.clipboard.writeText($('#inviteCode').value);toast('복사했어요')}catch{$('#inviteCode').select();toast('선택한 코드를 복사해 주세요.')}};
actions.logout=async()=>{if(remote.busy)return;remote.busy=true;try{await api('logout',{});clearLoc();clearVoice();Object.assign(remote,{user:null,pair:null,snap:null});state=demoState();close();setPage('home')}catch(e){toast(e.message)}finally{remote.busy=false}};
actions.unpair=async()=>{if(remote.busy||!confirm('연결과 이 공간에 기록된 모든 내용을 영구 삭제할까요?'))return;remote.busy=true;try{apply(await api('unpair',{}));close();setPage('home');toast('연결을 해제했어요.')}catch(e){toast(e.message)}finally{remote.busy=false}};
actions.startShare=startShare;actions.stopShare=stopShare;actions.pointMap=w=>{let id=w==='me'?remote.user.id:remote.pair.partner.id,p=visiblePoints().find(x=>x.user_id===id);if(p)window.open('https://www.openstreetmap.org/?mlat='+p.lat+'&mlon='+p.lng+'#map=16/'+p.lat+'/'+p.lng,'_blank','noopener,noreferrer')};
async function poll(){if(!remote.enabled||remote.busy||document.hidden||!sheet.hidden)return;remote.busy=true;try{let s=await api('state');if(JSON.stringify(s)!==JSON.stringify(remote.snap)){let was=remote.pair?.id;checkIncoming(s);apply(s);if(was&&!s.pair)toast('커플 연결이 해제되었어요.');render()}}catch(e){if(e.status===401&&remote.user){clearLoc();clearVoice();Object.assign(remote,{user:null,pair:null,snap:null});state=demoState();close();render();toast('다시 로그인해 주세요.')}}finally{remote.busy=false}}



const hearts={love:['💗','사랑해',[120,90,180]],miss:['🥰','보고 싶어',[110,100,110]],hug:['🤗','안아줘',[220]],kiss:['💋','뽀뽀해',[65,65,65]],thanks:['🙏','고마워',[70,65,70,65,70]],sorry:['🥺','미안해',[160,130,160]],help:['🆘','도와줘',[220,100,220,100,220]],cheer:['💪','힘내',[80,80,140]],tired:['🍀','수고했어',[100,90,180]],morning:['☀️','좋은 아침',[60,60,120]],night:['🌙','잘 자',[200,120,80]],think:['💭','지금 생각났어',[100,80,100]],custom:['💌','직접 보낸 마음',[100,80,150]]};
const heartStorage='doori-hearts-v3';let heartPrefs={vibrate:true,notice:true},localHearts=[],heartPending=false,heartFilter='전체',heartFlash=0,heartTimer,seenPair=null,seenIds=new Set();
try{const x=JSON.parse(localStorage.getItem(heartStorage)||'{}');heartPrefs={...heartPrefs,...x.prefs};localHearts=Array.isArray(x.items)?x.items:[]}catch{}
function storeHearts(){try{localStorage.setItem(heartStorage,JSON.stringify({prefs:heartPrefs,items:localHearts}));return true}catch{return false}}
function getHearts(){return remote.user?(remote.snap?.hearts||[]):localHearts}
function heartText(h){return h.text||hearts[h.kind]?.[1]||'마음'}
function isMine(h){return h.user_id===(remote.user?.id||'local')}
function vibrateHeart(kind){if(heartPrefs.vibrate&&navigator.vibrate)try{navigator.vibrate(hearts[kind]?.[2]||[100])}catch{}}
function clearHeartNotice(){let n=$('#heartNotice');if(n)n.hidden=true;clearTimeout(heartTimer);if(navigator.vibrate)try{navigator.vibrate(0)}catch{}seenPair=null;seenIds=new Set()}
function notifyHeart(h,partner){if(!heartPrefs.notice)return;let n=$('#heartNotice');if(!n){n=document.createElement('div');n.id='heartNotice';n.className='heart-alert';n.setAttribute('role','status');document.body.append(n)}n.innerHTML='<span class="heart-received">'+dooriHeartIcon(h.kind)+'</span><div style="min-width:0;flex:1"><small>'+esc(partner)+'의 마음이 도착했어요</small><b>'+esc(heartText(h))+'</b></div><button data-action="showHeartNotice">보기</button><button data-action="dismissHeartNotice" aria-label="닫기">✕</button>';n.hidden=false;clearTimeout(heartTimer);heartTimer=setTimeout(()=>n.hidden=true,8000);vibrateHeart(h.kind)}
function checkIncoming(s){let id=s.pair?.id;let hs=s.hearts||[];if(!id||id!==seenPair){seenPair=id||null;seenIds=new Set(hs.map(x=>x.id));return}let recent=hs.filter(x=>!seenIds.has(x.id)&&x.user_id!==s.user.id);seenIds=new Set(hs.map(x=>x.id));if(recent.length)notifyHeart(recent[0],s.pair.partner.name)}
function renderHearts() {
  const hs=getHearts(),filtered=hs.filter(x=>heartFilter==='전체'||(heartFilter==='보낸 마음'?isMine(x):!isMine(x)));
  page.innerHTML=
    '<section class="heart-hero"><button class="heart-orb '+(heartFlash>Date.now()?'beat':'')+'" data-action="sendHeart" data-id="love" aria-label="사랑해 보내기" '+(heartPending?'disabled':'')+'>'+icon('heart')+'사랑해 보내기</button></section>'+
    '<div class="heart-grid">'+Object.entries(hearts).filter(([k])=>k!=='custom'&&k!=='love').map(([k,v])=>'<button class="heart-choice" data-action="sendHeart" data-id="'+k+'" '+(heartPending?'disabled':'')+'>'+dooriHeartIcon(k)+'<span>'+esc(v[1])+'</span></button>').join('')+'</div>'+button('composeHeart',icon('mail')+' 직접 마음 쓰기','pink heart-custom')+
    '<section class="paper heart-history"><div class="row"><h2 style="margin:0">주고받은 마음</h2><span class="small">'+hs.length+'</span></div>'+tabList(['전체','받은 마음','보낸 마음'],heartFilter,'heartFilter')+
    (filtered.map(h=>'<div class="entry"><span class="heart-icon" aria-hidden="true">'+dooriHeartIcon(h.kind)+'</span><div class="grow"><span class="small">'+(isMine(h)?'내가 보낸 마음':esc(state.profile.partner)+'의 마음')+(h.reply_to?' · 답장':'')+'</span><b>'+esc(heartText(h))+'</b><span class="small">'+esc(new Date(h.created*1000).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}))+'</span></div>'+(!isMine(h)?'<button class="secondary" data-action="replyHeart" data-id="'+esc(h.id)+'">답장</button>':'')+'</div>').join('')||'<p class="emptymsg">전한 마음이 이곳에 차곡차곡 남아요.</p>')+'</section><p class="heart-caption">도와줘는 상대에게 보내는 일반 메시지예요. 긴급 구조 기능은 아닙니다.<br>알림은 오른쪽 위 설정에서 관리해요.</p>';
}
async function sendHeart(kind, text='', reply_to=null, context=dooriRecordContext()) {
  if (!hearts[kind] || heartPending || remote.busy || !dooriRecordContextCurrent(context)) return false;
  if (remote.user && !remote.pair) { account(); return false; }
  heartPending = true;
  try {
    const id = uid();
    if (remote.pair) {
      const snapshot = await api('heart', {pair_id:context.pairId,id,kind,text,reply_to});
      if (!dooriRecordContextCurrent(context)) return false;
      checkIncoming(snapshot); apply(snapshot);
    } else {
      const previous = localHearts;
      localHearts = [{id,kind,text,reply_to,user_id:'local',created:Date.now()/1000},...previous].slice(0,100);
      if (!storeHearts()) { localHearts=previous; throw Error('이 기기의 저장 공간을 확인해 주세요.'); }
    }
    heartFlash = Date.now()+1500; vibrateHeart(kind);
    toast(remote.pair?'마음을 전했어요 ♡':'체험 기록에 저장했어요 ♡');
    return true;
  } catch(error) {
    if (dooriRecordContextCurrent(context)) toast(error.message);
    return false;
  } finally {
    heartPending=false;
    if (current==='radio') render();
  }
}
function composeHeart(reply=null) {
  if (remote.user && !remote.pair) return account();
  const context = dooriRecordContext();
  openSheet(reply?'마음에 답장하기':'직접 마음 쓰기', dooriRecordAudience()+'<form id="heartForm">'+
    (reply?'<p class="privacy">'+esc(heartText(reply))+' 에 대한 답장</p>':'')+
    '<label for="heartText">전하고 싶은 마음 (200자)</label><textarea id="heartText" name="text" class="heart-compose" required maxlength="200" placeholder="전하고 싶은 말을 적어 주세요."></textarea><button class="pink" type="submit">마음 보내기</button></form>');
  const heartForm=$('#heartForm');
  heartForm.onsubmit=async event=>{
    event.preventDefault();
    if (!heartForm.isConnected || !dooriRecordContextCurrent(context)) return toast('공간이 바뀌었어요. 다시 작성해 주세요.');
    const value=new FormData(heartForm).get('text').trim();
    if (!value) return toast('마음을 적어 주세요.');
    const submit=heartForm.querySelector('button'); submit.disabled=true;
    if (await sendHeart('custom',value,reply?.id||null,context)) {
      if (heartForm.isConnected && dooriRecordContextCurrent(context)) close();
    } else if (heartForm.isConnected) submit.disabled=false;
  };
}

function heartSettings(){openSheet('두근두근 설정','<label class="heart-setting">화면 알림 받기<input id="heartAlertPref" type="checkbox" '+(heartPrefs.notice?'checked':'')+'></label><label class="heart-setting">마음별 진동<input id="heartVibratePref" type="checkbox" '+(heartPrefs.vibrate?'checked':'')+'></label><p class="privacy">설정은 이 기기에 저장됩니다. 진동은 기기와 브라우저가 지원할 때만 작동하며, 앱 종료 중 푸시 알림은 아직 지원하지 않아요.</p><button class="secondary" data-action="testHeartVibrate">진동 체험</button>');for(let [id,key] of [['heartAlertPref','notice'],['heartVibratePref','vibrate']])$('#'+id).onchange=e=>{heartPrefs[key]=e.target.checked;if(!storeHearts())toast('설정을 저장할 수 없어요.');if(!heartPrefs.notice&&$('#heartNotice'))$('#heartNotice').hidden=true;if(!heartPrefs.vibrate&&navigator.vibrate)navigator.vibrate(0)}}
actions.sendHeart=k=>sendHeart(k);actions.composeHeart=()=>composeHeart();actions.replyHeart=id=>{let h=getHearts().find(x=>x.id===id&&!isMine(x));if(h)composeHeart(h)};actions.heartFilter=v=>{heartFilter=v;render()};actions.showHeartNotice=()=>{let n=$('#heartNotice');if(n)n.hidden=true;close();setPage('radio')};actions.dismissHeartNotice=()=>{let n=$('#heartNotice');if(n)n.hidden=true};actions.testHeartVibrate=()=>{if(!navigator.vibrate||!heartPrefs.vibrate)return toast('기기 진동 지원 및 설정을 확인해 주세요.');vibrateHeart('love')};

// Shared diary, album, calendar and wallet views.
const v4Cats=['여행','데이트','일상','기념일','기타'];
const v4Expenses=['식사','카페','문화','여행','선물','교통','쇼핑','생활','기타'];
let diaryQuery='',albumQuery='',albumSort='new',albumFav=false,selectedOnly=false,walletFlow='전체',walletQuery='';
function v4Search(id,placeholder,value,handler){return '<div class="v4search"><label class="sr-only" for="'+id+'">'+esc(placeholder)+'</label><input id="'+id+'" type="search" placeholder="'+esc(placeholder)+'" value="'+esc(value)+'"><button class="secondary" data-action="'+handler+'">검색</button></div>'}
function v4DateInput(id,label,value){return '<label class="v4date"><span>'+esc(label)+'</span><input type="date" id="'+id+'" value="'+esc(value)+'"></label>'}
function v4Button(action,id,label,cls='secondary'){return '<button class="'+cls+'" data-action="'+action+'" data-id="'+esc(id)+'">'+esc(label)+'</button>'}
function v4Optional(n,label,val='',type='text',extra=''){return '<label for="f_'+n+'">'+esc(label)+'</label><input id="f_'+n+'" name="'+n+'" type="'+type+'" value="'+esc(val)+'" '+extra+'>'}
function v4Text(n,label,val='',limit=500){return '<label for="f_'+n+'">'+esc(label)+'</label><textarea id="f_'+n+'" name="'+n+'" maxlength="'+limit+'">'+esc(val)+'</textarea>'}
function v4Prefs(){state.budgets??={};state.settlements??={};return state}
function moodFields(entry, options) {
  if (remote.user) {
    const currentMood = entry.moods?.[remote.user.id] || '미기록';
    return select('mood', '내 기분', choices(options), currentMood);
  }
  return select('mood', state.profile.me + '의 기분', choices(options), entry.mood)
    + select('partnerMood', state.profile.partner + '의 기분 (직접 기록 예시)', choices(options), entry.partnerMood || '미기록');
}

function moodView(entry) {
  const mine = remote.user ? entry.moods?.[remote.user.id] : entry.mood;
  const theirs = remote.user ? entry.moods?.[remote.pair?.partner.id] : entry.partnerMood;
  const history = remote.user && (entry.mood || entry.partnerMood)
    ? '<p class="small">이전 기분 기록 · ' + [entry.mood, entry.partnerMood].filter(Boolean).map(esc).join(' / ') + '</p>'
    : '';
  return '<div class="moods"><div class="mood">' + esc(state.profile.me) + '<br><b>'
    + esc(mine || '미기록') + '</b></div><div class="mood">' + esc(state.profile.partner)
    + '<br><b>' + esc(theirs || '미기록') + '</b></div></div>' + history;
}

function upcomingByDate() {
  const year = Number(today.slice(0, 4));
  return state.events.filter(e => !e.done).map(e => {
    let date = v4Occurs(e, year);
    if (e.repeat && date < today) date = v4Occurs(e, year + 1);
    return {...e, date, sourceDate:e.date};
  }).filter(e => e.date >= today)
    .sort((a,b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
}

function openLocationHelp() {
  const copy = remote.pair
    ? '두 사람 모두 위치 공유를 켜면 최근 위치와 직선 거리를 확인할 수 있어요. 누구나 공유를 끌 수 있어요.'
    : '내 위치 확인은 이 기기에서만 작동해요. 서로의 위치는 함께 쓸 공간에서 두 사람 모두 공유를 켜면 볼 수 있어요.';
  openSheet('위치 공유 안내', '<p class="privacy">' + copy + '</p>');
}

function v4Norm(v){return String(v??'').trim().toLocaleLowerCase('ko-KR')}
function v4Matches(q,...fields){return !v4Norm(q)||fields.some(x=>v4Norm(x).includes(v4Norm(q)))}
function v4SaveForm(title, fields, callback, formId = 'v4form') {
  const context = dooriRecordContext();
  openSheet(title, dooriRecordAudience()+'<form id="'+formId+'">'+fields+'<button class="pink" type="submit">저장하기</button></form>');
  const recordForm = $('#'+formId);
  recordForm.onsubmit = async event => {
    event.preventDefault();
    if (!recordForm.isConnected || !dooriRecordContextCurrent(context)) return toast('공간이 바뀌었어요. 현재 공간에서 다시 열어 주세요.');
    if (remote.busy || recordWritePending) return toast('현재 저장을 마친 뒤 다시 시도해 주세요.');
    const before = structuredClone(state), operationState = state;
    const submit = recordForm.querySelector('[type=submit]');
    submit.disabled = true;
    try {
      callback(Object.fromEntries(new FormData(recordForm)));
      if (!await save(context)) {
        if (!remote.user && dooriRecordContextCurrent(context) && state === operationState) state = before;
        return;
      }
      if (!dooriRecordContextCurrent(context) || !recordForm.isConnected) return;
      close(); render(); toast('저장했어요 ♡');
    } catch (error) {
      if (!dooriRecordContextCurrent(context)) return;
      if (state === operationState) state = before;
      toast(error.message || '입력값을 확인해 주세요.');
    } finally {
      if (recordForm.isConnected) submit.disabled = false;
    }
  };
}

function v4Required(v,label){v=String(v??'').trim();if(!v)throw Error(label+'을(를) 입력해 주세요.');return v}
function v4ValidDate(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(parse(v).getTime())||key(parse(v))!==v)throw Error('날짜를 확인해 주세요.');return v}
function v4Amount(v,allowZero=false){let n=Number(v);if(!Number.isSafeInteger(n)||n<(allowZero?0:1)||n>100000000000)throw Error('금액을 확인해 주세요.');return n}
function v4Settle(a,b,ratio=50) {
  const total=a+b;
  const target=remote.pair && !settlementPrimary() ? total-Math.round(total*(100-ratio)/100) : Math.round(total*ratio/100);
  return {total,target,difference:a-target};
}
function v4Occurs(e,y){let original=parse(e.date);if(!e.repeat||y<original.getFullYear())return e.date;let m=original.getMonth(),d=Math.min(original.getDate(),new Date(y,m+1,0).getDate());return key(new Date(y,m,d))}
function v4Events(y,m=null){return state.events.flatMap(e=>{const date=v4Occurs(e,y);return date.slice(0,4)===String(y)&&(m===null||Number(date.slice(5,7))===m+1)?[{...e,date,sourceDate:e.date}]:[]}).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')))}
function v4Upcoming(){return upcomingByDate()}
upcoming=function(){const authored=upcomingByDate();return typeof dooriUpcomingOccasions==='function'?dooriUpcomingOccasions(authored):authored;};

renderDiary=function() {
  const ds=state.diaries.filter(d=>(diaryQuery||d.date===diaryDate)&&v4Matches(diaryQuery,d.title,d.text,d.mood,d.partnerMood,...Object.values(d.moods||{}),d.date)).sort((a,b)=>b.date.localeCompare(a.date));
  page.innerHTML=
    '<div class="subhead">'+arrow('prevDiary','이전')+'<strong>'+fmt(diaryDate)+'</strong>'+arrow('nextDiary','다음')+'</div>'+
    '<details class="doori-filter"'+(diaryQuery?' open':'')+'><summary>'+icon('search')+'지난 일기 찾기</summary>'+v4DateInput('v4DiaryDate','날짜 이동',diaryDate)+v4Search('v4DiaryQuery','제목이나 내용 검색',diaryQuery,'searchDiary')+'<div class="row">'+button('diaryToday','오늘','secondary')+button('allDiary','전체 기록','secondary')+'</div></details>'+
    ds.map(d=>'<article class="paper doori-diary-card"><p class="doori-record-date">'+esc(d.date.replaceAll('-','.'))+'</p>'+img(d.photo,'diary-photo','일기 사진')+'<h2>'+esc(d.title)+'</h2><p class="v4body">'+esc(d.text)+'</p>'+moodView(d)+(d.comments||[]).map(c=>'<div class="comment"><b>'+esc(c.name)+'</b><p>'+esc(c.text)+'</p></div>').join('')+'<form class="commentform" data-comment="'+esc(d.id)+'"><input name="comment" aria-label="댓글" placeholder="한마디 남기기" maxlength="400" required><button class="pink" type="submit" aria-label="댓글 보내기">'+icon('send')+'</button></form><div class="row doori-record-tools">'+v4Button('editDiary',d.id,'수정')+v4Button('delDiary',d.id,'삭제','remove')+'</div></article>').join('')+
    (ds.length?button('addDiary',icon('plus')+' 일기 쓰기'):dooriEmpty('diary',diaryQuery?'찾는 일기가 없어요':'오늘의 첫 기록',diaryQuery?'다른 검색어 또는 날짜로 찾아보세요.':'함께한 일, 나누고 싶은 생각을 남겨보세요.','addDiary','일기 쓰기'));
  $('#v4DiaryDate').onchange=e=>{if(e.target.value){diaryDate=e.target.value;diaryQuery='';render()}};
  $('#v4DiaryQuery').onkeydown=e=>{if(e.key==='Enter')actions.searchDiary()};
};
diaryForm=function(id){let d=id?state.diaries.find(x=>x.id===id):{date:diaryDate,title:'',text:'',mood:'좋아요 😊',comments:[]};if(!d)return toast('일기를 찾을 수 없어요. 목록을 다시 확인해 주세요.');const moods=['좋아요 😊','행복해요 ♡','보고 싶어요','평범해요','속상해요','피곤해요','고마워요','미기록'];v4SaveForm(id?'일기 수정':'함께 쓰는 일기 쓰기',field('date','날짜',d.date,'date')+field('title','제목',d.title,'text','maxlength="80"')+v4Text('text','일기 내용',d.text,3000)+moodFields(d,moods)+select('photoId','앨범 사진',[['','사진 없음'],['keep','기존 사진 유지'],...state.albums.map(a=>[a.id,a.title])],d.photo?'keep':''),v=>{
  const entry=id?state.diaries.find(x=>x.id===id):null;
  if(id&&!entry)throw Error('일기를 찾을 수 없어요. 목록을 다시 확인해 주세요.');
  let {photoId,...data}=v;
  if(remote.user){data.moods={...(entry?.moods||{}),[remote.user.id]:data.mood};delete data.mood}data.date=v4ValidDate(data.date);data.title=v4Required(data.title,'제목');data.text=v4Required(data.text,'일기 내용');data.photo=photoId==='keep'?entry?.photo||'':state.albums.find(a=>a.id===photoId)?.photo||'';if(id)Object.assign(entry,data);else state.diaries.unshift({...data,id:uid(),comments:[]});diaryDate=data.date;diaryQuery=''})};
actions.addDiary=()=>diaryForm();actions.editDiary=id=>diaryForm(id);actions.diaryToday=()=>{diaryDate=today;diaryQuery='';render()};actions.allDiary=()=>{diaryQuery=' ';render()};actions.searchDiary=()=>{diaryQuery=$('#v4DiaryQuery').value.trim()||' ';render()};for(let k of ['prevDiary','nextDiary']){const old=actions[k];actions[k]=()=>{diaryQuery='';old()}}

renderAlbum=function() {
  const a=state.albums.filter(x=>(albumFilter==='전체'||x.category===albumFilter)&&(!albumFav||x.favorite)&&v4Matches(albumQuery,x.title,x.category,x.memo,x.date)).sort((a,b)=>albumSort==='old'?a.date.localeCompare(b.date):b.date.localeCompare(a.date));
  const memories=state.albums.filter(x=>x.date.slice(5)===today.slice(5)&&x.date.slice(0,4)<today.slice(0,4));
  page.innerHTML=
    tabList(['전체',...v4Cats],albumFilter,'albumFilter')+
    '<details class="doori-filter"'+(albumQuery||albumFav?' open':'')+'><summary>'+icon('search')+'사진 찾기 · 정렬</summary>'+v4Search('v4AlbumQuery','제목이나 메모 검색',albumQuery,'searchAlbum')+'<div class="row">'+v4Button('albumFav','',albumFav?'즐겨찾기 해제':'즐겨찾기만')+v4Button('albumSort','',albumSort==='new'?'최신순':'오래된 순')+'<span class="small">'+a.length+'장</span></div></details>'+
    (memories.length?'<section class="paper"><h2>지난 오늘의 기억</h2>'+memories.map(x=>v4Button('viewAlbum',x.id,x.title)).join(' ')+'</section>':'')+
    '<div class="album-grid">'+a.map(x=>'<button class="album-card" data-action="viewAlbum" data-id="'+esc(x.id)+'">'+img(x.photo,'',x.title)+'<div class="album-label"><b>'+esc(x.title)+'</b><small>'+esc(x.date.replaceAll('-','.'))+' · '+esc(x.category)+(x.favorite?' · 즐겨찾기':'')+'</small></div></button>').join('')+'</div>'+
    (a.length?'<div class="v4space">'+button('addPhoto',icon('plus')+' 사진 추가')+'</div>':dooriEmpty('album',albumQuery||albumFav?'찾는 사진이 없어요':'첫 장면을 남겨보세요',albumQuery||albumFav?'검색어나 즐겨찾기 조건을 바꿔보세요.':'오늘의 사진 한 장이 우리의 기억이 됩니다.','addPhoto','사진 추가'));
  $('#v4AlbumQuery').onkeydown=e=>{if(e.key==='Enter')actions.searchAlbum()};
};
actions.searchAlbum=()=>{albumQuery=$('#v4AlbumQuery').value.trim();render()};actions.albumFav=()=>{albumFav=!albumFav;render()};actions.albumSort=()=>{albumSort=albumSort==='new'?'old':'new';render()};
actions.viewAlbum=id=>{let a=state.albums.find(x=>x.id===id);if(!a)return;openSheet(a.title,img(a.photo,'v4fullphoto',a.title)+'<p>'+esc(a.date)+' · '+esc(a.category)+'</p><p class="v4body">'+esc(a.memo||'')+'</p><div class="row v4wrap">'+v4Button('favoriteAlbum',id,a.favorite?'♥ 즐겨찾기 해제':'♡ 즐겨찾기')+v4Button('editAlbum',id,'정보 수정')+v4Button('downloadAlbum',id,'사진 저장')+v4Button('delAlbum',id,'삭제','remove')+'</div>')};
actions.favoriteAlbum=async id=>{if(remote.busy)return;const context=dooriRecordContext();let a=state.albums.find(x=>x.id===id);if(!a)return;let prev=a.favorite;a.favorite=!a.favorite;if(!await save(context)){if(dooriRecordContextCurrent(context))a.favorite=prev;return}if(!dooriRecordContextCurrent(context))return;render();actions.viewAlbum(id)};
actions.editAlbum=id=>{let a=state.albums.find(x=>x.id===id);if(!a)return toast('사진을 찾을 수 없어요. 목록을 다시 확인해 주세요.');v4SaveForm('사진 정보 수정',field('title','제목',a.title,'text','maxlength="80"')+field('date','날짜',a.date,'date')+select('category','분류',choices(v4Cats),a.category)+v4Text('memo','추억 메모',a.memo||''),v=>{
  const entry=state.albums.find(x=>x.id===id);
  if(!entry)throw Error('사진을 찾을 수 없어요. 목록을 다시 확인해 주세요.');
  v.title=v4Required(v.title,'제목');v.date=v4ValidDate(v.date);Object.assign(entry,v)})};
function v4Download(blob,name){let url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
actions.downloadAlbum=async id=>{let a=state.albums.find(x=>x.id===id);if(!a)return;try{if(builtinPhotos.includes(a.photo))await artReady;if(!photo(a.photo))throw Error();let res=await fetch(photo(a.photo));let blob=await res.blob();v4Download(blob,'doori-'+a.date+'.'+(blob.type.includes('png')?'png':blob.type.includes('webp')?'webp':'jpg'))}catch{toast('사진을 저장할 수 없어요.')}};
let dooriPhotoContext = null, dooriPhotoTicket = 0;
actions.addPhoto = () => {
  if (remote.user && !remote.pair) return typeof showSpaces === 'function' ? showSpaces() : account();
  if (remote.busy) return toast('현재 요청을 마친 뒤 다시 시도해 주세요.');
  dooriPhotoContext = dooriRecordContext();
  dooriPhotoTicket++;
  $('#photoInput').value = '';
  $('#photoInput').click();
};
$('#photoInput').onchange = async event => {
  const context = dooriPhotoContext, ticket = dooriPhotoTicket;
  dooriPhotoContext = null;
  const files = Array.from(event.target.files);
  event.target.value = '';
  if (!files.length || !context || !dooriRecordContextCurrent(context)) return;
  if (files.length > 10) return toast('한 번에 10장까지 추가할 수 있어요.');
  if (files.some(file => !file.type.startsWith('image/') || file.size > 25*1024*1024)) return toast('25MB 이하 이미지 파일을 선택해 주세요.');
  try {
    const photos = [];
    for (const file of files) {
      photos.push(await readPhoto(file));
      if (ticket !== dooriPhotoTicket || !dooriRecordContextCurrent(context)) return;
    }
    if (!sheet.hidden) return toast('열린 화면을 닫은 뒤 사진을 다시 선택해 주세요.');
    v4SaveForm('사진 '+photos.length+'장 추가', field('title','앨범 제목','우리의 추억','text','maxlength="80"')+
      select('category','분류',choices(v4Cats),'일상')+field('date','날짜',today,'date')+v4Text('memo','추억 메모'), values => {
      values.title = v4Required(values.title,'제목'); values.date = v4ValidDate(values.date);
      state.albums.unshift(...photos.map((photo,index) => ({...values,id:uid(),title:values.title+(photos.length>1?' '+(index+1):''),photo,favorite:false})));
      albumFilter='전체'; albumFav=false; albumQuery='';
    });
  } catch {
    if (ticket === dooriPhotoTicket && dooriRecordContextCurrent(context)) toast('사진을 불러올 수 없어요. 다른 사진을 선택해 주세요.');
  }
};

eventRow=function(e,editable=false) {
  if(e.automatic && typeof dooriOccasionRow==='function')return dooriOccasionRow(e);
  return '<div class="entry"><span class="entry-symbol" aria-hidden="true">'+icon(e.category==='기념일'?'spark':'calendar')+'</span><div class="grow"><b style="'+(e.done?'text-decoration:line-through;opacity:.65':'')+'">'+esc(e.title)+'</b><span class="small">'+esc(e.date)+(e.time?' · '+esc(e.time):'')+' · '+esc(e.category)+(e.repeat?' · 매년':'')+(e.place?' · '+esc(e.place):'')+'</span></div><span class="dday">'+dday(e.date)+'</span>'+(editable?v4Button('viewEvent',e.id,'상세','remove'):'')+'</div>';
};
renderCalendar=function() {
  const y=calDate.getFullYear(),m=calDate.getMonth(),start=new Date(y,m,1).getDay(),end=new Date(y,m+1,0).getDate(),authored=v4Events(y,m),items=(typeof dooriCalendarOccasions==='function'?dooriCalendarOccasions(authored,y,m):authored).filter(e=>eventFilter==='전체'||eventFilter===e.category);
  let html='일월화수목금토'.split('').map(d=>'<span class="weekday">'+d+'</span>').join('')+'<span class="day empty"></span>'.repeat(start);
  for(let d=1;d<=end;d++) {
    const k=key(new Date(y,m,d));
    html+='<button class="day '+((start+d-1)%7===0?'sun ':'')+(k===today?'today ':'')+(k===selected?'selected ':'')+(items.some(e=>e.date===k)?'dot':'')+'" data-action="selectDay" data-id="'+k+'" aria-label="'+esc(fmt(k))+(items.some(e=>e.date===k)?', 일정 있음':'')+'" aria-pressed="'+(k===selected)+'"'+(k===today?' aria-current="date"':'')+'>'+d+'</button>';
  }
  const show=selectedOnly?items.filter(e=>e.date===selected):items;
  page.innerHTML=
    '<section class="paper doori-calendar-card"><div class="subhead">'+arrow('prevMonth','이전')+'<strong>'+y+'년 '+(m+1)+'월</strong>'+arrow('nextMonth','다음')+'</div>'+tabList(['전체','약속','계획','기념일'],eventFilter,'eventFilter')+'<div class="calendar">'+html+'</div><div class="row v4wrap">'+button('calendarToday','오늘로','secondary')+button('addEvent',icon('plus')+' 일정 추가')+'</div></section>'+
    '<div class="doori-section-title"><h3>'+(selectedOnly?Number(selected.slice(5,7))+'월 '+Number(selected.slice(8))+'일':m+1+'월')+' 일정 <span class="schedule-count">'+show.length+'</span></h3>'+button('toggleDay',selectedOnly?'월 전체 보기':'선택 날짜만','secondary')+'</div>'+
    '<section class="paper">'+(show.map(e=>eventRow(e,true)).join('')||'<p class="emptymsg">이 날의 계획을 함께 채워보세요.</p>')+'</section>';
};
eventForm=function(id){let a=id?state.events.find(x=>x.id===id):{title:'',date:selected,category:'약속'};if(!a)return toast('일정을 찾을 수 없어요. 목록을 다시 확인해 주세요.');v4SaveForm(id?'일정 수정':'일정 추가',field('title','일정 이름',a.title,'text','maxlength="80"')+field('date','날짜',a.date,'date')+v4Optional('time','시간',a.time||'','time')+select('category','종류',choices(['약속','계획','기념일']),a.category)+v4Optional('place','장소',a.place||'','text','maxlength="100"')+v4Text('memo','계획·메모',a.memo||'')+select('repeat','반복',[['no','반복 없음'],['yes','매년 같은 날짜']],a.repeat?'yes':'no')+select('remind','앱 내 알림',[['0','당일'],['1','하루 전'],['3','3일 전'],['7','일주일 전'],['off','끄기']],a.remind??'1'),v=>{
  const entry=id?state.events.find(x=>x.id===id):null;
  if(id&&!entry)throw Error('일정을 찾을 수 없어요. 목록을 다시 확인해 주세요.');
  v.title=v4Required(v.title,'일정 이름');v.date=v4ValidDate(v.date);v.repeat=v.repeat==='yes';if(id)Object.assign(entry,v);else state.events.push({...v,id:uid(),done:false});selected=v.date;calDate=parse(v.date.slice(0,7)+'-01')})};
actions.addEvent=()=>eventForm();actions.calendarToday=()=>{selected=today;calDate=parse(today.slice(0,7)+'-01');render()};actions.toggleDay=()=>{selectedOnly=!selectedOnly;render()};actions.editEvent=id=>eventForm(id);actions.viewEvent=id=>{let a=state.events.find(x=>x.id===id);if(!a)return;let occ=current==='home'?(v4Upcoming().find(e=>e.id===id)?.date||a.date):v4Occurs(a,calDate.getFullYear());openSheet(a.title,'<p>'+esc(occ)+' '+esc(a.time||'')+' · '+esc(a.category)+(a.repeat?' · 매년 반복':'')+'</p><p>'+esc(a.place||'장소 미정')+'</p><p class="v4body">'+esc(a.memo||'')+'</p><div class="row v4wrap">'+v4Button('editEvent',id,'수정')+(!a.repeat?v4Button('completeEvent',id,a.done?'완료 취소':'완료 표시'):'')+v4Button('calendarExport',id,'캘린더 저장')+v4Button('delEvent',id,'삭제','remove')+'</div>')};
actions.completeEvent=async id=>{if(remote.busy)return;const context=dooriRecordContext();let a=state.events.find(x=>x.id===id);if(!a||a.repeat)return;let prev=a.done;a.done=!a.done;if(!await save(context)){if(dooriRecordContextCurrent(context))a.done=prev;return}if(!dooriRecordContextCurrent(context))return;close();render()};
function foldCalendarLine(line) {
  const encoder=new TextEncoder(), folds=[];
  let part='', size=0;
  for (const character of line) {
    const bytes=encoder.encode(character).length;
    if(size+bytes>75){folds.push(part);part=' ';size=1}
    part+=character;size+=bytes;
  }
  folds.push(part);
  return folds.join('\r\n');
}
function v4ICS(s){return String(s??'').replace(/\\/g,'\\\\').replace(/[\r\n]+/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;')}
actions.calendarExport=id=>{let a=state.events.find(x=>x.id===id);if(!a)return;let date=a.date.replace(/-/g,''),next=parse(a.date);next.setDate(next.getDate()+1);let lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//DOORI//Calendar//KO','BEGIN:VEVENT','UID:'+a.id+'@doori.local','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z'),a.time?'DTSTART:'+date+'T'+a.time.replace(':','')+'00':'DTSTART;VALUE=DATE:'+date,a.time?'':'DTEND;VALUE=DATE:'+key(next).replace(/-/g,''),'SUMMARY:'+v4ICS(a.title),'LOCATION:'+v4ICS(a.place),'DESCRIPTION:'+v4ICS(a.memo),a.repeat?(a.date.endsWith('-02-29')?'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1':'RRULE:FREQ=YEARLY'):'','END:VEVENT','END:VCALENDAR'];v4Download(new Blob([lines.filter(Boolean).map(foldCalendarLine).join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'}),'doori-'+a.date+'.ics')};
renderLocation=function(){if(remote.pair)return locView();page.innerHTML='<section class="paper"><h2>📍 내 위치 확인</h2><p class="small">버튼을 누르면 휴대폰 위치 권한을 요청해요.</p><div class="v4loc">'+(loc?'<b>위치 확인 완료</b><p>'+esc(loc.lat.toFixed(5))+', '+esc(loc.lng.toFixed(5))+'</p><small>정확도 '+(loc.accuracy?Math.round(loc.accuracy)+'m':'미확인')+'</small>':'<b>위치 공유 꺼짐</b><p>아직 위치를 가져오지 않았어요.</p>')+'</div><div class="row v4wrap">'+button('myLocation','내 위치 확인')+(loc?button('openMap','지도에서 보기','secondary')+button('forgetLocation','위치 지우기','secondary'):'')+'</div></section><section class="paper"><h2>💗 상대의 위치</h2><p>함께 쓸 공간에서 두 사람 모두 공유를 켜면 볼 수 있어요.</p>'+button('account','함께 쓸 공간 만들기','secondary')+'</section><div class="dark-note">내 위치 확인은 이 기기에서만 작동해요. 함께 쓸 공간에서 두 사람 모두 동의하면 서로의 위치를 확인할 수 있어요.</div>'};
setInterval(()=>{if(current==='location'&&remote.pair&&!document.hidden)locView()},15000);
actions.locationHelp=openLocationHelp;
actions.myLocation=()=>{if(!navigator.geolocation)return toast('이 브라우저에서 위치 확인을 지원하지 않아요.');navigator.geolocation.getCurrentPosition(p=>{loc={lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy};if(current==='location')render();toast('현재 위치를 확인했어요')},e=>toast(e.code===1?'위치 권한을 허용해 주세요.':'위치를 확인할 수 없어요. 다시 시도해 주세요.'),{enableHighAccuracy:true,timeout:15000,maximumAge:0})};actions.forgetLocation=()=>{loc=null;render()};
renderWallet=function(){v4Prefs();let all=state.expenses.filter(e=>e.date.startsWith(expenseMonth)&&!(remote.user&&e.kind==='개인'&&e.payer!=='me'));let sum=rows=>rows.reduce((s,e)=>s+Number(e.amount),0),out=all.filter(e=>e.flow!=='수입'),inc=all.filter(e=>e.flow==='수입'),total=sum(out),budgetUse=remote.pair?sum(out.filter(e=>e.kind==='공동')):total,budget=Number(state.budgets[expenseMonth]||0);let show=all.filter(e=>(expenseFilter==='전체'||expenseFilter==='공동'&&e.kind==='공동'||expenseFilter===e.payer)&& (walletFlow==='전체'||(e.flow||'지출')===walletFlow)&&v4Matches(walletQuery,e.title,e.category,e.memo)).sort((a,b)=>b.date.localeCompare(a.date));let tabs=[['전체','전체'],['공동','공동'],['me',state.profile.me],['partner',state.profile.partner]];page.innerHTML='<div class="subhead">'+arrow('prevWallet','이전')+'<strong>'+expenseMonth.slice(0,4)+'년 '+Number(expenseMonth.slice(5))+'월</strong>'+arrow('nextWallet','다음')+'</div><div class="tabs">'+tabs.map(([v,n])=>'<button class="tab '+(expenseFilter===v?'on':'')+'" data-action="expenseFilter" data-id="'+v+'" aria-pressed="'+(expenseFilter===v)+'">'+esc(n)+'</button>').join('')+'</div><section class="paper"><div class="v4moneygrid"><div><span class="small">수입</span><b class="v4income">'+won(sum(inc))+'</b></div><div><span class="small">지출</span><b class="v4out">'+won(total)+'</b></div><div><span class="small">차액</span><b>'+won(sum(inc)-total)+'</b></div></div><div class="row v4space"><b>'+(remote.pair?'공동 월 예산 ':'월 예산 ')+(budget?won(budget):'미설정')+'</b>'+button('budget','예산 설정','secondary')+'</div>'+(budget?'<progress class="v4progress" value="'+Math.min(budgetUse,budget)+'" max="'+budget+'"></progress><p class="small">'+(budgetUse>budget?'예산 초과 '+won(budgetUse-budget):'남은 예산 '+won(budget-budgetUse))+'</p>':'')+'</section><section class="paper v4compact">'+tabList(['전체','지출','수입'],walletFlow,'walletFlow')+v4Search('v4WalletQuery','내역 검색',walletQuery,'searchWallet')+(show.length?show.map(e=>'<div class="entry"><div class="grow"><b>'+esc(e.title)+'</b><span class="small">'+esc(e.date)+' · '+esc(e.kind)+' · '+esc(state.profile[e.payer])+' · '+esc(e.category)+'</span></div><span class="'+(e.flow==='수입'?'v4income':'amount')+'">'+(e.flow==='수입'?'+':'−')+won(e.amount)+'</span>'+v4Button('viewExpense',e.id,'상세','remove')+'</div>').join(''):'<p class="emptymsg">내역이 없어요.</p>')+'</section><section class="paper actions"><button data-action="addExpense">'+icon('plus')+'지출 입력</button><button data-action="addIncome">'+icon('coin')+'수입 입력</button><button data-action="settle">'+icon('coin')+'정산하기</button><button data-action="goal">'+icon('heart')+'목표 저축</button><button data-action="stats">'+icon('chart')+'통계 보기</button><button data-action="exportWallet">'+icon('album')+'내역 저장</button></section><div class="dark-note">체험용 가계부는 이 기기에 저장됩니다.</div>';$('#v4WalletQuery').onkeydown=e=>{if(e.key==='Enter')actions.searchWallet()}};
expenseForm=function(id,flow='지출'){let a=id?state.expenses.find(x=>x.id===id):{title:'',date:today,amount:'',category:'식사',payer:'me',kind:'공동',flow};if(!a)return toast('내역을 찾을 수 없어요. 목록을 다시 확인해 주세요.');v4SaveForm(id?'내역 수정':flow+' 입력',field('title','내용',a.title,'text','maxlength="80"')+field('amount','금액(원)',a.amount,'number','min="1" max="100000000000" step="1"')+field('date','날짜',a.date,'date')+select('flow','수입·지출',choices(['지출','수입']),a.flow||'지출')+select('category','분류',choices([...v4Expenses,'급여','용돈','기타 수입']),a.category)+select('payer','결제·입금한 사람',[['me',state.profile.me],['partner',state.profile.partner]],a.payer)+select('kind','공동·개인',choices(['공동','개인']),a.kind)+v4Text('memo','메모',a.memo||''),v=>{
  const entry=id?state.expenses.find(x=>x.id===id):null;
  if(id&&!entry)throw Error('내역을 찾을 수 없어요. 목록을 다시 확인해 주세요.');
  v.title=v4Required(v.title,'내용');v.amount=v4Amount(v.amount);v.date=v4ValidDate(v.date);if(remote.user&&v.kind==='개인')v.payer='me';if(id)Object.assign(entry,v);else state.expenses.push({...v,id:uid()});expenseMonth=v.date.slice(0,7);walletFlow='전체';walletQuery=''})};
actions.addExpense=()=>expenseForm();actions.addIncome=()=>expenseForm(null,'수입');actions.walletFlow=v=>{walletFlow=v;render()};actions.searchWallet=()=>{walletQuery=$('#v4WalletQuery').value.trim();render()};actions.viewExpense=id=>{let a=state.expenses.find(x=>x.id===id);if(!a||remote.user&&a.kind==='개인'&&a.payer!=='me')return;openSheet(a.title,'<h2>'+won(a.amount)+'</h2><p>'+esc(a.date)+' · '+esc(a.flow||'지출')+' · '+esc(a.category)+'</p><p>'+esc(a.kind)+' · '+esc(state.profile[a.payer])+'</p><p class="v4body">'+esc(a.memo||'')+'</p><div class="row">'+v4Button('editExpense',id,'수정')+v4Button('delExpense',id,'삭제','remove')+'</div>')};actions.editExpense=id=>expenseForm(id);
actions.budget=()=>{v4Prefs();v4SaveForm('월 예산 설정',field('amount',expenseMonth+' 예산(원)',state.budgets[expenseMonth]||0,'number','min="0" max="100000000000" step="1"'),v=>state.budgets[expenseMonth]=v4Amount(v.amount,true))};
actions.settle=()=>{v4Prefs();let rows=state.expenses.filter(e=>e.date.startsWith(expenseMonth)&&e.kind==='공동'&&e.flow!=='수입'),a=rows.filter(e=>e.payer==='me').reduce((s,e)=>s+e.amount,0),b=rows.filter(e=>e.payer==='partner').reduce((s,e)=>s+e.amount,0),ratio=state.settlements[expenseMonth]?.ratio??50;openSheet('이번 달 공동 정산','<p>'+esc(state.profile.me)+' 결제 '+won(a)+' / '+esc(state.profile.partner)+' 결제 '+won(b)+'</p><label for="v4ratio">'+esc(state.profile.me)+' 부담 비율 (%)</label><input type="number" id="v4ratio" min="0" max="100" step="1" value="'+ratio+'"><p id="v4result" class="v4body"></p><button class="pink" data-action="saveRatio">정산 비율 저장</button><p class="privacy">실제 송금은 하지 않습니다. 개인 지출과 수입은 정산에서 제외됩니다.</p>');let input=$('#v4ratio');function calc(){let x=Number(input.value);if(input.value===''||!Number.isInteger(x)||x<0||x>100){$('#v4result').textContent='0~100 사이 정수를 입력해 주세요.';return}let r=v4Settle(a,b,x);$('#v4result').textContent='총 공동 지출 '+won(r.total)+' · '+(r.difference>0?state.profile.partner+' → '+state.profile.me+' '+won(r.difference):r.difference<0?state.profile.me+' → '+state.profile.partner+' '+won(-r.difference):'정산할 금액 없음')};input.oninput=calc;calc()};
actions.saveRatio=async()=>{
  if(remote.busy)return;
  const context=sheetContext;
  if(!context || !dooriRecordContextCurrent(context))return toast('공간이 바뀌었어요. 정산을 다시 열어 주세요.');
  const input=$('#v4ratio');if(!input)return;
  const ratio=Number(input.value);
  if(input.value===''||!Number.isInteger(ratio)||ratio<0||ratio>100)return toast('0~100 사이 정수를 입력해 주세요.');
  v4Prefs();const old=state.settlements[expenseMonth];state.settlements[expenseMonth]={ratio};
  if(await save(context)){if(dooriRecordContextCurrent(context)){close();toast('정산 비율을 저장했어요')}}
  else if(!remote.user && dooriRecordContextCurrent(context)){if(old)state.settlements[expenseMonth]=old;else delete state.settlements[expenseMonth]}
};
actions.stats=()=>{let rows=state.expenses.filter(e=>e.date.startsWith(expenseMonth)&&e.flow!=='수입'&&!(remote.user&&e.kind==='개인'&&e.payer!=='me')),tot=rows.reduce((s,e)=>s+e.amount,0),by=Object.entries(rows.reduce((a,e)=>(a[e.category]=(a[e.category]||0)+e.amount,a),Object.create(null))).sort((a,b)=>b[1]-a[1]);openSheet('월별 지출 통계','<h2>'+won(tot)+'</h2>'+by.map(([k,v])=>'<div class="v4space"><div class="row"><b>'+esc(k)+'</b><span>'+won(v)+'</span></div><progress class="v4progress" value="'+v+'" max="'+tot+'"></progress></div>').join('')+(by.length?'':'<p>지출 내역이 없어요.</p>'))};
function v4CSV(x){let s=String(x??'');if(/^[\s]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
actions.exportWallet=()=>{let rows=state.expenses.filter(e=>e.date.startsWith(expenseMonth)&&!(remote.user&&e.kind==='개인'&&e.payer!=='me'));let csv=[['날짜','내용','구분','금액','분류','공동·개인','결제자','메모'],...rows.map(e=>[e.date,e.title,e.flow||'지출',e.amount,e.category,e.kind,state.profile[e.payer],e.memo||''])].map(a=>a.map(v4CSV).join(',')).join('\r\n');v4Download(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),'doori-'+expenseMonth+'.csv')};
const oldRender4=render;render=function(){oldRender4();if(current==='home'){let d=$('.demo');if(d&&!remote.user)d.textContent='오쭈다 같이 · 이 기기의 체험 공간';let alerts=v4Upcoming().filter(e=>e.remind!=='off'&&Math.round((parse(e.date)-parse(today))/86400000)<=Number(e.remind??1));if(alerts.length){let card=document.createElement('section');card.className='paper';card.innerHTML='<h2>🔔 일정 알림</h2>'+alerts.slice(0,3).map(e=>eventRow(e)).join('');page.append(card)}}if(current==='more'){let p=page.querySelector('p.muted');if(p)p.textContent=remote.pair?'오쭈다 같이 · 연인과 함께 쓰는 공간':remote.enabled?'오쭈다 같이 · 로그인 후 초대 링크로 연인과 연결하세요.':'오쭈다 같이 · 내 기기 체험판';}
  if (current === 'home' || current === 'more') {
    const footer = document.createElement('footer');
    footer.className = 'doori-services';
    footer.innerHTML = '<ojjuda-service-banners current="doori"></ojjuda-service-banners>';
    page.append(footer);
  }
};
$('#right').onclick=()=>remote.user&&!remote.pair&&['diary','album','calendar','wallet'].includes(current)?account():({home:()=>openSheet('다가오는 일정',upcoming().map(e=>eventRow(e)).join('')||'<p>예정된 일정이 없어요.</p>'),diary:()=>diaryForm(),album:actions.addPhoto,calendar:()=>eventForm(),location:actions.locationHelp,radio:actions.radioHelp,wallet:()=>expenseForm(),more:actions.profile}[current])();


// Mounted after the auth adapter has registered its handlers.
