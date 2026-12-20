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
  function burst(canvas, x, y, scale, reduced) {
    const host=canvas?.parentElement;
    if (!host) return;
    const layer=canvas.ownerDocument.createElement('canvas'), side=140;
    layer.width=layer.height=224;
    layer.className='mole-burst';layer.setAttribute('aria-hidden','true');
    Object.assign(layer.style,{position:'absolute',zIndex:'7',pointerEvents:'none',
      left:(x/360*100)+'%',top:(y/540*100)+'%',width:(side*scale/360*100)+'%',
      height:'auto',transform:'translate(-50%, -50%)'});
    const c=layer.getContext('2d');
    if (!c) return;
    host.append(layer);
    const start=performance.now(), duration=reduced?240:570;
    function frame(now) {
      const p=Math.min(1,(now-start)/duration);
      if (p>=1 || !layer.isConnected) {layer.remove();return;}
      c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,224,224);
      c.setTransform(224/side,0,0,224/side,112,112);
      if (reduced) {
        c.fillStyle='rgba(148,49,25,'+(1-p)+')';c.beginPath();c.arc(0,0,20,0,Math.PI*2);c.fill();
        c.font='bold 17px system-ui';c.fillStyle='rgba(255,239,191,'+(1-p)+')';c.textAlign='center';c.fillText('펑!',0,6);
      } else {
        const travel=1-(1-p)**2;
        c.globalAlpha=1-p;c.strokeStyle='#ffd48a';c.lineWidth=(1-p)*3;
        c.beginPath();c.ellipse(0,5,8+47*travel,4+22*travel,0,0,Math.PI*2);c.stroke();
        for(let i=0;i<7;i++){
          const a=i*2.39996, dist=(15+i%3*4)*travel, r=6+travel*(6+i%4);
          c.fillStyle=i%2?'#705647':'#967461';
          c.beginPath();c.arc(Math.cos(a)*dist,Math.sin(a)*dist*.7-17*p,r,0,Math.PI*2);c.fill();
        }
        const fire=Math.max(0,1-p/.69);
        if (fire) {
          const r=(10+24*Math.sin(p*Math.PI))*fire+3;
          const light=c.createRadialGradient(0,0,1,0,0,r);
          light.addColorStop(0,'#fff3b0');light.addColorStop(.38,'#ffcf5d');
          light.addColorStop(.72,'#fc7825');light.addColorStop(1,'rgba(233,76,30,0)');
          c.fillStyle=light;c.fillRect(-r,-r,r*2,r*2);
        }
        c.strokeStyle='#ffe095';c.lineCap='round';c.lineWidth=2.6*(1-p);
        for(let i=0;i<9;i++){
          const a=i*2.39996+.4,d=(34+i%3*8)*travel+6;
          c.beginPath();c.moveTo(Math.cos(a)*(d-6),Math.sin(a)*(d-6)+10*p*p);
          c.lineTo(Math.cos(a)*d,Math.sin(a)*d+10*p*p);c.stroke();
        }
      }
      c.globalAlpha=1;requestAnimationFrame(frame);
    }
    frame(start);
  }
  function paintSimple(c, state) {
    c.save(); c.fillStyle='#c8dfad'; c.fillRect(0,0,360,540); c.textAlign='center';
    for (const h of state.board) {
      c.save(); c.translate(h.x,h.y); c.scale(h.scale,h.scale);
      c.fillStyle='#684b38'; c.beginPath(); c.ellipse(0,26,46,16,0,0,Math.PI*2); c.fill();
      if (h.target && !(h.hit && h.target.id==='bomb')) {
        c.save(); c.beginPath(); c.rect(-48,-58,96,87); c.clip();
        const top=28-85*exposure(h);
        c.font='43px sans-serif';
        const look=!state.reduced && h.target.points>0 ? Math.sin(h.age*6)*2.5 : 0;
        c.fillText(h.target.symbol,look,top+44);
        c.fillStyle=h.target.trap?'#993825':'#23442b'; c.fillRect(-17,top+45,34,17);
        c.fillStyle='white'; c.font='bold 14px sans-serif';
        c.fillText(h.target.trap?'!':'+'+h.target.points,0,top+59); c.restore();
      }
      c.restore();
    }
    c.fillStyle='#244331'; c.font='bold 23px sans-serif';
    c.fillText(Math.ceil(state.remaining)+'초    '+state.score+'점',180,62);
    c.font='bold 15px sans-serif'; c.fillText(state.phase+'단계 · 최대 '+state.phase+'개',180,92);
    c.font='bold 16px sans-serif'; c.fillText('함정 '+state.strikes+'/2 · 두 번째면 게임오버',180,510); c.restore();
  }
  function create(api, number=3, paint=paintSimple) {
    const board=makeBoard(number), size=Math.sqrt(board.length);
    const reduced=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const state={board,streak:0,peak:0,score:0,strikes:0,remaining:30,effects:[],hammer:null,phase:1,reduced};
    api.canvas?.parentElement?.querySelectorAll('.mole-burst').forEach(el=>el.remove());
    let spawnIn=.26, finished=false;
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
        const phase=Math.min(6,1+Math.floor((30-state.remaining+1e-9)/5));
        if (phase!==state.phase) {state.phase=phase;spawnIn=0;}
        const speed=1+.06*(phase-1);
        for (const h of board) {
          if (!h.target) continue;
          h.age+=dt*speed;
          if (h.hit) {
            h.hit=Math.max(0,h.hit-dt);
            if (!h.hit) h.target=null;
          } else if (h.age >= h.target.rise+h.target.hold+h.target.fall) {if(!h.target.trap)state.streak=0;h.target=null;}
        }
        state.effects=state.effects.filter(e=>(e.t+=dt)<.6);
        if (state.hammer) state.hammer.t+=dt;
        spawnIn-=dt;
        if (spawnIn>0) return;
        const empty=board.filter(h=>!h.target), active=board.length-empty.length;
        const count=Math.max(0,phase-active);
        let hasMole=board.some(h=>h.target && !h.hit && !h.target.trap);
        for (let i=0;i<count;i++) {
          const h=empty.splice(Math.floor(Math.random()*empty.length),1)[0];
          // Beginners see one mole. Every later refill offers at least one scoring target.
          const needsMole=phase===1 || (i===count-1 && !hasMole);
          const roll=Math.random()*(needsMole ? cast[9].threshold : threshold);
          const target=cast.find(type=>roll<type.threshold);
          Object.assign(h,{target,age:0,hit:0});
          if (!target.trap) hasMole=true;
        }
        spawnIn=(.72+Math.random()*.14)*(1-.09*(phase-1));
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
          state.streak=target.trap?0:state.streak+1;
          state.peak=Math.max(state.peak,state.streak);
          if (target.trap) state.strikes++;
          state.effects.push({x:h.x,y:h.y-29*h.scale,v:target.points,t:0,combo:state.streak});
          api.setScore(state.score);
          if (target.trap) {
            const bomb=target.id==='bomb';
            if (bomb) {
              state.hammer=null;
              burst(api.canvas,h.x,h.y+(68-85*visible)*h.scale,h.scale,reduced);
            }
            try { globalThis.navigator?.vibrate?.(bomb ? [65,38,100] : 50); } catch {}
            if (bomb && api.sound?.blast) api.sound.blast(); else api.sound?.bad?.();
            if (state.strikes===2) finish('traps');
          } else if (target.points>=7) api.sound?.bonus?.();
          else api.sound?.hit?.();
          return;
        }
        state.streak=0;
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
  const previewOn=new WeakMap();
  function art(file) {
    if (typeof Image==='undefined') return {};
    const image=new Image();
    image.src='/games/mole/'+file+'?v='+ (file==='garden-lookaround.webp'?'20261129-mole-motion1':'20261129-mole-garden1');
    return image;
  }
  const sheet=art('garden-cast.webp'), field=art('garden-field.webp');
  const lookaround=art('garden-lookaround.webp');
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
  // Pause at each side long enough to read the direction before turning back.
  function gazeAt(progress) {
    const ease=t=>t*t*(3-2*t);
    if(progress<.23)return -ease(progress/.23);
    if(progress<.34)return -1;
    if(progress<.66)return -1+2*ease((progress-.34)/.32);
    if(progress<.78)return 1;
    return 1-ease((progress-.78)/.22);
  }
  function drawTarget(c,h,preview,reduced){
    const target=h.target, visible=exposure(h), top=28-85*visible;
    if (h.hit && target.id==='bomb') return;
    const progress=Math.min(1,Math.max(0,(h.age-target.rise)/target.hold));
    const wave=(!preview&&!reduced&&!h.hit)?Math.sin(Math.PI*progress):0;
    const direction=(Math.floor(h.x+h.y)+target.index)%2 ? -1 : 1;
    const gaze=wave ? direction*gazeAt(progress) : 0;
    c.save();c.beginPath();
    c.moveTo(-46,-65);c.lineTo(46,-65);c.lineTo(46,23);c.bezierCurveTo(46,40,-46,40,-46,23);c.closePath();c.clip();
    c.save();c.translate(0,top+80);
    if (target.trap) {
      const lean=target.id==='snake' ? gaze*.14 : wave*.055*direction;
      c.rotate(lean);
      if(target.id==='storm')c.translate(0,-wave*5);
    } else if(target.index>=4 || !ready(lookaround)){
      c.rotate(gaze*(target.index<7?.085:.12));c.scale(1+wave*.026,1-wave*.025);
    }
    c.translate(0,-top-80);
    if(target.index<4 && ready(lookaround)){
      const frame=Math.round(4+4*gaze);
      c.drawImage(lookaround,frame*144,target.index*144,144,144,-43,top,86,86);
    } else if(ready(sheet)){
      c.drawImage(sheet,(target.index%4)*192,Math.floor(target.index/4)*192,192,192,-43,top,86,86);
    }else{
      text(c,target.symbol,0,top+38,43,'#fff');
    }
    if(target.id==='bomb' && !preview && !reduced){
      const flicker=(1+Math.sin(h.age*18))*.5;
      const x=21,y=top+17,r=4+2*flicker;
      const glow=c.createRadialGradient(x,y,0,x,y,r);
      glow.addColorStop(0,'#fff4bc');glow.addColorStop(1,'rgba(255,150,38,0)');
      oval(c,x,y,r,r,glow);
    }
    c.restore();c.restore();
    if(visible<.34 || h.hit) return;
    const zoom=Math.min(1.5,1/h.scale);
    const width=(target.trap?25:33)*zoom, label=target.trap?'!':'+'+target.points;
    const badgeY=preview?21:Math.min(23,top+69);
    if(!preview&&!target.trap){
      const remaining=Math.min(1,Math.max(0,(target.rise+target.hold-h.age)/target.hold));
      c.fillStyle='#1b2535';c.fillRect(-width/2,badgeY+17*zoom,width,4);
      c.fillStyle=remaining<.28?'#ff8555':'#f3d85c';c.fillRect(-width/2,badgeY+17*zoom,width*remaining,4);
    }
    pill(c,-width/2,badgeY,width,17*zoom,target.trap?'#9b302c':'#244239');
    text(c,label,0,badgeY+9*zoom,14*zoom,'#fff8e5',850);
  }
  function blossom(c,x,y,r){
    for(let j=0;j<5;j++){
      const a=j*TAU/5;
      oval(c,x+Math.cos(a)*r*.7,y+Math.sin(a)*r*.7,r*.6,r*.6,'#fff5da');
    }
    oval(c,x,y,r*.6,r*.6,'#ffab2d');
  }
  // A three-hit chain links the two ripest flowers. The shared engine
  // still validates exposure, scores and retires each mole separately.
  function pair(state){
    if(!state.bloom||state.streak<3)return [];
    return state.linked;
  }
  function hud(c,state,preview){
    if(preview){
      pill(c,84,18,192,46,'#16342deb');text(c,'두더지 잡기',180,41,25,'#fff7df');
      return;
    }
    pill(c,15,15,107,42,'#16342df2');pill(c,224,15,121,42,'#16342df2');
    text(c,Math.ceil(state.remaining)+'초',69,36,21,state.remaining<=7?'#ffba94':'#fff7df');
    pill(c,128,21,90,30,'#27473ce8');
    text(c,state.phase+'단계 · '+state.phase+'개',173,36,13,'#fff6dc');
    const score=window.OjjudaScoreFormat?.(state.score)??state.score;
    text(c,score+'점',284,36,21,'#ffdf87');
    pill(c,24,66,312,6,'#1c302989');
    if(state.remaining>0)pill(c,24,66,Math.max(.5,312*state.remaining/30),6,'#ffdf87');
    if(state.streak>=2){
      const ready=state.bloom&&state.streak>=3;
      pill(c,94,80,172,26,'#142f2d');
      text(c,ready?(pair(state).length===2?'꽃을 누르면 두 마리!':'꽃 연결 준비 완료'):state.streak+' 연속 · 꽃 '+state.petals+'/3',180,93,14,'#ffdf87');
    }
    const warning=state.strikes>0;
    pill(c,43,488,274,33,warning?'#822e27f2':'#183831ee');
    text(c,warning?(state.strikes===2?'함정 2/2 · 게임오버':'함정 1/2 · 한 번 더 누르면 끝!'):state.peak>1?'최고 '+state.peak+'연속 · 함정 0/2':'함정 0/2 · 두 번째면 게임오버',180,505,15,'#fff7df');
  }
  function paint(c,state,preview=false){
    const reduced=preview || state.reduced;
    c.save();
    if(ready(field))c.drawImage(field,0,0,W,H);
    else {const g=c.createLinearGradient(0,0,0,H);g.addColorStop(0,'#b4ddcc');g.addColorStop(.35,'#abc484');g.addColorStop(1,'#6b925f');c.fillStyle=g;c.fillRect(0,0,W,H);}
    const linked=pair(state);
    if(!reduced)for(let i=0;i<11;i++){
      const t=state.remaining*1.3+i*4,x=(i*97+22)%360+6*Math.sin(t),y=93+i*47%380+4*Math.cos(t*.83);
      oval(c,x,y,4,4,'#fffdd429');oval(c,x,y,1.4,1.4,'#fffcc4');
    }
    if(linked.length===2){
      const [a,b]=linked;
      c.beginPath();c.moveTo(a.x,a.y);
      c.quadraticCurveTo((a.x+b.x)/2,(a.y+b.y)/2-29,b.x,b.y);
      c.strokeStyle='#32673e';c.lineWidth=6;c.stroke();
      c.strokeStyle='#f3ff94';c.lineWidth=2;c.stroke();
    }
    for(const h of state.board){
      c.save();c.translate(h.x,h.y);c.scale(h.scale,h.scale);drawHole(c);
      if(h.target)drawTarget(c,h,preview,reduced);
      if(linked.length===2&&linked.includes(h))blossom(c,-24,-29,10);
      if(h.hit&&!h.target?.trap&&!reduced){
        const p=1-h.hit/.18;
        c.globalAlpha=1-p;
        for(let j=0;j<6;j++){
          const a=j*TAU/6;
          oval(c,Math.cos(a)*(20+p*25),Math.sin(a)*(12+p*20)-18-p*22,4,2,j%2?'#fff5c2':'#ffaeaa');
        }
      }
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
    let state;
    const game=window.OjjudaMoleRound.create(api,size,(c,round)=>{
      state=round;
      if(c){previewOn.delete(c);paint(c,state);}
    });
    game.draw(null);
    const tap=game.onDown,advance=game.update;
    const reset=()=>{state.petals=0;state.bloom=false;state.linked=[];};
    function refresh(){
      if(!state.streak)return reset();
      if(!state.bloom)return;
      const eligible=h=>h.target&&!h.target.trap&&!h.hit&&exposure(h)>=.8;
      if(state.linked.length===2&&state.linked.every(eligible))return;
      state.linked=state.board.filter(eligible)
        .sort((a,b)=>b.target.points-a.target.points).slice(0,2);
    }
    reset();
    game.update=dt=>{
      advance(dt);
      refresh();
    };
    game.onDown=(x,y)=>{
      const linked=pair(state),before=state.streak;
      tap(x,y);
      if(!state.streak)return reset();
      if(state.streak===before)return;
      if(linked.length===2&&linked.some(h=>h.hit)){
        const other=linked.find(h=>!h.hit);
        const hammer=state.hammer;
        tap(other.x,other.y);
        state.hammer=hammer;
        reset();
      }else{
        state.petals=Math.min(3,state.petals+1);
        state.bloom=state.petals===3;
        refresh();
      }
    };
    return game;
  }
  function drawPreview(c,size){
    const board=makeBoard(size), sample=[0,5,9,1,7,12,2,6,10,3,4,8,11,13,14,15];
    sample.slice(0,board.length).forEach((n,i)=>Object.assign(board[i],{target:cast[n],age:cast[n].rise}));
    const state={board,effects:[],remaining:30,score:0,strikes:0};
    previewOn.set(c,state);paint(c,state,true);
    for(const image of [sheet,field,lookaround])if(!image.complete)image.addEventListener?.('load',()=>{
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
