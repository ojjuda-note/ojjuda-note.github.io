// Keep the account, wallet, overlays, activity history and navigation in Agit.
(() => {
  'use strict';
  let frame,owner,stopSwipe,controller;
  function clear(){
    controller?.abort();controller=null;
    stopSwipe?.();stopSwipe=null;
    frame?.remove();frame=null;owner=null;
    document.documentElement.classList.remove('world-together-open');
  }
  function sync(tab,account,navigation){
    if(tab!=='together'||owner!==account)clear();
    if(tab!=='together'||frame)return;
    owner=account;
    const element=document.createElement('iframe');
    frame=element;
    element.id='world-together-tab';
    element.title='나들이 · 맛집, 축제, 데이트 지도';
    element.setAttribute('allow',"geolocation 'self'");
    element.dataset.worldSwipeSurface='';
    const url=new URL('/doori/',location.href);
    url.searchParams.set('agit_tab','1');
    const kind=new URL(location.href).searchParams.get('kind');
    if(['food','event','date'].includes(kind))url.searchParams.set('kind',kind);
    let attached;
    function attach(){
      if(frame!==element)return;
      const doc=element.contentDocument;
      if(!doc||doc===attached)return;
      attached=doc;
      stopSwipe?.();
      stopSwipe=navigation?.attachDocument(doc,()=>frame===element&&element.isConnected);
    }
    function syncTheme(){
      if(frame===element)element.contentWindow?.OjjudaThemes?.setWeather(window.OjjudaThemes?.getWeather?.());
    }
    controller=new AbortController();
    window.addEventListener('ojjuda:themechange',syncTheme,{signal:controller.signal});
    element.addEventListener('agit-map-ready',attach,{signal:controller.signal});
    element.onload=()=>{if(frame===element){attach();syncTheme();}};
    element.src=url.pathname+url.search;
    document.documentElement.classList.add('world-together-open');
    document.getElementById('app').after(element);
  }
  window.OjjudaTogetherTab=Object.freeze({sync,clear});
})();
