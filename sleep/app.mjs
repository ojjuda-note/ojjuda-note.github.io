import {Session,tonight} from './core.mjs?v=2'
import {scene} from './scene.mjs?v=2'
import {sound} from './audio.mjs?v=2'
const $=s=>document.querySelector(s)
const night=$('#night'), hint=$('span'), main=$('main'), video=$('video')
const clock=()=>performance.now()/1000
let active,hold,hide
function cards(parent,items,art=false){
  parent.replaceChildren(...items.map(item=>{
    const button=document.createElement('button'), label=document.createElement('b')
    label.textContent=item.title
    const detail=document.createElement('small')
    detail.textContent=item.source==='media'?'미디어':item.kind==='narration'?'합성 반주 · 낭독 준비 중':'합성음'
    if(art)button.append(document.createElement('canvas'))
    label.append(detail)
    button.append(label)
    button.onclick=()=>play(item)
    return button
  }))
  if(art)parent.querySelectorAll('canvas').forEach((el,i)=>scene(el,items[i].visual).draw(0))
}
async function wake(s){
  if(!navigator.wakeLock||document.hidden||s.lock||s.pending)return
  s.pending=true
  try{
    const lock=await navigator.wakeLock.request('screen')
    if(active!==s)await lock.release()
    else{
      s.lock=lock
      lock.onrelease=()=>s.lock=null
    }
  }catch{}finally{s.pending=false}
}
function stop(ended=false){
  const s=active
  if(!s)return
  active=null
  clearTimeout(hold);clearTimeout(hide);clearInterval(s.timer);cancelAnimationFrame(s.frame)
  s.ctx.close()
  for(const el of [video,s.audio]){
    el.pause();el.removeAttribute('src');el.load()
  }
  s.urls.forEach(u=>URL.revokeObjectURL(u))
  s.lock?.release().catch(()=>{})
  s.canvas.style.opacity=video.style.opacity=0
  hint.hidden=!ended
  hint.textContent=ended?'화면을 꺼 주세요':'한 번 더 누르면 종료'
  if(!ended){
    night.hidden=true
    main.hidden=false
    if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})
  }
}
async function media(s,el,url){
  if(!url)return
  try{
    const cache=await window.caches?.open('sleep-media-1').catch(()=>null)
    const hit=await cache?.match(url)
    if(active!==s)return
    const blob=hit?await hit.blob():null
    if(active!==s)return
    el.crossOrigin='anonymous'
    el.src=blob?URL.createObjectURL(blob):url
    if(blob)s.urls.push(el.src)
    if(el===s.audio){
      el.loop=s.theme.kind==='loop'
      s.ctx.createMediaElementSource(el).connect(s.master)
      el.onplaying=()=>s.fallback.gain.value=0
      el.onerror=el.onended=()=>{if(active===s)s.fallback.gain.value=1}
    }
    await el.play()
    if(!hit && active===s)await cache?.add(url)
  }catch{/* Keep the procedural scene and audio on network failure. */}
}
function tick(s){
  if(s!==active)return
  if(s.tick(clock()))return stop(true)
  const opacity=.16*s.level
  s.canvas.style.opacity=video.readyState>=2?0:opacity
  video.style.opacity=opacity
}
function play(theme){
  if(active)return
  const s=active=Object.assign(new Session(),{theme,ctx:new AudioContext(),audio:new Audio(),urls:[],canvas:night.querySelector('canvas')})
  s.start(clock())
  s.ctx.resume().catch(()=>{if(active===s)stop()})
  main.hidden=true
  night.hidden=false
  night.requestFullscreen?.({navigationUI:'hide'}).catch(()=>{})
  wake(s)
  s.art=scene(s.canvas,theme.visual)
  function frame(){
    tick(s)
    if(active!==s)return
    s.art.draw(clock()-s.origin)
    s.frame=requestAnimationFrame(frame)
  }
  frame()
  s.timer=setInterval(()=>tick(s),250)
  Object.assign(s,sound(s.ctx,theme))
  media(s,s.audio,theme.media.audio)
  media(s,video,theme.media.video)
}
night.oncontextmenu=e=>e.preventDefault()
night.onpointerdown=e=>{
  if(!active||!e.isPrimary||e.button!==0)return
  if(!hint.hidden)return stop()
  night.setPointerCapture(e.pointerId)
  hold=setTimeout(()=>{
    hint.hidden=false
    hide=setTimeout(()=>hint.hidden=true,6000)
  },2700)
}
night.onpointerup=night.onpointercancel=night.onlostpointercapture=()=>clearTimeout(hold)
addEventListener('resize',()=>active?.art.resize())
addEventListener('pagehide',()=>stop())
document.onvisibilitychange=()=>{
  if(active)tick(active)
  if(active&&!document.hidden)wake(active)
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=2').catch(()=>{})
const items=await fetch('catalog.json?v=2').then(r=>r.json())
cards($('#picks'),tonight(items),true)
for(const category of new Set(items.map(item=>item.category))){
  const tab=document.createElement('button')
  tab.textContent=category
  tab.onclick=()=>{
    for(const button of $('nav').children)button.setAttribute('aria-pressed',button===tab)
    cards($('#list'),items.filter(item=>item.category===category))
  }
  $('nav').append(tab)
}
$('nav button').click()
