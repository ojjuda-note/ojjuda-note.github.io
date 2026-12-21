import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {existsSync,readFileSync,statSync,openSync,readSync,closeSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {canProbe} from '../sleep/core.mjs'

const items = JSON.parse(readFileSync(new URL('../sleep/catalog.json',import.meta.url)))
const root = new URL('../sleep/',import.meta.url)
const SR = 48000

// A front-loaded index lets a player read metadata without fetching the entire file.
function inspect(file, maxMiB) {
  const path = fileURLToPath(file)
  const size = statSync(path).size
  assert.ok(size > 0 && size <= maxMiB*1024*1024, path+' size')
  const fd = openSync(path,'r')
  const box = Buffer.alloc(8)
  let offset = 0, indexed = false
  try {
    while (offset+8 <= size) {
      assert.equal(readSync(fd,box,0,8,offset),8)
      const length = box.readUInt32BE()
      const type = box.toString('ascii',4,8)
      if (!offset) assert.equal(type,'ftyp')
      if (type === 'mdat') break
      if (type === 'moov') indexed = true
      assert.ok(length >= 8 && offset+length <= size, path+' invalid MP4 box')
      offset += length
    }
    assert.ok(indexed,path+' requires faststart')
  } finally { closeSync(fd) }
  const {streams,format} = JSON.parse(execFileSync('ffprobe',[
    '-v','error','-show_streams','-show_format','-of','json',path
  ]))
  assert.equal(streams.length,1,path+' must contain exactly one track')
  return {...streams[0],seconds:Number(format.duration)}
}

function decodeStereo(path) {
  const buf = execFileSync('ffmpeg',['-v','error','-i',path,'-f','f32le','-ac','2','-ar',String(SR),'-'],
    {maxBuffer: 64*1024*1024})
  const samples = new Float32Array(buf.length/4)
  new Uint8Array(samples.buffer).set(buf)
  return samples
}

// Second-order Butterworth high-pass energy, used to prove the mix still carries air above 6/16 kHz.
function highpassRmsDb(samples, channels, fc) {
  const w0 = 2*Math.PI*fc/SR, cos = Math.cos(w0), alpha = Math.sin(w0)/(2*Math.SQRT1_2)
  const b0 = (1+cos)/2, b1 = -(1+cos), b2 = (1+cos)/2
  const a0 = 1+alpha, a1 = -2*cos, a2 = 1-alpha
  let energy = 0, count = 0
  for (let ch=0; ch<channels; ch++) {
    let x1=0,x2=0,y1=0,y2=0
    for (let i=ch; i<samples.length; i+=channels) {
      const x = samples[i], y = (b0*x+b1*x1+b2*x2-a1*y1-a2*y2)/a0
      x2=x1; x1=x; y2=y1; y1=y
      if (i > SR*channels) { energy += y*y; count++ } // skip the first second of filter settling
    }
  }
  return 10*Math.log10(energy/count + 1e-20)
}

function db(value) { return 10*Math.log10(value + 1e-20) }

test('local media are either absent or a complete release pair',()=>{
  for (const item of items) {
    const video = new URL('media/'+item.id+'/video.mp4',root)
    const audio = new URL('media/'+item.id+'/audio.m4a',root)
    if (!existsSync(video) && !existsSync(audio)) continue
    assert.ok(canProbe(item),item.id+' must be pending before publishing')
    assert.ok(existsSync(video) && existsSync(audio),item.id+' incomplete pair')
    // True 4K masters: native 3840x2160 pixels (no upscale), High@L5.1, 12-15 Mbps,
    // a 30-45 s seamless loop and a file small enough for the ~64 MB push request ceiling.
    const film = inspect(video,64)
    assert.equal(film.codec_name,'h264')
    assert.equal(film.profile,'High')
    assert.equal(film.level,51)
    assert.equal(film.pix_fmt,'yuv420p')
    assert.equal(film.width,3840)
    assert.equal(film.height,2160)
    assert.equal(film.color_range,'tv')
    assert.equal(film.color_space,'bt709')
    assert.equal(film.color_transfer,'bt709')
    assert.equal(film.color_primaries,'bt709')
    assert.ok(film.seconds>=30 && film.seconds<=45, item.id+' video length '+film.seconds)
    assert.ok(Number(film.bit_rate)>=11900000 && Number(film.bit_rate)<=15000000, item.id+' video bitrate '+film.bit_rate)
    const spoken = item.kind==='narration'
    const track = inspect(audio,spoken ? 90 : 8)
    assert.equal(track.codec_name,'aac')
    assert.equal(Number(track.sample_rate),48000)
    assert.equal(track.channels,2)
    assert.ok(spoken ? track.seconds>=3599.9 && track.seconds<=5400.1 :
      track.seconds>=119.9 && track.seconds<=180.1)
    if (!spoken) {
      // Sleep masters: 320 kbps-class AAC-LC, 150 s ambient loops (two layers, or three only when a theme needs it).
      assert.equal(track.profile,'LC')
      assert.ok(Number(track.bit_rate)>=300000 && Number(track.bit_rate)<=420000, item.id+' bitrate '+track.bit_rate)
      assert.ok(Math.abs(track.seconds-150)<0.05, item.id+' master length '+track.seconds)
    }
  }
})

test('loop masters keep real high-frequency air, loudness headroom and a click-free seam',()=>{
  for (const item of items.filter(entry=>entry.status==='pending' && entry.kind==='loop')) {
    const path = fileURLToPath(new URL('media/'+item.id+'/audio.m4a',root))
    if (!existsSync(path)) continue
    const samples = decodeStereo(path)
    // FFmpeg builds differ by up to one AAC frame of trailing padding (768 samples); the loop is the first 150 s.
    const frames = 150*SR
    assert.ok(samples.length>=frames*2 && samples.length<=(frames+2048)*2, item.id+' decoded sample count '+samples.length/2)
    let peak = 0, energy = 0, dc0 = 0, dc1 = 0
    for (let i=0;i<frames*2;i+=2) {
      const l = samples[i], r = samples[i+1]
      const al = Math.abs(l), ar = Math.abs(r)
      if (al>peak) peak = al
      if (ar>peak) peak = ar
      energy += l*l + r*r
      dc0 += l; dc1 += r
    }
    const fullRms = energy/(frames*2)
    assert.ok(peak < 0.999, item.id+' clips at '+peak)
    assert.ok(Math.abs(dc0/frames) < 0.001 && Math.abs(dc1/frames) < 0.001, item.id+' DC offset')
    // No 6 kHz wall: the old masters had -30 dB or less above 6 kHz and nothing above 16 kHz.
    const fullDb = db(fullRms)
    const hf6 = highpassRmsDb(samples,2,6000) - fullDb
    const hf16 = highpassRmsDb(samples,2,16000) - fullDb
    assert.ok(hf6 > -20, item.id+' 6 kHz+ band is rolled off ('+hf6.toFixed(1)+' dB)')
    assert.ok(hf16 > -35, item.id+' 16 kHz+ air is missing ('+hf16.toFixed(1)+' dB)')
    // Loop boundary: the jump from the last sample back to the first must be no larger than an ordinary sample step.
    let seam = Math.abs(samples[0]-samples[(frames-1)*2])
    seam = Math.max(seam, Math.abs(samples[1]-samples[(frames-1)*2+1]))
    const diffs = new Float32Array(frames/8)
    for (let i=0, j=0; i<frames-1; i+=8, j++) diffs[j] = Math.abs(samples[(i+1)*2]-samples[i*2])
    diffs.sort()
    const p99 = diffs[Math.floor(diffs.length*0.99)]
    assert.ok(seam <= p99, item.id+' seam jump '+seam.toFixed(4)+' exceeds p99 '+p99.toFixed(4))
    // Integrated loudness and true peak from ffmpeg ebur128.
    const loud = spawnSync('ffmpeg',['-hide_banner','-i',path,'-af','ebur128=framelog=quiet:peak=true','-f','null','-'],{encoding:'utf8'})
    assert.equal(loud.status,0,item.id+' ebur128')
    const text = loud.stderr
    const lufs = Number(/I:\s+(-?[0-9.]+) LUFS/.exec(text)?.[1])
    const truePeak = Number(/Peak:\s+(-?[0-9.]+) dBFS/.exec(text)?.[1])
    assert.ok(Number.isFinite(lufs) && lufs>=-24.5 && lufs<=-20.5, item.id+' loudness '+lufs)
    assert.ok(Number.isFinite(truePeak) && truePeak<=-1.0, item.id+' true peak '+truePeak)
  }
})

test('published themes carry two or three sound layers, a real poster and a motion preview',()=>{
  for (const item of items.filter(entry=>entry.status==='pending')) {
    assert.ok(typeof item.mood==='string' && item.mood.trim().length>=10, item.id+' mood')
    assert.ok(Array.isArray(item.layers) && (item.layers.length===2 || item.layers.length===3), item.id+' layers')
    for (const layer of item.layers) assert.ok(typeof layer==='string' && layer.trim().length>0)
    assert.equal(item.poster, 'https://ojjuda.kr/sleep/posters/'+item.id+'.webp')
    assert.equal(item.preview, 'https://ojjuda.kr/sleep/previews/'+item.id+'.mp4')
    const poster = fileURLToPath(new URL('posters/'+item.id+'.webp',root))
    const preview = new URL('previews/'+item.id+'.mp4',root)
    assert.ok(existsSync(poster), item.id+' poster missing')
    assert.ok(statSync(poster).size>=8000 && statSync(poster).size<=400000, item.id+' poster size')
    const still = JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',poster])).streams[0]
    assert.equal(still.codec_name,'webp')
    assert.equal(still.width,1280)
    assert.equal(still.height,720)
    assert.ok(existsSync(preview), item.id+' preview missing')
    const motion = inspect(preview,1)
    assert.equal(motion.codec_name,'h264')
    assert.equal(motion.pix_fmt,'yuv420p')
    assert.equal(motion.width,640)
    assert.equal(motion.height,360)
    assert.ok(motion.seconds>=4.9 && motion.seconds<=5.1, item.id+' preview length')
  }
})

test('no generated playback or synthetic audio in either client',()=>{
  const android = new URL('../ops/android-apps/app/src/sleep/java/kr/ojjuda/sleep/',import.meta.url)
  for(const url of [
    ...['app.mjs','media.mjs','index.html','sleep.css'].map(name=>new URL(name,root)),
    ...['LauncherActivity.java','SleepService.java'].map(name=>new URL(name,android))
  ]) {
    assert.doesNotMatch(readFileSync(url,'utf8'),
      /canvas|createOscillator|createBufferSource|\bAudioTrack\b|NightView|\bSynth\b/i)
  }
})
