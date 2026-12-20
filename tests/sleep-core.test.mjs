import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fade,Session,tonight} from '../sleep/core.mjs'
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
test('nine categories, working fallback and honest media provenance',()=>{
  const minimum={'비':15,'바다·물':15,'바람·자연':15,'불·따뜻함':10,'실내·생활':15,'명상·종교':10,'자장가·연주':10,'성경 낭독':5,'동화책 낭독':5}
  assert.ok(items.length>=100)
  assert.equal(new Set(items.map(i=>i.id)).size,items.length)
  for(const [key,n] of Object.entries(minimum))assert.ok(items.filter(i=>i.category===key).length>=n)
  for(const i of items){
    assert.ok(i.id && i.title && minimum[i.category])
    assert.equal(i.kind,i.category.endsWith('낭독')?'narration':'loop')
    assert.equal(i.source,i.media.audio?'media':'synth')
    for(const url of Object.values(i.media))assert.equal(new URL(url).protocol,'https:')
    if(i.source==='synth')assert.doesNotMatch(i.title,/실녹음|실사|4K|성우/i)
    assert.ok(i.visual.seed && i.visual.motion && i.visual.palette[0]==='#000000')
    assert.match(i.sound.voice,/^(pink|brown|felt|box|guitar|cello|bell)$/)
    assert.ok(i.sound.bpm===60 && i.sound.lowpassHz<=6000 && i.sound.root>0 && i.sound.pulse>0)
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
test('Android sparse build contains current contract and catalogue',()=>{
  execFileSync('python3',[fileURLToPath(new URL('../ops/android-apps/scripts/sync_sleep.py',import.meta.url)),'--check'])
})
