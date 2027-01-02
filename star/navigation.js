import {leaveFilm,setSleepMode} from './guitar-music.js?v=20261222-evening3';

const base=new URL('./',import.meta.url);
const screens=new Map();
let activeRoute;
let lastScreen, sleepUI;
const mapRetryKey='ojjuda.star.auto-retry.20261228';

function routeFor(url){
  if(url.origin!==base.origin || !url.pathname.startsWith(base.pathname))return null;
  const path=url.pathname.slice(base.pathname.length);
  if(path===''||path==='index.html')return 'map';
  if(path==='stories'||path==='stories.html')return 'stories';
  if(path==='sleep'||path==='sleep.html')return 'sleep';
  return null;
}

// Keep all entry URLs usable directly. Fetch the other screen only on its first visit.
async function mountScreen(name){
  const id=name+'-screen',mounted=document.getElementById(id);
  if(mounted)return mounted;
  if(!screens.has(name)){
    const pending=(async()=>{
      const response=await fetch(new URL((name==='map'?'./':name+'.html')+'?v=20261222-sleep3',base),{cache:'no-cache'});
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
  if(name==='sleep')setSleepMode(true);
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
    for(const other of ['map','stories','sleep']){
      const element=document.getElementById(other+'-screen');
      if(element)element.hidden=other!==name;
      document.querySelector('[data-skin="'+other+'"]').media=other===name?'all':'not all';
    }
    for(const sheet of document.querySelectorAll('[data-sky]'))sheet.media=name==='sleep'?'not all':'all';
    document.querySelector('[data-skin="depth"]').media='not all';
    document.querySelector('meta[name="theme-color"]').content=name==='sleep'?'#000000':name==='map'?'#0a0e16':'#0a111b';
    if(name!=='sleep')setSleepMode(false);
    if(name==='map'){
      document.getElementById('page')?.replaceChildren();
      document.title='오쭈다 별밤';
      const status=document.getElementById('skyLoad'),message=document.getElementById('skyLoadMessage'),retry=document.getElementById('skyLoadRetry');
      retry.onclick=()=>location.reload();
      status.hidden=false;retry.hidden=true;message.textContent='하늘 지도를 불러오고 있어요.';
      // The first module/catalog fetch can be slow; preserve a visible way out.
      const timeout=setTimeout(()=>{
        if(!signal.aborted&&!status.hidden){
          message.textContent='연결이 지연되고 있어요.';
          retry.hidden=false;
        }
      },15000);
      try{
        const [{showMap}]=await Promise.all([import('./app.js?v=20270102-evening1'),import('./share.js?v=20261222-sleep3')]);
        if(!signal.aborted){
          await showMap(url.searchParams,signal);
          if(!signal.aborted){status.hidden=true;try{sessionStorage.removeItem(mapRetryKey)}catch{}}
        }
      }catch(error){
        if(!signal.aborted){
          status.hidden=false;
          message.textContent='하늘 지도를 불러오지 못했어요.';
          retry.hidden=false;
          try{
            if(!sessionStorage.getItem(mapRetryKey)){
              sessionStorage.setItem(mapRetryKey,'1');
              message.textContent='연결을 다시 시도하고 있어요…';
              setTimeout(()=>{if(!signal.aborted)location.reload();},1200);
            }
          }catch{}
        }
        console.error(error);
        return;
      }finally{clearTimeout(timeout);}
    }else if(name==='sleep'){
      document.title='오쭈다 별밤';
      const {mountSleep}=await import('../sleep/app.mjs?v=19');
      if(signal.aborted)return;
      sleepUI ??= mountSleep(screen,{beforePlay:()=>setSleepMode(true)});
      sleepUI.resume();
      signal.addEventListener('abort',()=>sleepUI.suspend(),{once:true});
    }else{
      const {showStories}=await import('./story-hub.js?v=20261226-evening3');
      if(!signal.aborted)await showStories(url,signal);
    }
    if(signal.aborted)return;
    if(!initial){
      const focus=screen.querySelector(name==='map'?'#chart':'main');
      if(name!=='map'&&focus)focus.tabIndex=-1;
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
  if(name===lastScreen && url.href===location.href){
    if(name==='sleep')document.getElementById('sleep-screen').scrollTop=0;
    else window.scrollTo(0,0);
    return;
  }
  history.replaceState({...history.state,skyScroll:window.scrollY},'');
  history.pushState(null,'',url);
  display(url);
});
history.scrollRestoration='manual';
window.addEventListener('popstate',()=>display(new URL(location.href)));
display(new URL(location.href),true);
