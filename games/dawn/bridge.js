(()=>{
 const names={stacker:'탑 쌓기',mole:'두더지 잡기',ant:'개미 사냥',photo_ttang:'포토 땅따먹기',matgo:'막고'}
 let current=null,request=0
 const style=document.createElement('style')
 style.textContent=Object.keys(names).map(id=>'.gbtn[data-act="game-open"][data-v="'+id+'"] .arcade-cover,.gbtn[data-act="matgo-open"] .arcade-cover').join(',')+'{position:relative}'+
 Object.keys(names).map(id=>'.gbtn[data-act="game-open"][data-v="'+id+'"] .arcade-cover:after').join(',')+',.gbtn[data-act="matgo-open"] .arcade-cover:after{content:"새벽섬 3D";position:absolute;top:5px;left:5px;background:#101e2b;color:#ffdf8e;font:bold 11px/1.4 system-ui;padding:3px 7px;border-radius:6px;pointer-events:none}'
 document.head.append(style)
 function exit(old=false){
  request++
  const c=current;if(!c)return
  current=null;c.off?.();clearInterval(c.check);c.frame.remove();c.box.close();c.box.remove()
  if(old)c.classic()
 }
 async function open(id,classic){
  if(!Object.hasOwn(names,id))return
  exit()
  const seq=request,restricted=id==='photo_ttang'||id==='matgo'
  const access=restricted?window.OjjudaMatgoAccess:null
  let owner
  if(restricted){
   try{const result=await access.check();if(!result?.adultEligible||!access.visible(19))throw Error();owner=result.userId}
   catch{if(seq===request)classic();return}
  }
  if(seq!==request)return
  const box=document.createElement('dialog'),frame=document.createElement('iframe')
  box.style.cssText='position:fixed;inset:0;margin:0;padding:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:#080e12;border:0;border-radius:0;overflow:hidden;z-index:2147483647'
  frame.style.cssText='width:100%;height:100%;border:0;display:block'
  frame.title='새벽섬 · '+names[id]
  current={box,frame,id,classic};box.oncancel=e=>{e.preventDefault();exit()}
  box.append(frame);document.body.append(box);box.showModal()
  if(access){
   const revoke=()=>{if(current?.frame===frame)exit()}
   current.off=access.subscribe(revoke)
   current.check=setInterval(async()=>{try{const r=await access.check();if(!r?.adultEligible||r.userId!==owner)revoke()}catch{revoke()}},45000)
  }
  frame.src='/games/dawn/index.html?id='+id+'&v=dawn02'
 }
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin||!current||e.source!==current.frame.contentWindow)return
  if(e.data==='dawn-exit'||e.data==='dawn-classic')exit(e.data==='dawn-classic')
 })
 window.addEventListener('popstate',()=>exit())
 window.OjjudaDawn={open,active:(child,id)=>!!current&&current.id===id&&current.frame.contentWindow===child}
})()
