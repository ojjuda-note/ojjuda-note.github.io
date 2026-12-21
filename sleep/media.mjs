import {canProbe,playable} from './core.mjs?v=14'

const cacheName = 'sleep-recordings-15'
async function cache() {
  try { return await window.caches?.open(cacheName) } catch { return null }
}

async function resolve(url) {
  const hit = await (await cache())?.match(url)
  return hit ? URL.createObjectURL(await hit.blob()) : url
}

function hasFiles(pair) {
  return new Promise(resolve => {
    const worker = new Worker(new URL('./probe.js?v=14',import.meta.url))
    const timeout = setTimeout(()=>finish(false),9000)
    function finish(ok) {
      clearTimeout(timeout)
      worker.terminate()
      resolve(ok)
    }
    worker.onmessage = event => finish(event.data === true)
    worker.onerror = () => finish(false)
    worker.postMessage(pair)
  })
}

// A URL in the catalogue is only a candidate. Require decodable metadata
// on both tracks before creating a button, even for a cached response.
function metadata(src, kind) {
  return new Promise(resolve => {
    const el = document.createElement(kind)
    const timeout = setTimeout(() => finish(false), 10000)
    function finish(ok) {
      clearTimeout(timeout)
      el.onloadedmetadata = el.onerror = null
      el.removeAttribute('src')
      el.load()
      resolve(ok)
    }
    el.onloadedmetadata = () => finish(Number.isFinite(el.duration) && el.duration > 0 &&
      (kind === 'video' ? Math.min(el.videoWidth,el.videoHeight) >= 1080 :
        (!el.audioTracks || el.audioTracks.length > 0)))
    el.onerror = () => finish(false)
    el.preload = 'metadata'
    el.crossOrigin = 'anonymous'
    el.src = src
  })
}

export function release(pair) {
  for (const src of Object.values(pair)) if (src.startsWith('blob:')) URL.revokeObjectURL(src)
}

export async function verify(item) {
  if (!canProbe(item)) return null
  const pair = {}
  try {
    pair.video = await resolve(item.media.video)
    pair.audio = await resolve(item.media.audio)
    if (await hasFiles(pair)) {
      const results = await Promise.all([metadata(pair.video,'video'),metadata(pair.audio,'audio')])
      if (playable(item,...results)) return pair
    }
  } catch { /* Unreachable files stay unavailable. */ }
  release(pair)
  return null
}

export async function remember(pair, signal) {
  const store = await cache()
  if (!store) return
  for (const url of [pair.audio,pair.video]) {
    if (signal.aborted || url.startsWith('blob:') || await store.match(url)) continue
    const response = await fetch(url,{signal,cache:'no-store'})
    if (response.status === 200 && /^(audio|video)\//.test(response.headers.get('content-type'))) {
      await store.put(url,response)
    }
  }
}
