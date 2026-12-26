import {bindSkyLocation} from './sky-location.js?v=20261226-evening3';

// Only show guidance if the device itself rejects a direct request.
function guidance(){
 const ua=navigator.userAgent;
 if(/Android/i.test(ua)){
  if(matchMedia('(display-mode: standalone)').matches||document.referrer.startsWith('android-app://'))
   return '오쭈다 별밤 아이콘을 길게 누른 뒤 사이트 설정 → 위치 → 허용을 선택해 주세요.';
  if(/SamsungBrowser/i.test(ua))return '삼성 인터넷 주소창의 사이트 정보 → 권한에서 위치를 허용해 주세요.';
  return 'Chrome 주소창 왼쪽의 사이트 정보 → 권한 → 위치에서 허용해 주세요.';
 }
 if(/iPhone|iPad|iPod/i.test(ua)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  return 'Safari 페이지 메뉴 → 웹사이트 설정 → 위치에서 허용해 주세요.';
 return '주소창 왼쪽의 사이트 정보에서 위치를 허용해 주세요.';
}

const GPS_PREF_KEY='ojjuda.star.gps';
function isGpsEnabled(){
 try{return localStorage.getItem(GPS_PREF_KEY)!=='off';}catch{return true;}
}
function setGpsEnabled(on){
 try{if(on)localStorage.removeItem(GPS_PREF_KEY);else localStorage.setItem(GPS_PREF_KEY,'off');}catch{}
}

export function bindLocationSwitch({signal,input,change,busy=()=>{},error=()=>{},settled=()=>{}}){
 let panel,enabled=isGpsEnabled();
 // The GPS switch is the sole permission entry; discard any legacy inline grant.
 document.querySelectorAll("geolocation.sky-location-grant").forEach(node=>node.remove());
 if(input)input.checked=false;
 function close(){
  if(!panel)return;
  const old=panel;panel=null;
  old.close();old.remove();
 }
 function help(){
  if(signal.aborted||panel)return;
  const dialog=document.createElement('dialog');panel=dialog;
  dialog.className='sky-access';dialog.setAttribute('aria-labelledby','sky-access-title');
  dialog.innerHTML='<h2 id="sky-access-title">기기에서 위치가 차단됐어요</h2><p></p><button type="button">닫기</button>';
  dialog.querySelector('p').textContent=guidance()+' 돌아오면 자동으로 적용돼요.';
  dialog.querySelector('button').onclick=close;
  dialog.addEventListener('close',()=>{if(panel===dialog)close();},{once:true});
  document.body.append(dialog);dialog.showModal();
 }
 const request=bindSkyLocation({signal,enabled:()=>enabled,settled,
  status:next=>{if(next==='granted')close();},
  busy:value=>{if(input)input.disabled=value;busy(value);},
  change:(site,manual)=>{if(input)input.checked=!!site.live;if(site.live)close();change(site,manual);},
  error:reason=>{
   if(input)input.checked=false;
   if(reason!=='denied'){error(reason);return;}
   if(enabled)help();
  }
 });
 if(input){
  input.addEventListener('change',()=>{
   enabled=Boolean(input.checked);
   setGpsEnabled(enabled);
   if(enabled){input.checked=false;request(true);}
   else{close();request.reset();}
  },{signal});
 }
 signal.addEventListener('abort',close,{once:true});
 return request;
}

export function bindLocationButton({signal,button,change,busy,error}){
 let state,inline,panel,validationTimer,checking=false,unavailable=false;
 function removeInline(){
  clearTimeout(validationTimer);
  if(!inline)return;
  inline.remove();inline=null;button.style.removeProperty('display');
 }
 function close(){
  if(!panel)return;
  const old=panel;panel=null;
  old.close();old.remove();
 }
 function help(){
  if(signal.aborted||panel)return;
  const dialog=document.createElement('dialog');panel=dialog;
  dialog.className='sky-access';dialog.setAttribute('aria-labelledby','sky-access-title');
  dialog.innerHTML='<h2 id="sky-access-title">기기에서 위치가 차단됐어요</h2><p></p><button type="button">대전 기준으로 보기</button>';
  dialog.querySelector('p').textContent=guidance()+' 돌아오면 자동으로 적용돼요.';
  dialog.querySelector('button').onclick=close;
  dialog.addEventListener('close',()=>{if(panel===dialog)close();},{once:true});
  document.body.append(dialog);dialog.showModal();
 }
 // The browser's own control can request access even after a previous denial.
 // It must be directly visible and tapped by the user, including on narrow screens.
 function render(){
  if(signal.aborted||checking||unavailable||!('HTMLGeolocationElement' in window)||
     (state!=='denied'&&state!=='prompt')){
   removeInline();return;
  }
  if(inline)return;
  const geo=document.createElement('geolocation');inline=geo;
  geo.className='sky-location-grant';
  geo.setAttribute('accuracymode','approximate');
  function validate(){
   clearTimeout(validationTimer);
   if(geo.isValid===false)validationTimer=setTimeout(()=>{
    if(inline!==geo||!geo.isConnected||geo.isValid||document.hidden||document.querySelector('dialog[open]'))return;
    const box=geo.getBoundingClientRect();
    if(!box.height||box.top<0||box.bottom>innerHeight)return;
    unavailable=true;removeInline();
   },1100);
  }
  geo.addEventListener('validationstatuschange',validate);
  geo.addEventListener('location',()=>{
   if(inline!==geo||signal.aborted||document.hidden)return;
   if(geo.error){
    if(geo.error.code===1&&geo.permissionStatus==='granted')help();
    else if(geo.error.code!==1)error('unavailable');
    return;
   }
   // The normal permission listener already starts a fresh fix in most browsers.
   if(geo.position&&geo.permissionStatus==='granted')request(true);
  });
  button.style.display='none';button.after(geo);
  validate();
 }
 const request=bindSkyLocation({signal,
  status:next=>{state=next;if(next==='granted')close();render();},
  busy:value=>{checking=value;busy(value);render();},
  change:(site,manual)=>{if(site.live){close();removeInline();}change(site,manual);},
  error:reason=>{
   if(reason!=='denied'){error(reason);return;}
   const deviceBlocked=state==='granted';
   state='denied';render();
   if(!inline||deviceBlocked)help();
  }
 });
 signal.addEventListener('abort',()=>{removeInline();close();},{once:true});
 return ()=>request(true);
}
