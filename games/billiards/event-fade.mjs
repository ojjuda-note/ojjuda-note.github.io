// Presentation time only. Never filter a table, gameplay control or parent.
// Soft focus eases away to pixel-sharp art and stays there for half the cut.
export function clarity(u){
 const x=Math.min(1,Math.max(0,Math.min(u/.24,(1-u)/.26)));
 return x*x*(3-2*x)
}
export function focusArt(el,amount,radius=4){
 const v=Math.max(0,Math.min(1,amount));
 const opacity=v.toFixed(3),blur=radius*(1-v);
 const filter=blur<.04?'none':'blur('+blur.toFixed(2)+'px)';
 if(el.style.opacity!==opacity)el.style.opacity=opacity;
 if(el.style.filter!==filter)el.style.filter=filter
}
// Leave enough room for a complete gesture after the fade-in. Keep one
// normalized playhead for sound cues, discoveries and animated poses.
export function screenTime(type,slow=true){
 switch(type){
  case 'crow':return slow?5700:2700;
  case 'comic':return slow?5900:3700;
  case 'win':return slow?6650:4400;
  case 'applause':return slow?6000:4100;
  case 'seats':return slow?5500:3600;
  case 'reaction':return slow?5200:3400;
  case 'run':return slow?5000:3400;
  case 'award':return slow?5400:3700;
  default:return slow?4800:3200
 }
}
