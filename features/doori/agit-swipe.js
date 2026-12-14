// In Agit the parent owns the menu, tab history and swipes. A standalone
// Android map Activity must stay on /doori/ to retain native location.
(() => {
  'use strict';
  const query=new URLSearchParams(location.search);
  if(window!==window.top){
    if(query.get('agit_tab')==='1'&&window.frameElement?.id==='world-together-tab'){
      document.documentElement.classList.add('agit-map-panel');
      window.frameElement.dispatchEvent(new Event('agit-map-ready'));
    }
    return;
  }
  if(query.get('agit_embedded')==='1'&&/; wv\)/.test(navigator.userAgent))return;
  const target=new URL('/world.html?tab=together',location.href);
  const kind=query.get('kind');
  if(['food','event','date'].includes(kind))target.searchParams.set('kind',kind);
  if(query.get('play_store')==='1')target.searchParams.set('play_store','1');
  location.replace(target.href);
})();
