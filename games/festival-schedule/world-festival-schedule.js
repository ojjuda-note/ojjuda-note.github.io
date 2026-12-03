/* Festival information opens in the same isolated, full-screen shell as test games. */
(() => {
 'use strict';
 let active=null;
 window.OjjudaFestivalSchedule={
  open({owner=null,authorized=()=>true}={}){
   if(!authorized())return;
   // Refresh an expired member fix without prompting for permission or blocking the iframe.
   try{window.OjjudaFestivalLocation?.prepare?.();}catch{}
   if(active){if(active.owner===owner&&active.current()){active.dialog.focus();return;}active.close();}
   const previous=document.activeElement,wasGaming=document.body.classList.contains('gaming');
   const dialog=document.createElement('dialog');
   dialog.className='tour-game-dialog festival-schedule-dialog';
   dialog.setAttribute('aria-label','축제일정 · 일상');
   dialog.innerHTML='<header class="tour-game-header"><a class="agit-home-link" href="/world.html" aria-label="오쭈다 아지트 홈으로 이동"><img src="/favicon.svg?v=20261022-agit-logo2" alt="" width="24" height="24"><span>오쭈다 <strong>아지트</strong></span></a><span>축제일정 <small>일상</small></span><button type="button" aria-label="아지트로 돌아가기">← 아지트</button></header><iframe title="축제일정 · 전국 행사 지도와 캘린더" src="/games/festival-schedule/index.html?v=20261203-festival-nearby-default1&embedded=1" allow="geolocation; clipboard-write; web-share"></iframe>';
   const frame=dialog.querySelector('iframe');
   const current=()=>active?.dialog===dialog&&authorized();
   function close(){
    if(active?.dialog!==dialog)return;
    active=null;frame.removeEventListener('load',loaded);
    frame.src='about:blank';dialog.close();dialog.remove();
    if(!wasGaming)document.body.classList.remove('gaming');
    if(previous?.isConnected)previous.focus({preventScroll:true});
   }
   function loaded(){if(active?.dialog===dialog&&!authorized())close();}
   active={dialog,owner,current,close};
   frame.addEventListener('load',loaded);
   dialog.querySelector('header button').addEventListener('click',()=>close());
   dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
   document.body.append(dialog);document.body.classList.add('gaming');
   dialog.showModal();dialog.querySelector('.agit-home-link').focus({preventScroll:true});
  },
  close(){active?.close();}
 };
})();
