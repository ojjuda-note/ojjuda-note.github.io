// Small vector parts shared by the rail-side characters. All lengths
// are in CSS pixels in a local frame. Static outlines are reused.
export const ink='#102037',cream='#fff5da',gold='#ffcd65',teal='#46decb';
export const clamp=x=>Math.max(0,Math.min(1,x));
export const ease=x=>(x=clamp(x),x*x*(3-2*x));
export const beat=(u,a,b,c,d)=>ease((u-a)/(b-a))*(1-ease((u-c)/(d-c)));
const paths=new Map();
export function pen(g){
 function finish(fill,border,width){
  if(fill){g.fillStyle=fill;g.fill()}
  if(border&&width>0){g.strokeStyle=border;g.lineWidth=width;g.stroke()}
 }
 function path(code,fill,border=ink,w=1.8){
  let part=paths.get(code);
  if(!part){part=new Path2D(code);if(paths.size<140)paths.set(code,part)}
  if(fill){g.fillStyle=fill;g.fill(part)}
  if(border&&w>0){g.strokeStyle=border;g.lineWidth=w;g.stroke(part)}
 }
 function oval(x,y,a,b,fill,border=ink,w=1.8,angle=0){
  g.beginPath();g.ellipse(x,y,a,b,angle,0,Math.PI*2);finish(fill,border,w)
 }
 function line(x,y,X,Y,c=ink,w=1.8){
  g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);finish(null,c,w)
 }
 function box(x,y,w,h,r,fill,border=ink,thick=1.8){
  g.beginPath();g.roundRect(x,y,w,h,r);finish(fill,border,thick)
 }
 function grad(y1,y2,...colors){
  const m=g.createLinearGradient(0,y1,0,y2);colors.forEach((c,j)=>m.addColorStop(j/(colors.length-1),c));return m
 }
 function glint(x,y,r,fill=cream){
  g.save();g.translate(x,y);g.scale(r,r);
  path('M0 -1 Q.12 -.12 .76 0 Q.12 .12 0 1 Q-.12 .12 -.76 0 Q-.12 -.12 0 -1',fill,null);g.restore()
 }
 function base(x,y,w,strength=1){
  g.save();g.globalAlpha*=strength;
  oval(x,y,w,3.3,'#06132558',null);oval(x,y,w*.66,1.55,'#04112264',null);g.restore()
 }
 g.lineJoin=g.lineCap='round';
 return {g,oval,path,line,box,grad,glint,base,finish}
}
