import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {FADE_IN,fadeIn,fade,warmth,Session,tonight,canProbe,playable,START_BRIGHTNESS,MAX_WARM_ALPHA} from '../sleep/core.mjs'
const data=readFileSync(new URL('../sleep/catalog.json',import.meta.url),'utf8')
const items=JSON.parse(data)

test('constant first hour, continuous onset, monotone exponential tail, hard stop',()=>{
  for(let t=0;t<=3600;t++)assert.equal(fade(t),1)
  assert.ok(1-fade(3600.000001)<1e-8)
  for(let t=3601;t<5400;t++){
    assert.ok(fade(t)<fade(t-1))
    assert.ok(Math.abs(20*Math.log10(fade(t))+(t-3600)/30)<1e-10)
  }
  assert.equal(fade(5400),0)
  assert.equal(fade(5401),0)
})
test('one terminal transition even after suspended ticks',()=>{
  for(const end of [5400,7000]){
    const s=new Session()
    assert.equal(s.state,'idle')
    s.start(12)
    for(const t of [0,3600,3601,5399.999]){
      assert.equal(s.tick(12+t),false)
      assert.equal(s.state,t<=3600?'playing':'fading')
    }
    assert.equal(s.tick(12+end),true)
    assert.equal(s.state,'ended')
    assert.equal(s.tick(13+end),false)
  }
})
test('nine categories, unique theme IDs and canonical media pairs',()=>{
  const minimum={'비':15,'바다·물':15,'바람·자연':15,'불·따뜻함':10,'실내·생활':15,'명상·종교':10,'자장가·연주':10,'성경 낭독':5,'동화책 낭독':5}
  assert.ok(items.length>=100)
  assert.equal(new Set(items.map(i=>i.id)).size,items.length)
  for(const [key,n] of Object.entries(minimum))assert.ok(items.filter(i=>i.category===key).length>=n)
  for(const i of items){
    assert.ok(i.id && i.title && minimum[i.category])
    assert.equal(i.kind,i.category.endsWith('낭독')?'narration':'loop')
    assert.ok(['pending','planned'].includes(i.status))
    assert.ok(canProbe({...i,status:'pending'}))
    assert.deepEqual(Object.keys(i.media).sort(),['audio','video'])
    assert.ok(!('sound' in i || 'visual' in i))
    assert.equal(canProbe(i),i.status==='pending')
  }
  assert.deepEqual(items.filter(canProbe).map(i=>i.id),['window-rain','night-002','night-006','night-012','moonlit-sea','night-017','night-019','night-031','night-034','night-039','campfire','night-047','night-048','night-059','night-073'])
})
test('no buttons until both hosted files have passed verification',()=>{
  const item=items[0]
  assert.equal(playable(item,true,true),true)
  for(const pair of [[true,false],[false,true],[false,false],[]])assert.equal(playable(item,...pair),false)
  assert.equal(playable({...item,status:'planned'},true,true),false)
  for(const media of [null,{}, {video:item.media.video},{audio:item.media.audio}])
    assert.equal(playable({...item,media},true,true),false)
})
test('published 4K entries retire older copies with ?v=4k or ?v=4k2 only where the master replaced a served copy',()=>{
  const retired=['window-rain','moonlit-sea','campfire','night-048','night-002','night-017','night-034']
  const replaced=['night-047']
  const pending=items.filter(i=>i.status==='pending')
  for(const id of retired){
    const item=pending.find(i=>i.id===id)
    assert.ok(item,id)
    assert.equal(item.media.video,'https://ojjuda.kr/sleep/media/'+id+'/video.mp4?v=4k')
    assert.equal(item.media.audio,'https://ojjuda.kr/sleep/media/'+id+'/audio.m4a')
  }
  for(const id of replaced){
    const item=pending.find(i=>i.id===id)
    assert.ok(item,id)
    assert.equal(item.media.video,'https://ojjuda.kr/sleep/media/'+id+'/video.mp4?v=4k2')
    assert.equal(item.media.audio,'https://ojjuda.kr/sleep/media/'+id+'/audio.m4a')
  }
  for(const item of pending.filter(i=>!retired.includes(i.id) && !replaced.includes(i.id))){
    assert.equal(item.media.video,'https://ojjuda.kr/sleep/media/'+item.id+'/video.mp4')
    assert.equal(item.media.audio,'https://ojjuda.kr/sleep/media/'+item.id+'/audio.m4a')
  }
  for(const item of items.filter(i=>i.status!=='pending')) assert.ok(!item.media.video.includes('?'))
})
test('portrait screens keep the whole sharp 16:9 frame with OLED edge fades',()=>{
  const css=readFileSync(new URL('../sleep/sleep.css',import.meta.url),'utf8')
  assert.match(css,/\.sleep-ui #night video \{[^}]*object-fit:cover/)
  const at=css.indexOf('@media (max-aspect-ratio:4/5)')
  assert.ok(at>0)
  const portrait=css.slice(at,css.indexOf('\n}',at))
  assert.match(portrait,/object-fit:contain/)
  assert.doesNotMatch(portrait,/object-fit:cover/)
  assert.match(portrait,/aspect-ratio:16\/9/)
  assert.match(portrait,/mask-image:linear-gradient\(to bottom,transparent 0,#000 18%,#000 82%,transparent 100%\)/)
  assert.match(portrait,/-webkit-mask-image:linear-gradient/)
  const android=readFileSync(new URL('../ops/android-apps/app/src/sleep/java/kr/ojjuda/sleep/LauncherActivity.java',import.meta.url),'utf8')
  assert.match(android,/stage\.getWidth\(\)\*5<=stage\.getHeight\(\)\*4/)
  assert.match(android,/AspectRatioFrameLayout\.RESIZE_MODE_FIT/)
  assert.match(android,/GradientDrawable\.Orientation\.TOP_BOTTOM/)
})
test('only exact HTTPS media paths are eligible',()=>{
  const item=items[0]
  for (const field of ['video','audio']){
    const src=item.media[field]
    for (const url of [src.replace('https:', 'http:'),src.replace('ojjuda.kr','other.example'),
        src.replace(item.id,'campfire'),src+'?x',src+'#',src+'/..','',null]){
      assert.equal(canProbe({...item,media:{...item.media,[field]:url}}),false)
    }
  }
  assert.equal(canProbe({...item,id:'../x'}),false)
})
test('empty and limited libraries never suggest missing or duplicate items',()=>{
  for(let n=0;n<=3;n++){
    const ready=items.filter(canProbe).slice(0,n)
    assert.deepEqual(new Set(tonight(ready)),new Set(ready))
    assert.equal(tonight(ready).length,n)
  }
})
test('local calendar day selects a stable trio',()=>{
  const picks=h=>tonight(items,new Date(2026,11,31,h))
  assert.equal(new Set(picks(0)).size,3)
  assert.deepEqual(picks(0),picks(23))
  assert.notDeepEqual(picks(0),picks(24))
})

import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
test('entrance is linear, bounded and independent of the session deadline',()=>{
  assert.equal(FADE_IN,1.8)
  for (const [time,level] of [[-1,0],[0,0],[.9,.5],[1.8,1],[3600,1]]) {
    assert.equal(fadeIn(time),level)
  }
  const web=readFileSync(new URL('../sleep/app.mjs',import.meta.url),'utf8')
  assert.match(web,/linearRampToValueAtTime\(\.18,now\+FADE_IN\)/)
  assert.match(web,/s\.level\*fadeIn\(now - s\.intro\)/)
  const service=readFileSync(new URL('../ops/android-apps/app/src/sleep/java/kr/ojjuda/sleep/SleepService.java',import.meta.url),'utf8')
  assert.match(service,/Fade\.fadeIn/)
  assert.match(service,/setVolume\(GAIN\*level\*intro\)/)
})
test('reaches full video brightness and shares the start brightness with Android',()=>{
  assert.ok(START_BRIGHTNESS>=0.92 && START_BRIGHTNESS<=1)
  const web=readFileSync(new URL('../sleep/app.mjs',import.meta.url),'utf8')
  assert.match(web,/const brightness\s*=\s*START_BRIGHTNESS\s*\*\s*s\.level/)
  const android=readFileSync(new URL('../ops/android-apps/app/src/sleep/java/kr/ojjuda/sleep/LauncherActivity.java',import.meta.url),'utf8')
  assert.match(android,/float brightness=Fade\.START_BRIGHTNESS\*level;/)
})
test('natural color for 30 minutes, gentle warm grade over the next 30, then the same fade',()=>{
  for(const t of [0,60,1799.999,1800]) assert.equal(warmth(t),0)
  assert.ok(Math.abs(warmth(2700)-0.5)<1e-9)
  assert.equal(warmth(3600),1)
  for(let t=1801;t<=3600;t++) assert.ok(warmth(t)>=warmth(t-1))
  for(let t=1801;t<3600;t++) assert.ok(warmth(t)>warmth(t-1))
  for(const t of [3600,4000,5400]) assert.equal(warmth(t),1)
  assert.ok(MAX_WARM_ALPHA>0 && MAX_WARM_ALPHA<=0.25)
  assert.equal(fade(3600),1)
  assert.equal(fade(5400),0)
  const web=readFileSync(new URL('../sleep/app.mjs',import.meta.url),'utf8')
  assert.match(web,/const warmthLevel\s*=\s*MAX_WARM_ALPHA\s*\*\s*warmth\(now\s*-\s*s\.origin\)\s*\*\s*s\.level/)
  const css=readFileSync(new URL('../sleep/sleep.css',import.meta.url),'utf8')
  assert.match(css,/#warm\s*\{[^}]*pointer-events:none/)
  const html=readFileSync(new URL('../sleep/index.html',import.meta.url),'utf8')
  assert.match(html,/<div id="night" hidden><div id="warm"><\/div>/)
  const android=readFileSync(new URL('../ops/android-apps/app/src/sleep/java/kr/ojjuda/sleep/LauncherActivity.java',import.meta.url),'utf8')
  assert.match(android,/Fade\.MAX_WARM_ALPHA\s*\*\s*Fade\.warmth\(seconds\)\s*\*\s*level/)
  assert.match(android,/warm\.setClickable\(false\)/)
})
test('bumped cache versions clear older shell and recording caches',()=>{
  for(const name of ['index.html','standalone.mjs','app.mjs','media.mjs','manifest.webmanifest']){
    const versions=readFileSync(new URL('../sleep/'+name,import.meta.url),'utf8').replace(/\/shared\/brand\/dongji\.js\?v=\d+/g,'').match(/\?v=\d+/g)
    assert.deepEqual([...new Set(versions)],['?v=18'])
  }
  const offline=readFileSync(new URL('../sleep/offline.js',import.meta.url),'utf8')
  assert.match(offline,/sleep-shell-18/)
  assert.match(offline,/sleep-recordings-15/)
  assert.match(readFileSync(new URL('../sleep/media.mjs',import.meta.url),'utf8'),/sleep-recordings-15/)
  // The shared star shell must ask for the same sleep files.
  for(const file of ['sleep.html','index.html']){
    const page=readFileSync(new URL('../star/'+file,import.meta.url),'utf8')
    assert.match(page,/sleep\.css\?v=18/)
    assert.doesNotMatch(page,/sleep\.css\?v=13/)
  }
  assert.match(readFileSync(new URL('../star/navigation.js',import.meta.url),'utf8'),/sleep\/app\.mjs\?v=18/)
})
test('playback fills the screen without the Fullscreen API and releases orientation on exit',()=>{
  const web=readFileSync(new URL('../sleep/app.mjs',import.meta.url),'utf8')
  // Android Chrome and the TWA raise the immersive confirmation toast on requestFullscreen,
  // so the fixed #night overlay alone must cover the viewport.
  assert.doesNotMatch(web,/requestFullscreen|exitFullscreen|fullscreenElement|fullscreenchange/)
  const css=readFileSync(new URL('../sleep/sleep.css',import.meta.url),'utf8')
  assert.match(css,/\.sleep-ui #night \{[^}]*position:fixed; inset:0/)
  assert.match(web,/screen\.orientation\?\.lock\?\.\('landscape'\)\?\.catch\?\.\(\(\)=>\{\}\)/)
  assert.match(web,/screen\.orientation\?\.unlock\?\.\(\)/)
  const play=web.slice(web.indexOf('async function play(item)'),web.indexOf('night.oncontextmenu'))
  assert.match(play,/lockLandscape\(\)/)
  const stop=web.slice(web.indexOf('function stop(s, reason)'),web.indexOf('function tick(s)'))
  assert.match(stop,/unlockOrientation\(\)/)
  const android=readFileSync(new URL('../ops/android-apps/app/src/sleep/java/kr/ojjuda/sleep/LauncherActivity.java',import.meta.url),'utf8')
  assert.match(android,/import android\.content\.pm\.ActivityInfo;/)
  const showStage=android.slice(android.indexOf('private void showStage()'),android.indexOf('void layoutPortrait()'))
  assert.match(showStage,/setRequestedOrientation\(ActivityInfo\.SCREEN_ORIENTATION_SENSOR_LANDSCAPE\)/)
  const end=android.slice(android.indexOf('void end(boolean automatic)'))
  assert.match(end,/setRequestedOrientation\(ActivityInfo\.SCREEN_ORIENTATION_UNSPECIFIED\)/)
  assert.ok(end.indexOf('SCREEN_ORIENTATION_UNSPECIFIED')<end.indexOf('if (automatic)'))
})
test('Android sparse build contains current contract and catalogue',()=>{
  execFileSync('python3',[fileURLToPath(new URL('../ops/android-apps/scripts/sync_sleep.py',import.meta.url)),'--check'])
})
