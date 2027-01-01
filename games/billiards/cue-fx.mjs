// The energy envelope is continuous until full charge. Bolts are reserved for MAX.
export function envelope(force){
 const p=Math.min(1,Math.max(0,force||0));
 return {p,count:p?Math.ceil(2+34*p*p):0,speed:1.6+7.8*p,
  radius:.28+1.36*p,glow:.08+.74*p*p,dust:p?Math.ceil(5+48*p*p):0,max:p===1}
}
const shades=[0xfff8e6,0xffffff,0x64daff,0x348eff,0xa765ff,0xffb733,0x92ecff,0xe7ffff];
export function chargeColor(p){
 const steps=[0,.2,.4,.6,.8,.9,.99,1];
 let i=1;while(i<7&&p>steps[i])i++;
 const t=(p-steps[i-1])/(steps[i]-steps[i-1]);
 let rgb=0;
 for(const shift of [16,8,0]){
  const a=(shades[i-1]>>shift)&255,b=(shades[i]>>shift)&255;
  rgb|=Math.round(a+(b-a)*t)<<shift
 }
 return rgb
}
// Express the offset in the plane normal to the cue, then intersect the
// shaft axis with the sphere. The same point drives the last stroke and dust.
export function tipPoint(origin,angle,[side=0,top=0,lift=0]){
 const sn=Math.sin(angle),cs=Math.cos(angle),e=lift?lift*Math.PI/180:Math.atan(.079);
 const dy=Math.sin(e),flat=Math.cos(e),dx=-sn*flat,dz=cs*flat;
 const offset=side*.7,rise=top*.7,depth=Math.sqrt(1.12**2-offset**2-rise**2);
 const back=flat*depth-dy*rise;
 return {x:origin.x+cs*offset-sn*back,h:1.12+dy*depth+flat*rise,z:origin.z+sn*offset+cs*back,dx,dy,dz}
}
export function plume([side=0,top=0,lift=0],age,p){
 // The first grains leave after 15 ms. Rotate the fan toward the side
 // of the strike, more sharply as the cue is raised for a masse shot.
 const t=Math.min(1,Math.max(0,(age*17-.9)/16.1)),u=t*(2-t);
 const slip=lift>0&&lift<8&&top<-.90001;
 return {t,u,sweep:slip?(side<0?-1:1)*1.18:side*(.48+lift/65*u),
  rise:top*(.44+.89*p),width:slip?.23:1,span:(.4+3.2*p)*u}
}
export function cueFX(T,scene,stick,texture){
 const mist=texture(96,96,g=>{
  const f=g.createRadialGradient(48,48,0,48,48,48);
  for(const [p,v] of [[0,1],[.12,.86],[.32,.37],[.64,.085],[1,0]])f.addColorStop(p,'rgba(255,255,255,'+v+')');
  g.fillStyle=f;g.fillRect(0,0,96,96)
 });
 const halo=new T.Sprite(new T.SpriteMaterial({map:mist,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
 stick.add(halo);halo.position.y=.12;
 const contactGlow=halo.clone();contactGlow.material=halo.material.clone();scene.add(contactGlow);
 const wave=new T.Mesh(new T.RingGeometry(.93,1,64),new T.MeshBasicMaterial({
  color:0xa8f4ff,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide
 }));
 wave.rotation.x=-Math.PI/2;scene.add(wave);
 const beads=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending}),56);
 const arc=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,5),new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending}),100);
 const pose=new T.Object3D(),color=new T.Color(),up=new T.Vector3(0,1,0),prev=new T.Vector3(),next=new T.Vector3(),delta=new T.Vector3();
 for(const m of [beads,arc]){stick.add(m);m.frustumCulled=false}
 const dust=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:mist,transparent:true,depthWrite:false}),56);
 dust.frustumCulled=false;scene.add(dust);
 let warmed=false;
 const set=(m,i,c)=>{pose.updateMatrix();m.setMatrixAt(i,pose.matrix);m.setColorAt(i,color.setHex(c))};
 const finish=(m,n)=>{m.count=n;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true};
 return function draw(s,camera){
  halo.visible=beads.visible=arc.visible=dust.visible=wave.visible=contactGlow.visible=false;
  if(!warmed&&stick.visible&&!s.charge&&!s.chalk){
   // Some mobile drivers link the instance-colour and sprite variants only
   // on a real draw. Submit transparent, sub-pixel primitives once at entry.
   warmed=true;
   if(!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
    pose.scale.setScalar(.00001);
    for(const m of [beads,dust,arc]){
     m.visible=true;m.material.opacity=0;set(m,0,0xffffff);finish(m,1)
    }
    halo.visible=wave.visible=true;
    halo.material.opacity=wave.material.opacity=0;
    halo.scale.setScalar(.00001)
   }
  }
  if(s.charge&&stick.visible){
   const {p,count,speed,radius,glow,max}=envelope(s.charge),t=s.pulse;
   halo.visible=beads.visible=true;
   const energy=chargeColor(p);
   halo.material.color.setHex(energy);
   const c=s.balls[s.cue||0];
   contactGlow.visible=true;contactGlow.position.set(c.x,1.08,c.z);
   contactGlow.material.color.setHex(max?0x39dfff:energy);
   contactGlow.material.opacity=glow*(max?.79:.38);
   contactGlow.scale.setScalar(3.2+6*p);
   halo.material.opacity=glow*(.94+.06*Math.sin(t*speed));
   halo.scale.setScalar((1.4+5.8*p)*(max?1.43:1));
   beads.material.opacity=.25+p*.68;
   for(let i=0;i<count;i++){
    const u=1-((i*.618034+t*speed*.09)%1),a=i*2.4+t*speed+u*4,r=.26+radius*u;
    pose.position.set(Math.sin(a)*r,.15+u*(2+9*p),Math.cos(a)*r);
    pose.rotation.set(a,0,.3*Math.sin(a));pose.scale.setScalar((.032+.08*p)*(1.25-u*.55));pose.scale.y*=1.7;
    set(beads,i,max?(i%3?0x60dfff:0xf1ffff):(i%3?energy:0xffefec))
   }
   finish(beads,count);
   if(max){
    arc.visible=true;arc.material.opacity=1;let n=0;
    for(let j=0;j<3;j++){
     const lead=j===0?Math.min(9.5,stick.position.distanceTo(contactGlow.position)-1.1):0;
     prev.set(0,-lead,0);
     for(let i=1;i<=30;i++){
      const f=i/30,a=j*2.094+f*10+t*6+.34*Math.sin(i*39+t*19);
      const r=.34+Math.sin(f*Math.PI)*(.88+.51*Math.sin(i*637+t*14));
      next.set(r*Math.sin(a),f*(12+j*2+lead)-lead,r*Math.cos(a));
      delta.subVectors(next,prev);pose.position.lerpVectors(prev,next,.5);
      const w=j===0?.068:.044;
      pose.scale.set(w,delta.length()+.04,w);pose.quaternion.setFromUnitVectors(up,delta.normalize());
      set(arc,n++,j===0?0xb7ffff:j===1?0x4ccaff:0x857aff);prev.copy(next)
     }
    }
    finish(arc,n)
   }
  }
  if(s.chalk){
   const cloud=strikeCloud(s.chalk);
   if(!cloud)return;
   const {origin,flash,tip,max,p,waveRadius,waveOpacity,opacity,n}=cloud;
   if(flash>0){
    contactGlow.visible=true;
    contactGlow.position.set(tip.x,tip.h,tip.z);
    contactGlow.material.color.setHex(max?0xd4ffff:0xfff3cb);
    contactGlow.material.opacity=flash;
    contactGlow.scale.setScalar(1.65+2.8*p)
   }
   if(waveOpacity){
    wave.visible=true;wave.position.set(origin.x,.065,origin.z);
    wave.material.color.setHex(max?0x71edff:chargeColor(p));
    wave.scale.setScalar(waveRadius);
    wave.material.opacity=waveOpacity
   }
   dust.visible=true;dust.material.opacity=opacity;
   pose.quaternion.copy(camera.quaternion);
   grains(cloud,1,(i,x,y,z,size)=>{
    pose.position.set(x,y,z);
    pose.scale.setScalar(size);
    set(dust,i,i%4===0?0x689cde:max?0xc6f6ff:0xb1daff)
   });
   finish(dust,n)
  }
 }
}

// Both views use the shot clock, including paused and scrubbed replays.
// At 60 Hz the powder starts at 15 ms and the brief glint at 30 ms.
export function strikeCloud({origin,angle,power,contact,age}){
 const {dust:n,p,max}=envelope(power),fan=plume(contact,age,p);
 const {t,u}=fan;
 if(!n||!t||t>=1)return null;
 const phase=(age*17-1.8)/5.1;
 const flash=phase>0&&phase<1?(.12+.58*p)*Math.sin(Math.PI*phase)**2:0;
 const waveOpacity=p>.38&&phase>=0&&age<.72?p*p*(1-age/.72)**2:0;
 return {origin,angle,age,tip:tipPoint(origin,angle,contact),p,max,n,fan,flash,
  waveRadius:1.14+(max?9:6)*p*u,waveOpacity,opacity:(.34+.65*p)*(1-t)**1.45}
}
function grains({age,angle,tip,p,n,fan},stride,emit){
 const {x,h,z}=tip,{u,t,sweep,width,rise,span}=fan,sn=Math.sin(angle),cs=Math.cos(angle);
 for(let i=0;i<n;i+=stride){
  const a=i*2.39996,r=span*(.25+(i*17%29)/34);
  const left=(Math.sin(a)*width+sweep)*r,back=(.25+Math.cos(a)*.68)*r;
  const height=h+u*((.4+p*2.6)*((i*37%53)/53)+rise)-t*t*1.3;
  const size=(i%4?.26:1.08)*(.55+p)*(1+age*.95);
  emit(i,x+cs*left-sn*back,Math.max(.1,height),z+sn*left+cs*back,size)
 }
}

// The flat table samples at most fourteen grains, with no extra canvas or timer.
export function flatStrike(g,chalk,rotation){
 const cloud=strikeCloud(chalk);
 if(!cloud)return;
 const {origin,tip,flash,waveOpacity,waveRadius,opacity,max,p,n}=cloud;
 g.save();
 if(waveOpacity){
  g.globalAlpha=waveOpacity*.7;
  g.lineWidth=.12;g.strokeStyle=max?'#91ecff':'#'+chargeColor(p).toString(16).padStart(6,'0');
  g.beginPath();g.arc(origin.x,origin.z,waveRadius,0,2*Math.PI);g.stroke()
 }
 if(flash){
  const r=.68+1.28*p;
  const f=g.createRadialGradient(tip.x,tip.z,0,tip.x,tip.z,r);
  f.addColorStop(0,max?'#e2ffff':'#fff7dd');f.addColorStop(1,'#fffbe700');
  g.globalAlpha=flash;g.fillStyle=f;
  g.beginPath();g.arc(tip.x,tip.z,r,0,2*Math.PI);g.fill()
 }
 g.globalAlpha=opacity;
 const sn=Math.sin(rotation),cs=Math.cos(rotation);
 grains(cloud,Math.ceil(n/14),(i,x,y,z,size)=>{
  const height=(y-tip.h)*.26;
  g.fillStyle=i%3===0?'#88b6e9':max?'#d7ffff':'#cce4ff';
  g.beginPath();g.arc(x-sn*height,z-cs*height,.06+.09*size,0,2*Math.PI);g.fill()
 });
 g.restore()
}
