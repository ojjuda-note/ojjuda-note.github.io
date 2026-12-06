import {clamp,rad} from './astro.js';
import {smooth} from './sky-light.js';

const zenith=[.022,.033,.055],horizonColor=[.077,.088,.112];
const vert='attribute vec2 p; varying vec2 pos; void main(){pos=p;gl_Position=vec4(p,0.,1.);}';
const frag=`precision highp float;
varying vec2 pos;
uniform vec2 size;
uniform float scale, dust, moonlight;
uniform mat3 camera,sky;
uniform vec3 zenith,horizon,moon;
uniform sampler2D galaxy,land;
void main(){
 vec2 p=pos*size*.5/scale;float q=dot(p,p);vec3 world=camera*vec3(2.*p,1.-q)/(1.+q);
 vec3 star=sky*world;float pi=3.14159265;
 float altitude=asin(clamp(world.z,-1.,1.))/pi*180.;
 float ra=atan(star.y,star.x),dec=asin(clamp(star.z,-1.,1.));
 vec3 mw=texture2D(galaxy,vec2(fract(.25-ra/(2.*pi)),.5-dec/pi)).rgb;
 float haze=exp(-max(altitude,0.)/14.);
 float towardMoon=pow(max(0.,dot(moon,world)),12.);
 vec3 bg=mix(zenith,horizon,haze);
 bg+=moonlight*(.22+towardMoon)*vec3(.09,.11,.16);
 bg+=mw*dust*(.23+.72*smoothstep(-1.,19.,altitude))/(1.+1.5*moonlight*towardMoon);
 float az=atan(world.x,world.y)/(2.*pi);
 vec4 terrain=texture2D(land,vec2(fract(az),clamp((15.-(altitude+8.7)*1.7)/33.,0.,1.)));
 if(altitude<.13)bg=mix(bg,terrain.rgb,terrain.a);
 gl_FragColor=vec4(bg,1.);
}`;

// The ESO panorama includes a photographed planet at RA 349.59°, Dec −3.88°.
// Its photographic halo must not overlap the independently positioned live sky.
function historicalPlanetPatch(im){
 const pxPerDegree=im.width/360;
 const cx=(.25-349.59/360+1)%1*im.width,cy=(.5+3.88/180)*im.height;
 const radius=1.65*pxPerDegree,inner=1.02*pxPerDegree;
 const x=Math.floor(cx-radius),y=Math.floor(cy-radius);
 const patch=document.createElement('canvas');
 patch.width=Math.ceil(cx+radius)-x;patch.height=Math.ceil(cy+radius)-y;
 const g=patch.getContext('2d');
 g.drawImage(im,x,y,patch.width,patch.height,0,0,patch.width,patch.height);
 // The local sky around this exposure is 1/255 in all three channels.
 const mask=g.createRadialGradient(cx-x,cy-y,inner,cx-x,cy-y,radius);
 mask.addColorStop(0,'rgb(1,1,1)');mask.addColorStop(1,'rgba(1,1,1,0)');
 g.fillStyle=mask;g.fillRect(0,0,patch.width,patch.height);
 return {patch,x,y};
}

export function makeBackdrop(canvas,galaxy,horizon){
 const gl=canvas.getContext('webgl',{alpha:false,antialias:false,powerPreference:'low-power'});
 if(!gl)return fallback(canvas,galaxy,horizon);
 const program=gl.createProgram();
 for(const [type,code] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
  const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
  gl.attachShader(program,s);
 }
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
 const names=['size','scale','camera','sky','zenith','horizon','moon','dust','moonlight'];
 const u=Object.fromEntries(names.map(n=>[n,gl.getUniformLocation(program,n)]));
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
 const attr=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
 let galaxyTexture=gl.createTexture();
 function uploadSky(im){
  if(!galaxyTexture)galaxyTexture=gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,galaxyTexture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,im);
  const {patch,x,y}=historicalPlanetPatch(im);
  gl.texSubImage2D(gl.TEXTURE_2D,0,x,y,gl.RGB,gl.UNSIGNED_BYTE,patch);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
 }
 gl.uniform3fv(u.zenith,zenith);gl.uniform3fv(u.horizon,horizonColor);
 uploadSky(galaxy);gl.uniform1i(gl.getUniformLocation(program,'galaxy'),0);
 gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,horizon);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.uniform1i(gl.getUniformLocation(program,'land'),1);
 function draw(w,h,scale,cam,basis,light){
  if(!galaxyTexture)uploadSky(galaxy);
  const dpr=Math.min(devicePixelRatio||1,1.5,2000/Math.max(w,h));
  const width=Math.max(1,Math.round(w*dpr)),height=Math.max(1,Math.round(h*dpr));
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  gl.viewport(0,0,width,height);gl.uniform2f(u.size,w,h);gl.uniform1f(u.scale,scale);
  gl.uniformMatrix3fv(u.camera,false,cam.flat());gl.uniformMatrix3fv(u.sky,false,basis.flat());
  gl.uniform3fv(u.moon,light.moon.local);
  gl.uniform1f(u.dust,light.dust);gl.uniform1f(u.moonlight,light.moonlight);
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
 }
 draw.suspend=()=>{if(galaxyTexture)gl.deleteTexture(galaxyTexture);galaxyTexture=null;};
 const maxSize=gl.getParameter(gl.MAX_TEXTURE_SIZE);
 if(maxSize>=2048){
  draw.setDetail=uploadSky;
  draw.detailSrc=maxSize>=4096&&(navigator.deviceMemory??4)>=4?'./assets/milkyway-detail.webp':'./assets/milkyway-medium.webp';
 }
 return draw;
}

function pixels(im,cleanSky=false){
 const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);
 if(cleanSky){const {patch,x,y}=historicalPlanetPatch(im);g.drawImage(patch,x,y);}
 return {w:c.width,h:c.height,p:g.getImageData(0,0,c.width,c.height).data};
}
function fallback(canvas,galaxy,horizon){
 const ctx=canvas.getContext('2d'),terrain=pixels(horizon);
 let mw=pixels(galaxy,true);
 const lunar=[.09,.11,.16],tau=2*Math.PI;
 let img;
 function draw(w,h,scale,cam,basis,light){
  if(!mw)mw=pixels(galaxy,true);
  const ratio=Math.min(.8,640/w,560/h),width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio));
  if(!img||width!==canvas.width||height!==canvas.height){canvas.width=width;canvas.height=height;img=ctx.createImageData(width,height);}
  const data=img.data,m=light.moon.local;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const px=((x+.5)*w/width-w/2)/scale,py=(h/2-(y+.5)*h/height)/scale,q=px*px+py*py,k=1/(1+q);
   const component=i=>(2*px*cam[0][i]+2*py*cam[1][i]+(1-q)*cam[2][i])*k;
   const a=component(0),b=component(1),c=component(2),alt=Math.asin(clamp(c,-1,1))/rad;
   const eq=i=>a*basis[0][i]+b*basis[1][i]+c*basis[2][i];
   const ra=Math.atan2(eq(1),eq(0)),dec=Math.asin(clamp(eq(2),-1,1));
   const mi=4*(Math.min(mw.h-1,Math.floor((.5-dec/Math.PI)*mw.h))*mw.w+Math.floor(((1.25-ra/tau)%1)*mw.w));
   const ti=4*(clamp(Math.floor((15-(alt+8.7)*1.7)/33*terrain.h),0,terrain.h-1)*terrain.w+Math.floor(((1+Math.atan2(a,b)/tau)%1)*terrain.w));
   const opacity=alt<.13?terrain.p[ti+3]/255:0,haze=Math.exp(-Math.max(0,alt)/14);
   const towardMoon=Math.max(0,a*m[0]+b*m[1]+c*m[2])**12,moon=light.moonlight*(.22+towardMoon);
   const band=light.dust*(.23+.72*smooth(-1,19,alt))/(1+1.5*light.moonlight*towardMoon);
   const i=4*(y*width+x);
   for(let ch=0;ch<3;ch++){
    const sky=zenith[ch]+(horizonColor[ch]-zenith[ch])*haze+moon*lunar[ch];
    data[i+ch]=(255*sky+mw.p[mi+ch]*band)*(1-opacity)+terrain.p[ti+ch]*opacity;
   }
   data[i+3]=255;
  }
  ctx.putImageData(img,0,0);
 }
 draw.suspend=()=>{mw=null;img=null;};
 draw.setDetail=im=>{mw=pixels(im,true);};
 draw.detailSrc='./assets/milkyway-medium.webp';
 return draw;
}
