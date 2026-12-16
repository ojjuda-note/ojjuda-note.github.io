/* The public guides maintain an immutable first-registration ledger. Read only
   the JSON data block of the selected guide, without running the other apps. */
(function(root){
  'use strict';
  const ledgers={food:'/games/certified-restaurants/registrations.js',event:'/games/festival-schedule/registrations.js',date:'/features/date-guide/registrations.js'};
  const span=86400000;
  const kstDay=ms=>Math.floor((ms+32400000)/span);
  function registrationTimes(source){
    const block=source.split('/* registrations */')[1];
    const times=new Map();
    for(const [seconds,ids] of Object.entries(JSON.parse(block))){
      if(!/^\d{10}$/.test(seconds)||!Array.isArray(ids))continue;
      for(const id of ids)if(typeof id==='string'&&!times.has(id))times.set(id,Number(seconds)*1000);
    }
    return times;
  }
  function selectRecent(rows,times,now,attach){
    const seen=new Set(),choices=[];
    for(const {p,km} of rows){
      const id=p.driveId||p.sourceId;
      const stamp=times.get(id);
      if(!stamp||stamp>now)continue;
      const day=kstDay(stamp);
      if(kstDay(now)-day>=7)continue;
      attach(p);
      // Only a verified photo of this stop may represent it, never another stop on the course.
      choices.push({id,p,day,km,photo:p.photos?.[0]});
    }
    // Respect the existing region, map bounds, dates and distance sort.
    choices.sort((a,b)=>b.day-a.day||
      (a.km??Infinity)-(b.km??Infinity)||Number(!!b.photo)-Number(!!a.photo));
    return choices.filter(({id})=>!seen.has(id)&&seen.add(id));
  }
  // Keep registration ids local to their own catalog. Give each category a turn.
  function mix(groups){
    const result=[];
    const count=Math.max(0,...groups.map(group=>group.length));
    for(let n=0;n<count;n++)for(const group of groups)if(group[n])result.push(group[n]);
    return result;
  }
  if(typeof module==='object'&&module.exports){
    module.exports={registrationTimes,selectRecent,kstDay};return;
  }
  const rail=document.getElementById('outing-recent');
  if(!rail||document.documentElement.classList.contains('agit-android-host'))return;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const requests=new Map();
  function timesFor(kind){
    if(!requests.has(kind)){
      const request=fetch(ledgers[kind],{
        credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(10000)
      }).then(r=>{if(!r.ok)throw Error('No ledger');return r.text();}).then(registrationTimes)
        .catch(()=>{if(requests.get(kind)===request)requests.delete(kind);return new Map();});
      requests.set(kind,request);
    }
    return requests.get(kind);
  }
  let serial=0,timer,midnight,paused=false,visible=true,day,refresh;
  let advance=()=>{};
  function canAdvance(){
    return visible&&!rail.hidden&&!paused&&!motion.matches&&!document.hidden&&!rail.matches(':focus-within')&&
      (!matchMedia('(hover:hover)').matches||!rail.matches(':hover'))&&!document.querySelector('dialog[open]');
  }
  function schedule(){
    clearTimeout(timer);
    if(canAdvance())timer=setTimeout(()=>{if(canAdvance())advance(1);},4000);
  }
  if('IntersectionObserver' in window)new IntersectionObserver(([item])=>{
    visible=item.isIntersecting;schedule();
  }).observe(rail);
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&day!==kstDay(Date.now())){requests.clear();refresh?.();}
    else schedule();
  });
  window.addEventListener('pagehide',()=>{clearTimeout(timer);clearTimeout(midnight);});
  document.addEventListener('close',schedule,true);
  rail.addEventListener('focusin',()=>clearTimeout(timer));
  rail.addEventListener('focusout',()=>queueMicrotask(schedule));
  rail.onpointerenter=e=>{if(e.pointerType==='mouse')clearTimeout(timer);};
  rail.onpointerleave=schedule;
  function build(kind,choices,show,makePhoto){
    const el=(tag,cls,text)=>{
      const n=document.createElement(tag);n.className=cls;
      if(text)n.textContent=text;
      return n;
    };
    const bar=el('div','recent-bar');
    const heading=kind==='all'?'새로 올라온 곳':kind==='date'?'새로 올라온 데이트 코스':'새로 올라온 '+root.OutingDiscovery.label[kind];
    rail.setAttribute('aria-label',heading);
    rail.dataset.group=kind;
    bar.append(el('h2','',heading));
    const frame=el('div','recent-window'),track=el('div','recent-track');
    frame.append(track);
    let start=0;
    const item=i=>choices[(i+choices.length)%choices.length];
    function card({p,day:added,photo,category=kind}){
      const name=p.name;
      const title=el('button','recent-place');
      const area=[kind==='all'?root.OutingDiscovery.label[category]:'',p.region,p.city].filter(Boolean).join(' ');
      const dateLabel=added===day?'TODAY UPDATE':'';
      title.type='button';title.dataset.kind=category;
      title.setAttribute('aria-label',[dateLabel,area,name,'상세 보기'].filter(Boolean).join(' '));
      const art=el('span','recent-art');
      const fallback=()=>{
        const icon=document.querySelector('#kinds [data-kind="'+category+'"] svg')?.cloneNode(true);
        if(icon)art.replaceChildren(icon);
      };
      fallback();
      if(photo){
        const img=makePhoto(photo,true,fallback);
        img.alt='';art.replaceChildren(img);
        const credit=[p.photoLabel,photo.credit,photo.license].filter(Boolean).join(' · ');
        art.title=credit;
        if(p.photoLabel)art.append(el('small','recent-caption',p.photoLabel));
      }
      const copy=el('span','recent-copy');
      if(dateLabel)copy.append(el('span','recent-stamp today',dateLabel));
      copy.append(el('strong','',name),el('small','',area));
      title.append(art,copy);
      title.onclick=e=>{clearTimeout(timer);if(e.detail)title.blur();show(p,category);};
      return title;
    }
    for(const choice of choices.slice(0,3))track.append(card(choice));
    rail.replaceChildren(bar,frame);rail.hidden=false;
    if(choices.length<=3){advance=()=>{};return;}
    const prev=el('button','recent-step','‹'),next=el('button','recent-step','›');
    const auto=el('button','recent-auto');
    prev.setAttribute('aria-label','이전 장소');next.setAttribute('aria-label','다음 장소');
    function updateAuto(){
      auto.textContent=paused?'▶':'Ⅱ';
      auto.setAttribute('aria-label',paused?'자동 넘김 시작':'자동 넘김 멈춤');
      auto.hidden=motion.matches;
    }
    updateAuto();
    bar.append(prev,auto,next);
    let busy=false;
    advance=direction=>{
      if(busy||rail.hidden)return;
      clearTimeout(timer);
      const forward=direction===1;
      const entering=card(item(start+(forward?3:-1)));
      const exiting=forward?track.firstElementChild:track.lastElementChild;
      start=(start+direction+choices.length)%choices.length;
      const shift='translateX(calc((-100% - var(--gap))/3))';
      if(forward)track.append(entering);else track.prepend(entering);
      function finish(){
        exiting.remove();busy=false;
        if(frame.isConnected)schedule();
      }
      if(motion.matches||!track.animate){finish();return;}
      busy=true;
      const frames=[{transform:'none'},{transform:shift}];
      const anim=track.animate(forward?frames:frames.reverse(),{duration:300,easing:'ease-out'});
      anim.onfinish=anim.oncancel=finish;
    };
    prev.onclick=e=>{if(e.detail)prev.blur();advance(-1);};
    next.onclick=e=>{if(e.detail)next.blur();advance(1);};
    auto.onclick=()=>{
      paused=!paused;updateAuto();
      if(!paused)auto.blur();
      schedule();
    };
    let touch;
    frame.ontouchstart=e=>{clearTimeout(timer);touch=e.touches.length===1?e.touches[0]:null;};
    frame.ontouchcancel=()=>{touch=null;schedule();};
    frame.ontouchend=e=>{
      const end=e.changedTouches[0];
      if(touch&&end){
        const dx=end.clientX-touch.clientX,dy=end.clientY-touch.clientY;
        if(Math.abs(dx)>32&&Math.abs(dx)>Math.abs(dy)*1.4){
          if(e.cancelable)e.preventDefault();
          advance(dx<0?1:-1);
        }
      }
      touch=null;schedule();
    };
    schedule();
  }
  motion.addEventListener?.('change',()=>refresh?.());
  root.OjjudaRecentOutings={
    reset(){requests.clear();},
    async update({kind,rows,attach,show,makePhoto,reload}){
      const run=++serial;
      clearTimeout(timer);clearTimeout(midnight);
      rail.hidden=true;rail.replaceChildren();advance=()=>{};
      day=kstDay(Date.now());refresh=reload;
      if((kind!=='all'&&!Object.hasOwn(ledgers,kind))||!rows.length){refresh=null;return;}
      midnight=setTimeout(()=>{requests.clear();reload();},(day+1)*span-32400000-Date.now()+100);
      try{
        const groups=kind==='all'
          ? Object.keys(ledgers).map(key=>[key,rows.filter(row=>row.kind===key)]).filter(([,items])=>items.length)
          : [[kind,rows]];
        const dates=await Promise.all(groups.map(([key])=>timesFor(key)));
        if(run!==serial)return;
        const now=Date.now();
        const choices=mix(groups.map(([category,items],index)=>
          selectRecent(items,dates[index],now,attach).map(entry=>({...entry,category}))));
        if(choices.length)build(kind,choices,show,makePhoto);
      }catch{if(run===serial)rail.hidden=true;}
    }
  };
})(globalThis);
