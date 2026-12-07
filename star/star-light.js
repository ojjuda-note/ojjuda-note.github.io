// Point-spread profiles. A narrow core and soft wings keep stars point-like as the map zooms.
import {clamp} from './astro.js';

const tints=[[178,204,255],[214,227,255],[248,244,229],[255,205,166]];
const cell=64, steps=21;
export function createStarBrush(){
 const atlas=document.createElement('canvas');
 atlas.width=steps*cell;atlas.height=tints.length*cell;
 const g=atlas.getContext('2d'),pixels=g.createImageData(atlas.width,atlas.height);
 const crops=[];
 for(let level=0;level<steps;level++){
  const mag=level*.5-2;
  const energy=10**(-.19*(mag-1));
  const width=.77+.46*Math.min(1.6,energy);
  const extent=Math.min(cell/2,Math.ceil(2*(3+4*Math.min(3,energy))));
  crops.push(extent);
  for(let color=0;color<tints.length;color++){
   for(let y=cell/2-extent;y<cell/2+extent;y++)for(let x=cell/2-extent;x<cell/2+extent;x++){
    const r2=((x+.5-cell/2)**2+(y+.5-cell/2)**2)/4;
    const core=energy*(1+r2/(width*width))**-2.15;
    const halo=.041*energy**1.28*Math.exp(-r2/(5+4*energy));
    const luminance=core+halo, alpha=1-Math.exp(-2.15*luminance);
    const neutral=clamp(luminance*.6,0,.80),off=4*((color*cell+y)*atlas.width+level*cell+x);
    for(let k=0;k<3;k++)pixels.data[off+k]=tints[color][k]+(255-tints[color][k])*neutral;
    pixels.data[off+3]=Math.round(255*alpha);
   }
  }
 }
 g.putImageData(pixels,0,0);
 return function paint(ctx,x,y,magnitude,color,zoomFactor,visibility){
  if(visibility<=.018)return false;
  const level=clamp(Math.round((magnitude+2)*2),0,steps-1),r=crops[level];
  const size=r*zoomFactor;
  ctx.globalAlpha=visibility;
  ctx.drawImage(atlas,level*cell+cell/2-r,color*cell+cell/2-r,2*r,2*r,x-size/2,y-size/2,size,size);
  return true;
 };
}
const solidColors=tints.map(rgb=>'rgb('+rgb.join(',')+')');
export function paintSimpleStar(ctx,x,y,magnitude,color,zoomFactor,visibility){
 if(visibility<=.018)return false;
 const radius=clamp(2.25-.255*magnitude,.52,2.9)*zoomFactor;
 ctx.globalAlpha=visibility*clamp(1.12-.075*magnitude,.45,1);
 ctx.fillStyle=solidColors[color];
 ctx.beginPath();
 if(magnitude<1.5){
  const tip=radius*1.4;
  ctx.moveTo(x,y-tip);ctx.lineTo(x+tip,y);ctx.lineTo(x,y+tip);ctx.lineTo(x-tip,y);ctx.closePath();
 }else{
  ctx.arc(x,y,radius,0,2*Math.PI);
 }
 ctx.fill();return true;
}
export function colorIndex(bv){
 if(bv<.05)return 0;
 if(bv<.5)return 1;
 return bv<1.15?2:3;
}
