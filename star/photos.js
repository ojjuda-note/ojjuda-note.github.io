// Sky survey exposures use ICRS coordinates. Moving planets use their own dated mission photographs.
import {drawLocator,equatorialText} from './sky-location.js?v=20261210-star-access1';

export function surveyUrls(t,field){
 const angle=n=>n.toFixed(5);
  const cds=new URL('https://alasky.cds.unistra.fr/hips-image-services/hips2fits');
  cds.search=new URLSearchParams({hips:'CDS/P/DSS2/color',width:'720',height:'540',fov:String(field),projection:'TAN',coordsys:'icrs',ra:angle(t.ra),dec:angle(t.dec),format:'jpg'});
  const nasa=new URL('https://skyview.gsfc.nasa.gov/current/cgi/runquery.pl');
  nasa.search=new URLSearchParams({Position:angle(t.ra)+','+angle(t.dec),Coordinates:'J2000',Survey:'DSS2 Red',Pixels:'720,540',Size:field+','+field*.75,Return:'JPEG'});
  return [{url:cds.href,source:'DSS2 · STScI/NASA · CDS'},{url:nasa.href,source:'DSS2 Red · NASA SkyView'}];
 }

export function photoViewer(targetFor,positionFor,locateOnMap){
 const dialog=document.getElementById('photo'),picture=document.getElementById('observation');
 const status=document.getElementById('photoStatus'),mode=document.getElementById('photoMode'),source=document.getElementById('photoCredit');
 let version=0,target,closeUp=false;
 const marker=document.getElementById('photoCenter');
 let locationTimer;
 function updateLocation(){
  const p=positionFor(target);
  document.getElementById('photoRegion').textContent=p.con+' · '+p.state;
  document.getElementById('photoBearing').textContent=p.site+' · '+p.bearing;
  document.getElementById('photoCoords').textContent=equatorialText(p.ra,p.dec);
  drawLocator(document.getElementById('photoLocator'),p);
 }
 function render(){
  const ticket=++version,t=target,fixedImage=t.planet||t.archive,field=fixedImage?null:(closeUp?t.fov/4:t.fov);
  const candidates=fixedImage?[]:surveyUrls(t,field);
  if(!closeUp&&t.file)candidates.unshift({url:t.file,source:t.archive?t.credit:t.source});
  let at=0;
  picture.hidden=true;marker.hidden=true;status.hidden=false;status.textContent='사진을 불러오는 중…';source.textContent='';
  mode.hidden=Boolean(fixedImage);mode.textContent=closeUp?'넓게 보기':'더 가까이';mode.setAttribute('aria-pressed',String(closeUp));
  document.getElementById('photoTitle').textContent=t.name;
  document.getElementById('photoArea').textContent=fixedImage?'':'시야 '+Number(field.toFixed(2))+'°';
  document.getElementById('photoEpoch').textContent=t.archive?t.observed:(t.planet?t.observed+' 촬영':'과거 관측 사진');
  function next(){
   if(ticket!==version)return;
   if(at>=candidates.length){status.textContent='사진을 불러오지 못했어요.';document.getElementById('retryPhoto').hidden=false;return;}
   const item=candidates[at++],loader=new Image();let finished=false;
   const finish=ok=>{
    if(finished)return;finished=true;clearTimeout(timer);
    if(ticket!==version)return;
    if(!ok){next();return;}
    picture.src=item.url;picture.alt=t.name+' 관측 사진';picture.hidden=false;marker.hidden=Boolean(fixedImage);status.hidden=true;source.textContent=item.source;
   };
   const timer=setTimeout(()=>finish(false),16000);
   loader.onload=()=>finish(loader.naturalWidth>=100);loader.onerror=()=>finish(false);loader.src=item.url;
  }
  document.getElementById('retryPhoto').hidden=true;next();
 }
 const open=()=>{const t=targetFor();if(!t)return;target=t;closeUp=false;dialog.showModal();updateLocation();locationTimer=setInterval(updateLocation,20000);render();};
 document.getElementById('photoButton').onclick=open;document.getElementById('objectPhoto').onclick=open;
 document.getElementById('closePhoto').onclick=()=>dialog.close();
 document.getElementById('photoLocate').onclick=()=>{dialog.close();locateOnMap(target);};
 dialog.addEventListener('close',()=>{clearInterval(locationTimer);version++;picture.removeAttribute('src');});
 mode.onclick=()=>{closeUp=!closeUp;render();};document.getElementById('retryPhoto').onclick=render;
 return ()=>{if(dialog.open&&target)updateLocation();};
}
