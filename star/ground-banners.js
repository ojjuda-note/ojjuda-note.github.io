// Inverse stereographic projection gives a quadratic inequality for points
// beneath a chosen altitude. Its maximum over the banner rectangle must be <= 0.
export function entirelyOnGround(box, width, height, scale, camera, ceiling) {
 const right=camera[0][2], up=camera[1][2], forward=camera[2][2];
 const curvature=forward+ceiling;
 function maximum(lo,hi,axis) {
  const at=p=>2*axis*p-curvature*p*p;
  if(curvature>0) return at(Math.min(hi,Math.max(lo,axis/curvature)));
  return Math.max(at(lo),at(hi));
 }
 const x0=(box.x-width/2)/scale, x1=x0+box.width/scale;
 const y1=(height/2-box.y)/scale, y0=y1-box.height/scale;
 return forward-ceiling+maximum(x0,x1,right)+maximum(y0,y1,up)<=0;
}

// Measure free strips at the chosen width so the whole card group can grow
// between the terrain edge and the compass, even when the phone is tilted.
function largestGroundSlot(x, span, view, controls) {
 const {width,height,scale,camera,ceiling}=view;
 const step=4, start=Math.round(height*.34);
 let top=0, bestHeight=0, bestTop=0;
 for(let y=start;y+step<=height-10;y+=step) {
  const overlaps=controls.some(b=>x<b.right&&x+span>b.left&&y<b.bottom&&y+step>b.top);
  const safe=!overlaps&&entirelyOnGround({x:x-2,y:y-2,width:span+4,height:step+4},width,height,scale,camera,ceiling);
  if(!safe){top=0;continue;}
  if(!top)top=y;
  const available=y+step-top;
  if(available>bestHeight){bestHeight=available;bestTop=top;}
 }
 return {x,top:bestTop,width:span,height:bestHeight};
}

export function bannerLayout(view, controls, count = 6) {
 const {width}=view, gap=5;
 const mobile=width<700;
 const span=Math.min(width-20,mobile?510:780);
 const slots=[largestGroundSlot((width-span)/2,span,view,controls)];
 if(width>=840){
  const sideWidth=Math.min(356,Math.max(272,(width-780)/2-20));
  for(const x of [12,width-sideWidth-12])slots.push(largestGroundSlot(x,sideWidth,view,controls));
 }
 let best=null;
 for(const slot of slots){
  const singleRow=mobile&&count===5&&slot.width>=300;
  const columns=singleRow?count:slot.width<460?2:slot.width<680?3:Math.min(count,6), rows=Math.ceil(count/columns);
  const available=(slot.height-(rows-1)*gap)/rows;
  if(available<12)continue;
  // Keep the grid compact and stable as the horizon moves. At small sizes shrink
  // the entire composition so lettering and illustrations keep their proportions.
  const maxRow=rows>=3?46:rows===2?50:54;
  const rowHeight=Math.min(maxRow, Math.max(36,available*.9));
  const gridHeight=rows*rowHeight+(rows-1)*gap;
  const size=Math.min(1,slot.height*.96/gridHeight);
  // A tilted or short screen may only fit tiny, unreadable links.
  if(size<.9 || (singleRow && rowHeight*size<48))continue;
  const cardWidth=(slot.width-(columns-1)*gap)/columns;
  const area=cardWidth*rowHeight*size*size;
  if(best&&best.area>=area)continue;
  best={area,slot,columns,rowHeight,size,compact:cardWidth<188,
   x:slot.x+slot.width*(1-size)/2,y:slot.top+(slot.height-gridHeight*size)/2};
 }
 return best;
}

export function groundBanners(view, strip, controls, redraw) {
 const mask=strip.parentElement,forecast=mask.querySelector('#skyForecast');
 const count=Math.max(1,strip.children.length);
 let blockers=[],previous='';
 const measure=()=>{
  const bounds=view.getBoundingClientRect();
  blockers=controls.map(el=>el.getBoundingClientRect()).filter(b=>b.width&&b.height)
   .map(b=>({left:b.left-bounds.left-5,top:b.top-bounds.top-5,right:b.right-bounds.left+5,bottom:b.bottom-bounds.top+5}));
  redraw();
 };
 const observer=new ResizeObserver(measure);
 for(const el of [view,...controls])observer.observe(el);
 document.fonts?.ready.then(measure);
 measure();
 return (width,height,scale,camera,ceiling,clear)=>{
  const box=clear?bannerLayout({width,height,scale,camera,ceiling},blockers,count):null;
  const key=box?[width,height,box.slot.x,box.slot.top,box.slot.width,box.slot.height].join(','):'hidden';
  if(key===previous)return;
  previous=key;
  if(box){
   const {slot,x,size}=box;
   let y=box.y,rowHeight=box.rowHeight;
   if(forecast){
    const rows=Math.ceil(count/box.columns);
    const tight=rows===1&&slot.height>=88&&slot.height<104;
    if(tight)rowHeight=44;
    const grid=(rows*rowHeight+(rows-1)*5)*size;
    const room=slot.height-grid,needed=tight?44:50;
    if(forecast.hidden!==(room<needed))forecast.hidden=room<needed;
    if(!forecast.hidden){
     forecast.style.height=tight?'40px':'44px';
     const spare=room-needed;
     const top=slot.top+spare*.36;
     y=top+needed+spare*.34;
     forecast.style.top=top.toFixed(1)+'px';
     forecast.style.width=Math.min(slot.width,490)+'px';
     forecast.style.left=(slot.x+slot.width/2)+'px';
    }
   }
   // The mask follows the actual terrain immediately, including during an
   // animated resize or a fast tilt. Sky and map controls stay unobstructed.
   mask.style.clipPath='inset('+slot.top+'px '+(width-slot.x-slot.width)+'px '+(height-slot.top-slot.height)+'px '+slot.x+'px)';
   strip.style.width=slot.width+'px';
   strip.style.setProperty('--columns',box.columns);
   strip.dataset.columns=String(box.columns);
   strip.style.setProperty('--card-height',rowHeight.toFixed(2)+'px');
   strip.style.setProperty('--banner-x',x.toFixed(2)+'px');
   strip.style.setProperty('--banner-y',y.toFixed(2)+'px');
   strip.style.setProperty('--banner-scale',size.toFixed(4));
   strip.style.opacity='1';
   strip.toggleAttribute('data-compact',box.compact);
   strip.toggleAttribute('data-visible',true);
   strip.inert=false;
  }else{
   if(forecast&&!forecast.hidden)forecast.hidden=true;
   mask.style.clipPath='inset(50%)';
   strip.style.opacity='0';
   strip.style.setProperty('--banner-scale','.36');
   strip.removeAttribute('data-visible');
   strip.inert=true;
  }
 };
}
