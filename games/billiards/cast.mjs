import {ink,cream,gold,teal,clamp,ease,beat} from './ink.mjs?v=1';
const vests=['#147782','#345399','#af3145','#283447','#b6782f'];
const hair=['#382629','#171b28','#692c29','#272231','#312031'];
const skin=['#ffcca3','#f3b790','#ffbf99','#cd8e64','#ffc69c'];
// Elbows track the hand. The wrist goals can follow a cue or clap
// together without redrawing an entire character at a different scale.
function sleeve(p,x,y,X,Y,bend,color,shirt){
 const {g,oval,line}=p;
 const dx=X-x,dy=Y-y,d=Math.max(.001,Math.hypot(dx,dy));
 const reach=bend*Math.sqrt(Math.max(0,11*11-d*d/4));
 const a=(x+X)*.5-dy/d*reach,b=(y+Y)*.5+dx/d*reach;
 for(const [c,w] of [[ink,9],[shirt,6]]){
  line(x,y,a,b,c,w);line(a,b,X,Y,c,w)
 }
 oval(X,Y,4.7,4.5,color,ink,1.45)
}
function glasses(p,x,y,angle){
 const {g,line,oval}=p;
 g.save();g.translate(x,y);g.rotate(angle);line(-7,-1,7,-1,ink,1.5);
 for(const side of [-1,1]){
  oval(side*7.6,0,6.7,5.8,'#ddfbff69',ink,1.6);
  line(side*7.6-3.4,-1,side*7.6-1,-3,cream,1.25)
 }
 g.restore()
}
export function player(p,level,pose={}){
 const {g,path,line,oval,box,grad,glint}=p;
 const k=(level%5+5)%5;
 const {look=0,tilt=0,lean=0,nod=0,blink=0,smile=.1,startled=0,
  left=[-17,20],right=[17,20],specs=false,handProp,judge=false}=pose;
 const c=skin[k],waist=judge?'#253143':vests[k];
 const shirt='#fff1d6',dark=hair[k];
 g.save();g.translate(0,25);g.rotate(lean);g.translate(0,-25);
 // Waistcoat, ivory shirt and tied silk collar.
 path('M-15 24 L-16 8 Q-16 1 -6 -1 H6 Q16 1 16 9 L15 24 L4 28 L0 24 L-4 28 Z',
  grad(0,27,waist,waist,'#172838'));
 path('M-9 0 L0 18 L9 0 Z',shirt,ink,1.05);
 sleeve(p,-13,7,left[0],left[1],1,c,shirt);
 sleeve(p,13,7,right[0],right[1],-1,c,shirt);
 for(const y of [18,23])oval(0,y,1.15,1.15,gold,null);
 line(-12,15,-7,16,gold,.94);
 g.save();g.translate(look*2,-13+nod*6);g.rotate(tilt);
 if(k===0||k===2||k===4)oval(0,0,19.8,17.9,dark);
 if(k===2||k===4)oval(-10,-15,9,8,dark);
 for(const s of [-1,1])oval(16*s,1.8,3.7,4,c);
 oval(0,.5,16.8,15.9,grad(-14,17,c,c,'#d58d63'));
 g.save();g.translate(look*2,Math.max(0,nod*4));
 for(const s of [-1,1]){
  const x=s*7.6;
  oval(s*11,6,3.5,1.8,'#ec715963',null);
  const open=clamp(1-blink);
  if(open>.13){
   oval(x,1,3.15,(3.45+startled)*open,'#fff9e9',ink,.95);
   oval(x+look*.94,1+nod*1.2,1.94,(2.9-startled*.7)*open,ink,null);
   oval(x+.9+look*.94,.1,.75,.74,cream,null)
  }else{
   line(x-2.9,1,x+.2,1.9,ink,1.5);line(x+.2,1.9,x+2.85,1,ink,1.5)
  }
  line(x-3*s,-4.4-2*startled+nod,x+2.4*s,-5+smile-startled,dark,1.68)
 }
 if(k===3)path('M-7 8 Q0 14 7 8 Q5 17 0 15 Q-5 17 -7 8','#442d2b',null);
 if(startled>.52)oval(0,8,2,2.8,'#792e37',ink,1);
 else{
  g.beginPath();g.moveTo(-3.7,8-smile);g.quadraticCurveTo(0,8+3*smile,3.7,8-smile);p.finish(null,'#762e39',1.6)
 }
 if(specs)glasses(p,0,1,0);
 g.restore();
 if(k===0||k===4)path('M-17 6 Q-25 -20 0 -19 Q22 -20 18 6 Q13 -10 6 -12 Q4 -4 -13 -5 L-16 9 Z',dark);
 else if(k===1||k===2)path('M-16 3 Q-24 -13 -11 -15 Q-4 -23 8 -19 Q21 -17 17 4 L9 -11 Q9 -6 -1 -5 L2 -11 Q-11 -6 -13 -4 Z',dark);
 else path('M-16 0 L-18 -9 L-21 -13 L-12 -13 Q-13 -17 -10 -20 L-4 -17 Q5 -23 16 -14 L20 -14 L16 0 L11 -8 Q1 -4 -11 -9 Z',dark);
 path('M-11 -12 Q-6 -17 1 -16',null,'#ffdbac57',1.7);
 g.restore();
 path('M0 3 L-6 0 L-6 7 L0 5 L6 7 L6 0 Z',waist,ink,1.1);oval(0,4,1.5,1.5,gold,null);
 handProp?.(p,c);g.restore()
}
export function courtesy(p,u,k){
 const {g,base,glint}=p;
 const down=beat(u,.19,.45,.62,.84),rise=beat(u,.02,.2,.78,.99);
 base(0,31,28,rise);
 g.save();g.translate(0,3+24*(1-rise)+down*7);
 player(p,k,{tilt:-.13*down,lean:.18*down,nod:down,blink:down,look:-.28,smile:1,
  left:[-14+11*down,18-4*down],right:[14-11*down,18-3*down]});
 glint(-26,-17,9*beat(u,.24,.44,.63,.8),gold);glint(25,-26,6*beat(u,.36,.58,.78,.86));g.restore()
}
export function referee(p,u){
 const {g,base,box,glint}=p;
 const off=beat(u,.11,.34,.69,.9),wipe=beat(u,.31,.41,.62,.72)*Math.sin(u*55);
 const x=-5*off,y=-12+23*off;
 base(0,31,25);g.save();g.translate(0,3);
 player(p,3,{judge:true,look:-.12,nod:off*.67,blink:off*.9,smile:-.5,left:[x-13,y+2],right:[x+13+wipe*4,y+3],
  handProp:()=>{
   glasses(p,x,y,off*.3+wipe*.11);
   if(off>.1){
    g.save();g.translate(x+8+wipe*6,y+2+wipe*3);g.rotate(.36-wipe*.24);
    box(-6,-5,14,15,2,'#b6ebfb',ink,1.2);p.line(-4,7,5,7,'#5fb6cb',1.1);g.restore()
   }
  }});
 glint(-9,-11,8*beat(u,.82,.91,.94,1));g.restore()
}
export function gettingUp(p,u){
 const {g,base,line,box}=p;
 const rise=ease((u-.18)/.38),exit=ease((u-.64)/.36);
 base(0,36,32);
 for(const x of [-17,17])line(x,18,x*1.1,35,ink,4);
 box(-22,-6,44,25,7,'#893446');box(-23,14,46,10,4,'#c34f58');
 g.save();g.translate(48*exit,9-14*rise+Math.sin(exit*12)*2);
 player(p,0,{look:exit,tilt:.19*(1-rise),lean:.16*Math.sin(rise*3.14),smile:-.5,
  blink:beat(u,.26,.33,.35,.4),left:[-18,9+11*rise],right:[18,9+11*rise]});
 g.restore()
}
