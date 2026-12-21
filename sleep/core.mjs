export const FADE_IN = 1.8

export function fadeIn(t) {
  return Math.min(1, Math.max(0, t / FADE_IN));
}

// Peak video brightness during the constant first hour.
// These values and the timeline functions are also exported to :core by sync_sleep.py.
export const START_BRIGHTNESS = 0.95

// Maximum strength of the warm amber veil that fades in from 30 to 60 minutes.
export const MAX_WARM_ALPHA = 0.16

export function fade(t) {
  if (t <= 3600) return 1.0;
  if (t >= 5400) return 0.0;
  return Math.pow(10, -3 * (t - 3600) / 1800);
}

// 0 for the first 30 minutes (natural color), smooth 0..1 during 30-60 minutes, then held.
export function warmth(t) {
  if (t <= 1800) return 0;
  if (t >= 3600) return 1;
  return Math.pow((t - 1800) / 1800, 2) * (3 - 2 * (t - 1800) / 1800);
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
  // 4K masters keep the same path, so the published catalogue appends ?v=4k (or ?v=4k2
  // for a replaced 4K master) to retire browser and service-worker copies of older files.
  const video = item.media?.video
  return (video === base + 'video.mp4' || video === base + 'video.mp4?v=4k' ||
    video === base + 'video.mp4?v=4k2') && item.media?.audio === base + 'audio.m4a'
}

export function playable(item, videoAvailable, audioAvailable) {
  return canProbe(item) && videoAvailable === true && audioAvailable === true
}

export function tonight(available, date = new Date()) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  return available.slice(0, 3).map((_, i) => available[(day + i) % available.length])
}
