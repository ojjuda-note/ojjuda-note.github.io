// Canvas-native picture-book animals. Their IDs and projected feet stay stable
// across saved games; an upright illustration keeps every expression readable.
import {defaultTeamAnimal} from './rules.mjs?v=20261215-yut-quality1';
import {CHARACTERS,ANIMALS,ANIMAL_COUNT,isAnimal} from './characters.mjs?v=20261215-yut-quality1';
export {CHARACTERS,ANIMALS,ANIMAL_COUNT} from './characters.mjs?v=20261215-yut-quality1';
export function animalFor(team,_index,offset=2,teamAnimals){
  const id=teamAnimals?.[team];return isAnimal(id)?id:defaultTeamAnimal(team,offset);
}
export const ANIMAL_POSES=Object.freeze(['idle','hop','surprise','run','carry','ride','cheer']);
const TAU=Math.PI*2,INK='#604c3c',DARK='#473e34',CREAM='#fff1d0',cache=new Map();
const random=n=>{const v=Math.sin(n*79.71+17.3)*41378.31;return v-Math.floor(v);};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function mix(a,b,t){
  const rgb=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
  const x=rgb(a),y=rgb(b);return '#'+x.map((v,i)=>Math.round(v*(1-t)+y[i]*t).toString(16).padStart(2,'0')).join('');
}
function line(ctx,points,color=INK,width=.018){
  ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
}
function curve(ctx,points,color=INK,width=.018){
  ctx.beginPath();ctx.moveTo(...points[0]);
  if(points.length===3)ctx.quadraticCurveTo(...points[1],...points[2]);
  else ctx.bezierCurveTo(...points[1],...points[2],...points[3]);
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
}
function grain(ctx,box,seed){
  const [x,y,w,h]=box;
  ctx.save();ctx.clip();
  for(let i=0;i<18;i++){
    const a=x+random(seed+i*3)*w,b=y+random(seed+i*3+1)*h,r=.004+random(seed+i*3+2)*.010;
    ctx.globalAlpha=i%2?.09:.12;ctx.fillStyle=i%2?CREAM:INK;
    ctx.beginPath();ctx.ellipse(a,b,r*1.8,r,random(i)*TAU,0,TAU);ctx.fill();
  }
  ctx.restore();
}
function shape(ctx,points,fill,{ink=INK,width=.020,smooth=true,texture=false,seed=1}={}){
  ctx.beginPath();
  if(smooth){
    const last=points.at(-1),first=points[0];ctx.moveTo((last[0]+first[0])/2,(last[1]+first[1])/2);
    points.forEach((p,i)=>{const n=points[(i+1)%points.length];ctx.quadraticCurveTo(...p,(p[0]+n[0])/2,(p[1]+n[1])/2);});
  }else points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  ctx.closePath();ctx.fillStyle=fill;ctx.fill();
  if(ink){ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();}
  if(texture){const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);grain(ctx,[Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)],seed);}
}
function oval(ctx,x,y,rx,ry,fill,{angle=0,ink=INK,width=.020,texture=false,seed=0}={}){
  const ca=Math.cos(angle),sa=Math.sin(angle),points=[];
  for(let i=0;i<22;i++){
    const a=i*TAU/22,f=1+Math.sin(i*1.7+seed)*.018,px=Math.cos(a)*rx*f,py=Math.sin(a)*ry*f;
    points.push([x+px*ca-py*sa,y+px*sa+py*ca]);
  }
  shape(ctx,points,fill,{ink,width,texture,seed});
}
function limb(ctx,points,coat,width=.095){
  curve(ctx,points,INK,width+.031);curve(ctx,points,coat,width);
  const end=points.at(-1);oval(ctx,...end,width*.54,width*.51,coat,{width:.013});
}
function whiteMark(ctx,x,y,rx,ry,angle=0){oval(ctx,x,y,rx,ry,CREAM,{angle,ink:null});}
function face(ctx,cx,cy,{pose='idle',separation=.105,mouth=.147,nose=true,noseColor=DARK,cheeks=true,beak=false,eyeScale=1}={}){
  const happy=pose==='cheer'||pose==='ride',startled=pose==='surprise',running=pose==='run';
  for(const s of [-1,1]){
    const x=cx+s*separation,y=cy;
    if(happy){curve(ctx,[[x-.032,y+.012],[x,y-.032],[x+.032,y+.008]],DARK,.019);}
    else if(startled){
      oval(ctx,x,y,.040*eyeScale,.047*eyeScale,CREAM,{width:.012});
      oval(ctx,x+s*.006,y-.003,.020,.028,DARK,{ink:null});
      curve(ctx,[[x-.028,y-.071],[x,y-.085],[x+.026,y-.073]],INK,.014);
    }else{
      oval(ctx,x,y,.022*eyeScale,(running?.029:.033)*eyeScale,DARK,{ink:null});
      whiteMark(ctx,x-.006,y-.011,.0075,.009);
    }
    if(cheeks)oval(ctx,x+s*.049,y+.079,.038,.018,'#d99d88',{ink:null});
  }
  if(nose)oval(ctx,cx,cy+.092,.029,.021,noseColor,{width:.010});
  if(beak)return;
  if(startled)oval(ctx,cx,cy+mouth,.024,.033,INK,{width:.010});
  else if(running){curve(ctx,[[cx-.026,cy+mouth-.01],[cx+.011,cy+mouth+.021],[cx+.038,cy+mouth-.012]],INK,.014);}
  else curve(ctx,[[cx-.045,cy+mouth-.013],[cx,cy+mouth+.023],[cx+.049,cy+mouth-.012]],INK,.014);
}
function whiskers(ctx,x,y,spread=.22){
  for(const s of [-1,1])for(const d of [-1,1])curve(ctx,[[x+s*.12,y],[x+s*.19,y+d*.018],[x+s*spread,y+d*.027]],INK,.009);
}
function scarf(ctx,color,pose){
  const tail=pose==='run'?.055:0;
  shape(ctx,[[-.185,-.48],[-.12,-.45],[.11,-.45],[.187,-.49],[.175,-.403],[.07,-.386],[-.12,-.405],[-.18,-.423]],color,{width:.014});
  shape(ctx,[[.11,-.424],[.19,-.413],[.25+tail,-.292],[.18+tail,-.315],[.145+tail,-.277],[.105,-.35]],color,{width:.014});
  line(ctx,[[-.12,-.423],[-.02,-.409],[.07,-.412]],CREAM,.011);
}
function roundEars(ctx,coat,inner,{x=.22,y=-.88,rx=.105,ry=.115}={}){
  for(const s of [-1,1]){
    oval(ctx,s*x,y,rx,ry,coat,{angle:s*.12,texture:true,seed:14+s});
    oval(ctx,s*(x+.004),y+.003,rx*.57,ry*.58,inner,{ink:null});
  }
}
function pointedEars(ctx,coat,inner,{x=.19,y=-.86,h=.22,w=.13}={}){
  for(const s of [-1,1]){
    shape(ctx,[[s*(x-w),y+.07],[s*(x-.02),y-h],[s*(x+w*.76),y+.01]],coat,{texture:true,seed:41+s,smooth:false});
    shape(ctx,[[s*(x-w*.48),y+.02],[s*(x-.01),y-h*.65],[s*(x+w*.42),y+.003]],inner,{ink:null,smooth:false});
  }
}
function feet(ctx,coat,tip,pose,phase){
  const stride=pose==='run'?Math.sin(phase*TAU)*.065:0;
  for(const s of [-1,1]){
    const x=s*.146+s*stride,y=-.10-(pose==='cheer'?.015:s*stride*.25);
    oval(ctx,x,y,.104,.082,coat,{angle:-s*.17,width:.018});
    oval(ctx,x+s*.012,y+.038,.096,.043,tip,{width:.015});
    if(pose!=='run')line(ctx,[[x+.012,y+.047],[x+.013,y+.067]],mix(tip,INK,.35),.009);
  }
}
function arms(ctx,coat,pose,phase){
  for(const s of [-1,1]){
    const start=[s*.20,-.40];
    const end=pose==='cheer'?[s*.395,-.66]:pose==='carry'?[s*.35,-.55]:pose==='ride'?[s*.34,-.48]:
      pose==='run'?[s*.35,-.37+s*Math.sin(phase*TAU)*.12]:[s*.265,-.265];
    limb(ctx,[start,[s*.33,(start[1]+end[1])/2],end],coat,.091);
  }
}
function body(ctx,coat,cream,tip,pose,phase,{belly=true,wide=.252,armsColor=coat}={}){
  feet(ctx,coat,tip,pose,phase);
  oval(ctx,0,-.328,wide,.248,coat,{texture:true,seed:8});
  if(belly)oval(ctx,0,-.30,wide*.59,.160,cream,{ink:null,texture:true,seed:10});
  arms(ctx,armsColor,pose,phase);
}
function tail(ctx,points,coat,width=.085){curve(ctx,points,INK,width+.024);curve(ctx,points,coat,width);}
function antlers(ctx,{base=-.88,span=.16,color='#9d7951',height=.24}={}){
  for(const s of [-1,1]){
    line(ctx,[[s*span,base],[s*(span+.08),base-height*.55],[s*(span+.06),base-height]],color,.035);
    line(ctx,[[s*(span+.07),base-height*.50],[s*(span+.17),base-height*.66],[s*(span+.19),base-height*.91]],color,.028);
  }
}
function base(ctx,team){
  oval(ctx,.01,.034,.435,.117,'#6b573f',{ink:null});
  oval(ctx,0,.003,.435,.112,mix(team,CREAM,.18),{width:.019,texture:true,seed:29});
  oval(ctx,0,-.013,.365,.078,mix(team,CREAM,.37),{ink:'#f6dfb0',width:.012});
}
function paintCharacter(ctx,id,team,pose='idle',phase=0,noBase=false){
  const {coat,cream,accent}=CHARACTERS[id],happy=pose==='cheer';
  if(!noBase)base(ctx,team);
  // The tails sit behind the body and have a different silhouette for each friend.
  if(id===0)tail(ctx,[[.17,-.18],[.51,-.17],[.52,-.46],[.36,-.37]],'#ce9691',.039);
  if(id===2){tail(ctx,[[.15,-.21],[.46,-.20],[.48,-.54],[.34,-.52]],coat,.079);line(ctx,[[.39,-.27],[.45,-.29]],accent,.047);line(ctx,[[.43,-.43],[.47,-.42]],accent,.042);}
  if(id===3)oval(ctx,.245,-.216,.116,.103,cream,{texture:true,seed:22});
  if(id===4){tail(ctx,[[.17,-.15],[.48,-.16],[.50,-.44],[.34,-.39]],coat,.104);for(const [x,y] of [[.37,-.21],[.45,-.29],[.45,-.39]])shape(ctx,[[x-.035,y],[x+.08,y-.035],[x+.02,y-.08]],accent,{width:.012,smooth:false});}
  if(id===6)tail(ctx,[[.16,-.24],[.38,-.32],[.36,-.08],[.48,-.13]],accent,.085);
  if(id===8)tail(ctx,[[.17,-.18],[.51,-.19],[.54,-.57],[.36,-.53]],coat,.06);
  if(id===9){for(const [x,y,a,c] of [[.30,-.42,.7,'#779885'],[.38,-.38,1.1,'#57847c'],[.36,-.28,1.6,'#99aa74']])oval(ctx,x,y,.083,.225,c,{angle:a,texture:true,seed:12});}
  if(id===10)tail(ctx,[[.18,-.25],[.37,-.33],[.35,-.52]],coat,.063);
  if(id===11){curve(ctx,[[.19,-.25],[.48,-.21],[.45,-.46],[.32,-.36]],accent,.03);curve(ctx,[[.32,-.36],[.27,-.27],[.39,-.27],[.38,-.34]],accent,.025);}
  if(id===12){
    shape(ctx,[[.17,-.20],[.43,-.19],[.57,-.35],[.57,-.55],[.45,-.64],[.41,-.42],[.28,-.40]],coat,{texture:true,seed:43});
    shape(ctx,[[.51,-.32],[.57,-.43],[.57,-.55],[.45,-.64],[.42,-.46]],cream,{ink:null});
  }
  if(id===16){
    tail(ctx,[[.18,-.24],[.44,-.17],[.54,-.37],[.43,-.44]],coat,.122);
    line(ctx,[[.32,-.225],[.36,-.30]],accent,.045);line(ctx,[[.44,-.23],[.48,-.31]],accent,.044);line(ctx,[[.49,-.35],[.45,-.40]],accent,.043);
  }
  if(id===18)shape(ctx,[[.16,-.17],[.42,-.11],[.58,-.19],[.39,-.30],[.19,-.31]],coat,{texture:true,seed:52});
  if(id===21){
    const points=[];for(let i=0;i<26;i++){const a=Math.PI*.83+i*Math.PI*1.29/25,r=i%2?.355:.405;points.push([Math.cos(a)*r,-.43+Math.sin(a)*r]);}
    shape(ctx,[[-.20,-.14],...points,[.26,-.15]],accent,{smooth:false,texture:true,seed:60});
    for(let i=0;i<7;i++)line(ctx,[[Math.sin(i)*.28,-.52+Math.cos(i)*.24],[Math.sin(i)*.31,-.55+Math.cos(i)*.28]],cream,.010);
  }
  if(id===23)oval(ctx,.246,-.229,.083,.070,cream,{angle:-.45,width:.014});

  if(id===5){ // A clear spiral, tall neck and small friendly head.
    oval(ctx,0,-.18,.35,.157,coat,{texture:true,seed:15});
    oval(ctx,-.025,-.255,.275,.135,coat,{texture:true,seed:16});
    curve(ctx,[[-.22,-.19],[-.025,-.08],[.20,-.22]],accent,.018);
    tail(ctx,[[.10,-.28],[-.16,-.42],[-.15,-.61],[.045,-.69]],coat,.155);
    oval(ctx,.053,-.744,.253,.185,coat,{texture:true,seed:18});
    oval(ctx,.053,-.65,.208,.075,cream,{ink:null});
    scarf(ctx,team,pose);
    face(ctx,.053,-.772,{pose,separation:.104,mouth:.13,nose:false});
    for(const [x,y] of [[-.19,-.23],[.18,-.19],[-.12,-.40]])oval(ctx,x,y,.031,.018,cream,{ink:null});
    if(pose==='surprise'||pose==='run'){line(ctx,[[.08,-.593],[.09,-.54],[.065,-.52]],'#b66d62',.016);line(ctx,[[.09,-.54],[.12,-.53]],'#b66d62',.013);}
    return;
  }
  if(id===19){ // Seal: no ears, a round body and four broad flippers.
    for(const s of [-1,1])oval(ctx,s*.23,-.07,.18,.067,accent,{angle:s*.32,width:.018});
    oval(ctx,0,-.32,.30,.277,coat,{texture:true,seed:48});
    oval(ctx,0,-.29,.20,.19,cream,{ink:null});
    for(const s of [-1,1])limb(ctx,[[s*.22,-.38],[s*.43,-.27],[s*.39,happy?-.48:-.17]],coat,.088);
    oval(ctx,0,-.69,.289,.246,coat,{texture:true,seed:49});
    oval(ctx,-.072,-.61,.105,.072,cream,{ink:null});oval(ctx,.072,-.61,.105,.072,cream,{ink:null});
    scarf(ctx,team,pose);face(ctx,0,-.724,{pose,separation:.11,mouth:.157});whiskers(ctx,0,-.605,.26);
    return;
  }
  if(id===17||id===20){
    const bird=id===17;
    feet(ctx,accent,accent,pose,phase);
    oval(ctx,0,-.413,.292,.342,coat,{texture:true,seed:34});
    oval(ctx,0,-.346,.202,.242,cream,{ink:null,texture:true,seed:35});
    for(const s of [-1,1]){
      const angle=happy?s*-.75:s*.34;
      oval(ctx,s*.272,happy?-.46:-.335,.082,.212,coat,{angle,texture:true,seed:36+s});
      if(!bird)for(let i=0;i<3;i++)line(ctx,[[s*.25,-.38+i*.06],[s*.30,-.40+i*.06]],cream,.012);
    }
    if(!bird)pointedEars(ctx,coat,accent,{x:.20,y:-.77,h:.18,w:.12});
    oval(ctx,0,-.697,.29,.241,coat,{texture:true,seed:38});
    for(const s of [-1,1])oval(ctx,s*.109,-.705,bird?.135:.146,bird?.166:.148,cream,{ink:bird?null:accent,width:.012});
    if(!bird)for(const s of [-1,1])oval(ctx,s*.117,-.718,.070,.079,'#bda268',{ink:null});
    shape(ctx,[[-.054,-.62],[0,-.557],[.060,-.62],[0,-.66]],accent,{width:.012,smooth:false});
    scarf(ctx,team,pose);
    face(ctx,0,-.719,{pose,separation:.115,mouth:.13,nose:false,beak:true,cheeks:false,eyeScale:bird?1:1.23});
    if(!bird)for(const [x,y] of [[-.09,-.29],[.085,-.29],[0,-.20]])curve(ctx,[[x-.022,y-.015],[x,y+.018],[x+.022,y-.015]],accent,.013);
    return;
  }

  const armsColor=id===14?accent:coat;
  body(ctx,coat,cream,id===1||id===6?accent:id===14?accent:mix(coat,cream,.35),pose,phase,{belly:![1,2,3,10,11,13,14,21,22].includes(id),wide:id===22?.282:.252,armsColor});
  if(id===7){
    for(let i=0;i<8;i++){const a=i*TAU/8;oval(ctx,Math.cos(a)*.205,-.33+Math.sin(a)*.19,.076,.080,coat,{width:.014,texture:true,seed:i+21});}
  }
  // Ears and horns are drawn before the face so the animal's outline reads first.
  if(id===0)roundEars(ctx,coat,'#dca6a0',{x:.217,y:-.905,rx:.161,ry:.154});
  if(id===1){
    for(const s of [-1,1]){
      shape(ctx,[[s*.15,-.86],[s*.25,-.94],[s*.35,-1.035],[s*.34,-.91],[s*.24,-.82]],cream,{texture:true,seed:5+s});
      oval(ctx,s*.28,-.803,.121,.064,coat,{angle:s*-.25});
    }
  }
  if(id===2)roundEars(ctx,coat,accent,{y:-.874,rx:.101,ry:.100});
  if(id===3){
    for(const s of [-1,1]){oval(ctx,s*.12,-.96,.085,.255,coat,{angle:s*.15,texture:true,seed:8+s});oval(ctx,s*.12,-.976,.042,.180,accent,{angle:s*.15,ink:null});}
  }
  if(id===4){
    antlers(ctx,{color:accent,height:.225});
    for(const s of [-1,1])shape(ctx,[[s*.20,-.88],[s*.35,-.89],[s*.31,-.75],[s*.22,-.73]],accent,{texture:true,seed:61+s});
  }
  if(id===6)pointedEars(ctx,coat,cream,{x:.15,y:-.90,h:.14,w:.078});
  if(id===7){
    for(const s of [-1,1]){
      oval(ctx,s*.253,-.78,.124,.145,accent,{texture:true,seed:14+s});
      curve(ctx,[[s*.26,-.88],[s*.39,-.76],[s*.23,-.65],[s*.21,-.77]],cream,.035);
    }
  }
  if(id===8)roundEars(ctx,coat,cream,{x:.285,y:-.736,rx:.115,ry:.113});
  if(id===9){for(const [x,y,r] of [[-.06,-.92,.071],[.035,-.966,.078],[.11,-.925,.064]])oval(ctx,x,y,r,r*1.08,accent,{width:.016});}
  if(id===10){
    for(const s of [-1,1])oval(ctx,s*.252,-.711,.117,.221,s===-1?accent:'#a77a4f',{angle:s*-.12,texture:true,seed:13+s});
  }
  if(id===11){
    for(const s of [-1,1]){
      shape(ctx,[[s*.11,-.85],[s*.24,-1.00],[s*.34,-.82],[s*.22,-.78]],coat,{texture:true,seed:18+s,smooth:false});
      shape(ctx,[[s*.19,-.866],[s*.24,-.94],[s*.29,-.839]],accent,{ink:null,smooth:false});
    }
  }
  if(id===12)pointedEars(ctx,coat,accent,{x:.204,y:-.84,h:.23,w:.13});
  if(id===13)roundEars(ctx,coat,accent,{x:.225,y:-.873,rx:.109,ry:.104});
  if(id===14)roundEars(ctx,accent,accent,{x:.226,y:-.887,rx:.116,ry:.112});
  if(id===15)roundEars(ctx,coat,cream,{x:.276,y:-.785,rx:.164,ry:.161});
  if(id===16)roundEars(ctx,coat,accent,{x:.214,y:-.884,rx:.092,ry:.098});
  if(id===18)roundEars(ctx,coat,accent,{x:.232,y:-.794,rx:.064,ry:.067});
  if(id===21)roundEars(ctx,coat,accent,{x:.187,y:-.793,rx:.063,ry:.068});
  if(id===22)roundEars(ctx,coat,accent,{x:.226,y:-.846,rx:.076,ry:.085});
  if(id===23){
    antlers(ctx,{base:-.87,span:.13,height:.255,color:accent});
    for(const s of [-1,1]){oval(ctx,s*.25,-.851,.13,.069,coat,{angle:s*-.52,texture:true,seed:19+s});oval(ctx,s*.256,-.848,.079,.030,'#dda98d',{angle:s*-.52,ink:null});}
  }

  if(id===12){
    shape(ctx,[[-.30,-.85],[-.26,-.95],[0,-.96],[.27,-.92],[.31,-.79],[.22,-.58],[0,-.49],[-.24,-.61]],coat,{texture:true,seed:51});
    shape(ctx,[[-.30,-.77],[-.15,-.70],[0,-.55],[-.10,-.51],[-.28,-.61]],cream,{ink:null});
    shape(ctx,[[.30,-.77],[.15,-.70],[0,-.55],[.1,-.51],[.28,-.61]],cream,{ink:null});
  }else if(id===22){
    shape(ctx,[[-.28,-.83],[-.19,-.916],[.19,-.916],[.30,-.82],[.295,-.56],[.19,-.51],[-.21,-.52],[-.29,-.62]],coat,{texture:true,seed:56});
    oval(ctx,0,-.603,.206,.093,cream,{ink:null});
  }else if(id===21){
    shape(ctx,[[-.23,-.76],[-.12,-.85],[.14,-.83],[.267,-.74],[.29,-.59],[0,-.47],[-.25,-.60]],cream,{texture:true,seed:52});
  }else if(id===6){
    oval(ctx,0,-.729,.229,.254,coat,{texture:true,seed:26});
    oval(ctx,0,-.572,.203,.133,cream,{texture:true,seed:29});
    shape(ctx,[[-.14,-.92],[-.10,-1.01],[.085,-1.02],[.17,-.94],[.10,-.84],[.02,-.91],[-.05,-.82],[-.095,-.9]],accent,{texture:true,seed:28});
  }else if(id===3){oval(ctx,0,-.669,.264,.228,coat,{texture:true,seed:24});}
  else oval(ctx,0,-.712,id===4?.295:id===23?.241:.291,id===1?.246:.240,id===7?cream:coat,{texture:true,seed:23+id});

  if(id===0){oval(ctx,0,-.598,.16,.091,cream,{ink:null});whiskers(ctx,0,-.602,.285);}
  if(id===1){oval(ctx,0,-.594,.211,.105,cream,{width:.014});for(const s of [-1,1])oval(ctx,s*.075,-.606,.020,.026,accent,{ink:null});}
  if(id===2){
    for(const s of [-1,1]){
      oval(ctx,s*.080,-.589,.099,.072,cream,{ink:null});
      shape(ctx,[[s*.19,-.85],[s*.24,-.86],[s*.23,-.75],[s*.19,-.78]],accent,{ink:null});
      line(ctx,[[s*.246,-.69],[s*.29,-.68]],accent,.029);
    }
    shape(ctx,[[-.036,-.95],[.035,-.95],[.024,-.84],[0,-.81],[-.024,-.85]],accent,{ink:null});whiskers(ctx,0,-.595,.26);
  }
  if(id===3)for(const s of [-1,1])oval(ctx,s*.067,-.558,.078,.054,cream,{ink:null});
  if(id===4){
    oval(ctx,0,-.574,.209,.111,cream,{width:.014});
    for(const s of [-1,1]){oval(ctx,s*.072,-.596,.019,.014,accent,{ink:null});curve(ctx,[[s*.11,-.558],[s*.32,-.49],[s*.385,-.655]],accent,.022);}
    shape(ctx,[[-.074,-.929],[-.034,-1.044],[.02,-.973],[.088,-1.014],[.072,-.90]],accent,{width:.014,smooth:false});
  }
  if(id===7){for(const [x,y,r] of [[-.18,-.862,.088],[-.09,-.918,.096],[.02,-.933,.103],[.13,-.904,.096],[.2,-.842,.074]])oval(ctx,x,y,r,r*.80,coat,{width:.014,texture:true,seed:39});}
  if(id===8){
    for(const s of [-1,1])oval(ctx,s*.096,-.734,.132,.145,cream,{ink:null});
    oval(ctx,0,-.601,.192,.098,cream,{ink:null});
    curve(ctx,[[-.04,-.944],[.03,-1.014],[.07,-.934]],coat,.052);
  }
  if(id===9){
    for(const s of [-1,1])oval(ctx,s*.032,-.537,.045,.07,accent,{width:.012});
    shape(ctx,[[-.07,-.62],[.083,-.62],[.012,-.529]],'#d7aa56',{smooth:false,width:.014});
  }
  if(id===10){
    oval(ctx,-.111,-.745,.108,.127,accent,{angle:-.17,ink:null});
    oval(ctx,0,-.586,.175,.091,cream,{ink:null});
    shape(ctx,[[-.04,-.92],[.04,-.91],[.06,-.66],[-.05,-.65]],cream,{ink:null});
  }
  if(id===11){
    oval(ctx,0,-.588,.162,.099,'#d38c88',{width:.014,texture:true,seed:41});
    for(const s of [-1,1])oval(ctx,s*.058,-.591,.023,.031,accent,{ink:null});
  }
  if(id===13||id===14){
    if(id===14)for(const s of [-1,1])oval(ctx,s*.112,-.726,.080,.102,accent,{angle:s*.32,ink:null});
    oval(ctx,0,-.589,.126,.081,cream,{ink:null});
  }
  if(id===15)oval(ctx,0,-.665,.072,.10,accent,{width:.013,texture:true,seed:44});
  if(id===16){
    for(const s of [-1,1])oval(ctx,s*.109,-.72,.141,.077,accent,{angle:s*-.24,ink:null});
    shape(ctx,[[-.032,-.92],[.035,-.92],[.052,-.65],[-.043,-.65]],cream,{ink:null});
    oval(ctx,0,-.583,.124,.077,cream,{ink:null});
  }
  if(id===18){oval(ctx,0,-.585,.198,.101,cream,{ink:null});whiskers(ctx,0,-.585,.27);}
  if(id===23){oval(ctx,0,-.572,.133,.091,cream,{ink:null});for(const [x,y] of [[0,-.854],[-.1,-.84],[.099,-.84]])whiteMark(ctx,x,y,.021,.028);}

  scarf(ctx,team,pose);
  const faceY=id===3?-.682:id===6?-.752:id===22?-.744:-.728;
  face(ctx,0,faceY,{pose,separation:id===1?.137:id===6?.107:id===22?.146:.110,
    mouth:id===3?.15:id===6?.208:id===22?.197:.171,nose:![1,4,9,11,15].includes(id),
    noseColor:id===0||id===3?'#c58886':DARK,beak:id===9,cheeks:![1,6,14,16,22].includes(id)});
  if(id===6){for(const s of [-1,1])oval(ctx,s*.065,-.573,.015,.011,accent,{ink:null});}
  if(id===14||id===16)for(const s of [-1,1])whiteMark(ctx,s*.11-.006,faceY-.013,.009,.011);
  if(id===10&&pose!=='surprise')oval(ctx,.013,-.53,.028,.032,'#d88e82',{ink:null});
  if(id===18&&pose==='idle'){
    oval(ctx,0,-.242,.075,.059,'#b3ada0',{width:.012,texture:true,seed:51});
    oval(ctx,-.072,-.248,.044,.035,coat,{width:.012});oval(ctx,.072,-.248,.044,.035,coat,{width:.012});
  }
}
function makeCanvas(ctx,width,height){
  let canvas;
  if(typeof OffscreenCanvas==='function')canvas=new OffscreenCanvas(width,height);
  else if(typeof document!=='undefined')canvas=document.createElement('canvas');
  else if(ctx.canvas?.constructor)try{canvas=new ctx.canvas.constructor(width,height);}catch{}
  if(!canvas)return null;canvas.width=width;canvas.height=height;return canvas;
}
function camera(project,x,y,z){
  const p=project([x,y,z]),right=project([x+1,y,z]),up=project([x,y+1,z]),forward=project([x,y,z+1]);
  const scale=Math.hypot(right[0]-p[0],forward[0]-p[0]);
  return {p,scale,lift:scale>0?Math.abs(up[1]-p[1])/scale:.8};
}
function bake(ctx,id,team,pose,step,noBase,unit){
  const canvas=makeCanvas(ctx,Math.ceil(unit*1.54),Math.ceil(unit*1.52));
  const cc=canvas?.getContext('2d');if(!cc)return null;
  cc.translate(unit*.77,unit*1.35);cc.scale(unit,unit);
  paintCharacter(cc,id,team,pose,step/4,noBase);return canvas;
}
function badge(ctx,x,y,size,team,index){
  const r=Math.max(3.5,size*.12);
  ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.arc(0,0,r,0,TAU);
  ctx.fillStyle=CREAM;ctx.fill();ctx.strokeStyle=team;ctx.lineWidth=Math.max(.7,r*.17);ctx.stroke();
  ctx.font='800 '+Math.max(6,r*1.6)+'px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=DARK;
  ctx.fillText(String(index+1),0,0);ctx.restore();
}
// Optional pose is purely visual. Rules, identity and the projected foot remain
// unchanged. No animation loop is started by an icon or a character preview.
export function drawZodiac(ctx,project,x,y,z,size,animal,teamColor,index,pose={}){
  const id=isAnimal(animal)?animal:0,{p,scale,lift}=camera(project,x,y,z);
  if(!(scale>0&&size>0))return;
  const action=ANIMAL_POSES.includes(pose.action)?pose.action:'idle',step=Math.floor(clamp(Number(pose.phase)||0,0,.999)*4);
  const target=scale*size,unit=target>70?160:112,heightScale=clamp(lift+.12,.70,1);
  const team=/^#[0-9a-f]{6}$/i.test(teamColor)?teamColor:'#bb8762',noBase=!!pose.noBase;
  const key=[id,team,action,action==='run'?step:0,noBase,unit].join('/');
  let sprite=cache.get(key);
  if(!sprite){sprite=bake(ctx,id,team,action,step,noBase,unit);if(sprite){if(cache.size>=180)cache.delete(cache.keys().next().value);cache.set(key,sprite);}}
  ctx.save();ctx.translate(...p);ctx.rotate(Number(pose.lean)||0);
  // The foot stays anchored to the rule-driven hop. A single squash/stretch
  // makes take-off and landing readable without an extra animation loop.
  if(action==='hop'){
    const phase=clamp(Number(pose.phase)||0,0,1);
    const wave=Math.sin(Math.PI*phase);
    const stretch=wave*(.12-Math.exp(-(((phase-.88)/.10)**2))*.24);
    ctx.scale(1-stretch*.65,1+stretch);
  }
  if(pose.facing===-1)ctx.scale(-1,1);
  if(sprite)ctx.drawImage(sprite,-.77*target,-1.35*target*heightScale,sprite.width/unit*target,sprite.height/unit*target*heightScale);
  else{ctx.scale(target,target*heightScale);paintCharacter(ctx,id,team,action,step/4,noBase);}
  ctx.restore();
  if(index!==undefined)badge(ctx,p[0],p[1]+target*.04,target,team,index);
}

export function drawCharacterPreview(ctx,id,team='#b7835f',width=100,height=100,pose={}){
  ctx.clearRect(0,0,width,height);
  const unit=Math.min(width*.77,height*.76),project=([x,y,z])=>[width/2+x*unit,height*.88-y*unit+z*unit*.45];
  drawZodiac(ctx,project,0,0,0,1,id,team,undefined,pose);
}
