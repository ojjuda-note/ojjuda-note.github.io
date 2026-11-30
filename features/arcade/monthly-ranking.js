/* One small leaderboard reader shared by every game's entry/result links. */
(() => {
 'use strict';
 const games = [
  ['sacheonseong','사천성',''],['solitaire','솔리테어',''],['mines','지뢰찾기',''],
  ['saetbyeol','샛별 키우기','점'],['mole','두더지 잡기','점'],['runner','쭈 달리기','점'],
  ['stacker','탑 쌓기','층'],['breakout','벽돌깨기','점'],['screw_box','나사 풀기 · 박스','점'],
  ['screw_flat','나사 풀기 · 평면','점'],['spot','틀린그림 찾기','장'],['archery','바람의 궁수','점'],
  ['chacha_rush','차차 러시!','점'],['onecard','원카드','연승'],['bang','뱅','연승'],['tank','탱크','연승'],
  ['tour','오쭈다 투어','연승'],['yut','윷놀이','연승'],['ttang','땅따먹기','연승'],['janggi','장기','연승'],
  ['chess','체스','연승'],['billiards','당구','연승'],['matgo','맞고','G'],
  ['poker','포커','G'],['roulette','룰렛','G'],['photo_ttang','포토 땅따먹기','장']
 ];
 const byId = new Map(games.map(([id,name,unit])=>[id,{name,unit}]));
 const aliases = {__proto__:null,screw:'screw_box',carom4:'billiards',carom3:'billiards',pool8:'billiards'};
 const $ = selector=>document.querySelector(selector);
 const option=$('#ranking-game'),period=$('#ranking-period'),status=$('#ranking-status');
 const list=$('#ranking-leaders'),mine=$('#ranking-mine'),mineRow=$('#ranking-mine-row'),refresh=$('#ranking-refresh');
 const params=new URL(location.href).searchParams;
 const playLink=$('#ranking-play'),monthPick=$('#ranking-month'),leadersTitle=$('#leaders-title'),rankTitle=$('#ranking-title'),rankEyebrow=$('#ranking-eyebrow');
 const validMonth=value=>typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value);
 const monthKey=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,7);
 const initialMonth=params.get('month');let selectedMonth=validMonth(initialMonth)?initialMonth:null;
 function setMonthOptions(data){
  const current=data?.currentMonth||monthKey(),chosen=selectedMonth||current;
  const months=[...new Set([current,chosen,...(data?.months||[]).map(item=>item.month)].filter(validMonth))].sort().reverse();
  monthPick.replaceChildren(...months.map(key=>{const item=document.createElement('option');item.value=key;item.textContent=key.slice(0,4)+'년 '+Number(key.slice(5,7))+'월'+(key===current?' · 이번 달':'');return item;}));monthPick.value=chosen;monthPick.disabled=months.length<2;
 }
 function setPeriod(data){const [year,month]=data.month.split('-');period.textContent=`${year}년 ${Number(month)}월 · ${clockLabel(data.startsAt)}부터 ${clockLabel(data.endsAt)}까지 (한국시간)`;}
 function setHeading(){rankTitle.textContent=selectedMonth?'지난 월간 게임 순위 🏆':'이번 달 게임 순위 🏆';rankEyebrow.textContent=selectedMonth?'MONTHLY ARCHIVE':'MONTHLY TOP 10';leadersTitle.textContent=selectedMonth?'보관된 1위':'현재 1~10위';list.setAttribute('aria-label',selectedMonth?'해당 월 보관 1위':'이달 상위 10명');}
 let playStore=params.get('play_store')==='1';
 try{playStore ||= sessionStorage.getItem('ojjuda:play-store:agit:v1')==='1';}catch{}
 const raw=params.get('game');
 let game=byId.has(raw)?raw:aliases[raw]||'sacheonseong';
 let client=null,request=0,resetTimer=null,lastEndsAt=0,viewerId;
 const memberId=session=>session?.user?.is_anonymous?null:(session?.user?.id||null);
 const scoreFormat=new Intl.NumberFormat('ko-KR');
 const periodFormat=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'numeric',hourCycle:'h23'});
 const number=value=>{
  try{return scoreFormat.format(BigInt(value));}
  catch{return String(value??'—');}
 };
 function formatScore(record,id){
  const score=Number(record.score);
  if(!Number.isFinite(score)||score<0)return '—';
  if(id==='sacheonseong')return window.OjjudaSacheonseongRanking?.format(score)||'—';
  if(id==='solitaire')return window.OjjudaSolitaireRules?.record(score)?.time||'—';
  if(id==='mines')return window.OjjudaMinesRules?.record(score)?.time||'—';
  if(id==='mole'){
   const points=window.OjjudaMoleRanking?.rankingRecord(score)?.points;
   return points==null?'—':(window.OjjudaScoreFormat?.(points)??number(points))+'점';
  }
  const unit=byId.get(id)?.unit||'점';
  return ((unit==='점'||unit==='G')&&window.OjjudaScoreFormat?window.OjjudaScoreFormat(score):number(record.score))+unit;
 }
 function describe(record,id){
  const shared=window.OjjudaRankingDetails?.describe?.(id,record);
  if(typeof shared==='string'&&shared)return shared;
  const detail=[];
  if(id==='sacheonseong'||id==='archery'){
   if(Number.isInteger(Number(record.stage))&&Number(record.stage)>0)detail.push(number(record.stage)+'단계');
  } else if(id==='solitaire'){
   const level=window.OjjudaSolitaireRules?.record(Number(record.score))?.name;
   if(level)detail.push(level);
  } else if(id==='mines'){
   const level=window.OjjudaMinesRules?.record(Number(record.score))?.name;
   if(level)detail.push(level);
  } else if(id==='mole'){
   const grid=window.OjjudaMoleRanking?.rankingRecord(record.score)?.grid;
   if(grid>=3)detail.push(`${grid}×${grid}`);
  } else if(id==='tank'&&Number(record.opponents)>0)detail.push(`${record.opponents}명 상대`);
  else if(['chess','janggi','billiards'].includes(id)){
   const variant={carom4:'4구',carom3:'3쿠션',pool8:'포켓볼'}[record.variant];
   const labels={online:'회원대결',hard:'어려움',normal:'보통',easy:'쉬움'};
   if(id==='janggi')Object.assign(labels,{hard:'과거 고난도 · 어려움급',hard_exact:'어려움',pro:'프로',master:'마스터',grandmaster:'그랜드마스터'});
   const level=labels[record.difficulty];
   if(variant)detail.push(variant);if(level)detail.push(level);
  }
  return detail.join(' · ');
 }
 function row(record,place){
  const li=document.createElement('li');li.className='rank-row';
  if(record.me===true)li.classList.add('is-me');
  const position=document.createElement('span');position.className='rank-place';position.textContent=`${place}위`;
  const who=document.createElement('div');who.className='rank-person';
  const name=document.createElement('strong');name.textContent=String(record.nick||'익명').slice(0,80);
  if(record.me===true){const label=document.createElement('span');label.className='me-tag';label.textContent='나';name.append(label);}
  who.append(name);
  const detail=describe(record,game);
  if(detail){const small=document.createElement('small');small.textContent=detail;who.append(small);}
  const points=document.createElement('span');points.className='rank-points';points.textContent=formatScore(record,game);
  const unit=byId.get(game)?.unit;
  if(unit==='점'||unit==='G'){
   const exact=game==='mole'?window.OjjudaMoleRanking?.rankingRecord(record.score)?.points:record.score;
   if(exact!=null)points.title=number(exact)+unit;
  }
  li.append(position,who,points);return li;
 }
 function clockLabel(value){
  const parts=periodFormat.formatToParts(new Date(value));
  const part=type=>parts.find(item=>item.type===type)?.value||'?';
  return `${part('month')}월 ${part('day')}일 ${part('hour')}시`;
 }
 function scheduleReset(){
  clearTimeout(resetTimer);
  if(!lastEndsAt)return;
  const remaining=lastEndsAt-Date.now();
  resetTimer=setTimeout(()=>{if(Date.now()>=lastEndsAt)void load();else scheduleReset();},Math.max(1000,Math.min(3600000,remaining+500)));
 }
 async function load(){
  const id=++request;list.replaceChildren();mine.hidden=true;mineRow.replaceChildren();
  setHeading();period.textContent='순위를 확인하고 있어요…';status.textContent='월간 기록을 불러오는 중…';refresh.disabled=true;lastEndsAt=0;clearTimeout(resetTimer);
  try{
   if(!client){
    const config=window.OJJUDA_CONFIG;
    if(!config?.supabaseUrl||!config?.supabaseKey||!window.supabase?.createClient)throw Error('연결 설정을 불러오지 못했어요.');
    client=window.supabase.createClient(config.supabaseUrl,config.supabaseKey);
    client.auth.onAuthStateChange((event,session)=>{
     const next=memberId(session);
     if(next===viewerId)return;
     const initial=event==='INITIAL_SESSION'&&viewerId===undefined;
     viewerId=next;
     if(!initial){
      ++request;
      list.replaceChildren();mine.hidden=true;mineRow.replaceChildren();
      setTimeout(()=>void load(),0);
     }
    });
   }
   const session=await client.auth.getSession();
   if(id!==request)return;
   if(session.error)throw session.error;
   viewerId=memberId(session.data.session);
   if(!viewerId){status.textContent='오락실 순위는 로그인 후 볼 수 있어요.';
    const login=document.createElement('a');login.href='/?auth=login&next=world';login.textContent='로그인';status.append(' ',login);return;}
   // Historical data is a frozen monthly winner, not a reconstructed live top 10.
   let archived=null;
   try{
    const response=await client.rpc('community_game_monthly_history',{p_games:[game],p_month:selectedMonth?selectedMonth+'-01':null}).abortSignal(AbortSignal.timeout(12000));
    if(response.error)throw response.error;
    if(!validMonth(response.data?.month)||!validMonth(response.data?.currentMonth)||!Array.isArray(response.data?.months)||!response.data?.leaders)throw Error('invalid_history');
    archived=response.data;
   }catch(error){if(selectedMonth)throw error;}
   if(id!==request)return;
   if(archived){
    selectedMonth=archived.closed?archived.month:null;setMonthOptions(archived);setHeading();
    if(archived.closed){
     setPeriod(archived);
     if(archived.pending){status.textContent='해당 월의 순위를 보관 중이에요.';return;}
     if(!Object.prototype.hasOwnProperty.call(archived.leaders,game)&&['matgo','poker','roulette','photo_ttang'].includes(game)){status.textContent='성인 인증 후 확인할 수 있어요.';return;}
     const winner=archived.leaders[game];
     if(winner&&Number(winner.score)>0){list.append(row(winner,1));status.textContent='지난 월은 보관된 1위 기록만 제공돼요.';}
     else status.textContent='해당 월에는 보관된 기록이 없어요.';
     return;
    }
   }
   const {data,error}=await client.rpc('community_game_monthly_personal',{
    p_game:game,p_guest_token:null
   }).abortSignal(AbortSignal.timeout(12000));
   if(id!==request)return;
   if(error)throw error;
   if(!data||!Array.isArray(data.leaders)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.month))throw Error('순위 자료 형식을 확인할 수 없어요.');
   setPeriod(data);
   for(const [i,record] of data.leaders.slice(0,10).entries())list.append(row(record,i+1));
   if(data.mine&&Number.isInteger(Number(data.mine.rank))&&Number(data.mine.rank)>10){
    mineRow.append(row(data.mine,Number(data.mine.rank)));mine.hidden=false;
   }
   status.textContent=data.leaders.length?'':'아직 이번 달 기록이 없어요. 첫 번째 주인공이 되어 보세요!';
   lastEndsAt=Date.parse(data.endsAt);if(Number.isFinite(lastEndsAt))scheduleReset();
  }catch(error){
   if(id!==request)return;
   status.textContent=error?.code==='42501'||/not_allowed|not_signed_in/.test(error?.message||'')
    ?(['matgo','poker','roulette','photo_ttang'].includes(game)?'회원 로그인 또는 성인 인증이 필요한 게임이에요. 아지트에서 확인해 주세요.':'회원 로그인 상태를 확인해 주세요.')
    :'순위를 불러오지 못했어요. 잠시 후 새로고침해 주세요.';
  }finally{if(id===request)refresh.disabled=false;}
 }
 for(const [id,meta] of byId){const choice=document.createElement('option');choice.value=id;choice.textContent=meta.name;option.append(choice);}
 function updatePlayLink(destination){
  if(playStore||game==='poker'||game==='roulette'){
   playLink.hidden=true;
   playLink.removeAttribute('href');
   return;
  }
  playLink.href='/world.html?game='+encodeURIComponent(destination);
  playLink.setAttribute('aria-label',byId.get(game).name+' 게임 바로가기');
  playLink.hidden=false;
 }
 option.value=game;setMonthOptions(null);
 monthPick.addEventListener('change',()=>{selectedMonth=monthPick.value===monthKey()?null:monthPick.value;const url=new URL(location.href);if(selectedMonth)url.searchParams.set('month',selectedMonth);else url.searchParams.delete('month');history.replaceState(null,'',url);void load();});
 updatePlayLink(['carom4','carom3','pool8'].includes(raw)?raw:game);
 option.addEventListener('change',()=>{game=option.value;updatePlayLink(game);const url=new URL(location.href);url.searchParams.set('game',game);history.replaceState(null,'',url);void load();});
 refresh.addEventListener('click',()=>void load());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&lastEndsAt&&Date.now()>=lastEndsAt)void load();});
 void load();
})();
