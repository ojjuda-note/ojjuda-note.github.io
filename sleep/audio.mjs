import {fade} from './core.mjs?v=2'

function noise(buffer, {voice,texture,eventsPerSec,root}) {
  const brown=voice==='brown'
  const rate=buffer.sampleRate
  const decay=Math.exp(-1/(rate*({drops:.024,surf:.8,gust:1.4,crackle:.012,ticks:.05}[texture])))
  const soft=texture==='surf'||texture==='gust'
  const pitch=texture==='drops'?5:2
  for(let ch=0;ch<2;ch++){
    const data=buffer.getChannelData(ch)
    let a=0,b=0,c=0,tail=0,phase=0,step=0
    const seam=buffer.sampleRate*3
    for(let i=0;i<data.length+seam;i++){
      const white=Math.random()*2-1
      a=.99886*a+white*.0555
      b=.963*b+white*.296
      c=.57*c+white*1.05
      if(Math.random()<eventsPerSec/rate){
        phase=0
        step=2*Math.PI*pitch*root*(.7+Math.random()*.6)/rate
        tail=.12*Math.random()
      }
      phase+=step
      tail*=decay
      const bed=brown?a*.24:(a+b+c+white*.18)*.11
      const value=soft?bed*(.65+tail*4):bed+tail*(texture==='crackle'?white:Math.sin(phase))
      const j=i%data.length
      data[j]=i<data.length?value:data[j]*j/seam+value*(1-j/seam)
    }
  }
}

function melody(buffer,{root,voice,bpm}) {
  const notes=[0,7,12,9,7,4,2,0,4,7,9,12,7,2,4,0]
  const partial={bell:2.7,box:3,felt:2,guitar:2,cello:1.5}[voice]
  const decay={bell:1,box:2,felt:1.6,guitar:2.4,cello:.9}[voice]
  // Render each distinct note once. A damped complex oscillator avoids
  // per-sample trig and its tail wraps into the start of the phrase.
  const waves=new Map()
  const rate=buffer.sampleRate
  const damp=Math.exp(-decay/rate)
  function noteWave(note){
    if(waves.has(note))return waves.get(note)
    const wave=new Float32Array(rate*4)
    for(const harmonic of [1,partial]){
      const angle=2*Math.PI*root*2**(note/12)*harmonic/rate
      const real=damp*Math.cos(angle), imag=damp*Math.sin(angle)
      let x=harmonic===1?1:.15, y=0
      for(let i=0;i<wave.length;i++){
        const t=i/rate
        wave[i]+=y*Math.min(1,t*(voice==='cello'?3:26),4-t)
        const next=x*real-y*imag
        y=x*imag+y*real
        x=next
      }
    }
    waves.set(note,wave)
    return wave
  }
  const left=buffer.getChannelData(0),right=buffer.getChannelData(1)
  notes.forEach((note,n)=>{
    const wave=noteWave(note)
    const l=.36+.06*Math.sin(n),r=.36+.06*Math.sin(n+1)
    let j=n*rate*60/bpm
    for(const value of wave){
      left[j]+=l*value
      right[j]+=r*value
      if(++j===buffer.length)j=0
    }
  })
}

export function sound(ctx,theme){
  const master=ctx.createGain()
  master.connect(ctx.destination)
  const now=ctx.currentTime
  master.gain.setValueAtTime(.18,now)
  master.gain.setValueAtTime(.18,now+3600)
  master.gain.exponentialRampToValueAtTime(.18*fade(5399.999),now+5399.999)
  master.gain.setValueAtTime(0,now+5400)
  const filter=ctx.createBiquadFilter()
  filter.frequency.value=theme.sound.lowpassHz
  const source=ctx.createBufferSource()
  const recipe=theme.sound
  const ambient=['pink','brown'].includes(recipe.voice)
  const buffer=ctx.createBuffer(2,48000*(ambient?recipe.pulse*2:16),48000)
  if(ambient){
    noise(buffer,recipe)
    const sway=ctx.createGain()
    sway.gain.value=.72
    const osc=ctx.createOscillator(),depth=ctx.createGain()
    osc.frequency.value=1/recipe.pulse
    depth.gain.value=.22
    osc.connect(depth).connect(sway.gain)
    osc.start()
    source.connect(sway).connect(filter)
  }else{
    melody(buffer,recipe)
    source.connect(filter)
  }
  source.buffer=buffer
  const fallback=ctx.createGain()
  filter.connect(fallback).connect(master)
  source.loop=true
  source.start()
  source.stop(now+5400)
  return {fallback,master}
}
