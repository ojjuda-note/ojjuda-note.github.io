const key='ojjuda.yut.feedback.v1';

/** Device preferences stay local and never alter the shared match or its result. */
export function createGameFeedback(win){
  const media=win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const listeners=new Set(),doc=win.document;
  let saved={};
  function read(){
    try{const value=JSON.parse(win.localStorage.getItem(key)||'{}');saved=value&&typeof value==='object'?value:{};}catch{saved={};}
  }
  const reduced=()=>!!media?.matches||saved.reduceMotion===true;
  function publish(){
    doc.documentElement.dataset.yutMotion=reduced()?'reduced':'full';
    for(const listener of listeners)listener({matches:reduced()});
  }
  function persist(patch){
    saved={...saved,...patch};
    try{win.localStorage.setItem(key,JSON.stringify(saved));}catch{/* The current page still honors the choice. */}
    publish();
  }
  const supported=typeof win.navigator?.vibrate==='function';
  function stop(){try{if(supported)win.navigator.vibrate(0);}catch{}}
  function pulse(kind){
    if(!supported||saved.haptics!==true||doc.hidden)return false;
    const pattern={select:12,reveal:[18,35,22],land:14,carry:[12,32,12],yut:[14,30,24],mo:[14,28,14,28,26],capture:[18,35,18],finish:[20,45,30]}[kind]??12;
    try{return win.navigator.vibrate(pattern)!==false;}catch{return false;}
  }
  read();publish();
  media?.addEventListener?.('change',publish);
  win.addEventListener?.('storage',event=>{if(event.key===key||event.key===null){read();publish();if(saved.haptics!==true)stop();}});
  return {get matches(){return reduced();},get systemReduced(){return !!media?.matches;},
    get haptics(){return saved.haptics===true;},get supported(){return supported;},
    setReduced(value){persist({reduceMotion:!!value});},
    setHaptics(value){persist({haptics:!!value});if(!value)stop();},
    addEventListener(type,listener){if(type==='change')listeners.add(listener);},
    removeEventListener(type,listener){if(type==='change')listeners.delete(listener);},pulse,stop};
}
