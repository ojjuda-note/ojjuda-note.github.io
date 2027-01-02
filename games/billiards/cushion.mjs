// The rail nose is fixed at the solver boundary at rest, with a small,
// local displacement away from the ball as the rubber loads and releases.
// Inputs are recorded impact energy and age. No physics is read back here.
export function cushionLoad(mark){
 if(mark.kind!=='rail'||mark.q<=0||mark.q>=.62)return 0;
 const q=mark.q/.62,peak=.055+.33*Math.min(1,mark.energy)**.72;
 return peak*(q<.21?Math.sin(q/.21*Math.PI/2):Math.cos((q-.21)/.79*Math.PI/2)**3)
}
export function railSegments(carom){
 const result=[];
 for(const sign of [-1,1]){
  result.push({side:false,sign,start:carom?-25:-22.3,end:carom?25:22.3});
  if(carom)result.push({side:true,sign,start:-50,end:50});
  else for(const t of [-25,25])result.push({side:true,sign,start:t-22.4,end:t+22.4})
 }
 return result
}
// Section measured from the inner edge. The third entry controls the
// broad light falloff on the undercut and the thin ridge on the top seam.
const section=[
 [.38,-.04,.27],[.2,.47,.52],[.025,.973,.84],[0,1.12,1.08],[.026,1.22,1.18],
 [.12,1.32,1.07],[.28,1.393,.98],[.78,1.46,.93],[1.34,1.485,1],
 [1.405,1.47,.74],[1.45,1.49,1.11],[1.664,1.48,.85],[1.67,-.035,.54]
];
export function railShape(T,carom,compact=false){
 const xyz=[],weights=[],colors=[],indices=[];
 const hue=new T.Color(carom?0x166599:0x07645b);
 for(const {side,sign,start,end} of railSegments(carom)){
  const offset=xyz.length/3,m=section.length,n=Math.ceil((end-start)*(compact?1:2));
  const reverse=side?sign<0:sign>0;
  const triangle=(a,b,c)=>reverse?indices.push(a,c,b):indices.push(a,b,c);
  for(let i=0;i<=n;i++){
   const u=i/n;
   for(const [d,h,c] of section){
    // Angle the leather-facing ends, without moving the exposed nose.
    const trim=carom?0:Math.min(.87,d*.51);
    const along=start+trim+u*(end-start-2*trim);
    const across=sign*((side?25:50)+d);
    xyz.push(side?across:along,h,side?along:across);
    const soft=sign*(1-d/1.68)**2;
    weights.push(side?soft:0,side?0:soft);
    colors.push(hue.r*c,hue.g*c,hue.b*c)
   }
   if(i===n)break;
   for(let j=0;j<m-1;j++){
    const a=offset+i*m+j,b=a+m;
    triangle(a,b,a+1);triangle(a+1,b,b+1)
   }
  }
  for(let j=1;j<m-1;j++){
   triangle(offset,offset+j,offset+j+1);
   const finish=offset+n*m;
   triangle(finish,finish+j+1,finish+j)
  }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 geo.setAttribute('yieldDirection',new T.Float32BufferAttribute(weights,2));
 geo.setIndex(indices);geo.computeVertexNormals();return geo
}
export function cushionMesh(T,scene,carom,receiveShadow,compact=false){
 const dents=Array.from({length:4},()=>new T.Vector4());
 const cover=new T.MeshPhongMaterial({side:T.DoubleSide,vertexColors:true,specular:0x092120,shininess:22});
 cover.onBeforeCompile=shader=>{
  shader.uniforms.compression={value:dents};
  shader.vertexShader='uniform vec4 compression[4]; attribute vec2 yieldDirection;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   float loading=0.;
   for(int i=0;i<4;i++){
    vec4 contact=compression[i];
    if(contact.w>0.){
     vec2 separation=position.xz-contact.xy;
     float localYield=1.-smoothstep(0.,contact.z,dot(separation,separation));
     loading=max(loading,contact.w*localYield);
    }
   }
   transformed.xz+=loading*yieldDirection;
   transformed.y+=loading*.24*length(yieldDirection);
  `)
 };
 const cushion=new T.Mesh(railShape(T,carom,compact),cover);
 cushion.receiveShadow=receiveShadow;
 scene.add(cushion);
 return marks=>{
  let n=0;
  if(marks)for(const mark of marks){
   const depth=cushionLoad(mark);
   if(!depth)continue;
   dents[n++].set(mark.x,mark.z,(1.75+1.34*mark.energy)**2,depth);
   if(n===4)break
  }
  for(;n<4;n++)dents[n].w=0
 }
}
export function flatCushion(g,marks,cloth){
 if(!marks?.length)return;
 for(const mark of marks){
  const depth=cushionLoad(mark);
  if(!depth)continue;
  g.save();g.translate(mark.x,mark.z);g.rotate(mark.angle);
  g.beginPath();g.moveTo(.045,-2.15);g.bezierCurveTo(-1.39*depth,-.93,-1.39*depth,.93,.045,2.15);
  // The current path survives restore(). Clip with the dent, then
  // extend the table's gradient in table coordinates, as on the felt.
  // Its furthest point is 2.151 units from the contact at any angle.
  g.restore();
  g.save();g.clip();g.fillStyle=cloth;
  g.fillRect(mark.x-2.2,mark.z-2.2,4.4,4.4);g.restore()
 }
}
