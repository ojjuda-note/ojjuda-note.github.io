(() => {
'use strict';
function mount(root=document,options={}){
const integrated=root!==document, visible=()=>!integrated||!root.host.hidden;
const lifetime=new AbortController();
const listen=(target,type,fn)=>target.addEventListener(type,fn,{signal:lifetime.signal});
let authSubscription, markReady;
const ready=new Promise(resolve=>{markReady=resolve;});
const stopMask=window.OjjudaWordMask?.watchInputs(root,'input[maxlength]:not([type=search]):not([type=password]),textarea[maxlength]');
const Age=(() => {
 'use strict';
 const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const modes = [['all','전체'],['adults','성인전용'],['minors','청소년 전용'],['range','나이대 설정']];
 const validAge = (value, fallback) => Number.isInteger(Number(value)) && Number(value)>=14 && Number(value)<=150 ? Number(value) : fallback;
 function label(room = {}) {
  if (room.age_policy === 'adults') return '성인 전용';
  if (room.age_policy === 'minors') return '청소년 전용';
  if (room.age_policy === 'range') return `만 ${validAge(room.min_age,14)}~${validAge(room.max_age,150)}세`;
  return '연령 제한 없음';
 }
 const policy = room => modes.some(([value])=>value===room?.age_policy) ? room.age_policy : 'all';
 function badge(room = {}) { return `<span class="tag age-tag" data-age-policy="${policy(room)}">${escape(label(room))}</span>`; }
 function note(room = {}) { return room.age_eligible === false ? `<p class="hint age-note" role="status">${escape(room.age_note || '이 그룹의 연령 조건에 맞지 않아 이용할 수 없어요.')}</p>` : ''; }
 function fields(room = {}, editing = false) {
  const mode = policy(room), lo = validAge(room.min_age,20), hi = validAge(room.max_age,29);
  return `<fieldset class="age-settings" data-age-policy="${mode}"><legend>참여 연령</legend><label class="field">연령 조건<select name="age_policy">${modes.map(([v,t])=>`<option value="${v}" ${v===mode?'selected':''}>${t}</option>`).join('')}</select></label><p class="age-preview" data-age-preview role="status" aria-live="polite" aria-atomic="true">${badge(room)}</p><div data-age-range ${mode==='range'?'':'hidden'}><label class="field">나이대 빠른 선택<select data-age-preset><option value="">직접 입력</option>${[['14-18','만 14~18세'],['20-29','20대'],['30-39','30대'],['40-49','40대'],['50-59','50대'],['60-69','60대'],['70-150','70세 이상']].map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label><div class="two"><label class="field">최소 나이<input name="min_age" type="number" min="14" max="150" step="1" inputmode="numeric" value="${lo}" ${mode==='range'?'required':'disabled'}></label><label class="field">최대 나이<input name="max_age" type="number" min="14" max="150" step="1" inputmode="numeric" value="${hi}" ${mode==='range'?'required':'disabled'}></label></div></div><p class="hint">만 19세가 되는 해의 1월 1일부터 성인 전용 그룹에 참여할 수 있어요. 청소년 전용 그룹은 만 14세 생일부터 이 기준에 이르기 전까지 이용할 수 있어요. <a href="/terms.html#adult-year">연령 기준 안내</a><br>한국 시간 기준, 가입 시 입력한 생년월일로 판단해요. 본인인증된 정보는 아니에요. 방장도 같은 조건을 충족해야 해요.${editing?'<br>기존 그룹원이 새 조건에 맞지 않으면 변경할 수 없어요.':''}</p></fieldset>`;
 }
 function bind(form) {
  if (!form?.elements.age_policy) return;
  const mode=form.elements.age_policy, lo=form.elements.min_age, hi=form.elements.max_age;
  const range=form.querySelector('[data-age-range]'), preset=form.querySelector('[data-age-preset]');
  const settings=mode.closest('.age-settings'), preview=settings.querySelector('[data-age-preview]');
  const paint=()=>{
   const selected=policy({age_policy:mode.value}), lower=Number(lo.value), upper=Number(hi.value);
   settings.dataset.agePolicy=selected;
   preview.innerHTML=badge({age_policy:selected,min_age:lo.value,max_age:hi.value});
   if(selected==='range' && (lo.value==='' || hi.value==='' || !Number.isInteger(lower) || !Number.isInteger(upper) || lower<14 || upper>150 || lower>upper))
    preview.querySelector('.age-tag').textContent='나이대 설정 · 나이 범위를 확인해 주세요.';
  };
  const validate=()=>{hi.setCustomValidity(mode.value==='range' && lo.value!=='' && hi.value!=='' && Number(lo.value)>Number(hi.value)?'최대 나이는 최소 나이 이상이어야 해요.':'');paint();};
  const sync=()=>{const on=mode.value==='range';range.hidden=!on;for(const el of [lo,hi]){el.disabled=!on;el.required=on;}preset.disabled=!on;validate();};
  mode.addEventListener('change',sync);
  for(const el of [lo,hi])el.addEventListener('input',()=>{preset.value='';validate();});
  preset.addEventListener('change',()=>{if(preset.value){[lo.value,hi.value]=preset.value.split('-');validate();}});
  sync();
 }
 return Object.freeze({label,badge,note,fields,bind});
})();

// Keep this order and hash stable: a room's immutable UUID owns its appearance.
// Existing rooms and every device get the same design without another database read.
// A group whose owner chose a cover photo shows that picture instead; a group
// without one keeps the illustration its UUID already picks on every device.
const groupCovers=new Map();
const COVER_SHAPE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/cover\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|avif)$/i;
const COVER_PICK=/^image\/(jpeg|png|webp|avif)$/;
const coverPathOf=value=>typeof value==='string'&&COVER_SHAPE.test(value)?value:null;
const roomCover=room=>coverPathOf(room?.cover_path)||coverPathOf(groupCovers.get(room?.id));
const GroupAppearance=(()=>{
 const themes=[['picnic','bear-picnic'],['lounge','cozy-room'],['seaside','puppy-beach'],['teatime','rabbit-tea'],['starlight','sky-whale'],['sunbeam','window-cat']];
 function theme(room){
  let hash=2166136261;
  for(const ch of String(room.id||'').toLowerCase())hash=Math.imul(hash^ch.charCodeAt(0),16777619)>>>0;
  return themes[hash%themes.length];
 }
 const picture=room=>window.OjjudaCozyArt?.forGroup(room)||{theme:theme(room)[0],src:'/assets/screw-flat/'+theme(room)[1]+'-v1.webp'};
 const attributes=room=>`data-group-theme="${picture(room).theme}"${roomCover(room)?' data-cover':''}`;
 const artwork=(room,eager=false)=>{const cover=roomCover(room);return `<img class="group-artwork" src="${picture(room).src}" alt="" aria-hidden="true" width="640" height="640" loading="${eager?'eager':'lazy'}" decoding="async"${cover?` data-cover-path="${cover}"`:''}>`;};
 return Object.freeze({attributes,artwork,theme,picture});
})();

const activities=window.OjjudaGroupActivities;
const $=s=>root.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=()=>{if(crypto.randomUUID)return crypto.randomUUID();const a=crypto.getRandomValues(new Uint8Array(16));a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;return [...a].map((b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('');};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sharedCode=()=>{const code=new URLSearchParams(location.hash.slice(1)).get('invite');return UUID.test(code||'')?code:null;};
function linkedRoom(){
 const match=location.hash.match(/^#room=([^&]+)$/);
 return match&&UUID.test(match[1])?match[1].toLowerCase():null;
}
const bucket='group-media', types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif','video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov','video/x-m4v':'m4v'};
const ATTACHMENT_LIMIT=10;
const dayOf=v=>new Date(v).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}), today=()=>dayOf(Date.now());
const dateOptions={timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'short'};
const dayFormat=new Intl.DateTimeFormat('ko-KR',dateOptions);
const timeFormat=new Intl.DateTimeFormat('ko-KR',{...dateOptions,hour:'2-digit',minute:'2-digit'});
const dateText=(v,all=false)=>(all?dayFormat:timeFormat).format(new Date(v));
let client,user,rooms=[],posts=[],directory=[],directoryQuery='',directoryDraft='',directorySort='activity',onlyMine=options.onlyMine===true,directoryHasMore=false,roomId=null,view='list',filter='all',query='',queryDraft='',date='',month=today().slice(0,7),more=false,epoch=0,loading=false,observer,toastTimer,authEpoch=0,navigationRun=0,directoryLoading=false,refreshRequest=null,mutationRun=0,mutating=0,invitationRun=0;
const reads=new Map(),signatures=new WeakMap();let renderedRoomId=null;
const mediaCache=new Map(),mediaPending=new Map(),mediaQueue=[];
let mediaBytes=0,mediaActive=0,mediaGeneration=0;
const MEDIA_CACHE_LIMIT=48*1024*1024,MEDIA_PARALLEL=3;
const currentRoom=()=>rooms.find(r=>r.id===roomId), activeRooms=()=>rooms.filter(r=>!r.deleting&&r.age_eligible!==false&&!r.password_confirmation_required);
// A remembered ID is only a hint. Membership and room gates always come from
// the current account's verified directory response, never from storage.
let partyVisit=0;
const partyKey=()=> 'ojjuda:agit:last-group:'+user.id;
function canResumeParty(visit){
 return visit===partyVisit&&integrated&&user&&visible()&&!document.hidden&&!lifetime.signal.aborted&&
  !roomId&&!linkedRoom()&&!sharedCode()&&!root.querySelector('dialog[open]');
}
function resumeParty(){
 const joined=rooms.filter(r=>r.is_member!==false&&UUID.test(r.id));
 if(!joined.length){onlyMine=false;render();return true;}
 let last;
 try{last=localStorage.getItem(partyKey());}catch{}
 const target=joined.find(r=>r.id===last)||(joined.length===1?joined[0]:null);
 if(!target||target.deleting||target.age_eligible===false)return false;
 route(target.id);
 // A shortcut bypasses the directory's cover lookup. Fetch just this image
 // without holding up the room or replacing its contents when it arrives.
 if(!roomCover(target))void loadCovers([target.id]).then(()=>{
  const cover=roomCover(target),hero=$('.group-room-hero'),img=hero?.querySelector('.group-artwork');
  if(!cover||!img||img.dataset.coverPath||currentRoom()!==target||!visible()||!user)return;
  hero.setAttribute('data-cover','');img.dataset.coverPath=cover;applyCovers(hero);
 });
 return true;
}
const lockIcon='<svg class="group-lock" role="img" aria-label="비밀번호 그룹" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
const searchIcon='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.8" cy="10.8" r="6.5"/><path d="m16 16 5 5"/></svg>';
function notify(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3200);}
function failure(e){if(e instanceof TypeError)return '그룹에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';if(e?.code==='42501')return e.message||'권한이 없어요. 다시 로그인하거나 그룹 가입 상태를 확인해 주세요.';if(e?.code==='22P02')return '초대코드나 입력한 내용을 확인해 주세요.';if(e?.code==='23514'||e?.code==='23502')return '필수 항목과 글자 수를 확인해 주세요.';return e?.message||'연결하지 못했어요. 다시 시도해 주세요.';}
async function rpc(name,args,read=false){
 const id=user?.id,requestedRoom=roomId,access=privateAccessEpoch;if(!id)throw Error('로그인해 주세요.');
 const key=read?JSON.stringify([id,mutationRun,name,args]):null;let request=read?reads.get(key):null;
 if(!request){if(!read){mutationRun++;mutating++;}request=Promise.resolve().then(()=>client.rpc(name,args));if(read)reads.set(key,request);}
 try{const {data,error}=await request;if(id!==user?.id)throw Error('로그인 계정이 바뀌었어요.');
 if(requestedRoom&&read&&access!==privateAccessEpoch&&name==='group_board'&&!['rooms','directory'].includes(args.p_action))throw Error('그룹 이용 상태가 바뀌었어요.');
 if(error){
  if(error.code==='42501'&&error.message==='그룹 비밀번호를 다시 입력해 주세요.'&&requestedRoom&&requestedRoom===roomId&&currentRoom()){
   currentRoom().password_confirmation_required=true;render();
  }
  throw error;
 }if(data?.ok===false&&data.reason?.startsWith('password_'))throw Object.assign(Error(data.message||'그룹 비밀번호를 확인해 주세요.'),{reason:data.reason});
 return data;}
 finally{if(read){if(reads.get(key)===request)reads.delete(key);}else mutating--;}
}
const api=(action,payload={})=>rpc('group_board',{p_action:action,p_payload:payload},['rooms','directory','feed','calendar','members','requests','comments','deletion_files','activity_state'].includes(action));
const invitationApi=(action,payload={})=>rpc('group_invitation',{p_action:action,p_payload:payload},['received','search','preview_link'].includes(action)||action==='link'&&!payload.rotate);
function cachedMedia(path){const entry=mediaCache.get(path);if(!entry)return null;mediaCache.delete(path);mediaCache.set(path,entry);return entry.url;}
function trimMediaCache(protectedPath){
 if(mediaBytes<=MEDIA_CACHE_LIMIT)return;
 const used=new Set([...root.querySelectorAll('img[src^="blob:"],video[src^="blob:"]')].map(el=>el.src));
 for(const [path,entry] of mediaCache){
  if(mediaBytes<=MEDIA_CACHE_LIMIT||mediaCache.size<=1)break;
  if(path===protectedPath||used.has(entry.url))continue;
  URL.revokeObjectURL(entry.url);mediaCache.delete(path);mediaBytes-=entry.bytes;
 }
}
function clearMedia(purge=false){
 observer?.disconnect();
 if(!purge){trimMediaCache();return;}
 mediaGeneration++;
 for(const entry of mediaCache.values())URL.revokeObjectURL(entry.url);
 mediaCache.clear();mediaBytes=0;
 for(const job of mediaQueue.splice(0))job.reject(Error('사진 화면이 바뀌었어요.'));
 mediaPending.clear();
}
function cacheMedia(path,blob){
 const cached=cachedMedia(path);if(cached)return cached;
 const url=URL.createObjectURL(blob),bytes=blob.size||0;
 mediaCache.set(path,{url,bytes});mediaBytes+=bytes;trimMediaCache(path);
 return url;
}
function mediaDeadline(work, ms=12000, abort){
 let timer;
 return Promise.race([Promise.resolve(work),new Promise((_,reject)=>{timer=setTimeout(()=>{abort?.();reject(Error('사진을 불러오는 시간이 길어졌어요.'));},ms);})]).finally(()=>clearTimeout(timer));
}
function pumpMedia(){
 while(mediaActive<MEDIA_PARALLEL&&mediaQueue.length){
  const job=mediaQueue.shift();mediaActive++;
  Promise.resolve().then(()=>{
   const controller=new AbortController();
   const download=client.storage.from(bucket).download(job.path,{}, {signal:controller.signal});
   return mediaDeadline(download,12000,()=>controller.abort());
  }).then(({data,error})=>{
   if(error)throw error;
   if(job.generation!==mediaGeneration||job.owner!==user?.id)throw Error('사진 요청이 만료됐어요.');
   job.resolve(cacheMedia(job.path,data));
  }).catch(job.reject).finally(()=>{
   mediaActive--;
   if(mediaPending.get(job.path)===job)mediaPending.delete(job.path);
   pumpMedia();
  });
 }
}
function requestMedia(path,priority=1){
 const hit=cachedMedia(path);if(hit)return Promise.resolve(hit);
 const existing=mediaPending.get(path);
 if(existing){if(priority<existing.priority){existing.priority=priority;mediaQueue.sort((a,b)=>a.priority-b.priority);}return existing.promise;}
 const job={path,priority,owner:user?.id,generation:mediaGeneration};
 job.promise=new Promise((resolve,reject)=>{job.resolve=resolve;job.reject=reject;});
 mediaPending.set(path,job);mediaQueue.push(job);mediaQueue.sort((a,b)=>a.priority-b.priority);pumpMedia();
 return job.promise;
}
// One small read supplies the covers of every row a list already shows. A cover
// lookup never blocks a list or a room: failures simply keep the illustration.
let coverRun=0,coversUnavailable=false;
async function loadCovers(ids){
 if(coversUnavailable)return false;
 const missing=[...new Set((ids||[]).filter(id=>id&&!groupCovers.has(id)))].slice(0,120);
 if(!missing.length)return false;
 const run=++coverRun;
 try{
  const data=await rpc('group_covers',{p_room_ids:missing},true);
  if(run!==coverRun||!data||typeof data!=='object'||Array.isArray(data))return false;
  for(const id of missing)groupCovers.set(id,coverPathOf(data[id]));
  return true;
 }catch(error){
  // A deployment without the cover read keeps every group on its illustration
  // instead of repeating the same failing request on each list load.
  if(error?.code==='PGRST202'||error?.code==='42883'||/could not find the function/i.test(error?.message||''))coversUnavailable=true;
  return false;
 }
}
// Cover bytes stay in the same private bucket and cache as every other picture.
async function ensureCovers(rows,ticket){
 const ids=(rows||[]).map(row=>row?.id).filter(Boolean);
 if(!await loadCovers(ids)||ticket!==epoch)return false;
 if($('#directory'))drawDirectory();
 applyCovers($('#app'));
 return true;
}
function applyCovers(scope){
 const box=scope||root;
 for(const img of box.querySelectorAll('img[data-cover-path]')){
  if(img.dataset.coverState)continue;
  const path=img.dataset.coverPath,host=img.closest('[data-cover]');
  img.dataset.coverState='loading';
  requestMedia(path,img.closest('.group-room-hero')?0:2).then(url=>{
   if(!img.isConnected||img.dataset.coverPath!==path)return;
   img.src=url;img.dataset.coverState='ready';host?.setAttribute('data-cover-ready','');
  }).catch(()=>{
   if(!img.isConnected)return;
   img.dataset.coverState='failed';
   host?.removeAttribute('data-cover');host?.removeAttribute('data-cover-ready');
  });
 }
}
async function makePreview(file){
 if(!file?.type?.startsWith('image/')||file.size<=48*1024)return null;
 let source,sourceUrl;
 try{
  if(typeof createImageBitmap==='function')source=await createImageBitmap(file);
  else{
   sourceUrl=URL.createObjectURL(file);
   source=await new Promise((resolve,reject)=>{
    const img=new Image(),timeout=setTimeout(()=>reject(Error('사진 준비 시간 초과')),10000);
    img.onload=()=>{clearTimeout(timeout);resolve(img);};
    img.onerror=()=>{clearTimeout(timeout);reject(Error('사진 형식을 읽지 못했어요.'));};
    img.src=sourceUrl;
   });
  }
  const width=source.width||source.naturalWidth,height=source.height||source.naturalHeight;
  if(!width||!height)return null;
  const scale=Math.min(1,768/Math.max(width,height));
  if(scale===1&&file.size<160*1024)return null;
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
  const context=canvas.getContext('2d');if(!context)return null;
  context.drawImage(source,0,0,canvas.width,canvas.height);
  const preview=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.76));
  canvas.width=canvas.height=0;
  return preview?.type==='image/webp'&&preview.size>0&&preview.size<file.size&&preview.size<=1048576?preview:null;
 }catch{return null;}
 finally{source?.close?.();if(sourceUrl)URL.revokeObjectURL(sourceUrl);}
}
function gate(message=sharedCode()?'로그인 후 초대를 수락해 주세요.':'로그인하면 내 그룹을 볼 수 있어요.') {
 if(integrated)root.host.removeAttribute('data-group-room');
 uncoverRoom();epoch++;discardRoomContent();
 const params=new URLSearchParams({auth:'login',next:'groups'}),invite=sharedCode(),room=linkedRoom();
 if(invite)params.set('invite',invite);else if(room)params.set('room',room);
 $('#app').innerHTML=`<section class="hero"><div><h1>그룹</h1></div></section><div class="empty"><strong>${esc(message)}</strong><a href="/?${esc(params.toString())}" class="back">로그인 · 가입 →</a></div>`;
}
// Dialogs own a real history entry; Back dismisses them before changing rooms.
let dialogSequence=0, pendingDialogDismiss=null, returningToDirectory=false, directoryReturnTimer=null;
let groupHistoryIndex=Number(history.state?.ojjudaGroupIndex)||0,groupHistoryMaximum=groupHistoryIndex;
function directoryPath(){return integrated?location.pathname+location.search:location.pathname;}
function pushGroupState(state,href){groupHistoryMaximum=++groupHistoryIndex;history.pushState({...state,ojjudaGroupIndex:groupHistoryIndex},'',href);}
const groupDialogs=new Map();
function groupRouteState(){const state={...(history.state||{})};delete state.ojjudaGroupDialog;return state;}
function replaceGroupRoute(href){
 const state=groupRouteState();
 if(!new URL(href,location.href).hash)delete state.ojjudaGroupDirectory;
 history.replaceState(state,'',href);
}
function dialog(title,body){
 const d=document.createElement('dialog'),id=++dialogSequence;d.className='dialog';d.dataset.groupDialog=String(id);d.setAttribute('aria-label',title);d.innerHTML=`<header class="dialog-head"><h2>${esc(title)}</h2><button type="button" data-close aria-label="닫기">✕</button></header><div class="dialog-body">${body}</div>`;
 (integrated?root:document.body).append(d);const prev=root.activeElement;d.showModal();groupDialogs.set(id,d);
 // A new dialog can replace one that was closed synchronously by the same action.
 const previous=history.state?.ojjudaGroupDialog,previousDialog=groupDialogs.get(previous);
 const method=previous&&!previousDialog?.open?'replaceState':'pushState';
 if(method==='pushState')pushGroupState({...history.state,ojjudaGroupDialog:id},location.href);
 else history.replaceState({...history.state,ojjudaGroupDialog:id},'',location.href);
 d.querySelector('[data-close]').onclick=()=>d.close();
 d.addEventListener('close',()=>{
  d.remove();groupDialogs.delete(id);prev?.isConnected&&prev.focus({preventScroll:true});
  if(user&&history.state?.ojjudaGroupDialog===id)history.back();
 });
 return d;
}
// A room is part of the group list only while this visit still owns the same
// Agit history entry. After another tab is visited the world navigation records
// a new entry, and stepping Back from there leaves the group for that tab.
function directoryBehindRoom(){
 const state=history.state,origin=state?.ojjudaGroupDirectory;
 return !!origin && origin.room===roomId && origin.worldIndex===(state?.ojjudaWorldHistory?.index??null);
}
function returnToDirectory(){
 if(returningToDirectory)return;
 const state=history.state,origin=state?.ojjudaGroupDirectory;
 if(directoryBehindRoom()){
  // A completed editor may occupy another visit in this same room. Return to
  // the captured directory, not whichever room entry is immediately before us.
  const nav=window.navigation;
  const previous=origin.key && nav?.entries().find(entry=>entry.key===origin.key);
  const distance=origin.key ? (previous?nav.currentEntry.index-previous.index:0) : groupHistoryIndex-origin.index;
  if(distance>0){
   returningToDirectory=true;
   // A cancelled traversal (a cross-document Back, for one) never fires
   // popstate; release the lock so the list button keeps working.
   clearTimeout(directoryReturnTimer);
   directoryReturnTimer=setTimeout(()=>{returningToDirectory=false;},1200);
   history.go(-distance);return;
  }
 }
 // Direct room links and visits that left the group have no directory behind them.
 route(null,true);
}
function route(id=null,replace=false){
 const changed=id!==roomId;
 uncoverRoom();navigationRun++;if(changed){query='';queryDraft='';filter='all';}roomId=id;date='';posts=[];
 const href=id?'#room='+id:directoryPath(),entry=history.state?.ojjudaGroupDialog;
 // Completing a dialog replaces that transient screen, without adding a dead Back step.
 if(replace || entry&&!groupDialogs.get(entry)?.open)replaceGroupRoute(href);
 else if(new URL(href,location.href).href!==location.href){
  const state=groupRouteState();
  delete state.ojjudaGroupDirectory;
  if(id && !location.hash)state.ojjudaGroupDirectory={room:id,index:groupHistoryIndex,key:window.navigation?.currentEntry?.key,worldIndex:state.ojjudaWorldHistory?.index??null};
  pushGroupState(state,href);
 }
 render();if(changed)resetRoomScroll();void loadFeed();
}
function resetRoomScroll(){
 const scroller=integrated?root.host:document.scrollingElement;
 if(scroller)scroller.scrollTop=0;
}
// The room keeps one row of controls: back, name and a ··· menu that holds the
// secondary actions (links, management, refresh).
function roomMenuMarkup(r){
 const invite=!(r.deleting||r.age_eligible===false||r.password_confirmation_required);
 const manage=(r.age_eligible!==false&&!r.password_confirmation_required)||r.owner_id===user.id;
 return `<div class="room-more-menu" id="room-more-menu" role="menu" aria-label="그룹 메뉴" hidden><button type="button" role="menuitem" data-action="share-page" aria-label="그룹원용 링크 공유">그룹원용 링크</button>${invite?'<button type="button" role="menuitem" data-action="share">가입 초대 링크</button>':''}${manage?`<button type="button" role="menuitem" data-action="manage">${r.owner_id===user.id?'그룹 관리':'그룹원'}</button>`:''}<button type="button" role="menuitem" data-action="refresh">새로고침</button></div>`;
}
function closeRoomMenu(){
 const menu=$('#room-more-menu'),toggle=$('[data-action="room-menu"]');
 if(!menu||menu.hidden)return;
 menu.hidden=true;toggle?.setAttribute('aria-expanded','false');
}
function toggleRoomMenu(open){
 const menu=$('#room-more-menu'),toggle=$('[data-action="room-menu"]');
 if(!menu||!toggle)return;
 const show=typeof open==='boolean'?open:menu.hidden;
 menu.hidden=!show;toggle.setAttribute('aria-expanded',String(show));
 if(show)menu.querySelector('[role="menuitem"]')?.focus?.();else toggle.focus?.();
}
function render(unavailable=false,party=null){epoch++;loading=false;directoryLoading=false;const r=currentRoom();renderedRoomId=r?.id||null;
 if(integrated)root.host.toggleAttribute('data-group-room',!!r);
 if(r?.password_confirmation_required||r?.age_eligible===false)discardRoomContent();else clearMedia();
$('#app').innerHTML=`${r?`<div class="room-body" ${GroupAppearance.attributes(r)}><div class="room-head"><section class="hero group-room-hero" ${GroupAppearance.attributes(r)}>${GroupAppearance.artwork(r,true)}<div class="hero-top"><button type="button" class="room-back" data-action="home" aria-label="그룹 목록으로">← 그룹 목록</button><h1>${esc(r.name)}</h1><button type="button" class="room-more-toggle" data-action="room-menu" aria-haspopup="menu" aria-expanded="false" aria-controls="room-more-menu" aria-label="그룹 메뉴 더보기">···</button></div></section>${roomMenuMarkup(r)}</div>`:`<section class="hero group-directory-hero"><div class="hero-top"><h1>그룹</h1><button type="button" class="mine-toggle" data-action="mine" aria-pressed="${onlyMine}" aria-label="내 그룹만 보기">내 그룹만 보기</button></div><div class="actions"><button class="primary" data-action="create">＋ 그룹 만들기</button><button type="button" class="page-share" data-action="share-page" aria-label="그룹 목록 공유">목록 공유</button></div></section>`}
${!r?`<section class="toolbar directory-toolbar"><form class="group-search-form" data-group-search="directory" role="search"><input type="search" id="directory-query" maxlength="100" enterkeyhint="search" value="${esc(directoryDraft)}" placeholder="${integrated?'그룹 검색':'그룹 이름 검색'}" aria-label="그룹 이름 검색"><button type="submit" class="group-search-button" aria-label="그룹 검색" title="검색">${searchIcon}</button></form><div class="directory-sort" role="group" aria-label="그룹 정렬">${[['activity','최근활동'],['members','회원수'],['created','최근생성']].map(([key,label])=>`<button type="button" data-sort="${key}" class="${directorySort===key?'active':''}" aria-pressed="${directorySort===key}">${label}</button>`).join('')}</div></section>${unavailable?'<p class="hint" role="status">이 그룹을 열 수 없어요. 목록에서 참여 중인 그룹을 확인해 주세요.</p>':''}<section id="group-invitations" class="feed" hidden></section><section id="directory" class="feed" aria-label="그룹 목록" aria-live="polite"><p class="empty">불러오는 중…</p></section><button class="more" id="directory-more" hidden>더 보기</button>`:
`<div class="room-context"><p class="muted">${r.description?'<span class="room-desc" title="'+esc(r.description)+'">'+esc(r.description)+'</span>':''}<span class="room-count">${r.member_count}명</span> ${Age.badge(r)}</p></div>
${r.password_confirmation_required&&r.age_eligible!==false?`<form class="group-access-form" data-unlock-room>${passwordField('그룹 비밀번호','current-password',true)}<p class="error" role="alert"></p><button class="primary" type="submit">비밀번호 확인</button></form>`:r.deleting?`<div class="empty"><strong>그룹 삭제를 마무리해 주세요.</strong><button data-action="resume-delete" class="danger">삭제 계속하기</button></div>`:r.age_eligible===false?`<div class="empty">${Age.note(r)}${r.owner_id===user.id?'<p>그룹 관리에서 연령 조건을 변경하거나 그룹을 삭제할 수 있어요.</p>':'<button data-action="age-leave" class="danger">그룹 나가기</button>'}</div>`:
`<div class="toolbar room-toolbar"><div class="view" role="group" aria-label="보기 방식"><button type="button" data-view="list" class="${view==='list'?'active':''}" aria-pressed="${view==='list'}">게시글</button><button type="button" data-view="calendar" class="${view==='calendar'?'active':''}" aria-pressed="${view==='calendar'}">캘린더</button>${integrated&&options.play?'<button type="button" data-action="play-together">게임</button>':''}</div><form class="group-search-form" data-group-search="posts" role="search"><input type="search" id="search" maxlength="100" enterkeyhint="search" value="${esc(queryDraft)}" placeholder="검색" aria-label="게시글과 일정 검색"><button type="submit" class="group-search-button" aria-label="게시글과 일정 검색" title="검색">${searchIcon}</button></form><button type="button" class="room-compose" data-action="compose" aria-label="새 글 올리기">＋ ${view==='calendar'||filter==='event'?'약속':'올리기'}</button></div>
<div class="filter-row">${[['all','전체'],['post','글·사진·동영상'],['event','약속']].map(([id,label])=>`<button type="button" class="filter ${filter===id?'active':''}" data-filter="${id}" aria-pressed="${filter===id}">${label}</button>`).join('')}<span id="result-caption" class="room-sort">최근 올린 순서</span><button type="button" class="quiet" data-action="clear-date" ${date?'':'hidden'}>날짜 선택 해제</button></div><div id="calendar" ${view==='calendar'?'':'hidden'}></div><div id="group-fresh-start" class="group-fresh-start" hidden></div><section id="feed" class="feed" aria-live="polite"></section><button id="load-more" class="more" hidden>더 보기</button></div>`}`}`;
$('#app').onclick=handleClick;
applyCovers($('#app'));
const unlockForm=$('[data-unlock-room]');
if(unlockForm)bindPasswordForm(unlockForm,async password=>{
 const target=r.id;await api('unlock',{room_id:target,password});
 if(roomId!==target||!unlockForm.isConnected)return;
 await reloadRooms();render();await loadFeed();
});
for (const form of $('#app').querySelectorAll('[data-group-search]')) {
 const input=form.querySelector('input[type="search"]'),directorySearch=form.dataset.groupSearch==='directory';
 input.addEventListener('input',event=>{
  if(directorySearch)directoryDraft=input.value;else queryDraft=input.value;
  // The native clear control does not submit the search form.
  if(!event.isComposing&&!input.value&&(directorySearch?directoryQuery:query))applySearch();
 });
 form.addEventListener('submit',event=>{
  event.preventDefault();
  applySearch();
  input.blur();
 });
 function applySearch(){
  if(directorySearch){
   directoryDraft=input.value;directoryQuery=directoryDraft.trim();epoch++;directoryLoading=false;
   void loadHome();
  }else{
   queryDraft=input.value;query=queryDraft.trim();epoch++;loading=false;void loadFeed();
  }
 }
}
$('#load-more')?.addEventListener('click',()=>loadFeed(true));$('#directory-more')?.addEventListener('click',()=>loadDirectory(true));
if(!r)void loadHome({party});}
function discardRoomContent(){
 privateAccessEpoch++;posts=[];clearMedia(true);
 for(const d of root.querySelectorAll('dialog[open]'))d.close();
}
const accessSurface=integrated?root.host:document.body;
let accessStatus,accessRun=0, privateAccessEpoch=0;
function uncoverRoom(){
 accessRun++;accessSurface.removeAttribute('data-group-checking');accessStatus?.remove();accessStatus=null;
}
function coverRoom(){
 if(!roomId||!user)return;
 accessRun++;accessSurface.setAttribute('data-group-checking','');
 if(!accessStatus){
  accessStatus=document.createElement('p');accessStatus.className='group-access-status';accessStatus.setAttribute('role','status');
  $('#app').before(accessStatus);
 }
 accessStatus.textContent='그룹을 확인하고 있어요…';
}
async function checkRoomAccess(forceRender=false){
 if(!user||!roomId||document.hidden||!visible())return;
 const run=++accessRun,target=roomId,prior=currentRoom();
 try{
  if(!await reloadRooms()){
   if(accessStatus&&run===accessRun)void checkRoomAccess(forceRender);
   return;
  }
  if(run!==accessRun)return;
  const room=currentRoom();
  if(forceRender===true||roomId!==target||prior?.deleting!==room?.deleting||prior?.age_eligible!==room?.age_eligible||
     Boolean(room?.password_confirmation_required)!==!!$('[data-unlock-room]')){
   render();if(room&&!room.password_confirmation_required)void loadFeed();
  }
  uncoverRoom();
 }catch(error){
  if(run!==accessRun||!accessStatus)return;
  accessStatus.textContent='그룹을 확인하지 못했어요. ';
  const retry=document.createElement('button');retry.type='button';retry.textContent='다시 확인';retry.onclick=checkRoomAccess;accessStatus.append(retry);
 }
}
async function reloadRooms(){const run=mutationRun,data=await api('rooms');if(run!==mutationRun)return;rooms=data;
 await loadCovers(rooms.map(r=>r.id));if(run!==mutationRun)return;
 if(roomId&&!rooms.some(r=>r.id===roomId)){discardRoomContent();roomId=null;replaceGroupRoute(directoryPath());}return true;}
async function refresh({quiet=false}={}){
 if(refreshRequest?.run===navigationRun&&refreshRequest.mutation===mutationRun)return refreshRequest.promise;
 // An explicit refresh also revisits covers other owners may have changed.
 if(!quiet)groupCovers.clear();
 // Do not replace an in-flight directory search with an automatic refresh.
 if(quiet&&directoryLoading)return;
 const run=navigationRun,mutation=mutationRun,prior=JSON.stringify(currentRoom());
 const request=(async()=>{try{
  if(!roomId){if(!$('#directory'))render();await loadHome({preserve:quiet});return;}
  await reloadRooms();if(run!==navigationRun)return;
  if(renderedRoomId!==roomId||prior!==JSON.stringify(currentRoom())||!$('#feed')&&!$('[data-unlock-room]')){render();await loadFeed();}
  else if(!quiet||posts.length<=40&&![...root.querySelectorAll('video')].some(v=>!v.paused&&!v.ended))await loadFeed(false,{quiet});
 }catch(e){notify(failure(e));}})();
 const holder={run,mutation,promise:request};refreshRequest=holder;try{await request;}finally{if(refreshRequest===holder)refreshRequest=null;}
}
function directoryCards(rows){return rows.map(r=>`<article class="post group-card" data-group="${r.id}" ${GroupAppearance.attributes(r)}>
 <div class="group-card-cover">${GroupAppearance.artwork(r)}<div class="group-card-heading"><span class="tag group-status">${r.deleting?'삭제 중':r.is_member?'내 그룹':r.password_required?'비밀번호 가입':r.auto_join?'자동 가입':'가입 가능'}</span><h3><button type="button" class="group-preview-title" data-preview-group="${r.id}">${r.password_required?lockIcon:''}${esc(r.name)}</button></h3></div></div>
 <div class="group-card-body">${Age.badge(r)}${Age.note(r)}${r.description?`<p class="muted group-description">${esc(r.description)}</p>`:''}
 <div class="group-card-footer"><span class="metadata">${r.owner_name?esc(r.owner_name)+" · ":""}${r.member_count}명</span><div class="actions">${r.is_member?`<button data-room="${r.id}" class="primary">들어가기 <span aria-hidden="true">↗</span></button>`:!r.auto_join&&r.requested?`<span class="muted">가입 승인 대기 중</span><button data-cancel-request="${r.id}">신청 취소</button>`:`<button data-request="${r.id}" class="primary" ${r.age_eligible===false?'disabled':''}>${r.age_eligible===false?'연령 조건 확인':r.password_required?'비밀번호 입력하고 가입':r.auto_join?'바로 가입':'가입 신청'} <span aria-hidden="true">↗</span></button>`}</div></div></div></article>`).join('');}
function drawDirectory(){
 const box=$('#directory');if(!box)return;
 const search=directoryQuery.trim().toLowerCase();
 const deleting=rooms.filter(r=>r.deleting&&r.name.toLowerCase().includes(search)).map(r=>({...r,is_member:true,owner_name:'나'}));
 const rows=[...deleting,...directory];
 const signature=JSON.stringify([onlyMine,directoryQuery,directorySort,...rows,...rows.map(r=>roomCover(r))]);
 if(signatures.get(box)!==signature){
  const message=onlyMine?(search?'내 그룹에서 검색 결과가 없어요.':'아직 가입한 그룹이 없어요.'):(search?'검색한 그룹이 없어요.':'첫 그룹을 만들어 보세요.');
  const reset=search?'<button type="button" data-action="clear-group-search">검색 지우기</button>':'';
  const more=onlyMine?'<button type="button" data-action="search-all">'+(search?'전체 그룹에서 다시 찾기':'추천 그룹 보기')+'</button>':'';
  const create=onlyMine&&!search?'<button type="button" class="primary" data-action="create">그룹 만들기</button>':'';
  box.innerHTML=directoryCards(rows)||`<div class="empty">${message}${search||onlyMine?`<div class="actions">${reset}${more}${create}</div>`:''}</div>`;
  signatures.set(box,signature);
 }
 $('#directory-more').hidden=!directoryHasMore;
 const invites=$('#group-invitations');if(invites)invites.hidden=onlyMine||!invites.querySelector('article');
 applyCovers($('#directory'));
}
function paintDirectory(data,append=false){
 const box=$('#directory');if(!box)return;
 const incoming=data.slice(0,40);
 directory=append?[...new Map([...directory,...incoming].map(r=>[r.id,r])).values()]:incoming;
 directoryHasMore=data.length>40;
 drawDirectory();
}
function beginResults(box,scope,moreButton){
 box.setAttribute('aria-busy','true');
 const key=JSON.stringify(scope);
 if(box.dataset.scope===key)return false;
 box.dataset.scope=key;
 signatures.delete(box);
 box.innerHTML=integrated?'<div class="directory-loading"><p role="status">불러오는 중…</p><div class="oj-skeleton" aria-hidden="true"><span></span><span></span><span></span></div></div>':'<p class="empty" role="status">불러오는 중…</p>';
 moreButton.hidden=true;
 return true;
}
function readError(error){
 return `<div class="empty"><p class="error" role="alert">${esc(failure(error))}</p><button type="button" data-action="refresh">다시 불러오기</button></div>`;
}
async function loadHome({preserve=false,party=null}={}){
 const box=$('#directory');if(!box)return;const ticket=++epoch,q=directoryQuery,sort=directorySort,mine=onlyMine,run=mutationRun;directoryLoading=true;$('#directory-more').disabled=true;
 if(beginResults(box,[q,sort,mine],$('#directory-more'))){directory=[];directoryHasMore=false;}
 try{const data=await rpc('group_home_sorted',{p_query:q,p_sort:sort,p_mine:mine},true);if(ticket!==epoch||run!==mutationRun||!box.isConnected)return;
  rooms=data.rooms;
  if(canResumeParty(party)&&!directoryDraft&&resumeParty())return;
  if(!preserve||directory.length<=40)paintDirectory(data.directory);else drawDirectory();paintInvitations(data.invitations);
  void ensureCovers([...data.rooms,...data.directory],ticket);
 }catch(e){
  if(ticket!==epoch||!box.isConnected)return;
  if(!preserve||!signatures.has(box)){
   signatures.delete(box);directory=[];directoryHasMore=false;$('#directory-more').hidden=true;
   box.innerHTML=readError(e);
  }else notify(failure(e));
 }finally{if(ticket===epoch){box.removeAttribute('aria-busy');directoryLoading=false;if($('#directory-more'))$('#directory-more').disabled=false;}}
}
async function loadDirectory(append=false){
 const box=$('#directory');if(!box||append&&directoryLoading)return;const ticket=++epoch,q=directoryQuery,run=mutationRun;directoryLoading=true;$('#directory-more').disabled=true;
 try{const data=await api('directory',{query:q,sort:directorySort,mine:onlyMine,offset:append?directory.length:0});if(ticket!==epoch||run!==mutationRun||!box.isConnected)return;paintDirectory(data,append);void ensureCovers(data,ticket);}
 catch(e){if(ticket===epoch&&box.isConnected)notify(failure(e));}
 finally{if(ticket===epoch){directoryLoading=false;if($('#directory-more'))$('#directory-more').disabled=false;}}
}
async function loadFeed(append=false,{quiet=false}={}){
 const box=$('#feed');if(!box||!roomId||append&&loading)return;const ticket=++epoch,run=mutationRun;loading=true;const last=append?posts.at(-1):null;$('#load-more').disabled=true;
 if(!append&&beginResults(box,[roomId,filter,query,date,view,view==='calendar'?month:null],$('#load-more'))){
  posts=[];more=false;clearMedia();
  $('#result-caption').textContent='';
  if($('#group-fresh-start'))$('#group-fresh-start').hidden=true;
 }
 try{
  const payload={room_id:roomId,filter,query,date,before:last?.created_at,before_id:last?.id};
  const [data,days]=await Promise.all([api('feed',payload),view==='calendar'&&!append?api('calendar',{room_id:roomId,filter,query,month:month+'-01'}):null]);
  if(ticket!==epoch||run!==mutationRun||!box.isConnected)return;
  const firstPage=!append&&!signatures.has(box)&&view==='list'&&!navigator.connection?.saveData;
  if(integrated&&!append&&!quiet&&visible()&&!document.hidden&&UUID.test(roomId)){
   try{localStorage.setItem(partyKey(),roomId);}catch{}
  }
  more=data.length>40;const incoming=data.slice(0,40),next=append?[...new Map([...posts,...incoming].map(p=>[p.id,p])).values()]:incoming;
  if(append){const ids=new Set(posts.map(p=>p.id));box.insertAdjacentHTML('beforeend',incoming.filter(p=>!ids.has(p.id)).map(postCard).join(''));}
  else if(signatures.get(box)!==JSON.stringify(next)+(next.length?'':query?'search':date?'dated':'all')){clearMedia();box.innerHTML=next.map(postCard).join('')||`<div class="empty"><strong>${query?'검색한 글이나 일정이 없어요.':date?'이 날짜의 기록이 없어요.':'아직 올라온 기록이 없어요.'}</strong></div>`;}
  const prompt=$('#group-fresh-start');
  if(prompt&&!append){
   const lastPost=Date.parse(next[0]?.created_at??'');
   const quietRoom=!query&&!date&&filter==='all'&&view==='list'&&(!Number.isFinite(lastPost)||Date.now()-lastPost>=7*86400000);
   prompt.hidden=!quietRoom;
   prompt.innerHTML=quietRoom?'<span>최근 새 글이 없어요. 오늘의 이야기나 소식을 먼저 나눠 보세요.</span><button type="button" data-action="compose">새 글 쓰기</button>':'';
  }
  posts=next;signatures.set(box,JSON.stringify(posts)+(posts.length?'':query?'search':date?'dated':'all'));if(days)renderCalendar(days);$('#load-more').hidden=!more;
  $('#result-caption').textContent=date?`${date.replaceAll('-','.')}의 기록 · 최근 올린 순서`:'최근 올린 순서';$('[data-action=clear-date]').hidden=!date;
  if(firstPage&&next[0]){
   // The leading thumbnails can start before the browser delivers intersections.
   const slots=box.firstElementChild.querySelectorAll('.media-slot');
   for(const slot of Array.from(slots).slice(0,2)){
    const file=next[0].media[Number(slot.dataset.mediaIndex)];
    if(file?.preview_path&&file.mime.startsWith('image/'))void loadMedia(slot,next[0],file,0);
   }
  }
  observeMedia();
 }catch(e){
  if(ticket!==epoch||!box.isConnected)return;
  if(e?.code==='42501'){clearMedia(true);posts=[];signatures.delete(box);}
  if(!signatures.has(box)||!append&&!quiet){
   signatures.delete(box);posts=[];more=false;
   $('#calendar')?.replaceChildren();
   $('#load-more').hidden=true;
   box.innerHTML=readError(e);
  }else notify(failure(e));
 }finally{if(ticket===epoch){box.removeAttribute('aria-busy');loading=false;if($('#load-more'))$('#load-more').disabled=false;}}
}
function renderCalendar(days){const [y,m]=month.split('-').map(Number),first=new Date(Date.UTC(y,m-1,1)).getUTCDay(),box=$('#calendar');
 const focused=box.contains(root.activeElement)?root.activeElement:null;
 box.innerHTML=`<section class="calendar"><header class="calendar-head"><button data-month="-1" aria-label="이전 달">‹</button><h2>${y}년 ${m}월</h2><button data-month="1" aria-label="다음 달">›</button></header><div class="calendar-grid">${['일','월','화','수','목','금','토'].map(x=>`<span class="weekday">${x}</span>`).join('')}${'<span></span>'.repeat(first)}${days.map(d=>`<button class="day ${d.day===today()?'today':''} ${d.day===date?'selected':''} ${d.events?'has-event':''}" data-date="${d.day}" aria-label="${d.day}, 기록 ${d.count}개, 일정 ${d.events}개" aria-pressed="${date===d.day}">${Number(d.day.slice(-2))}${d.count?`<span>${d.events?'일정 '+d.events+'개':'기록 '+d.count+'개'}</span>`:''}</button>`).join('')}</div></section>`;
 if(focused?.dataset.date)box.querySelector(`[data-date="${focused.dataset.date}"]`)?.focus({preventScroll:true});
 else if(focused?.dataset.month)box.querySelector(`[data-month="${focused.dataset.month}"]`)?.focus({preventScroll:true});
}
// Render only the local, exact public invitation format. All other post text stays plain.
function postBody(value){
 const prefix=location.origin+'/world.html?tab=hub&partyRoom=';
 return String(value).split('\n').map(line=>{
  const number=line.startsWith(prefix)?line.slice(prefix.length):'';
  if(!/^[1-9]\d{0,15}$/.test(number)||!Number.isSafeInteger(+number))return esc(line);
  return '<a class="party-post-link" href="/world.html?tab=hub&amp;partyRoom='+number+'">방 #'+number+' 보기 →</a>';
 }).join('\n');
}
function postCard(p){
 const activity=p.activity && activities?.labels[p.activity.kind];
 const action=activity && (p.activity.kind==='poll'?'투표 참여 · 결과 보기':p.activity_result?'결과 보기':p.activity.kind==='wheel'?'돌림판 돌리기':'사다리 타기');
 return `<article class="post" data-post="${p.id}"><header class="post-head"><div><div class="author">${esc(p.author_name)} <span class="metadata">· ${esc(p.room_name)}</span></div><div class="metadata">${dateText(p.created_at)}${p.updated_at!==p.created_at?' · 수정됨':''}</div></div><span class="tag ${p.kind==='post'?'':'event'}">${activity||{post:'이야기',event:'계획',trip:'계획'}[p.kind]}</span></header>${p.title?`<h3>${esc(p.title)}</h3>`:''}${p.kind!=='post'?`<div class="schedule"><strong>▦ ${dateText(p.starts_at,p.all_day)} ~ ${dateText(p.ends_at,p.all_day)}${p.all_day?' · 종일':''}</strong>${p.location?`⌖ ${esc(p.location)}`:''}</div>`:''}${p.body?`<p class="body">${postBody(p.body)}</p>`:''}${p.media.length?`<div class="media-grid">${p.media.map((f,i)=>`<div class="media-slot" data-media-post="${p.id}" data-media-index="${i}"><button data-load-media="${p.id}" data-index="${i}">${f.mime.startsWith('video/')?'▶ 동영상 보기':'사진 불러오기'}</button></div>`).join('')}</div>`:''}${activity?`<div class="group-activity"><span>${p.activity.kind==='ladder'?'참가자 '+p.activity.names.length+'명':'항목 '+p.activity.options.length+'개'}</span><button class="primary" data-activity="${p.id}">${action}</button></div>`:''}<footer class="post-foot"><button data-comments="${p.id}">댓글 ${p.comment_count||0}</button><button data-report="${p.id}">신고</button>${p.author_id===user.id?`<div><button data-edit="${p.id}">수정</button><button class="danger" data-delete="${p.id}">삭제</button></div>`:''}</footer></article>`;}
function observeMedia(){observer?.disconnect();observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){const p=posts.find(p=>p.id===e.target.dataset.mediaPost),f=p?.media[+e.target.dataset.mediaIndex];if(f?.mime.startsWith('image/'))void loadMedia(e.target,p,f,e.boundingClientRect?.top<=innerHeight?0:1);observer.unobserve(e.target);}},{rootMargin:navigator.connection?.saveData?'120px':'600px'});root.querySelectorAll('.media-slot:not([data-loaded])').forEach(n=>observer.observe(n));}

function openGallery(p,start=0){
 const media=p?.media||[];if(!media.length)return;
 const d=dialog('첨부 보기','<div class="gallery-stage" role="group" aria-label="첨부 미리보기">불러오는 중…</div><div class="gallery-zoom" hidden><button type="button" data-zoom-out aria-label="사진 축소">−</button><button type="button" data-zoom-reset aria-label="사진 원래 크기로">100%</button><button type="button" data-zoom-in aria-label="사진 확대">＋</button><span>두 손가락으로 확대 · 이동</span></div>'+(media.length>1?'<div class="gallery-nav"><button type="button" data-gallery-prev aria-label="이전 사진">‹</button><span data-gallery-count aria-live="polite"></span><button type="button" data-gallery-next aria-label="다음 사진">›</button></div>':''));
 d.classList.add('lightbox');
 const stage=d.querySelector('.gallery-stage'),zoomBar=d.querySelector('.gallery-zoom'),owner=user?.id;
 let active=-1,run=0,startTouch=null,pinch=null,touchPan=null,mousePan=null,lastTap=null,lastTouchZoom=0;
 let zoom=1,panX=0,panY=0;
 const photo=()=>stage.querySelector('img[data-full-photo]');
 const limit=(v,min,max)=>Math.max(min,Math.min(max,v));
 const point=(clientX,clientY)=>{const r=stage.getBoundingClientRect();return{x:clientX-r.left-r.width/2,y:clientY-r.top-r.height/2};};
 const showZoom=()=>{
  const img=photo();if(!img)return;
  const maxX=Math.max(0,(img.clientWidth*zoom-stage.clientWidth)/2),maxY=Math.max(0,(img.clientHeight*zoom-stage.clientHeight)/2);
  panX=limit(panX,-maxX,maxX);panY=limit(panY,-maxY,maxY);
  img.style.transform=zoom===1?'':`translate3d(${panX}px,${panY}px,0) scale(${zoom})`;
  stage.dataset.zoomed=String(zoom>1);
  zoomBar.querySelector('[data-zoom-reset]').textContent=Math.round(zoom*100)+'%';
  zoomBar.querySelector('[data-zoom-out]').disabled=zoom<=1;
  zoomBar.querySelector('[data-zoom-in]').disabled=zoom>=4;
 };
 const zoomTo=(value,cx=0,cy=0)=>{
  if(!photo())return;
  const next=limit(value,1,4),factor=next/zoom;
  panX=next===1?0:cx+(panX-cx)*factor;
  panY=next===1?0:cy+(panY-cy)*factor;
  zoom=next;showZoom();
 };
 const resetZoom=()=>{
  zoom=1;panX=panY=0;startTouch=pinch=touchPan=mousePan=lastTap=null;
  stage.classList.remove('dragging');delete stage.dataset.zoomable;delete stage.dataset.zoomed;
  zoomBar.hidden=true;
 };
 const tapZoom=(x,y)=>{
  const now=Date.now();
  if(lastTap&&now-lastTap.at<330&&Math.hypot(x-lastTap.x,y-lastTap.y)<32){
   const pos=point(x,y);zoomTo(zoom>1?1:2.5,pos.x,pos.y);lastTap=null;lastTouchZoom=now;return true;
  }
  lastTap={x,y,at:now};return false;
 };
 zoomBar.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-zoom-in'))zoomTo(zoom*1.5);
  if(b.hasAttribute('data-zoom-out'))zoomTo(zoom/1.5);
  if(b.hasAttribute('data-zoom-reset'))zoomTo(1);
 });
 const paint=async index=>{
  if(index<0||index>=media.length)return;
  active=index;const seq=++run,f=media[index];
  resetZoom();
  const prev=d.querySelector('[data-gallery-prev]'),next=d.querySelector('[data-gallery-next]');
  if(prev)prev.disabled=index===0;
  if(next)next.disabled=index===media.length-1;
  const label=d.querySelector('[data-gallery-count]');if(label)label.textContent=(index+1)+' / '+media.length;
  stage.textContent=f.mime.startsWith('video/')?'동영상을 불러오는 중…':'고화질 사진을 불러오는 중…';
  if(f.preview_path&&!f.mime.startsWith('video/')){
   const preview=cachedMedia(f.preview_path);
   if(preview){const image=document.createElement('img');image.src=preview;image.alt=f.name||'그룹 사진';image.className='gallery-preview';stage.replaceChildren(image);stage.setAttribute('aria-busy','true');}
  }
  try{
   const url=await requestMedia(f.path,0);
   if(seq!==run||!d.isConnected||!d.open)return;
   if(owner!==user?.id)return;
   const video=f.mime.startsWith('video/'),el=document.createElement(video?'video':'img');
   el.src=url;
   if(video){el.controls=true;el.playsInline=true;el.preload='metadata';}else{el.alt=f.name||'그룹 사진';el.decoding='async';el.draggable=false;el.dataset.fullPhoto='true';}
   stage.removeAttribute('aria-busy');
   stage.replaceChildren(el);
   if(!video){stage.dataset.zoomable='true';zoomBar.hidden=false;showZoom();}
  }catch(e){if(seq===run&&d.open){stage.removeAttribute('aria-busy');stage.textContent='첨부를 불러오지 못했어요.';}}
 };
 const move=delta=>{if(active+delta>=0&&active+delta<media.length)void paint(active+delta);};
 d.querySelector('[data-gallery-prev]')?.addEventListener('click',()=>move(-1));
 d.querySelector('[data-gallery-next]')?.addEventListener('click',()=>move(1));
 d.addEventListener('keydown',e=>{
  if(photo()&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
   if(e.key==='+'||e.key==='='){e.preventDefault();zoomTo(zoom*1.5);return;}
   if(e.key==='-'){e.preventDefault();zoomTo(zoom/1.5);return;}
   if(e.key==='0'){e.preventDefault();zoomTo(1);return;}
   if(zoom>1&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();panX+=e.key==='ArrowLeft'?70:e.key==='ArrowRight'?-70:0;panY+=e.key==='ArrowUp'?70:e.key==='ArrowDown'?-70:0;showZoom();return;
   }
  }
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowRight'?1:-1);}
 });
 stage.addEventListener('wheel',e=>{if(!photo())return;e.preventDefault();const pos=point(e.clientX,e.clientY);zoomTo(zoom*(e.deltaY<0?1.2:1/1.2),pos.x,pos.y);},{passive:false});
 stage.addEventListener('dblclick',e=>{if(!photo()||Date.now()-lastTouchZoom<400)return;e.preventDefault();const pos=point(e.clientX,e.clientY);zoomTo(zoom>1?1:2.5,pos.x,pos.y);});
 stage.addEventListener('mousedown',e=>{if(e.button!==0||zoom<=1||!photo())return;e.preventDefault();mousePan={x:e.clientX,y:e.clientY,panX,panY};stage.classList.add('dragging');});
 const drag=e=>{if(!mousePan||!photo())return;panX=mousePan.panX+e.clientX-mousePan.x;panY=mousePan.panY+e.clientY-mousePan.y;showZoom();};
 const stopDrag=()=>{mousePan=null;stage.classList.remove('dragging');};
 window.addEventListener('mousemove',drag);window.addEventListener('mouseup',stopDrag);
 const midpoint=(a,b)=>point((a.clientX+b.clientX)/2,(a.clientY+b.clientY)/2);
 const distance=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
 stage.addEventListener('touchstart',e=>{
  if(photo()&&e.touches.length>=2){
   const a=e.touches[0],b=e.touches[1],m=midpoint(a,b);
   pinch={distance:Math.max(1,distance(a,b)),midX:m.x,midY:m.y,zoom,panX,panY};
   startTouch=touchPan=lastTap=null;e.preventDefault();return;
  }
  pinch=null;
  if(e.touches.length!==1){startTouch=touchPan=null;return;}
  const t=e.touches[0];
  if(photo()&&zoom>1){touchPan={x:t.clientX,y:t.clientY,panX,panY};startTouch=null;}
  else{startTouch={x:t.clientX,y:t.clientY};touchPan=null;}
 },{passive:false});
 stage.addEventListener('touchmove',e=>{
  if(!photo())return;
  if(e.touches.length>=2){
   if(!pinch){const a=e.touches[0],b=e.touches[1],m=midpoint(a,b);pinch={distance:Math.max(1,distance(a,b)),midX:m.x,midY:m.y,zoom,panX,panY};}
   const a=e.touches[0],b=e.touches[1],m=midpoint(a,b),next=limit(pinch.zoom*distance(a,b)/pinch.distance,1,4),factor=next/pinch.zoom;
   zoom=next;panX=m.x+(pinch.panX-pinch.midX)*factor;panY=m.y+(pinch.panY-pinch.midY)*factor;
   showZoom();e.preventDefault();return;
  }
  if(e.touches.length===1&&touchPan&&zoom>1){const t=e.touches[0];panX=touchPan.panX+t.clientX-touchPan.x;panY=touchPan.panY+t.clientY-touchPan.y;showZoom();e.preventDefault();}
 },{passive:false});
 stage.addEventListener('touchend',e=>{
  if(pinch){if(e.touches.length<2){pinch=null;startTouch=null;if(e.touches.length===1&&zoom>1){const t=e.touches[0];touchPan={x:t.clientX,y:t.clientY,panX,panY};}}return;}
  if(e.changedTouches.length!==1)return;
  const t=e.changedTouches[0],origin=touchPan||startTouch;
  touchPan=startTouch=null;
  if(!origin)return;
  const dx=t.clientX-origin.x,dy=t.clientY-origin.y;
  if(photo()&&Math.hypot(dx,dy)<12&&tapZoom(t.clientX,t.clientY)){e.preventDefault();return;}
  if(zoom===1&&Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.2)move(dx<0?1:-1);
 },{passive:false});
 stage.addEventListener('touchcancel',()=>{startTouch=pinch=touchPan=null;},{passive:true});
 d.addEventListener('close',()=>{run++;window.removeEventListener('mousemove',drag);window.removeEventListener('mouseup',stopDrag);},{once:true});
 void paint(start);
}

async function loadMedia(slot,p,f,priority=0){
 if(!slot||slot.dataset.loaded||!f)return;
 slot.dataset.loaded='loading';const owner=user?.id;
 slot.textContent=f.mime.startsWith('video/')?'동영상을 불러오는 중…':'사진을 불러오는 중…';
 try{
  let url;
  const video=f.mime.startsWith('video/');
  async function ready(path){
   const candidate=await mediaDeadline(requestMedia(path,priority),15000);
   if(!video){
    const probe=new Image();probe.src=candidate;
    if(typeof probe.decode==='function'){
     try{await mediaDeadline(probe.decode(),5000);}
     catch(error){
      const entry=mediaCache.get(path);
      if(entry?.url===candidate){mediaCache.delete(path);mediaBytes-=entry.bytes;URL.revokeObjectURL(candidate);}
      throw error;
     }
    }
   }
   return candidate;
  }
  if(f.preview_path&&!video){try{url=await ready(f.preview_path);}catch{url=await ready(f.path);}}
  else url=await ready(f.path);
  if(!slot.isConnected||owner!==user?.id)return;
  const el=document.createElement(video?'video':'img');
  el.src=url;
  if(video){el.controls=true;el.playsInline=true;el.preload='metadata';}
  else{el.alt=f.name||'그룹 사진';el.decoding='async';el.tabIndex=0;el.setAttribute('role','button');el.setAttribute('aria-label','사진 크게 보기');const show=()=>openGallery(p,+slot.dataset.mediaIndex);el.onclick=show;el.onkeydown=e=>{if(e.key==='Enter')show();};}
  slot.replaceChildren(el);slot.dataset.loaded='yes';
 }catch(e){if(!slot.isConnected||owner!==user?.id)return;delete slot.dataset.loaded;slot.innerHTML=`<button class="media-retry" data-load-media="${p.id}" data-index="${p.media.indexOf(f)}"><span aria-hidden="true">▧</span><strong>사진을 불러오지 못했어요.</strong><small>눌러서 다시 시도</small></button>`;}
}
async function handleClick(e){const b=e.target.closest('button');if(!b||b.disabled)return;try{
if(b.dataset.action==='room-menu'){toggleRoomMenu();return;}
if(b.closest('.room-more-menu'))closeRoomMenu();
if(b.dataset.acceptInvite||b.dataset.declineInvite){
 const row=b.closest('article');if(row.dataset.busy)return;
 const accepted=!!b.dataset.acceptInvite,id=b.dataset.acceptInvite||b.dataset.declineInvite;
 const respond=async(password,d)=>{
  if(row.dataset.busy)return;
  const controls=[...row.querySelectorAll('button')].map(button=>[button,button.disabled]);
  row.dataset.busy='yes';controls.forEach(([button])=>button.disabled=true);
  try{
   const data=await invitationApi(accepted?'accept':'decline',{id,...(password===undefined?{}:{password})});
   if(accepted){await reloadRooms();d?.close();route(data.room_id);notify('그룹에 가입했어요.');}
   else{await loadInvitations();notify('초대를 거절했어요.');}
  }finally{delete row.dataset.busy;controls.forEach(([button,disabled])=>button.disabled=disabled);}
 };
 if(accepted&&b.hasAttribute('data-needs-password'))joinWithPassword('그룹 초대 수락',respond);
 else try{await respond();}catch(error){if(accepted&&error.reason==='password_required')joinWithPassword('그룹 초대 수락',respond);else throw error;}
 return;
}
if(b.dataset.previewGroup){
 const r=directory.find(item=>item.id===b.dataset.previewGroup)||rooms.find(item=>item.id===b.dataset.previewGroup);
 if(r)dialog('그룹 미리보기',`<div class="group-preview"><h3>${esc(r.name)}</h3><p>${esc(r.description||'아직 소개가 없어요.')}</p><p>${r.owner_name?'방장 '+esc(r.owner_name)+' · ':''}멤버 ${Number(r.member_count)||0}명</p><p>${r.password_required?'비밀번호 가입':r.auto_join?'자동 가입':'가입 승인 필요'}</p></div>`);
 return;
}
if(b.dataset.action==='clear-group-search'){
 const input=$('#directory-query');
 if(input&&directoryQuery){input.value='';input.form.requestSubmit();}
 return;
}
if(b.dataset.action==='search-all'){root.querySelector('.mine-toggle')?.click();return;}
if(b.dataset.action==='mine'){onlyMine=!onlyMine;epoch++;directoryLoading=false;b.textContent='내 그룹만 보기';b.setAttribute('aria-pressed',String(onlyMine));b.setAttribute('aria-label','내 그룹만 보기');directory=[];directoryHasMore=false;const box=$('#directory');signatures.delete(box);box.innerHTML='<p class="empty">불러오는 중…</p>';await loadHome();return;}
 if(b.dataset.sort){
  if(!['activity','members','created'].includes(b.dataset.sort)||directorySort===b.dataset.sort)return;
  directorySort=b.dataset.sort;
  root.querySelectorAll('[data-sort]').forEach(button=>{const active=button.dataset.sort===directorySort;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
  directory=[];directoryHasMore=false;epoch++;directoryLoading=false;
  await loadHome();return;
 }
 if(b.dataset.room!==undefined){route(b.dataset.room||null);return;}
if(b.dataset.request||b.dataset.cancelRequest){
 const joining=Boolean(b.dataset.request),targetRoom=b.dataset.request||b.dataset.cancelRequest;
 const join=async(password,d)=>{
  const result=await api(joining?'request':'cancel_request',{room_id:targetRoom,...(password===undefined?{}:{password})});
  if(joining&&result?.member){await reloadRooms();d?.close();route(targetRoom);notify('그룹에 가입했어요.');}
  else{d?.close();notify(joining?'가입 신청을 보냈어요.':'가입 신청을 취소했어요.');await loadDirectory();}
 };
 b.disabled=true;
 if(joining&&directory.find(r=>r.id===targetRoom)?.password_required)joinWithPassword('그룹 가입',join);
 else try{await join();}catch(error){if(joining&&error.reason==='password_required')joinWithPassword('그룹 가입',join);else throw error;}
 return;
}
if(b.dataset.view){if(view===b.dataset.view)return;view=b.dataset.view;render();await loadFeed();return;}
if(b.dataset.filter){if(filter===b.dataset.filter)return;filter=b.dataset.filter;render();await loadFeed();return;}
if(b.dataset.date){if(date===b.dataset.date)return;date=b.dataset.date;await loadFeed();return;}
if(b.dataset.month){const [y,m]=month.split('-').map(Number);month=new Date(Date.UTC(y,m-1+Number(b.dataset.month),1)).toISOString().slice(0,7);date='';await loadFeed();return;}
if(b.dataset.loadMedia){const p=posts.find(p=>p.id===b.dataset.loadMedia);await loadMedia(b.parentElement,p,p.media[+b.dataset.index]);return;}
if(b.dataset.activity){const p=posts.find(p=>p.id===b.dataset.activity);if(p?.activity){b.disabled=true;await activities.open(p,{dialog,api,esc,failure});}return;}
if(b.dataset.edit){compose(posts.find(p=>p.id===b.dataset.edit));return;}
if(b.dataset.delete){const p=posts.find(p=>p.id===b.dataset.delete);confirmAction('이 기록을 삭제할까요?','첨부와 댓글도 함께 삭제돼요.',async()=>{const result=await api('remove',{id:p.id});await removeFiles(result.media.flatMap(f=>[f.path,f.preview_path]));await loadFeed();notify('삭제했어요.');});return;}
if(b.dataset.comments){b.disabled=true;await comments(posts.find(p=>p.id===b.dataset.comments));return;}
 if(b.dataset.report){const p=posts.find(p=>p.id===b.dataset.report);if(p)reportPost(p);return;}
switch(b.dataset.action){case 'age-leave':{const r=currentRoom();if(r)confirmAction('그룹을 나갈까요?','다시 가입할 때 연령 조건을 확인해요.',async()=>{await api('leave',{room_id:r.id});await reloadRooms();route();});break;}case 'play-together':{const r=currentRoom();if(r&&activeRooms().includes(r)&&r.is_member!==false)options.play?.(user.id,r.id);break;}case 'home':returnToDirectory();break;case 'create':createRoom();break;case 'compose':compose();break;case 'manage':b.disabled=true;await manage();break;case 'share':{const r=currentRoom();if(r&&!r.deleting){b.disabled=true;await shareInvitation(r);}break;}case 'share-page':b.disabled=true;await sharePage(currentRoom());break;case 'refresh':await refresh();break;case 'clear-date':date='';await loadFeed();break;case 'resume-delete':await deleteRoom(currentRoom());break;}
}catch(err){notify(failure(err));}finally{if(b.isConnected)b.disabled=false;}}
function confirmAction(title,message,fn){const d=dialog(title,`<p class="muted">${esc(message)}</p><p class="error" role="alert"></p><div class="dialog-foot"><button data-no>취소</button><button class="primary" data-yes>확인</button></div>`);d.querySelector('[data-no]').onclick=()=>d.close();d.querySelector('[data-yes]').onclick=async e=>{e.target.disabled=true;try{await fn();d.close();}catch(err){d.querySelector('.error').textContent=failure(err);e.target.disabled=false;}};}
function reportPost(p){const d=dialog("게시글 신고",`<form><p class="muted">관리자가 글과 첨부, 댓글을 확인해요.</p><label class="field">신고 이유<textarea name="reason" required maxlength="300" placeholder="신고 이유를 적어 주세요."></textarea></label><p class="error" role="alert"></p><div class="dialog-foot"><button class="primary">신고 보내기</button></div></form>`);const f=d.querySelector("form");f.onsubmit=async e=>{e.preventDefault();const button=f.querySelector("button");button.disabled=true;try{await rpc("group_report",{p_entry_id:p.id,p_reason:f.elements.reason.value.trim()});d.close();notify("신고가 접수됐어요.");}catch(err){f.querySelector(".error").textContent=failure(err);button.disabled=false;}};}
function passwordField(label,autocomplete,required=false){
 return `<label class="field">${label}<input type="password" name="password" autocomplete="${autocomplete}" maxlength="72" autocapitalize="none" spellcheck="false" ${required?'required':''}></label>`;
}
function validatePassword(input){
 const valid=new Blob([input.value]).size<=72;
 input.setCustomValidity(valid?'':'비밀번호는 한글 24자 또는 영문 72자 분량까지 입력할 수 있어요.');
 return valid||input.reportValidity();
}
function bindPasswordForm(form,submit){
 let input=form.elements.password;
 const button=form.querySelector('[type=submit]');
 input?.addEventListener('input',()=>input.setCustomValidity(''));
 form.onsubmit=async event=>{
  event.preventDefault();if(button.disabled||input&&!validatePassword(input)||!form.reportValidity())return;
  button.disabled=true;form.querySelector('.error').textContent='';
  try{await submit(input?.value);}
  catch(error){
   if(!input&&error.reason==='password_required'){
    form.insertAdjacentHTML('afterbegin',passwordField('그룹 비밀번호','current-password',true));input=form.elements.password;
    input.addEventListener('input',()=>input.setCustomValidity(''));
   }
   form.querySelector('.error').textContent=failure(error);if(input){input.focus();input.select();}
  }
  finally{button.disabled=false;}
 };
}
function joinWithPassword(title,join){
 const d=dialog(title,`<form class="group-access-form">${passwordField('그룹 비밀번호','current-password',true)}<p class="error" role="alert"></p><div class="dialog-foot"><button type="submit" class="primary">가입하기</button></div></form>`);
 bindPasswordForm(d.querySelector('form'),password=>join(password,d));
 d.querySelector('input').focus();
}
const COVER_RATIO=3.2,COVER_WIDTH=1280,COVER_HEIGHT=400;
function coverField(room){
 const has=!!roomCover(room);
 return `<fieldset class="cover-settings" data-cover-editor><legend>대표사진</legend><div class="cover-preview" data-cover-preview><span>아직 넣지 않았어요. 지금은 어울리는 그림이 자동으로 올라가요.</span></div><div class="cover-crop" data-cover-crop hidden><div class="cover-crop-frame" data-cover-frame role="img" tabindex="0" aria-label="대표사진에서 보여 줄 위치"><img alt="" draggable="false" data-cover-crop-image></div><label class="cover-zoom">확대<input type="range" min="100" max="300" step="1" value="100" data-cover-zoom aria-label="대표사진 확대"></label><p class="hint">사진을 끌어서 보여 줄 곳을 맞추고, 확대를 조절해 보세요. 그룹 카드와 그룹 방 위쪽에 이 가로 모양 그대로 보여요.</p><div class="cover-crop-actions"><button type="button" data-cover-cancel>취소</button><button type="button" class="primary" data-cover-apply>이 위치로 올리기</button></div></div><div class="actions" data-cover-actions><label class="cover-pick">＋ 대표사진 고르기<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" data-cover-input></label><button type="button" data-cover-clear ${has?'':'hidden'}>대표사진 빼기</button></div><p class="hint" data-cover-status role="status">${has?'지금은 그룹 대표사진을 쓰고 있어요.':'넣지 않으면 어울리는 그림이 자동으로 올라가요.'}</p><p class="error" role="alert" data-cover-error></p></fieldset>`;
}
// One editor for both screens: the create dialog holds the chosen file until the
// group exists, the owner's settings screen saves it right away. A picked photo
// first opens a framed crop so the owner chooses which part the card shows.
function installCoverField(d,{room,save}={}){
 const box=d.querySelector('[data-cover-editor]');
 if(!box)return {file:()=>null,busy:()=>false,apply:async()=>null,stop(){}};
 const input=box.querySelector('[data-cover-input]'),preview=box.querySelector('[data-cover-preview]'),
  actions=box.querySelector('[data-cover-actions]'),cropBox=box.querySelector('[data-cover-crop]'),
  frame=box.querySelector('[data-cover-frame]'),cropImage=box.querySelector('[data-cover-crop-image]'),
  zoom=box.querySelector('[data-cover-zoom]'),applyButton=box.querySelector('[data-cover-apply]'),
  cancelButton=box.querySelector('[data-cover-cancel]'),clear=box.querySelector('[data-cover-clear]'),
  note=box.querySelector('[data-cover-status]'),error=box.querySelector('[data-cover-error]');
 let picked=null,url=null,busy=false,crop=null,drag=null;
 const paint=src=>{
  preview.replaceChildren();
  if(src){const img=document.createElement('img');img.alt='대표사진 미리보기';img.decoding='async';img.src=src;preview.append(img);}
  else{const span=document.createElement('span');span.textContent='아직 넣지 않았어요. 지금은 어울리는 그림이 자동으로 올라가요.';preview.append(span);}
  clear.hidden=!src;
 };
 const showSaved=async()=>{
  if(crop)return;
  const path=roomCover(room);
  if(path){try{return paint(await requestMedia(path,0));}catch{ /* keep the plain preview */ }}
  paint(picked?url:null);
 };
 async function commit(){
  if(busy)return;busy=true;box.dataset.busy='1';error.textContent='';note.textContent='대표사진을 저장하고 있어요…';
  try{
   const path=await save(picked);
   if(room)groupCovers.set(room.id,coverPathOf(path));
   note.textContent=path?'대표사진을 바꿨어요.':'대표사진을 뺐어요. 그림이 자동으로 올라가요.';
   await showSaved();
  }catch(err){error.textContent=failure(err);await showSaved();}
  finally{busy=false;delete box.dataset.busy;}
 }
 // The frame on screen has the same shape as the card and the room banner, and
 // the crop keeps that shape in the uploaded file, so the tap that felt right
 // is the one the group actually shows on every phone.
 const frameSize=()=>{
  const rect=frame.getBoundingClientRect?.()||{},width=rect.width||frame.clientWidth||320;
  return {width,height:rect.height||frame.clientHeight||Math.round(width/COVER_RATIO)};
 };
 const place=()=>{cropImage.style.width=crop.width+'px';cropImage.style.height=crop.height+'px';cropImage.style.left=crop.x+'px';cropImage.style.top=crop.y+'px';};
 const scale=()=>{
  crop.frame=frameSize();
  const factor=Math.max(1,Math.min(3,Number(zoom.value)/100||1));
  crop.fit=Math.max(crop.frame.width/crop.source.width,crop.frame.height/crop.source.height);
  crop.width=crop.source.width*crop.fit*factor;
  crop.height=crop.source.height*crop.fit*factor;
 };
 const clamp=()=>{
  crop.x=Math.min(0,Math.max(crop.frame.width-crop.width,crop.x));
  crop.y=Math.min(0,Math.max(crop.frame.height-crop.height,crop.y));
 };
 function closeCrop(){
  if(!crop)return;
  if(crop.url)URL.revokeObjectURL(crop.url);
  crop.source?.close?.();
  crop=null;drag=null;
  cropImage.removeAttribute('src');cropImage.style.width=cropImage.style.height=cropImage.style.left=cropImage.style.top='';
  cropBox.hidden=true;preview.hidden=false;actions.hidden=false;delete frame.dataset.dragging;
 }
 async function useFile(file){
  if(url)URL.revokeObjectURL(url);
  picked=file;url=URL.createObjectURL(file);paint(url);
  note.textContent=save?'대표사진을 저장하고 있어요…':'그룹을 만들면 이 사진이 대표사진으로 올라가요.';
  if(save)await commit();
 }
 async function openCrop(file){
  closeCrop();error.textContent='';
  const next=URL.createObjectURL(file),source=await coverSource(file,next);
  if(!source||!source.width||!source.height){URL.revokeObjectURL(next);await useFile(file);return;}
  crop={file,url:next,source,frame:{width:0,height:0},fit:1,width:0,height:0,x:0,y:0};
  cropImage.src=crop.url;zoom.value='100';
  preview.hidden=true;actions.hidden=true;cropBox.hidden=false;note.textContent='보여 줄 위치를 맞춘 뒤 ‘이 위치로 올리기’를 눌러 주세요.';
  scale();
  crop.x=(crop.frame.width-crop.width)/2;crop.y=(crop.frame.height-crop.height)/2;
  clamp();place();frame.scrollIntoView?.({block:'nearest'});
 }
 async function cut(state){
  const canvas=document.createElement('canvas');
  canvas.width=COVER_WIDTH;canvas.height=COVER_HEIGHT;
  const context=canvas.getContext('2d');
  if(!context)return null;
  const ratioX=state.source.width/state.width,ratioY=state.source.height/state.height;
  const width=state.frame.width*ratioX,height=state.frame.height*ratioY;
  context.drawImage(state.source,-state.x*ratioX,-state.y*ratioY,width,height,0,0,COVER_WIDTH,COVER_HEIGHT);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.86));
  canvas.width=canvas.height=0;
  if(!blob||!blob.size)return null;
  return typeof File==='function'?new File([blob],'대표사진.webp',{type:'image/webp'}):blob;
 }
 // Also runs when the create form is submitted with the frame still open, so
 // the framing the owner sees is the one that gets saved.
 async function apply(){
  if(!crop)return picked;
  const state=crop;let file=null;
  applyButton.disabled=true;
  try{file=await cut(state);}catch{file=null;}
  finally{applyButton.disabled=false;}
  const chosen=file||state.file;
  closeCrop();
  await useFile(chosen);
  return picked;
 }
 applyButton.onclick=()=>{if(!busy)void apply();};
 cancelButton.onclick=()=>{
  if(busy)return;
  closeCrop();error.textContent='';
  note.textContent=roomCover(room)?'지금은 그룹 대표사진을 쓰고 있어요.':(picked?'그룹을 만들면 이 사진이 대표사진으로 올라가요.':'넣지 않으면 어울리는 그림이 자동으로 올라가요.');
  void showSaved();
 };
 zoom.oninput=()=>{
  if(!crop)return;
  const aroundX=(crop.frame.width/2-crop.x)/(crop.width||1),aroundY=(crop.frame.height/2-crop.y)/(crop.height||1);
  scale();
  crop.x=crop.frame.width/2-aroundX*crop.width;crop.y=crop.frame.height/2-aroundY*crop.height;
  clamp();place();
 };
 frame.addEventListener('pointerdown',event=>{
  if(!crop||busy)return;
  drag={id:event.pointerId,left:event.clientX,top:event.clientY,x:crop.x,y:crop.y};
  frame.dataset.dragging='1';
  try{frame.setPointerCapture(event.pointerId);}catch{ /* no capture support */ }
  event.preventDefault();
 });
 frame.addEventListener('pointermove',event=>{
  if(!crop||!drag||drag.id!==event.pointerId)return;
  crop.x=drag.x+event.clientX-drag.left;crop.y=drag.y+event.clientY-drag.top;
  clamp();place();event.preventDefault();
 });
 const release=event=>{
  if(!drag||(event&&drag.id!==event.pointerId))return;
  drag=null;delete frame.dataset.dragging;
 };
 frame.addEventListener('pointerup',release);
 frame.addEventListener('pointercancel',release);
 frame.addEventListener('keydown',event=>{
  const step=event.shiftKey?30:10,moves={ArrowLeft:[step,0],ArrowRight:[-step,0],ArrowUp:[0,step],ArrowDown:[0,-step]};
  const move=moves[event.key];
  if(!crop||!move)return;
  crop.x+=move[0];crop.y+=move[1];clamp();place();event.preventDefault();
 });
 void showSaved();
 input.onchange=async event=>{
  const file=event.target.files?.[0];event.target.value='';
  if(!file||busy)return;error.textContent='';
  if(!COVER_PICK.test(file.type)||!file.size||file.size>12*1024*1024){error.textContent='JPG·PNG·WEBP·AVIF 사진을 12MB 이내로 골라 주세요.';return;}
  await openCrop(file);
 };
 clear.onclick=async()=>{
  if(busy)return;
  closeCrop();
  if(url){URL.revokeObjectURL(url);url=null;}
  picked=null;error.textContent='';
  paint(null);note.textContent='넣지 않으면 어울리는 그림이 자동으로 올라가요.';
  if(save)await commit();
 };
 const stop=()=>{closeCrop();if(url){URL.revokeObjectURL(url);url=null;}};
 return {file:()=>picked,busy:()=>busy,apply,stop};
}
// Size is read once so the drag maths and the canvas cut use the same pixels.
// Browsers without either route fall back to using the photo as it is.
async function coverSource(file,url){
 try{
  if(typeof createImageBitmap==='function'){
   const bitmap=await createImageBitmap(file);
   if(bitmap?.width&&bitmap?.height)return bitmap;
   bitmap?.close?.();
  }
 }catch{ /* try the image element below */ }
 try{
  const image=new Image();
  image.src=url;
  if(image.decode)await image.decode();
  return {width:image.naturalWidth,height:image.naturalHeight};
 }catch{return null;}
}
// Covers are downscaled once on the phone and uploaded as their own object so a
// large camera photo never travels or renders at full size.
async function coverResize(file){
 try{
  if(typeof createImageBitmap!=='function')return file;
  const bitmap=await createImageBitmap(file);
  const width=bitmap.width||1,height=bitmap.height||1,scale=Math.min(1,1280/Math.max(width,height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
  const context=canvas.getContext('2d');
  if(!context){bitmap.close?.();return file;}
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  const resized=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.82));
  canvas.width=canvas.height=0;
  return resized&&resized.size>0&&resized.size<file.size?resized:file;
 }catch{return file;}
}
async function coverUpload(room,file){
 const blob=await coverResize(file),extension=types[blob.type]||types[file.type]||'webp';
 const path=`${user.id}/${room.id}/cover/${uuid()}.${extension}`;
 const {error}=await client.storage.from(bucket).upload(path,blob,{contentType:blob.type||file.type,cacheControl:'0',upsert:false});
 if(error)throw error;
 return path;
}
async function dropCoverFile(path){
 if(!path)return;
 const {error}=await client.storage.from(bucket).remove([path]);
 if(error)notify('대표사진은 바뀌었지만 이전 사진 정리가 지연됐어요.');
}
function createRoom(){
 const requestId=uuid();
 const d=dialog('그룹 만들기',`<form id="room-form"><label class="field">그룹 이름<input name="name" required maxlength="60" placeholder="우리의 주말"></label><br><label class="field">그룹 소개<textarea name="description" maxlength="300" placeholder="그룹 소개"></textarea></label><br>${coverField()}${passwordField('그룹 비밀번호 (선택)','new-password')}<p class="hint">비워 두면 비밀번호 없이 바로 가입할 수 있어요.</p>${Age.fields()}<p class="hint">이름·소개 공개 · 게시물은 그룹원과 운영 관리자만 열람할 수 있어요.</p><p class="error" role="alert"></p><div class="dialog-foot"><button class="primary">만들기</button></div></form>`);
 const form=d.querySelector('form'),cover=installCoverField(d,{});
 Age.bind(form);
 form.querySelector('[name=password]').oninput=e=>e.target.setCustomValidity('');
 d.addEventListener('close',cover.stop,{once:true});
 form.onsubmit=async e=>{
  e.preventDefault();const btn=form.querySelector('.dialog-foot button');
  if(!validatePassword(form.elements.password)||!form.reportValidity())return;
  if(btn.disabled)return;btn.disabled=true;
  let coverFailed=false;
  try{
   // A photo still open in the crop frame is cut here, before the group exists.
   const picked=await cover.apply();
   const created=await api('create_room',{...Object.fromEntries(new FormData(form)),id:requestId});
   if(picked&&created?.id){
    let path=null;
    try{
     path=await coverUpload(created,picked);
     await rpc('group_cover',{p_room_id:created.id,p_path:path});
     groupCovers.set(created.id,path);
    }catch{coverFailed=true;await dropCoverFile(path);}
   }
   await reloadRooms();d.close();directoryQuery='';directoryDraft='';route();
   notify(coverFailed?'그룹을 만들었어요. 대표사진은 그룹 관리에서 다시 넣어 주세요.':'그룹을 만들었어요.');
  }catch(err){form.querySelector('.error').textContent=failure(err);}
  finally{btn.disabled=false;}
 };
}
function paintInvitations(rows){const box=$('#group-invitations');if(!box)return;const signature=JSON.stringify(rows);if(signatures.get(box)===signature)return;signatures.set(box,signature);box.hidden=onlyMine||!rows.length;box.innerHTML=rows.length?`<h3>받은 초대</h3>${rows.map(i=>`<article class="post"><h3>${esc(i.group_name)}</h3>${Age.badge(i)}${Age.note(i)}<p class="muted">${esc(i.sender_name)}님의 초대</p><div class="actions"><button class="primary" data-accept-invite="${i.id}" ${i.password_required?'data-needs-password':''} ${i.age_eligible===false?'disabled':''}>수락</button><button data-decline-invite="${i.id}">거절</button></div></article>`).join('')}`:'';}
async function loadInvitations(){const box=$('#group-invitations');if(!box)return;const ticket=++invitationRun;try{const rows=await invitationApi('received');if(!box.isConnected||ticket!==invitationRun)return;paintInvitations(rows);}catch(e){if(box.isConnected&&ticket===invitationRun)notify(failure(e));}}
function showSharedInvitation(){
 const code=sharedCode();if(!code||!user||!visible())return;
 // The directory underneath the dialog must not replay an invitation on Back.
 const list=new URL(directoryPath(),location.href);
 list.searchParams.delete('invite');
 replaceGroupRoute(list.pathname+list.search);
 const actor=user.id,run=navigationRun;
 const d=dialog('그룹 초대','');
 d.classList.add('shared-invite');
 const body=d.querySelector('.dialog-body');
 const current=()=>d.open&&d.isConnected&&user?.id===actor&&navigationRun===run&&!lifetime.signal.aborted;
 async function preview(){
  if(!current()||body.ariaBusy==='true')return;
  body.ariaBusy='true';
  body.innerHTML='<p role="status">초대를 확인하고 있어요…</p>';
  let data;
  try{
   data=await invitationApi('preview_link',{code});
   if(!data?.group_name)throw Error();
  }catch{
   if(!current())return;
   body.innerHTML='<p role="alert">초대를 확인하지 못했어요. 연결 상태나 초대 링크를 확인해 주세요.</p><div class="dialog-foot"><button type="button" data-later>나중에</button><button type="button" class="primary" data-retry>다시 시도</button></div>';
   body.querySelector('[data-later]').onclick=()=>d.close();
   body.querySelector('[data-retry]').onclick=preview;
   return;
  }finally{body.removeAttribute('aria-busy');}
  if(!current())return;
  const needsPassword=data.age_eligible!==false&&data.password_required&&(!data.member||data.password_confirmation_required);
  body.innerHTML=`<h3>${esc(data.group_name)}</h3>${Age.badge(data)}${Age.note(data)}<form class="group-access-form">${needsPassword?passwordField('그룹 비밀번호','current-password',true):''}<p class="error" role="alert"></p><div class="dialog-foot"><button type="button" data-later>나중에</button><button type="submit" class="primary" data-accept-link ${data.age_eligible===false?'disabled':''}>${data.member?'그룹 들어가기':'수락하고 가입'}</button></div></form>`;
  body.querySelector('[data-later]').onclick=()=>d.close();
  bindPasswordForm(body.querySelector('form'),async password=>{
   if(!current()||data.age_eligible===false)return;
   if(!data.member)await invitationApi('accept_link',{code,...(password===undefined?{}:{password})});
   else if(needsPassword)await api('unlock',{room_id:data.room_id,password});
   if(!current())return;
   await reloadRooms();
   if(current()){d.close();route(data.room_id);}
  });
 }
 void preview();
}
async function inviteMembers(r){const d=dialog('회원 초대',`<form id="invite-search" class="actions"><input name="query" type="search" maxlength="60" placeholder="회원 닉네임 검색" aria-label="회원 닉네임 검색"><button class="primary">검색</button></form><p class="muted">최근 가입순</p><div id="invite-results" aria-live="polite"></div><button id="invite-more" hidden>더 보기</button><p class="error" role="alert"></p>`),form=d.querySelector('form'),box=d.querySelector('#invite-results'),more=d.querySelector('#invite-more');let searchRun=0,rows=[],query='',loading=false;
const card=m=>`<div class="member"><span>${esc(m.nickname)}</span><button data-send-invite="${m.user_id}" ${m.invited?'disabled':''}>${m.invited?'초대 보냄':'초대'}</button></div>`;
async function load(append=false){if(append&&loading)return;const ticket=++searchRun,last=append?rows.at(-1):null;loading=true;more.disabled=true;form.querySelector('button').disabled=true;d.querySelector('.error').textContent='';if(!append){rows=[];more.hidden=true;box.innerHTML='<p class="muted">불러오는 중…</p>';}
 try{const data=await invitationApi('search',{room_id:r.id,query,before:last?.created_at,before_id:last?.user_id});if(!d.isConnected||ticket!==searchRun)return;const incoming=data.slice(0,30);rows=append?[...new Map([...rows,...incoming].map(m=>[m.user_id,m])).values()]:incoming;box.innerHTML=rows.map(card).join('')||'<p class="muted">초대할 회원이 없어요.</p>';more.hidden=data.length<=30;}
 catch(err){if(d.isConnected&&ticket===searchRun){d.querySelector('.error').textContent=failure(err);if(!append)box.replaceChildren();}}
 finally{if(ticket===searchRun){loading=false;more.disabled=false;form.querySelector('button').disabled=false;}}
}
form.onsubmit=e=>{e.preventDefault();query=form.elements.query.value.trim();void load();};more.onclick=()=>void load(true);
box.onclick=async e=>{const b=e.target.closest('[data-send-invite]');if(!b||b.disabled)return;b.disabled=true;try{await invitationApi('send',{room_id:r.id,user_id:b.dataset.sendInvite});const row=rows.find(m=>m.user_id===b.dataset.sendInvite);if(row)row.invited=true;b.textContent='초대 보냄';notify('초대 알림을 보냈어요.');}catch(err){d.querySelector('.error').textContent=failure(err);b.disabled=false;}};
await load();}

async function sharePage(r){
 const url=location.origin+'/groups/'+(r?'#room='+encodeURIComponent(r.id):'');
 const title=r?r.name+' · 오쭈다 그룹':'그룹 · 오쭈다 라운지';
 const message=r?r.name+' 그룹에서 만나요! 게시물은 그룹원만 볼 수 있어요.':'같은 취향의 친구들이 모이는 곳! 오쭈다 라운지에서 우리 모임을 찾아봐요.';
 if(navigator.share){try{await navigator.share({title,text:message,url});return;}catch(e){if(e?.name==='AbortError')return;}}
 try{await navigator.clipboard.writeText(url);notify(r?'페이지 링크를 복사했어요. 그룹원만 볼 수 있어요.':'페이지 링크를 복사했어요.');}
 catch{const d=dialog('페이지 공유','<p class="muted">링크를 길게 눌러 복사해 주세요.'+(r?' 그룹원만 볼 수 있어요.':'')+'</p><input id="page-share-link" readonly aria-label="페이지 링크">');const input=d.querySelector('#page-share-link');input.value=url;input.focus();input.select();}
}
async function shareInvitation(r){const owner=r.owner_id===user.id,d=dialog('가입 초대 링크',`<p id="share-status" class="muted">링크를 준비하고 있어요…</p><input id="invite-link" readonly aria-label="초대 링크" hidden><p class="error" role="alert"></p><div class="actions"><button data-share-link class="primary" disabled>다른 앱으로 공유</button><button data-copy-link disabled>링크 복사</button>${owner?'<button data-renew-link disabled>링크 변경</button>':''}</div>`);let link='',name=r.name;
const prepare=async rotate=>{const data=await invitationApi('link',{room_id:r.id,rotate});link=location.origin+'/groups/#invite='+encodeURIComponent(data.code);name=data.group_name;d.querySelector('#invite-link').value=link;d.querySelector('#invite-link').hidden=false;d.querySelector('#share-status').textContent='링크에서 수락하면 가입';d.querySelectorAll('.actions button').forEach(b=>b.disabled=false);};
const copy=async()=>{try{await navigator.clipboard.writeText(link);notify('초대 링크를 복사했어요.');}catch{const input=d.querySelector('#invite-link');input.focus();input.select();d.querySelector('#share-status').textContent='링크를 길게 눌러 복사해 주세요.';}};
d.querySelector('[data-copy-link]').onclick=copy;
d.querySelector('[data-share-link]').onclick=async()=>{if(!navigator.share){await copy();return;}try{await navigator.share({title:name+' · 오쭈다 그룹 초대',text:name+' 그룹으로 놀러 와요! 모임 사진도 나누고 다음 약속도 같이 정해요.',url:link});}catch(e){if(e.name!=='AbortError')await copy();}};
d.querySelector('[data-renew-link]')?.addEventListener('click',()=>confirmAction('초대 링크를 바꿀까요?','기존 링크는 사용할 수 없어요.',async()=>{await prepare(true);notify('초대 링크를 변경했어요.');}));
try{await prepare(false);}catch(e){d.querySelector('.error').textContent=failure(e);d.querySelector('#share-status').textContent='링크를 불러오지 못했어요.';}}
async function manage(){const run=navigationRun,r=currentRoom();if(!r)return;const owner=r.owner_id===user.id;const [members,requests]=await Promise.all([api('members',{room_id:r.id}),owner?api('requests',{room_id:r.id}):[]]);if(run!==navigationRun||currentRoom()?.id!==r.id||currentRoom().password_confirmation_required||(!owner&&currentRoom().age_eligible===false)||!visible()||accessStatus)return;const d=dialog(owner?'그룹 관리':'그룹원',`${owner?`${coverField(r)}<form id="rename-form"><label class="field">그룹 이름<input name="name" required maxlength="60" value="${esc(r.name)}"></label><br><label class="field">소개<textarea name="description" maxlength="300">${esc(r.description)}</textarea></label>${Age.fields(r,true)}${!r.join_mode||r.join_mode==='legacy'?`<label class="check"><input type="checkbox" name="auto_join" value="true" ${r.auto_join?'checked':''}> 자동 가입 허용</label><p class="hint">켜면 회원이 가입 버튼을 눌렀을 때 승인 없이 바로 가입해요. 끄면 방장 승인이 필요해요.</p>`:''}<div class="dialog-foot"><button>그룹 설정 저장</button></div></form><form class="group-access-form" data-password-settings>${passwordField(r.password_required?'새 그룹 비밀번호':'그룹 비밀번호','new-password',true)}<p class="error" role="alert"></p><div class="actions"><button type="submit">${r.password_required?'비밀번호 변경':'비밀번호 설정'}</button>${r.password_required?'<button type="button" data-remove-password>비밀번호 해제</button>':''}</div></form><div class="actions"><button data-invite>닉네임으로 회원 초대</button><button data-share>가입 초대 링크</button></div><section><h3>가입 신청 <span class="metadata">${requests.length}명</span></h3>${requests.map(m=>`<div class="member"><span>${esc(m.nickname)}</span><button data-approve="${m.user_id}" class="primary">승인</button><button data-reject="${m.user_id}">거절</button></div>`).join('')||'<p class="muted">대기 중인 신청이 없어요.</p>'}</section>`:''}<section><h3>그룹원 ${members.length}명</h3>${members.map(m=>`<div class="member"><span>${esc(m.nickname)}${m.user_id===r.owner_id?' · 방장':''}${m.user_id===user.id?' · 나':''}</span>${owner&&m.user_id!==user.id?`<button data-transfer="${m.user_id}">방장 위임</button><button data-kick="${m.user_id}" class="danger">추방</button>`:''}</div>`).join('')}</section><p class="error" role="alert"></p><div class="dialog-foot">${owner?'<button class="danger" data-delete-room>그룹 삭제</button>':'<button class="danger" data-leave>그룹 나가기</button>'}</div>`);
Age.bind(d.querySelector('#rename-form'));
installCoverField(d,{room:r,save:async file=>{
 let path=null,applied=false;
 try{
  if(file)path=await coverUpload(r,file);
  const result=await rpc('group_cover',{p_room_id:r.id,p_path:path});
  applied=true;
  if(result?.previous&&result.previous!==path)await dropCoverFile(result.previous);
  if(currentRoom())currentRoom().cover_path=path;
  await refresh();
  return path;
 }catch(err){
  // A picture the room never came to use should not stay behind as an orphan.
  if(path&&!applied)await dropCoverFile(path);
  throw err;
 }
}});
const report=err=>d.querySelector(':scope > .dialog-body > .error').textContent=failure(err);
const passwordSettings=d.querySelector('[data-password-settings]');
if(passwordSettings){
 const save=async password=>{
  await api('set_password',{room_id:r.id,password,expected_revision:r.password_revision});
  d.close();await refresh();notify(password?'그룹 비밀번호를 저장했어요.':'그룹 비밀번호를 해제했어요.');
 };
 bindPasswordForm(passwordSettings,save);
 passwordSettings.querySelector('[data-remove-password]')?.addEventListener('click',()=>confirmAction('그룹 비밀번호를 해제할까요?','이후에는 비밀번호 없이 가입할 수 있어요.',()=>save('')));
}
d.querySelector('#rename-form')?.addEventListener('submit',async e=>{e.preventDefault();if(!e.target.reportValidity())return;const b=e.target.querySelector('button');if(b.disabled)return;b.disabled=true;try{await api('rename',{room_id:r.id,...Object.fromEntries(new FormData(e.target)),...(e.target.elements.auto_join?{auto_join:e.target.elements.auto_join.checked}:{})});await refresh();notify('그룹 설정을 변경했어요.');}catch(err){report(err);}finally{b.disabled=false;}});
d.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.disabled||b.type==='submit'&&b.closest('form'))return;const act=['approve','reject','transfer','kick','leave','invite','share','deleteRoom'].find(a=>b.dataset[a]!==undefined);if(!act)return;const controls=['approve','reject'].includes(act)?[...b.closest('.member').querySelectorAll('button')]:[b];controls.forEach(x=>x.disabled=true);const target=b.dataset[act],p={room_id:r.id,user_id:target};
const perform=async()=>{await api(act,p);await refresh();d.close();if(['approve','reject','kick'].includes(act))await manage();};
try{if(act==='invite'){await inviteMembers(r);}else if(act==='share'){await shareInvitation(r);}
else if(act==='deleteRoom')confirmAction('그룹을 삭제할까요?','모든 글·일정·댓글·첨부가 삭제되며 되돌릴 수 없어요.',async()=>{d.close();await deleteRoom(r);});
else if(act==='transfer')confirmAction('방장을 위임할까요?','선택한 그룹원에게 모든 관리 권한을 넘겨요. 나는 일반 그룹원이 돼요.',perform);
else if(act==='kick')confirmAction('이 그룹원을 추방할까요?','그룹을 볼 수 없게 되며 기존 초대 링크도 사용할 수 없어요.',perform);
else if(act==='leave')confirmAction('그룹을 나갈까요?','다시 들어올 때는 그룹의 가입 방식이 적용돼요.',perform);
else{await perform();}}catch(err){report(err);}finally{controls.forEach(x=>{if(x.isConnected)x.disabled=false;});}});}
async function deleteRoom(r){const d=dialog('그룹 삭제 중',`<p role="status">첨부 파일을 정리하고 있어요…</p><p class="error"></p>`);try{await api('delete_room',{room_id:r.id});for(;;){const paths=await api('deletion_files',{room_id:r.id});if(!paths.length)break;const {error}=await client.storage.from(bucket).remove(paths);if(error)throw error;}await api('finish_delete',{room_id:r.id});d.close();roomId=null;replaceGroupRoute(directoryPath());await refresh();notify('그룹을 삭제했어요.');}catch(e){d.querySelector('.error').textContent='삭제가 중단됐어요. 그룹의 ‘삭제 계속하기’로 다시 진행해 주세요. '+failure(e);await refresh();throw e;}}
async function removeFiles(paths){const files=[...new Set(paths.filter(Boolean))];if(!files.length)return;const {error}=await client.storage.from(bucket).remove(files);clearMedia(true);if(error)notify('기록은 저장됐지만 일부 이전 첨부 정리가 지연됐어요.');}
async function uploadGroupFile(path,blob,owner,onProgress){
 const {data,error}=await client.auth.getSession();
 const session=data?.session;
 if(error||!session?.access_token||session.user?.id!==owner||user?.id!==owner)throw Error('로그인을 확인하고 다시 올려 주세요.');
 const config=window.OJJUDA_CONFIG;
 await new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.upload.onprogress=event=>onProgress(Math.min(event.loaded,blob.size));
  xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve():reject(Error('파일을 올리지 못했어요. 다시 시도해 주세요.'));
  xhr.onerror=xhr.onabort=xhr.ontimeout=()=>reject(Error('파일 전송이 끊겼어요. 연결을 확인해 주세요.'));
  xhr.open('POST',config.supabaseUrl+'/storage/v1/object/'+bucket+'/'+path);
  xhr.setRequestHeader('apikey',config.supabaseKey);
  xhr.setRequestHeader('Authorization','Bearer '+session.access_token);
  xhr.setRequestHeader('Content-Type',blob.type);
  xhr.setRequestHeader('Cache-Control','max-age=0');
  xhr.setRequestHeader('x-upsert','false');
  xhr.send(blob);
 });
}
function compose(existing,invite='',available=activeRooms(),outing=null,preferred=null){if(!available.length){createRoom();return;}let saved=existing?.media?.map(x=>({...x}))||[],files=[],previewUrls=new Map(),busy=false,entryId=existing?.id||uuid(),uploaded=[],published=false;
const activity=existing?.activity, initialKind=activity?.kind||existing?.kind||(!invite&&!existing&&(outing||view==='calendar'||filter==='event')?'event':'post');
const planKind=initialKind==='trip'?'trip':'event';
const kinds=[['post','글 · 사진 · 동영상'],[planKind,'약속'],...Object.entries(activities?.labels||{}).filter(([key])=>!existing||key===activity?.kind)];
const fixedRoom=existing?available.find(r=>r.id===existing.room_id):available.length===1?available[0]:null;
const picker=!existing&&activities?`<fieldset class="kind-picker"><legend>종류</legend><div>${kinds.map(([v,t])=>`<button type="button" data-kind-choice="${v}" aria-pressed="${v===initialKind}">${v==='post'?'글·사진·영상':t}</button>`).join('')}</div></fieldset>`:'';
const dt=v=>v?new Date(new Date(v).getTime()+9*3600000).toISOString().slice(0,16):(outing?.day||!outing&&!existing&&date||today())+'T12:00';
const d=dialog(existing?'기록 수정':'우리 그룹에 올리기',`<form id="composer" method="post"><label class="field composer-room ${fixedRoom?'fixed-room':''}">그룹 ${fixedRoom?`<strong>${esc(fixedRoom.name)}</strong>`:''}<select name="room_id" ${existing?'disabled':''}>${available.map(r=>`<option value="${r.id}" ${r.id===(existing?.room_id||preferred||roomId)?'selected':''}>${esc(r.name)}</option>`).join('')}</select></label>${picker}<div class="two" data-kind-fields><label class="field" ${picker?'hidden':''}>종류<select name="kind" ${activity?'disabled':''}>${kinds.map(([v,t])=>`<option value="${v}" ${initialKind===v?'selected':''}>${t}</option>`).join('')}</select></label><label class="field"><span data-title-label>제목</span><input name="title" maxlength="120" value="${esc(existing?.title||outing?.name)}" placeholder="제목"></label></div>${activities?.editor(activity,esc)||''}<section id="schedule-fields" hidden><br><label class="check"><input type="checkbox" name="all_day" ${existing?.all_day?'checked':''}> 종일 일정</label><br><div class="two"><label class="field">시작<input name="starts_at" type="datetime-local" value="${dt(existing?.starts_at)}"></label><label class="field">종료<input name="ends_at" type="datetime-local" value="${existing?dt(existing.ends_at):dt().slice(0,10)+'T13:00'}"></label></div><br><label class="field">장소<input name="location" maxlength="200" value="${esc(existing?.location||outing?.place)}" placeholder="장소"></label><p class="hint">한국 시간 기준</p></section><details class="composer-extras" open><summary hidden>설명 · 사진 · 동영상 추가</summary><label class="field"><span data-body-label>내용</span><textarea name="body" maxlength="10000" placeholder="내용을 입력하세요.">${esc(existing?.body||invite)}</textarea></label><br><label class="file-picker">＋ 사진 · 동영상 함께 선택<input id="files" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime,video/x-m4v" multiple></label><p class="hint">첨부 10개 · 50MB/개 · 총 200MB</p><div class="attachment-list" id="attachments"></div></details><p class="error" role="alert"></p><p id="upload-status" class="muted" role="status"></p><div class="dialog-foot"><button type="submit" class="primary">${existing?'저장하기':'올리기'}</button></div></form>`),form=d.querySelector('form');
activities?.bindEditor(form,esc,api);
const writer=window.OjjudaGroupComposer?.install(d,form);
function schedule(){const kind=form.elements.kind.value,on=kind==='event'||kind==='trip';activities?.syncEditor(form,kind);d.querySelector('#schedule-fields').hidden=!on;form.elements.title.required=on||!!activities?.labels[kind];for(const name of ['starts_at','ends_at']){const el=form.elements[name],value=el.value;el.type=form.elements.all_day.checked?'date':'datetime-local';el.value=form.elements.all_day.checked?value.slice(0,10):(value.includes('T')?value:value+'T12:00');el.required=on;}writer?.sync();}
let lastKind;
function selectKind(){
 const kind=form.elements.kind.value,extra=form.querySelector('.composer-extras'),active=!!activities?.labels[kind];
 if(kind!==lastKind){
  extra.querySelector('summary').hidden=!!writer||!active;
  if(writer||!active)extra.open=true;
  else if(!activities?.labels[lastKind])extra.open=!!(form.elements.body.value||saved.length||files.length);
  lastKind=kind;
 }
 for(const b of form.querySelectorAll('[data-kind-choice]'))b.setAttribute('aria-pressed',String(b.dataset.kindChoice===kind));
 form.closest('dialog').dataset.composeKind=kind;
 schedule();
}
form.addEventListener('click',e=>{
 const b=e.target.closest('[data-kind-choice]');if(!b||b.disabled||busy||form.elements.kind.disabled)return;
 form.elements.kind.value=b.dataset.kindChoice;form.elements.kind.dispatchEvent(new Event('change',{bubbles:true}));
});
form.elements.kind.onchange=selectKind;form.elements.all_day.onchange=schedule;selectKind();
if(!existing&&initialKind==='event'){
 const heading=d.querySelector('.group-compose-head h2');if(heading)heading.textContent='약속 만들기';
 writer?.open('plan');
}
function attachments(){
 for(const [file,url] of previewUrls){
  if(!files.includes(file)){URL.revokeObjectURL(url);previewUrls.delete(file);}
 }
 d.querySelector('#attachments').innerHTML=[...saved,...files].map((file,index)=>{
  const name=esc(file.name),pending=index>=saved.length;
  let preview='';
  if(pending&&file.type.startsWith('image/')){
   let url=previewUrls.get(file);
   if(!url){url=URL.createObjectURL(file);previewUrls.set(file,url);}
   preview=`<img src="${url}" alt="" decoding="async" loading="lazy">`;
  }else if(pending){preview='<span aria-hidden="true">▶</span>';}
  const progress=pending?`<div class="file-progress" hidden><progress max="100" value="0" aria-label="${name} 업로드"></progress><small></small></div>`:'';
  return `<div class="attachment">${preview}<div class="attachment-info"><span>${name}</span>${progress}</div><button type="button" data-remove-file="${index}" aria-label="${name} 첨부 제거">✕</button></div>`;
 }).join('');
 writer?.sync();
}
const pickerInput=d.querySelector('#files');
function showAttachmentLimit(){
 const alert=dialog('첨부는 최대 10개예요','<p>사진과 동영상은 한 글에 10개까지 올릴 수 있어요. 다른 파일을 넣으려면 선택한 파일을 하나 빼 주세요.</p><div class="dialog-foot"><button type="button" class="primary" data-ok>확인</button></div>');
 alert.querySelector('[data-ok]').onclick=()=>alert.close();
 alert.addEventListener('close',()=>{if(d.open)writer?.open('photo');},{once:true});
}
pickerInput.onclick=e=>{
 if(saved.length+files.length>=ATTACHMENT_LIMIT){e.preventDefault();showAttachmentLimit();}
};
pickerInput.onchange=e=>{
 const incoming=Array.from(e.target.files);e.target.value='';
 const remaining=ATTACHMENT_LIMIT-saved.length-files.length,accepted=incoming.slice(0,remaining);
 const error=form.querySelector('.error');
 const total=[...saved,...files,...accepted].reduce((sum,file)=>sum+file.size,0);
 if(accepted.some(file=>!types[file.type]||!file.size||file.size>52428800)||total>209715200){
  error.textContent='지원하는 사진·동영상을 파일당 50MB, 전체 200MB 이내로 선택해 주세요.';
 }else{
  error.textContent='';
  if(accepted.length){files.push(...accepted);attachments();}
 }
 if(incoming.length>remaining)showAttachmentLimit();
};
d.addEventListener('click',e=>{const b=e.target.closest('[data-remove-file]');if(!b||busy)return;const i=+b.dataset.removeFile;if(i<saved.length)saved.splice(i,1);else files.splice(i-saved.length,1);attachments();});attachments();
const draftSnapshot=()=>JSON.stringify({fields:[...new FormData(form)],media:saved.map(f=>f.path),files:files.map(f=>[f.name,f.size,f.lastModified])}),initialDraft=draftSnapshot();
const dirty=()=>draftSnapshot()!==initialDraft;
d.requestDismiss=()=>{if(busy)return;if(writer?.close(true))return;if(dirty())confirmAction('작성 중인 내용을 지울까요?','',()=>d.close());else d.close();};
const protectUnload=e=>{if(d.isConnected&&(busy||dirty())){e.preventDefault();e.returnValue='';}};
window.addEventListener('beforeunload',protectUnload);
d.addEventListener('cancel',e=>{e.preventDefault();d.requestDismiss();});d.querySelector('[data-close]').onclick=d.requestDismiss;d.addEventListener('close',()=>{window.removeEventListener('beforeunload',protectUnload);for(const url of previewUrls.values())URL.revokeObjectURL(url);});
form.onsubmit=async e=>{e.preventDefault();if(busy)return;const fields=Object.fromEntries(new FormData(form));fields.room_id=existing?.room_id||fields.room_id;fields.all_day=form.elements.all_day.checked;fields.id=entryId;fields.updated_at=existing?.updated_at;fields.media=[...saved];
const kind=form.elements.kind.value;
if(activities?.labels[kind]){
 if(!fields.title.trim()){form.querySelector('.error').textContent=activities.fields[kind].title+' 입력칸을 채워 주세요.';return;}
 try{fields.activity=activity||activities.readEditor(form,kind);}catch(err){form.querySelector('.error').textContent=failure(err);return;}
 fields.kind='post';
}
delete fields.activity_name;delete fields.activity_option;
if(fields.kind==='event'||fields.kind==='trip'){fields.starts_at=fields.starts_at+(fields.all_day?'T00:00:00+09:00':':00+09:00');fields.ends_at=fields.ends_at+(fields.all_day?'T23:59:59+09:00':':00+09:00');if(Date.parse(fields.ends_at)<Date.parse(fields.starts_at)){form.querySelector('.error').textContent='종료 날짜는 시작 날짜 이후로 정해 주세요.';return;}}else{fields.starts_at=null;fields.ends_at=null;fields.location='';fields.all_day=false;}
if(!fields.title.trim()&&!fields.body.trim()&&!saved.length&&!files.length){form.querySelector('.error').textContent='글을 쓰거나 사진·동영상을 선택해 주세요.';return;}busy=true;
if(files.length){writer?.open('photo',false);form.querySelector('.composer-extras').open=true;}
form.querySelector('.error').textContent='';form.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=true);uploaded=[];
const rows=Array.from(d.querySelectorAll('.file-progress'));
function setProgress(index,percent,label){
 const row=rows[index];row.hidden=false;
 row.querySelector('progress').value=percent;
 row.querySelector('small').textContent=label;
}
try{
 const owner=user.id,generation=mediaGeneration,media=Array(files.length),localPreviews=new Map();
 let next=0,completed=0,firstError,prepare=Promise.resolve();
 rows.forEach((_,i)=>setProgress(i,0,'대기 중'));
 const status=d.querySelector('#upload-status');
 if(files.length)status.textContent=`첨부 0 / ${files.length}개 완료`;
 async function worker(){
  while(!firstError&&next<files.length){
   const index=next++,file=files[index],base=`${owner}/${fields.room_id}/${entryId}/${uuid()}`,path=`${base}.${types[file.type]}`;
   try{
    setProgress(index,0,'준비 중');
    // Decode one full-size photo at a time while another file is transferring.
    prepare=prepare.then(()=>makePreview(file));
    const preview=await prepare;
    let previewBytes=preview?.size||0;
    const progress=loaded=>{
     const pct=Math.min(99,Math.floor(100*loaded/(file.size+previewBytes)));
     setProgress(index,pct,pct+'%');
    };
    if(preview){
     const thumbPath=base+'.thumb.webp';
     try{
      await uploadGroupFile(thumbPath,preview,owner,progress);
      uploaded.push(thumbPath);localPreviews.set(thumbPath,preview);
     }catch{previewBytes=0;}
    }
    await uploadGroupFile(path,file,owner,loaded=>progress(previewBytes+loaded));
    uploaded.push(path);media[index]={path,name:file.name};
    if(!previewBytes&&file.type.startsWith('image/')&&file.size<=160*1024)localPreviews.set(path,file);
    setProgress(index,100,'100% · 완료');
    status.textContent=`첨부 ${++completed} / ${files.length}개 완료`;
   }catch(error){firstError??=error;setProgress(index,0,'전송 실패');}
  }
 }
 await Promise.all(Array.from({length:Math.min(2,files.length)},worker));
 if(firstError)throw firstError;
 if(user?.id!==owner||!d.isConnected)throw Error('그룹 이용 상태가 바뀌었어요.');
 fields.media.push(...media);
 d.querySelector('#upload-status').textContent='기록을 저장하고 있어요…';
 const result=await api('save',fields);published=true;
 const retained=new Set(result.media.flatMap(f=>[f.path,f.preview_path].filter(Boolean)));
 await removeFiles(uploaded.filter(path=>!retained.has(path)));
 if(existing)await removeFiles(existing.media.filter(x=>!saved.some(f=>f.path===x.path)).flatMap(f=>[f.path,f.preview_path]));
 if(user?.id===owner&&generation===mediaGeneration){
  for(const [path,blob] of localPreviews)if(retained.has(path))cacheMedia(path,blob);
 }
 d.close();roomId=fields.room_id;date='';query='';filter='all';replaceGroupRoute('#room='+roomId);await refresh();notify(existing?'수정했어요.':'그룹에 올렸어요.');
}
catch(err){
 if(!published){
  await removeFiles(uploaded);
  rows.forEach((row,index)=>{if(row.querySelector('small').textContent!=='전송 실패')setProgress(index,0,'다시 올리기 대기');});
 }
 form.querySelector('.error').textContent=failure(err);d.querySelector('#upload-status').textContent='';
}
finally{busy=false;form.querySelectorAll('button,input,textarea,select').forEach(el=>el.disabled=false);if(existing)form.elements.room_id.disabled=true;if(activity)form.elements.kind.disabled=true;schedule();}};
}
async function comments(p){
 const d=dialog('댓글',`<div id="comment-list"></div><p data-comment-status role="status"></p><button type="button" data-comment-retry hidden>댓글 다시 불러오기</button><button id="older-comments" hidden>이전 댓글 더 보기</button><form><label class="field">댓글 남기기<textarea name="body" required maxlength="2000" placeholder="댓글을 입력하세요."></textarea></label><p class="error" role="alert"></p><div class="dialog-foot"><button class="primary">등록</button></div></form>`);
 const list=d.querySelector('#comment-list'),status=d.querySelector('[data-comment-status]'),retry=d.querySelector('[data-comment-retry]'),older=d.querySelector('#older-comments');
 let rows=[],requestId=uuid(),listRun=0,appendBusy=false;
 async function load(append=false){
  if(append&&appendBusy)return;
  const ticket=++listRun;appendBusy=true;older.disabled=true;retry.hidden=true;
  status.hidden=false;status.textContent='댓글을 불러오고 있어요…';
  try{
   const last=append?rows.at(-1):null,data=await api('comments',{id:p.id,before:last?.created_at,before_id:last?.id});
   if(!d.isConnected||ticket!==listRun)return;
   rows=append?[...new Map([...rows,...data.slice(0,50)].map(c=>[c.id,c])).values()]:data.slice(0,50);
   list.innerHTML=rows.map(c=>`<div class="comment"><div><b class="author">${esc(c.author_name)}</b><p>${esc(c.body)}</p><time>${dateText(c.created_at)}</time></div>${c.author_id===user.id?`<button class="danger" data-delete-comment="${c.id}">삭제</button>`:''}</div>`).join('')||'<p class="muted">첫 댓글을 남겨 보세요.</p>';
   older.hidden=data.length<=50;status.hidden=true;
  }catch(error){
   if(!d.isConnected||ticket!==listRun)return;
   if(error?.code==='42501'){rows=[];list.replaceChildren();}
   older.hidden=true;status.textContent=failure(error);retry.hidden=false;
   retry.onclick=()=>load(append&&rows.length>0);
  }finally{if(ticket===listRun){appendBusy=false;older.disabled=false;}}
 }
 older.onclick=()=>load(true);
 d.addEventListener('click',async e=>{const b=e.target.closest('[data-delete-comment]');if(!b)return;b.disabled=true;try{await api('delete_comment',{comment_id:b.dataset.deleteComment});await load();}catch(err){notify(failure(err));b.disabled=false;}});
d.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=e.target,b=f.querySelector('button');if(b.disabled)return;b.disabled=true;try{await api('comment',{id:p.id,comment_id:requestId,body:f.elements.body.value});requestId=uuid();f.reset();await load();}catch(err){f.querySelector('.error').textContent=failure(err);}finally{b.disabled=false;}};d.addEventListener('close',()=>loadFeed());await load();}
let headerNotifications, noticeValue = '', noticeRequest = 0;
const noticeHost = $('#group-service-notice');
function renderGroupNotice(){
 if(!noticeHost)return;
 const ticker=window.OjjudaServiceNotice;
 const banner=noticeHost.firstElementChild;
 if(banner?.querySelector('.nb-announcement')?.textContent===noticeValue&&
    (banner.querySelector('.nb-season')?.textContent||'')===(ticker?.themeText()||''))return;
 noticeHost.innerHTML=ticker?.markup(noticeValue)||'';
 ticker?.measure(noticeHost.firstElementChild);
}
async function refreshGroupNotice(){
 if(!user||!noticeHost)return;
 const owner=user.id,request=++noticeRequest;
 try{
  const {data,error}=await client.from('app_config').select('value').eq('key','notice').maybeSingle();
  if(error||user?.id!==owner||request!==noticeRequest)return;
  noticeValue=String(data?.value||'');renderGroupNotice();
 }catch{ /* Keep the current notice until the next successful refresh. */ }
}
noticeHost?.addEventListener('click',()=>{if(noticeValue)dialog('공지',`<p class="body">${esc(noticeValue)}</p>`);});
listen(window,'resize',()=>window.OjjudaServiceNotice?.measure(noticeHost?.firstElementChild));
listen(window,'ojjuda:themechange',renderGroupNotice);
listen(document,'visibilitychange',()=>{if(visible()&&!document.hidden)void refreshGroupNotice();});
$('.ojjuda-service-invite')?.addEventListener('click',event=>{
 const room=currentRoom();
 if(!room||!user||room.deleting||room.age_eligible===false||room.password_confirmation_required)return;
 event.stopPropagation();
 void shareInvitation(room);
});
$('[data-notifications-open]')?.addEventListener('click',()=>{
 if(!headerNotifications)notify('알림을 준비하고 있어요. 잠시 후 다시 눌러 주세요.');
});

async function openNotificationRoom(id){
    const run=navigationRun;
    try{await reloadRooms();if(run===navigationRun&&rooms.some(r=>r.id===id))route(id);}
    catch(error){notify(failure(error));}
   }
async function initialize(){
 try{
  const entry=await options.entry;
  if(entry?.error)throw entry.error;
  client=entry?.client||(window.OjjudaGetClient?await window.OjjudaGetClient():
   window.supabase.createClient(window.OJJUDA_CONFIG.supabaseUrl,window.OJJUDA_CONFIG.supabaseKey));
  if(lifetime.signal.aborted)return;
  const ticket=++authEpoch;
  const listener=client.auth.onAuthStateChange((event,session)=>{
   if(event==='SIGNED_OUT'||user&&session?.user?.id!==user.id){
    authEpoch++;user=null;rooms=[];posts=[];noticeValue='';renderGroupNotice();
    gate('로그인 상태가 바뀌었어요. 다시 로그인해 주세요.');
   }
  });
  authSubscription=listener?.data?.subscription;
  if(!integrated)headerNotifications=window.OjjudaNotifications?.install({
   app:'agit',client,getUserId:()=>user?.id||null,
   onOpenCard:id=>openServicePage('/park/?card='+encodeURIComponent(id)),
   onKeepCard:(id,kind)=>openServicePage('/park/?card='+encodeURIComponent(id)+'&keep='+encodeURIComponent(kind)),
   onOpenInquiry:id=>openServicePage('/world.html?tab=my&inquiry='+encodeURIComponent(id)),
   onOpenWorld:(type,id)=>openServicePage('/world.html?notice='+encodeURIComponent(type)+'&target='+encodeURIComponent(id)),
   onOpenGroup:openNotificationRoom
  });
  const {data,error}=entry?.identity||await client.auth.getUser();
  // An account may have changed while the group assets were downloading.
  const session=entry?await client.auth.getSession():null;
  if(ticket!==authEpoch)return;
  if(error||!data?.user||data.user.is_anonymous||
     entry&&(entry.account!==data.user.id||session.error||session.data?.session?.user?.id!==entry.account)){gate();return;}
  user=data.user;void headerNotifications?.refresh();void refreshGroupNotice();
  const target=linkedRoom();
  roomId=target;
  if(roomId)await reloadRooms();
  if(ticket!==authEpoch)return;
  const party=options.openParty&&!target&&canResumeParty(0)?0:null;
  if(party!==null)onlyMine=true;
  render(!!target&&!roomId,party);if(roomId)await loadFeed();showSharedInvitation();
 }catch(e){if(!lifetime.signal.aborted)gate(failure(e));}
 finally{markReady();}
}
listen(window,'popstate',event=>{
 returningToDirectory=false;clearTimeout(directoryReturnTimer);
 if(!user||!visible())return;
 const index=Number(event.state?.ojjudaGroupIndex)||0,direction=index<groupHistoryIndex?-1:1;groupHistoryIndex=index;
 if(pendingDialogDismiss){
  const d=pendingDialogDismiss;pendingDialogDismiss=null;
  if(d.open){if(d.requestDismiss)d.requestDismiss();else d.close();}
  return;
 }
 const top=[...root.querySelectorAll('dialog[open]')].at(-1);
 if(top&&event.state?.ojjudaGroupDialog!==Number(top.dataset.groupDialog)){
  // Restore the dialog's entry before asking a dirty composer to dismiss.
  // Cancelling the confirmation then leaves both the room and Forward history intact.
  pendingDialogDismiss=top;history.forward();return;
 }
 if(event.state?.ojjudaGroupDialog){
  const target=groupDialogs.get(event.state.ojjudaGroupDialog);
  if(target?.open)return;
  // Skip transient dialogs that already completed, without replaying their actions.
  if(direction<0&&index>0){history.back();return;}
  if(direction>0&&index<groupHistoryMaximum){history.forward();return;}
  replaceGroupRoute(location.href);
 }
 const target=linkedRoom(),nextRoom=rooms.some(r=>r.id===target)?target:null;
 if(target&&!nextRoom)replaceGroupRoute(directoryPath());
 // Dismissing a dialog returns to the existing room and its focused opener.
 // Rebuilding that same feed would discard the live DOM and reading position.
 if(nextRoom===roomId&&(!target||nextRoom))return;
 navigationRun++;roomId=nextRoom;date='';render(!!target&&!nextRoom);resetRoomScroll();void loadFeed();void showSharedInvitation();
});
// A tap anywhere else, or Escape, folds the room menu away again.
listen(document,'click',event=>{
 const menu=$('#room-more-menu');
 if(!menu||menu.hidden)return;
 const path=event.composedPath?.()||[];
 if(path.includes(menu)||path.includes($('[data-action="room-menu"]')))return;
 closeRoomMenu();
},true);
listen(document,'keydown',event=>{if(event.key==='Escape')closeRoomMenu();});
listen(document,'visibilitychange',()=>{
 if(!visible()||!user)return;
 if(roomId){if(document.hidden)coverRoom();else void checkRoomAccess();}
 else if(!document.hidden&&!mutating&&!root.querySelector('dialog[open]'))void refresh({quiet:true});
});
listen(window,'pagehide',()=>{coverRoom();clearMedia(true);});
listen(window,'pageshow',event=>{if(event.persisted&&accessStatus)void checkRoomAccess(true);});
const refreshTimer=setInterval(()=>{if(!visible()||document.hidden)return;void refreshGroupNotice();if(accessStatus)void checkRoomAccess();else if(user&&!mutating&&!loading&&!root.querySelector('dialog[open]')&&!root.activeElement?.matches('input,textarea,select'))void refresh({quiet:true});else if(roomId)void checkRoomAccess();},60000);
function openServicePage(url){location.assign(url);}
const menuLinks=Array.from(root.querySelectorAll('.group-main-nav a'));
const groupLink=menuLinks.find(link=>link.hasAttribute('aria-current'));
if(groupLink)window.OjjudaWorldNavigation?.installTabSwipes({
 tabs:menuLinks,
 currentTab:()=>groupLink,
 changeTab:link=>location.assign(link.href),
 zoneSelector:'body',
 surfaceSelector:'#app',
 canLeave:()=>!root.querySelector('dialog[open]')&&!headerNotifications?.isOpen()
});
void initialize();
return {
 suspend(){partyVisit++;coverRoom();},
 resume(){if(accessStatus)void checkRoomAccess();},
 roomHash:()=>user&&currentRoom()?'#room='+roomId:'',
 async draftInvite(actor,number,valid,preferred=null,outing=null){
  const visit=partyVisit;
  await ready;
  if(!integrated||!user||user.id!==actor||!visible()||visit!==partyVisit||lifetime.signal.aborted||root.querySelector('dialog[open]'))return;
  if(!valid()||(!outing&&(!Number.isSafeInteger(number)||number<1)))return notify('대기 중인 방을 확인해 주세요.');
  // Directory painting can race a cold entry. Confirm membership for this draft only.
  const run=navigationRun;
  const current=()=>user?.id===actor&&visit===partyVisit&&run===navigationRun&&visible()&&!lifetime.signal.aborted&&!root.querySelector('dialog[open]');
  let joined;
  try{joined=await api('rooms');}catch(error){if(current())notify(failure(error));return;}
  if(!current())return;
  if(!valid())return notify('대기 중인 방을 확인해 주세요.');
  const choices=joined.filter(r=>r.is_member!==false&&!r.deleting&&r.age_eligible!==false&&!r.password_confirmation_required);
  if(!choices.length)return notify('초대할 수 있는 그룹이 없어요.');
  if(preferred&&!choices.some(r=>r.id===preferred))return notify('그룹 참여 상태를 확인해 주세요.');
  const text=outing?'':location.origin+'/world.html?tab=hub&partyRoom='+number;
  compose(null,text,choices,outing,preferred);
 },
 async openParty(){
  const visit=partyVisit;
  await ready;
  if(!canResumeParty(visit))return;
  onlyMine=true;directoryQuery=directoryDraft='';directory=[];directoryHasMore=false;
  render(false,visit);
 },
 async openMine(){
  await ready;
  if(!user||!visible()||lifetime.signal.aborted||onlyMine&&!roomId&&!directoryQuery&&!directoryDraft)return;
  onlyMine=true;directoryQuery=directoryDraft='';directory=[];directoryHasMore=false;route();
 },
 async openCreate(){
   await ready;
   if(!user||!visible()||lifetime.signal.aborted)return;
   createRoom();
 },
 async openDirectory(query=''){
   await ready;
   if(!user||!visible()||lifetime.signal.aborted)return;
   query=String(query??'').trim().slice(0,120);
   if(!roomId&&!onlyMine&&directoryQuery===query&&directoryDraft===query)return;
   onlyMine=false;directoryQuery=directoryDraft=query;directory=[];directoryHasMore=false;route(null,true);
  },
  async openRoom(id){await ready;if(user&&visible()&&!lifetime.signal.aborted)await openNotificationRoom(id);},
 invite(){
  const room=currentRoom();
  if(!room||!user||room.deleting||room.age_eligible===false||room.password_confirmation_required)return false;
  void shareInvitation(room);return true;
 },
 returnHome(){
  if(!user||!visible()||lifetime.signal.aborted||!location.hash.startsWith('#room='))return false;
  returnToDirectory();
  return true;
 },
 back(){
  if(headerNotifications?.isOpen()){headerNotifications.close();return true;}
  if(history.state?.ojjudaGroupDialog){history.back();return true;}
  if(location.hash.startsWith('#room=')){
   // Step through history only when this room was opened from the group list of
   // the same visit; otherwise Back would land on the tab visited in between.
   if(directoryBehindRoom()&&groupHistoryIndex>0)returnToDirectory();
   else route(null,true);
   return true;
  }
  return false;
 },
 destroy(){
  user=null;authEpoch++;navigationRun++;mutationRun++;
  uncoverRoom();lifetime.abort();authSubscription?.unsubscribe();stopMask?.();
  clearInterval(refreshTimer);clearTimeout(toastTimer);
  for(const dialog of root.querySelectorAll('dialog[open]'))dialog.close();
  clearMedia(true);
 }
};
}
window.OjjudaGroups=Object.freeze({mount});
if(!document.body.classList.contains('world-redesign'))mount();
})();
