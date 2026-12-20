// Three original rooftop games. The canvas coordinates are logical pixels.
const games = {
  tower: { title: '달빛 빌딩', unit: '층', hint: '탭해서 쌓기 · 정중앙 세 번이면 폭 회복' },
  post: { title: '야간 우체국', unit: '점', hint: '편지 든 두더지만 톡! 빨간 함정은 피하세요' },
  dash: { title: '별빛 급행', unit: 'm', hint: '탭해서 뛰기 · 공중에서 한 번 더 점프' }
};
const key = 'ojjuda.terrace.arcade.';
const memory = {};
function value(id) {
  try { return Number(localStorage.getItem(key+id)) || memory[id] || 0; }
  catch { return memory[id] || 0; }
}
function keep(id,n) {
  memory[id] = n;
  try { localStorage.setItem(key+id,String(n)); } catch {}
}
function best(id) { return value(id) ? '내 최고  '+value(id)+games[id].unit : '첫 기록 도전'; }
const art = {
  board: '<path d="M0 0H180V98H0Z" fill="#162342"/><path d="M0 79L18 67 37 72 70 50 106 69 139 41 180 74V98H0" fill="#344379"/><path d="M35 55L80 24 103 64 142 27" stroke="#ffd575" stroke-width="2.4"/><circle cx="34" cy="54" r="9" fill="#ffe0a2"/><circle cx="103" cy="64" r="6" fill="#ffbc54"/><circle cx="142" cy="27" r="5" fill="#ffe0a2"/><path d="M80 5L85 19 99 24 85 29 80 43 75 29 61 24 75 19Z" fill="#fff3c3"/><path d="M0 87H180V98H0" fill="#5e6bb0"/><path d="M53 92h70" stroke="#f6bd7e" stroke-width="2"/>',
  talk: '<path d="M0 0H180V98H0Z" fill="#622f3f"/><circle cx="88" cy="38" r="30" fill="#fb9d67"/><path d="M0 58H180V98H0Z" fill="#9f4c45"/><ellipse cx="98" cy="81" rx="61" ry="9" fill="#623444"/><path d="M105 25L90 64M125 24L98 65" stroke="#ffe8b8" stroke-width="4"/><path d="M46 52Q52 97 104 82Q117 78 121 52" fill="#ebc5a1"/><ellipse cx="83" cy="52" rx="38" ry="11" fill="#fef3d3"/><ellipse cx="83" cy="53" rx="32" ry="8" fill="#e0442e"/><path d="M66 51l12 3m7-4 14 5" stroke="#ffad50" stroke-width="5"/><path d="M62 38q-7-8 0-14M77 37q-6-8 0-14" stroke="#fff4d4" stroke-width="2.5"/><path fill="#e08454" d="M131 48h19l-3 27h-13Z"/><ellipse cx="140.5" cy="48" rx="9.5" ry="3.5" fill="#ffe096"/>',
  tower: '<path d="M0 0H120V100H0Z" fill="#233570"/><circle cx="80" cy="28" r="18" fill="#ffce6d"/><path d="M0 68L14 51 28 58 46 47 71 65 94 49 120 67V100H0" fill="#455197"/><path d="M28 50H90V100H28Z" fill="#273353"/><path d="M25 50h68M25 69h68M25 88h68M10 30h52" stroke-width="6" stroke="#61dac7"/><path d="M13 33h46v10H13Z" fill="#27777d"/><path d="M35 59h47m-47 19h47m-66-40h40" stroke-width="5" stroke-dasharray="6 5" stroke="#ffde99"/>',
  post: '<path d="M0 0H120V100H0Z" fill="#164346"/><ellipse cx="60" cy="80" rx="45" ry="11" fill="#092b31"/><circle cx="37" cy="33" r="11" fill="#ad6146"/><circle cx="83" cy="33" r="11" fill="#ad6146"/><rect x="31" y="23" width="58" height="62" rx="23" fill="#db905d"/><ellipse cx="60" cy="54" rx="17" ry="11" fill="#ffe0a9"/><circle cx="46" cy="43" r="3" fill="#252439"/><circle cx="74" cy="43" r="3" fill="#252439"/><ellipse cx="60" cy="51" rx="5" ry="4" fill="#783f40"/><path d="M31 61H89V87H31Z" fill="#fff6d4"/><path d="M31 62L60 78 89 62" stroke="#d48c5f" stroke-width="2"/><circle cx="60" cy="78" r="5" fill="#cd483d"/>',
  dash: '<path d="M0 0H120V100H0Z" fill="#442b62"/><path d="M0 78H120V100H0Z" fill="#9f4e6e"/><path d="M0 78H120" stroke="#ed896e" stroke-width="6"/><path d="M38 54Q16 54 19 33" stroke="#f8974c" stroke-width="10"/><ellipse cx="56" cy="54" rx="24" ry="16" fill="#e98743"/><path d="M53 44V18L66 26H81L95 16V45Q75 62 53 44Z" fill="#ffbc64"/><circle cx="82" cy="35" r="3.5" fill="#202337"/><path d="M56 44L76 52M60 46Q47 35 33 42" stroke="#74ead4" stroke-width="7"/><path d="M48 60l-10 8M69 60l12 7" stroke="#e98743" stroke-width="9"/><path d="M21 14l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z" fill="#ffdc8e"/>'
};
function cover(id) {
  const box=games[id]?'0 0 120 100':'0 0 180 98';
  return '<svg aria-hidden="true" viewBox="'+box+'" preserveAspectRatio="xMidYMid slice">'+art[id]+'</svg>';
}
export function arcade() {
  return '<section class="rooftop-games"><h1>옥상 오락실</h1><div class="rg-pair">'+
    '<button type="button" data-a="board">'+cover('board')+'<span>별 잇기<small>온라인 대전 · 관전</small></span></button>'+
    '<button type="button" data-a="talk">'+cover('talk')+'<span>야식회담<small>한 기기로 함께</small></span></button></div>'+
    '<h2>기다리며 한 판</h2>'+Object.keys(games).map(id=>
      '<button type="button" data-roof-game="'+id+'" class="rg-solo">'+cover(id)+'<span>'+games[id].title+'<small class="rg-best">'+best(id)+'</small></span></button>'
    ).join('')+'</section>';
}
document.addEventListener('click',e=>{
  const btn=e.target.closest?.('[data-roof-game]');
  if(btn && Object.hasOwn(games,btn.dataset.roofGame) && !document.querySelector('.rg-stage'))openRound(btn);
});

function openRound(btn) {
  const id=btn.dataset.roofGame, game=games[id];
  const modal=document.createElement('dialog');
  modal.className='rg-stage';modal.setAttribute('aria-label',game.title);
  modal.innerHTML='<div class="rg-bar"><strong>'+game.title+'</strong><button data-rg-sound></button><button data-rg-pause>일시정지</button><button data-roof-exit>나가기</button></div>'+
    '<canvas role="button" tabindex="0" aria-label="'+game.hint+'"></canvas><div class="rg-info" aria-live="polite"></div>';
  document.body.append(modal);
  modal.showModal();
  const c=modal.querySelector('canvas'),info=modal.querySelector('.rg-info');
  const audioBtn=modal.querySelector('[data-rg-sound]'),pauseBtn=modal.querySelector('[data-rg-pause]');
  const ratio=Math.min(2.5,devicePixelRatio||1);
  c.width=360*ratio;c.height=500*ratio;
  const ctx=c.getContext('2d',{alpha:false});
  ctx.scale(c.width/360,c.height/500);
  const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
  let phase='ready',session,clock=0,last=0,frame,record=false,audio,particles=[],restartAfter=0;
  let muted=Boolean(value('muted'));
  function tone(freq=523,seconds=.11,end=freq*1.08) {
    if(muted)return;
    try {
      if(!audio)audio=new AudioContext();
      if(audio.state==='suspended')audio.resume().catch(()=>{});
      const wave=audio.createOscillator(),env=audio.createGain(),time=audio.currentTime;
      wave.frequency.setValueAtTime(freq,time);
      wave.frequency.exponentialRampToValueAtTime(end,time+seconds);
      env.gain.setValueAtTime(.0001,time);env.gain.exponentialRampToValueAtTime(.075,time+.012);
      env.gain.exponentialRampToValueAtTime(.0001,time+seconds);
      wave.connect(env).connect(audio.destination);wave.start();wave.stop(time+seconds);
    } catch {}
  }
  function soundLabel(){
    audioBtn.textContent=muted?'소리 꺼짐':'소리 켜짐';
    audioBtn.setAttribute('aria-pressed',String(!muted));
  }
  function state(next){
    phase=next;
    modal.dataset.phase=next;
    pauseBtn.disabled=!['play','pause'].includes(next);
    pauseBtn.textContent=next==='pause'?'계속':'일시정지';
    info.textContent=next==='over'?'이 기기 기준 · '+best(id):game.hint;
  }
  function end(){
    if(phase!=='play')return;
    record=session.points>value(id);
    if(record)keep(id,session.points);
    state('over');tone(record?520:280,.28,record?1040:125);
    restartAfter=performance.now()+450;
    c.setAttribute('aria-label',session.points+game.unit+' · 다시 하기');
  }
  function pause(){
    if(phase==='play')state('pause');
    else if(phase==='pause'){last=0;state('play')}
  }
  function onHide(){if(document.hidden&&phase==='play')pause()}
  document.addEventListener('visibilitychange',onHide);
  window.addEventListener('pagehide',onHide);
  modal.addEventListener('close',()=>{
    document.removeEventListener('visibilitychange',onHide);window.removeEventListener('pagehide',onHide);
    cancelAnimationFrame(frame);audio?.close().catch(()=>{});
    const current=document.querySelector('.rooftop-games [data-roof-game="'+id+'"]');
    if(current){current.querySelector('.rg-best').textContent=best(id);current.focus({preventScroll:true})}
    modal.remove();
  },{once:true});
  modal.querySelector('[data-roof-exit]').onclick=()=>modal.close();
  pauseBtn.onclick=pause;
  audioBtn.onclick=()=>{muted=!muted;keep('muted',+muted);soundLabel();tone()};
  function act(x,y) {
    if(phase==='pause'){pause();return}
    if(phase!=='play'){
      if(performance.now()<restartAfter)return;
      particles=[];clock=0;last=0;session=build();state('play');tone(375,.14,600);
      c.setAttribute('aria-label',game.hint);
      if(id==='dash')session.tap();
      return;
    }
    session.tap(x,y);
  }
  c.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    e.preventDefault();const r=c.getBoundingClientRect();
    act((e.clientX-r.x)*360/r.width,(e.clientY-r.y)*500/r.height);
  };
  let chosen=4;
  modal.onkeydown=e=>{
    if(e.repeat || e.target.tagName==='BUTTON' && [' ','Enter'].includes(e.key))return;
    if(e.key==='p'){pause();return}
    if(id==='post' && phase==='play'){
      const moves={ArrowLeft:-1,ArrowRight:1,ArrowUp:-3,ArrowDown:3};
      if(Object.hasOwn(moves,e.key)){e.preventDefault();chosen=(chosen+moves[e.key]+9)%9;keyboard=true;return}
      if(/^[1-9]$/.test(e.key)){chosen=Number(e.key)-1;keyboard=true;session.hit(chosen);return}
    }
    if(e.key===' '||e.key==='Enter'){
      e.preventDefault();if(phase==='play'&&id==='post')session.hit(chosen);else act();
    }
  };
  let keyboard=false;
  c.focus({preventScroll:true});soundLabel();state('ready');

  const moon='#ffdf93',ink='#10192f',cream='#fff4db',mint='#78edd3';
  function box(x,y,w,h,color,r=0){
    ctx.fillStyle=color;
    if(r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()}else ctx.fillRect(x,y,w,h);
  }
  function oval(x,y,w,h,color){ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,w,h,0,0,7);ctx.fill()}
  function stroke(x,y,u,v,color,size=2){ctx.strokeStyle=color;ctx.lineWidth=size;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke()}
  function shape(coords,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(...coords[0]);
    for(let i=1;i<coords.length;i++)ctx.lineTo(...coords[i]);ctx.closePath();ctx.fill();
  }
  function label(s,x,y,size,color=cream,align='center'){
    ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';
    ctx.font='bold '+size+'px system-ui,sans-serif';ctx.fillText(s,x,y);
  }
  function star(x,y,r,color=moon){
    shape([[x,y-r],[x+r*.29,y-r*.26],[x+r,y],[x+r*.29,y+r*.26],[x,y+r],[x-r*.29,y+r*.26],[x-r,y],[x-r*.29,y-r*.26]],color);
  }
  function pop(x,y,color){
    if(reduced)return;
    for(let i=0;i<10;i++){
      const a=Math.PI*2*i/10,speed=50+Math.random()*85;
      particles.push({x,y,color,t:.46,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed-80});
    }
  }
  function city(offset,horizon=310,tint='#172854'){
    box(0,0,360,500,tint);
    for(let i=0;i<39;i++){
      const x=((7000+i*107-offset*.06)%360+360)%360,y=(i*83)%(horizon-20);
      if(i%7===0)star(x,y,3+i%2);else oval(x,y,1,1,'#b2bddf');
    }
    oval(279,106,45,45,'#ffbf6830');oval(279,106,36,36,moon);
    oval(299,102,6,6,'#fbc96f');oval(288,85,3,3,'#fbc96f');
    shape([[0,horizon-16],[72,horizon-82],[143,horizon-44],[230,horizon-94],[315,horizon-48],[360,horizon-74],[360,500],[0,500]],'#343862');
    for(let i=0;i<17;i++){
      const x=((i*25-offset*.17)%425+425)%425-33,y=horizon-28-(i*43%54);
      box(x,y,23,150,'#223056');
      for(let j=0;j<8;j++)for(let k=0;k<3;k++)box(x+3+k*6,y+6+j*9,3,4,(i+j*3+k)%5===0?'#e9ab72':'#435587');
    }
    box(0,horizon,360,500-horizon,'#233660');
    for(let i=0;i<38;i++)box((i*121)%360,horizon+3+i*11%69,5+i%9,1.6,i%3?'#496590':'#eda377');
    box(0,horizon+74,360,190,'#141d36');
    const bx=85-((offset*.09)%570);
    for(const x of [bx,bx+570]){
      box(x,horizon-147,5,82,'#151f33');box(x-5,horizon-130,15,22,'#151f33');
      box(x-6,horizon-121,17,4,'#ff9162');oval(x+2,horizon-148,2,2,'#ff9466');
    }
  }
  function tower(){
    const floor=[{x:80,w:200,color:0}],colors=['#5fd5c3','#86b8fe','#e091b0','#ffa165','#af98eb'];
    let x=8,dir=1,streak=0,flash=0,memo='',fall=[],scroll=0;
    function block(x,y,w,n){
      const color=colors[n%5];
      box(x,y,w,24,'#10172c',3);
      box(x,y,w,4,color,2);box(x+w-3,y+4,3,19,color);
      for(let j=7;j<w-10;j+=14){
        box(x+j,y+9,8,10,(j+3*n)%5?moon:'#334671',1);
        box(x+j,y+11,8,1,'#6f4a42');
      }
    }
    return {
      points:0,
      tap(){
        const base=floor.at(-1),diff=x-base.x,precise=Math.abs(diff)<=5;
        if(Math.abs(diff)>=base.w){end();return}
        let l=precise?base.x:Math.max(x,base.x),w=precise?base.w:base.w-Math.abs(diff);
        if(!precise&&!reduced)fall.push({x:diff<0?x:x+w,w:Math.abs(diff),y:0,v:diff<0?-1:1,f:floor.length});
        streak=precise?streak+1:0;this.points++;
        if(streak===3){
          w=Math.min(230,w+32);l=Math.max(8,Math.min(352-w,l-(w-base.w)/2));
          streak=0;memo='증축 성공!';pop(l+w/2,210,mint);
        }else memo=precise?'정중앙!  '+streak+'/3':'';
        floor.push({x:l,w,color:this.points});
        if(floor.length>14)floor.shift();
        if(precise)pop(l+w/2,450-24*(floor.length-1)+scroll,moon);
        tone(precise?740:370,.13,precise?1245:500);
        flash=.6;
        // Approach the next floor from its farther edge.
        dir=l+w/2>=180?1:-1;x=dir===1?6:354-w;
      },
      update(dt){
        flash=Math.max(0,flash-dt);
        const w=floor.at(-1).w;
        x+=dir*(110+Math.min(176,this.points*6))*dt;
        if(x<6||x>354-w){dir*=-1;x=Math.max(6,Math.min(354-w,x))}
        scroll=Math.max(0,floor.length-10)*24;
        fall=fall.filter(a=>(a.y+=dt)<.78);
      },
      draw(){
        city(0,307,['#172854','#272753','#472345'][Math.floor(this.points/12)%3]);
        const base=floor.at(-1),roofY=450-24*(floor.length-1)+scroll;
        for(let i=0;i<floor.length;i++){
          const b=floor[i];block(b.x,450-24*i+scroll,b.w,b.color);
        }
        for(const a of fall){
          ctx.save();ctx.translate(a.x+a.v*a.y*32,roofY+560*a.y*a.y+(this.points-a.f)*24);ctx.rotate(a.v*a.y*2);block(0,0,a.w,a.f);ctx.restore();
        }
        box(0,474,360,26,'#0c1424');
        block(x,roofY-57,base.w,this.points+1);
        const l=Math.max(base.x,x),r=Math.min(base.x+base.w,x+base.w);
        if(r>l)box(l,roofY-31,r-l,30,'#9aeed82b');
        stroke(base.x+base.w/2,roofY-8,base.x+base.w/2,roofY-2,moon,3);
        stroke(x+base.w/2,roofY-30,x+base.w/2,roofY-24,mint,3);
        for(let i=0;i<3;i++)star(156+24*i,91,9,i<streak?moon:'#536797');
        if(flash>0&&memo)label(memo,180,roofY-89,19,moon);
      }
    };
  }

  function post(){
    let time=30,next=0,combo=0,flash=0,memo='';
    const spots=Array(9).fill(null);
    function mole(x,y,target) {
      const high=Math.min(1,target.left*7,(target.life-target.left)*10);
      ctx.save();ctx.beginPath();ctx.rect(x-45,y-72,90,74);ctx.clip();
      ctx.translate(x,y+61*(1-high));
      for(let s of [-1,1]){oval(s*20,-44,10,10,'#9f5442');oval(s*20,-44,6,6,'#efae86')}
      box(-28,-50,56,62,'#d48756',24);
      oval(0,-24,17,12,'#f9cca1');oval(0,-29,6,4,'#713733');
      for(let s of [-1,1])oval(s*13,-34,2.8,3.5,ink);
      const xmark=target.kind===0;
      box(-28,-20,56,26,xmark?'#b73a3d':target.kind===2?'#ffcb50':'#fff3cc',3);
      if(xmark){stroke(-7,-14,7,0,cream,4);stroke(-7,0,7,-14,cream,4)}
      else{
        stroke(-25,-18,0,-5,'#c77b55');stroke(25,-18,0,-5,'#c77b55');
        oval(0,-5,5,5,'#c53d42');if(target.kind===2)star(0,-64,8);
      }
      for(let s of [-1,1])oval(s*28,-8,6,7,'#d48756');
      ctx.restore();
    }
    return {
      points:0,
      hit(i){
        const target=spots[i];
        if(!target||target.life-target.left<.04)return;
        spots[i]=null;flash=.42;
        if(!target.kind){time=Math.max(0,time-2);combo=0;memo='−2초';tone(220,.2,95)}
        else{
          const n=(++combo%5===0?5:1)*target.kind;this.points+=n;
          memo=(combo>=2?combo+'연속  ':'')+'+'+n;tone(450+42*(combo%5));
          pop(i%3*110+70,202+Math.floor(i/3)*102,moon);
        }
      },
      tap(x,y){
        keyboard=false;
        const i=Math.round((x-70)/110),j=Math.round((y-196)/102);
        if(i>=0&&i<=2&&j>=0&&j<=2)this.hit(j*3+i);
      },
      update(dt){
        time-=dt;next-=dt;flash=Math.max(0,flash-dt);
        if(time<=0){end();return}
        spots.forEach((a,i)=>{if(a&&(a.left-=dt)<=0){if(a.kind)combo=0;spots[i]=null}});
        if(next<=0){
          const free=spots.flatMap((s,i)=>s?[]:[i]),index=free[Math.floor(Math.random()*free.length)];
          if(index!=null){
            const k=Math.random(),life=.84+time*.021;
            spots[index]={kind:clock<2?1:k<.22?0:k>.84?2:1,left:life,life};
          }
          next=.34+time*.015;
        }
      },
      draw(){
        city(0,185,'#162944');box(0,143,360,357,'#194d50',19);
        for(let j=0;j<3;j++){
          const y=225+j*102;
          box(7,y-52,346,95,'#26605d',16);
          for(let i=0;i<3;i++){
            const x=i*110+70,k=j*3+i;
            oval(x,y,44,17,'#59907b');oval(x,y-3,42,14,'#0c2733');
            if(spots[k])mole(x,y,spots[k]);
            if(keyboard)label(k+1,x,y+29,14,k===chosen?moon:'#cdedcf');
            if(keyboard&&k===chosen)box(x-24,y+18,48,3,moon);
          }
        }
        box(20,113,320,7,'#16263a',3);
        box(20,113,320*Math.max(0,time)/30,7,time>5?mint:'#ff8361',3);
        if(flash)label(memo,180,86,20,moon);
        label(Math.max(0,time).toFixed(1)+'초',180,477,18,time>5?cream:moon);
      }
    };
  }

  function dash(){
    let y=360,vy=0,jumps=0,track=0,next=310,stars=0,shield=false;
    let crates=[],lights=[];
    const ground=360;
    function cat(){
      ctx.save();ctx.translate(75,y);
      const stride=jumps?5:Math.sin(clock*19)*8;
      ctx.beginPath();ctx.strokeStyle='#ee8741';ctx.lineWidth=7;
      ctx.moveTo(-12,-19);ctx.quadraticCurveTo(-33,-8,-30,-30+stride);ctx.stroke();
      stroke(-10,-11,-11+stride,-3,'#f5934e',7);stroke(11,-11,12-stride,-3,'#f5934e',7);
      oval(0,-18,20,12,'#e98445');
      shape([[1,-25],[2,-46],[12,-40],[23,-40],[30,-48],[32,-27]],'#ffae53');
      oval(17,-28,16,11,'#ffae53');oval(27,-26,7,5,cream);oval(21,-32,2.2,3,ink);
      stroke(3,-25,14,-21,mint,6);
      shape([[5,-27],[-11,-33+stride*.35],[-25,-31],[-13,-27],[7,-21]],mint);
      if(shield){ctx.strokeStyle=mint;ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,-24,39,0,7);ctx.stroke()}
      ctx.restore();
    }
    return {
      points:0,
      tap(){
        if(jumps>=2)return;
        vy=jumps?-401:-482;jumps++;tone(jumps===1?325:520,.105,795);
        pop(75,y,mint);
      },
      update(dt){
        const speed=166+Math.min(172,clock*4.4),delta=speed*dt;
        track+=delta;next-=delta;
        vy+=1150*dt;y+=vy*dt;
        if(y>=ground){y=ground;jumps=0;vy=0}
        if(next<=0){
          const h=32+Math.floor(Math.random()*42),w=Math.random()<.27?53:35;
          crates.push({x:375,h,w});
          lights.push({x:388,y:ground-h-44});
          next=speed*(1.04+Math.random()*.39);
        }
        for(const o of crates){
          o.x-=delta;
          if(o.x<93&&o.x+o.w>61&&y-3>ground-o.h){
            if(!shield){end();return}
            shield=false;o.x=-150;pop(93,y,mint);tone(270,.2,100);
          }
        }
        for(const s of lights){
          s.x-=delta;
          if(Math.hypot(s.x-81,s.y-(y-22))<32){
            pop(s.x,s.y,moon);s.x=-88;stars++;tone(795,.14,1280);
            if(stars===3){stars=0;shield=true}
          }
        }
        crates=crates.filter(o=>o.x>-70);lights=lights.filter(s=>s.x>-20);
        this.points=Math.floor(track*.09);
      },
      draw(){
        city(track,257,'#362656');
        for(let i=0;i<5;i++){
          const x=i*100-(track%100);
          box(x,ground,99,165,'#12203c');
          box(x,ground,99,8,'#e47466');box(x,ground+8,99,3,moon);
          for(let j=0;j<3;j++){
            const ax=x+9+j*29;
            box(ax,388,22,30,'#33456c');box(ax,392,22,4,'#50628c');
            box(ax,434,22,29,'#bb7d61');box(ax,441,22,19,'#ffd57a');
          }
        }
        for(const o of crates){
          const top=ground-o.h;
          box(o.x,top,o.w,o.h,'#a7444c',4);
          box(o.x-2,top,o.w+4,6,'#ffb16e',2);
          stroke(o.x+6,top+22,o.x+o.w/2,top+12,cream,3);
          stroke(o.x+o.w/2,top+12,o.x+o.w-6,top+22,cream,3);
        }
        for(const s of lights)star(s.x,s.y,12,moon);
        if(shield)label('방어막',180,87,16,mint);
        else for(let j=0;j<3;j++)star(156+24*j,87,8,j<stars?moon:'#6978a1');
        cat();
      }
    };
  }
  function build(){return ({tower,post,dash})[id]()}
  session=build();
  function tick(now){
    if(!modal.open)return;
    let dt=last?Math.min(.1,(now-last)/1000):0;last=now;
    if(phase==='play'){
      while(dt>0&&phase==='play'){
        const step=Math.min(dt,1/100);dt-=step;clock+=step;session.update(step);
        particles=particles.filter(p=>{
          p.x+=p.vx*step;p.y+=p.vy*step;p.vy+=350*step;p.t-=step;return p.t>0;
        });
      }
    }
    session.draw();
    for(const p of particles)star(p.x,p.y,p.t*12,p.color);
    box(13,13,334,47,'#0e152ce8',14);
    label(session.points+game.unit,28,36,22,cream,'left');
    label(best(id),329,36,14,moon,'right');
    if(phase!=='play'){
      box(0,0,360,500,'#050d1e69');
      box(31,179,298,142,'#131d33f7',22);
      const heading=phase==='ready'?game.title:phase==='pause'?'잠시 쉬는 중':(record?'신기록!  ':'')+session.points+game.unit;
      label(heading,180,218,25);
      box(56,251,248,48,moon,13);
      label(phase==='ready'?'터치해서 시작':phase==='pause'?'계속하기':'한 번 더',180,275,18,ink);
    }
    frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);
}

