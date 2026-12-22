// Tapping the current public home should not add another copy to Back.
document.querySelector('a.ojjuda-service-home[href="/pajang/"]')?.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (!/^\/(?:features\/)?pajang\/(?:index\.html)?$/.test(location.pathname) || location.hash) return;
  if ([...new URLSearchParams(location.search).keys()].some(key => key !== 'play_store')) return;
  event.preventDefault();
  if (location.pathname !== '/pajang/') history.replaceState(history.state, '', '/pajang/' + location.search);
  window.scrollTo(0, 0);
});

// Keep notifications and charging out of the member entry's critical module
// graph. A first tap still loads them immediately and replays that one tap.
let toolbarLoad=null, toolbarReady=false, earlyControl=null;
function prepareToolbar(){
  if(toolbarLoad)return toolbarLoad;
  toolbarLoad=import('./account-toolbar.mjs?v=20261222-interact1')
    .then(({installPajangToolbar})=>{
      installPajangToolbar();
      toolbarReady=true;
      document.removeEventListener('click',onEarlyToolbarClick,true);
      const pending=earlyControl;earlyControl=null;
      // The visitor may have switched tabs, accounts or left while loading.
      // Only replay a tap for the same visible route and an unlocked form.
      if(pending?.node.isConnected && pending.href===location.href &&
         !document.hidden && window.OjjudaPajangHistory?.canLeave?.()!==false){
        pending.node.click();
      }
    }).catch(()=>{toolbarLoad=null;earlyControl=null;});
  return toolbarLoad;
}
function onEarlyToolbarClick(event){
  if(toolbarReady)return;
  const control=event.target.closest?.('[data-ju-charge-open],[data-notifications-open]');
  if(!control)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if(window.OjjudaPajangHistory?.canLeave?.()===false)return;
  earlyControl={node:control,href:location.href};
  void prepareToolbar();
}
document.addEventListener('click',onEarlyToolbarClick,true);
window.addEventListener('pagehide',()=>{earlyControl=null;});
document.addEventListener('visibilitychange',()=>{if(document.hidden)earlyControl=null;});
// The first entry frame is paintable before the shared wallet/inbox scripts run.
if(typeof requestAnimationFrame==='function'){
  requestAnimationFrame(()=>setTimeout(()=>void prepareToolbar(),0));
}else{
  setTimeout(()=>void prepareToolbar(),0);
}
// Optional measurement never delays or blocks the member app and its toolbar.
void import('./usage.mjs?v=20261220-signup2')
  .then(({installPajangUsage})=>installPajangUsage()).catch(()=>{});

// The Agit host restores focus and scroll when it dismisses its entry dialog.
if(window.parent!==window && new URLSearchParams(location.search).get('embed')==='1'){
  let agitHost=false;
  try{agitHost=window.parent.location.origin===location.origin &&
    ['/world.html','/agit/app.html'].includes(window.parent.location.pathname) &&
    window.frameElement?.closest('dialog.agit-pajang-dialog[open]');}catch{}
  if(agitHost){
    const host=window.parent.document;
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&!document.querySelector('dialog[open]')){event.preventDefault();window.parent.postMessage('pajang:close',location.origin);}
    });
    if(!host.getElementById('pajang-dialog-surface')){
      const link=host.createElement('link');
      link.id='pajang-dialog-surface';
      link.rel='stylesheet';
      link.href=new URL('./dialog-surface.css?v=20261119-auto-theme1',import.meta.url).href;
      host.head.append(link);
    }
  }
}
