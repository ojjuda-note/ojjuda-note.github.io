import {fade} from './core.mjs?v=1'

function noise(buffer, brown) {
  for(let ch=0;ch<2;ch++){
    const data=buffer.getChannelData(ch)
    let a=0,b=0,c=0
    const seam=buffer.sampleRate*3
    for(let i=0;i<data.length+seam;i++){
      const white=Math.random()*2-1
      a=.99886*a+white*.0555
      b=.963*b+white*.296
      c=.57*c+white*1.05
      const value=brown?a*.24:(a+b+c+white*.18)*.11
      const j=i%data.length
      data[j]=i<data.length?value:data[j]*j/seam+value*(1-j/seam)
    }
  }
}

function melody(buffer,{root,voice,bpm}) {
  const notes=[0,7,12,9,7,4,2,0,4,7,9,12,7,2,4,0]
  const partial={bell:2.7,box:3,felt:2,guitar:2,cello:1.5}[voice]
  const decay={bell:1,box:2,felt:1.6,guitar:2.4,cello:.9}[voice]
  for(let ch=0;ch<2;ch++){
    const data=buffer.getChannelData(ch)
    notes.forEach((note,n)=>{
      const frequency=root*2**(note/12)
      for(let i=0;i<buffer.sampleRate*4;i++){
        const t=i/buffer.sampleRate
        const p=2*Math.PI*frequency*t
        const env=Math.min(1,t*(voice==='cello'?3:26),4-t)*Math.exp(-decay*t)
        data[(i+n*buffer.sampleRate*60/bpm)%data.length]+=
          (.36+.06*Math.sin(n+ch))*env*(Math.sin(p)+.15*Math.sin(p*partial))
      }
    })
  }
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
  filter.connect(master)
  const source=ctx.createBufferSource()
  const recipe=theme.sound
  const ambient=['pink','brown'].includes(recipe.voice)
  const buffer=ctx.createBuffer(2,48000*(ambient?recipe.pulse*2:16),48000)
  if(ambient){
    noise(buffer,recipe.voice==='brown')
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
  source.loop=true
  source.start()
  source.stop(now+5400)
  return {source,master}
}
