// Peak video brightness during the constant first hour.
// This value and fade() are also exported to :core by sync_sleep.py.
export const START_BRIGHTNESS = 0.85

export function fade(t) {
  if (t <= 3600) return 1.0;
  if (t >= 5400) return 0.0;
  return Math.pow(10, -3 * (t - 3600) / 1800);
}

export class Session {
  state = 'idle'
  start(now) {
    if (this.state !== 'idle') return
    this.origin = now
    this.state = 'playing'
  }
  tick(now) {
    if (this.state === 'idle' || this.state === 'ended') return false
    this.level = fade(now - this.origin)
    this.state = !this.level ? 'ended' : this.level < 1 ? 'fading' : 'playing'
    return this.state === 'ended'
  }
}

export function canProbe(item) {
  if (item?.status !== 'pending' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(item.id)) return false
  if (!item.title?.trim() || !item.category?.trim() || !['loop','narration'].includes(item.kind)) return false
  const base = 'https://ojjuda.kr/sleep/media/' + item.id + '/'
  return item.media?.video === base + 'video.mp4' && item.media?.audio === base + 'audio.m4a'
}

export function playable(item, videoAvailable, audioAvailable) {
  return canProbe(item) && videoAvailable === true && audioAvailable === true
}

export function tonight(available, date = new Date()) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  return available.slice(0, 3).map((_, i) => available[(day + i) % available.length])
}
