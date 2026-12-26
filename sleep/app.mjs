import {FADE_IN,fadeIn,Session,tonight,fade,warmth,START_BRIGHTNESS,MAX_WARM_ALPHA} from './core.mjs?v=19'
import {verify,release,remember} from './media.mjs?v=19'

export function mountSleep(root, {beforePlay} = {}) {
  let suspended = false
  const $ = selector => root.querySelector(selector)
  const main = $('main'), night = $('#night'), hint = $('#night span'), warm = $('#warm')
  const clock = () => performance.now()/1000
  const verified = new Map()
  let items = [], category = '전체', active, hold, hide
  const exit = document.createElement('button')
  exit.type = 'button'; exit.className = 'night-exit'; exit.textContent = '닫기'
  exit.setAttribute('aria-label','오쭈다 별밤 재생 닫기')
  night.append(exit)
  function leaveNight() {
    if (active) stop(active)
    else { night.hidden = true; main.hidden = false; unlockOrientation(); updatePreviews() }
  }
  exit.addEventListener('click',leaveNight)
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!root.hidden&&!night.hidden){
      event.preventDefault(); leaveNight()
    }
  })

  function message(text) {
    $('p').textContent = text
    $('p').hidden = !text
  }

  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const visible = new Set()
  function updatePreviews() {
    for (const video of visible) {
      if (suspended || active || document.hidden || motion.matches || navigator.connection?.saveData) {
        video.pause()
      } else {
        if (!video.hasAttribute('src')) video.src = video.dataset.src
        if (video.paused) video.play().catch(() => { if (video.paused) video.classList.remove('playing') })
      }
    }
  }
  const observer = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (isIntersecting && target.isConnected) visible.add(target)
      else {
        visible.delete(target)
        target.pause()
      }
    }
    updatePreviews()
  })
  motion.addEventListener?.('change',updatePreviews)
  navigator.connection?.addEventListener('change',updatePreviews)

  const posters = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (!isIntersecting || !target.isConnected) continue
      target.src = target.dataset.poster
      posters.unobserve(target)
    }
  }, {rootMargin:'240px 0px'})
  const cards = new WeakMap()
  function card(item) {
    const ready = verified.has(item)
    const cached = cards.get(item)
    if (cached && cached.ready === ready) return cached.row
    const row = document.createElement(ready ? 'button' : 'article')
    row.className = 'card'
    if (ready) row.type = 'button'
    else row.setAttribute('aria-disabled','true')
    const poster = new Image()
    poster.alt = ''
    poster.loading = 'lazy'
    poster.decoding = 'async'
    poster.onerror = () => poster.remove()
    if (item.poster) {
      if (posters) {
        poster.dataset.poster = item.poster
      } else poster.src = item.poster
      row.append(poster)
    }
    if (ready && item.preview && observer) {
      const clip = document.createElement('video')
      clip.defaultMuted = clip.muted = clip.loop = clip.playsInline = true
      clip.preload = 'none'
      // The lazy image below the transparent clip already provides the poster.
      clip.dataset.src = item.preview
      clip.onplaying = () => clip.classList.add('playing')
      clip.onpause = clip.onerror = clip.onwaiting = () => clip.classList.remove('playing')
      row.append(clip)
    }
    function line(name,text) {
      const el = document.createElement('span')
      el.className = name
      el.textContent = text
      row.append(el)
    }
    line('badge',ready ? '90분' : '준비 중')
    line('category',item.category)
    line('title',item.title)
    if (item.mood) line('mood',item.mood)
    if (ready && item.layers?.length) line('layers',item.layers.length+'겹 사운드 · '+item.layers.join(' · '))
    if (ready) row.onclick = () => play(item)
    cards.set(item,{ready,row})
    return row
  }

  let refresh = 0
  function render() {
    cancelAnimationFrame(refresh)
    refresh = 0
    const picks = tonight(items.filter(item => verified.has(item)))
    const all = category === '전체'
    const ready = items.filter(item=>verified.has(item));
    const pending = items.filter(item=>!verified.has(item));
    const rows = all ? [...picks,...ready.filter(item=>!picks.includes(item)),...pending]
      : [...ready,...pending].filter(item=>item.category === category)
    $('#tonight h2').textContent = all ? (picks.length ? '오늘 밤 추천' : '수면 테마') : category
    for (const tab of $('nav').children) {
      tab.setAttribute('aria-pressed',tab.dataset.name === category)
      const count=tab.querySelector('small')
      if(count) {
        const available=ready.filter(item=>item.category===tab.dataset.name).length
        count.textContent=available ? available+'개 재생 가능' : '준비 중'
      }
    }
    // Keep unchanged playing previews mounted when another recording verifies.
    const list = $('#list')
    const next = rows.map(card)
    const keep = new Set(next)
    for (const old of [...list.children]) {
      if (keep.has(old)) continue
      const img = old.querySelector('img')
      if (img && posters) posters.unobserve(img)
      const video = old.querySelector('video')
      if (video) {
        observer.unobserve(video)
        visible.delete(video)
        video.pause()
        video.removeAttribute('src')
        video.load()
      }
      old.remove()
    }
    if (!next.length) { list.textContent = '준비 중'; return }
    if (!list.firstElementChild) list.textContent = ''
    next.forEach((row,index)=>{
      if (list.children[index] === row) return
      const fresh = row.parentNode !== list
      list.insertBefore(row,list.children[index] || null)
      if (!fresh) return
      const img = row.querySelector('img[data-poster]:not([src])')
      if (img && posters) posters.observe(img)
      const video = row.querySelector('video')
      if (video) observer.observe(video)
    })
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

  // The #night overlay (position:fixed; inset:0) is the whole stage. The web Fullscreen API
  // is never requested: Android Chrome and the TWA show the system toast
  // "전체 화면을 종료하려면 상단에서 드래그한 후 뒤로 버튼을 터치하세요." every time it is used.
  // A wide landscape frame is still requested when the page may lock orientation on its own
  // (for example inside a native shell). Browsers require fullscreen for that lock, so it
  // rejects quietly and keeps the portrait 16:9 contain + OLED edge fade layout.
  function lockLandscape() {
    try { screen.orientation?.lock?.('landscape')?.catch?.(()=>{}) } catch { /* Unsupported or blocked. */ }
  }
  function unlockOrientation() {
    try { screen.orientation?.unlock?.() } catch { /* Browsers without orientation unlock. */ }
  }

  function stop(s, reason) {
    if (!s || active !== s) return
    active = null
    clearTimeout(hold)
    clearTimeout(hide)
    clearTimeout(s.timeout)
    clearInterval(s.timer)
    cancelAnimationFrame(s.frame)
    clearTimeout(s.deadline)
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
    unlockOrientation()
    if (reason === 'ended') {
      hint.textContent = '화면을 꺼 주세요'
      return
    }
    if (reason === 'error') {
      release(s.pair)
      verified.delete(s.item)
      message('미디어를 재생할 수 없어요. 다른 테마를 선택해 주세요.')
      render()
    }
    night.hidden = true
    main.hidden = false
    updatePreviews()
  }

  function tick(s) {
    if (s !== active) return
    const now = clock()
    if (s.tick(now)) return stop(s,'ended')
    // Keep the session clock and sound running with the screen off.
    if (document.hidden) return
    const brightness = START_BRIGHTNESS*s.level*fadeIn(now - s.intro)
    const warmthLevel = MAX_WARM_ALPHA*warmth(now - s.origin)*s.level
    if (s.brightness !== brightness) s.video.style.opacity = s.brightness = brightness
    if (s.warmthLevel !== warmthLevel) warm.style.opacity = s.warmthLevel = warmthLevel
  }

  async function play(item) {
    const pair = verified.get(item)
    if (suspended || active) return
    if (!pair) { message('아직 준비 중인 테마예요.'); return }
    beforePlay?.()
    const s = active = Object.assign(new Session(), {
      item,pair,intro:Infinity,video:document.createElement('video'),audio:new Audio(),abort:new AbortController()
    })
    message('')
    main.hidden = true
    updatePreviews()
    night.hidden = false
    hint.textContent = '재생을 준비하고 있어요…'
    hint.hidden = false
    night.prepend(s.video)
    exit.focus({preventScroll:true})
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
      gain.gain.value = 0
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
      lockLandscape()
      wake(s)
      s.deadline = setTimeout(()=>tick(s),Math.ceil((s.origin+5400-clock())*1000))
      s.timer = setInterval(()=>tick(s),100)
      await playing
      if (active !== s) return
      hint.hidden = true
      // Start the entrance after buffering, keeping the original session deadline.
      s.intro = clock()
      const now = s.ctx.currentTime
      const origin = now - (s.intro - s.origin)
      gain.gain.setValueAtTime(0,now)
      gain.gain.linearRampToValueAtTime(.18,now+FADE_IN)
      gain.gain.setValueAtTime(.18,origin+3600)
      gain.gain.exponentialRampToValueAtTime(.18*fade(5399.999),origin+5399.999)
      gain.gain.setValueAtTime(0,origin+5400)
      function enter() {
        tick(s)
        if (active === s && clock()-s.intro < FADE_IN) s.frame = requestAnimationFrame(enter)
      }
      enter()
      remember(pair,s.abort.signal).catch(()=>{})
    } catch { fail() }
  }

  night.oncontextmenu = event => event.preventDefault()
  night.onpointerdown = event => {
    if (event.target === exit || !active || !event.isPrimary || event.button !== 0) return
    if (!hint.hidden) return stop(active)
    night.setPointerCapture(event.pointerId)
    hold = setTimeout(()=>{
      hint.textContent = '한 번 더 누르면 종료'
      hint.hidden = false
      hide = setTimeout(()=>hint.hidden = true,6000)
    },2700)
  }
  night.onpointerup = night.onpointercancel = night.onlostpointercapture = () => clearTimeout(hold)
  function suspend() {
    suspended = true
    stop(active)
    unlockOrientation()
    night.hidden = true
    main.hidden = false
    for (const video of root.querySelectorAll('.card video[src]')) {
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
  }
  function resume() {
    suspended = false
    updatePreviews()
  }
  addEventListener('pagehide',suspend)
  addEventListener('pageshow',()=>{ if (!root.hidden) resume() })
  document.addEventListener('visibilitychange', () => {
    updatePreviews()
    clearTimeout(hold)
    if (active) tick(active)
    if (active && !document.hidden) wake(active)
  })
  async function loadCatalog() {
    try {
      const catalog = await fetch(new URL('./catalog.json?v=19',import.meta.url)).then(response=>response.json())
      items = catalog.filter(item=>item.status === 'pending')
      const counts = new Map()
      for (const {category:name} of catalog) counts.set(name,(counts.get(name)||0)+1)
      for (const name of ['전체',...counts.keys()]) {
        const tab = document.createElement('button')
        tab.dataset.name = name
        tab.textContent = name
        if (counts.has(name)) {
          const count = document.createElement('small')
          count.textContent = counts.get(name) + (items.some(i=>i.category===name) ? '' : ' · 준비 중')
          tab.append(count)
        }
        tab.onclick = () => { category = name; render() }
        $('nav').append(tab)
      }
      render()
      for (const item of items) verify(item).then(pair=>{
        if (!pair) return
        verified.set(item,pair)
        if (!refresh) refresh = requestAnimationFrame(render)
      })
    } catch { message('목록을 불러올 수 없어요.') }
  }
  loadCatalog()
  return {suspend,resume}
}
