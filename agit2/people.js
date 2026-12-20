// Rooftop guest list. Group membership and presence always come from the room.
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
 add:'M12 5v14M5 12h14',
 chat:'M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-6 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 10h8',
 invite:'M3 19c0-7 12-7 12 0M5 8a4 4 0 1 1 8 0 4 4 0 1 1-8 0M16 10h6m-3-3v6',
 star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
 calendar:'M5 5h14q2 0 2 2v11q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM8 3v4m8-4v4M3 10h18m-13 5h3',
 next:'M9 6l6 6-6 6',menu:'M5 12h.1M12 12h.1M19 12h.1'
};
const icon=id=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[id]+'"/></svg>';
const button=(a,label,kind='',id='')=>'<button type="button" data-a="'+a+'" class="'+kind+'" data-v="'+escape(id)+'">'+label+'</button>';
const key=(room,id)=>['ojjuda.roof.people',room.id,room.me,id].join('.');
function read(room,id){
 try{const v=JSON.parse(localStorage.getItem(key(room,id)));return {star:v?.star===true,memo:typeof v?.memo==='string'?v.memo.slice(0,90):''}}
 catch{return {star:false,memo:''}}
}
function write(room,id,entry){
 if(!entry.star&&!entry.memo)localStorage.removeItem(key(room,id));
 else localStorage.setItem(key(room,id),JSON.stringify(entry));
}
export function seated(room){
 return room.people.filter(x=>x.here&&x.id!==room.me);
}
function avatar(p,room){
 const seat=seated(room).findIndex(x=>x.id===p.id);
 const code=seat>=0&&seat<4?seat:[...p.id].reduce((n,k)=>n*31+k.charCodeAt(0)>>>0,0)%4;
 const ears=[
 '<path fill="#ee9d51" d="M8 23 7 6 21 14h8L41 6l-1 17"/><path fill="#f3b172" d="M14 24q11-15 20 0Z"/>',
 '<path fill="#fff2db" d="M13 19Q4 1 13 1q6 0 7 17h8Q30 0 36 2q6 3-1 17Z"/><path fill="#ebb49f" d="m14 6 3 10-5-9m21-1-3 10 6-10"/>',
 '<path fill="#ffbc55" d="M22 14q-2-6-9-6 8-3 11 0 4-5 8-4l-6 11Z"/>',
 '<path fill="#596078" d="M8 23 7 6 21 14h8L41 6l-1 17"/>'
 ];
 const face=['#ffb364','#fff2db','#ffda77','#626781'][code];
 const eye=code===3?'#fff2c3':'#412b29';
 const snout=code===2?'<ellipse cx="24" cy="32" rx="7" ry="3.5" fill="#f18a3b"/>':'<path d="M22 30h4l-2 3Z" fill="'+eye+'"/><path fill="none" stroke="'+eye+'" stroke-width="1.5" d="M19 34q3 3 5-1 2 4 5 1"/>';
 return '<span class="pp-face pp-face-'+code+(p.here?' pp-on':'')+'"><svg aria-hidden="true" viewBox="0 0 48 48">'+ears[code]+'<rect x="6" y="12" width="36" height="30" rx="15" fill="'+face+'"/><path fill="'+eye+'" d="M14 26a2 2.5 0 1 0 4 0 2 2.5 0 1 0-4 0M30 26a2 2.5 0 1 0 4 0 2 2.5 0 1 0-4 0"/>'+snout+'</svg></span>';
}
function constellation(){
 return '<svg class="pp-sky" viewBox="0 0 132 76" aria-hidden="true"><path d="M75 5a19 19 0 1 0 22 29Q73 36 75 5" fill="#ffe5a7"/><path fill="#ffcf78" d="m22 16 2 5 5 1-5 2-2 5-2-5-5-2 5-1Zm90-10 1 4 4 1-4 1-1 4-1-4-4-1 4-1Z"/><path d="m0 76 47-31 26 13 34-15 25 8v25" fill="#434969"/><path fill="#111831" d="M0 76 50 57l21 4 21-8 17 5 23-7v25"/><path fill="#101932" d="M40 62h14l-5-23h3v-6h-4V10h-2v23h-4v6h3Z"/><path d="M43 36h8M75 68h3m3 0h3m16-6h3m3 3h2" stroke="#ffbe65" stroke-width="2"/><circle fill="#ff8d64" cx="47" cy="10" r="1.6"/></svg>';
}
function guests(room){
 return room.people.map(p=>({...p,...read(room,p.id)})).sort((a,b)=>Number(b.star)-Number(a.star)||Number(b.here)-Number(a.here)).map(p=>{
  const own=room.me===p.id,nick=escape(p.nick);
  const profile=avatar(p,room)+'<span><b>'+nick+'</b>'+(own?' · 나':'')+(room.host===p.id?' <em>모임장</em>':'')+'<small>'+ (p.here?'접속 중':'자리 비움')+(p.memo?' · '+escape(p.memo):'')+'</small></span>';
  return own?'<div class="pp-row"><div class="pp-card">'+profile+'</div></div>':'<div class="pp-row"><button type="button" class="pp-card" data-pp-note="'+escape(p.id)+'" aria-label="'+nick+' 내 메모">'+profile+'</button><button type="button" data-pp-star="'+escape(p.id)+'" aria-label="'+nick+' 즐겨찾기" aria-pressed="'+p.star+'">'+icon('star')+'</button></div>';
 }).join('');
}
function appointment(room){
 const hit=room.plans.find(p=>p.id===room.confirmed);
 const text=hit?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(hit.when)):room.plans.length?'후보 '+room.plans.length+'개 · 투표 중':'장소와 시간을 제안해 보세요';
 return button('plan',icon('calendar')+'<span><b>'+escape(hit?.place||'다음 약속')+'</b><small>'+escape(text)+'</small></span>'+icon('next'),'pp-plan');
}
let active=null;
export function people({book,current,room}){
 active=room;
 const entries=Object.entries(book);
 const choices=entries.filter(([id])=>!room||current!==id).map(([id,g])=>button('open','<span>'+escape(g.title)+'</span>'+icon('next'),'pp-other',id)).join('');
 const newGroup=button('create',icon('add')+'새 모임','pp-bright');
 let page='<div class="pp-line"><h1>내 그룹</h1>'+(room||choices?newGroup:'')+'</div>';
 if(!room&&!choices)page+='<div class="pp-house pp-empty">'+constellation()+'<h2>우리끼리 모이는 옥상</h2><p>모임을 만들고 친구를 초대해 보세요.</p>'+newGroup+'</div>';
 if(choices)page+='<div class="pp-pills" aria-label="다른 모임">'+choices+'</div>';
 if(room){
  const host=room.me===room.host;
  page+='<div class="pp-house">'+constellation()+'<div class="pp-line"><h2>'+escape(room.title)+'</h2><button type="button" data-pp-manage aria-label="모임 관리">'+icon('menu')+'</button></div><div class="pp-line">'+button('chat',icon('chat')+'대화','pp-bright')+(host?button('invite',icon('invite')+'초대'):button('roof','옥상으로'))+'</div></div>'+appointment(room)+
   '<div class="pp-line"><h2>함께하는 친구</h2><small>접속 중 '+room.people.filter(p=>p.here).length+' / '+room.people.length+'</small></div><div class="pp-list">'+guests(room)+'</div>';
 }
 return '<section class="pp-root">'+page+'</section>';
}
function drawer(title,body){
 const d=document.createElement('dialog');d.className='pp-dialog';
 d.innerHTML='<div class="pp-line"><h2>'+escape(title)+'</h2><button type="button" data-pp-cancel>닫기</button></div>'+body+'<p role="status"></p>';
 d.setAttribute('aria-label',title);
 d.addEventListener('close',()=>d.remove(),{once:true});
 d.addEventListener('click',e=>{if(e.target.closest('[data-a],[data-pp-cancel]'))d.close()});
 document.body.append(d);d.showModal();return d;
}
function update(id,data){
 write(active,id,data);
 const list=document.querySelector('.pp-root .pp-list');
 if(list)list.innerHTML=guests(active);
}
document.addEventListener('click',e=>{
 const el=e.target.closest('.pp-root button');if(!el||!active)return;
 if(el.hasAttribute('data-pp-manage')){
  drawer('모임 관리','<small>이 브라우저의 데이터를 지우면 참여 정보를 잃을 수 있어요.</small>'+(active.host===active.me?button('rotate','초대 링크 바꾸기')+button('close','모임 닫기','pp-warn'):button('leave','모임 나가기','pp-warn')));
  return;
 }
 const id=el.dataset.ppStar||el.dataset.ppNote;
 const guest=active.people.find(p=>p.id===id);if(!guest)return;
 const data=read(active,id);
 if(el.dataset.ppStar){
  try{update(id,{...data,star:!data.star});if(e.detail===0)document.querySelector('.pp-root [data-pp-star="'+CSS.escape(id)+'"]')?.focus()}
  catch{drawer('즐겨찾기','이 기기에서 저장할 수 없어요.')}
  return;
 }
 const d=drawer(guest.nick,'<label>이 브라우저에서만 보이는 메모<input type="text" maxlength="90" autocomplete="off" placeholder="좋아하는 음식, 자주 가는 곳" value="'+escape(data.memo)+'"></label><button type="button" class="pp-bright" data-pp-save>저장</button>');
 const roomId=active.id;
 d.querySelector('[data-pp-save]').onclick=()=>{
  if(active?.id!==roomId||!active.people.some(p=>p.id===id))return d.close();
  try{update(id,{...read(active,id),memo:d.querySelector('input').value.trim()});d.close()}
  catch{d.querySelector('[role=status]').textContent='이 기기에서 저장할 수 없어요.'}
 };
});
