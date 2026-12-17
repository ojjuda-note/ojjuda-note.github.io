import {today} from './data.mjs?v=20261216-active1';

// A foreground estimate. Discard isolated jolts and require a short, regular cadence.
export function strideDetector(){
  let gravity=0,above=false,lastSample=-1,lastPeak=-1,candidates=0,cadence=0;
  return (xyz,ms)=>{
    if(!xyz||![xyz.x,xyz.y,xyz.z,ms].every(Number.isFinite))return 0;
    const a=Math.hypot(xyz.x,xyz.y,xyz.z);
    const dt=ms-lastSample;
    if(lastSample<0||dt>1100||dt<=0){
      gravity=a;lastSample=ms;above=false;lastPeak=-1;candidates=0;cadence=0;return 0;
    }
    lastSample=ms;
    gravity+=(a-gravity)*(1-Math.exp(-dt/460));
    const change=a-gravity;
    if(change<.45)above=false;
    if(above||change<1.28||change>8.5)return 0;
    above=true;
    const gap=ms-lastPeak;
    if(lastPeak>=0 && gap<280)return 0;
    lastPeak=ms;
    if(candidates===0||gap>1050||(cadence&&Math.abs(gap-cadence)>.42*cadence)){
      candidates=1;cadence=0;return 0;
    }
    cadence=cadence?cadence*.65+gap*.35:gap;
    candidates++;
    return candidates===3?3:candidates>3?1:0;
  };
}
export function motionSession(credit,notify){
  let active=false,detector,timeout,lastDay;
  function stop(){
    active=false;clearTimeout(timeout);
    window.removeEventListener('devicemotion',sample);
  }
  function noData(){
    stop();notify('동작 센서 신호가 없어요. 걸음 수를 직접 입력할 수 있어요.');
  }
  function sample(e){
    if(!active||document.hidden)return;
    const raw=e.accelerationIncludingGravity;
    if(!raw||![raw.x,raw.y,raw.z].every(Number.isFinite))return;
    clearTimeout(timeout);
    const day=today();
    if(day!==lastDay){lastDay=day;detector=strideDetector()}
    const increment=detector(raw,e.timeStamp);
    if(increment)credit(increment,day);
  }
  async function start(ask=true){
    if(active)return true;
    const api=window.DeviceMotionEvent;
    if(!api||!window.isSecureContext){noData();return}
    try{
      if(typeof api.requestPermission==='function'){
        if(!ask)return false;
        if(await api.requestPermission()!=='granted'){notify('동작 센서 권한을 확인해 주세요.');return false;}
      }
      if(document.hidden)return;
      detector=strideDetector();active=true;
      window.addEventListener('devicemotion',sample);
      timeout=setTimeout(noData,7500);
      return true;
    }catch{noData();return false}
  }
  document.addEventListener('visibilitychange',()=>{
    if(!active)return;
    clearTimeout(timeout);detector=strideDetector();
    if(!document.hidden)timeout=setTimeout(noData,7500);
  });
  window.addEventListener('pagehide',stop);
  return {start,stop,get active(){return active}};
}
