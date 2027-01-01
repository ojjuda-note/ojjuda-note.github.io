// The king's army is scenery. Only the front guards need the full rig.
// Three instanced levels share a vanishing point, a wave of turning soldiers
// and a wind direction. Troops in the haze are reduced to helmet silhouettes.
export function makeArmy(gl,projection,setupLens){
 const vertex=`#version 300 es
 precision highp float;
 precision highp int;
 ${projection}
 layout(location=0) in vec3 local;
 layout(location=1) in vec3 normal;
 layout(location=2) in float part;
 uniform vec4 field;
 uniform vec4 group; // front distance, rank pitch, files, number of rows
 out vec3 color;
 out vec2 offset;
 flat out int footprint;
 out float haze;
 float random(float n){return fract(sin(n*.8774+33.17)*1317.143);}
 float ease(float t){t=clamp(t,0.,1.);return t*t*(3.-2.*t);}
 void main(){
  float t=field.z;
  float id=float(gl_InstanceID);
  float col=mod(id,group.z),row=floor(id/group.z);
  float depth=group.x+row*group.y;
  float side=sign(col-(group.z-1.)*.5);
  float troop=floor(col/7.);
  float seed=id+group.x+troop*18.;
  float haste=random(seed);
  float jitter=random(seed+77.);
  float spread=(col-(group.z-1.)*.5)*(group.y*.71)+side*(3.+mod(row,2.)*1.4);
  spread+=floor(abs(col-group.z*.5)/7.)*side*group.y*.61;
  float panic=ease((t-.286-.073*haste-.023*sin(troop)-.043*jitter)/.085);
  float run=ease((t-.308-.063*haste-.031*jitter)/.39);
  float cycle=(t*134.+random(seed+25.)*6.28)*(1.+haste*.22);
  float stride=sin(cycle)*panic;
  float pitch=sin(cycle*2.)*panic;
  vec3 origin=vec3(field.xy+vec2(spread,-depth),0.);
  origin.x+=side*run*(118.+191.*haste)+run*25.*sin(seed);
  origin.y-=run*(158.+157.*jitter+depth*.65);
  origin.y+=1.96*jitter+2.*sin(t*17.+troop)*panic;
  origin.x+=(jitter-.5)*2.37;
  vec3 v=local,n=normal;
  float banner=step(.901,random(seed+129.));
  if(part==8.){
   v.x+=sin(t*32.+v.y*.47+v.z*.32)*1.16;
   if(banner<.5)v=vec3(0.,0.,8.);
  }
  if((part==7.||part==12.)&&banner<.5)v.z*=.81;
  footprint=part==11.?1:0;
  offset=v.xy*vec2(.184,.274);
  if(part==11.)v.z-=pitch*.41;
  if(part==2.||part==3.){
   float d=part==2.?1.:-1.;
   v.x+=d*stride*(6.-v.z)*.63;
   v.z+=max(0.,d*stride)*(6.-v.z)*.43;
  }
  if(part==4.)v.x+=(v.y>0.?1.:-1.)*(10.2-v.z)*.72*stride;
  float wait=(1.-panic)*sin(seed*13.31+t*22.3);
  v.x+=.027*wait*v.z;
  v.z+=.29*wait*smoothstep(4.,15.,v.z);
  if(part==7.||part==8.||part==12.)v.y+=(v.z-5.)*(.052*sin(seed+2.)+.107*stride);
  float angle=1.57+side*3.14159*panic+.24*run*sin(seed)+.075*jitter;
  float c=cos(angle),s=sin(angle);
  mat2 spin=mat2(c,s,-s,c);
  v.x+=panic*.24*v.z;
  v.xy=spin*v.xy;n.xy=spin*n.xy;
  v.z+=.41*pitch;
  vec3 world=origin+v*(.84+.20*jitter);
  vec3 team=field.w<.5?vec3(.078,.33,.73):vec3(.78,.122,.124);
  vec3 pigment=team;
  if(part==1.)pigment=vec3(.19,.165,.162);
  if(part==2.||part==3.)pigment=vec3(.105,.075,.071);
  if(part==4.)pigment=vec3(.23,.17,.13);
  if(part==5.)pigment=vec3(.94,.633,.345);
  if(part==10.)pigment=vec3(.166,.122,.078);
  if(part==6.)pigment=vec3(.82,.519,.168);
  if(part==7.)pigment=vec3(.28,.176,.097);
  if(part==12.)pigment=vec3(.783,.656,.468);
  if(part==8.){
   pigment=team*1.28;
   offset=vec2((local.y+7.49)/4.24,(local.z-20.)/3.);
   footprint=2;
  }
  if(part==1.&&jitter>.64)pigment=mix(team,pigment,.44);
  if(part==9.)pigment=mix(team,vec3(.19,.15,.12),haste);
  float lit=max(0.,dot(normalize(n),normalize(vec3(-.6,-.64,.9))));
  color=pigment*(.59+.7*lit)*(.9+.27*haste);
  haze=clamp(1.-exp(-depth*.00138)+run*.42,0.,1.);
  gl_Position=projectPoint(world);
 }`;
 const fragment=`#version 300 es
 precision highp float;
 in vec3 color;
 in vec2 offset;
 flat in int footprint;
 in float haze;
 out vec4 pixel;
 void main(){
  if(footprint==1){
   float weight=1.-smoothstep(.05,1.,dot(offset,offset));
   if(weight<.015)discard;
   pixel=vec4(.17,.074,.025,weight*.59*(1.-haze));
  }else{
   vec3 paint=color;
   if(footprint==2){
    float hem=smoothstep(.8,.95,max(abs(offset.x),abs(offset.y)));
    float trim=1.-smoothstep(.021,.13,abs(length(offset*vec2(1.33,1.))-.52));
    paint=mix(paint,vec3(.967,.643,.259),max(hem*.62,trim*.69));
   }
   pixel=vec4(mix(paint,vec3(.785,.572,.408),haze*.9),1.);
  }
 }`;
 const program=gl.createProgram();
 for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const shader=gl.createShader(type);
  gl.shaderSource(shader,source);gl.compileShader(shader);gl.attachShader(program,shader);
  gl.deleteShader(shader);
 }
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
  const problem=gl.getProgramInfoLog(program)+gl.getAttachedShaders(program).map(s=>gl.getShaderInfoLog(s)).join(' ');
  gl.deleteProgram(program);throw Error(problem);
 }
 const lens=setupLens(gl,program);
 const field=gl.getUniformLocation(program,'field'),group=gl.getUniformLocation(program,'group');
 const vals=[],ind=[];
 function face(a,b,c,d,n,kind){
  const k=vals.length/7;
  for(const p of [a,b,c,d])vals.push(...p,...n,kind);
  ind.push(k,k+1,k+2,k,k+2,k+3);
 }
 function column(x,y,z,r,w,h,cap,kind,sides=6){
  const p=(i,top)=>[x+(top?cap:1)*r*Math.cos(i*2*Math.PI/sides),y+(top?cap:1)*w*Math.sin(i*2*Math.PI/sides),z+(top?h:0)];
  for(let i=0;i<sides;i++){
   const a=(i+.5)*2*Math.PI/sides;
   face(p(i,0),p(i+1,0),p(i+1,1),p(i,1),[Math.cos(a),Math.sin(a),1-cap],kind);
  }
 }
 const groups=[];
 for(let lod=0;lod<3;lod++){
  const start=ind.length;
  if(lod===0){
   for(const s of [-1,1]){
    column(0,1.03*s,.1,1,1.04,5.87,1.21,s<0?2:3,4);
    column(.14,2.78*s,6.1,1.14,1.03,4.14,.98,4,4);
   }
   column(0,0,4,2.31,3.02,3.56,.75,0);
   column(0,0,7.43,2.17,2.77,.59,1,6);
   column(0,0,7.98,2.06,2.63,3.57,1.2,0);
   column(.22,0,11.45,1.96,2.05,2.16,1,5);
   for(const side of [-1,1]){
    const y=.72*side;
    face([2.33,y-.36,12.17],[2.33,y+.36,12.17],[2.33,y+.36,12.65],[2.33,y-.36,12.65],[1,0,0],10);
    column(.18,side*2.77,9.68,1.61,1.18,1.46,.44,6,5);
   }
   column(0,0,3.91,2.4,3.18,.61,.99,6);
   column(0,0,11.16,2.01,2.7,.48,.96,6);
   column(0,0,16.03,.55,.56,1.72,.53,0);
   face([2.83,-.92,9.51],[2.83,0,8.57],[2.83,.92,9.51],[2.83,0,10.45],[1,0,0],6);
   column(0,0,13.45,2.49,2.46,1.41,.81,1);
   column(0,0,14.84,2.02,2.03,1.44,.19,1);
   column(0,0,13.45,2.51,2.53,.48,1,6);
  }else if(lod===1){
   column(0,0,.3,1.59,2.12,11.59,1.31,9,4);
   column(0,0,11.84,2.36,2.44,4.22,.23,1,4);
  }else{
   face([0,-2.74,3],[0,2.74,3],[0,1.75,13],[0,-1.75,13],[1,0,1],9);
   face([0,-1.86,13],[0,1.86,13],[0,.44,16],[0,-.44,16],[1,0,1],1);
  }
  if(lod<2){
   face([-5.6,-3.8,.06],[5.6,-3.8,.06],[5.6,3.8,.06],[-5.6,3.8,.06],[0,0,1],11);
   column(1.43,-3.25,1,.22,.22,23,1,7,3);
   column(1.43,-3.25,24,.72,.72,3,.01,12,3);
   face([1.4,-3.25,23],[1.4,-3.25,16.7],[1.4,-11.73,17.36],[1.4,-11.73,23],[1,0,0],8);
  }
  groups.push({offset:start*2,count:ind.length-start});
 }
 const vao=gl.createVertexArray(),vertices=gl.createBuffer(),indices=gl.createBuffer();
 gl.bindVertexArray(vao);
 gl.bindBuffer(gl.ARRAY_BUFFER,vertices);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vals),gl.STATIC_DRAW);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ind),gl.STATIC_DRAW);
 for(let i=0;i<3;i++){
  gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===2?1:3,gl.FLOAT,false,28,i*12);
 }
 gl.bindVertexArray(null);
 function draw(view){
  gl.useProgram(program);lens(view);gl.uniform4fv(field,view.field);gl.bindVertexArray(vao);
  function ranks(lod,from,gap,files,rows){
   const {count,offset}=groups[lod];
   gl.uniform4f(group,from,gap,files,rows);
   gl.drawElementsInstanced(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,offset,files*rows);
  }
  ranks(0,34,12.4,28,9);
  ranks(1,149,13.2,72,16);
  ranks(2,365,14,156,48);
  gl.bindVertexArray(null);
 }
 function dispose(){
  gl.deleteVertexArray(vao);gl.deleteBuffer(vertices);gl.deleteBuffer(indices);gl.deleteProgram(program);
 }
 return {draw,dispose};
}
