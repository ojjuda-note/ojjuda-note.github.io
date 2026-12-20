// Three connected courses. Distances in metres and speeds in m/s.
(()=>{
'use strict';
const $=s=>document.querySelector(s),canvas=$('canvas'),c=canvas.getContext('2d',{alpha:false});
const fragment=new URLSearchParams(location.hash.slice(1)),nonce=fragment.get('ojjuda_run');
const channel='ojjuda:chacha-rush',origin=fragment.get('ojjuda_origin'),host=parent!==window&&nonce&&origin===location.origin;
const send=(action,data={})=>{if(host)parent.postMessage({action,nonce,channel,...data},origin)};
const areas=['한강 야경','도심 터널','새벽 대교'],paint=['#5de4e7','#f8798f','#f9c858','#b7a4fd','#ecebee'];
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),frac=v=>v-Math.floor(v),rnd=n=>frac(Math.sin(n*317.17+47)*43758.55);
const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
let w,h,u,sky,road,base,horizon,t=0,stamp=0,state='intro',lane=0,x=0,speed=34,z=0,remaining=19,sector=0,boost=0,hit=0,combo=0,gates=0,round=0,toast=0,down=null,fx=[];
const span=760,goal=3*span;
function makeCourse(){
 const out=[];let safe=0;
 for(let k=0;k<3;k++){
   const gap=[104,92,80][k];
   for(let d=126,i=0;d<span-20;d+=gap,i++){
     const from=safe;
     safe=from===0?(rnd(i+20*k)>.5?1:-1):0;
     const other=[-1,0,1].find(a=>a!==safe&&a!==from);
     out.push({z:k*span+d,lane:safe,type:'gate'},{z:k*span+d,lane:from,type:'car',color:paint[(i+k)%paint.length]});
     if(k>0&&i%3!==0)out.push({z:k*span+d,lane:other,type:'car',color:paint[(i+2*k+1)%paint.length]});
   }
 }
 return out;
}
let objects=makeCourse();
function resize(){
 w=canvas.clientWidth;h=canvas.clientHeight;const ratio=Math.min(2,devicePixelRatio||1);
 canvas.width=w*ratio;canvas.height=h*ratio;c.setTransform(ratio,0,0,ratio,0,0);
 horizon=h*.34;base=h*.79;u=Math.min(w,h*.73);road=u*.47;sky=null;
}
function polygon(fill,...coords){c.fillStyle=fill;c.beginPath();c.moveTo(coords[0],coords[1]);for(let i=2;i<coords.length;i+=2)c.lineTo(coords[i],coords[i+1]);c.closePath();c.fill()}
function rect(col,a,b,d,e){c.fillStyle=col;c.fillRect(a,b,d,e)}
function line(col,x1,y1,x2,y2,size){c.lineWidth=size;c.strokeStyle=col;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke()}
function disk(col,a,b,r){c.fillStyle=col;c.beginPath();c.arc(a,b,r,0,Math.PI*2);c.fill()}
function scenery(){
 if(sky?.sector===sector){c.drawImage(sky,0,0,w,h);return}
 sky=document.createElement('canvas');sky.width=canvas.width;sky.height=canvas.height;sky.sector=sector;
 rect('#091528',0,0,w,h);
 const tones=[['#102039','#1e4360','#346482'],['#13152d','#2c2247','#61335b'],['#152541','#553b62','#ef8969']][sector];
 tones.forEach((v,i)=>rect(v,0,h*(.19+.05*i),w,h*.12));
 for(let i=0;i<65;i++)disk(i%3?'#7293a8':'#ffe9cb',rnd(i)*w,rnd(i+107)*horizon,.35+rnd(i+31)*.7);
 disk(sector===2?'#ffdc92':'#fdf3cd',w*.83,h*.226,u*.043);
 for(let side=0;side<2;side++){
   for(let i=-1;i<30;i++){
     const X=i*w/28,Y=horizon-(.015+.09*rnd(i+400*side+sector*17))*h,ww=w/28+1;
     rect(side?'#142338':'#23344e',X,Y,ww,horizon-Y);
     for(let j=0;j<6;j++)if(rnd(i*13+j)>.45)rect(i%3?'#7395aa':'#f9c890',X+ww*.25,Y+4+j*6,ww*.45,1);
   }
 }
 rect('#132a40',0,horizon,w,h);
 for(let i=0;i<80;i++)rect(i%3?'#1d4056':'#35566b',rnd(i)*w,horizon+rnd(i+25)*h*.29,3+rnd(i+73)*15,1);
 sky.getContext('2d').drawImage(canvas,0,0);
}
const bend=d=>Math.sin(d/104)*.5+Math.sin(d/53)*.17;
function project(d){
 const k=24/(24+d),y=horizon+(base-horizon)*k;
 return {x:w/2+(bend(z+d)-bend(z))*u*.34*(1-k)-x*road*.11*k,y,r:road*k,k};
}
function strip(a,b,start,end,color){
 polygon(color,a.x+a.r*start,a.y,a.x+a.r*end,a.y,b.x+b.r*end,b.y,b.x+b.r*start,b.y);
}
function track(){
 let prev=project(500);
 for(let d=498;d>=-8;d-=2){
   const p=project(d),n=Math.floor((z+d)/6);
   strip(prev,p,-1.25,1.25,'#0c1424');strip(prev,p,-1,1,n%2?'#29364c':'#28354a');
   for(const side of [-1,1]){
     strip(prev,p,side*.97,side*1.05,n%2?'#ff8851':'#faf1c0');
     strip(prev,p,side*1.14,side*1.17,'#7595a8');
     if(n%2)strip(prev,p,side*.325,side*.34,'#b8d0dc');
   }
   prev=p;
 }
 for(let d=340-z%20;d>-7;d-=20){
   const p=project(d),height=p.r*(sector===1?1.23:.69),top=p.y-height;
   for(const s of [-1,1]){
     const a=p.x+p.r*s*1.14;
     rect('#121f33',a-p.r*.016,top,p.r*.038,height);
     line('#c2faff',a,top,a-s*p.r*.2,top,Math.max(1,p.r*.024));
     if(sector===2)line('#77c3d1',a,top,a+s*p.r*.33,p.y,Math.max(1,p.r*.013));
   }
   if(sector===1){rect('#121a30',p.x-p.r*1.18,top-p.r*.08,p.r*2.36,p.r*.08);rect('#feaf75',p.x-p.r*.51,top-p.r*.04,p.r*1.02,p.r*.027)}
 }
}
function car(X,Y,size,color,hero=false){
 c.save();c.translate(X,Y);c.scale(size/100,size/100);
 if(hero)c.transform(1,0,(lane-x)*.15,1,0,0);
 rect('#0a1322',-49,-15,98,16);
 for(const s of [-1,1]){rect('#080e19',s*40-8,-26,16,28);rect(color,s*46-6,-34,12,6)}
 polygon(color,-50,-12,-49,-33,-38,-38,-27,-54,25,-54,39,-37,50,-30,49,-9,36,-3,-38,-3);
 polygon('#122a42',-34,-35,-24,-51,23,-51,34,-35);
 polygon('#34647a',-27,-41,-23,-49,10,-49,-8,-42);
 polygon('#ffffff80',-42,-34,-33,-37,33,-37,41,-34);
 polygon('#182433',-47,-27,47,-27,40,-16,-40,-16);
 for(const side of [-1,1]){
   const a=side===1?18:-43;rect('#ff3250',a,-26,25,6);rect('#ffe7bd',a+3,-25,17,2);
   rect('#172134',side*32-6,-11,12,7);
   if(hero&&boost>0)polygon('#47f5ff',side*32-5,-6,side*32+5,-6,side*32,15+Math.sin(t*30)*7);
 }
 rect('#f8f3da',-11,-19,22,8);rect('#233343',-7,-16,14,2);
 if(hero){rect('#081324',-42,-37,84,5);rect('#f8da53',-11,-55,9,4)}
 c.restore();
}
function scene(){
 scenery();track();
 for(let i=objects.length-1;i>=0;i--){
   const item=objects[i],d=item.z-z;if(d>300||d< -6||item.passed)continue;
   const p=project(d),a=p.x+item.lane*p.r*.65;
   if(item.type==='car')car(a,p.y,p.r*.44,item.color);
   else{
     const r=p.r*.24;c.beginPath();c.arc(a,p.y-r*1.3,r,0,Math.PI*2);c.strokeStyle='#ffbb36';c.lineWidth=Math.max(1,r*.25);c.stroke();
     c.lineWidth=Math.max(1,r*.06);c.strokeStyle='#fff59d';c.stroke();
     polygon('#ffdd6f',a-r*.36,p.y-r,a,p.y-r*1.64,a+r*.36,p.y-r,a,p.y-r*1.24)
   }
 }
 const p=project(0);
 if(!hit||Math.floor(hit*9)%2===0)car(p.x+x*p.r*.65,p.y,p.r*.48,'#fc553f',true);
 for(const f of fx)disk(f.color,f.x,f.y,Math.max(.1,5*f.life));
}

const hud=$('#hud'),menu=$('#menu'),panel=$('#panel'),drive=$('#drive'),start=$('#start'),note=$('#note');
function status(title,desc,label){
 const live=state==='race';
 panel.hidden=menu.hidden=live;hud.hidden=drive.hidden=!live;
 note.hidden=!live;
 if(!live){$('h1').textContent=title;$('#desc').textContent=desc;start.textContent=label}
}
function say(s){note.replaceChildren();const b=document.createElement('span');b.textContent=s;note.append(b);toast=1.12}
function go(){
 if(state==='race'||state==='pending')return;
 if(state==='paused'){state='race';stamp=0;status();return}
 if(host){state='pending';start.disabled=true;send('start',{round:++round});return}
 begin();
}
function begin(){
 start.disabled=false;state='race';lane=x=z=sector=boost=hit=combo=gates=0;remaining=19;speed=34;
 objects=makeCourse();fx=[];stamp=0;down=null;status();say('01　한강 야경');
}
function pause(){
 if(state!=='race')return;
 state='paused';down=null;status('잠시 정차',areas[sector]+' · '+Math.floor(z)+' m','계속 달리기');
}
function finish(win){
 state='result';down=null;send('finish',{round,score:0});
 $('#course').textContent=win?'FINISH　·　2.28 km':'구간 종료　·　'+areas[sector];
 status(win?'완주 성공!':'시간이 다 됐어요',Math.floor(Math.min(z,goal))+' m　·　고리 '+gates+'개　·　'+(win?remaining.toFixed(1)+'초 남음':'한 번 더 도전해 보세요'),'다시 달리기');
}
function turn(dir){if(state==='race')lane=clamp(lane+dir,-1,1)}
function update(dt){
 t+=dt;
 if(state!=='race')return;
 if((toast-=dt)<=0&&note.childElementCount)note.replaceChildren();
 remaining-=dt;hit=Math.max(0,hit-dt);boost=Math.max(0,boost-dt);
 x+=clamp(lane-x,-5.15*dt,5.15*dt);
 const target=hit>0?20:boost>0?65:42+sector*4;
 speed+=clamp(target-speed,-80*dt,24*dt);
 z+=speed*dt;
 for(const item of objects){
   if(item.passed||item.z>z+2)continue;item.passed=true;
   const reach=Math.abs(item.lane-x),gate=item.type==='gate';
   if(reach>(gate?.48:.64))continue;
   if(!gate&&hit>0)continue;
   if(gate){combo++;gates++;boost=1.25;remaining+=.35;say((combo>1?combo+'연속 · ':'')+'터보 +0.35초')}
   else{hit=.78;combo=boost=0;speed=17;say('충돌 · 속도 감소')}
   if(!reduced)for(let i=0;i<12;i++)fx.push({x:w/2+x*road*.54,y:base-road*.13,vx:(Math.random()-.5)*u,vy:-Math.random()*u*.65,life:.48,color:gate?'#ffdf60':'#ff764a'});
 }
 for(const f of fx){f.x+=f.vx*dt;f.y+=f.vy*dt;f.vy+=dt*600;f.life-=dt}fx=fx.filter(f=>f.life>0);
 if(remaining<=0)return finish(false);
 if(z>=goal)return finish(true);
 if(z>=(sector+1)*span){sector++;send('sector',{round,sector});remaining+=sector===1?16:14;say(areas[sector]+' · +'+(sector===1?16:14)+'초')}
}
function draw(){
 scene();
 if(state==='race'){
   $('#area').textContent=areas[sector];$('#distance').textContent=Math.ceil((sector+1)*span-z)+' m';
   $('#time').textContent=remaining.toFixed(1);$('#time').style.color=remaining<5?'#ff987e':'white';
   $('#bar i').style.width=(100*z/goal)+'%';$('#speed').innerHTML=Math.round(speed*3.6)+' <small>km/h</small>';
 }
}
function frame(ms){
 const dt=stamp?Math.min(.12,(ms-stamp)/1000):0;stamp=ms;
 if(state==='race'){const n=Math.max(1,Math.ceil(dt*90));for(let i=0;i<n;i++)update(dt/n);draw()}
 else if(!sky||state!==frame.last)draw();
 frame.last=state;requestAnimationFrame(frame)
}
canvas.onpointerdown=e=>{if(state!=='race'||!e.isPrimary)return;canvas.setPointerCapture?.(e.pointerId);down={id:e.pointerId,x:e.clientX,moved:false}};
canvas.onpointermove=e=>{
 if(!down||down.id!==e.pointerId)return;
 const dx=e.clientX-down.x;
 if(Math.abs(dx)>Math.max(23,u*.1)){turn(Math.sign(dx));down.x=e.clientX;down.moved=true}
};
canvas.onpointerup=e=>{if(down?.id===e.pointerId){if(!down.moved)turn(e.clientX<w/2?-1:1);down=null}};
canvas.onpointercancel=()=>{down=null};
$('#left').onclick=()=>turn(-1);$('#right').onclick=()=>turn(1);$('#pause').onclick=pause;
start.onclick=go;$('#classic').onclick=()=>{if(host)send('classic');else location.assign('/agit/app.html?game=chacha_rush')};
document.addEventListener('keydown',e=>{
 if(e.repeat)return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){turn(e.key==='ArrowLeft'?-1:1);e.preventDefault()}
 if(e.key==='p'||e.key==='P'){state==='race'?pause():state==='paused'&&go()}
});
window.addEventListener('message',e=>{
 if(!host||e.origin!==origin||e.source!==parent||e.data?.nonce!==nonce||e.data.channel!==channel)return;
 if(e.data.action==='ready'&&state==='pending'&&e.data.round===round)begin();
 if(e.data.action==='denied'){state='result';start.disabled=false;status('로그인 후 계속','체험을 마쳤어요','오락실로');start.onclick=()=>send('exit')}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
addEventListener('blur',pause);addEventListener('resize',resize);resize();send('hello');requestAnimationFrame(frame);
})();
