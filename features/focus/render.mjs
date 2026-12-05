export const looks = [
  ['original','원본'], ['film','감성 필름'], ['mono','흑백'], ['comic','만화'], ['water','수채화'], ['night','야경']
];
export const ratios = [['원본','원본',0],['인스타','4:5',.8],['프로필','1:1',1],['배경화면','9:16',9/16],['썸네일','16:9',16/9],['배너','3:1',3]];
export function surface(w,h) {
  const c=document.createElement('canvas');
  c.width=Math.max(1, Math.round(w)); c.height=Math.max(1, Math.round(h)); return c;
}
export function dimensions(image) {return [image.naturalWidth || image.width, image.naturalHeight || image.height];}
export function frame(image,settings,edge) {
  const [width,height]=dimensions(image),ratio=ratios[settings.ratio][2]||width/height;
  const zoom=1+settings.zoom/100, w=Math.min(width,height*ratio)/zoom, h=w/ratio;
  const x=(width-w)*settings.x/100,y=(height-h)*settings.y/100, scale=Math.min(1,edge/Math.max(w,h));
  const c=surface(w*scale,h*scale), ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,x,y,w,h,0,0,c.width,c.height);return c;
}
export const defaults=()=>({look:'original',strength:80,exposure:0,contrast:0,saturation:0,warmth:0,ratio:0,zoom:0,x:50,y:50,reference:null,repair:null});
export function statistics(image){
  const source=frame(image,defaults(),96),data=source.getContext('2d').getImageData(0,0,source.width,source.height).data;
  const mean=[0,0,0],std=[0,0,0],n=data.length/4;
  for(let i=0;i<data.length;i+=4)for(let k=0;k<3;k++){mean[k]+=data[i+k];std[k]+=data[i+k]**2;}
  for(let k=0;k<3;k++){mean[k]/=n;std[k]=Math.sqrt(Math.max(1,std[k]/n-mean[k]**2));}
  return {mean,std};
}
export function develop(source,settings,baseStats){
  const c=surface(source.width,source.height),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0);
  const {look,strength,exposure,contrast,saturation,warmth,reference}=settings;
  if((look==='original'||!strength)&&!reference&&!exposure&&!contrast&&!saturation&&!warmth)return c;
  const {width:w,height:h}=c,picture=ctx.getImageData(0,0,w,h),pixels=picture.data;
  const stylized=look==='comic'||look==='water',src=stylized?new Uint8ClampedArray(pixels):pixels;
  const rad=Math.max(1,Math.round(Math.max(w,h)/750)), t=strength/100;
  const luminance=i=>(54*src[i]+183*src[i+1]+19*src[i+2])/256;
  const light=2**(exposure/90),slope=(100+contrast)/(100-contrast*.65),chroma=1+saturation/100;
  const gain=reference?reference.stats.std.map((v,k)=>Math.max(.6,Math.min(1.65,v/baseStats.std[k]))):null;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4,lum=luminance(i);let edge=0,shift=0;
    if(stylized){
      const rx=(y*w+Math.min(w-1,x+rad))*4,dy=(Math.min(h-1,y+rad)*w+x)*4;
      edge=Math.min(1,(Math.abs(luminance(rx)-lum)+Math.abs(luminance(dy)-lum))/73);
      shift=Math.round(lum/17)*17-lum;
    }
    let r=src[i],g=src[i+1],b=src[i+2];
    for(let k=0;k<3;k++){
      const v=src[i+k];let z=v;
      if(look==='film')z=(lum+(v-lum)*.83-128)*.91+(k===0?143:k===1?133:121);
      else if(look==='mono')z=(lum-124)*1.11+128;
      else if(look==='night')z=v+47*(1-lum/255)**2*Math.min(1,lum/45);
      else if(look==='comic')z=(lum+(v-lum)*.67+shift)*(1-.68*edge);
      else if(look==='water')z=((lum+(v-lum)*.81+.55*shift)*(1-.13*edge))*.86+(k===0?250:k===1?247:235)*.14;
      z=v+(z-v)*t;
      if(reference)z+=(reference.stats.mean[k]+(z-baseStats.mean[k])*gain[k]-z)*t;
      if(k===0)r=z;else if(k===1)g=z;else b=z;
    }
    const value=.2126*r+.7152*g+.0722*b;
    pixels[i]=((value+(r-value)*chroma)*light-128)*slope+128+warmth*.30;
    pixels[i+1]=((value+(g-value)*chroma)*light-128)*slope+128+warmth*.035;
    pixels[i+2]=((value+(b-value)*chroma)*light-128)*slope+128-warmth*.32;
  }
  ctx.putImageData(picture,0,0);return c;
}
