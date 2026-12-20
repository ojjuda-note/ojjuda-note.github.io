/* One leaderboard for the arcade overview, game details and monthly archives. */
(() => {
 'use strict';
 const params=new URL(location.href).searchParams;
 let playStore=params.get('play_store')==='1';
 try{playStore ||= sessionStorage.getItem('ojjuda:play-store:agit:v1')==='1';}catch{}
 const groups = [
  {id:'multi',name:'함께하는 플레이',games:[
   ['onecard','원카드','연승'],['tank','탱크게임','연승'],
   ['tour','오쭈다 마블','연승'],['yut','윷놀이','연승'],['ttang','월드땅따먹기','연승'],
   ['janggi','장기','연승'],['chess','체스','연승'],['billiards','당구','연승']
  ]},
  {id:'solo',name:'혼자 하는 플레이',games:[
   ['solitaire','솔리테어',''],['sacheonseong','사천성',''],['mines','지뢰찾기',''],['ant','개미 사냥','점'],
   ['saetbyeol','샛별 키우기','점'],['mole','두더지 잡기','점'],['runner','쭈 달리기','점'],
   ['stacker','탑 쌓기','층'],['breakout','벽돌깨기','점'],['screw_box','나사 풀기 · 박스','점'],
   ['screw_flat','나사 풀기 · 평면','점'],['spot','틀린그림 찾기','장'],['archery','바람의 궁수','점'],
   ['chacha_rush','차차 러시!','점']
  ]},
  {id:'adult',name:'어른들 플레이',games:[
   ['matgo','막고','G'],['photo_ttang','포토땅따먹기','장']
  ]}
 ].filter(group=>!playStore||group.id!=='adult');
 const byId = new Map(groups.flatMap(group=>group.games.map(([id,name,unit])=>[id,{name,unit,group:group.id}])));
 const gameIds=[...byId.keys()];
 const guideGroups={billiards:'chess',breakout:'runner',chacha_rush:'runner',screw_flat:'screw_box'};
 const aliases = {__proto__:null,screw:'screw_box',carom4:'billiards',carom3:'billiards',pool8:'billiards'};
 const $ = selector=>document.querySelector(selector);
 const option=$('#ranking-game'),period=$('#ranking-period'),status=$('#ranking-status'),guide=$('#ranking-guide');
 const list=$('#ranking-leaders'),overview=$('#ranking-overview'),mine=$('#ranking-mine'),mineRow=$('#ranking-mine-row'),refresh=$('#ranking-refresh');
 if(!option||!period||!status||!list||!overview||!mine||!mineRow||!refresh)return;
 const overviewRows=new Map();
 const DETAIL_BUDGET_MS=4600;
 const playLink=$('#ranking-play'),monthPick=$('#ranking-month'),leadersTitle=$('#leaders-title'),rankTitle=$('#ranking-title');
 const validMonth=value=>typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value);
 const monthKey=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,7);
 const initialMonth=params.get('month');let selectedMonth=validMonth(initialMonth)&&initialMonth!==monthKey()?initialMonth:null;
 let currentMonth=monthKey();
 function setMonthOptions(data){
  const current=data?.currentMonth||currentMonth,chosen=selectedMonth||current;
  currentMonth=current;
  const months=[...new Set([current,chosen,...(data?.months||[]).map(item=>item.month)].filter(validMonth))].sort().reverse();
  monthPick.replaceChildren(...months.map(key=>{const item=document.createElement('option');item.value=key;item.textContent=key.slice(0,4)+'년 '+Number(key.slice(5,7))+'월'+(key===current?' · 이번 달':'');return item;}));monthPick.value=chosen;monthPick.disabled=months.length<2;
 }
 function hasRecord(record){
  if(selectedMonth&&record?.manualDisplay===true&&record.nick==='ojjuda')return true;
  if(record?.score==null||record.score==='')return false;
  const score=Number(record.score);
  return Number.isFinite(score)&&score>0;
 }
 function setPeriod(data){
  const [year,month]=(data?.month||selectedMonth||currentMonth).split('-');
  const label=`${year}년 ${Number(month)}월`;
  if(data?.closed){period.textContent=label;return;}
  const dated=Number.isFinite(Date.parse(data?.startsAt))&&Number.isFinite(Date.parse(data?.endsAt));
  period.textContent=label+(dated?` · ${clockLabel(data.startsAt)}부터 ${clockLabel(data.endsAt)}까지 (한국 시간)`:'');
 }
 function setHeading(){
  const all=game==='all';
  if(guide){
   guide.hash=all?'rankings':'rank-'+(guideGroups[game]||game);
   guide.textContent=selectedMonth?'현재 순위 기준':'순위 기준';
  }
  rankTitle.textContent=selectedMonth?'지난 게임 순위':'이번 달 게임 순위';
  leadersTitle.textContent=all?'게임별 1위':selectedMonth?'월간 1위':'현재 1~10위';
  list.setAttribute('aria-label',selectedMonth?'해당 월 1위':'이달 상위 10명');
  overview.setAttribute('aria-label','전체 게임 1위');
  overview.hidden=!all;list.hidden=all;
  document.querySelector('main').classList.toggle('is-overview',all);
  for(const [id,row] of overviewRows)row.link.href=gameUrl(id);
 }
 const raw=params.get('game');
 let game=!raw||raw==='all'||raw==='poker'||raw==='roulette'?'all':byId.has(raw)?raw:aliases[raw]||'sacheonseong';
 let client=null,request=0,resetTimer=null,lastEndsAt=0,viewerId;
 const memberId=session=>session?.user?.is_anonymous?null:(session?.user?.id||null);
 const scoreFormat=new Intl.NumberFormat('ko-KR');
 const periodFormat=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'numeric',hourCycle:'h23'});
 const number=value=>{
  try{return scoreFormat.format(BigInt(value));}
  catch{return String(value??'—');}
 };
 function formatScore(record,id,compact=false){
  if(record.score==null||record.score==='')return '—';
  const score=Number(record.score);
  if(!Number.isFinite(score)||score<0)return '—';
  if(id==='sacheonseong')return window.OjjudaSacheonseongRanking?.format(score)||'—';
  if(id==='solitaire')return window.OjjudaSolitaireRules?.record(score)?.time||'—';
  if(id==='mines')return window.OjjudaMinesRules?.record(score)?.time||'—';
  if(id==='mole'){
   const points=window.OjjudaMoleRanking?.rankingRecord(score)?.points;
   return points==null?'—':(compact&&window.OjjudaScoreFormat?window.OjjudaScoreFormat(points):number(points))+'점';
  }
  const unit=byId.get(id)?.unit||'점';
  return (compact&&(unit==='점'||unit==='G')&&window.OjjudaScoreFormat?window.OjjudaScoreFormat(score):number(record.score))+unit;
 }
 function describe(record,id){
  if(record.score==null||record.score==='')return '';
  const shared=window.OjjudaRankingDetails?.describe?.(id,record);
  if(typeof shared==='string'&&shared)return shared;
  const detail=[];
  if(id==='sacheonseong'||id==='archery'){
   if(Number.isInteger(Number(record.stage))&&Number(record.stage)>0&&Number(record.stage)<=(id==='sacheonseong'?200:220))detail.push(number(record.stage)+'단계');
  } else if(id==='solitaire'){
   const level=window.OjjudaSolitaireRules?.record(Number(record.score))?.name;
   if(level)detail.push(level);
  } else if(id==='mines'){
   const level=window.OjjudaMinesRules?.record(Number(record.score))?.name;
   if(level)detail.push(level);
  } else if(id==='mole'){
   const grid=window.OjjudaMoleRanking?.rankingRecord(record.score)?.grid;
   if(grid>=3)detail.push(`${grid}×${grid}`);
  } else if(id==='tank'&&Number.isInteger(Number(record.opponents))&&Number(record.opponents)>0&&Number(record.opponents)<=11)detail.push(`상대 ${record.opponents}명`);
  else if(['chess','janggi','billiards'].includes(id)){
   const variant={carom4:'4구',carom3:'3쿠션',pool8:'포켓볼'}[record.variant];
   const labels={online:'회원 대결',hard:'어려움',normal:'보통',easy:'쉬움'};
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
  points.title=points.textContent;
  li.append(position,who,points);return li;
 }
 function make(tag,text,className){
  const element=document.createElement(tag);
  if(text!=null)element.textContent=text;
  if(className)element.className=className;
  return element;
 }
 function gameUrl(id){
  const url=new URL(location.href);
  if(id==='all')url.searchParams.delete('game');else url.searchParams.set('game',id);
  if(selectedMonth)url.searchParams.set('month',selectedMonth);else url.searchParams.delete('month');
  return url.href;
 }
 function renderOverview(){
  const fragment=document.createDocumentFragment();
  for(const group of [{id:'all',name:'전체 게임',games:groups.flatMap(item=>item.games)}]){
   const section=make('section',null,'rank-section');section.dataset.group=group.id;
   const head=make('header',null,'rank-section-head');
   head.append(make('h3',group.name),make('span',group.games.length+'개 게임'));
   const rows=make('div',null,'overview-list');
   for(const [id,name] of group.games){
    const link=make('a',null,'rank-entry');link.dataset.game=id;link.href=gameUrl(id);
    link.setAttribute('aria-label',name+' 월간 순위 자세히 보기');
    const title=make('span',name,'game-name'),nickname=make('span','불러오는 중…','first-name');
    const detail=make('small',null,'first-detail');
    const person=make('span',null,'first-person'),score=make('strong','—','first-score');
    person.append(nickname,detail);link.append(title,person,score);
    link.addEventListener('click',event=>{
     if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
     event.preventDefault();selectGame(id);option.focus();
    });
    overviewRows.set(id,{link,nickname,detail,score});rows.append(link);
   }
   section.append(head,rows);fragment.append(section);
  }
  overview.replaceChildren(fragment);
 }
 function paintOverview(id,record,issue){
  const target=overviewRows.get(id);if(!target)return;
  target.nickname.className='first-name';target.detail.textContent='';target.score.textContent='—';target.link.removeAttribute('title');
  if(issue){
   target.nickname.textContent=issue==='member'?'로그인 후 확인':issue==='adult'?'성인 인증 후 확인':issue==='pending'?'보관 중':'조회 실패 · 새로고침';
   target.nickname.classList.add(issue==='error'?'is-error':'is-login');return;
  }
  if(!hasRecord(record)){
   target.nickname.textContent=selectedMonth?'해당 월 기록 없음':'이번 달 기록 없음';return;
  }
  target.nickname.textContent='1위 · '+String(record.nick||'익명').slice(0,80);
  target.nickname.classList.add('is-record');target.detail.textContent=describe(record,id);
  target.score.textContent=formatScore(record,id,true);
  if(target.detail.textContent)target.link.title=byId.get(id).name+' · '+target.detail.textContent;
 }
 function clearContent(){
  overview.classList.remove('is-guest');
  list.replaceChildren();mine.hidden=true;mineRow.replaceChildren();
  for(const target of overviewRows.values()){
   target.nickname.textContent='불러오는 중…';target.nickname.className='first-name';
   target.detail.textContent='';target.score.textContent='—';target.link.removeAttribute('title');
  }
 }
 async function within(work,ms){
  const controller=new AbortController();
  let timer;
  try{
   return await Promise.race([
    Promise.resolve().then(()=>work(controller.signal)),
    new Promise((_,reject)=>{timer=setTimeout(()=>{reject(Error('ranking_timeout'));controller.abort();},ms);})
   ]);
  }finally{clearTimeout(timer);}
 }
 function bounded(name,args,ms=12000){
  return within(signal=>{
   const query=client.rpc(name,args);
   return typeof query?.abortSignal==='function'?query.abortSignal(signal):query;
  },ms);
 }
 async function readHistory(gameId,month){
  const response=await bounded('community_game_monthly_history',{
   p_games:gameId==='all'?gameIds:[gameId],p_month:month?month+'-01':null
  });
  if(response.error)throw response.error;
  const data=response.data;
  if(!validMonth(data?.month)||!validMonth(data?.currentMonth)||!Array.isArray(data?.months)||!data?.leaders)throw Error('invalid_history');
  return data;
 }
 async function fillCurrentMonths(gameId,month,token){
  try{
   const data=await readHistory(gameId,null);
   if(token===request&&data.currentMonth===month)setMonthOptions(data);
  }catch{ /* Current standings can still be read if the month list is unavailable. */ }
 }
 function accessIssue(error,id){
  // 42501 also covers internal database permissions, not just viewer access.
  const reason=String(error?.message||'').trim();
  if(reason==='not_signed_in'||reason==='member_required')return 'member';
  return reason==='not_allowed'&&byId.get(id)?.group==='adult'?'adult':'error';
 }
 async function readWinner(id,token){
  try{
   const response=await bounded('community_game_monthly_personal',{p_game:id,p_guest_token:null},8000);
   if(response.error)throw response.error;
   if(!Array.isArray(response.data?.leaders))throw Error('invalid_rank_response');
   const record=response.data.leaders[0]||null;
   if(token===request)paintOverview(id,record);
   return {ok:true,record,data:response.data};
  }catch(error){return {ok:false,issue:accessIssue(error,id)};}
 }
 async function retrieveWinners(ids,token){
  let failures=0;
  for(let i=0;i<ids.length;i+=4){
   await Promise.all(ids.slice(i,i+4).map(async id=>{
    const result=await readWinner(id,token);
    if(token===request&&!result.ok){paintOverview(id,null,result.issue);if(result.issue==='error')failures++;}
   }));
   if(token!==request)break;
  }
  return failures;
 }
 async function loadOverview(historyData,token){
  // One Card's personal reader also repairs a partial or stale batch response.
  const onecardRead=readWinner('onecard',token);
  let data=historyData?.leaders;
  if(!data||!Object.keys(data).length){
   data=null;
   try{
    const response=await bounded('community_game_monthly_leaders',{p_games:gameIds},10000);
    if(!response.error&&response.data&&!Array.isArray(response.data)&&typeof response.data==='object'&&Object.keys(response.data).length)data=response.data;
   }catch{}
  }
  if(token!==request)return;
  const missing=[];
  for(const id of gameIds){
   if(id==='onecard')continue;
   if(data&&Object.prototype.hasOwnProperty.call(data,id))paintOverview(id,data[id]);
   else if(data&&byId.get(id).group==='adult')paintOverview(id,null,'adult');
   else missing.push(id);
  }
  const [onecard,failures]=await Promise.all([onecardRead,retrieveWinners(missing,token)]);
  if(token!==request)return;
  if(!onecard.ok){
   if(data?.onecard&&Number(data.onecard.score)>0)paintOverview('onecard',data.onecard);
   else paintOverview('onecard',null,onecard.issue);
  }
  const periodData=historyData||(validMonth(onecard.data?.month)?onecard.data:null);
  setPeriod(periodData);
  status.textContent=failures||(!onecard.ok&&onecard.issue==='error'&&!data?.onecard)?'일부 순위를 불러오지 못했어요. 새로고침해 주세요.':'';
  lastEndsAt=Date.parse(periodData?.endsAt);if(Number.isFinite(lastEndsAt))scheduleReset();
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
  const id=++request, currentDetail=game!=='all'&&!selectedMonth;
  const started=performance.now();
  clearContent();
  setHeading();period.textContent='순위를 확인하고 있어요…';status.textContent='월간 기록을 불러오는 중…';refresh.disabled=true;lastEndsAt=0;clearTimeout(resetTimer);
  try{
   if(!client){
    const config=window.OJJUDA_CONFIG;
    if(!config?.supabaseUrl||!config?.supabaseKey||!window.supabase?.createClient)throw Error('연결 설정을 불러오지 못했어요.');
    client=window.supabase.createClient(config.supabaseUrl,config.supabaseKey);
    client.auth.onAuthStateChange?.((event,session)=>{
     const next=memberId(session);
     if(next===viewerId)return;
     const initial=event==='INITIAL_SESSION'&&viewerId===undefined;
     viewerId=next;
     if(!initial){
      ++request;
      clearContent();
      setTimeout(()=>void load(),0);
     }
    });
   }
   const session=await within(()=>client.auth.getSession(),currentDetail?DETAIL_BUDGET_MS:12000);
   if(id!==request)return;
   if(session.error)throw session.error;
   viewerId=memberId(session.data.session);
   if(!viewerId){
    overview.classList.add('is-guest');
    setPeriod();
    for(const entry of gameIds)paintOverview(entry,null,'member');
    status.textContent='오락실 순위는 로그인 후 볼 수 있어요.';
    const actions=make('span',null,'ranking-account-actions');
    const login=make('a','로그인'),signup=make('a','회원가입','ranking-signup');
    login.href='/?auth=login&next=world';signup.href='/?auth=signup&next=world';
    actions.append(login,signup);status.append(actions);return;}
   // Past rankings use only the published monthly leaders and never live fallbacks.
   let archived=null;
   if(!currentDetail){
    try{archived=await readHistory(game,selectedMonth);}
    catch(error){if(selectedMonth)throw error;}
   }
   if(id!==request)return;
   if(archived){
    selectedMonth=archived.closed?archived.month:null;setMonthOptions(archived);setHeading();
    if(archived.closed){
     setPeriod(archived);
     if(archived.pending){
      for(const entry of gameIds)paintOverview(entry,null,'pending');
      status.textContent='해당 월의 순위를 보관 중이에요.';return;
     }
     if(game==='all'){
      const pendingGames=new Set(Array.isArray(archived.pendingGames)?archived.pendingGames:[]);
      for(const entry of gameIds){
       const allowed=Object.prototype.hasOwnProperty.call(archived.leaders,entry);
       const issue=pendingGames.has(entry)?'pending':!allowed&&byId.get(entry).group==='adult'?'adult':undefined;
       paintOverview(entry,archived.leaders[entry],issue);
      }
      status.textContent='';return;
     }
     if(!Object.prototype.hasOwnProperty.call(archived.leaders,game)&&byId.get(game)?.group==='adult'){status.textContent='성인 인증 후 확인할 수 있어요.';return;}
     const winner=archived.leaders[game];
     if(hasRecord(winner)){
      list.append(row(winner,1));
      status.textContent='';
     }
     else status.textContent='해당 월 기록이 없어요.';
     return;
    }
   }
   if(game==='all'){await loadOverview(archived,id);return;}
   const {data,error}=await bounded('community_game_monthly_personal',{
    p_game:game,p_guest_token:null
   },currentDetail?Math.max(1,DETAIL_BUDGET_MS-(performance.now()-started)):12000);
   if(id!==request)return;
   if(error)throw error;
   if(!data||!Array.isArray(data.leaders)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.month))throw Error('순위 자료 형식을 확인할 수 없어요.');
   if(data.month!==currentMonth)setMonthOptions({currentMonth:data.month});
   setPeriod(data);
   if(currentDetail)void fillCurrentMonths(game,data.month,id);
   for(const [i,record] of data.leaders.slice(0,10).entries())list.append(row(record,i+1));
   if(data.mine&&Number.isInteger(Number(data.mine.rank))&&Number(data.mine.rank)>10){
    mineRow.append(row(data.mine,Number(data.mine.rank)));mine.hidden=false;
   }
   status.textContent=data.leaders.length?'':'아직 이번 달 기록이 없어요. 첫 번째 주인공이 되어 보세요!';
   lastEndsAt=Date.parse(data.endsAt);if(Number.isFinite(lastEndsAt))scheduleReset();
  }catch(error){
   if(id!==request)return;
   setPeriod();
   if(game==='all')for(const entry of gameIds)paintOverview(entry,null,accessIssue(error,entry));
   const issue=accessIssue(error,game);
   status.textContent=issue==='member'?'회원 로그인 상태를 확인해 주세요.'
    :issue==='adult'?'회원 로그인 또는 성인 인증이 필요한 게임이에요. 아지트에서 확인해 주세요.'
    :'순위를 불러오지 못했어요. 잠시 후 새로고침해 주세요.';
  }finally{if(id===request)refresh.disabled=false;}
 }
 const allChoice=make('option','전체 게임');allChoice.value='all';option.append(allChoice);
 for(const [id,meta] of byId){const choice=document.createElement('option');choice.value=id;choice.textContent=meta.name;option.append(choice);}
 function updatePlayLink(destination){
  if(game==='all'){
   playLink.hidden=true;
   playLink.removeAttribute('href');
   return;
  }
  playLink.href='/world.html?game='+encodeURIComponent(destination)+(playStore?'&play_store=1':'');
  playLink.setAttribute('aria-label',byId.get(game).name+' 게임 바로가기');
  playLink.hidden=false;
 }
 function selectGame(id){
  game=id==='all'||byId.has(id)?id:'all';option.value=game;updatePlayLink(game);
  history.replaceState(history.state,'',gameUrl(game));void load();
 }
 if(raw&&game==='all'&&raw!=='all')history.replaceState(history.state,'',gameUrl('all'));
 renderOverview();option.value=game;setMonthOptions(null);
 monthPick.addEventListener('change',()=>{
  selectedMonth=monthPick.value===currentMonth?null:monthPick.value;
  history.replaceState(history.state,'',gameUrl(game));void load();
 });
 updatePlayLink(['carom4','carom3','pool8'].includes(raw)?raw:game);
 option.addEventListener('change',()=>selectGame(option.value));
 refresh.addEventListener('click',()=>void load());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&lastEndsAt&&Date.now()>=lastEndsAt)void load();});
 void load();
})();
