import '../../shared/location/location.js?v=20261214-reconnect1';

// The home screen manages its own preference only. A feature owns each fix.
export function bindAgitLocationChoice(db,{surface=window,service=globalThis.OjjudaLocation}={}) {
  let account='', junior=false, authRevision=0, disposed=false, saving=false, unsubscribe=()=>{};
  function sessionChanged(session) {
    if(disposed)return;
    const user=session?.user;
    const next=user&&!user.is_anonymous?user.id:'';
    const restricted=user?.app_metadata?.park_guardian_account===true||user?.role==='park_junior'
      ||user?.app_metadata?.agit_guardian_account===true||user?.role==='agit_junior';
    if(next===account&&restricted===junior)return;
    unsubscribe(); unsubscribe=()=>{};
    if(account)service.forget(account);
    account=next; junior=restricted;
    if(!account||junior)return;
    const owner=account;
    unsubscribe=service.subscribe(owner,paintChoice);
    Promise.resolve().then(()=>service.preference(db,owner,{refresh:true})).then(choice=>{
      if(!disposed&&owner===account&&!saving)paintChoice(choice);
    }).catch(()=>{});
  }
  function paintChoice(choice) {
    const button=surface.document.querySelector?.('[data-agit-gps]');
    if(!button||button.dataset.agitGps!==account)return;
    button.setAttribute('aria-checked',String(choice.enabled));
  }
  async function toggle(event) {
    const button=event.target.closest?.('[data-agit-gps]');
    if(!button||!account||button.dataset.agitGps!==account||junior||saving)return;
    const owner=account,next=button.getAttribute('aria-checked')!=='true';
    saving=button.disabled=true;
    try{
      const choice=await service.preference(db,owner,{refresh:true});
      if(owner!==account||disposed||!button.isConnected)return;
      const updated=choice.enabled===next?choice:await service.setPreference(db,owner,next,choice.version);
      if(owner===account)paintChoice(updated);
    }catch{
      if(owner===account)surface.alert?.('오쭈다 라운지 위치 설정을 저장하지 못했어요. 다시 시도해 주세요.');
    }finally{button.disabled=false;saving=false;}
  }
  surface.document.addEventListener('click',toggle);
  const {data:{subscription}}=db.auth.onAuthStateChange((_event,session)=>{
    const revision=++authRevision;
    setTimeout(()=>{if(revision===authRevision)sessionChanged(session);},0);
  });
  function dispose() {
    if(disposed)return;
    disposed=true;unsubscribe();subscription.unsubscribe();
    if(account)service.forget(account);
    surface.document.removeEventListener('click',toggle);
    surface.removeEventListener('pagehide',onHide);
  }
  function onHide(event){if(!event.persisted)dispose();}
  surface.addEventListener('pagehide',onHide);
  const revision=authRevision;
  db.auth.getSession().then(({data,error})=>{
    if(!disposed&&!error&&authRevision===revision)sessionChanged(data.session);
  }).catch(()=>{});
  return dispose;
}

if(typeof window!=='undefined'&&window.top===window){
  const start=()=>{if(window.OjjudaGetClient)void window.OjjudaGetClient().then(db=>bindAgitLocationChoice(db)).catch(()=>{});};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
}
