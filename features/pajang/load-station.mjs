import {call,client,sameMember,showGate} from './member.mjs?v=20261220-signup2';

// Each protected read uses the current member token. No member data is stored between pages.
export async function prepareProgram(db,ready){
  // First-time participants only need private assets when they enter the station.
  if(ready)await ready;
  const {data:manifest,error}=await db.functions.invoke('pajang-assets');
  if(error||!manifest?.files?.['station.js'])throw Error('missing_program');
  const bucket=db.storage.from(manifest.bucket),hash=manifest.files['station.js'];
  const {data,error:downloadError}=await bucket.download([hash,'station.js'].join('/'));
  if(downloadError||!data)throw Error('missing_program');
  return {bucket,files:manifest.files,bytes:await verifiedBytes(data,hash)};
}

async function verifiedBytes(data,hash){
  const bytes=await data.arrayBuffer();
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  if(fingerprint!==hash)throw Error('release_unavailable');
  return bytes;
}

// Large member-only styles can download in parallel with Auth and the private
// program. Never reveal React content until both sheets have actually loaded.
async function waitForStationStyles(){
  await Promise.all([...document.querySelectorAll('link[data-pajang-station-style]')].map(link=>{
    if(link.dataset.pajangStyleError==='true')return Promise.reject(Error('missing_style'));
    if(link.sheet){link.media='all';return Promise.resolve();}
    return new Promise((resolve,reject)=>{
      // A stalled stylesheet can otherwise leave the member behind the gate
      // indefinitely, even after the program and member data are ready.
      const finish=error=>{
        clearTimeout(timer);
        link.removeEventListener('load',loaded);
        link.removeEventListener('error',failed);
        if(error)reject(error);
        else{link.media='all';resolve();}
      };
      const loaded=()=>finish();
      const failed=()=>finish(Error('missing_style'));
      const timer=setTimeout(failed,20000);
      link.addEventListener('load',loaded,{once:true});
      link.addEventListener('error',failed,{once:true});
    });
  }));
}

export async function mountStation(beforeMount,savedStation,prepared){
  const urls=new Set();
  let closed=false;
  function dispose(){
    closed=true;
    for(const url of urls)URL.revokeObjectURL(url);
    urls.clear();
  }
  async function download(bucket,name,hash){
    const {data,error}=await bucket.download(hash+'/'+name);
    if(error)throw error;
    const bytes=await verifiedBytes(data,hash);
    if(closed)throw Error('release_unavailable');
    const url=URL.createObjectURL(new Blob([bytes],{type:name==='station.js'?'text/javascript':'image/webp'}));
    urls.add(url);
    return url;
  }
  try{
    const db=await client();
    const stationRequest=Promise.resolve(savedStation??call('state')).then(async station=>{
      if(closed||!station?.authenticated||!station.me||!await sameMember(db)||closed)throw Error('signed_out');
      return station;
    });
    const [release,station]=await Promise.all([prepared??prepareProgram(db),stationRequest]);
    if(!station?.authenticated||!await sameMember(db))throw Error('signed_out');
    const script=URL.createObjectURL(new Blob([release.bytes],{type:'text/javascript'}));
    urls.add(script);
    if (beforeMount) await beforeMount();
    if(!await sameMember(db))throw Error('signed_out');
    window.pajangArt={};
    const pending=new Map();
    window.pajangLoadArt=key=>{
      const name=key+'.webp',hash=release.files[name];
      if(closed||!hash)return Promise.resolve();
      if(window.pajangArt[key])return Promise.resolve(window.pajangArt[key]);
      if(!pending.has(key)){
        const load=download(release.bucket,name,hash).then(url=>{
          window.pajangArt[key]=url;
          return url;
        }).catch(()=>undefined).finally(()=>pending.delete(key));
        pending.set(key,load);
      }
      return pending.get(key);
    };
    window.pajangState=station;
    await import(script);
    await waitForStationStyles();
    await new Promise(resolve => requestAnimationFrame(resolve));
    if(!await sameMember(db))throw Error('signed_out');
    const welcome=document.getElementById('welcome');
    if(welcome)welcome.hidden=true;
    document.getElementById('gate').hidden=true;
    const root=document.getElementById('station');
    root.hidden=false;
    requestAnimationFrame(()=>{
      const answers=location.hash==='#answers' ? document.getElementById('answers') : null;
      if(answers)answers.scrollIntoView({block:'start'});
      if(welcome){
        const heading=answers?.querySelector('h2') || root.querySelector('main h1');
        if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
      }
    });
    window.addEventListener('pagehide',event=>{if(!event.persisted)dispose();},{once:true});

  }catch{
    closed=true;dispose();
    showGate('오쭈다 소개팅 메인을 불러오지 못했어요. 저장한 답변은 그대로예요.',false,{retry:true});
    const retry=document.createElement('button');retry.textContent='다시 열기';retry.onclick=()=>location.reload();
    document.getElementById('gate').append(' ',retry);
  }
}
