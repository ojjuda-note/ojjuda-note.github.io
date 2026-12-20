// Check a bounded byte range off the main thread before attaching any
// URL to a decoder. A host may return a 200 HTML page for missing assets.
async function inspect(url, kind) {
  if (url.startsWith('blob:')) return true
  const response = await fetch(url,{
    headers:{Range:'bytes=0-31'}, redirect:'error', cache:'no-store'
  })
  const reader = response.body?.getReader()
  if (!reader) return false
  try {
    if (response.status !== 200 && response.status !== 206) return false
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (kind === 'video' ? mime !== 'video/mp4' : !['audio/mp4','audio/x-m4a'].includes(mime)) return false
    const header = new Uint8Array(8)
    let n = 0
    while (n < header.length) {
      const {done,value} = await reader.read()
      if (done) return false
      header.set(value.subarray(0,header.length-n),n)
      n += value.length
    }
    const view = new DataView(header.buffer)
    return view.getUint32(0) >= 12 && view.getUint32(4) === 0x66747970 // ftyp
  } finally {
    await reader.cancel()
  }
}

self.onmessage = async ({data}) => {
  try {
    const results = await Promise.all([inspect(data.video,'video'),inspect(data.audio,'audio')])
    self.postMessage(results.every(Boolean))
  } catch {
    self.postMessage(false)
  }
}
