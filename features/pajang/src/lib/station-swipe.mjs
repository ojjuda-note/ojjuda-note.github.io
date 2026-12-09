export const stationSwipeOrder=Object.freeze(['today','harmony','inbox','assessments','profile']);
export const stationSwipeThreshold=64;
export const horizontalSwipeTimings=Object.freeze({outgoing:140,incoming:200,snapback:160});
const intentDistance=12,axisRatio=1.4;
const fields='input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="slider"],[role="textbox"],audio,video,canvas,[draggable="true"]';
const buttons='button,label,a,[role="button"]';
const owners=new WeakMap();
const ease='cubic-bezier(.22,.72,.25,1)';

// The returned cleanup function also exposes navigate(value) and cancel().
// All motion is confined to getSurface(); its surrounding navigation stays put.
export function attachHorizontalSwipe(root,{
  order,getValue,onNavigate,getSurface=()=>root,getLabel=value=>String(value),isBlocked=()=>false,
  controls={},scope='horizontal',onPreview=()=>{}
}){
  const doc=root.ownerDocument,win=doc.defaultView;
  const config={touchButtons:true,mouseButtons:false,ignoreSelector:'[data-swipe-ignore]',handleSelector:'',...controls};
  const priorScope=root.getAttribute('data-swipe-scope');
  root.setAttribute('data-swipe-scope',scope);
  let gesture=null,motion=null,surface=null,preview=null,suppressClickUntil=0,disposed=false,serial=0;
  const timers=new Set(),frames=new Set();
  const values=()=>typeof order==='function'?order():order;
  const reduced=()=>Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  function selected(){const selection=win.getSelection?.();return Boolean(selection&&!selection.isCollapsed);}
  function blocked(){
    return isBlocked()||selected()||Array.from(doc.querySelectorAll('dialog[open],[aria-modal="true"]:not(dialog)'))
      .some(node=>!node.closest('[hidden],[aria-hidden="true"]'));
  }
  function later(delay,fn){
    const version=serial;
    const timer=win.setTimeout(()=>{timers.delete(timer);if(!disposed&&version===serial)fn();},delay);
    timers.add(timer);
  }
  function frame(fn){
    const version=serial;
    const id=win.requestAnimationFrame(()=>{frames.delete(id);if(!disposed&&version===serial)fn();});
    frames.add(id);
  }
  function stopWork(){
    serial++;
    for(const timer of timers)win.clearTimeout(timer);
    for(const id of frames)win.cancelAnimationFrame(id);
    timers.clear();frames.clear();motion=null;
  }
  function releaseGesture(){
    const previous=gesture;gesture=null;
    if(previous?.captured){try{root.releasePointerCapture?.(previous.id);}catch{}}
    return previous;
  }
  function releaseOwner(){if(owners.get(doc)===cancel)owners.delete(doc);}
  function claim(){const previous=owners.get(doc);if(previous&&previous!==cancel)previous();owners.set(doc,cancel);}
  function clearPreview(){
    for(const name of ['phase','target','label','direction'])root.removeAttribute('data-swipe-'+name);
    if(preview!==null){preview=null;onPreview(null);}
  }
  function restoreSurface(){
    if(!surface)return;
    const {node,styles,attribute}=surface;
    for(const [name,value] of Object.entries(styles))node.style[name]=value;
    if(attribute===null)node.removeAttribute('data-swipe-motion');else node.setAttribute('data-swipe-motion',attribute);
    surface=null;
  }
  function cancel(){releaseGesture();stopWork();restoreSurface();clearPreview();releaseOwner();}
  function useSurface(){
    const node=getSurface();
    if(!node)return null;
    if(surface?.node!==node){
      restoreSurface();
      surface={node,styles:{transform:node.style.transform,transition:node.style.transition,willChange:node.style.willChange},
        attribute:node.getAttribute('data-swipe-motion')};
    }
    return node;
  }
  function phase(name,next,direction){
    root.setAttribute('data-swipe-phase',name);
    if(next!=null){
      root.setAttribute('data-swipe-target',String(next));
      root.setAttribute('data-swipe-label',getLabel(next));
    }else{
      root.removeAttribute('data-swipe-target');root.removeAttribute('data-swipe-label');
    }
    if(direction)root.setAttribute('data-swipe-direction',direction<0?'next':'previous');
    else root.removeAttribute('data-swipe-direction');
    if(preview!==next){preview=next??null;onPreview(preview);}
  }
  function paint(x,duration,name){
    const node=useSurface();
    if(!node)return;
    node.setAttribute('data-swipe-motion',name);
    node.style.willChange='transform';
    node.style.transition=duration?`transform ${duration}ms ${ease}`:'none';
    node.style.transform=`translate3d(${Math.round(x)}px, 0, 0)`;
  }
  function width(){return Math.max(1,getSurface()?.getBoundingClientRect().width||root.clientWidth||win.innerWidth||360);}
  function target(value,dx){return values()[values().indexOf(value)+(dx<0?1:-1)];}
  function watch(){
    if(!motion&&!gesture?.horizontal)return;
    if(blocked()){cancel();return;}
    const value=getValue();
    if(!values().includes(value)){cancel();return;}
    if(gesture&&value!==gesture.value){cancel();return;}
    if(motion){
      if(motion.phase==='waiting'){
        if(value===motion.next){incoming();return;}
        if(value!==motion.origin){cancel();return;}
        if(Date.now()>motion.deadline){snapback(motion.origin);return;}
      }else if(value!==(motion.phase==='incoming'?motion.next:motion.origin)){cancel();return;}
    }
    frame(watch);
  }
  function snapback(origin=getValue()){
    releaseGesture();stopWork();
    if(!surface||reduced()||blocked()||getValue()!==origin){cancel();return;}
    motion={phase:'snapback',origin};
    phase('snapback',null,0);paint(0,horizontalSwipeTimings.snapback,'snapback');
    later(horizontalSwipeTimings.snapback,cancel);frame(watch);
  }
  function incoming(){
    const current=motion;
    if(!current)return;
    motion={...current,phase:'incoming'};
    restoreSurface();phase('incoming',current.next,current.direction);
    paint(-current.direction*(width()+24),0,'incoming');
    // A frame commits the newly rendered destination at its starting offset.
    frame(()=>{
      if(!motion||getValue()!==current.next||blocked()){cancel();return;}
      paint(0,horizontalSwipeTimings.incoming,'incoming');
      later(horizontalSwipeTimings.incoming,cancel);
    });
    frame(watch);
  }
  function change(next,origin=getValue(),reduce=reduced()){
    releaseGesture();stopWork();
    if(disposed||blocked()||getValue()!==origin||!values().includes(next)||next===origin){cancel();return false;}
    claim();
    if(reduce){cancel();onNavigate(next);return true;}
    const direction=values().indexOf(next)>values().indexOf(origin)?-1:1;
    motion={phase:'outgoing',origin,next,direction};
    phase('outgoing',next,direction);paint(direction*(width()+24),horizontalSwipeTimings.outgoing,'outgoing');
    later(horizontalSwipeTimings.outgoing,()=>{
      if(!motion||getValue()!==origin||blocked()){cancel();return;}
      motion={...motion,phase:'waiting',deadline:Date.now()+180};
      if(onNavigate(next)===false)snapback(origin);
    });
    frame(watch);return true;
  }
  function start(event,point,source){
    cancel();suppressClickUntil=0;
    if(disposed||blocked()||!values().includes(getValue()))return;
    const targetNode=event.target?.nodeType===1?event.target:event.target?.parentElement;
    if(!targetNode||!root.contains(targetNode)||targetNode.closest('[hidden],[inert],dialog,[role="dialog"]'))return;
    if(config.ignoreSelector&&targetNode.closest(config.ignoreSelector))return;
    if(targetNode.closest(fields))return;
    const handle=Boolean(config.handleSelector&&targetNode.closest(config.handleSelector));
    const allowButtons=source==='touch'?config.touchButtons:config.mouseButtons;
    if(!handle&&!allowButtons&&targetNode.closest(buttons))return;
    if(!Number.isFinite(point.clientX)||!Number.isFinite(point.clientY)||!getSurface())return;
    claim();
    gesture={source,id:point.identifier??point.pointerId??1,x:point.clientX,y:point.clientY,
      value:getValue(),handle,horizontal:false,captured:false,reduced:reduced()};
  }
  function move(event,point,source){
    const active=gesture;
    if(!active||active.source!==source||(point.identifier??point.pointerId??1)!==active.id)return;
    if(blocked()||getValue()!==active.value){cancel();return;}
    const dx=point.clientX-active.x,dy=point.clientY-active.y;
    if(!active.horizontal){
      if(Math.max(Math.abs(dx),Math.abs(dy))<intentDistance)return;
      if(Math.abs(dx)<Math.abs(dy)*axisRatio){cancel();return;}
      active.horizontal=true;
      if(source==='pointer'){try{root.setPointerCapture?.(active.id);active.captured=true;}catch{}}
      frame(watch);
    }
    const next=target(active.value,dx),direction=dx<0?-1:1;
    phase('dragging',next,direction);
    if(!active.reduced){
      const limit=next==null?56:width()*.85;
      const offset=next==null?dx*.24:dx;
      paint(Math.max(-limit,Math.min(limit,offset)),0,'dragging');
    }
    if(event.cancelable)event.preventDefault();
  }
  function finish(event,point,source){
    const active=gesture;
    if(!active||active.source!==source||(point.identifier??point.pointerId??1)!==active.id)return;
    const dx=point.clientX-active.x,dy=point.clientY-active.y;
    const allowed=!blocked()&&getValue()===active.value;
    releaseGesture();
    if(!allowed||!active.horizontal){cancel();return;}
    suppressClickUntil=Date.now()+400;
    if(event.cancelable)event.preventDefault();
    const next=target(active.value,dx);
    if(Math.abs(dx)<stationSwipeThreshold||Math.abs(dx)<Math.abs(dy)*axisRatio||next==null){snapback(active.value);return;}
    change(next,active.value,active.reduced);
  }
  function pointerDown(event){
    if(event.pointerType==='touch')return;
    if(event.isPrimary===false||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey){cancel();return;}
    start(event,event,'pointer');
  }
  function pointerMove(event){if(event.pointerType!=='touch')move(event,event,'pointer');}
  function pointerUp(event){if(event.pointerType!=='touch')finish(event,event,'pointer');}
  function pointerCancel(event){if(gesture?.source==='pointer'&&(event.pointerId??1)===gesture.id)snapback(gesture.value);}
  function touchStart(event){if(event.touches.length!==1){cancel();return;}start(event,event.touches[0],'touch');}
  function touchMove(event){if(event.touches.length!==1){cancel();return;}move(event,event.touches[0],'touch');}
  function touchEnd(event){
    if(event.touches.length){cancel();return;}
    const point=Array.from(event.changedTouches).find(item=>item.identifier===gesture?.id);
    if(point)finish(event,point,'touch');
  }
  function touchCancel(){if(gesture?.source==='touch')snapback(gesture.value);}
  function click(event){
    if(suppressClickUntil>=Date.now()&&event.detail!==0){
      suppressClickUntil=0;event.preventDefault();event.stopImmediatePropagation();return;
    }
    if(motion||gesture)cancel();
  }
  function dragStart(event){if(gesture&&(gesture.handle||config.mouseButtons))event.preventDefault();}
  function visibility(){if(doc.hidden)cancel();}
  root.addEventListener('pointerdown',pointerDown);
  win.addEventListener('pointermove',pointerMove,{passive:false});
  win.addEventListener('pointerup',pointerUp,{passive:false});
  win.addEventListener('pointercancel',pointerCancel);
  root.addEventListener('lostpointercapture',pointerCancel);
  root.addEventListener('touchstart',touchStart,{passive:true});
  root.addEventListener('touchmove',touchMove,{passive:false});
  root.addEventListener('touchend',touchEnd,{passive:false});
  root.addEventListener('touchcancel',touchCancel);
  root.addEventListener('click',click,true);
  root.addEventListener('dragstart',dragStart);
  win.addEventListener('blur',cancel);
  win.addEventListener('popstate',cancel);
  win.addEventListener('hashchange',cancel);
  doc.addEventListener('visibilitychange',visibility);
  function dispose(){
    cancel();disposed=true;
    if(priorScope===null)root.removeAttribute('data-swipe-scope');else root.setAttribute('data-swipe-scope',priorScope);
    root.removeEventListener('pointerdown',pointerDown);
    win.removeEventListener('pointermove',pointerMove);
    win.removeEventListener('pointerup',pointerUp);
    win.removeEventListener('pointercancel',pointerCancel);
    root.removeEventListener('lostpointercapture',pointerCancel);
    root.removeEventListener('touchstart',touchStart);
    root.removeEventListener('touchmove',touchMove);
    root.removeEventListener('touchend',touchEnd);
    root.removeEventListener('touchcancel',touchCancel);
    root.removeEventListener('click',click,true);
    root.removeEventListener('dragstart',dragStart);
    win.removeEventListener('blur',cancel);
    win.removeEventListener('popstate',cancel);
    win.removeEventListener('hashchange',cancel);
    doc.removeEventListener('visibilitychange',visibility);
  }
  dispose.cancel=cancel;
  dispose.navigate=value=>{cancel();suppressClickUntil=0;return change(value);};
  return dispose;
}

export function attachStationSwipe(root,{getTab,onNavigate,isBlocked=()=>false}){
  const labels={today:'오늘',assessments:'검사',harmony:'사람',inbox:'대화',profile:'내 정보'};
  return attachHorizontalSwipe(root,{
    order:stationSwipeOrder,getValue:getTab,onNavigate,isBlocked,scope:'main',
    getSurface:()=>root.querySelector('.station-content'),getLabel:value=>labels[value]??value,
    controls:{ignoreSelector:'[data-swipe-ignore],[data-main-swipe="off"]',handleSelector:'.station-nav,.assessment-category-browser'},
    onPreview:value=>root.querySelectorAll('.station-nav a').forEach((link,index)=>{
      if(value===stationSwipeOrder[index])link.setAttribute('data-swipe-preview','true');
      else link.removeAttribute('data-swipe-preview');
    })
  });
}
