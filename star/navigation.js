import {leaveFilm,updateMusicButtons} from './guitar-music.js';

const base=new URL('./',import.meta.url);
const screens=new Map();
let activeRoute;
let lastScreen;

function routeFor(url){
  if(url.origin!==base.origin || !url.pathname.startsWith(base.pathname))return null;
  const path=url.pathname.slice(base.pathname.length);
  if(path===''||path==='index.html')return 'map';
  if(path==='stories'||path==='stories.html')return 'stories';
  return null;
}

// Keep both entry URLs usable directly. Fetch the other screen only on its first visit.
async function mountScreen(name){
  const id=name+'-screen',mounted=document.getElementById(id);
  if(mounted)return mounted;
  if(!screens.has(name)){
    const pending=(async()=>{
      const response=await fetch(new URL(name==='map'?'./':'stories.html',base),{cache:'no-cache'});
      if(!response.ok)throw Error('Screen unavailable');
      const html=new DOMParser().parseFromString(await response.text(),'text/html');
      const element=html.getElementById(id);
      if(!element)throw Error('Screen unavailable');
      const screen=document.importNode(element,true);
      screen.hidden=true;
      document.body.append(screen);
      return screen;
    })();
    screens.set(name,pending);
    pending.catch(()=>screens.delete(name));
  }
  return screens.get(name);
}

async function display(url,initial=false){
  const name=routeFor(url);
  if(!name)return;
  activeRoute?.abort();
  const controller=new AbortController();
  const {signal}=controller;
  activeRoute=controller;
  const scrollY=history.state?.skyScroll||0;
  leaveFilm();
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  try{
    const screen=await mountScreen(name);
    if(signal.aborted)return;
    document.getElementById('navigation-error')?.remove();
    for(const other of ['map','stories']){
      const element=document.getElementById(other+'-screen');
      if(element)element.hidden=other!==name;
      document.querySelector('[data-skin="'+other+'"]').media=other===name?'all':'not all';
    }
    document.querySelector('[data-skin="depth"]').media='not all';
    document.querySelector('meta[name="theme-color"]').content=name==='map'?'#0a0e16':'#0a111b';
    updateMusicButtons();
    if(name==='map'){
      document.getElementById('page')?.replaceChildren();
      document.title='오쭈다 별보기';
      const status=document.getElementById('skyLoad'),message=document.getElementById('skyLoadMessage'),retry=document.getElementById('skyLoadRetry');
      // Older cached entry documents use the general navigation error button.
      const canReport=status&&message&&retry;
      function showFailure(text){
        if(signal.aborted||!canReport)return;
        status.hidden=false;
        message.textContent=text;
        retry.hidden=false;
      }
      if(canReport){
        retry.onclick=()=>location.reload();
        retry.hidden=true;
        message.textContent='하늘 지도를 불러오는 중이에요.';
      }
      const timeout=setTimeout(()=>{
        if(status&&!status.hidden)showFailure('연결이 지연되고 있어요.');
      },15000);
      try{
        const [{showMap}]=await Promise.all([import('./app.js?v=20261218-map2'),import('./share.js')]);
        if(!signal.aborted){
          await showMap(url.searchParams,signal);
          if(!signal.aborted&&status)status.hidden=true;
        }
      }catch(error){
        if(!canReport)throw error;
        showFailure('하늘 지도를 불러오지 못했어요.');
        return;
      }finally{clearTimeout(timeout);}
    }else{
      const {showStories}=await import('./story-hub.js?v=20261218-map2');
      if(!signal.aborted)await showStories(url,signal);
    }
    if(signal.aborted)return;
    if(!initial){
      const focus=screen.querySelector(name==='map'?'#chart':'main');
      if(name==='stories'&&focus)focus.tabIndex=-1;
      focus?.focus({preventScroll:true});
      window.scrollTo(0,scrollY);
    }
    lastScreen=name;
  }catch(error){
    if(signal.aborted)return;
    console.error(error);
    const retry=document.getElementById('navigation-error')||document.createElement('button');
    retry.id='navigation-error';
    retry.textContent='화면을 다시 불러오기';
    // A failed ES module stays failed in this document's module map.
    retry.onclick=()=>location.reload();
    document.body.append(retry);
  }
}

document.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
  const link=event.target.closest?.('a[href]');
  if(!link||(link.target&&link.target!=='_self')||link.hasAttribute('download'))return;
  const url=new URL(link.href);
  const name=routeFor(url);
  if(!name)return;
  event.preventDefault();
  if(name===lastScreen && url.href===location.href){window.scrollTo(0,0);return;}
  history.replaceState({...history.state,skyScroll:window.scrollY},'');
  history.pushState(null,'',url);
  display(url);
});
history.scrollRestoration='manual';
window.addEventListener('popstate',()=>display(new URL(location.href)));
display(new URL(location.href),true);
