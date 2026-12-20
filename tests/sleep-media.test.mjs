import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync,statSync,openSync,readSync,closeSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {canProbe} from '../sleep/core.mjs'

const items = JSON.parse(readFileSync(new URL('../sleep/catalog.json',import.meta.url)))
const root = new URL('../sleep/',import.meta.url)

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

test('local media are either absent or a complete release pair',()=>{
  for (const item of items) {
    const video = new URL('media/'+item.id+'/video.mp4',root)
    const audio = new URL('media/'+item.id+'/audio.m4a',root)
    if (!existsSync(video) && !existsSync(audio)) continue
    assert.ok(canProbe(item),item.id+' must be pending before publishing')
    assert.ok(existsSync(video) && existsSync(audio),item.id+' incomplete pair')
    const film = inspect(video,90)
    assert.equal(film.codec_name,'h264')
    assert.equal(film.pix_fmt,'yuv420p')
    assert.ok(Math.min(film.width,film.height)>=1080 && Math.max(film.width,film.height)>=1920)
    assert.ok(film.seconds>=119.9 && film.seconds<=180.1)
    const spoken = item.kind==='narration'
    const track = inspect(audio,spoken ? 90 : 8)
    assert.equal(track.codec_name,'aac')
    assert.equal(Number(track.sample_rate),48000)
    assert.equal(track.channels,2)
    assert.ok(spoken ? track.seconds>=3599.9 && track.seconds<=5400.1 :
      track.seconds>=119.9 && track.seconds<=180.1)
  }
})

test('no generated playback or list artwork in either client',()=>{
  const android = new URL('../ops/android-apps/app/src/sleep/java/kr/ojjuda/sleep/',import.meta.url)
  for(const url of [
    ...['app.mjs','media.mjs','index.html','sleep.css'].map(name=>new URL(name,root)),
    ...['LauncherActivity.java','SleepService.java'].map(name=>new URL(name,android))
  ]) {
    assert.doesNotMatch(readFileSync(url,'utf8'),
      /canvas|createOscillator|createBufferSource|\bAudioTrack\b|NightView|\bSynth\b|(?:radial|linear)-gradient/i)
  }
})
