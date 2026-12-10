import {bindSkyLocation} from './sky-location.js?v=20261210-star-access1';

function guidance(){
 const ua=navigator.userAgent;
 if(/Android/i.test(ua)){
  const installed=matchMedia('(display-mode: standalone)').matches||document.referrer.startsWith('android-app://');
  const site='Chrome에서 ojjuda.kr을 열고 주소창 왼쪽의 사이트 정보 → 권한 → 위치에서 허용해 주세요.';
  if(installed)return '별보기 아이콘을 길게 누르고 사이트 설정(Site settings) → 위치 → 허용을 선택해 주세요. 바로가기가 없으면 '+site;
  if(/SamsungBrowser/i.test(ua))return '삼성 인터넷에서 주소창의 사이트 정보 → 권한에서 위치를 허용해 주세요.';
  return site;
 }
 if(/iPhone|iPad|iPod/i.test(ua)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  return 'Safari에서 페이지 메뉴 → 웹사이트 설정 → 위치를 ‘허용’으로 바꿔 주세요.';
 return '주소창 왼쪽의 사이트 정보에서 ojjuda.kr의 위치 권한을 허용해 주세요.';
}

// The browser draws and handles the real permission control. Never simulate a
// click or reuse its position. After approval the Star driver takes a fresh fix.
export function bindLocationButton({signal,button,change,busy,error}){
 const supported='HTMLGeolocationElement' in window;
 const wide=matchMedia('(min-width: 460px)');
 let state,inline,panel,retry,notice,checking=false,inlineBlocked=false;
 const fits=()=>button.id!=='locate'||wide.matches;
 function removeInline(){
  if(!inline)return;
  inline.remove();inline=null;button.style.removeProperty('display');
 }
 function close(){
  if(panel){panel.close();panel.remove();panel=null;retry=null;notice=null;}
 }
 function control(fallback){
  const geo=document.createElement('geolocation');
  geo.className='sky-location-grant';
  geo.setAttribute('accuracymode','approximate');
  let delay;
  function validate(){
   clearTimeout(delay);
   if(geo.isValid===false)delay=setTimeout(()=>{
    if(!geo.isConnected||geo.isValid||document.hidden)return;
    const box=geo.getBoundingClientRect();
    if(!box.height||box.top<0||box.bottom>innerHeight||(!geo.closest('dialog')&&document.querySelector('dialog[open]')))return;
    fallback();
   },1100);
  }
  geo.addEventListener('validationstatuschange',validate);
  geo.addEventListener('location',()=>{
   if(!geo.isConnected||signal.aborted||document.hidden)return;
   if(geo.error){help(true);return;}
   if(geo.position&&geo.permissionStatus==='granted')request(true);
  });
  setTimeout(validate,100);
  return geo;
 }
 function render(){
  if(signal.aborted||!supported||inlineBlocked||!fits()||state!=='denied'||panel||checking){
   removeInline();return;
  }
  if(inline)return;
  inline=control(()=>{inlineBlocked=true;removeInline();});
  button.style.display='none';button.after(inline);
  const header=button.closest('.sky-head');
  if(header&&header.scrollWidth>header.clientWidth){inlineBlocked=true;removeInline();}
 }
 function help(expanded=false){
  if(signal.aborted)return;
  if(panel){panel.querySelector('details').open=true;return;}
  removeInline();
  const dialog=document.createElement('dialog');panel=dialog;
  dialog.className='sky-access';dialog.setAttribute('aria-labelledby','sky-access-title');
  dialog.innerHTML='<h2 id="sky-access-title">내 위치로 별보기</h2>'+
   '<p role="status"></p><div class="sky-access-actions"></div>'+
   '<details><summary>권한 창이 안 뜨나요?</summary><p></p></details>'+
   '<button type="button" class="sky-access-close">서울 기준으로 보기</button>';
  notice=dialog.querySelector('[role=status]');
  const details=dialog.querySelector('details'),actions=dialog.querySelector('.sky-access-actions');
  details.querySelector('p').textContent=guidance()+' 돌아오면 자동으로 다시 확인해요.';
  retry=document.createElement('button');retry.type='button';retry.textContent='다시 확인';
  retry.onclick=()=>request(true);
  const showSteps=()=>{
   actions.replaceChildren(retry);details.open=true;
   notice.textContent='이 기기에서는 위치 권한이 차단되어 있어요.';
  };
  if(supported&&!expanded){
   notice.textContent='위치를 허용하면 지금 있는 곳의 하늘을 보여드려요.';
   actions.append(control(showSteps));
  }else showSteps();
  dialog.querySelector('.sky-access-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
   if(panel===dialog){close();render();}
  },{once:true});
  document.body.append(dialog);dialog.showModal();
 }
 const request=bindSkyLocation({signal,
  status:next=>{state=next;if(next==='granted')close();render();},
  busy:value=>{checking=value;busy(value);if(retry)retry.disabled=value;render();},
  change:(site,manual)=>{if(site.live){close();removeInline();}change(site,manual);},
  error:reason=>{
   if(reason==='denied'){
    state='denied';help();
    if(notice&&retry?.isConnected)notice.textContent='아직 권한이 꺼져 있어요. 위치를 허용한 뒤 다시 확인해 주세요.';
   }else if(notice)notice.textContent='위치 신호를 받지 못했어요. 잠시 후 다시 확인해 주세요.';
   else error(reason);
  }
 });
 wide.addEventListener?.('change',render,{signal});
 signal.addEventListener('abort',()=>{removeInline();close();},{once:true});
 return ()=>{if(state==='denied')help();else request(true);};
}
