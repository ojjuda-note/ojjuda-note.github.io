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
  // The Android 1.1.10 Activity only permits /doori/ at top level.
  // Mount the same Agit document inside that Activity so GPS is handled by
  // its own WebChromeClient while the visible page owns all five tabs.
  if(query.get('agit_embedded')==='1'&&/; wv\)/.test(navigator.userAgent)){
    const shell=new URL('/agit/app.html?play_store=1&tab=together',location.href);
    const category=query.get('kind');
    if(['food','event','date'].includes(category))shell.searchParams.set('kind',category);
    const host=document.createElement('iframe');
    host.id='agit-android-shell';
    host.title='오쭈다 아지트';
    host.setAttribute('allow',"geolocation 'self'");
    host.style.cssText='display:block;border:none;width:100%;height:100%;position:fixed;inset:0;background:white;';
    host.src=shell.pathname+shell.search;
    const style=document.createElement('style');
    style.textContent='html.agit-android-host body{margin:0;padding:0;overflow:hidden}.agit-android-host body>main{display:none}';
    document.head.append(style);
    document.addEventListener('DOMContentLoaded',()=>document.body.replaceChildren(host),{once:true});
    document.documentElement.classList.add('agit-android-host');
    return;
  }
  const target=new URL('/world.html?tab=together',location.href);
  const kind=query.get('kind');
  if(['food','event','date'].includes(kind))target.searchParams.set('kind',kind);
  if(query.get('play_store')==='1')target.searchParams.set('play_store','1');
  location.replace(target.href);
})();
