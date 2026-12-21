import {Session,tonight,fade,warmth,START_BRIGHTNESS,MAX_WARM_ALPHA} from './core.mjs?v=6'
import {verify,release,remember} from './media.mjs?v=6'

const $ = selector => document.querySelector(selector)
const main = $('main'), night = $('#night'), hint = $('#night span'), warm = $('#warm')
const clock = () => performance.now()/1000
const verified = new Map()
let items = [], category = '전체', active, hold, hide

function message(text) {
  $('p').textContent = text
  $('p').hidden = !text
}

function card(item) {
  const ready = verified.has(item)
  const row = document.createElement(ready ? 'button' : 'article')
  row.textContent = item.title
  const detail = document.createElement('small')
  detail.textContent = ready ? item.category : '준비 중'
  row.append(detail)
  if (ready) row.onclick = () => play(item)
  return row
}

function render() {
  const picks = tonight(items.filter(item => verified.has(item)))
  $('#tonight').hidden = !picks.length
  $('#picks').replaceChildren(...picks.map(card))
  for (const tab of $('nav').children) tab.setAttribute('aria-pressed',tab.textContent === category)
  $('#list').replaceChildren(...items.filter(item => category === '전체' || item.category === category).map(card))
}

async function wake(s) {
  if (!navigator.wakeLock || document.hidden || s.lock || s.requesting) return
  s.requesting = true
  try {
    const lock = await navigator.wakeLock.request('screen')
    if (active !== s) await lock.release()
    else {
      s.lock = lock
      lock.onrelease = () => s.lock = null
    }
  } catch { /* Some browsers deny wake locks. */ }
  finally { s.requesting = false }
}

function stop(s, reason) {
  if (!s || active !== s) return
  active = null
  clearTimeout(hold)
  clearTimeout(hide)
  clearTimeout(s.timeout)
  clearInterval(s.timer)
  s.abort.abort()
  for (const el of [s.audio,s.video]) {
    el.onerror = el.onwaiting = el.onplaying = null
    el.pause()
    el.removeAttribute('src')
    el.load()
    el.remove()
  }
  s.ctx?.close().catch(()=>{})
  s.lock?.release().catch(()=>{})
  warm.style.opacity = 0
  hint.hidden = reason !== 'ended'
  if (reason === 'ended') {
    hint.textContent = '화면을 꺼 주세요'
    return
  }
  if (reason === 'error') {
    release(s.pair)
    verified.delete(s.item)
    message('미디어를 재생할 수 없어요.')
    render()
  }
  night.hidden = true
  main.hidden = false
  if (document.fullscreenElement) document.exitFullscreen().catch(()=>{})
}

function tick(s) {
  if (s !== active) return
  const now = clock()
  if (s.tick(now)) return stop(s,'ended')
  s.video.style.opacity = START_BRIGHTNESS*s.level
  warm.style.opacity = MAX_WARM_ALPHA*warmth(now - s.origin)*s.level
}

async function play(item) {
  const pair = verified.get(item)
  if (active || !pair) return
  const s = active = Object.assign(new Session(), {
    item,pair,video:document.createElement('video'),audio:new Audio(),abort:new AbortController()
  })
  message('')
  main.hidden = true
  night.hidden = false
  hint.hidden = true
  night.prepend(s.video)
  s.start(clock())
  const fail = () => stop(s,'error')
  const waiting = new Set([s.video,s.audio])
  function watch() {
    clearTimeout(s.timeout)
    if (waiting.size) s.timeout = setTimeout(fail,15000)
  }
  try {
    s.ctx = new AudioContext()
    const gain = s.ctx.createGain()
    s.ctx.createMediaElementSource(s.audio).connect(gain).connect(s.ctx.destination)
    const now = s.ctx.currentTime
    gain.gain.setValueAtTime(.18,now)
    gain.gain.setValueAtTime(.18,now+3600)
    gain.gain.exponentialRampToValueAtTime(.18*fade(5399.999),now+5399.999)
    gain.gain.setValueAtTime(0,now+5400)
    const resume = s.ctx.resume()
    s.video.playsInline = true
    s.video.muted = true
    s.video.disablePictureInPicture = true
    s.video.loop = true
    s.audio.loop = item.kind === 'loop'
    for (const el of waiting) {
      el.crossOrigin = 'anonymous'
      el.onerror = fail
      el.onwaiting = () => { waiting.add(el); watch() }
      el.onplaying = () => { waiting.delete(el); watch() }
    }
    s.video.src = pair.video
    s.audio.src = pair.audio
    watch()
    const playing = Promise.all([resume,s.video.play(),s.audio.play()])
    night.requestFullscreen?.({navigationUI:'hide'}).catch(()=>{})
    wake(s)
    tick(s)
    s.timer = setInterval(()=>tick(s),100)
    await playing
    if (active === s) remember(pair,s.abort.signal).catch(()=>{})
  } catch { fail() }
}

night.oncontextmenu = event => event.preventDefault()
night.onpointerdown = event => {
  if (!active || !event.isPrimary || event.button !== 0) return
  if (!hint.hidden) return stop(active)
  night.setPointerCapture(event.pointerId)
  hold = setTimeout(()=>{
    hint.textContent = '한 번 더 누르면 종료'
    hint.hidden = false
    hide = setTimeout(()=>hint.hidden = true,6000)
  },2700)
}
night.onpointerup = night.onpointercancel = night.onlostpointercapture = () => clearTimeout(hold)
addEventListener('pagehide',()=>stop(active))
document.onvisibilitychange = () => {
  clearTimeout(hold)
  if (active) tick(active)
  if (active && !document.hidden) wake(active)
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./offline.js?v=6').catch(()=>{})
try {
  const catalog = await fetch('catalog.json?v=6').then(response=>response.json())
  items = catalog.filter(item=>item.status === 'pending')
  for (const name of new Set(['전체',...items.map(item=>item.category)])) {
    const tab = document.createElement('button')
    tab.textContent = name
    tab.onclick = () => { category = name; render() }
    $('nav').append(tab)
  }
  render()
  for (const item of items) verify(item).then(pair=>{
    if (!pair) return
    verified.set(item,pair)
    render()
  })
} catch { message('목록을 불러올 수 없어요.') }
