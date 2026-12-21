(() => {
  'use strict';
  if (window.OjjudaArcadeMusic) return;
  const script = document.currentScript;
  const preference = 'ojjuda.arcade.background-music.v1';
  const games = new Set('runner sacheonseong solitaire mines spot screw saetbyeol chacha_rush mole stacker breakout janggi chess billiards onecard bang tank yut tour ttang photo_ttang matgo croc bottle bomb stopwatch liar king truth initial minority mission fingers imagevote updown secretcount partyroulette shapematch'.split(' '));
  // Each game is a stop on the single-device night walk. Visits never award rank.
  const scenes={
   runner:'해마가 강바닥에서 옥상 열쇠를 찾았다',breakout:'벽돌 사이로 첫 별빛이 새어 나온다',stacker:'조각난 계단이 옥상까지 이어진다',
   mole:'두더지 우체부가 마지막 초대장을 꺼냈다',ant:'개미들이 끊어진 전선을 이어 붙인다',archery:'화살 끝에 매단 불씨가 강을 건넌다',
   saetbyeol:'길 잃은 별들이 아지트 위로 모인다',chacha_rush:'막차가 끊겼다. 새벽을 싣고 달려!',tank:'전차가 멈춘 시계탑 앞길을 연다',
   ttang:'닫힌 골목에 새 지도가 그려진다',photo_ttang:'조각난 우리 사진에 불빛이 번진다',screw:'시계탑에서 녹슨 나사가 풀렸다',
   mines:'광장 지하의 안전한 길이 드러난다',solitaire:'흩어진 초대장이 순서를 되찾는다',spot:'두 풍경 사이에 사라진 시간이 있다',
   sacheonseong:'쌍등이 켜지자 다리가 나타났다',janggi:'장기판을 건너던 파수꾼이 길을 내준다',chess:'검은 왕이 지키던 종탑 문이 열린다',
   billiards:'쿠션에 부딪힌 빛이 종을 울린다',onecard:'마지막 카드 뒷면에 암호가 있다',yut:'윷가락이 가리킨 곳은 달빛 지름길',
   tour:'한 바퀴 돌고 보니 출발점이 아지트였다',matgo:'열두 달의 꽃이 한밤에 피어난다',
   croc:'악어가 삼킨 현관 열쇠가 반짝인다',bottle:'병 끝이 옥상의 첫 손님을 가리킨다',bomb:'꺼지기 전에 불씨를 옆자리로!',
   stopwatch:'멎은 시계가 우리 박자에 맞춰 뛴다',liar:'한 명은 어젯밤의 비밀을 알고 있다',king:'오늘의 왕이 옥상 파티를 선언한다',
   truth:'솔직한 한마디에 등불이 깨어난다',initial:'낡은 간판에 초성만 남았다',minority:'작은 목소리가 숨은 문을 열었다',
   mission:'우체부가 남긴 쪽지가 펼쳐진다',fingers:'손가락 사이로 별똥별이 지나간다',imagevote:'친구들이 기억하는 내 모습은?',
   updown:'다락방 자물쇠의 숫자가 움직인다',secretcount:'몰래 보낸 숫자가 별자리를 잇는다',partyroulette:'옥상 안테나가 바람을 타고 돈다',
   shapematch:'작은 별 모양이 하늘에 꼭 맞는다'
  };
  const visited=new Set(),key='ojjuda.agit.dawn.1';
  let sceneTimer,banner;
  function skyline(){
    const el=document.querySelector('.arcade-shortcuts');if(!el)return;
    let ids=[];
    try{ids=JSON.parse(localStorage.getItem(key)||'[]').filter(s=>Object.hasOwn(scenes,s))}catch{ids=[]}
    const n=ids.length;
    let view=el.querySelector('[data-town]');
    if(view?.dataset.town===String(n))return;
    if(!view){view=document.createElement('div');el.append(view)}
    view.dataset.town=n;
    view.style.cssText='position:relative;overflow:hidden;border-radius:14px;background:#0f1d36;color:#fff;margin-top:9px;display:flex;align-items:center;height:78px';
    const sky=['#101d38','#122950','#253463','#523858','#944856','#ca663f'][Math.min(5,Math.floor(n/8)+(n===39?1:0))];
    const still=window.matchMedia?.('(prefers-reduced-motion:reduce)').matches;
    let out='<svg width="100%" height="100%" style="position:absolute;inset:0" aria-hidden="true" viewBox="0 0 340 78" preserveAspectRatio="xMaxYMid slice">';
    out+='<path fill="'+sky+'" d="M0 0H340V78H0Z"/>';
    for(let i=0;i<37;i++)out+='<circle cx="'+(115+i*73%225)+'" cy="'+(4+i*31%39)+'" r="'+(i%6?.53:1.1)+'" fill="#ffedb6"/>';
    out+='<circle cx="277" cy="'+(16+n*.27)+'" r="'+(12+n*.22)+'" fill="#ffdf95"/><path fill="#304874" d="M90 66L174 28 190 37 208 30 239 48 290 29 311 40 340 24V78H90Z"/>';
    out+='<path fill="#132541" d="M0 62L144 47 188 60 218 41 242 53 286 36 340 49V78H0Z"/><path fill="#0c192e" d="M229 46l4-25h-3v-5h4V4h1v12h4v5h-3l4 25Z"/><circle cx="234.5" cy="4" r="1.3" fill="#ff8c70"/>';
    for(let k=0;k<13;k++){
      const x=145+k*15,y=45+((k*11)%17);
      out+='<rect x="'+x+'" y="'+y+'" width="14" height="30" fill="'+(k%2?'#254568':'#1b3552')+'"/>';
      out+='<path d="M'+(x-2)+' '+y+'q5 0 9-5q4 5 9 5v1h-18Z" fill="#09162c"/>';
      for(let j=0;j<3;j++)out+='<path fill="'+(((k*3+j)*17)%39<n?'#ffcf65':'#0c192e')+'" d="M'+(x+2+j*4)+' '+(y+4)+'h2.7v5H'+(x+2+j*4)+'Z"/>';
    }
    out+='<path fill="#08182d" d="M0 69H340V78H0Z"/><path d="M132 71H340" stroke="#6988a0"/>';
    out+='<g fill="#eb815a"><path d="M0 0h31l5 4H0Z"/><path d="M3 1h5m3 0h5m3 0h5" stroke="#ffe893"/>'+(still?'':'<animateTransform attributeName="transform" type="translate" from="110 67" to="344 67" dur="11s" repeatCount="indefinite"/>')+'</g></svg>';
    const subtitle=n===39?'우리, 옥상에서 만나!':n>31?'동이 트는 옥상':n>23?'모여드는 친구들':n>15?'움직이는 시계탑':n>7?'깨어나는 골목':'자정에 멈춘 마을';
    view.innerHTML=out+'<div style="position:relative;padding:6px 12px;background:#0f1d36;border-radius:0 12px 12px 0;text-align:left;line-height:1.55"><b style="font-size:15px">사라진 새벽</b><br><span style="font-size:11px;color:#ffe2a0">'+subtitle+'　'+n+'/39</span></div>';
  }
  window.addEventListener('storage',e=>{if(e.key===key)skyline()});
  window.addEventListener('agit-town',skyline);
  document.addEventListener('DOMContentLoaded',skyline);


  function showScene(id){
   if(!Object.hasOwn(scenes,id)||visited.has(id)||document.hidden)return;
   let found=[];
   try{found=JSON.parse(localStorage.getItem(key)||'[]').filter(x=>Object.hasOwn(scenes,x))}catch{found=[]}
   visited.add(id);
   if(found.includes(id))return;
   found=[...new Set([...found,id])];
   try{localStorage.setItem(key,JSON.stringify(found))}catch{}
   skyline();
   const n=found.length,total=Object.keys(scenes).length,final=n===total;
   const hue=['#77e4ee','#fec568','#d5bafa','#fba98a','#ffdb74'][Math.floor((n-1)/8)];
   const box=document.createElement('aside');
   box.setAttribute('aria-live','polite');box.dataset.dawn=id;
   box.style.cssText='position:fixed;pointer-events:none;z-index:2147483647;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 8px);width:min(94vw,380px);overflow:hidden;background:#101c35;color:#fff;border-radius:16px;display:flex;align-items:center;gap:10px;text-align:left;font:600 clamp(11px,3.3vw,14px)/1.55 system-ui;padding-right:6px;box-sizing:border-box;white-space:normal;word-break:keep-all';
   const art=Array.from({length:9},(_,i)=>{
    const y=30+((i*7+n)%13);
    return '<path fill="#294367" d="M'+(i*9)+' '+y+'h8v34h-8Z"/>'+Array.from({length:4},(_,j)=>'<rect x="'+(i*9+2)+'" y="'+(y+3+j*5)+'" width="3" height="2" fill="'+(j*9+i<n?hue:'#142747')+'"/>').join('');
   }).join('');
   box.innerHTML='<svg style="width:80px;flex:none" viewBox="0 0 80 62" aria-hidden="true"><rect width="80" height="62" fill="'+(final?'#d76753':'#142747')+'"/><circle cx="52" cy="'+(final?24:15)+'" r="'+(final?19:10)+'" fill="'+hue+'"/><path d="M4 6h2m19 13h3m-12 5h2m53 -16h2M32 5h2" stroke="white"/>'+art+'<path fill="#09182c" d="M0 54h21v-8h7v-6H18l19-11 20 11H46v6h11v8h23v8H0Z"/><path fill="'+hue+'" d="M33 41h8v7h-8Z"/></svg><div><small style="display:block;color:'+hue+';font-size:11px">아지트 · '+(final?'옥상에 해가 떴다':n===1?'자정에 멈춘 마을':'사라진 새벽')+'　'+n+' / '+total+'</small>'+(final?'불빛이 모두 돌아왔다. 우리, 옥상에서 만나!':scenes[id])+'</div>';
   const host=document.querySelector('dialog[open]:last-of-type')||document.body;
   host.append(box);banner=box;
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    box.animate?.([{opacity:0,translate:'0 -10px'},{opacity:1,translate:'0 0',offset:.11},{opacity:1,offset:.88},{opacity:0}],{duration:3200,fill:'forwards'});
    box.querySelector('circle').animate?.([{transform:'translateY(19px)'},{transform:'translateY(0)'}],{duration:1650,easing:'ease-out'});
   }
   sceneTimer=setTimeout(()=>box.remove(),3200);
  }

  games.delete('bang');games.add('ant');games.add('archery');
  let enabled=true;
  const read = () => {try {return localStorage.getItem(preference) !== 'off';} catch {return enabled;}};
  enabled=read();
  let activated=!!navigator.userActivation?.hasBeenActive;
  let context, source, preparing, request, game, root, playing=false, pageVisible=true;
  const controls = '[data-arcade-music-toggle]';
  const life = new MutationObserver(()=>{
    if (root && !root.isConnected) {
      const next=document.querySelector('[data-music-game="'+game+'"]');
      if (next) mount(game,next); else stop();
    }
  });
  function paint(button) {
    const label='배경음악 '+(enabled?'켬':'끔');
    button.setAttribute('aria-label',label);
    button.setAttribute('aria-pressed',String(enabled)); button.title=label;
    button.textContent=button.hasAttribute('data-compact')?(enabled?'♫':'♫ 끔'):label;
  }
  function refresh() { document.querySelectorAll(controls).forEach(paint); }
  const audible = () => activated && game && (enabled || game === 'runner' || game === 'ant' || game === 'archery') && playing && pageVisible && !document.hidden;
  function sync() {
    if (!audible()) {
      if (context && context.state!=='closed') context.suspend().catch(()=>{});
      return;
    }
    const AudioEngine=window.AudioContext || window.webkitAudioContext;
    if (!AudioEngine || !(window.OfflineAudioContext || window.webkitOfflineAudioContext)) return;
    if (!context) {
      try {context=new AudioEngine();} catch {return;}
    }
    if (context.state!=='running') context.resume().catch(()=>{});
    if (source || preparing) return;
    const target=context, id=game;
    const pending = new AbortController();
    request = pending;
    preparing=import('./arcade-ensemble.mjs?v=20261220-night14').then(module=>{
      if(context===target && game===id)source=module.perform(target,id);
    }).catch(()=>import('./arcade-compositions.mjs?v=20261205-party-drums1').then(module=>module.renderLoop(id,pending.signal)).then(({buffer,loopEnd})=>{
      if (context!==target || game!==id) return;
      const gain=target.createGain();
      gain.gain.value=.42;gain.connect(target.destination);
      source=target.createBufferSource();source.buffer=buffer;source.loop=true;
      source.loopEnd=loopEnd;source.connect(gain);source.start();
    })).catch(()=>{}).finally(()=>{if(context===target){preparing=null;request=null;}});
  }
  function stop(owner) {
    if (owner && owner !== game) return;
    clearTimeout(sceneTimer);banner?.remove();request?.abort(); request=null;
    life.disconnect();root=null;game=null;playing=false;preparing=null;
    if(source){source.stop();source.disconnect();source=null;}
    if(context){context.close().catch(()=>{});context=null;}
  }
  function mount(id,element=null,autoplay=true) {
    if (!games.has(id)) {stop();return;}
    if (id!==game) {stop();game=id;sceneTimer=setTimeout(()=>{if(game===id)showScene(id)},850);}
    if (element!==root) {
      life.disconnect();root=element;
      for(let node=root?.parentNode;node;node=node.parentNode) life.observe(node,{childList:true});
    }
    activated ||= !!navigator.userActivation?.hasBeenActive;
    playing=autoplay;
    refresh();sync();
  }
  function interact(event) {
    if (!event.isTrusted || event.target.closest?.(controls)) return;
    activated=true;
    if(banner?.isConnected)banner.remove();
    const surface=event.target.closest?.('[data-music-game]');
    if (surface && (surface!==root || surface.dataset.musicGame!==game)) mount(surface.dataset.musicGame,surface);
    else if (game && (!root || root.contains(event.target))) sync();
  }
  document.addEventListener('focusin',event=>{if(event.target.matches?.(controls))paint(event.target);});
  document.addEventListener('pointerup',interact,true);
  document.addEventListener('keydown',interact,true);
  document.addEventListener('click',event=>{
    const button=event.target.closest?.(controls);
    if (!button) return;
    activated=true; enabled=!enabled;
    try {localStorage.setItem(preference,enabled?'on':'off');} catch {}
    const surface=button.closest('[data-music-game]');
    if (surface && surface!==root) mount(surface.dataset.musicGame,surface);
    refresh();sync();
  },true);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)enabled=read();refresh();sync();});
  window.addEventListener('storage',event=>{if(event.key===preference || event.key===null){enabled=read();refresh();sync();}});
  window.addEventListener('pagehide',()=>{pageVisible=false;sync();});
  window.addEventListener('pageshow',()=>{pageVisible=true;enabled=read();refresh();sync();});
  window.OjjudaArcadeMusic={mount,stop,refresh,change(level,owner){if(owner===game)source?.change?.(level)},setPlaying(value,owner){if(owner && owner!==game)return;playing=value;sync();}};
  if (script?.dataset.game) mount(script.dataset.game,null,script.dataset.game!=='sacheonseong');
  else refresh();
})();
