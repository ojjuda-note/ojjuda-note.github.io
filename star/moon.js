import {clamp,dot,project} from './astro.js';

const tau=2*Math.PI;
export function moonInView(moon,cam,w,h,scale,aboveTerrain,minRadius=0){
 if(moon.local[2]<=0||!aboveTerrain(moon.local))return null;
 const p=project(moon.local,cam,w/2,h/2,scale);
 if(!p)return null;
 const depth=1+dot(moon.local,cam[2]);
 const r=Math.max(scale*moon.angularRadius/depth,minRadius);
 if(p[0]+r<0||p[0]-r>w||p[1]+r<0||p[1]-r>h)return null;
 // The differential of the chart projection includes device roll and off-axis rotation.
 const n=moon.northOnDisk,k=dot(n,cam[2])/depth;
 const rotation=Math.atan2(dot(n,cam[0])-k*dot(moon.local,cam[0]),dot(n,cam[1])-k*dot(moon.local,cam[1]));
 return {x:p[0],y:p[1],r,rotation};
}
export function simpleMoon(ctx,moon,r){
 const [sx,sy,sz]=moon.sunOnDisk;
 ctx.save();ctx.rotate(Math.atan2(-sy,sx));
 ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.fillStyle='#0a0e15';ctx.fill();
 ctx.beginPath();ctx.arc(0,0,r,-Math.PI/2,Math.PI/2);
 const terminatorRadius=Math.abs(sz)*r;
 if(terminatorRadius>1e-6)ctx.ellipse(0,0,terminatorRadius,r,0,Math.PI/2,sz>0?Math.PI*1.5:-Math.PI/2,sz<0);
 else ctx.lineTo(0,-r);
 ctx.closePath();ctx.fillStyle='#edeae1';ctx.fill();ctx.restore();
}

async function pixels(url){
 const image=new Image();image.src=url;await image.decode();
 const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
 return ctx.getImageData(0,0,canvas.width,canvas.height);
}

// The disc is drawn lunar-north-up and rotated once during composition.
// Slopes in the relief map are the eastward/northward rise per unit ground distance.
export function shadeRows(image,start,end,moon,color,relief){
 const size=image.width,dst=image.data,w=color.width,h=color.height,rgb=color.data;
 const [right,up,front]=moon.surface,[sx,sy,sz]=moon.sunOnSurface;
 const heights=relief?.data,rw=relief?.width,rh=relief?.height;
 const radius=size/2,earthshine=.022*(1-moon.sunOnDisk[2])*.5;
 for(let row=start;row<end;row++){
  const y=(radius-row-.5)/radius;
  const half=Math.sqrt(1-y*y)*radius;
  for(let col=Math.max(0,Math.floor(radius-half));col<Math.min(size,Math.ceil(radius+half));col++){
   const x=(col+.5-radius)/radius,r2=x*x+y*y;
   if(r2>=1)continue;
   const z=Math.sqrt(1-r2);
   const nx=x*right[0]+y*up[0]+z*front[0],ny=x*right[1]+y*up[1]+z*front[1],nz=x*right[2]+y*up[2]+z*front[2];
   const u=.5+Math.atan2(ny,nx)/tau,v=.5-Math.asin(clamp(nz,-1,1))/Math.PI;
   const tex=(Math.min(h-1,Math.floor(v*h))*w+(Math.floor(u*w)%w))*4;
   const solar=sx*nx+sy*ny+sz*nz;
   let incidence=solar;
   if(heights&&solar>-.075){
    const offset=(Math.min(rh-1,Math.floor(v*rh))*rw+(Math.floor(u*rw)%rw))*4;
    const east=(heights[offset]-128)/127,north=(heights[offset+1]-128)/127;
    const parallel=Math.max(.001,Math.hypot(nx,ny));
    const sunEast=(-ny*sx+nx*sy)/parallel,sunNorth=sz*parallel-(nx*sx+ny*sy)*nz/parallel;
    incidence=(solar-east*sunEast-north*sunNorth)/Math.sqrt(1+east*east+north*north);
   }
   // Lunar regolith backscatters light. Keep limb detail even when the Moon is full.
   const lit=Math.max(0,incidence)*clamp((solar+.04)/.04,0,1);
   const gain=earthshine+1.34*Math.sqrt(lit*(.26+.74/(lit+z+.001)));
   const i=(row*size+col)*4;
   dst[i]=rgb[tex]*gain;dst[i+1]=rgb[tex+1]*gain;dst[i+2]=rgb[tex+2]*gain;
   dst[i+3]=255*clamp((1-Math.sqrt(r2))*radius,0,1);
  }
 }
}

export function lunarRenderer(refresh){
 let color,relief,loading,reliefLoading,reliefFailed=false,mapTile,detailTile,job=0;
 let retryAfter=0;
 function load(){
  if(!color&&!loading&&Date.now()>retryAfter){
   loading=pixels('./assets/lunar-surface.webp').then(map=>{color=map;refresh();})
    .catch(()=>{retryAfter=Date.now()+30000;}).finally(()=>{loading=null;});
  }
 }
 function loadRelief(){
  if(!relief&&!reliefLoading&&!reliefFailed)reliefLoading=pixels('./assets/lunar-slopes.webp').then(map=>{
   relief=map;refresh();
  }).catch(()=>{reliefFailed=true;}).finally(()=>{reliefLoading=null;});
 }
 function raster(size){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');return {canvas,ctx,image:ctx.createImageData(size,size)};
 }
 function tileForMap(moon){
  if(mapTile?.moon!==moon){
   const t=raster(80);shadeRows(t.image,0,80,moon,color);t.ctx.putImageData(t.image,0,0);mapTile={moon,canvas:t.canvas};
  }
  return mapTile.canvas;
 }
 function detail(moon,size){
  loadRelief();
  if(detailTile?.moon===moon&&detailTile.size===size&&detailTile.relief===relief)return detailTile.canvas;
  const id=++job,t=raster(size),entry={moon,size,relief,canvas:detailTile?.canvas};
  detailTile=entry;let row=0;
  function step(){
   if(id!==job)return;
   const until=performance.now()+6;
   do{const end=Math.min(row+8,size);shadeRows(t.image,row,end,moon,color,relief);row=end;}while(row<size&&performance.now()<until);
   if(row<size){requestAnimationFrame(step);return;}
   t.ctx.putImageData(t.image,0,0);entry.canvas=t.canvas;refresh();
  }
  requestAnimationFrame(step);return entry.canvas;
 }
 function paint(ctx,moon,disc,style,detailSize=0){
  ctx.save();ctx.translate(disc.x,disc.y);ctx.rotate(disc.rotation);
  if(style==='realistic')load();
  if(style==='realistic'&&color){
   const tile=(detailSize&&detail(moon,detailSize))||tileForMap(moon);
   ctx.drawImage(tile,-disc.r,-disc.r,2*disc.r,2*disc.r);
  }else simpleMoon(ctx,moon,disc.r);
  ctx.restore();
 }
 return {paint,release(){++job;detailTile=null;}};
}
