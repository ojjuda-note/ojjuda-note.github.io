// Deterministic physics derived from the supplied tank-game.zip. Shared by the server and display.

export const WEAPONS=[
  {name:'일반탄',price:0,desc:'기본 포탄',ammo:Infinity,r:28.8,dmg:34},
  {name:'대형탄',price:0,desc:'폭발 범위가 넓지만 일반탄보다 피해가 약해요',ammo:Infinity,r:50.4,dmg:24},
  {name:'산탄',price:0,desc:'세 발이 앞선 폭발로 파인 땅을 통과해요. 한 발 위력은 일반탄의 3분의 1',ammo:Infinity,r:16.8,dmg:11,count:3,kind:'scatter'},
  {name:'분열탄',price:2,desc:'정점에서 5발로 갈라져 집중 폭격해요. 한 발 기본 피해 14',ammo:Infinity,r:28.8,dmg:14,kind:'mirv'},
  {name:'통통탄',price:1,desc:'땅에서 세 번 튀고 터져요. 위력은 일반탄과 같아요',ammo:Infinity,r:28.8,dmg:34,kind:'bounce'},
  {name:'굴러탄',price:2,desc:'비탈을 굴러 적을 노려요. 일반탄보다 강한 기본 피해 42',ammo:Infinity,r:28.8,dmg:42,kind:'roll'},
  {name:'굴착탄',price:1,desc:'일반탄과 같은 폭으로 3배 깊게 파요. 직접 피해는 적고 낙하를 노려요',ammo:Infinity,r:28.8,dmg:12,kind:'dig',craterScaleY:3},
  {name:'흙폭탄',price:1,desc:'핵탄 범위의 60%에 흙더미를 쌓아요. 직접 피해는 없어요',ammo:Infinity,r:120,dmg:0,kind:'dirt'},
  {name:'핵탄',price:5,desc:'넓은 범위에서 큰 폭발을 일으켜요.',ammo:Infinity,r:200,dmg:130},
  {name:'관통탄',price:3,desc:'땅을 뚫고 들어가 터지고, 그 자리에서 두 번 더 튀어나가 터져요',ammo:Infinity,r:28.8,dmg:26,kind:'pierce',pen:30,stage:0},
  {name:'치료탄',price:1,desc:'일반탄 두 배 범위의 모든 생존 탱크 에너지 +25 (최대 100). 땅은 파이지 않아요',ammo:Infinity,r:57.6,dmg:0,kind:'heal',heal:25},
  {name:'이사탄',price:1,desc:'포탄이 떨어진 자리로 내 탱크가 이동해요. 탱크와 지형에 피해가 없어요',ammo:Infinity,r:21.6,dmg:0,kind:'teleport'},
  {name:'유도탄',price:3,desc:'탄착점에서 핵탄 범위 안의 가장 가까운 적을 85% 확률로 추적해요. 실패하면 그 자리에서 폭발. 위력은 일반탄과 같아요',ammo:Infinity,r:28.8,dmg:34,kind:'homing',accuracy:.85},
  {name:'벙커버스터',price:3,desc:'탄착점으로 미사일이 수직 낙하해 땅속을 깊고 넓게 파요',ammo:Infinity,r:86.4,dmg:34,kind:'bunker',depth:140,shaft:8},
  {name:'강철비',price:0,desc:'정점에서 10발이 넓게 퍼져요. 한 발 위력은 일반탄의 10분의 1, 폭발 범위는 산탄과 같아요',ammo:Infinity,r:16.8,dmg:3.4,kind:'steelrain',pellets:10}
];
// The regular loadout stays compact. New matches can unlock the emergency round.
export const PLAYABLE_WEAPONS=Object.freeze([0,6]);
export const NUCLEAR=8;
// The compact loadout reuses the ledger's two-coin slot; old replays keep their split shell.
export const STRAIGHT_PIERCE=3;
const STRAIGHT_ROUND=Object.freeze({name:'관통탄',price:2,desc:'맵 끝까지 직진해 흙과 방어막을 뚫고, 맞은 탱크마다 피해 15를 줘요.',kind:'straight',r:5,dmg:15,color:'#8ff6ff'});
const STRAIGHT_HITBOX=Object.freeze({rx:11.5,ry:6,lineWidth:0});
export const canUsePiercing=hp=>Number.isFinite(hp)&&hp>0&&hp<=40;
export function straightRange(x,y,dx,dy,width,height){
 const horizontal=Math.abs(dx)<1e-10?Infinity:((dx>0?width:0)-x)/dx;
 const vertical=Math.abs(dy)<1e-10?Infinity:((dy>0?height:0)-y)/dy;
 return Math.max(0,Math.min(horizontal,vertical));
}
export const ENERGY_PACK=Object.freeze({price:2,amount:25});
export const canUseNuclear=(hp)=>Number.isFinite(hp)&&hp>0&&hp<20;
export const ARMOR_BARRIER=Object.freeze({rx:16,ry:13,lineWidth:1.3,color:'#83d8ff'});
export function shellRadius(w){
 if(w===WEAPONS[NUCLEAR]||w.name==='핵탄')return 6;
 if(w.kind==='steelrain')return 4;
 if(w.kind==='steelrain-pellet')return 2.2;
 return w.kind==='homing'||w.r>60?3.6:2.6;
}
export const DEFENSE_ITEMS=Object.freeze({
 deflect:{name:'편향장',desc:'방어막에 닿은 적 포탄 한 발을 부드럽게 위로 휘게 해요.',color:'#78eada',rx:38,ry:38,lineWidth:2},
 reflect:{name:'반사 장갑',desc:'방어막에 닿은 적 포탄 한 발을 되튕겨요.',color:'#9ab9ff',rx:19,ry:16,lineWidth:2},
 cushion:{name:'충격 흡수판',desc:'다음 적 포탄의 폭발 피해를 절반으로 줄여요.',color:'#ffca78',rx:19,ry:16,lineWidth:2}
});
const PIERCE=[WEAPONS[9],{name:'',r:28.8,dmg:20,kind:'pierce',pen:24,stage:1},{name:'',r:28.8,dmg:12,kind:'pierce',pen:18,stage:2}];
const MIRV_CHILD={name:'',r:28.8,dmg:14};
const STEEL_RAIN_CHILD={name:'강철비 자탄',r:WEAPONS[2].r,dmg:WEAPONS[0].dmg/10,kind:'steelrain-pellet'};

export const TANK_MODELS=Object.freeze({
 needle:{name:'송곳',role:'정밀형',guide:.80,spread:.026,damage:20,armor:.20,color:'#909e59',volley:1},
 bastion:{name:'철벽',role:'방어형',guide:.45,spread:.058,damage:30,armor:.40,color:'#707f9b',volley:2},
 thunder:{name:'우레',role:'화력형',guide:.15,spread:.095,damage:45,armor:.20,color:'#bd6649',volley:1}
});
// Saved matches replay with the damage and armor used when their room opened.
const priorTankModels={
 ...TANK_MODELS,
 needle:{...TANK_MODELS.needle,damage:30,armor:0},
 bastion:{...TANK_MODELS.bastion,damage:20}
};
const SPECIAL_ROUNDS=Object.freeze({
 needle:{name:'집중탄',price:1,desc:'좌우 오차가 3분의 1로 줄어요. 좁은 범위에 피해를 줘요.',r:22,dmg:30,spreadFactor:1/3,color:'#6ddac0'},
 bastion:{name:'방벽탄',price:1,desc:'약한 두 발을 쏘고 방벽을 펼쳐요. 포탄 피해를 한 번 최대 12 막으면 사라져요.',r:24,dmg:17,shield:12,color:'#8ac8ff'},
 thunder:{name:'파쇄탄',price:1,desc:'일반탄보다 1.5배 넓고 깊게 파요. 직격 위력은 낮아요.',r:43.2,dmg:24,kind:'dig',craterScaleY:2,color:'#ff9668'}
});
export function roundFor(weapon,model,loadout){
 if(weapon===STRAIGHT_PIERCE&&loadout===1)return STRAIGHT_ROUND;
 return weapon===6&&loadout===1&&Object.hasOwn(SPECIAL_ROUNDS,model)?SPECIAL_ROUNDS[model]:WEAPONS[weapon];
}
export const BATTLEFIELDS=Object.freeze(['desert','beach','city']);
const modelIds=Object.keys(TANK_MODELS);
// A fixed sample for each shell keeps replays and retries identical without changing weather or terrain RNG.
function shellSample(seed,shot,seat,pellet){
 let bits=(seed^Math.imul(shot,0x9e3779b9)^Math.imul(seat+1,0x85ebca6b)^Math.imul(pellet+1,0x27d4eb2d))>>>0;
 bits=Math.imul(bits^(bits>>>16),0x21f0aaad);
 bits=Math.imul(bits^(bits>>>15),0x735a2d97);
 return ((bits^(bits>>>15))>>>0)/2147483648-1;
}
const COLORS=['#e8d9a8','#e07a5f','#7fc8f8','#9ad27a','#c792ea','#f6c177','#f28fad','#6ee7d2','#ffffff','#b8a07e','#ff9f43','#8ea4ff'];


const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const PREVIOUS_TANK_SCALE=.5175;
export const TANK_SCALE=PREVIOUS_TANK_SCALE*3;
export const tankScaleFor=saved=>saved.tankSize===3?TANK_SCALE:PREVIOUS_TANK_SCALE;
const G=.15,SLOW=.35,FUEL=150,CS=2;
const isBasicWeapon=w=>Number.isInteger(w)&&WEAPONS[w]?.price===0;
export const WIND_MAX=.019;
const windBand=wind=>{const strength=Math.round(Math.abs(wind)/WIND_MAX*10);return strength<=3?0:strength<=7?1:2;};
// Deterministic weather samples; the engine advances the sample only at a new turn.
// Strength bands 0–3 / 4–7 / 8–10 have 70% / 20% / 10% probability.
export function windAt(seed,time){
 const index=Math.floor(time/2800);
 let x=(seed^Math.imul(index,0x9e3779b9))>>>0;
 x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);
 const bits=(x^(x>>>15))>>>0,sample=(bits>>>1)/2147483648;
 const strength=sample<.7?Math.floor(sample/.7*4):sample<.9?4+Math.floor((sample-.7)/.2*4):8+Math.floor((sample-.9)/.1*3);
 return strength===0?0:(bits&1?-1:1)*strength/10*WIND_MAX;
}
export function mapWidth(saved){
 // Keep existing terrain intact; new battles use two thirds of the former width.
 return saved.width??(saved.terrain?(saved.terrain.length-1)*CS:Math.round(800*Math.max(3,Math.ceil(saved.names.length/3)+1)*2/3));
}
export function currentWind(saved){
 const index=saved.windIndex??Math.floor((saved.windTime??0)/2800);
 if(saved.wind===undefined)return windAt(saved.weatherSeed??saved.seed,index*2800);
 // Preserve the displayed 0–10 strength when resuming a stronger, older wind.
 // Record the scale in snapshots so reconnecting cannot repeatedly halve it.
 const priorMax=Number.isFinite(saved.windMax)&&saved.windMax>0?saved.windMax:.038;
 return clamp(saved.wind*(WIND_MAX/priorMax),-WIND_MAX,WIND_MAX);
}
// Stored weather and the HUD share a fixed scale. Matches select how far that wind pushes a shell.
export const windPush=(saved,wind)=>saved.windRules===2?2*wind:wind;
export const TEAM_NAMES=Object.freeze(['청팀','홍팀']);
const TEAM_COLORS=['#63bbff','#ff817c'];
export const teamOf=(seat,teams)=>teams?.[seat]??seat%2;
// Place undecided players first, then add just enough computers to balance the sides.
export function planTeams(picks){
 if(!Array.isArray(picks)||!picks.length||picks.length>12||picks.some(t=>t!==null&&t!==0&&t!==1))throw Error('invalid_options');
 const counts=[0,0];
 for(const t of picks)if(t!==null)counts[t]++;
 if(Math.max(...counts)>6)throw Error('team_full');
 const teams=picks.map(t=>{
  if(t!==null)return t;
  const side=counts[0]<=counts[1]?0:1;counts[side]++;return side;
 });
 const smaller=counts[0]<counts[1]?0:1;
 return teams.concat(Array(Math.abs(counts[0]-counts[1])).fill(smaller));
}
export const allied=(game,a,b)=>game.teamBattle===true&&a!==b&&teamOf(a,game.teams)===teamOf(b,game.teams);
export function createEngine(saved){
 const sideOf=i=>teamOf(i,saved.teams);
 const battlefield=BATTLEFIELDS.includes(saved.battlefield)?saved.battlefield:null;
 const models=saved.modelBalance===2?TANK_MODELS:priorTankModels;
 const TS=tankScaleFor(saved),large=saved.tankSize===3,loadout=saved.loadout;
 const trackMargin=large?Math.ceil(13.5*TS):6;
 const labelOffset=Math.max(24,30*TS+4);
 const spawnMargin=Math.max(20,trackMargin);
 let rng=saved.seed>>>0;
 const random=()=>{rng=(Math.imul(1664525,rng)+1013904223)>>>0;return rng/4294967296;};
 let NT=saved.names.length,VW=800,W=mapWidth(saved),H=450,MH=720,PL=350;
 let FLOOR=MH-4,FR=Math.floor(FLOOR/CS),GW=Math.ceil((W+1)/CS),GH=Math.ceil(MH/CS)+1;
 let K=Math.sqrt(W*1.15*G)/100,WINDMAX=WIND_MAX,windTime=saved.windTime??0,weatherSeed=saved.weatherSeed??saved.seed;
 let windIndex=saved.windIndex??Math.floor(windTime/2800),wind=currentWind(saved);
 let ground=new Float32Array(W+1),mask=new Uint8Array(GW*GH),active=new Set(),tDirty=true;
 const drilledSoil=new Set();
 let inheritedTunnels=saved.tunnels;
 let far=[],stars=[],tanks=[],turn=saved.turn??0,state='aim',shots=[],booms=[],bits=[],floats=[],paths=[];
 let turnOrder=[],round=Number.isSafeInteger(saved.round)&&saved.round>0?saved.round:1;
 let turnSeed=Number.isInteger(saved.turnSeed)?saved.turnSeed>>>0:((saved.weatherSeed??saved.seed)^0x6d2b79f5)>>>0;
 let shotNo=saved.shotNo||0,settleT=0,frame=0,dirty=0,over=!!saved.over,runId=saved.runId;
 let quake=null,quaked=false;
 const prepTerrainCanvas=()=>{dirty++;},syncUI=()=>{},sfx=()=>{};

function shuffleSpawns(positions){
 for(let i=positions.length-1;i>0;i--){
  const j=Math.floor(random()*(i+1));
  [positions[i],positions[j]]=[positions[j],positions[i]];
 }
}

function genWorld(){
  const waves=[];
  const lo=Math.min(H*0.38,PL-60),span=PL-lo;
  for(let i=0;i<5;i++)waves.push({f:(i+1)*(0.6+random()*0.9)*Math.PI*2/(VW*1.4),p:random()*7,a:span*0.3/(i+1)});
  waves.push({f:Math.PI*2/W*(1+random()),p:random()*7,a:span*0.18});
  const base=lo+span*(0.5+random()*0.15);
  for(let x=0;x<=W;x++){let y=base;for(const w of waves)y+=Math.sin(x*w.f+w.p)*w.a;ground[x]=clamp(y,lo,PL);}
  buildMask();
}

function flatten(cx,half){const y=ground[cx];for(let x=cx-half;x<=cx+half;x++)if(x>=0&&x<=W)ground[x]=y;}

function buildMask(){
  FR=Math.floor(FLOOR/CS);GW=Math.ceil((W+1)/CS);GH=Math.ceil(MH/CS)+1;
  mask=new Uint8Array(GW*GH);
  for(let cx=0;cx<GW;cx++){const h=ground[Math.min(W,cx*CS)];for(let cy=Math.floor(h/CS);cy<GH;cy++)mask[cy*GW+cx]=1;}
  prepTerrainCanvas();active.clear();
}

const cellSolid=(cx,cy)=>cx>=0&&cx<GW&&cy>=0&&(cy>=FR||mask[cy*GW+cx]===1);
const solid=(x,y)=>x>=0&&x<=W&&cellSolid(Math.floor(x/CS),Math.floor(y/CS));
function below(x,y){const cx=clamp(Math.floor(x/CS),0,GW-1);let cy=Math.max(0,Math.floor(y/CS));while(cy<FR&&!cellSolid(cx,cy))cy++;return cy*CS;}
const surf=x=>below(x,0);

function wake(x0,x1){for(let cx=Math.max(0,Math.floor(x0/CS));cx<=Math.min(GW-1,Math.floor(x1/CS));cx++)active.add(cx);tDirty=true;}

function settleSand(columns=active,passes=3,projectile=null){
  for(const cx of columns){
    // Start the fall behind the projectile, after the cutter clears this column.
    if(projectile&&Math.abs((cx+.5)*CS-projectile.x)<=projectile.w.r+CS)continue;
    let moved=false;
    for(let p=0;p<passes;p++)for(let cy=FR-2;cy>=0;cy--){const i=cy*GW+cx;if(mask[i]&&!mask[i+GW]){mask[i+GW]=1;mask[i]=0;moved=true;}}
    if(moved)tDirty=true;else columns.delete(cx);
  }
}

function startQuake(x){
 quaked=true;quake={x,t:0,phase:'rumble',ticks:0,tops:null};
 wake(0,W);
}

function touchBedrock(s,y=s.y){
 if(quaked||!(s.w.dmg>0)||s.x<0||s.x>W||y<FLOOR)return;
 if(!cellSolid(Math.floor(s.x/CS),FR-1))startQuake(s.x);
}

function blastBedrock(b,r){
 if(quaked||b.fx||b.outside||!(b.w.dmg>0))return;
 // Collision stops a shell at the thin soil or wall just ABOVE the floor.
 // Detect the blast opening/reaching the bottom row too, after carving it.
 // Use the same cell centers and vertical scale as circleCells, including caves.
 const dy=(FLOOR-CS/2-b.y)/(b.w.craterScaleY??1);
 if(Math.abs(dy)>r)return;
 const reach=Math.sqrt(r*r-dy*dy);
 for(let cx=Math.max(0,Math.ceil((b.x-reach)/CS-.5));cx<=Math.min(GW-1,Math.floor((b.x+reach)/CS-.5));cx++){
  if(!cellSolid(cx,FR-1)){startQuake(clamp(cx*CS+CS/2,0,W));return;}
 }
}

function collapseQuake(){
 if(!quake.tops){
  quake.phase='collapse';quake.tops=Int16Array.from({length:GW},(_,cx)=>surf(cx*CS)/CS);
  // Move each column halfway toward the mean, retaining half of the relief.
  // Cumulative integer rounding preserves every soil cell across the whole map.
  const total=quake.tops.reduce((sum,top)=>sum+top,0);let sum=0,placed=0;
  quake.targets=Int16Array.from(quake.tops,top=>{
   sum+=top*GW+total;
   const next=Math.floor(sum/(2*GW)),target=next-placed;placed=next;return target;
  });
 }
 const {tops,targets}=quake,rate=Math.max(1,Math.ceil(++quake.ticks*.65));
 let removed=0,capacity=0,remaining=false;
 // Falling soil accelerates faster than tanks, so they genuinely lose support
 // and keep their falling velocity until landing instead of riding the ground.
 for(let cx=0;cx<GW;cx++){
  const top=tops[cx],count=Math.min(rate,Math.max(0,targets[cx]-top));
  for(let i=0;i<count;i++)mask[(tops[cx]++)*GW+cx]=0;
  removed+=count;capacity+=Math.max(0,tops[cx]-targets[cx]);
  if(tops[cx]<targets[cx])remaining=true;
  if(count&&cx%12===0&&quake.ticks%4===0&&bits.length<96)
   bits.push({x:cx*CS,y:top*CS,vx:cx*CS<quake.x?.5:-.5,vy:.2,life:28,c:'#b9a783',s:2});
 }
 // Distribute exactly the removed volume proportionally between all low areas.
 // Cumulative rounding avoids a left/right bias and preserves soil each frame.
 let filled=0,seen=0;
 if(removed)for(let cx=0;cx<GW;cx++){
  seen+=Math.max(0,tops[cx]-targets[cx]);
  const share=Math.floor(seen*removed/capacity),count=share-filled;filled=share;
  for(let i=0;i<count;i++)mask[(--tops[cx])*GW+cx]=1;
 }
 if(removed)tDirty=true;
 // Deposited soil supports a tank from below instead of leaving it buried.
 // A tank already falling still receives the usual landing damage once.
 for(const t of tanks){const y=tops[clamp(Math.floor(t.x/CS),0,GW-1)]*CS;if(t.y>y){t.y=y;land(t);}}
 if(!remaining)quake=null;
}

function circleCells(x,y,r,v,vertical=1){const r2=r*r,ry=r*vertical;
  for(let cy=Math.max(0,Math.floor((y-ry)/CS));cy<=Math.min(FR-1,Math.floor((y+ry)/CS));cy++){const py=(cy*CS+CS/2-y)/vertical;
    for(let cx=Math.max(0,Math.floor((x-r)/CS));cx<=Math.min(GW-1,Math.floor((x+r)/CS));cx++){const px=cx*CS+CS/2-x;if(px*px+py*py<=r2)mask[cy*GW+cx]=v;}}
  wake(x-r,x+r);}

function carve(x,y,r,vertical=1){circleCells(x,y,r,0,vertical);}

function fillCircle(x,y,r){circleCells(x,y,r,1);}

function mkTank(x,i,name,cpu){return{x,y:surf(x),vy:0,color:saved.teamBattle?TEAM_COLORS[sideOf(i)]:COLORS[i],ang:90,pow:5,name,hp:100,ammo:WEAPONS.map(w=>w.ammo),w:0,basicWeapon:0,cpu,hitT:0,fuel:FUEL,...(battlefield?{model:modelIds[(i+(saved.seed>>>0)%3)%3]}:{})};}

function shuffleTurns(){
 turnOrder=tanks.flatMap((t,i)=>t.hp>0?[i]:[]);
 for(let i=turnOrder.length-1;i>0;i--){
  turnSeed=(Math.imul(turnSeed,1664525)+1013904223)>>>0;
  const j=Math.floor(turnSeed/4294967296*(i+1));
  [turnOrder[i],turnOrder[j]]=[turnOrder[j],turnOrder[i]];
 }
 if(saved.teamBattle){
  const sides=[turnOrder.filter(i=>sideOf(i)===0),turnOrder.filter(i=>sideOf(i)===1)];
  let side=1-sideOf(turn);
  turnOrder=[];
  while(sides[0].length||sides[1].length){
   if(sides[side].length)turnOrder.push(sides[side].pop());
   side=1-side;
  }
 }
 round++;
}

function tip(t){const a=t.ang*Math.PI/180;return{x:t.x+Math.cos(a)*18*TS,y:t.y-9*TS-Math.sin(a)*18*TS};}


function startTurn(i,changeWind=true){
 if(changeWind){
  const previous=wind;wind=windAt(weatherSeed,++windIndex*2800);
  // Preserve the chosen 70/20/10 band when avoiding the previous turn's wind.
  const band=windBand(wind);
  while(wind===previous||windBand(wind)!==band)wind=windAt(weatherSeed,++windIndex*2800);
 }
 turn=i;const t=tanks[i];delete t.shield;delete t.repaired;t.fuel=FUEL;t.ang=t.lastAng??90;t.pow=t.lastPow??5;t.w=t.basicWeapon;state='aim';
}
function fire(){
 inheritedTunnels=undefined;
 const t=tanks[turn],w=roundFor(t.w,t.model,loadout);
 if(w.shield)t.shield=w.shield;
 shotNo++;t.lastAng=t.ang;t.lastPow=t.pow;
 if(w===STRAIGHT_ROUND){
  const p=tip(t),a=t.ang*Math.PI/180,dx=Math.cos(a),dy=-Math.sin(a),speed=12+t.pow*.14;
  shots.push({x:p.x,y:p.y,vx:dx*speed,vy:dy*speed,w,age:0,owner:turn,trail:[p.x,p.y],n:shotNo,
   speed,remaining:straightRange(p.x,p.y,dx,dy,W,MH),hitSeats:new Set()});
  state='fly';return;
 }
 const model=models[t.model];
 const spreadMultiplier=saved.rangeAccuracy===2?2.5:saved.rangeAccuracy===1?1:0;
 const rangedRound=PLAYABLE_WEAPONS.includes(t.w)||(saved.equipment===1&&t.w===NUCLEAR);
 const rangeSpread=rangedRound&&model?model.spread*spreadMultiplier*(w.spreadFactor??1):0;
 const twin=model?.volley===2&&PLAYABLE_WEAPONS.includes(t.w);
 const a=t.ang*Math.PI/180,sp=t.pow*K,p=tip(t),n=twin?2:(w.count||1);
 for(let i=0;i<n;i++){
  const da=twin?0:(i-(n-1)/2)*.07;
  const deviation=rangeSpread?{originX:p.x,nominalX:p.x,offset:0,slope:rangeSpread*shellSample(weatherSeed,shotNo,turn,i)}:null;
  shots.push({deviation,delay:twin?i*7:0,x:p.x,y:p.y,vx:Math.cos(a+da)*sp,vy:-Math.sin(a+da)*sp,w,age:0,owner:turn,trail:[p.x,p.y],n:shotNo,b:w.kind==='bounce'?3:0,la:t.ang,canHome:w.kind==='homing'&&random()<w.accuracy});}
 state='fly';
}

function explodeOutside(s){
  if(s.dead)return;
  if(s.w.kind==='bunker'&&!s.bunker){callBunker(s);return;}
  // Keep the real impact center; terrain and tank effects reach across the edge.
  explode(s.x,s.y,s.w,s,true);
  s.dead=true;
}

function touchesBarrier(s,t,shape,fromX,fromY){
  const padding=shellRadius(s.w)+shape.lineWidth*TS/2;
  const rx=shape.rx*TS+padding,ry=shape.ry*TS+padding;
  const x=(fromX-t.x)/rx,y=(fromY-t.y+6*TS)/ry;
  const dx=(s.x-fromX)/rx,dy=(s.y-fromY)/ry,length2=dx*dx+dy*dy;
  const along=length2?clamp(-(x*dx+y*dy)/length2,0,1):0;
  return (x+along*dx)**2+(y+along*dy)**2<=1;
}
function consumeItem(t){
  floats.push({x:t.x,y:t.y-labelOffset,txt:DEFENSE_ITEMS[t.defense].name+' 소모',t:0});
  delete t.defense;
}
function projectileGuard(s,seat){
  s.guards??=new Map();
  if(!s.guards.has(seat))s.guards.set(seat,{});
  return s.guards.get(seat);
}
function intercept(s,t,i,fromX,fromY){
  if(i===(s.sourceSeat??s.owner))return false;
  const item=DEFENSE_ITEMS[t.defense];
  if(item&&touchesBarrier(s,t,item,fromX,fromY)){
    const dx=s.x-t.x,dy=s.y-(t.y-6*TS);
    if(t.defense==='cushion'){
      if(s.w.dmg>0){projectileGuard(s,i).cushion=true;consumeItem(t);}
    }else{
      if(t.defense==='deflect'){
        if((fromX-t.x)*s.vx+(fromY-t.y+6*TS)*s.vy>=0)return false;
        for(let f=.2;f<1;f+=.2)if(solid(s.x-dx*f,s.y-dy*f))return false;
        const side=Math.abs(s.vx)>.7?Math.sign(s.vx):Math.sign(dx)||1;
        const pitch=Math.atan2(s.vy,side*s.vx),target=Math.min(-.83,Math.max(-Math.PI/2,pitch-.3));
        s.bend={progress:0,turn:side*(target-pitch)};
      }else{
        const backward=-Math.sign(s.vx)||Math.sign(dx)||1;
        s.vx=backward*Math.max(2.4,Math.abs(s.vx)*.9);s.vy=-Math.max(2.6,Math.abs(s.vy)*.8);
        s.sourceSeat=i;s.bend=null;
      }
      consumeItem(t);s.deviation=null;s.ignoreSeat=i;s.clearRadius=item.rx*TS+7;
      return true;
    }
  }
  if(t.shield>0&&s.w.dmg>0&&touchesBarrier(s,t,ARMOR_BARRIER,fromX,fromY)){
    projectileGuard(s,i).armor=t.shield;t.shield=0;
    floats.push({x:t.x,y:t.y-labelOffset-12,txt:'방벽 소모',t:0});
  }
  return false;
}
function bendFlight(s,h){
  const bend=s.bend,p=bend.progress;
  const next=Math.min(1,p+Math.hypot(s.vx,s.vy)*h/(25*TS));
  // Integrate an eased rotation along the travelled arc without changing speed.
  const angle=bend.turn*(Math.cos(Math.PI*p)-Math.cos(Math.PI*next))/2;
  const c=Math.cos(angle),n=Math.sin(angle),vx=s.vx;
  s.vx=vx*c-s.vy*n;s.vy=vx*n+s.vy*c;
  bend.progress=next;if(next===1)s.bend=null;
}
// Register every cut column so unsupported soil starts falling behind the shot.
function drillSegment(x,y,nx,ny,r){
 const dx=nx-x,dy=ny-y,length2=dx*dx+dy*dy;
 const left=Math.max(0,Math.floor((Math.min(x,nx)-r)/CS)),right=Math.min(GW-1,Math.floor((Math.max(x,nx)+r)/CS));
 const top=Math.max(0,Math.floor((Math.min(y,ny)-r)/CS)),bottom=Math.min(FR-1,Math.floor((Math.max(y,ny)+r)/CS));
 for(let cy=top;cy<=bottom;cy++)for(let cx=left;cx<=right;cx++){
  const index=cy*GW+cx;if(!mask[index])continue;
  const px=(cx+.5)*CS-x,py=(cy+.5)*CS-y;
  const along=length2?clamp((px*dx+py*dy)/length2,0,1):0;
  if((px-dx*along)**2+(py-dy*along)**2<=r*r){
   mask[index]=0;drilledSoil.add(cx);tDirty=true;
  }
 }
}
function stepStraight(s){
 const fromX=s.x,fromY=s.y,travel=Math.min(s.remaining,s.speed);
 s.x+=s.vx*travel/s.speed;s.y+=s.vy*travel/s.speed;s.remaining-=travel;
 drillSegment(fromX,fromY,s.x,s.y,s.w.r);
 for(const [seat,t] of tanks.entries()){
  if(seat===s.owner||allied(saved,s.owner,seat)||t.hp<=0||s.hitSeats.has(seat))continue;
  if(!touchesBarrier(s,t,STRAIGHT_HITBOX,fromX,fromY))continue;
  s.hitSeats.add(seat);t.hp=Math.max(0,t.hp-s.w.dmg);t.hitT=30;
  floats.push({x:t.x,y:t.y-labelOffset,txt:'-'+s.w.dmg,t:0});syncUI();
 }
 s.age++;s.trail.push(s.x,s.y);
 if(s.remaining<=0){s.dead=true;paths.push({pts:s.trail,c:tanks[s.owner].color,o:s.owner,n:s.n});}
}

// Decode tunnels from 1.19.0 saves so they settle during the next shot.
function restoreTunnels(rows){
 for(const [cy,first,hex] of rows){
  for(let i=0;i<hex.length;i+=2){
   const byte=parseInt(hex.slice(i,i+2),16),start=(first+i/2)*8;
   for(let bit=0;bit<8;bit++)if(byte&(1<<bit)){
    const cx=start+bit;
    mask[cy*GW+cx]=0;drilledSoil.add(cx);
   }
  }
 }
}

function checkHit(s,fromX,fromY){
  if(s.y>MH+40){explodeOutside(s);return;}
  if(s.x<0||s.x>W){
    // Invisible flat ground continues each edge at its current surface height.
    // Airborne shells can travel out and return; only ground contact ends a miss.
    if(s.y>=surf(s.x))explodeOutside(s);
    return;
  }
  touchBedrock(s);
  for(let i=0;i<tanks.length;i++){const t=tanks[i];if(t.hp<=0||allied(saved,s.sourceSeat??s.owner,i))continue;if(i===(s.sourceSeat??s.owner)&&s.age<24)continue;
    const distance=Math.hypot(s.x-t.x,s.y-(t.y-6*TS));
    if(s.ignoreSeat===i){
      if(distance<=s.clearRadius)continue;
      delete s.ignoreSeat;
    }
    if((t.defense||t.shield>0)&&intercept(s,t,i,fromX,fromY))return;
    if(distance<12*TS){
      if(large&&(s.w===WEAPONS[0]||s.w===roundFor(6,tanks[s.owner]?.model,loadout)))s.directTarget=t;
      impact(s);return;
    }}
  if(s.emerge){if(!solid(s.x,s.y))s.emerge=false;return;}
  if(s.pen){s.pd+=Math.hypot(s.vx,s.vy)*SLOW/2;if(s.pd>=s.w.pen||!solid(s.x,s.y)){explode(s.x,s.y,s.w,s);s.dead=true;}return;}
  if(s.w.kind==='pierce'&&solid(s.x,s.y)){s.pen=true;s.pd=0;s.ivx=s.vx;s.ivy=s.vy;s.vx*=0.6;s.vy*=0.6;return;}
  if(solid(s.x,s.y)){
    if(s.w.kind==='bounce'&&s.b>0){s.b--;let k=0;while(solid(s.x,s.y)&&k++<20)s.y-=1;s.vy=-Math.abs(s.vy)*0.62;s.vx*=0.85;sfx('tick');return;}
    if(s.w.kind==='roll'){s.rolling=true;s.rollT=0;let k=0;while(solid(s.x,s.y)&&k++<20)s.y-=1;s.vx*=0.6;return;}
    impact(s);
  }
}

function impact(s){
  if(s.w.kind==='bunker'){callBunker(s);return;}
  if(s.canHome&&s.x>=0&&s.x<=W){
    let target=-1,nearest=WEAPONS[8].r;
    for(let i=0;i<tanks.length;i++){
      const t=tanks[i];if(i===s.owner||allied(saved,s.sourceSeat??s.owner,i)||t.hp<=0)continue;
      const d=Math.hypot(t.x-s.x,t.y-4-s.y);
      if(d<=nearest&&(target<0||d<nearest)){target=i;nearest=d;}
    }
    s.canHome=false; // One accuracy roll and one target lock per paid shot.
    if(target>=0){
      const t=tanks[target];let ceiling=Math.min(s.y,t.y-4);
      for(let x=Math.min(s.x,t.x);x<=Math.max(s.x,t.x)+CS;x+=CS)ceiling=Math.min(ceiling,surf(x));
      s.homing={target,ceiling:ceiling-24,phase:'rise'};
      return;
    }
  }
  explode(s.x,s.y,s.w,s);s.dead=true;
}

function callBunker(s){
  // The first shell only marks a target. Keep its real x, including off-map hits.
  const surfaceY=surf(s.x);
  shots.push({x:s.x,y:-60,vx:0,vy:20,w:s.w,age:0,owner:s.owner,trail:[s.x,-60],n:s.n,
    bunker:{phase:'fall',targetY:s.y,surfaceY,endY:Math.max(surfaceY,Math.min(FLOOR-1,surfaceY+s.w.depth))}});
  s.dead=true;
}

function dropBunker(s,h){
  const dive=s.bunker;s.vx=0;
  if(dive.phase==='fall'){
    s.vy=20;s.y=Math.min(dive.surfaceY,s.y+s.vy*h);
    if(s.y>=dive.surfaceY){touchBedrock(s);dive.phase='drill';carve(s.x,s.y,s.w.shaft);}
    return;
  }
  s.vy=8;s.y=Math.min(dive.endY,s.y+s.vy*h);
  carve(s.x,s.y,s.w.shaft);
  if(s.y>=dive.endY){if(s.y>=FLOOR-1)touchBedrock(s,FLOOR);explode(s.x,s.y,s.w,s,s.x<0||s.x>W);s.dead=true;}
}

function home(s,h){
  const guide=s.homing,t=tanks[guide.target];
  if(!t||t.hp<=0){explode(s.x,s.y,s.w,s);s.dead=true;return;}
  // Rise above the intervening hills, cross over them, then dive onto the locked enemy.
  // Guidance leaves the original impact point intact and produces one normal blast.
  const x=guide.phase==='rise'?s.x:t.x,y=guide.phase==='dive'?t.y-4:guide.ceiling;
  const dx=x-s.x,dy=y-s.y,d=Math.hypot(dx,dy),speed=7;
  s.vx=d?dx/d*speed:0;s.vy=d?dy/d*speed:0;
  if(d<=speed*h){
    s.x=x;s.y=y;
    if(guide.phase==='dive'){explode(s.x,s.y,s.w,s);s.dead=true;}
    else guide.phase=guide.phase==='rise'?'cross':'dive';
  }else{s.x+=s.vx*h;s.y+=s.vy*h;}
}

function roll(s){
  s.rollT++;const sl=below(s.x+2,s.y-6)-below(s.x-2,s.y-6);
  s.vx+=clamp(sl,-8,8)*0.02;s.vx*=0.985;const nx=s.x+s.vx*SLOW*1.3;
  if(nx<0||nx>W){s.x=nx;explodeOutside(s);return;}
  if(below(nx,s.y-6)<s.y-5)s.vx*=-0.4;else s.x=nx;
  s.y=below(s.x,s.y-6)-1;if(s.rollT%2===0)s.trail.push(s.x,s.y);
  touchBedrock(s,s.y+1);
  for(const t of tanks)if(t.hp>0&&Math.hypot(s.x-t.x,s.y-(t.y-4*TS))<12*TS){explode(s.x,s.y,s.w);s.dead=true;return;}
  if((Math.abs(s.vx)<0.04&&s.rollT>40)||s.rollT>320){explode(s.x,s.y,s.w);s.dead=true;}
}


function burstSteelRain(s){
 s.dead=true;
 // The flash only shows the casing opening; each child owns its own impact.
 booms.push({x:s.x,y:s.y,r:24,t:0,D:18,w:s.w,cr:0,hit:new Set(),owner:s.owner,fx:true,airburst:true,outside:s.x<0||s.x>W});
 for(let i=0;i<s.w.pellets;i++){
  const a=(i/(s.w.pellets-1)-.5)*Math.PI*5/6;
  shots.push({x:s.x,y:s.y,vx:s.vx*.35+Math.sin(a)*4.8,vy:Math.max(0,s.vy)+Math.cos(a)*4.8,
   w:STEEL_RAIN_CHILD,age:99,owner:s.owner,trail:[s.x,s.y],n:s.n,b:0});
 }
}

function explode(x,y,w,s,outside=false){
 const r=w.r,bm={x,y,r,t:0,D:Math.round(Math.min(150,50+r*.8)),w,cr:0,hit:new Set(),owner:s?.owner,sourceSeat:s?.sourceSeat??s?.owner,directTarget:s?.directTarget,guards:s?.guards,outside};
 // Open the crater before another pellet checks terrain, even in this same frame.
 if(w.kind==='scatter'||w.kind==='steelrain-pellet'||w.kind==='dig')carve(x,y,r,w.craterScaleY??1);
 // An off-map teleport has no valid destination; piercing stops at the boundary.
 if(outside&&w.kind==='teleport')bm.fx=true;
 if(w.kind==='dirt')bm.dirt=true;
 if(w.kind==='pierce'&&w.stage<2&&s&&!outside)bm.next={dir:Math.sign(s.vx)||(s.owner===0?1:-1),stage:w.stage+1,owner:s.owner,n:s.n,ang:s.la,vx:s.ivx??s.vx,vy:s.ivy??s.vy};
 booms.push(bm);
}

function growBoom(b){
  b.t++;const k=Math.min(1,b.t/b.D),cr=b.r*(1-Math.pow(1-k,2));
  if(b.next&&b.t>=Math.round(b.D*0.6)){const st=b.next,nw=PIERCE[st.stage],m=Math.hypot(st.vx,st.vy)||1,sp=Math.max(K*20,m*0.75);b.next=null;
    shots.push({x:b.x,y:b.y,vx:st.vx/m*sp,vy:st.vy/m*sp,w:nw,age:99,owner:st.owner,trail:[b.x,b.y],n:st.n,b:0,emerge:true,la:st.ang});sfx('fire');}
  if(b.fx){b.cr=cr;return;}
  if(b.w.kind==='teleport'){
    b.cr=cr;const t=tanks[b.owner];
    if(b.t===1&&t?.hp>0){t.x=clamp(b.x,trackMargin,W-trackMargin);t.y=surf(t.x);t.vy=0;floats.push({x:t.x,y:t.y-labelOffset,txt:'이사!',t:0,teleport:true});}
    return;
  }
  if(b.w.kind==='heal'){
    b.cr=cr;
    for(const t of tanks){if(t.hp<=0||b.hit.has(t))continue;
      if(Math.hypot(t.x-b.x,t.y-4-b.y)<=cr){b.hit.add(t);const healed=Math.min(b.w.heal,100-t.hp);
        if(healed>0){t.hp+=healed;floats.push({x:t.x,y:t.y-labelOffset,txt:'+'+healed,t:0,heal:true});syncUI();}}}
    return;
  }
  if(b.dirt){if(cr>b.cr){fillCircle(b.x,b.y,cr);b.cr=cr;}return;}
  if(cr>b.cr){if(b.w.kind!=='scatter'&&b.w.kind!=='steelrain-pellet'&&b.w.kind!=='dig')carve(b.x,b.y,cr,b.w.craterScaleY??1);b.cr=cr;}
  blastBedrock(b,cr);
  if(b.w.dmg>0)for(const [seat,t] of tanks.entries()){if(t.hp<=0||allied(saved,b.sourceSeat,seat)||b.hit.has(t))continue;
    const d=t===b.directTarget?0:Math.hypot(t.x-b.x,(t.y-(large?6*TS:4))-b.y);
    if(d<b.r+8&&d<=cr+8){b.hit.add(t);
      const f=1-Math.max(0,d-5)/(b.r+8),falloff=Math.pow(f,b.w.damageFalloff??1);
      const attacker=models[tanks[b.owner]?.model],defender=models[t.model];
      const power=attacker&&!(saved.equipment===1&&b.w===WEAPONS[NUCLEAR])?attacker.damage/34/attacker.volley:1;
      let damage=Math.max(1,Math.round(b.w.dmg*power*falloff*(1-(defender?.armor??0))));
      const guard=b.guards?.get(seat);
      if((guard?.cushion||t.defense==='cushion')&&b.sourceSeat!==undefined&&tanks[b.sourceSeat]!==t){
       damage=Math.ceil(damage/2);if(t.defense==='cushion')consumeItem(t);
      }
      const dmg=guard?.armor?Math.max(0,damage-guard.armor):absorbShield(t,damage,true);
      t.hp=Math.max(0,t.hp-dmg);t.hitT=30;floats.push({x:t.x,y:t.y-labelOffset,txt:'-'+dmg,t:0});syncUI();}}
}

function absorbShield(t,damage,shellHit=false){
 const absorbed=Math.min(t.shield||0,damage);
 if(absorbed){t.shield=shellHit?0:t.shield-absorbed;floats.push({x:t.x,y:t.y-labelOffset-12,txt:shellHit?'방벽 소모':'방벽 '+absorbed,t:0});}
 return damage-absorbed;
}
function land(t){if(t.vy>5&&t.hp>0){const d=absorbShield(t,Math.round(Math.round((t.vy-5)*4)*5*(1-(models[t.model]?.armor??0))));t.hp=Math.max(0,t.hp-d);t.hitT=30;floats.push({x:t.x,y:t.y-labelOffset,txt:'낙하 -'+d,t:0});syncUI();}t.vy=0;}

function drive(t,dir){
  if(t.fuel<=0||t.vy>0.6)return false;
  const nx=t.x+dir*0.6;if(nx<trackMargin||nx>W-trackMargin)return false;
  // Measure the grade over the tracks, not a single pixel step in the terrain.
  // One cell of tolerance lets a rasterized 30-degree slope remain traversable.
  const span=26*TS,back=Math.floor(clamp(nx-dir*span/2,0,W)/CS)*CS,front=Math.floor(clamp(nx+dir*span/2,0,W)/CS)*CS;
  const riseLimit=Math.abs(front-back)/Math.sqrt(3)+CS,from=t.y-riseLimit-CS;
  if(below(back,from)-below(front,from)>riseLimit)return false;
  let ny=t.y;while(solid(nx,ny-1)&&t.y-ny<riseLimit)ny-=CS;
  if(t.y-ny>riseLimit||solid(nx,ny-1))return false;
  t.x=nx;t.y=ny;t.fuel=Math.max(0,t.fuel-0.6);
  if(t.fuel<=0)syncUI();
  return true;
}


function gravity(){
 let falling=false;
 for(const t of tanks){if(t.hitT>0)t.hitT--;const gy=below(t.x,t.y);
  if(gy>t.y+.5){t.vy+=.25;t.y+=t.vy;if(t.y>=gy){t.y=gy;land(t);}else falling=true;}else{t.y=gy;land(t);}}
 return falling;
}
function step(){
 frame++;
 if(quake)quake.t++;
 for(const s of shots.slice()){
  if(s.dead)continue;
  if(s.delay>0){s.delay--;continue;}
  if(s.w===STRAIGHT_ROUND){stepStraight(s);continue;}
  if(s.rolling){roll(s);if(s.dead)paths.push({pts:s.trail,c:tanks[s.owner].color,o:s.owner,n:s.n});continue;}
  const h=SLOW/2;
  for(let k=0;k<2&&!s.dead&&!s.rolling;k++){
   if(s.bunker){dropBunker(s,h);continue;}
   if(s.homing){home(s,h);continue;}
   const fromX=s.x,fromY=s.y;
   s.vx+=windPush(saved,wind)*h;s.vy+=G*h;
   if(s.bend)bendFlight(s,h);
   const dx=s.vx*h,drift=s.deviation;
   if(drift){
    drift.nominalX+=dx;
    const distance=Math.abs(drift.nominalX-drift.originX),excess=Math.max(0,distance-96);
    // Grow sideways error smoothly beyond close range, using horizontal distance from the muzzle.
    const offset=drift.slope*excess*excess/(distance+240);
    s.x+=dx+(offset-drift.offset);drift.offset=offset;
   }else s.x+=dx;
   s.y+=s.vy*h;checkHit(s,fromX,fromY);
  }
  s.age++;s.trail.push(s.x,s.y);
  if(!s.dead&&!s.rolling&&s.w.kind==='mirv'&&s.vy>0){s.dead=true;
   for(let j=-2;j<=2;j++)shots.push({x:s.x,y:s.y,vx:s.vx+j*.55,vy:s.vy,w:MIRV_CHILD,age:99,owner:s.owner,trail:[s.x,s.y],n:s.n,b:0});}
  if(!s.dead&&!s.rolling&&s.w.kind==='steelrain'&&s.vy>=0)burstSteelRain(s);
  if(!s.dead&&s.age>12000)explodeOutside(s);
  if(s.dead)paths.push({pts:s.trail,c:tanks[s.owner].color,o:s.owner,n:s.n});
 }
 shots=shots.filter(s=>!s.dead);
 for(const b of booms)growBoom(b);booms=booms.filter(b=>b.t<b.D+22);
 for(const f of floats){f.t++;f.y-=.45;}floats=floats.filter(f=>f.t<70);
 for(const p of bits){p.x+=p.vx;p.y+=p.vy;p.vy+=.12;p.life--;}
 bits=bits.filter(p=>p.life>0);
 if(drilledSoil.size&&!inheritedTunnels&&frame%3===0){
  const piercer=shots.find(s=>s.w===STRAIGHT_ROUND);
  settleSand(drilledSoil,1,piercer);
 }
 if(!shots.length&&booms.every(b=>b.t>=b.D)){
  settleSand();
  if(quake&&!active.size&&!drilledSoil.size)collapseQuake();
 }
 const falling=gravity();
 if(state==='fly'&&!shots.length&&booms.every(b=>b.t>=b.D)&&!falling&&!active.size&&!drilledSoil.size&&!quake){state='settle';settleT=12;}
 if(state==='settle'&&--settleT<=0)finishTurn();
 if(tDirty){dirty++;tDirty=false;}
}
function battleOver(){
 const survivors=tanks.flatMap((tank,i)=>tank.hp>0?[i]:[]);
 return saved.teamBattle?new Set(survivors.map(sideOf)).size<=1:survivors.length<=1;
}
function finishTurn(){
 turnOrder=turnOrder.filter(i=>i!==turn&&tanks[i].hp>0);
 over=battleOver();
 if(over){state='end';return;}
 if(!turnOrder.length)shuffleTurns();
 startTurn(turnOrder[0]);
}
function move(dir){
 if(state!=='aim'||over||tanks[turn].hp<=0)return false;
 const changed=drive(tanks[turn],dir);
 for(let i=0;i<150&&gravity();i++);return changed;
}
function begin(command){
 validateCommand(command);
 if(over||state!=='aim')throw Error('room_unavailable');
 windTime=command.windTime??windTime;frame=0;
 quake=null;quaked=false;
 const t=tanks[turn];
 if(command.model!==undefined&&command.model!==t.model){
  if(loadout===1||!battlefield||t.lastAng!==undefined||!Object.hasOwn(TANK_MODELS,command.model))throw Error('invalid_move');
  t.model=command.model;
 }
 if(command.defense!==undefined&&(saved.equipment!==1||t.defense||t.usedDefense?.includes(command.defense)))throw Error('defense_unavailable');
 for(const dir of command.moves)move(dir);
 if(loadout===1&&command.weapon===STRAIGHT_PIERCE&&(saved.equipment!==1||!canUsePiercing(t.hp)))throw Error('piercing_locked');
 if(saved.equipment===1&&command.weapon===NUCLEAR&&!canUseNuclear(t.hp))throw Error('nuclear_locked');
 if(command.defense!==undefined&&t.hp>0){
  t.defense=command.defense;t.usedDefense=[...(t.usedDefense??[]),command.defense];
 }
 t.ang=command.angle;t.pow=command.power;t.w=command.weapon;
 if(command.basicWeapon!==undefined)t.basicWeapon=command.basicWeapon;
 if(isBasicWeapon(t.w))t.basicWeapon=t.w;
 const price=t.hp>0?roundFor(t.w,t.model,loadout).price:0;
 if(t.hp>0)fire();else finishTurn();
 return price;
}
function snapshot(){
 if(shots.length||active.size||quake||(drilledSoil.size&&!inheritedTunnels))throw Error('simulation_incomplete');
 const terrain=Array.from({length:GW},(_,x)=>surf(x*CS)/CS);
 return {...(saved.teamBattle?{teamBattle:true}:{}),...(saved.teams?{teams:[...saved.teams]}:{}),...(battlefield?{battlefield}:{}),...(saved.modelBalance===2?{modelBalance:2}:{}),...([1,2].includes(saved.rangeAccuracy)?{rangeAccuracy:saved.rangeAccuracy}:{}),...(large?{tankSize:3}:{}),...(saved.windRules===2?{windRules:2}:{}),...(saved.equipment===1?{equipment:1}:{}),...(loadout===1?{loadout}:{}),runId,names:saved.names,width:W,seed:rng,weatherSeed,windTime:windTime+frame*1000/60,windIndex,turn,turnOrder:[...turnOrder],round,turnSeed,wind,windMax:WIND_MAX,shotNo,over,
  terrain,...(inheritedTunnels?.length?{tunnels:inheritedTunnels.map(row=>row.slice())}:{}),
  tanks:tanks.map(({x,y,vy,color,ang,pow,name,hp,w,basicWeapon,fuel,lastAng,lastPow,model,shield,defense,usedDefense,repaired})=>({x,y,vy,color,ang,pow,name,hp,w,basicWeapon,fuel,lastAng,lastPow,...(model?{model}:{}),...(shield>0?{shield}:{}),...(defense?{defense}:{}),...(usedDefense?.length?{usedDefense:[...usedDefense]}:{}),...(repaired?{repaired:true}:{})}))};
}
if(saved.terrain){
 if(saved.terrain.length!==GW)throw Error('invalid_state');
 for(let cx=0;cx<GW;cx++)for(let cy=saved.terrain[cx];cy<GH;cy++)mask[cy*GW+cx]=1;
 if(saved.tunnels)restoreTunnels(saved.tunnels);
 tanks=saved.tanks.map(t=>({...t,basicWeapon:isBasicWeapon(t.basicWeapon)?t.basicWeapon:isBasicWeapon(t.w)?t.w:0,ammo:WEAPONS.map(()=>Infinity),cpu:false,hitT:0}));
 // Older saved turns reset the gauges; recover the current player's recorded shot.
 if(!over){const t=tanks[turn];t.ang=t.lastAng??t.ang;t.pow=t.lastPow??t.pow;}
}else{
 genWorld();const slots=[];
 for(let i=0;i<NT;i++)slots.push(Math.round(clamp(W*(i+.5)/NT+(random()-.5)*W/NT*.4,spawnMargin,W-spawnMargin)));
 // Each adjacent pair contains both teams. Randomize the order in each pair
 // and the tank assigned to each team's positions independently.
 if(saved.teamBattle){
  const positions=[[],[]];
  for(let i=0;i+1<NT;i+=2){
   const first=random()<.5?0:1;
   positions[first].push(slots[i]);
   positions[1-first].push(slots[i+1]);
  }
  if(NT%2)positions[sideOf(NT-1)].push(slots[NT-1]);
  for(const side of positions)shuffleSpawns(side);
  for(let i=0;i<NT;i++)slots[i]=positions[sideOf(i)].pop();
 }else shuffleSpawns(slots);
 for(const x of slots)flatten(x,large?trackMargin:10);buildMask();
 tanks=saved.names.map((name,i)=>mkTank(slots[i],i,name,false));startTurn(0,false);
}
// Old saves finish the remaining seats of their current round before shuffling.
let savedOrder=saved.turnOrder;
if(!saved.terrain&&saved.teams){
 const seats=tanks.map((_,i)=>i),first=sideOf(0);
 const a=seats.filter(i=>sideOf(i)===first),b=seats.filter(i=>sideOf(i)!==first);
 savedOrder=a.flatMap((seat,i)=>[seat,b[i]]);
}
const validOrder=Array.isArray(savedOrder)&&savedOrder.every(i=>Number.isInteger(i)&&i>=0&&i<tanks.length)&&new Set(savedOrder).size===savedOrder.length&&(over||savedOrder[0]===turn);
turnOrder=(validOrder?savedOrder:tanks.map((_,i)=>i).filter(i=>i>=turn)).filter(i=>tanks[i].hp>0);
if(over)state='end';
return {step,move,begin,snapshot,
 // Retain clock metadata for older clients without changing the turn's weather.
 setWindTime(time){if(state==='aim'&&Number.isFinite(time)){windTime=time;frame=0;}},
 surrender(seat){if(!tanks[seat]||tanks[seat].hp<=0)throw Error('already_eliminated');tanks[seat].hp=0;turnOrder=turnOrder.filter(i=>i!==seat);if(seat===turn||battleOver())finishTurn();},
 skip(){if(over)return;tanks[turn].misses=(saved.tanks?.[turn]?.misses||0)+1;if(tanks[turn].misses>=3)tanks[turn].hp=0;finishTurn();},
 view:()=>({battlefield,teamBattle:saved.teamBattle===true,teams:saved.teams,loadout,equipment:saved.equipment,W,H,VW,MH,PL,FLOOR,FR,GW,GH,K,TS,WINDMAX,wind,ground,mask,tanks,turn,turnOrder,round,state,shots,booms,bits,floats,paths,shotNo,frame,dirty,over,quake})};
}
// Movement is normally submitted with the shot. Commit it with an immediate repair instead.
export function simulateRepair(saved,seat,moves){
 if(saved.over||saved.equipment!==1)throw Error('room_unavailable');
 if(seat!==saved.turn)throw Error('not_your_turn');
 if(!Array.isArray(moves)||moves.length>250||moves.some(dir=>dir!==1&&dir!==-1))throw Error('invalid_move');
 const previous=saved.tanks[seat];
 if(previous.repaired)throw Error('repair_used');
 if(previous.hp<=0)throw Error('already_eliminated');
 const engine=createEngine(saved);
 for(const dir of moves)engine.move(dir);
 const live=engine.view().tanks,t=live[seat],before=t.hp;
 if(before<=0)throw Error('already_eliminated');
 if(before>=100)throw Error('energy_full');
 t.hp=Math.min(100,before+ENERGY_PACK.amount);
 const tanks=saved.tanks.map((old,i)=>{
  const {x,y,vy,hp,fuel,shield}=live[i];
  const updated={...old,x,y,vy,hp,fuel};
  if(shield>0)updated.shield=shield;else delete updated.shield;
  if(i===seat)updated.repaired=true;
  return updated;
 });
 return {tanks,before};
}
export function validateCommand(c){
 if(!c||!Number.isInteger(c.weapon)||c.weapon<0||c.weapon>=WEAPONS.length||!Number.isFinite(c.angle)||c.angle<0||c.angle>180||!Number.isFinite(c.power)||c.power<5||c.power>100||!Array.isArray(c.moves)||c.moves.length>250||c.moves.some(x=>x!==-1&&x!==1))throw Error('invalid_move');
 if(c.defense!==undefined&&(typeof c.defense!=='string'||!Object.hasOwn(DEFENSE_ITEMS,c.defense)))throw Error('invalid_move');
 if(c.model!==undefined&&(typeof c.model!=='string'||!Object.hasOwn(TANK_MODELS,c.model)))throw Error('invalid_move');
 if(c.windTime!==undefined&&(!Number.isSafeInteger(c.windTime)||c.windTime<0))throw Error('invalid_move');
 if(c.basicWeapon!==undefined&&!isBasicWeapon(c.basicWeapon))throw Error('invalid_move');
}
export function newGame(names,runId,seed,windTime=0,battlefield='random',models=[],teamBattle=false,teams){
 if(!Array.isArray(names)||names.length<2||names.length>12)throw Error('need_players');
 if(battlefield==='random')battlefield=BATTLEFIELDS[(seed>>>0)%BATTLEFIELDS.length];
 if(battlefield!==null&&!BATTLEFIELDS.includes(battlefield))throw Error('invalid_options');
 if(!Array.isArray(models)||models.length>names.length||models.some(m=>!Object.hasOwn(TANK_MODELS,m)))throw Error('invalid_options');
 if(teamBattle){
  teams??=planTeams(names.map(()=>null));
  if(teams.length!==names.length||names.length%2||teams.some(t=>t!==0&&t!==1)||teams.filter(t=>t===0).length!==teams.length/2)throw Error('invalid_options');
 }
 const game=createEngine({names,runId,seed,windTime,battlefield,teamBattle,teams,modelBalance:battlefield?2:0,equipment:battlefield?1:0,windRules:battlefield?2:0,rangeAccuracy:battlefield?2:0,tankSize:battlefield?3:1,loadout:battlefield?1:0}).snapshot();
 models.forEach((model,i)=>{game.tanks[i].model=model;});
 return game;
}
export function advance(saved,seat,command){
 if(saved.over)throw Error('room_unavailable');
 if(command.type!=='surrender'&&command.type!=='timeout'&&seat!==saved.turn)throw Error('not_your_turn');
 const engine=createEngine(saved);let price=0,frames=0;
 if(command.type==='surrender')engine.surrender(seat);
 else if(command.type==='timeout')engine.skip();
 else if(command.type==='fire'){
  price=engine.begin(command);
  while(['fly','settle'].includes(engine.view().state)&&frames++<18000)engine.step();
  if(frames>=18000)throw Error('simulation_timeout');
 }else throw Error('invalid_move');
 const state=engine.snapshot();
 // Three missed turns eliminate an absent player; a successful shot clears the count.
 state.tanks.forEach((t,i)=>{t.misses=command.type==='timeout'&&i===saved.turn?(saved.tanks[i].misses||0)+1:command.type==='fire'&&i===seat?0:saved.tanks[i].misses||0;});
 return {state,price,frames};
}
