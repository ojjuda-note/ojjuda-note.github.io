// This numeric function is also exported to :core by sync_sleep.py.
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

export function tonight(items, date = new Date()) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  return [0, 36, 72].map(offset => items[(day * 7 + offset) % items.length])
}
