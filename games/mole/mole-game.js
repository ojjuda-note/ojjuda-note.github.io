// Shared with the inline arcade fallback so a missing art bundle uses the same round.
window.OjjudaMoleRound ??= (() => {
  const names = ['들판','새싹','꽃송이','선원','탐험가','광부','비행사','마법사','수정','왕관',
    '폭탄','해골','뱀','가시선인장','이빨 상자','먹구름'];
  const ids = ['m','mint','pink','blue','ranger','miner','pilot','purple','crystal','gold',
    'bomb','skull','snake','cactus','mimic','storm'];
  const symbols = ['🐹','🌱','🌸','⚓','🧭','⛑️','🥽','🧙','💎','👑','💣','💀','🐍','🌵','🧰','🌩️'];
  const weights = [16,13,11,10,8,7,6,5,4,3,3,3,3,3,3,2];
  let threshold = 0;
  const cast = ids.map((id, index) => {
    const trap = index >= 10, level = trap ? 4 : index;
    threshold += weights[index];
    return Object.freeze({id, index, trap, name:names[index], symbol:symbols[index], threshold,
      points:trap ? -2 : index+1, rise:(280-15*level)/1000,
      hold:(980-65*level)/1000, fall:(340-20*level)/1000});
  });
  function makeBoard(number) {
    const size = [3,4,5,6].includes(Number(number)) ? Number(number) : 3;
    const [left,top,dx,dy] = [[60,190,120,115],[51,184,86,89],[42,183,69,67],[40,182,56,54]][size-3];
    return Array.from({length:size*size}, (_,i) => ({
      x:left+i%size*dx, y:top+Math.floor(i/size)*dy, scale:3/size, target:null, age:0, hit:0
    }));
  }
  function exposure(h) {
    if (!h.target) return 0;
    const {rise,hold,fall} = h.target;
    if (h.hit) return h.struckAt * h.hit / .18;
    if (h.age < rise) return 1-(1-h.age/rise)**2;
    if (h.age <= rise+hold) return 1;
    return Math.max(0,1-((h.age-rise-hold)/fall)**2);
  }
  function paintSimple(c, state) {
    c.save(); c.fillStyle='#c8dfad'; c.fillRect(0,0,360,540); c.textAlign='center';
    for (const h of state.board) {
      c.save(); c.translate(h.x,h.y); c.scale(h.scale,h.scale);
      c.fillStyle='#684b38'; c.beginPath(); c.ellipse(0,26,46,16,0,0,Math.PI*2); c.fill();
      if (h.target) {
        c.save(); c.beginPath(); c.rect(-48,-58,96,87); c.clip();
        const top=28-85*exposure(h);
        c.font='43px sans-serif'; c.fillText(h.target.symbol,0,top+44);
        c.fillStyle=h.target.trap?'#993825':'#23442b'; c.fillRect(-17,top+45,34,17);
        c.fillStyle='white'; c.font='bold 14px sans-serif';
        c.fillText(h.target.trap?'!':'+'+h.target.points,0,top+59); c.restore();
      }
      c.restore();
    }
    c.fillStyle='#244331'; c.font='bold 23px sans-serif';
    c.fillText(Math.ceil(state.remaining)+'초    '+state.score+'점',180,62);
    c.font='bold 16px sans-serif'; c.fillText('함정 '+state.strikes+'/2 · 두 번째면 게임오버',180,510); c.restore();
  }
  function create(api, number=3, paint=paintSimple) {
    const board=makeBoard(number), size=Math.sqrt(board.length), wave=size-2;
    const state={board,score:0,strikes:0,remaining:30,effects:[],hammer:null};
    let spawnIn=.6, finished=false;
    function finish(reason) {
      finished=true;
      api.end(state.score,{reason});
    }
    return {
      get gridSize(){return size;}, get holeCount(){return board.length;},
      get activeCount(){return board.filter(h=>h.target).length;},
      update(dt) {
        if (finished) return;
        state.remaining=Math.max(0,state.remaining-dt);
        if (!state.remaining) return finish('time');
        for (const h of board) {
          if (!h.target) continue;
          h.age+=dt;
          if (h.hit) {
            h.hit=Math.max(0,h.hit-dt);
            if (!h.hit) h.target=null;
          } else if (h.age >= h.target.rise+h.target.hold+h.target.fall) h.target=null;
        }
        state.effects=state.effects.filter(e=>(e.t+=dt)<.6);
        if (state.hammer) state.hammer.t+=dt;
        spawnIn-=dt;
        if (spawnIn>0) return;
        const empty=board.filter(h=>!h.target), active=board.length-empty.length;
        const count=Math.min(wave, wave*3-active, empty.length);
        for (let i=0;i<count;i++) {
          const h=empty.splice(Math.floor(Math.random()*empty.length),1)[0];
          const roll=Math.random()*threshold;
          Object.assign(h,{target:cast.find(type=>roll<type.threshold),age:0,hit:0});
        }
        const progress=1-state.remaining/30;
        spawnIn=Math.max(.15,(.35+Math.random()*.45-progress*.2)*(1-(size-3)*.12));
      },
      draw(c){paint(c,state);},
      onDown(x,y) {
        if (finished) return;
        state.hammer={x,y,t:0,scale:3/size};
        for (const h of board) {
          if (!h.target || h.hit) continue;
          const visible=exposure(h), localY=(y-h.y)/h.scale;
          if (visible<.13 || Math.abs(x-h.x)>45*h.scale || localY<24-85*visible || localY>35) continue;
          const target=h.target;
          h.struckAt=visible; h.hit=.18;
          state.score=Math.max(0,state.score+target.points);
          if (target.trap) state.strikes++;
          state.effects.push({x:h.x,y:h.y-29*h.scale,v:target.points,t:0});
          api.setScore(state.score);
          if (target.trap) {
            api.sound?.bad?.(); globalThis.navigator?.vibrate?.(50);
            if (state.strikes===2) finish('traps');
          } else if (target.points>=7) api.sound?.bonus?.();
          else api.sound?.hit?.();
          return;
        }
      },
      destroy(){finished=true;state.effects=[];state.hammer=null;}
    };
  }
  return {cast,makeBoard,exposure,create};
})();
// End shared mole round.
(() => {
  'use strict';
  const {cast,makeBoard,exposure}=window.OjjudaMoleRound;
  const W=360,H=540,TAU=Math.PI*2;
  const font='system-ui,"Apple SD Gothic Neo",sans-serif';
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const previewOn=new WeakMap();
  function art(file) {
    if (typeof Image==='undefined') return {};
    const image=new Image();
    image.src='/games/mole/'+file+'?v=20261129-mole-garden1';
    return image;
  }
  const sheet=art('garden-cast.webp'), field=art('garden-field.webp');
  const ready=image=>image.complete && image.naturalWidth>0;
  function oval(c,x,y,rx,ry,fill){
    c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);c.fillStyle=fill;c.fill();
  }
  function pill(c,x,y,w,h,fill){
    c.beginPath();c.roundRect(x,y,w,h,h/2);c.fillStyle=fill;c.fill();
  }
  function text(c,str,x,y,size,color,weight=750){
    c.fillStyle=color;c.font=weight+' '+size+'px '+font;c.textAlign='center';c.textBaseline='middle';c.fillText(str,x,y);
  }
  function drawHole(c){
    oval(c,1,31,47,13,'#26321444');
    const rim=c.createLinearGradient(0,7,0,43);
    rim.addColorStop(0,'#edc486');rim.addColorStop(.35,'#b8874f');rim.addColorStop(1,'#80603a');
    oval(c,0,26,47,16,rim);
    const dirt=c.createLinearGradient(0,11,0,38);
    dirt.addColorStop(0,'#281b19');dirt.addColorStop(.72,'#523a27');dirt.addColorStop(1,'#805737');
    oval(c,0,24,42,12,dirt);
    for(const [x,y,r] of [[-34,33,2],[29,35,1.8],[-21,38,1],[17,38,1.4],[-40,30,1]])oval(c,x,y,r,1,'#d2ae71');
  }
  function drawTarget(c,h,preview){
    const target=h.target, visible=exposure(h), top=28-85*visible;
    c.save();c.beginPath();
    c.moveTo(-46,-65);c.lineTo(46,-65);c.lineTo(46,23);c.bezierCurveTo(46,40,-46,40,-46,23);c.closePath();c.clip();
    if(ready(sheet)){
      c.drawImage(sheet,(target.index%4)*192,Math.floor(target.index/4)*192,192,192,-43,top,86,86);
    }else{
      text(c,target.symbol,0,top+38,43,'#fff');
    }
    c.restore();
    if(visible<.34 || h.hit) return;
    const zoom=Math.min(1.5,1/h.scale);
    const width=(target.trap?25:33)*zoom, label=target.trap?'!':'+'+target.points;
    const badgeY=preview?21:Math.min(23,top+69);
    pill(c,-width/2,badgeY,width,17*zoom,target.trap?'#9b302c':'#244239');
    text(c,label,0,badgeY+9*zoom,14*zoom,'#fff8e5',850);
  }
  function hud(c,state,preview){
    if(preview){
      pill(c,84,18,192,46,'#16342deb');text(c,'두더지 잡기',180,41,25,'#fff7df');
      return;
    }
    pill(c,15,15,107,42,'#16342df2');pill(c,224,15,121,42,'#16342df2');
    text(c,Math.ceil(state.remaining)+'초',69,36,21,state.remaining<=7?'#ffba94':'#fff7df');
    const score=window.OjjudaScoreFormat?.(state.score)??state.score;
    text(c,score+'점',284,36,21,'#ffdf87');
    pill(c,24,66,312,6,'#1c302989');
    if(state.remaining>0)pill(c,24,66,Math.max(.5,312*state.remaining/30),6,'#ffdf87');
    const warning=state.strikes>0;
    pill(c,43,488,274,33,warning?'#822e27f2':'#183831ee');
    text(c,warning?(state.strikes===2?'함정 2/2 · 게임오버':'함정 1/2 · 한 번 더 누르면 끝!'):'함정 0/2 · 두 번째면 게임오버',180,505,15,'#fff7df');
  }
  function paint(c,state,preview=false){
    c.save();
    if(ready(field))c.drawImage(field,0,0,W,H);
    else {const g=c.createLinearGradient(0,0,0,H);g.addColorStop(0,'#b4ddcc');g.addColorStop(.35,'#abc484');g.addColorStop(1,'#6b925f');c.fillStyle=g;c.fillRect(0,0,W,H);}
    for(const h of state.board){
      c.save();c.translate(h.x,h.y);c.scale(h.scale,h.scale);drawHole(c);
      if(h.target)drawTarget(c,h,preview);
      c.restore();
    }
    for(const e of state.effects){
      const p=e.t/.6,y=e.y-(reduced?0:p*30),str=e.v>0?'+'+e.v:'−2';
      c.save();c.globalAlpha=1-p;pill(c,e.x-20,y-11,40,22,e.v<0?'#9b302c':'#264638');
      text(c,str,e.x,y+1,16,e.v>=7?'#ffe78a':'#fff7df');c.restore();
    }
    drawHammer(c,state.hammer,reduced);
    hud(c,state,preview);c.restore();
  }
  function create(api,size){
    return window.OjjudaMoleRound.create(api,size,(c,state)=>{previewOn.delete(c);paint(c,state);});
  }
  function drawPreview(c,size){
    const board=makeBoard(size), sample=[0,5,9,1,7,12,2,6,10,3,4,8,11,13,14,15];
    sample.slice(0,board.length).forEach((n,i)=>Object.assign(board[i],{target:cast[n],age:cast[n].rise}));
    const state={board,effects:[],remaining:30,score:0,strikes:0};
    previewOn.set(c,state);paint(c,state,true);
    for(const image of [sheet,field])if(!image.complete)image.addEventListener?.('load',()=>{
      if(previewOn.get(c)===state&&c.canvas.isConnected)paint(c,state,true);
    },{once:true});
  }
  function rounded(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);}
  function gradient(c,x,y,h,a,b){const g=c.createLinearGradient(x,y,x,y+h);g.addColorStop(0,a);g.addColorStop(1,b);return g;}
  function drawHammer(c,h,reduced){
    if(!h||h.t>.28)return;
    const p=h.t/.28;c.save();c.globalAlpha=Math.min(1,(1-p)*3);c.translate(h.x+14,h.y-16);c.scale(h.scale||1,h.scale||1);c.rotate(reduced?-.35:-1.3+Math.sin(Math.min(1,p*2)*Math.PI/2)*1.1);
    c.fillStyle=gradient(c,0,5,52,'#E9C699','#B58151');rounded(c,-5,4,10,48,4);c.fill();c.fillStyle='#F6DAAF';rounded(c,-3,11,2,33,1);c.fill();
    c.fillStyle='#A9504140';rounded(c,-24,-11,50,30,10);c.fill();c.fillStyle=gradient(c,0,-17,30,'#F2B5A0','#D98470');rounded(c,-25,-17,50,28,9);c.fill();c.fillStyle='#FFCEB3';rounded(c,-23,-15,46,6,4);c.fill();
    c.fillStyle='#FFF0D4';rounded(c,-12,-17,5,28,2);c.fill();rounded(c,7,-17,5,28,2);c.fill();c.restore();
  }
  function soundIcon(value){const muted=value==='🔇';return `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/>${muted?'<path d="m17 9 5 6m0-6-5 6"/>':'<path d="M17 8c3 2 3 6 0 8m2-11c5 4 5 10 0 14"/>'}</svg>`;}
  function hammerIcon(){return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m11 10 7 9" stroke="#AE8250" stroke-width="4" stroke-linecap="round"/><rect x="4" y="3" width="14" height="8" rx="3" transform="rotate(-30 11 7)" fill="#D78B75"/><path d="m9 3 4 7" stroke="#F9DBC0" stroke-width="2"/></svg>';}
  window.OjjudaMoleGame={create,drawPreview,soundIcon,hammerIcon,...window.OjjudaMoleRanking,kinds:cast.map(t=>t.id)};
})();
