import {arcade} from './arcade.js';
import {people,seated} from './people.js';
import {outing,mountOuting} from './outing.js';
import {stagePrefs,adjustStage,detach,mount} from './scene.js';
import {audioPrefs,audioSet,chime} from './ambience.js';
const $=s=>document.querySelector(s),main=$('main'),dialog=$('dialog'),nav=$('nav');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
 roof:'M2 12 12 4l10 8m-17-1v10h14V11m-8 4h2v3h-2ZM15 6V3h3',
 groups:'M2 20q0-7 7-7t7 7ZM5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M16 4a4 4 0 0 1 0 7m2 2q4 1 4 7h-3',
 plan:'M4 6h16v15H4ZM8 3v6m8-6v6M4 11h16m-12 5h3',
 go:'M12 22S4 15 4 10a8 8 0 1 1 16 0c0 5-8 12-8 12ZM9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
 play:'M7 6h10q3 0 4 7l1 5q-1 4-7-1H9q-6 5-7 1l1-5q1-7 4-7ZM6 12h5m-2.5-2.5v5M16 13h.2m2-3h.2',
 log:'M4 4h16v16H4ZM4 17l6-6 4 4 3-3 3 3M15 8h1',
 chat:'M4 5h16v12H9l-5 4Z M8 10h8m-8 3h5',
 invite:'M3 19v-1q0-5 6-5t6 5v1M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M16 9h6m-3-3v6'
};
const icon=id=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[id]+'"/></svg>';
const b=(a,t,c='',v='')=>'<button type="button" data-a="'+a+'" data-v="'+esc(v)+'" class="'+c+'">'+t+'</button>';
const note=t=>'<p class="note">'+t+'</p>', line=(a,z)=>'<div class="line">'+a+z+'</div>';
const title=(x,t='')=>'<div class="title"><h1>'+esc(x)+'</h1><small>'+esc(t)+'</small></div>';
const tile=t=>'<article class="tile stack">'+t+'</article>', date=d=>new Intl.DateTimeFormat('ko-KR',{month:'short',day:'numeric',weekday:'short',hour:'numeric',minute:'2-digit',timeZone:'Asia/Seoul'}).format(new Date(d));
const storeKey='ojjuda.roof.v2',link=new URL(location.href),invite=link.hash.slice(1);
let book={},current='',room=null,tab='roof',busy=false,polling=false,online=true,timer,turn=0;
try{book=JSON.parse(localStorage.getItem(storeKey))||{};current=localStorage.getItem(storeKey+'.last')||'';if(!Object.hasOwn(book,current))current=''}catch{}
const persist=()=>{localStorage.setItem(storeKey,JSON.stringify(book));localStorage.setItem(storeKey+'.last',current)};
const hasHost=()=>!!room&&room.host===room.me;
const name=id=>esc(room?.people.find(p=>p.id===id)?.nick||'떠난 친구');
const say=t=>{clearTimeout(timer);const node=dialog.open?$('#err'):$('#notice');if(node){node.textContent=t;timer=setTimeout(()=>node.textContent='',3400)}};
function sheet(t,h){
 $('#sheet').innerHTML=line('<h2>'+esc(t)+'</h2>',b('dismiss','닫기','sub'))+h+'<p id="err" class="error" role="alert"></p>';
 if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
}
function form(id,h,cta){return '<form data-form="'+id+'">'+h+'<button type="submit" class="primary">'+cta+'</button></form>'}
const field=(n,t,max=32,v='')=>'<label>'+t+'<input required name="'+n+'" maxlength="'+max+'" value="'+esc(v)+'" autocomplete="off"></label>';
const route=(id,remember=true)=>{
 dialog.close();
 if(remember&&id!==tab&&!location.hash){
  if(tab==='roof'&&id!=='roof'&&!history.state?.roomPage)history.pushState({roomPage:id},'',location.pathname+location.search);
  else if(id!=='roof')history.replaceState({roomPage:id},'',location.pathname+location.search);
  else if(history.state?.roomPage)history.back();
 }
 tab=id;draw();window.scrollTo(0,0)
};
window.addEventListener('popstate',e=>{
 const back=e.state?.roomPage;
 route(['play','groups','go'].includes(back)||room&&['plan','log','chat'].includes(back)?back:'roof',false)
});
const endpoint='https://ziezbdjofcugznowiuda.supabase.co/rest/v1/rpc/agit_v2_call';
async function request(op,args={},ticket=book[current]?.key,rid=current||null){
 const res=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json',apikey:'sb_publishable_iUpPUBr2HlJr9LhDRVtB0Q_toJUMazo'},body:JSON.stringify({ticket,rid,op,args}),signal:AbortSignal.timeout(10000)});
 const data=await res.json();
 if(!res.ok)throw Error(/[가-힣]/.test(data.message)?data.message:'연결을 확인하고 다시 시도해 주세요.');
 return data;
}
function accept(s){
 if(room&&room.id===s.id&&room.version>s.version)return;
 const changed=!room||room.id!==s.id||room.version!==s.version||JSON.stringify(room.people)!==JSON.stringify(s.people)||!online;
 online=true;room={...(room?.id===s.id?room:{}),...s};if(changed&&tab!=='go'&&tab!=='talk')draw();
}
async function write(op,args={},to){
 if(busy)return;busy=true;
 try{
  const fresh=['create','join'].includes(op),key=fresh?crypto.randomUUID():book[current]?.key;
  if(fresh){persist();if(invite&&op==='join')args.invite=invite}
  const before=current,s=await request(op,args,key);
  if(current!==before)return;
  if(op==='rotate'){book[current].link=s.invite;persist()}
  if(fresh){
   current=s.id;book[current]={key,title:s.title,link:s.invite||invite};persist();history.replaceState(null,'',location.pathname);
  }
  if(s.closed){forget();return}
  dialog.close();accept(s);if(to)route(to);else draw();
 }catch(e){say(e.name==='TimeoutError'?'연결이 늦어요. 모임 상태를 확인해 주세요.':e.message)}
 finally{busy=false}
}
function forget(){delete book[current];room=null;current='';persist();route('roof')}
async function sync(){
 if(busy||polling||!current||document.hidden)return;
 const id=current;polling=true;
 try{const s=await request('read',{version:room?.version});if(id===current&&!busy)accept(s)}
 catch(e){if(current===id){online=false;if(/다시 초대|모임이나 초대/.test(e.message)){room=null;tab='roof'}if(!room){detach();document.body.classList.remove('has-roof');main.innerHTML=title('모임을 열지 못했어요',e.message)+b('retry','다시 연결','primary')+b('forget','이 기기에서 목록 지우기','sub')}else{presence();$('#switch').textContent='연결 재시도 중'}}}
 finally{polling=false}
}
function start(id){current=Object.hasOwn(book,id)?id:'';room=null;persist();route('roof');sync()}
function landing(){
 if(location.hash.length>1)return '<div class="join-scene">'+tile(title('옥상에 초대받았어요','친구에게 보일 별명을 골라 주세요.')+form('join',field('nick','별명',12),'모임에 들어가기')+b('ignore','내 아지트로','sub'))+'</div>';
 return '<section class="terrace" aria-label="우리 옥상"><div class="plaza"><canvas width="941" height="1672" aria-hidden="true"></canvas>'+
 [['arcade','오락실'],['go','나들이'],['bunny','토끼와 장소 찾기'],['cat','고양이와 대화'],['duck','오리와 야식회담'],['plan','테이블에서 약속 잡기'],['chair','그룹 보기']].map(([id,t])=>'<button data-zone="'+id+'" aria-label="'+t+'">'+t+'<span class="who"></span></button>').join('')+
 '<button class="say" data-zone="cat">왔어?</button></div><button class="live-pill" data-a="groups"></button><button class="room-news"></button></section>';
}
function presence(){
 const pill=$('.live-pill');if(!pill)return;
 const bubble=$('.say'),news=$('.room-news');
 pill.replaceChildren();news.replaceChildren();if(!room){document.querySelectorAll('.who').forEach(t=>t.textContent='');bubble.textContent='왔어?'}
 if(!room)return;
 const here=seated(room);
 ['cat','bunny','duck','arcade'].forEach((id,i)=>{const tag=document.querySelector('[data-zone='+id+'] .who');if(tag)tag.textContent=here[i]?.nick||''});
 const one=document.createElement('span');one.textContent=room.title+' · '+(online?(here.length?'함께 '+(here.length+1)+'명':'내 옥상'):'다시 연결 중');pill.append(one);
 const newest=room.chat[0];
 bubble.textContent=here.length?'같이 놀자':'왔어?';
 const chosen=room.plans.find(p=>p.id===room.confirmed),info=document.createElement('span');
 if(chosen){news.dataset.a='plan';info.textContent=chosen.place+' · '+date(chosen.when)}
 else if(room.plans.length){news.dataset.a='plan';info.textContent='약속 투표 · 후보 '+room.plans.length+'곳  ›'}
 else if(room.board&&room.board.result==null){news.dataset.a='board';info.textContent='별 잇기 · '+(room.board.players.length===1?'대전 참가':'진행 중')+'  ›'}
 else{news.dataset.a='chat';info.textContent=newest?newest.nick+' · '+newest.text:'친구들과 대화하기  ›'}
 news.append(info);
}
function zone(id){
 if(id==='arcade')return route('play');
 if(id==='go'||id==='bunny')return route('go');
 if(id==='chair')return route('groups');
 if(id==='duck'){turn=pickSide=score=0;topics.sort(()=>Math.random()-.5);return route('talk')}
 if(!room)return create(null,id==='cat'?'대화할 모임 만들기':'약속할 모임 만들기');
 route(id==='cat'?'chat':'plan');
}
function settings(){
 const prefs={...audioPrefs(),...stagePrefs()};
 sheet('옥상 설정','<div class="stack">'+Object.entries({music:'옥상 재즈',fx:'터치 소리',motion:'캐릭터 움직임',rain:'밤비'}).map(([k,t])=>'<button class="roof-switch" data-a="preference" data-v="'+k+'" aria-pressed="'+!!prefs[k]+'">'+t+'</button>').join('')+
 '<div class="row wrap">'+b('play','오락실')+b('go','나들이')+b('groups','그룹')+'</div>'+note('고양이는 대화, 오리는 야식회담, 토끼는 장소 찾기, 테이블은 약속을 열어요.')+note('아지트 2.0 · 우리 옥상　2.1.0')+'</div>');
}
function openInvitation(){
 if(!room)return create();
 if(hasHost())return invitation();
 sheet('친구 초대',note('이 모임의 초대 링크는 모임장만 만들 수 있어요.')+'<div class="space"></div>'+b('chat','대화 열기','primary'));
}
function map(p){return '<a target="_blank" rel="noreferrer" href="https://map.naver.com/p/search/'+encodeURIComponent(p.address||p.place)+'">지도 열기 ↗</a>'}
function confirmed(p){return '<article class="tile meeting stack"><small class="gold">약속 확정</small><h2>'+esc(p.place)+'</h2><p>'+date(p.when)+'</p>'+note(esc(p.address))+'<div class="row wrap">'+map(p)+b('calendar','달력에 저장')+'</div></article>'}
function plans(){
 const chosen=room.plans.find(x=>x.id===room.confirmed);
 if(chosen)return title('우리 약속')+confirmed(chosen)+(hasHost()?b('next','추억에 남기고 다음 약속 잡기'):'');
 return title('약속 정하기','갈 수 있는 후보를 모두 골라 주세요.')+
 '<div class="row wrap">'+b('go','장소 찾기')+b('propose','＋ 직접 제안','accent')+'</div>'+
 (!room.plans.length?tile(note('첫 후보를 올리면 친구들이 투표할 수 있어요.')):'')+
 room.plans.map(p=>tile(line('<h2>'+esc(p.place)+'</h2>',hasHost()||p.by===room.me?b('drop','삭제','sub',p.id):'')+
 '<p>'+date(p.when)+'</p>'+note(esc(p.address))+
 note(p.votes.length+'명 가능　'+p.votes.map(name).join(' · '))+'<div class="row wrap">'+map(p)+b('vote',p.votes.includes(room.me)?'✓ 가능':'가능해요',p.votes.includes(room.me)?'on':'',p.id)+(hasHost()?b('confirm','확정','accent',p.id):'')+'</div>')).join('');
}
function proposal(p={}){
 if(!room)return create();
 if(room.confirmed)return route('plan');
 const today=new Date(Date.now()+32400000).toISOString().slice(0,10);
 const next=new Date(Date.now()+86400000+32400000).toISOString().slice(0,10);
 const day=p.start&&p.start>=today?p.start:p.end===today?today:next;
 const defaultTime=day===today&&Date.parse(day+'T18:30+09:00')<Date.now()?new Date(Date.now()+33000000).toISOString().slice(0,16):day+'T18:30';
 sheet('약속 후보',form('propose',field('place','장소',70,p.place)+'<input type="hidden" name="address" value="'+esc(p.address)+'">'+note(esc(p.address))+'<label>일시 · 한국 시간<input required type="datetime-local" name="when" value="'+esc(defaultTime)+'"></label>','투표에 올리기'));
}
function calendar(){
 const p=room.plans.find(x=>x.id===room.confirmed),fmt=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z/,'Z'),safe=s=>s.replace(/[\r\n]/g,' ').replace(/[\\;,]/g,'\\$&');
 const a=document.createElement('a');a.download='agit.ics';
 a.href=URL.createObjectURL(new Blob([['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Ojjuda//Rooftop//KO','BEGIN:VEVENT','UID:'+p.id+'@ojjuda.kr','DTSTAMP:'+fmt(new Date()),'DTSTART:'+fmt(new Date(p.when)),'SUMMARY:'+safe(room.title+' · '+p.place),'LOCATION:'+safe(p.address||p.place),'END:VEVENT','END:VCALENDAR',''].join('\r\n')],{type:'text/calendar'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
function feed(){
 const chat=tab==='chat',id=chat?'chat':'save',items=chat?room.chat:room.saved;
 return title(chat?'옥상 대화':'우리의 추억','최근 100개까지 모아 둬요.')+
 '<div class="list" id="feed">'+(items.length?(chat?[...items].reverse():items).map(m=>'<article class="msg '+(m.by===room.me?'mine':'')+'">'+line('<small>'+esc(m.nick)+' · '+date(m.at)+'</small>',hasHost()||m.by===room.me?b('remove','삭제','sub',m.id):'')+'<p>'+esc(m.text)+'</p></article>').join(''):note(chat?'오늘 어디서 만날까요?':'함께한 하루를 기록해 보세요.'))+'</div>'+
 form(id,'<textarea rows="2" required maxlength="300" name="text" aria-label="내용" placeholder="'+(chat?'친구들에게 한마디':'기억하고 싶은 순간')+'"></textarea>',chat?'보내기':'추억 남기기');
}
function board(){
 const g=room.board;
 if(!g)return title('별 잇기','가로, 세로, 대각선 중 세 칸을 먼저 이으면 승리!')+b('sit','먼저 자리 잡기','primary');
 const player=g.players.includes(room.me),active=g.players[g.turn-1]===room.me&&g.players.length===2&&g.result==null;
 const status=g.result!=null?(g.result===0?'무승부':name(g.players[g.result-1])+' 승리!'):g.players.length===1?'친구를 기다리고 있어요':active?'내 차례':name(g.players[g.turn-1])+' 차례';
 return line('<h1>별 잇기</h1>',b('play','놀이 목록','sub'))+line('<span class="gold">★ '+name(g.players[0])+'</span>','<span>☾ '+(g.players[1]?name(g.players[1]):'빈자리')+'</span>')+
 '<div class="board">'+g.cells.map((v,i)=>'<button aria-label="'+(i+1)+'번 칸 '+['빈칸','별','달'][v]+'" data-a="move" data-v="'+i+'" class="p'+v+(g.line?.includes(i)?' win':'')+'" '+(!active||v?'disabled':'')+'>'+['·','★','☾'][v]+'</button>').join('')+'</div>'+
 '<h2>'+(player||g.players.length<2?'':'관전 중 · ')+status+'</h2>'+(g.result==null&&!player&&g.players.length===1?note('어느 방향이든 세 칸을 먼저 이어요.'):'')+
 (g.result!=null?b('sit','새 판 열기','primary'):g.players.length===1&&!player?b('sit','대전 참가','primary'):player||Date.now()-Date.parse(g.last)>300000?b('quit','판 닫기','sub'):'');
}
const topics=[['비 오는 밤','옥상에서 빗소리 듣기','막차 타고 심야 영화'],['단골집에서','늘 먹던 메뉴','오늘의 신메뉴'],['하루의 초능력','친구와 순간 이동','오늘 밤 두 번 살기'],['즉흥 여행','해 뜨는 바다','별 쏟아지는 산'],['모임 사진','한 장뿐인 필름','끝없는 연속 촬영'],['겨울 간식','갓 구운 붕어빵','김 나는 어묵'],['의문의 초대장','내일의 나 만나기','열 살의 친구 만나기'],['밤 열한 시','한 판 더','간식 먹으러 가기']];
let pickSide=0,score=0;
function talk(){
 if(turn===topics.length)return title('오늘의 취향 궁합',score+' / '+topics.length+'번 통했어요!')+b('talk','한 번 더','primary')+b('play','놀이 목록');
 const [topic,a,z]=topics[turn];
 return line('<h2>야식회담</h2>',b('play','끝내기','sub'))+'<section class="story tile"><small>달빛 질문　'+(turn+1)+' / '+topics.length+'</small><h1>'+topic+'</h1><p>'+(pickSide?'다음 친구도 하나를 골라요':'먼저 하나를 고르고 넘겨주세요')+'</p></section>'+b('side',a,'primary',1)+b('side',z,'primary',2);
}
function draw(){
 const input=main.querySelector('textarea'),draft=input?.value,focus=document.activeElement===input,oldFeed=$('#feed'),scroll=oldFeed?.scrollTop,stick=!oldFeed||oldFeed.scrollHeight-oldFeed.clientHeight-scroll<32;
 $('#switch').textContent=!online&&current?'연결 재시도 중':room?room.title.slice(0,12):'내 모임';
 const home=tab==='roof'&&(!current||!!room);
 if(home&&document.body.classList.contains('has-roof')&&$('.terrace')&&location.hash.length<=1){presence();return}
 detach();document.body.classList.toggle('has-roof',home);
 nav.innerHTML=[['roof','아지트'],['groups','그룹'],['plan','약속'],['log','추억']].map(([id,t])=>b(id,icon(id)+t).replace('<button','<button '+((tab==='chat'?'groups':tab)===id?'aria-current="page"':''))).join('');
 if(!room&&current&&tab==='roof'){main.innerHTML=note('모임에 연결하고 있어요…');return}
 main.innerHTML=({roof:landing,groups:()=>people({book,current,room}),plan:plans,go:outing,play:arcade,chat:feed,log:feed,board,talk})[tab]();
 if($('.terrace')){mount($('.terrace'),zone);presence()}
 if(tab==='go')mountOuting({joined:!!room,pick:p=>room?proposal(p):create(p)});
 const next=main.querySelector('textarea');
 if(next&&input&&input.closest('form')?.dataset.form===next.closest('form').dataset.form){next.value=draft;if(focus)next.focus({preventScroll:true})}
 if($('#feed'))$('#feed').scrollTop=tab==='chat'&&stick?$('#feed').scrollHeight:scroll||0;
}
let selected=null;
function create(p=null,heading='새 모임'){
 selected=p;
 sheet(heading,form('create',field('title','모임 이름',34,p?.place?.slice(0,34)||'')+field('nick','내 별명',12)+note('이 기기에 참여 정보가 저장돼요. 초대 링크를 받은 사람은 대화와 기록을 볼 수 있어요.'),'모임 만들기'));
}
function invitation(){
 const url=location.origin+location.pathname+'#'+room.invite;
 sheet('친구 초대','<div class="stack">'+note('링크를 받은 누구나 이 모임에 들어올 수 있어요.')+'<input aria-label="초대 링크" id="inviteUrl" readonly value="'+esc(url)+'">'+b('copy','초대 링크 복사','primary')+(navigator.share?b('share','공유하기'):'')+'</div>');
}
function confirmAction(a,t,v=''){
 sheet(t,'<div class="stack">'+note(({close:'멤버와 모든 기록이 영구 삭제됩니다.',rotate:'이전 초대 링크는 더 이상 작동하지 않아요.',leave:'다시 들어오려면 초대가 필요해요.',next:'확정한 장소와 일시를 추억으로 옮겨요.',confirm:'투표를 마치고 이 약속으로 확정해요.',forget:'다시 들어오려면 초대 링크가 필요해요.'})[a]||'이 동작은 되돌릴 수 없어요.')+b('ok-'+a,'확인','primary',v)+'</div>');
}
document.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target,op=f.dataset.form,args=Object.fromEntries(new FormData(f));if(busy)return;
 if(op==='propose')args.when=new Date(args.when+':00+09:00').toISOString();
 const previous=current;
 await write(op,args,['create','join'].includes(op)?'roof':op==='propose'?'plan':null);
 if(op==='create'&&previous!==current&&room){if(selected)proposal(selected);else invitation();selected=null}
 if(op==='join'&&room&&previous!==current)draw();
 if(['chat','save'].includes(op)&&!f.isConnected){$('textarea').value='';if(op==='chat')$('#feed').scrollTop=$('#feed').scrollHeight}
});
document.addEventListener('click',async e=>{
 const btn=e.target.closest('[data-a]');if(!btn||busy)return;
 const a=btn.dataset.a,v=btn.dataset.v;
 if(a!=='preference')chime(a==='go'||a==='plan'?a:'tap');
 if(a==='dismiss')return dialog.close();
 if(a==='ignore'){history.replaceState(null,'',location.pathname);return start(localStorage.getItem(storeKey+'.last')||'')}
 if(a==='create')return create();
 if(a==='groups')return route('groups');
 if(a==='settings')return settings();
 if(a==='preference'){
  const on=btn.getAttribute('aria-pressed')!=='true';
  if(['fx','music'].includes(v))audioSet({...audioPrefs(),[v]:on});else adjustStage({[v]:on});
  btn.setAttribute('aria-pressed',String(on));chime('tap');return
 }
 if(a==='open'){history.replaceState(null,'',location.pathname);return start(v)}
 if(a==='retry')return sync();
 if(a==='invite')return openInvitation();
 if(a==='copy'||a==='share'){
  const field=$('#inviteUrl');try{if(a==='copy'){await navigator.clipboard.writeText(field.value);say('복사했어요')}else await navigator.share({title:room.title,url:field.value})}catch(err){if(err.name!=='AbortError'){field.select();say('주소를 길게 눌러 복사해 주세요')}}return;
 }
 if(['chat','board','log','plan','propose'].includes(a)&&!room)return create();
 if(a==='talk'){turn=pickSide=score=0;topics.sort(()=>Math.random()-.5)}
 if(a==='side'){
  if(!pickSide)pickSide=+v;
  else{const same=pickSide===+v;if(same)score++;turn++;pickSide=0;say(same?'통했어요!':'다른 선택! 서로 이유를 물어봐요')}
  return draw();
 }
 if(['roof','play','log','chat','plan','board','go','talk'].includes(a))return route(a);
 if(a==='propose')return proposal();
 if(a==='calendar')return calendar();
 if(a==='sit'||a==='vote')return write(a,{id:v});
 if(a==='move')return write('play',{game:room.board.id,pos:+v});
 if(a==='quit')return confirmAction(a,'이 판을 끝낼까요?',room.board.id);
 const prompts={close:'모임을 닫을까요?',leave:'모임에서 나갈까요?',drop:'후보를 지울까요?',remove:'기록을 지울까요?',rotate:'초대 링크를 바꿀까요?',next:'새 약속을 열까요?',confirm:'약속을 확정할까요?',forget:'이 기기에서 지울까요?'};
 if(prompts[a])return confirmAction(a,prompts[a],v);
 if(a==='ok-forget')return forget();
 if(a.startsWith('ok-'))return write(a.slice(3),{id:v,game:v});
});
if(invite){
 const known=Object.entries(book).find(([,g])=>g.link===invite);
 if(known){current=known[0];history.replaceState(null,'',location.pathname);persist()}
 else current='';
}
draw();sync();
window.addEventListener('hashchange',()=>location.reload());
document.addEventListener('visibilitychange',sync);
window.addEventListener('online',sync);
async function poll(){await sync();setTimeout(poll,tab==='board'?1300:tab==='chat'?2500:9500)}
setTimeout(poll,2000);



