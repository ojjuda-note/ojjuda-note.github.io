// All locations are world-space (table units). Limit the disturbance to felt
// under the shaft. The view matrix, balls, collision point and guides never warp.
export function lightCue(T,cloth,maple){
 const tip={value:new T.Vector4()},flux={value:new T.Vector4()},tint={value:new T.Color()};
 const shaft={value:new T.Vector4()};
 const pools={value:new T.Vector4()},exposure={value:0},switchOn={value:-1};
 cloth.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{tip,flux,tint,pools,exposure,switchOn});
  shader.vertexShader='varying vec2 clothPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nclothPoint=(modelMatrix*vec4(transformed,1.)).xz;');
  shader.fragmentShader='varying vec2 clothPoint; uniform vec4 tip,flux,pools; uniform vec3 tint; uniform float exposure,switchOn;\n'+shader.fragmentShader;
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
    `
    if(exposure>0.){
     vec2 a=clothPoint-pools.xy,b=clothPoint-pools.zw;
     float r2=min(dot(a,a),dot(b,b));
     vec2 spread=1.-smoothstep(vec2(0.),vec2(156.),vec2(dot(a,a),dot(b,b)));
     float broad=1.-(1.-spread.x)*(1.-spread.y);
     float core=1.-smoothstep(1.4,24.,r2);
     outgoingLight*=1.+exposure*(.57*broad-.24);
     outgoingLight+=exposure*(core*.068+broad*.023)*vec3(1.,.83,.42);
    }
    if(switchOn>=0.){
     vec3 lit=smoothstep(vec3(.09,.31,.53),vec3(.21,.43,.65),vec3(switchOn));
     vec3 distanceToBulb=vec3(32.,0.,-32.)+clothPoint.y;
     vec3 lobe=exp(-distanceToBulb*distanceToBulb*.0032);
     float edge=1.-smoothstep(9.,36.,abs(clothPoint.x));
     outgoingLight*=.48+.52*switchOn;
     outgoingLight+=vec3(.11,.21,.16)*edge*dot(lobe,lit)*(1.-smoothstep(.73,1.,switchOn));
    }
    outgoingLight+=bounce*tint;
    #include <opaque_fragment>`);
 };
 maple.onBeforeCompile=shader=>{
  shader.uniforms.fibre=shaft;
  shader.fragmentShader='uniform vec4 fibre;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   float streak=1.-smoothstep(0.,.125,abs(vMapUv.y-fibre.w));
   outgoingLight+=streak*streak*fibre.rgb;
   #include <opaque_fragment>`);
 };
 return (stick,d,s,pool,amount=0,motion)=>{
  switchOn.value=s.stage?.name==='door'?s.stage.u:-1;
  exposure.value=pool?amount:0;
  if(pool)pools.value.set(...pool);
  if(!stick.visible||!s.charge){
   flux.value.x=0;
   shaft.value.set(0,0,0,0);
   return
  }
  const {p,max,light,spark}=motion.level,t=s.pulse;
  const len=Math.max(.001,Math.hypot(d.x,d.z));
  tip.value.set(stick.position.x,stick.position.z,d.x/len,d.z/len);
  flux.value.set(p*p,t%600,max?1:spark?.82:0,max?1:0);
  const c=tint.value.setHex(max?0x4be4ff:light);
  const intensity=.18+.59*p;
  const travel=(1.12-1.24*p)+.085*Math.sin(motion.grain);
  shaft.value.set((.6+c.r)*intensity,(.48+c.g)*intensity,(.35+c.b)*intensity,
   max?1-(t*1.85%1):.11+.84*travel)
 }
}

// Illuminate an aligned pocket only when the straight first contact is
// reachable. This is a lighting cue, not a prediction of a successful pot.
export function matchPools(s,guide,holes){
 if(!s.matchLight||s.online||s.block)return;
 const targets=s.balls.filter(b=>!b.out&&(s.carom?
  (s.balls.length===4?b.n>=2:b.n!==s.balls[s.cue||0].n):b.n===s.rule));
 const [a,b]=targets;
 if(!a)return;
 if(s.carom)return b?[a.x,a.z,b.x,b.z]:undefined;
 const local=[a.x,a.z,a.x,a.z];
 if(guide?.q?.hit!==a||guide.short||!guide.object)return local;
 const dx=a.x-guide.q.x,dz=a.z-guide.q.z,r=Math.hypot(dx,dz);
 if(!(r>.001))return local;
 const x=dx/r,z=dz/r;
 for(const [hx,hz] of holes){
  const u=hx-a.x,v=hz-a.z,d=x*u+z*v;
  if(d<=0||Math.abs(x*v-z*u)>1.65)continue;
  const blocked=s.balls.some(ball=>{
   if(ball===a||ball.out||!ball.n)return false;
   const i=ball.x-a.x,j=ball.z-a.z,along=x*i+z*j;
   return along>0&&along<d&&Math.abs(x*j-z*i)<(s.embedded?2.2:2.24)
  });
  if(!blocked)return [a.x,a.z,hx,hz]
 }
 return local
}
