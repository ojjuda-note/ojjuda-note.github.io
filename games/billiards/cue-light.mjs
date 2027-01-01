import {potential} from './energy.mjs?v=2';
// All locations are world-space (table units). Limit the disturbance to felt
// under the shaft. The view matrix, balls, collision point and guides never warp.
export function lightCue(T,cloth,maple){
 const tip={value:new T.Vector4()},flux={value:new T.Vector4()},tint={value:new T.Color()};
 const shaft={value:new T.Vector4()};
 cloth.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{tip,flux,tint});
  shader.vertexShader='varying vec2 clothPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nclothPoint=position.xz;');
  shader.fragmentShader='varying vec2 clothPoint; uniform vec4 tip,flux; uniform vec3 tint;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
   vec2 warpUv=vMapUv;
   float bounce=0.;
   if(flux.x>0.){
    vec2 toCloth=clothPoint-tip.xy;
    float d=dot(toCloth,tip.zw);
    float s=dot(toCloth,vec2(tip.w,-tip.z));
    float v=length(vec2(s,d-clamp(d,0.,28.)));
    if(v<6.){
     float soft=1.-smoothstep(.1,5.9,v);
     float ripple=sin(5.*d+flux.y*19.+sin(s*7.));
     float fall=1.-smoothstep(12.,34.,d);
     float pulse=max(0.,1.-abs(fract(.028*d+flux.y*1.85)-.5)*4.);
     warpUv+=vec2(ripple*.0019,cos(s*3.+flux.y*12.)*.00095)*soft*flux.z*fall;
     bounce=soft*fall*flux.x*(.022+flux.w*(.075+.21*pulse+.04*ripple));
    }
   }
  `+T.ShaderChunk.map_fragment.replace(/\bvMapUv\b/g,'warpUv')).replace('#include <opaque_fragment>',
    'outgoingLight+=bounce*tint;\n#include <opaque_fragment>');
 };
 maple.onBeforeCompile=shader=>{
  shader.uniforms.fibre=shaft;
  shader.fragmentShader='uniform vec4 fibre;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   float streak=1.-smoothstep(0.,.125,abs(vMapUv.y-fibre.w));
   outgoingLight+=streak*streak*fibre.rgb;
   #include <opaque_fragment>`);
 };
 return (stick,d,s)=>{
  if(!stick.visible||!s.charge){
   flux.value.x=0;
   shaft.value.set(0,0,0,0);
   return
  }
  const level=potential(s.charge),{p,max,light,spark}=level,t=s.pulse;
  const len=Math.max(.001,Math.hypot(d.x,d.z));
  tip.value.set(stick.position.x,stick.position.z,d.x/len,d.z/len);
  flux.value.set(p*p,t%600,max?1:spark?.82:0,max?1:0);
  const c=tint.value.setHex(max?0x4be4ff:light);
  const intensity=.18+.59*p;
  const travel=(1.12-1.24*p)+.085*Math.sin(t*(1.8+3*p));
  shaft.value.set((.6+c.r)*intensity,(.48+c.g)*intensity,(.35+c.b)*intensity,
   max?1-(t*1.85%1):.11+.84*travel)
 }
}
