export const stationSwipeOrder=Object.freeze(['today','harmony','inbox','profile']);
export const stationSwipeThreshold=64;
const intentDistance=12,axisRatio=1.4;
const fields='input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="slider"],[role="textbox"],audio,video,canvas,[draggable="true"]';
const controls=fields+',button,label,a,[role="button"]';
const innerTracks='.today-pager,.pager-tabs,[data-main-swipe="off"]';

// Only a completed, deliberate horizontal gesture changes a destination.
// Touch events retain native vertical scrolling and the deck's own horizontal
// scrolling; no restrictive touch-action is put on their common ancestor.
export function attachStationSwipe(root,{getTab,onNavigate,isBlocked=()=>false}){
  const doc=root.ownerDocument,win=doc.defaultView;
  let gesture=null,suppressClickUntil=0;
  function selected(){const selection=win.getSelection?.();return Boolean(selection&&!selection.isCollapsed);}
  function blocked(){
    return isBlocked()||selected()||Array.from(doc.querySelectorAll('dialog[open],[aria-modal="true"]:not(dialog)'))
      .some(node=>!node.closest('[hidden],[aria-hidden="true"]'));
  }
  function reset(){
    const previous=gesture;gesture=null;
    if(previous?.captured){try{root.releasePointerCapture?.(previous.id);}catch{}}
  }
  function start(event,point,source){
    reset();suppressClickUntil=0;
    if(blocked()||!stationSwipeOrder.includes(getTab()))return;
    const target=event.target?.nodeType===1?event.target:event.target?.parentElement;
    if(!target||!root.contains(target)||target.closest('[hidden],[inert],dialog,[role="dialog"]'))return;
    const nav=Boolean(target.closest('.station-nav'));
    // A touch swipe may start on a large answer button; a tap still reaches its
    // normal handler. Editing fields and nested tracks keep their own gesture.
    if(!nav&&(target.closest(innerTracks)||target.closest(source==='touch'?fields:controls)))return;
    if(!Number.isFinite(point.clientX)||!Number.isFinite(point.clientY))return;
    gesture={source,id:point.identifier??point.pointerId??1,x:point.clientX,y:point.clientY,
      tab:getTab(),nav,horizontal:false,captured:false};
  }
  function move(event,point,source){
    const active=gesture;
    if(!active||active.source!==source||(point.identifier??point.pointerId??1)!==active.id)return;
    if(blocked()||getTab()!==active.tab){reset();return;}
    const dx=point.clientX-active.x,dy=point.clientY-active.y;
    if(!active.horizontal){
      if(Math.max(Math.abs(dx),Math.abs(dy))<intentDistance)return;
      if(Math.abs(dx)<Math.abs(dy)*axisRatio){reset();return;}
      active.horizontal=true;
      if(source==='pointer'){
        try{root.setPointerCapture?.(active.id);active.captured=true;}catch{}
      }
    }
    if(event.cancelable)event.preventDefault();
  }
  function finish(event,point,source){
    const active=gesture;
    if(!active||active.source!==source||(point.identifier??point.pointerId??1)!==active.id)return;
    const dx=point.clientX-active.x,dy=point.clientY-active.y;
    const allowed=!blocked()&&getTab()===active.tab;
    reset();
    if(!allowed||!active.horizontal)return;
    // The following browser-generated click must not activate the link/card
    // under the pointer after a drag, including a drag at either end boundary.
    suppressClickUntil=Date.now()+400;
    if(event.cancelable)event.preventDefault();
    if(Math.abs(dx)<stationSwipeThreshold||Math.abs(dx)<Math.abs(dy)*axisRatio)return;
    const index=stationSwipeOrder.indexOf(active.tab)+(dx<0?1:-1);
    const next=stationSwipeOrder[index];
    if(next)onNavigate(next);
  }
  function pointerDown(event){
    // Native touch events below decide when to stop horizontal browser panning.
    if(event.pointerType==='touch')return;
    if(event.isPrimary===false||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey){reset();return;}
    start(event,event,'pointer');
  }
  function pointerMove(event){if(event.pointerType!=='touch')move(event,event,'pointer');}
  function pointerUp(event){if(event.pointerType!=='touch')finish(event,event,'pointer');}
  function pointerCancel(event){if(gesture?.source==='pointer'&&(event.pointerId??1)===gesture.id)reset();}
  function touchStart(event){
    if(event.touches.length!==1){reset();return;}
    start(event,event.touches[0],'touch');
  }
  function touchMove(event){
    if(event.touches.length!==1){reset();return;}
    move(event,event.touches[0],'touch');
  }
  function touchEnd(event){
    if(event.touches.length){reset();return;}
    const point=Array.from(event.changedTouches).find(item=>item.identifier===gesture?.id);
    if(point)finish(event,point,'touch');
  }
  function click(event){
    if(suppressClickUntil<Date.now()||event.detail===0)return;
    suppressClickUntil=0;event.preventDefault();event.stopImmediatePropagation();
  }
  function dragStart(event){if(gesture?.nav)event.preventDefault();}
  function visibility(){if(doc.hidden)reset();}
  root.addEventListener('pointerdown',pointerDown);
  win.addEventListener('pointermove',pointerMove,{passive:false});
  win.addEventListener('pointerup',pointerUp,{passive:false});
  win.addEventListener('pointercancel',pointerCancel);
  root.addEventListener('lostpointercapture',pointerCancel);
  root.addEventListener('touchstart',touchStart,{passive:true});
  root.addEventListener('touchmove',touchMove,{passive:false});
  root.addEventListener('touchend',touchEnd,{passive:false});
  root.addEventListener('touchcancel',reset);
  root.addEventListener('click',click,true);
  root.addEventListener('dragstart',dragStart);
  win.addEventListener('blur',reset);
  doc.addEventListener('visibilitychange',visibility);
  return ()=>{
    reset();
    root.removeEventListener('pointerdown',pointerDown);
    win.removeEventListener('pointermove',pointerMove);
    win.removeEventListener('pointerup',pointerUp);
    win.removeEventListener('pointercancel',pointerCancel);
    root.removeEventListener('lostpointercapture',pointerCancel);
    root.removeEventListener('touchstart',touchStart);
    root.removeEventListener('touchmove',touchMove);
    root.removeEventListener('touchend',touchEnd);
    root.removeEventListener('touchcancel',reset);
    root.removeEventListener('click',click,true);
    root.removeEventListener('dragstart',dragStart);
    win.removeEventListener('blur',reset);
    doc.removeEventListener('visibilitychange',visibility);
  };
}
