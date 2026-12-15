// A theme changes the illustrated page, never the stations or the route.
const themes=[
  {id:'storybook',name:'초가집 마당',description:'햇살 가득한 우리 마당',page:'#eee7d8',surface:'#e4d5b7',edge:'#39382e',rim:'#ac8247',ink:'#292e29',path:'#625a43',tile:'#faf2de',tileEdge:'#92805d',leaf:'#285443',bloom:'#b4432e',accent:'#ac3826'},
  {id:'forest',name:'도토리 숲',description:'도토리와 풀꽃이 반겨요',page:'#eee7d8',surface:'#d4cfb5',edge:'#30483b',rim:'#7b8050',ink:'#263b30',path:'#4d6246',tile:'#f8efda',tileEdge:'#7d7851',leaf:'#25533c',bloom:'#b9862b',accent:'#a33c27'},
  {id:'moonlight',name:'달빛 마을',description:'창문마다 포근한 불빛',page:'#e9e3d5',surface:'#e0ded3',edge:'#242e36',rim:'#5d6b69',ink:'#22343d',path:'#354b60',tile:'#f3e6c7',tileEdge:'#8f805d',leaf:'#234d48',bloom:'#c49a37',accent:'#b6482c'},
  {id:'winter',name:'눈 내린 뜰',description:'소복소복 눈꽃 산책',page:'#efeadf',surface:'#e8e3d6',edge:'#3b443f',rim:'#85836c',ink:'#2e3832',path:'#656c57',tile:'#fcf6e8',tileEdge:'#97917b',leaf:'#2d5846',bloom:'#ad3f2e',accent:'#a33728'},
  {id:'seaside',name:'바닷가 산책',description:'조개를 따라 걸어요',page:'#eee7d8',surface:'#dad6bd',edge:'#2e4650',rim:'#827b50',ink:'#273f46',path:'#486b68',tile:'#faf0d9',tileEdge:'#89805b',leaf:'#2f6250',bloom:'#ba4b2e',accent:'#ae4028'},
  {id:'wood',name:'오래된 나무판',description:'나뭇결에 담긴 작은 이야기',page:'#ede3d0',surface:'#bd945a',edge:'#43372a',rim:'#926737',ink:'#3b3428',path:'#654c30',tile:'#f7eace',tileEdge:'#907247',leaf:'#3d5839',bloom:'#ad4729',accent:'#973a25'},
  {id:'taegeuk',name:'태극기',description:'흰 바탕에 태극의 붉고 푸른 빛',page:'#f7f5ef',surface:'#fffdf8',edge:'#222322',rim:'#313b49',ink:'#191b1c',path:'#202225',tile:'#fffdf8',tileEdge:'#6b6e6e',leaf:'#0047a0',bloom:'#cd2e3a',accent:'#cd2e3a'}
];
export const THEMES=Object.freeze(themes.map(theme=>Object.freeze(theme)));
export const THEME_IDS=Object.freeze(THEMES.map(theme=>theme.id));
export const DEFAULT_THEME='storybook';
export const getTheme=id=>THEMES.find(theme=>theme.id===id)??THEMES[0];

// Decoded art is shared by the board, replays and every theme picker.
// Loading never participates in game state or waits before accepting input.
export const THEME_ART_URL=new URL('./assets/minhwa-boards-v1.webp?v=20261216-yut-presentation1',import.meta.url).href;
export const TAEGEUK_ART_URL=new URL('./assets/taegeuk-board-v1.webp?v=20261216-yut-taegeuk1',import.meta.url).href;
// These six cells are fixed even when a separately illustrated theme is added.
const atlasIds=['storybook','forest','moonlight','winter','seaside','wood'];
const asset=(url,valid)=>({url,valid,image:null,load:null,status:'idle',listeners:new Set()});
const atlasArt=asset(THEME_ART_URL,(width,height)=>width>0&&height>0&&width%3===0&&height%2===0&&width/3===height/2);
const taegeukArt=asset(TAEGEUK_ART_URL,(width,height)=>width>0&&width===height);
function notifyThemeArt(record){
  queueMicrotask(()=>{
    const notify=record.notify;record.notify=null;
    if(record.active&&notify)notify();
    record.active=false;
  });
}
function loadArt(art){
  if(art.load)return art.load;
  if(typeof globalThis.Image!=='function')return Promise.resolve(false);
  art.status='loading';
  art.load=new Promise(resolve=>{
    let image,finished=false;
    const finish=loaded=>{
      if(finished)return;finished=true;
      if(image)image.onload=image.onerror=null;
      art.status=loaded?'ready':'failed';
      if(loaded)art.image=image;
      const listeners=[...art.listeners];art.listeners.clear();
      for(const record of listeners){
        if(loaded)notifyThemeArt(record);
        else{record.active=false;record.notify=null;}
      }
      resolve(loaded);
    };
    try{
      image=new Image();image.decoding='async';image.fetchPriority='low';
      image.onerror=()=>finish(false);
      image.onload=async()=>{
        try{
          if(typeof image.decode==='function')await image.decode();
          const {naturalWidth:width,naturalHeight:height}=image;
          finish(art.valid(width,height));
        }catch{finish(false);}
      };
      image.src=art.url;
    }catch{finish(false);}
  });
  return art.load;
}
export function loadThemeArt(id){return loadArt(id==='taegeuk'?taegeukArt:atlasArt);}
function watchArt(art,notify){
  if(art.status==='failed')return ()=>{};
  const record={notify,active:true};
  if(art.status==='ready')notifyThemeArt(record);
  else art.listeners.add(record);
  return ()=>{record.active=false;record.notify=null;art.listeners.delete(record);};
}
export function onThemeArtReady(notify){
  if(typeof notify!=='function'||typeof globalThis.Image!=='function')return ()=>{};
  const stops=[watchArt(atlasArt,notify),watchArt(taegeukArt,notify)];
  // Preserve the existing atlas load. The separate flag starts only when drawn.
  loadThemeArt();
  return ()=>{for(const stop of stops)stop();};
}
const TAU=Math.PI*2;
const random=n=>{const v=Math.sin(n*127.1+31.7)*43758.5453;return v-Math.floor(v);};

function line(ctx,points,color,width=1){
  ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
}
function shape(ctx,points,fill,ink,width=.65){
  ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
  ctx.fillStyle=fill;ctx.fill();if(ink){ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.lineJoin='round';ctx.stroke();}
}
function oval(ctx,x,y,rx,ry,fill,ink,angle=0){
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,angle,0,TAU);ctx.fillStyle=fill;ctx.fill();
  if(ink){ctx.strokeStyle=ink;ctx.lineWidth=.60;ctx.stroke();}
}
function twig(ctx,x,y,size,theme,seed=1){
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);
  line(ctx,[[0,7],[.2,1],[-1.4,-5]],theme.ink,.63);
  for(let j=0;j<4;j++){
    const y=3-j*2.5,s=j%2?-1:1;
    line(ctx,[[0,y],[s*2.9,y-1.5]],theme.ink,.45);
    oval(ctx,s*2.8,y-2,2.8,1.3,j%2?theme.leaf:theme.rim,null,-s*.6);
  }
  if(seed%2)oval(ctx,-1.4,-5.7,1.2,1.4,theme.bloom);
  ctx.restore();
}
function tree(ctx,x,y,size,theme,snow=false){
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);
  oval(ctx,0,9,9.3,2.3,theme.ink+'18');
  shape(ctx,[[-1.2,8],[-.7,-3],[.8,-5],[1.1,8]],theme.accent,theme.ink);
  line(ctx,[[-.1,2],[-4,-3]],theme.ink,.7);line(ctx,[[.2,0],[4.3,-5]],theme.ink,.6);
  for(const [a,b,r] of [[-5,-3,5],[4,-4,5.7],[-1,-8,5.7],[2,0,4.6],[-3,1,4.3]]){
    oval(ctx,a,b,r,r*.84,theme.leaf,theme.ink);
    if(snow)oval(ctx,a-.3,b-r*.43,r*.87,r*.29,'#eef4e9');
  }
  if(!snow)for(let i=0;i<12;i++)line(ctx,[[random(i+1)*13-7,random(i+4)*11-10],[random(i+1)*13-6.3,random(i+4)*11-10.5]],theme.surface,.40);
  ctx.restore();
}
function cottage(ctx,x,y,size,theme,night=false){
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);
  oval(ctx,0,7,10.8,2.5,theme.ink+'16');
  shape(ctx,[[-8.4,6.5],[-8.2,-3],[8,-3],[8.5,6.5]],night?'#9ca89d':'#f2dfac',theme.ink,.8);
  const roof=[[-10.6,-2.4],[-9.5,-5.2],[-6.1,-8.4],[-.4,-9.2],[5.8,-8],[9.5,-4.9],[10.5,-2.5],[7.1,-1.9],[2.2,-2.6],[-3.2,-1.8],[-7.6,-2.1]];
  shape(ctx,roof,night?'#7e887b':'#c49b5b',theme.ink,.85);
  for(let i=0;i<11;i++)line(ctx,[[-8.4+i*1.68,-3.1],[-6.2+i*1.24,-7.3+Math.abs(5-i)*.25]],night?'#a9b198':'#e8c27e',.55);
  shape(ctx,[[-1.8,6.5],[-1.8,.1],[1.9,.1],[2,6.5]],night?'#e9ce87':'#aa7950',theme.ink,.55);
  for(const side of [-1,1]){
    const a=side*5.3;shape(ctx,[[a-1.6,-.1],[a+1.6,-.1],[a+1.6,3.1],[a-1.6,3.1]],night?'#f4d98b':'#f6edc8',theme.ink,.55);
    line(ctx,[[a,0],[a,3.1]],theme.ink,.35);line(ctx,[[a-1.5,1.5],[a+1.5,1.5]],theme.ink,.35);
  }
  line(ctx,[[-2.9,7],[3.1,7]],theme.ink,.7);
  ctx.restore();
}
function flower(ctx,x,y,size,theme){
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);
  line(ctx,[[0,4],[0,-.5]],theme.leaf,.55);
  oval(ctx,-1.7,2.3,1.8,.8,theme.leaf,null,.5);
  for(let i=0;i<5;i++){const a=i*TAU/5;oval(ctx,Math.cos(a)*1.5,Math.sin(a)*1.5,1.3,1.3,theme.bloom);}
  oval(ctx,0,0,.9,.9,theme.tile);
  ctx.restore();
}
function acorn(ctx,x,y,s,theme){
  ctx.save();ctx.translate(x,y);ctx.rotate(-.25);ctx.scale(s,s);
  oval(ctx,0,1,3,4.2,'#c79558',theme.ink);oval(ctx,0,-1.7,3.5,1.8,'#826a46',theme.ink);
  for(let i=-2;i<=2;i++)line(ctx,[[i,-2.7],[i+.65,-.9]],'#b29768',.35);
  line(ctx,[[.1,-3],[.5,-4.5]],theme.ink,.65);ctx.restore();
}
function waves(ctx,x,y,s,theme){
  ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  for(let row=0;row<4;row++){
    const points=Array.from({length:30},(_,i)=>[-10+i*.7,row*2+Math.sin(i*.43+row)*.55]);
    line(ctx,points,row%2?theme.tile:theme.path,.65);
  }
  ctx.restore();
}
function shell(ctx,x,y,s,theme){
  ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  shape(ctx,[[-3.5,2],[-4.1,-.6],[-3.4,-2.8],[-1.6,-4.1],[0,-4.5],[2,-3.7],[3.9,-1.9],[4.2,.4],[3.1,2.2],[0,3]],theme.tile,theme.ink,.55);
  for(let i=-2;i<=2;i++)line(ctx,[[0,2.5],[i*1.4,-2.6+Math.abs(i)*.6]],theme.bloom,.45);
  ctx.restore();
}
function moon(ctx,x,y,r,theme){
  oval(ctx,x,y,r,r,'#f4e3a5');oval(ctx,x+r*.44,y-r*.20,r*.82,r*.82,theme.surface);
  for(const [a,b,s] of [[8,-4,1.1],[-9,2,.8],[5,7,.7]]){
    line(ctx,[[x+a-s,y+b],[x+a+s,y+b]],theme.tile,.48);line(ctx,[[x+a,y+b-s],[x+a,y+b+s]],theme.tile,.48);
  }
}

export function drawPaperTexture(ctx,width,height,color='#6b533b',count=360){
  ctx.save();ctx.fillStyle=color;ctx.strokeStyle=color;
  for(let i=0;i<count;i++){
    const x=random(i*7+1)*width,y=random(i*7+2)*height,r=Math.max(.15,Math.min(width,height)*(.0018+random(i*7+3)*.0030));
    ctx.globalAlpha=.035+random(i+6)*.060;
    ctx.beginPath();ctx.ellipse(x,y,r*1.8,r,random(i)*Math.PI,0,TAU);ctx.fill();
  }
  ctx.restore();
}

// Paint this in local square coordinates; the board supplies its own projection.
export function drawThemeIllustration(ctx,id,width=100,height=100){
  const theme=typeof id==='object'?id:getTheme(id);
  ctx.save();ctx.scale(width/100,height/100);
  ctx.fillStyle=theme.surface;ctx.fillRect(0,0,100,100);
  if(theme.id==='taegeuk'){
    loadThemeArt('taegeuk');
    const image=taegeukArt.image;
    if(image)ctx.drawImage(image,0,0,image.naturalWidth,image.naturalHeight,0,0,100,100);
    else drawPaperTexture(ctx,100,100,theme.ink,760);
    ctx.restore();return;
  }
  const cell=atlasIds.indexOf(theme.id),image=atlasArt.image;
  if(image&&cell>=0){
    const side=image.naturalHeight/2;
    ctx.drawImage(image,(cell%3)*side,Math.floor(cell/3)*side,side,side,0,0,100,100);
    ctx.restore();return;
  }
  drawPaperTexture(ctx,100,100,theme.ink,760);
  if(theme.id==='wood'){
    ctx.save();ctx.globalAlpha=.22;
    for(let row=0;row<24;row++){
      const points=Array.from({length:32},(_,i)=>[i*3.3,row*4.4+Math.sin(i*.18+row*.6)*.55]);
      line(ctx,points,theme.ink,.32);
    }
    for(const [x,y] of [[24,48],[77,49]])for(let i=0;i<4;i++){
      ctx.beginPath();ctx.ellipse(x,y,3+i*1.9,.9+i*.5,-.10,0,TAU);ctx.strokeStyle=theme.ink;ctx.lineWidth=.34;ctx.stroke();
    }
    ctx.restore();
    twig(ctx,50,23,1.05,theme);acorn(ctx,23,50,1.2,theme);flower(ctx,77,49,1.05,theme);twig(ctx,50,78,.9,theme,2);
  }else if(theme.id==='forest'){
    tree(ctx,50,23,.86,theme);tree(ctx,22,52,.82,theme);acorn(ctx,77,49,1.22,theme);
    twig(ctx,83,54,.62,theme);twig(ctx,48,77,.94,theme);flower(ctx,54,77,.56,theme);
  }else if(theme.id==='moonlight'){
    moon(ctx,49,22,5.1,theme);cottage(ctx,23,51,.69,theme,true);cottage(ctx,78,50,.75,theme,true);
    tree(ctx,49,78,.78,theme);
  }else if(theme.id==='winter'){
    tree(ctx,50,23,.86,theme,true);cottage(ctx,23,50,.74,theme);
    ctx.save();ctx.globalAlpha=.9;oval(ctx,23,45,8.3,1.8,'#f5f5e8');ctx.restore();
    tree(ctx,77,51,.82,theme,true);twig(ctx,48,77,.83,theme);
    for(const [x,y] of [[52,79],[42,22],[81,57],[19,43]]){
      line(ctx,[[x-1.5,y],[x+1.5,y]],'#fafbef',.7);line(ctx,[[x,y-1.5],[x,y+1.5]],'#fafbef',.7);
    }
  }else if(theme.id==='seaside'){
    waves(ctx,50,19,.78,theme);shell(ctx,22,51,1.16,theme);waves(ctx,78,48,.69,theme);
    shell(ctx,48,78,.92,theme);twig(ctx,55,78,.6,theme);
  }else{
    cottage(ctx,50,22,.91,theme);tree(ctx,22,51,.86,theme);twig(ctx,77,49,.93,theme);
    flower(ctx,82,53,.75,theme);flower(ctx,47,77,.83,theme);twig(ctx,54,79,.72,theme,2);
  }
  // Small pencil leaves decorate the corners without sitting on a route node.
  for(const [x,y,r] of [[3.8,3.9,-.4],[96.2,4.5,.6],[4.1,95.2,.7],[95.2,96,-.5]]){
    oval(ctx,x,y,1.5,.55,theme.leaf,null,r);
  }
  ctx.restore();
}

export function drawThemePreview(ctx,id,width=180,height=112){
  const theme=getTheme(id),side=Math.min(width-8,height-8),x=(width-side)/2,y=(height-side)/2;
  ctx.clearRect(0,0,width,height);ctx.fillStyle=theme.page;ctx.fillRect(0,0,width,height);
  ctx.save();ctx.translate(x,y);ctx.scale(side/100,side/100);
  ctx.fillStyle=theme.edge;ctx.fillRect(-1,-1,102,102);drawThemeIllustration(ctx,theme,100,100);
  const points=[[90,90],[90,74],[90,58],[90,42],[90,26],[90,10],[74,10],[58,10],[42,10],[26,10],[10,10],[10,26],[10,42],[10,58],[10,74],[10,90],[26,90],[42,90],[58,90],[74,90]];
  const diagonals=[[90,10],[63.33,36.67],[50,50],[36.67,63.33],[10,90],[10,10],[36.67,36.67],[50,50],[63.33,63.33],[90,90]];
  line(ctx,[...points,points[0]],theme.tile,1.8);
  line(ctx,[[90,10],[10,90]],theme.tile,1.7);line(ctx,[[10,10],[90,90]],theme.tile,1.7);
  line(ctx,[...points,points[0]],theme.path,.65);
  line(ctx,[[90,10],[10,90]],theme.path,.6);line(ctx,[[10,10],[90,90]],theme.path,.6);
  for(const [i,[a,b]] of points.entries())oval(ctx,a,b,i%5===0?3.1:1.8,i%5===0?3.1:1.8,theme.tile,theme.ink);
  for(const [a,b] of diagonals)if(a!==10&&a!==90)oval(ctx,a,b,a===50?3.3:1.65,a===50?3.3:1.65,theme.tile,theme.ink);
  ctx.restore();return theme;
}
