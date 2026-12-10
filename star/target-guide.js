import {angles,altaz,bearing,clamp,dot,project} from './astro.js';

export const depthText=alt=>'지평선 아래 '+(Math.abs(alt)<.5?'1° 미만':Math.round(Math.abs(alt))+'°');

export function locateMarker(local,cam,w,h,scale,box) {
 const {az,alt}=angles(local),below=alt<0;
 const xy=v=>project(v,cam,w/2,h/2,scale);
 const inside=p=>p&&p[0]>=box.left&&p[0]<=box.right&&p[1]>=box.top&&p[1]<=box.bottom;
 const pos=xy(local),horizonVec=altaz(az,0),horizon=below?xy(horizonVec):null;
 if(inside(pos))return {point:pos,kind:'target',horizon:inside(horizon)?horizon:null};
 if(inside(horizon))return {point:horizon,kind:'horizon'};
 const v=below?horizonVec:local;
 const dx=dot(v,cam[0]),dy=-dot(v,cam[1]);
 const angle=Math.hypot(dx,dy)<1e-6?Math.PI:Math.atan2(dy,dx);
 const cx=(box.left+box.right)/2,cy=(box.top+box.bottom)/2;
 const k=Math.min((box.right-cx)/Math.max(1e-8,Math.abs(Math.cos(angle))),
                  (box.bottom-cy)/Math.max(1e-8,Math.abs(Math.sin(angle))));
 return {point:[cx+k*Math.cos(angle),cy+k*Math.sin(angle)],kind:'edge',angle};
}

export function targetGuide(root,viewport,panel,toolbar,redraw){
 const pin=root.querySelector('.target-pin'),label=root.querySelector('.target-label');
 let topInset=110,panelTop=Infinity;
 const measure=()=>{
  const base=viewport.getBoundingClientRect().top;
  topInset=toolbar.getBoundingClientRect().bottom-base+20;
  panelTop=panel.hidden?Infinity:panel.getBoundingClientRect().top-base-16;
  redraw();
 };
 const ro=new ResizeObserver(measure);
 for(const node of [viewport,panel,toolbar])ro.observe(node);
 return (obj,name,cam,w,h,scale,ctx,discRadius=0)=>{
  if(!obj){root.hidden=true;return;}
  const top=Math.min(topInset,h*.4),bottom=Math.max(top+14,Math.min(panelTop,h-60));
  const box={left:18,right:Math.max(32,w-48),top,bottom};
  const m=locateMarker(obj.local,cam,w,h,scale,box);
  const [x,y]=m.point,{alt,az}=angles(obj.local);
  root.hidden=false;root.dataset.kind=m.kind;root.toggleAttribute('data-below',alt<0);
  pin.style.transform='translate('+x+'px,'+y+'px) rotate('+(m.angle||0)+'rad)';
  if(m.horizon){
   const [hx,hy]=m.horizon;
   ctx.save();ctx.strokeStyle='rgba(255,213,161,.78)';ctx.lineWidth=1.25;
   ctx.setLineDash([2,4]);ctx.beginPath();ctx.moveTo(hx,hy);ctx.lineTo(x,y);ctx.stroke();
   ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(hx-5,hy);ctx.lineTo(hx+5,hy);ctx.stroke();ctx.restore();
  }
  const ringRadius=m.kind==='target'&&discRadius?discRadius+4:0;
  if(ringRadius)pin.style.setProperty('--moon-ring',ringRadius+'px');
  else pin.style.removeProperty('--moon-ring');
  const detail=m.kind==='edge'?'화면 밖 · '+bearing(az):alt<0?depthText(alt):'';
  const caption=name+(detail?' · '+detail:'');
  if(label.textContent!==caption)label.textContent=caption;
  const half=label.offsetWidth/2+6;
  label.style.left=clamp(x,half,Math.max(half,w-half))+'px';
  const gap=ringRadius?ringRadius+4:15,above=ringRadius?y-gap-label.offsetHeight:y-34;
  label.style.top=(above<top-10?y+gap:above)+'px';
 };
}
