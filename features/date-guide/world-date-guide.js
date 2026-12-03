/* Keep public date browsing in the same full-screen shell as the other directories. */
(() => {
  'use strict';
  let active=null;
  window.OjjudaDateGuideShell={
    open({owner=null,authorized=()=>true}={}) {
      const allowed=()=>{try{return authorized()===true;}catch{return false;}};
      if(!allowed())return false;
      if(active) {
        if(active.owner===owner&&active.current()){active.dialog.focus();return true;}
        active.close();
      }
      const previous=document.activeElement,wasGaming=document.body.classList.contains('gaming');
      const dialog=document.createElement('dialog');
      if(typeof dialog.showModal!=='function')return false;
      dialog.className='tour-game-dialog date-guide-dialog';
      dialog.setAttribute('aria-label','오쭈다 데이트 · 일상');
      dialog.innerHTML='<header class="date-guide-header"><a class="agit-home-link" href="/world.html" aria-label="오쭈다 아지트 홈으로 이동"><img src="/favicon.svg?v=20261022-agit-logo2" alt="" width="24" height="24"><span>오쭈다 <strong>아지트</strong></span></a><span>데이트 <small>일상</small></span><button type="button" aria-label="아지트로 돌아가기">← 아지트</button></header><iframe title="오쭈다 데이트 · 카페와 산책, 드라이브, 이색 체험" src="/date/?embedded=1&v=20261203-date-guide-nearby1" allow="geolocation; clipboard-write; web-share"></iframe>';
      const frame=dialog.querySelector('iframe');
      const current=()=>active?.dialog===dialog&&allowed();
      function close() {
        if(active?.dialog!==dialog)return true;
        active=null;
        frame.removeEventListener('load',loaded);
        frame.src='about:blank';
        if(dialog.open)dialog.close();
        dialog.remove();
        if(!wasGaming)document.body.classList.remove('gaming');
        if(previous?.isConnected)previous.focus({preventScroll:true});
        return true;
      }
      function loaded(){if(active?.dialog===dialog&&!allowed())close();}
      active={dialog,owner,current,close};
      frame.addEventListener('load',loaded);
      dialog.querySelector('header button').addEventListener('click',close);
      dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
      document.body.append(dialog);document.body.classList.add('gaming');
      try{dialog.showModal();dialog.querySelector('.agit-home-link').focus({preventScroll:true});}
      catch{close();return false;}
      return true;
    },
    close(){return active?.close()??true;}
  };
})();
