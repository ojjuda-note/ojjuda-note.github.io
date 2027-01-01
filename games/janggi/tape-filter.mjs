// Draw the restored position through a tape transport while rewinding.
// The framebuffer stays on the GPU. No screenshot, readback or retained
// video frames. A new motion, loss of context or teardown drops this pass.
const vertex=`#version 300 es
out vec2 uv;
void main(){
 uv=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
 gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
const fragment=`#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec3 clock;
in vec2 uv;
out vec4 pixel;
float hash(float a){
 vec2 p=fract(vec2(a*.1031,a*.0973));
 p+=dot(p,p.yx+33.33);
 return fract((p.x+p.y)*p.x);
}
void main(){
 float frame=floor(clock.x*.041);
 float row=floor(uv.y*394.);
 float band=fract(uv.y-clock.y*1.7+.5)-.5;
 float tracking=1.-smoothstep(.002,.038,abs(band));
 float tear=step(.91,hash(frame+floor(row/5.)))*.009;
 float jitter=(hash(row+frame)-.5)*(.0023+.019*tracking);
 float drift=.002*sin(row*.29+clock.x*.052)+.022*tracking+tear;
 vec2 pos=uv+clock.z*vec2(jitter+drift,.002*(hash(frame)-.5));
 float split=clock.z*(.0038+.010*tracking+.002*hash(frame));
 vec4 center=texture(picture,pos);
 vec3 signal=vec3(texture(picture,pos-vec2(split,0.)).r,center.g,
  texture(picture,pos+vec2(split,0.)).b);
 float luminance=dot(signal,vec3(.2126,.7152,.0722));
 signal=mix(signal,vec3(.86,.974,1.08)*luminance,.26*clock.z);
 signal+=clock.z*.047*(hash(row+frame)-.5);
 pixel=vec4(clamp(signal,vec3(0.),vec3(center.a)),center.a);
}`;

export function tapeFilter(gl){
 const program=gl.createProgram();
 for(const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const shader=gl.createShader(kind);gl.shaderSource(shader,source);
  gl.compileShader(shader);gl.attachShader(program,shader);gl.deleteShader(shader);
 }
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
  gl.deleteProgram(program);
  return {draw(){},dispose(){}};
 }
 gl.useProgram(program);
 const texture=gl.createTexture(),unit=gl.TEXTURE0+5,mode=gl.TEXTURE_2D;
 gl.activeTexture(unit);gl.bindTexture(mode,texture);
 gl.texParameteri(mode,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
 gl.texParameteri(mode,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.texParameteri(mode,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
 gl.texParameteri(mode,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.uniform1i(gl.getUniformLocation(program,'picture'),5);
 const at=gl.getUniformLocation(program,'clock');
 let width=0,height=0;
 function draw(elapsed,{signal,progress}){
  if(signal<.01)return;
  gl.activeTexture(unit);gl.bindTexture(mode,texture);
  if(width!==gl.drawingBufferWidth||height!==gl.drawingBufferHeight){
   width=gl.drawingBufferWidth;height=gl.drawingBufferHeight;
   gl.texImage2D(mode,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  }
  gl.copyTexSubImage2D(mode,0,0,0,0,0,width,height);
  gl.disable(gl.DEPTH_TEST);gl.useProgram(program);
  gl.uniform3f(at,elapsed,progress,signal);gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.DEPTH_TEST);gl.activeTexture(gl.TEXTURE0);
 }
 function dispose(){gl.deleteTexture(texture);gl.deleteProgram(program)}
 return {draw,dispose};
}
