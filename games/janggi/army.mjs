// The king's army is scenery. Only the front guards need the full rig.
// Three instanced levels share a vanishing point, a wave of turning soldiers
// and a wind direction. Troops in the haze are reduced to helmet silhouettes.
export function linkArmy(gl,projection){
 const vertex=`#version 300 es
 precision highp float;
 precision highp int;
 ${projection}
 layout(location=0) in vec3 local;
 layout(location=1) in vec3 normal;
 layout(location=2) in float part;
 uniform vec4 field;
 uniform int era;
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
  float transit=0.;
  if(era==2){
   transit=ease((t-.332-.053*haste-.023*jitter-.033*min(1.,95./depth))/.097);
   // Files curve into the visible aperture. Distant soldiers vanish in
   // staggered beams; nobody flies above the gate or past the horizon.
   vec3 exitPort=vec3(field.xy+vec2(-29.+(jitter-.5)*15.,-93.),40.+11.*haste);
   origin=mix(origin,exitPort,transit);
   origin.z*=transit;
  }else if(era==1){
   origin.z+=run*(22.+39.*haste)+sin(run*8.)*haste*5.;
  }else if(era==3){
   origin.x=mix(origin.x,field.x-26.,run*.816);
  }
  vec3 v=local,n=normal;
  float banner=step(.901,random(seed+129.));
  // The ignitions ripple backwards with the panic wave, not all at once.
  float powered=panic*ease((t-.303-.046*haste)/.067);
  if(part==17.)v.z=mix(4.69,v.z,powered*(.97+.21*sin(cycle*2.)));
  if(part==18.)v.y+=.13*sin(seed+t*19.)*max(0.,v.z-14.);
  if(part==8.){
   v.x+=sin(t*32.+v.y*.47+v.z*.32)*1.16;
   if(banner<.5)v=vec3(0.,0.,8.);
  }
  if((part==7.||part==12.)&&banner<.5)v.z*=.81;
  footprint=part==11.?1:0;
  offset=v.xy*vec2(.184,.274);
  if(part==11.){
   v.z-=pitch*.41;
   v.xy*=1.-smoothstep(.25,14.,origin.z);
  }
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
  // The head turns first. Each rank then faces its route: open flanks,
  // the castle gate or the fleet's escape aperture.
  bool inward=era==2||era==3;
  float route=inward?sign(-27.-spread):side;
  bool head=local.z>11.5&&part!=7.&&part!=8.&&part!=12.;
  float turn=head?panic+.51*panic*(1.-panic):panic;
  float arc=inward?2.65:2.49;
  float angle=1.5708-route*arc*turn+.19*run*sin(seed)+.075*jitter;
  float c=cos(angle),s=sin(angle);
  mat2 spin=mat2(c,s,-s,c);
  v.x+=panic*.24*v.z;
  v.xy=spin*v.xy;n.xy=spin*n.xy;
  v.z+=.41*pitch;
  vec3 world=origin+v*(.84+.20*jitter)*(1.-transit*transit);
  if(part==11.)world.z-=origin.z;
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
  if(era==4||era==2){
   if(part==1.||part==9.)pigment=mix(team,vec3(.12,.15,.19),haste*.69);
   if(part==4.)pigment=mix(team,vec3(.123,.167,.205),.51);
   if(part==6.)pigment=era==2?vec3(.57,.71,.85):team*.775;
   if(part==10.)pigment=vec3(.024,.059,.087);
  }
  if(part==13.)pigment=era==4?vec3(.108,.121,.115):vec3(.061,.104,.163);
  vec3 lamp=field.w<.5?vec3(.237,.843,1.):vec3(1.,.625,.237);
  if(part==14.)pigment=lamp;
  if(part==15.)pigment=vec3(.575,.676,.742);
  if(part==17.)pigment=lamp;
  if(part==18.)pigment=mix(vec3(.183,.667,.544),team,.22);
  if(part==19.)pigment=vec3(.398,.391,.265);
  float lit=max(0.,dot(normalize(n),normalize(vec3(-.6,-.64,.9))));
  color=pigment*(.59+.7*lit)*(.9+.27*haste);
  if(part==14.)color+=lamp*(.28+.1*sin(t*23.+seed));
  if(part==17.)color+=powered*(lamp*.47+vec3(.32));
  if(part==18.)color+=vec3(.025,.089,.047)*(.85+.19*sin(t*11.+seed));
  color+=vec3(.17,.39,.51)*transit;
  haze=clamp(1.-exp(-depth*.00138)+run*.42,0.,1.);
  if(part==11.)haze=max(haze,smoothstep(1.,20.,origin.z));
  gl_Position=projectPoint(world);
 }`;
 const fragment=`#version 300 es
 precision highp float;
 precision highp int;
 uniform int era;
 in vec3 color;
 in vec2 offset;
 flat in int footprint;
 in float haze;
 out vec4 pixel;
 void main(){
  if(footprint==1){
   float weight=1.-smoothstep(.05,1.,dot(offset,offset));
   if(weight*(1.-haze)<.015)discard;
   pixel=vec4(.17,.074,.025,weight*.59*(1.-haze));
  }else{
   vec3 paint=color;
   if(footprint==2){
    float hem=smoothstep(.8,.95,max(abs(offset.x),abs(offset.y)));
    float trim=1.-smoothstep(.021,.13,abs(length(offset*vec2(1.33,1.))-.52));
    if(era==3)trim=1.-smoothstep(.07,.178,abs(abs(offset.x)+abs(offset.y)-.55));
    if(era==1){
     vec2 wing=vec2(abs(offset.x)-.269,offset.y+.118);
     float petals=length(vec2(wing.x*1.6-wing.y*.58,wing.y+wing.x*.53));
     float lotus=min(petals,length(vec2(offset.x*2.8,offset.y-.14)));
     trim=1.-smoothstep(.307,.401,lotus);
    }
    paint=mix(paint,era==1?vec3(.416,.953,.799):vec3(.967,.643,.259),max(hem*.62,trim*.69));
   }
   vec3 mist=era==2?vec3(.072,.209,.387):era==4?vec3(.715,.729,.746):
    era==1?vec3(.685,.892,.847):era==3?vec3(.675,.365,.21):vec3(.785,.572,.408);
   pixel=vec4(mix(paint,mist,haze*.9),1.);
  }
 }`;
 const program=gl.createProgram();
 for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const shader=gl.createShader(type);
  gl.shaderSource(shader,source);gl.compileShader(shader);gl.attachShader(program,shader);
  gl.deleteShader(shader);
 }
 gl.linkProgram(program);
 return program;
}
export function makeArmy(gl,projection,setupLens,program=linkArmy(gl,projection)){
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
 // One immutable vertex/index pair is shared by every material. Select
 // the three index ranges for the current era without new GPU allocations.
 function box(x,y,z,a,b,h,part){
  const left=x-a,right=x+a,lo=y-b,hi=y+b,top=z+h;
  face([right,lo,z],[right,hi,z],[right,hi,top],[right,lo,top],[1,0,0],part);
  face([left,hi,z],[left,lo,z],[left,lo,top],[left,hi,top],[-1,0,0],part);
  face([left,lo,z],[right,lo,z],[right,lo,top],[left,lo,top],[0,-1,0],part);
  face([right,hi,z],[left,hi,z],[left,hi,top],[right,hi,top],[0,1,0],part);
  face([left,lo,top],[right,lo,top],[right,hi,top],[left,hi,top],[0,0,1],part);
  face([left,hi,z],[right,hi,z],[right,lo,z],[left,lo,z],[0,0,-1],part);
 }
 function plate(x,y,z,w,h,part){
  face([x,y-w,z],[x,y+w,z],[x,y+w,z+h],[x,y-w,z+h],[1,0,0],part);
 }
 // The visor, pauldrons and pack echo the fully articulated escort in
 // front of the camera. At middle distance keep the same silhouette.
 function helmet(space,near){
  if(!near){
   column(0,0,11.43,2.56,2.61,3.1,.95,13,5);
   column(0,0,14.52,2.65,2.66,1.68,.42,0,5);
   plate(2.55,0,12.56,1.8,space ? .67 : .84,space?14:10);
   return;
  }
  column(0,0,11.08,2.26,2.52,2.84,1,space?13:5,8);
  column(0,0,13.48,2.8,2.75,.63,.97,13,8);
  column(0,0,14.08,2.72,2.7,1.45,.77,0,8);
  column(0,0,15.5,2.09,2.09,.81,.18,0,8);
  for(const s of [-1,1]){
   column(0,2.49*s,11.87,1.29,.73,2.28,.92,13,5);
   column(.16,2.86*s,12.36,.78,.49,1.2,1,space?14:15,5);
  }
  if(space){
   box(2.01,0,11.86,.53,1.86,1.72,13);
   plate(2.61,0,12.44,1.69,.72,14);
   plate(2.65,0,12.89,1.2,.24,15);
   plate(2.04,0,14.34,.43,.73,15);
  }else{
   box(2.26,0,13.39,.95,2.13,.58,0);
   for(const s of [-1,1])box(2.02,.87*s,12.38,.41,.78,.84,10);
   plate(2.51,0,11.11,1.65,1.03,13);
   column(-1.74,-1.92,14.16,.15,.15,3.7,1,13,3);
  }
 }
 function equipment(space){
  // Twin flight cylinders on the fleet and a square field radio on the
  // extraction squad. Exhaust follows the nozzles as each soldier turns.
  if(space){
   for(const s of [-1,1]){
    column(-2.53,1.15*s,5.13,.97,.84,6.36,.93,15,6);
    column(-2.53,1.15*s,11.46,.96,.84,.76,.16,13,6);
    column(-2.53,1.15*s,4.62,.86,.74,.61,1.1,13,6);
    column(-2.53,1.15*s,.36,.07,.07,4.32,10,17,5);
   }
   plate(2.46,0,8.97,1.56,.65,14);
   plate(2.51,0,9.72,1.56,.29,15);
  }else{
   box(-2.64,0,5.36,1.06,2.04,5.78,13);
   box(-3.68,0,7.18,.24,1.91,.63,0);
   column(-2.96,1.72,10.91,.13,.13,5.6,1,13,3);
   for(const s of [-1,1]){
    plate(2.46,1.39*s,8.4,.37,2.61,13);
    plate(2.51,.67*s,8.95,.5,1.28,19);
   }
  }
  box(2.44,-.52,6.61,.55,2.23,1.12,13);
  box(2.42,2.32,7.03,.39,1.32,.48,space?14:10);
  plate(3.05,-.7,6.88,1.44,.41,15);
 }
 function easternCrest(jade,fortress){
  const tip=jade?18:fortress?15:6;
  if(jade){
   for(const s of [-1,1]){
    face([.2,s*.72,15.24],[.2,s*1.93,14.77],[.02,s*3.65,18.24],[.12,s*2.04,17.27],[1,0,.4],18);
   }
   column(0,0,15.43,.83,.84,2.18,.23,18,5);
  }
  if(fortress){
   // Riveted shields turn with the soldier, leaving the retreat readable.
   plate(2.57,-2.45,4.67,1.54,5.57,15);
   plate(2.62,-2.45,5.05,1.18,4.88,0);
   face([2.68,-2.45,5.68],[2.68,-1.4,7.51],[2.68,-2.45,9.3],[2.68,-3.5,7.51],[1,0,0],6);
   column(0,0,12.05,2.33,2.46,1.32,1,13);
   for(const side of [-1,1])plate(2.4,.77*side,12.21,.34,.45,6);
  }
  column(0,0,13.45,2.51,2.53,.48,1,tip);
 }
 function banner(){
  column(1.43,-3.25,1,.22,.22,23,1,7,3);
  column(1.43,-3.25,24,.72,.72,3,.01,12,4);
  face([1.4,-3.25,23],[1.4,-3.25,16.7],[1.4,-11.73,17.36],[1.4,-11.73,23],[1,0,0],8);
 }
 const groups=[];
 for(let style=0;style<5;style++){
  const space=style===2,modern=space||style===4,jade=style===1;
  for(let lod=0;lod<3;lod++){
   const start=ind.length;
   if(lod===0){
    for(const s of [-1,1]){
     column(0,1.03*s,.1,1,1.04,5.87,1.21,s<0?2:3,4);
     column(.14,2.78*s,6.1,1.14,1.03,4.14,.98,4,4);
     column(.18,s*2.77,9.68,1.61,1.18,1.46,.44,modern?0:6,5);
    }
    column(0,0,4,2.31,3.02,3.56,.75,modern?13:0);
    column(0,0,7.43,2.17,2.77,.59,1,6);
    column(0,0,7.98,2.06,2.63,3.57,1.2,0);
    column(0,0,3.91,2.4,3.18,.61,.99,modern?0:6);
    column(0,0,11.16,2.01,2.7,.48,.96,6);
    if(modern){
     helmet(space,true);equipment(space);
    }else{
     column(.22,0,11.45,1.96,2.05,2.16,1,5);
     for(const side of [-1,1])plate(2.33,.72*side,12.17,.36,.48,10);
     column(0,0,16.03,.55,.56,1.72,.53,0);
     face([2.83,-.92,9.51],[2.83,0,8.57],[2.83,.92,9.51],[2.83,0,10.45],[1,0,0],jade?18:6);
     column(0,0,13.45,2.49,2.46,1.41,.81,1);
     column(0,0,14.84,2.02,2.03,1.44,.19,1);
     easternCrest(jade,style===3);
    }
   }else if(lod===1){
    column(0,0,.3,1.59,2.12,11.59,1.31,9,4);
    if(modern)helmet(space,false);
    else column(0,0,11.84,2.36,2.44,4.22,.23,1,4);
   }else{
    face([0,-2.74,3],[0,2.74,3],[0,1.75,13],[0,-1.75,13],[1,0,1],9);
    const cap=modern?1.37:.44;
    face([0,-1.86,13],[0,1.86,13],[0,cap,16],[0,-cap,16],[1,0,1],1);
   }
   if(lod<2){
    face([-5.6,-3.8,.06],[5.6,-3.8,.06],[5.6,3.8,.06],[-5.6,3.8,.06],[0,0,1],11);
    if(!modern)banner();
   }
   groups.push({offset:start*2,count:ind.length-start});
  }
 }
 const vao=gl.createVertexArray(),vertices=gl.createBuffer(),indices=gl.createBuffer();
 gl.bindVertexArray(vao);
 gl.bindBuffer(gl.ARRAY_BUFFER,vertices);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vals),gl.STATIC_DRAW);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ind),gl.STATIC_DRAW);
 for(let i=0;i<3;i++){
  gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===2?1:3,gl.FLOAT,false,28,i*12);
 }
 gl.bindVertexArray(null);
 const era=gl.getUniformLocation(program,'era');
 function draw(view,finish){
  gl.useProgram(program);gl.uniform1i(era,finish);
  lens(view);gl.uniform4fv(field,view.field);gl.bindVertexArray(vao);
  function ranks(lod,from,gap,files,rows){
   const {count,offset}=groups[finish*3+lod];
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
