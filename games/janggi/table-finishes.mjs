// Static albedo for each playing surface. All decoration sits behind the
// same intersection path. New canvases are made only when the finish changes.
const palettes={
 oak:{tones:['#f4d8a4','#f2cc8d','#e6b575'],line:'#684422'},
 jade:{tones:['#f6e7c8','#ead4a9','#e4c394'],line:'#68482e'},
 cyber:{tones:['#0c203e','#0e2545','#07152d'],line:'#59c4dd'},
 classic:{tones:['#642c24','#733924','#4a1b18'],line:'#f7d089'},
 plastic:{tones:['#daf6ee','#c1e9df','#96cdbf'],line:'#234d51'}
};
export function finishId(key){return Math.max(0,Object.keys(palettes).indexOf(key))}

function etch(ctx,x,y,sx,sy,draw){
 ctx.save();ctx.translate(x,y);ctx.scale(sx,sy);draw();ctx.restore();
}

function border(ctx,width,inset,color,radius=4){
 ctx.beginPath();
 const x=inset,y=inset,w=356-2*inset,h=394-2*inset;
 ctx.moveTo(x+radius,y);
 ctx.arcTo(x+w,y,x+w,y+h,radius);ctx.arcTo(x+w,y+h,x,y+h,radius);
 ctx.arcTo(x,y+h,x,y,radius);ctx.arcTo(x,y,x+w,y,radius);
 ctx.closePath();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}

function circuits(ctx){
 const aura=ctx.createRadialGradient(178,197,13,178,197,225);
 aura.addColorStop(0,'#4edeff21');aura.addColorStop(.74,'#1254af10');aura.addColorStop(1,'#03021045');
 ctx.fillStyle=aura;ctx.fillRect(0,0,356,394);
 // Micro-etched traces, offset from the playing grid.
 ctx.fillStyle='#80c6ff28';
 for(let y=14;y<384;y+=6)for(let x=12;x<350;x+=6)ctx.fillRect(x,y,.64,.64);
 border(ctx,.85,9,'#43c4fa87');
 for(const sx of [-1,1])for(const sy of [-1,1]){
  etch(ctx,sx<0?356:0,sy<0?394:0,sx,sy,()=>{
   ctx.lineJoin='round';ctx.lineCap='round';
   ctx.strokeStyle='#6affff';ctx.lineWidth=1.46;
   ctx.shadowColor='#18e7ff';ctx.shadowBlur=12;
   ctx.beginPath();ctx.moveTo(9,55);ctx.lineTo(9,19);ctx.lineTo(19,9);ctx.lineTo(55,9);ctx.stroke();
   ctx.shadowBlur=0;
   for(let i=0;i<3;i++){
    const x=12.1+i*3.5;
    ctx.lineWidth=.75;ctx.strokeStyle='#56c9f68c';
    ctx.beginPath();ctx.moveTo(x,50+i*13);ctx.lineTo(x,102+13*i);
    ctx.lineTo(x+4,106+13*i);ctx.lineTo(x+4,135+12*i);ctx.stroke();
    ctx.beginPath();ctx.arc(x+4,135+12*i,1.4,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle='#79deee';ctx.fillRect(58+4*i,8,.9,2);
   }
   ctx.fillStyle='#64ffed';ctx.beginPath();ctx.moveTo(10,10);ctx.lineTo(15,10);ctx.lineTo(10,15);ctx.fill();
  });
 }
 for(const y of [64,330]){
  const pulse=ctx.createRadialGradient(178,y,3,178,y,35);
  pulse.addColorStop(0,'#13ebff29');pulse.addColorStop(1,'#007dff00');
  ctx.fillStyle=pulse;ctx.fillRect(140,y-38,76,76);
  ctx.strokeStyle='#8cffff59';ctx.lineWidth=.74;
  for(let i=0;i<8;i++){
   const a=i*Math.PI*.25;
   ctx.beginPath();ctx.arc(178,y,28.4,a+.07,a+.72);ctx.stroke();
   ctx.beginPath();ctx.arc(178,y,25.5,a+.29,a+.5);ctx.stroke();
  }
 }
}

function lacquer(ctx,rand){
 // Brass fillets and a mother-of-pearl corner key, inspired by Korean
 // lacquerware. The flowers remain entirely inside the border.
 const light=ctx.createLinearGradient(0,0,192,398);
 for(const [a,c] of [[0,'#bf7139'],[.27,'#ffe589'],[.6,'#b67b3f'],[.86,'#fce19c'],[1,'#b68037']])light.addColorStop(a,c);
 border(ctx,1.15,9,light);border(ctx,.55,11.2,light);
 for(const sx of [-1,1])for(const sy of [-1,1]){
  etch(ctx,sx<0?356:0,sy<0?394:0,sx,sy,()=>{
   ctx.lineWidth=.93;ctx.strokeStyle='#f7d68f';
   ctx.beginPath();
   ctx.moveTo(50,13.7);ctx.lineTo(34,13.7);ctx.lineTo(34,17.3);ctx.lineTo(30.6,17.3);
   ctx.lineTo(30.6,13.7);ctx.lineTo(13.7,13.7);ctx.lineTo(13.7,30.6);
   ctx.lineTo(17.3,30.6);ctx.lineTo(17.3,34);ctx.lineTo(13.7,34);ctx.lineTo(13.7,50);ctx.stroke();
   for(const v of [83,159]){
    ctx.fillStyle='#ebc473';
    for(let j=-3;j<=3;j++)if(j){
     ctx.save();ctx.translate(16,v+4.5*j);ctx.rotate(Math.PI/4);ctx.fillRect(-.85,-.85,1.7,1.7);ctx.restore();
    }
    for(let j=0;j<8;j++){
     ctx.save();ctx.translate(16,v);ctx.rotate(j*Math.PI/4);
     ctx.fillStyle=j%2?'#9ecdc5':'#f5deac';
     ctx.beginPath();ctx.ellipse(0,2.43,.74,1.74,0,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    ctx.fillStyle='#fff4b3';ctx.beginPath();ctx.arc(16,v,.93,0,Math.PI*2);ctx.fill();
   }
  });
 }
 for(let i=0;i<750;i++){
  ctx.fillStyle=rand()>.5?'#dfac5355':'#ffd3915a';
  ctx.fillRect(9+rand()*338,8+rand()*378,rand()*.68,rand()*.57);
 }
}

function molded(ctx){
 // Raised lip, recessed field and four injection caps.
 border(ctx,3.6,9,'#35958c');border(ctx,1.42,10.7,'#fffef4');
 const shade=ctx.createLinearGradient(0,8,0,382);
 shade.addColorStop(0,'#15484462');shade.addColorStop(.035,'#1e766f00');
 shade.addColorStop(.966,'#ffffff00');shade.addColorStop(1,'#ffffff70');
 ctx.fillStyle=shade;ctx.fillRect(12,12,332,370);
 for(const x of [15,341])for(const y of [15,379]){
  const light=ctx.createLinearGradient(x-3,y-4,x+3,y+4);
  light.addColorStop(0,'#32655e');light.addColorStop(.46,'#7db5a8');light.addColorStop(1,'#f3fffa');
  ctx.fillStyle=light;ctx.beginPath();ctx.arc(x,y,2.87,0,Math.PI*2);ctx.fill();
 }
}

export function boardMap(style,surface,rand){
 const jade=style==='jade',cyber=style==='cyber',classic=style==='classic',plastic=style==='plastic';
 const ctx=surface(356*4,394*4);
 ctx.scale(4,4);
 const oil=ctx.createLinearGradient(0,0,232,394);
 const {tones,line:color}=palettes[style]||palettes.oak;
 tones.forEach((tone,i)=>oil.addColorStop(i/2,tone));
 ctx.fillStyle=oil;ctx.fillRect(0,0,356,394);
 // Closely spaced growth rings follow the same grain, with two knots.
 if(cyber)circuits(ctx);
 else if(plastic)molded(ctx);
 else for(let i=0;i<1060;i++){
  const y=rand()*420-12;
  ctx.beginPath();
  for(let x=-4;x<=364;x+=4){
   const knot=(a,b)=>Math.exp(-(((x-a)/63)**2+((y-b)/27)**2));
   const offset=1.7*Math.sin(x*.028+y*.051)+1.2*Math.sin(x*.052-y*.12)
     +9*knot(82,134)-12*knot(284,325)+rand()*.23;
   ctx.lineTo(x,y+offset);
  }
  ctx.strokeStyle=classic?(rand()<.36?'#e6a076':'#260610'):(rand()<.36?'#fff5dd':'#92541e');
  ctx.globalAlpha=(.018+rand()*.06)*(jade ? .65 : 1);
  ctx.lineWidth=rand()*.75+.08;ctx.stroke();
 }
 ctx.globalAlpha=1;
 if(classic)lacquer(ctx,rand);
 const line=(a,b,c,d)=>{ctx.moveTo(a,b);ctx.lineTo(c,d)};
 ctx.beginPath();
 for(let col=0;col<9;col++)line(26+col*38,26,26+col*38,368);
 for(let row=0;row<10;row++)line(26,26+row*38,330,26+row*38);
 for(const y of [26,292]){line(140,y,216,y+76);line(216,y,140,y+76)}
 for(const row of [2,3,6,7]){
  for(const col of (row===2||row===7?[1,7]:[0,2,4,6,8])){
   const x=26+col*38,y=26+row*38;
   for(const dx of [-1,1])for(const dy of [-1,1]){
    if(col+dx<0||col+dx>8)continue;
    line(x+dx*4,y+dy*10,x+dx*4,y+dy*4);
    ctx.lineTo(x+dx*10,y+dy*4);
   }
  }
 }
 ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=1.24;
 ctx.strokeStyle=color;
 if(cyber){
  ctx.shadowColor='#16c3ff';ctx.shadowBlur=7;ctx.lineWidth=.94;
 }else if(classic){
  ctx.shadowColor='#260909';ctx.shadowBlur=1;ctx.shadowOffsetY=3;
  ctx.lineWidth=1.16;
 }else{
  ctx.shadowColor=plastic?'#faffff':'#fff2c3';ctx.shadowBlur=1;ctx.shadowOffsetY=2;
  if(plastic)ctx.lineWidth=1.46;
 }
 ctx.stroke();
 if(cyber){
  ctx.shadowBlur=0;ctx.fillStyle='#b5ffff';
  for(let x=26;x<=330;x+=38)for(let y=26;y<=368;y+=38)ctx.fillRect(x-1.1,y-1.1,2.2,2.2);
 }
 return ctx.canvas;
}
