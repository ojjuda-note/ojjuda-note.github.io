// Static joinery shares an atlas with the view outdoors. The two lower
// tiles hold the end gallery and the long walls, in real room proportions.
export function panels(g,y,w,h,finish,key){
 const {metal,trim,light}=finish;
 const space=key==='orbit'||key==='abyss',local=key==='hanok',arena=key==='grand';
 const rgb=n=>'#'+n.toString(16).padStart(6,'0');
 const brass=rgb(metal),lamp=rgb(light),wall=rgb(trim);
 function fill(x,b,width,height,color){
  g.fillStyle=color;g.fillRect(x,b,width,height)
 }
 function zone(cx,cy,r,c,alpha){
  const glow=g.createRadialGradient(cx,cy,3,cx,cy,r);
  glow.addColorStop(0,c+alpha);glow.addColorStop(1,c+'00');
  fill(cx-r,cy-r,2*r,2*r,glow)
 }
 function rim(x,y,width,height,c){
  fill(x,y,width,1,c);fill(x,y,1,height,c);
  fill(x,y+height,width,1,c);fill(x+width,y,1,height,c)
 }
 for(let end=0;end<2;end++){
  g.save();g.translate(end*w/2,y);g.scale(w/1664,h/288);
  g.beginPath();g.rect(0,0,832,288);g.clip();
  fill(0,0,832,288,wall);
  for(let i=0;i<840;i+=8){
   fill(i,0,2,288,'#030207bd');fill(i+2,0,1,288,brass+'60');
   fill(i+3,0,4,288,'#141115'+(10+Math.floor(63*Math.cos(i)**2)))
  }
  for(let i=0;i<832;i++){
   const n=Math.sin(i*578.131),a=Math.sin(i*12.12);
   fill(i,n*75,1,204+60*a,n<0?'#fff5c70e':'#0801041f')
  }
  for(const x of [83,288,544,749]){
   zone(x,100,142,lamp,'58');
   zone(x,50,86,'#ffbf65','31')
  }
  fill(0,219,832,72,'#0d080bad');
  fill(0,222,832,3,brass+'cf');
  for(let i=0;i<13;i++)rim(i*64+5,230,53,49,brass+'65');
  for(const x of [108,570]){
   fill(x,29,154,189,'#09060a9e');rim(x,29,154,189,brass+'bc');
   rim(x+6,35,142,178,brass+'5e');
   fill(x+12,41,130,166,wall);zone(x+76,44,121,lamp,'47');
   if(local)for(let i=0;i<8;i++){
    fill(x+16+17*i,41,2,166,wall);
    fill(x+12,51+20*i,130,2,wall)
   }
  }
  const center=416;
  fill(320,14,192,205,'#08080bc2');rim(321,15,190,201,brass+'a8');
  rim(327,21,178,189,brass+'5c');
  zone(center,28,160,lamp,'44');
  if(!end){
   for(let i=1;i<=5;i++){
    const r=i*9+7;
    g.beginPath();g.arc(center,89,r,0,Math.PI*2);
    g.strokeStyle=brass+(i>1&&i<5?'41':'dd');g.lineWidth=i===5?1.8:1;g.stroke()
   }
   g.beginPath();g.arc(416,89,15,0,Math.PI*2);g.fillStyle=brass;g.fill();
   g.fillStyle=wall;g.textAlign='center';g.font='bold 23px Georgia,serif';g.fillText('8',center,97);
   g.fillStyle='#f4e1bc';g.font='bold 20px Georgia,serif';g.fillText('O J J U D A',center,170);
   g.font='11px sans-serif';g.fillStyle=brass;g.fillText(arena?'G R A N D   F I N A L':'B I L L I A R D S',center,191)
  }else{
   // Engraved rack diagram over the middle banquette.
   for(let r=0;r<5;r++)for(let i=0;i<=r;i++){
    const x=416+(i-r/2)*21,y=54+r*18.3;
    g.beginPath();g.arc(x,y,9,0,Math.PI*2);
    g.lineWidth=1.3;g.strokeStyle=brass;g.stroke();
    if(r===2&&i===1){g.fillStyle=brass;g.fill()}
   }
   fill(352,166,128,1,brass+'d5');fill(376,172,80,1,brass+'71')
  }
  for(const x of [77,288,544,755]){
   zone(x,120,62,lamp,'72');zone(x,120,26,space?'#aeffff':'#ffdda5','7f')
  }
  const shade=g.createLinearGradient(0,0,0,288);
  shade.addColorStop(0,'#000009aa');shade.addColorStop(.13,'#00000903');
  shade.addColorStop(.6,'#00000912');shade.addColorStop(1,'#000009cd');
  fill(0,0,832,288,shade);g.restore()
 }
}

// The corner normals model a padded welt, with just one mesh per wall.
export function paddedSeat(T){
 const geo=new T.BoxGeometry(1,1,1,4,4,4),p=geo.attributes.position,n=geo.attributes.normal;
 const pos=new T.Vector3(),bend=new T.Vector3(),centre=new T.Vector3(),r=.136;
 for(let i=0;i<p.count;i++){
  pos.fromBufferAttribute(p,i);
  centre.copy(pos).clampScalar(-.25,.25);
  bend.copy(pos).sub(centre).normalize();
  pos.copy(centre).multiplyScalar(2-4*r).addScaledVector(bend,r);
  p.setXYZ(i,pos.x,pos.y,pos.z);n.setXYZ(i,bend.x,bend.y,bend.z)
 }
 return geo
}
// Upright cues, fitted brass ends, racks and padded seats. All members
// except the leather use the same draw call as the window frames.
export function lounge(box,radius,finish,key,end,seats){
 const {trim,metal,light}=finish;
 const leather=key==='hanok'?0x684638:key==='grand'||key==='hotel'?0x6d2423:
  key==='lodge'?0x78402a:key==='orbit'||key==='abyss'?0x345261:0x203638;
 for(const s of [-1,1]){
  const x=radius*.555*s;
  for(const h of [-2,24]){
   box(x,h,2.38,31,1.2,3,trim,.6);
   box(x,h+.1,3.92,31,.27,.24,metal,.85)
  }
  for(let n=-3;n<=3;n++){
   const cx=x+n*3.87;
   box(cx,19.6,2.61,.49,30,.49,0xe4b87c,.91);
   box(cx,-2,2.61,.88,14,.88,n%2?0x512517:0x1a1619);
   for(const h of [4,-6.8])box(cx,h,2.61,.91,.56,.91,metal,.93);
   box(cx,34.8,2.61,.57,.94,.57,0xebe3c7);
   box(cx,35.48,2.61,.57,.43,.57,0x274a84)
  }
  for(const r of [.307,.815]){
   const cx=s*radius*r;
   box(cx,18,2.5,3.6,18,2,metal,.7);
   box(cx,18,4.2,1.96,15,1.48,light,3.15);
   for(const y of [10.6,25.4])box(cx,y,4.25,2.55,.64,2.1,metal,1.12)
  }
 }
 for(const x of end?[0]:[-radius*.51,radius*.51]){
  const w=end?64:51;
  box(x,-23,9,w,8,14,trim,.43);box(x,-24.5,16.12,w,.56,1,metal);
  box(x,-17.7,5,w-1,9.5,4.2,leather,.48,seats);
  const n=end?15:13;
  for(let i=0;i<n;i++){
   const cx=x-w/2+(i+.5)*w/n;
   box(cx,-12.8,5.5,w/n+.04,12.8,4.8,leather,.9+.03*Math.cos(i*.7),seats);
   box(cx,-12.6,7.91,.35,.35,.22,metal,.68)
  }
  for(const s of [-1,1]){
   box(x+s*(w*.25-.4),-18.5,11,w*.5-.88,3.4,11.2,leather,1,seats);
   box(x+s*(w*.5-.4),-16.1,10,3.75,9,15,leather,1,seats);
   box(x+s*(w*.5-.4),-11.48,10,3.63,.48,14.1,metal,.51,seats)
  }
 }
}
