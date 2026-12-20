export function scene(canvas, {seed, motion, palette}) {
  const c = canvas.getContext('2d')
  const color = palette[1]
  const still = document.createElement('canvas')
  const g = still.getContext('2d')
  let w,h,x,y,r
  function resize() {
    const scale = Math.min(devicePixelRatio, 2)
    w = still.width = canvas.width = Math.round(canvas.clientWidth * scale)
    h = still.height = canvas.height = Math.round(canvas.clientHeight * scale)
    x = w * (.35 + (seed%7)*.05)
    y = h * .29
    r = Math.min(w,h)*(.065 + seed%5*.009)
    const light = g.createRadialGradient(x,y,0,x,y,6*r)
    light.addColorStop(0,color+'a0')
    light.addColorStop(.38,color+'35')
    light.addColorStop(1,'#000')
    g.fillStyle = '#000'
    g.fillRect(0,0,w,h)
    g.fillStyle = light
    g.fillRect(0,0,w,h)
    g.fillStyle = color
    g.beginPath()
    g.arc(x,y,r,0,Math.PI*2)
    g.fill()
    for(let j=0;j<4;j++){
      g.fillStyle=['#32170d','#210e07','#100603','#030100'][j]
      g.beginPath()
      g.moveTo(0,h)
      for(let i=0;i<=w+3;i+=3){
        const a=i/w*9+seed+j*16
        g.lineTo(i,h*(.45+j*.053+.05*Math.sin(a)+.022*Math.cos(a*2.8)+.004*Math.sin(a*17)))
      }
      g.lineTo(w,h)
      g.fill()
    }
  }
  resize()
  return {resize, draw(t){
    c.drawImage(still,0,0)
    c.fillStyle=c.strokeStyle=color
    c.lineWidth=Math.max(1,r*.009)
    for(let i=1;i<=130;i++){
      const a=i*73.17+seed
      const u=(a*.717)%1, v=(a*.317)%1
      const phase=t*(.22+v)+a
      c.globalAlpha=.12+.1*Math.cos(phase)
      if(motion==='rain'){
        const b=h*((v+t*(.18+.18*u))%1)
        c.beginPath(); c.moveTo(u*w,b);c.lineTo(u*w-r*.04,b+r*.28);c.stroke()
      }else if(motion==='tide'){
        c.fillRect(x+(u-.5)*r*(1+4*v)+Math.sin(phase)*r*.3,h*(.65+v*.35),r*.24,1+v)
      }else if(motion==='halo' && i<=5){
        c.beginPath();c.arc(x,y,r*(1+(i+t*.09)%5),0,Math.PI*2);c.stroke()
      }else{
        const rise=motion==='ember'?.08:motion==='glow'?.016:0
        const drift=motion==='drift'?.024:0
        c.beginPath()
        c.arc(w*((u+t*drift)%1),h*(1-(v+rise*t)%1)+r*.12*Math.sin(phase),
          Math.max(.8,r*u*(motion==='glow'?.08:.023)),0,Math.PI*2)
        c.fill()
      }
    }
    c.globalAlpha=1
  }}
}
