(function () {
  'use strict';
  function progressStorage(){return globalThis.window?.OjjudaGuestAccess?.progressStorage?.() ?? localStorage;}

  const W=360,H=540,MAX_BALLS=100,MIN_SPEED=140,MAX_SPEED=552,LEVELS=100;
  const BASE_PADDLE=80,MIN_PADDLE=48,MAX_PADDLE=144,PADDLE_STEP=16,DROP_W=44,DROP_H=26;
  const STAGE_KEY='ojjuda-breakout-last-stage-v1';
  function readStage(){try{const n=Number(progressStorage().getItem(STAGE_KEY));return Number.isInteger(n)&&n>=1&&n<=LEVELS?n:1;}catch(_){return 1;}}
  function saveStage(stage){if(typeof window!=='undefined'&&window.OjjudaAdminPreview?.isEnabled?.()===true)return;try{progressStorage().setItem(STAGE_KEY,String(stage));}catch(_){/* Storage restrictions must not interrupt play. */}}
  const COLORS=['#F0679A','#F4A66B','#FFD37A','#7FD1A1','#8FB3F7','#B69CF0'];
  const ITEMS={
    two:{text:'공 2배',box:'white'},
    ten:{text:'공 10배',box:'white'},
    pierce:{text:'관통 · 판 2회',box:'white'},
    wide:{text:'받침대 길어짐',box:'yellow'},
    slow:{text:'공 속도 -10%',box:'yellow'},
    shrink:{text:'받침대 짧아짐',box:'black',bad:true},
    fast:{text:'공 속도 +10%',box:'black',bad:true},
    single:{text:'공 1개만 남았어요',box:'black',bad:true}
  };
  const BOXES={
    white:{fill:'#FFFFFF',edge:'#D5DDEC',ink:'#253047'},
    yellow:{fill:'#FFD36A',edge:'#FFE8AA',ink:'#253047'},
    black:{fill:'#111111',edge:'#D8D8E2',ink:'#FFFFFF'}
  };
  function rounded(c,x,y,w,h,r,color){
    c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();c.fillStyle=color;c.fill();
  }
  function circle(c,x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();}
  function stageBricks(level){
    const count=14+Math.round((level-1)*986/99),cols=Math.max(10,Math.ceil(Math.sqrt(count*1.6))),rows=Math.max(5,Math.ceil(count*1.6/cols)),pitchX=340/cols,pitchY=Math.min(18,210/rows),width=Math.min(30,pitchX-Math.min(4,pitchX*.16)),height=Math.min(12,pitchY-1),pattern=(level-1)%8,bricks=[],cells=[];
    let seed=level*7919+53;const random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
    // Choose silhouettes within a roomy grid instead of filling entire rows.
    function rank(row,col){
      const x=(col-(cols-1)/2)/((cols-1)/2),y=(row-(rows-1)/2)/((rows-1)/2);
      if(pattern===0)return Math.abs(Math.abs(x)+Math.abs(y)-.85); // diamond
      if(pattern===1)return Math.abs(y-.55*Math.sin(x*Math.PI*2)); // wave
      if(pattern===2)return Math.abs(row-(col+level%3)%rows); // stairs
      if(pattern===3)return Math.min(Math.abs(x),Math.abs(y)); // cross
      if(pattern===4)return Math.min(Math.abs(x-.6),Math.abs(x+.6)); // towers
      if(pattern===5)return Math.abs(Math.hypot(x,y)-.8); // ring
      if(pattern===6)return (row+col)%2+Math.abs(y)*.2; // lattice
      return Math.abs(Math.abs(x)-((y+1)/2)); // chevron
    }
    const steelCount=level<3?0:Math.min(5,1+Math.floor((level-3)/20));
    const steelCols=new Set(Array.from({length:steelCount},(_,i)=>(level+3*i)%cols));
    for(let row=0;row<rows;row++)for(let col=0;col<cols;col++)cells.push({row,col,rank:rank(row,col)+random()*.08,solid:row===0&&steelCols.has(col)});
    const chosen=cells.filter(c=>c.solid).concat(cells.filter(c=>!c.solid).sort((a,b)=>a.rank-b.rank).slice(0,count-steelCount));
    for(const {row,col,solid} of chosen)bricks.push({id:row*cols+col,x:12+col*pitchX,y:84+row*pitchY,w:width,h:height,on:true,hp:1,maxHp:1,solid,color:COLORS[(row+Math.floor((level-1)/8))%COLORS.length]});
    bricks.sort((a,b)=>a.id-b.id);
    // Steel is confined to the top row and leaves at least five open columns.
    if(level>=2){
      const choices=bricks.filter(b=>!b.solid).map(brick=>({brick,rank:random()})).sort((a,b)=>a.rank-b.rank);
      const toughCount=Math.max(1,Math.floor(choices.length*Math.min(.7,.08+(level-2)*.006)));
      for(const {brick} of choices.slice(0,toughCount))brick.hp=brick.maxHp=2;
    }
    return bricks;
  }
  function drawBrick(c,brick){
    rounded(c,brick.x,brick.y,brick.w,brick.h,Math.min(3,brick.h/3),brick.solid?'#617085':brick.color);
    if(brick.h<9||brick.w<18){
      if(brick.solid||brick.hp===2){c.fillStyle='#FFFFFFB3';c.fillRect(brick.x+brick.w*.25,brick.y+brick.h*.35,Math.max(1,brick.w*.5),1);}
      return;
    }
    rounded(c,brick.x+3,brick.y+3,brick.w-6,2,1,'#FFFFFF59');
    if(brick.solid||brick.hp===2){c.fillStyle='#FFFFFF';c.font='bold 10px sans-serif';c.textAlign='center';c.fillText(brick.solid?'∞':'2',brick.x+brick.w/2,brick.y+10);}
    else if(brick.maxHp===2){c.strokeStyle='#FFFFFFC9';c.lineWidth=1.3;c.beginPath();c.moveTo(brick.x+brick.w*.55,brick.y+3);c.lineTo(brick.x+brick.w*.45,brick.y+6);c.lineTo(brick.x+brick.w*.63,brick.y+9);c.stroke();}
  }
  function create(api,startStage=readStage()){
    const pace=({slow:.8,normal:1,fast:1.15})[window.OjjudaGameControls?.get('breakout').speed]||1;
    const paddle={x:140,y:490,w:BASE_PADDLE,h:12};
    const reduced=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const chips=[];
    let impulse=0,orbit=0,impact=null;
    function bankAngle(x,kick=impulse){
      const offset=Math.max(-1,Math.min(1,(x-paddle.x-paddle.w/2)/(paddle.w/2)));
      const english=Math.sign(kick)*Math.max(0,Math.abs(kick)-15)*.016;
      return -Math.PI/2+Math.max(-1.16,Math.min(1.16,offset*1.05+english));
    }
    function drawOrbit(c){
      const sector=Math.floor((level-1)/10);
      const [shade,rim,dark]=[
        ['#142e51','#275481','#10203e'],['#372647','#643959','#221b38'],
        ['#133846','#23615e','#0e2335'],['#292650','#484584','#1c193e']
      ][sector%4];
      const x=sector%2?90:270,y=340;
      circle(c,x,y,73,rim);circle(c,x,y,71,shade);circle(c,x+14,y-5,61,dark);
      // Tilted ring, back half occluded by the planet.
      for(let i=0;i<120;i++){
        const a=i*Math.PI/60,dx=117*Math.cos(a),dy=24*Math.sin(a);
        if(dy<0&&Math.hypot(dx,dy)<73)continue;
        c.fillStyle=i%4?rim:shade;c.fillRect(x+dx,y+dy-.28*dx,4,2);
      }
      const a=orbit*.32+sector;
      if(Math.sin(a)>0||Math.abs(Math.cos(a))>.62){
        const dx=117*Math.cos(a);
        circle(c,x+dx,y+24*Math.sin(a)-.28*dx,8,rim);
        circle(c,x+dx+3,y+24*Math.sin(a)-.28*dx-1,6,shade);
      }
      for(let i=0;i<42;i++)circle(c,i*97%W,70+(i*53+orbit*(2+i%3))%405,i%4?1:1.5,'#FFFFFF46');
      for(const edge of [0,W-2]){
        c.fillStyle=rim;
        for(let j=84;j<485;j+=32)c.fillRect(edge,j,2,18);
      }
    }
    let chain=0,chainTime=0,remaining=0,total=0;
    let balls=[],bricks=[],drops=[],waiting=true,finished=false,completed=false,stageCleared=false,lives=3,score=0,level=Number.isInteger(startStage)&&startStage>=1&&startStage<=LEVELS?startStage:1,speed=280*pace;
    let nextBallId=1,paddleTouchOrder=0,notice='',noticeTime=0,noticeBad=false;
    let brickBuckets=new Map(),brickPaint=[];
    const brickLayer=typeof OffscreenCanvas==='function'?new OffscreenCanvas(W*2,H*2):null,brickContext=brickLayer?.getContext('2d');
    brickContext?.scale(2,2);
    function nearbyBricks(ball){
      const found=new Set();
      for(let y=Math.floor((ball.y-ball.r)/32);y<=Math.floor((ball.y+ball.r)/32);y++)
        for(let x=Math.floor((ball.x-ball.r)/32);x<=Math.floor((ball.x+ball.r)/32);x++)
          for(const brick of brickBuckets.get(x+','+y)||[])found.add(brick);
      return found;
    }
    function ballAt(x,y,vx=0,vy=0){return{id:nextBallId++,x,y,vx,vy,r:5,piercing:false,pierceBounces:0,contacts:new Set(),lastPaddleTouch:0};}
    function fillBricks(){
      bricks=stageBricks(level);total=remaining=bricks.filter(b=>!b.solid).length;brickBuckets=new Map();brickPaint=[];brickContext?.clearRect(0,0,W,H);
      for(const brick of bricks)for(let y=Math.floor(brick.y/32);y<=Math.floor((brick.y+brick.h)/32);y++)
        for(let x=Math.floor(brick.x/32);x<=Math.floor((brick.x+brick.w)/32);x++){
          const key=x+','+y;if(!brickBuckets.has(key))brickBuckets.set(key,[]);brickBuckets.get(key).push(brick);
        }
      if(!api.stageChallenge)saveStage(level);
    }
    function newTurn(){
      impulse=0;impact=null;chain=chainTime=0;chips.length=0;balls=[ballAt(paddle.x+paddle.w/2,paddle.y-8)];drops=[];waiting=true;
    }
    function setNotice(text,bad=false){notice=text;noticeTime=1.6;noticeBad=bad;}
    function setSpeed(value){
      const next=Math.max(MIN_SPEED*pace,Math.min(MAX_SPEED*pace,value));if(next===speed)return;speed=next;
      for(const ball of balls){const magnitude=Math.hypot(ball.vx,ball.vy);if(magnitude){ball.vx=ball.vx/magnitude*speed;ball.vy=ball.vy/magnitude*speed;}}
    }
    function faster(amount){
      setSpeed(speed+amount*pace);
    }
    function resizePaddle(amount){
      const center=paddle.x+paddle.w/2;
      paddle.w=Math.max(MIN_PADDLE,Math.min(MAX_PADDLE,paddle.w+amount));
      paddle.x=Math.max(0,Math.min(W-paddle.w,center-paddle.w/2));
    }
    // Aim toward the opposite half. Positioning the bat selects a reproducible opening.
    function serveAngle(){
      const displacement=(W/2-paddle.x-paddle.w/2)/((W-paddle.w)/2);
      return -Math.PI/2+(Math.abs(displacement)<.18?.16*Math.sign(displacement||1):displacement*.76);
    }
    function launch(){
      if(finished||stageCleared||!waiting)return;
      balls[0].x=paddle.x+paddle.w/2;balls[0].y=paddle.y-8;
      waiting=false;const angle=serveAngle();
      balls[0].vx=Math.cos(angle)*speed;balls[0].vy=Math.sin(angle)*speed;api.sound?.tap?.();
    }
    function dropFrom(brick){
      // White : yellow : black = 1 : 1 : 2; each group's effects remain hidden.
      if(drops.length>=2||Math.random()>=.08)return;
      const roll=Math.random(),kind=roll<1/12?'two':roll<1/6?'ten':roll<.25?'pierce':roll<.375?'wide':roll<.5?'slow':roll<2/3?'shrink':roll<5/6?'fast':'single';
      drops.push({x:Math.max(DROP_W/2,Math.min(W-DROP_W/2,brick.x+brick.w/2)),y:brick.y+brick.h/2,kind});
    }
    function breakBrick(brick){
      brick.on=false;remaining--;chain++;chainTime=.72;
      if(!reduced&&chips.length<48)for(let i=0;i<4;i++)chips.push({
        x:brick.x+brick.w*(i+.5)/4,y:brick.y+brick.h/2,vx:(i-1.5)*45,vy:-55-i%2*45,
        color:brick.color,t:.32
      });
      score+=10;dropFrom(brick);api.sound?.hit?.();api.setScore(score);
    }
    function collect(item){
      if(!balls.length||waiting||!ITEMS[item.kind])return;
      const meta=ITEMS[item.kind];let message=meta.text;
      if(item.kind==='pierce'){
        const chosen=balls.find(ball=>ball.piercing)||balls[0];
        for(const ball of balls){ball.piercing=ball===chosen;ball.pierceBounces=ball===chosen?2:0;}
      }else if(item.kind==='single'){
        // Keep the exact surviving ball, including its direction and piercing.
        // If none has touched the paddle, equal zero orders preserve the first.
        balls=[balls.reduce((latest,ball)=>ball.lastPaddleTouch>latest.lastPaddleTouch?ball:latest)];
      }else if(item.kind==='wide'||item.kind==='shrink'){
        resizePaddle(item.kind==='wide'?PADDLE_STEP:-PADDLE_STEP);
        if(paddle.w===MAX_PADDLE&&item.kind==='wide')message='받침대 최대 길이';
        if(paddle.w===MIN_PADDLE&&item.kind==='shrink')message='받침대 최소 길이';
      }else if(item.kind==='fast'||item.kind==='slow'){
        const requested=speed*(item.kind==='fast'?1.1:.9);
        setSpeed(requested);
        if(requested>MAX_SPEED*pace)message='최고 속도에 도달했어요';
        if(requested<MIN_SPEED*pace)message='최저 속도에 도달했어요';
      }else{
        const target=Math.min(MAX_BALLS,balls.length*(item.kind==='ten'?10:2)),source=balls.find(ball=>!ball.piercing)||balls[0];
        const count=Math.max(0,target-balls.length);
        for(let i=0;i<count;i++){
          let angle=-Math.PI/2+(count===1?.65:(i/(count-1)-.5)*2.1);
          const sourceAngle=Math.atan2(source.vy,source.vx);
          if(Math.abs(Math.atan2(Math.sin(angle-sourceAngle),Math.cos(angle-sourceAngle)))<.07)angle+=.12;
          // Extra balls start with their own direction and never copy piercing.
          balls.push(ballAt(source.x,source.y,Math.cos(angle)*speed,Math.sin(angle)*speed));
        }
        message=meta.text+' · '+(balls.length===MAX_BALLS?'최대 '+MAX_BALLS+'개':balls.length+'개');
      }
      setNotice(message,meta.bad===true);
      if(meta.bad)api.sound?.bad?.();else api.sound?.bonus?.();
    }
    function movePaddle(x){
      if(!Number.isFinite(x))return;
      const old=paddle.x;
      paddle.x=Math.max(0,Math.min(W-paddle.w,x-paddle.w/2));
      // Only recent, continuous travel imparts spin. A fresh tap is a reposition.
      if(!waiting)impulse=Math.max(-40,Math.min(40,impulse+paddle.x-old));
    }
    function touchBrick(ball,brick){
      const nearX=Math.max(brick.x,Math.min(ball.x,brick.x+brick.w)),nearY=Math.max(brick.y,Math.min(ball.y,brick.y+brick.h));
      return (ball.x-nearX)**2+(ball.y-nearY)**2<ball.r**2;
    }
    function avoidVerticalTrap(ball){
      if(Math.abs(ball.vx)<speed*.08){ball.vx=speed*.14*(ball.id%2?1:-1);ball.vy=Math.sign(ball.vy||-1)*Math.sqrt(speed**2-ball.vx**2);}
    }
    function countPiercingPaddleBounce(ball){
      if(ball.piercing&&--ball.pierceBounces<=0){ball.piercing=false;ball.pierceBounces=0;setNotice("관통 끝");}
    }
    function step(dt){
      if(waiting){balls[0].x=paddle.x+paddle.w/2;balls[0].y=paddle.y-8;return;}
      impulse*=Math.exp(-dt*11);
      faster(2*dt);
      for(const ball of balls){
        const beforeX=ball.x,beforeY=ball.y;ball.x+=ball.vx*dt;ball.y+=ball.vy*dt;
        if(ball.x<ball.r){ball.x=ball.r;ball.vx=Math.abs(ball.vx);}
        if(ball.x>W-ball.r){ball.x=W-ball.r;ball.vx=-Math.abs(ball.vx);}
        if(ball.y<60+ball.r){ball.y=60+ball.r;ball.vy=Math.abs(ball.vy);avoidVerticalTrap(ball);}
        // Intersect the swept ball with the paddle at contact, even on slow frames.
        const fraction=ball.y>beforeY?Math.max(0,(paddle.y-ball.r-beforeY)/(ball.y-beforeY)):Infinity;
        const contactX=beforeX+(ball.x-beforeX)*fraction;
        if(ball.vy>0&&beforeY+ball.r<=paddle.y+1&&fraction<=1&&contactX>paddle.x-ball.r&&contactX<paddle.x+paddle.w+ball.r){
          const angle=bankAngle(contactX);
          if(!reduced)impact={x:contactX,time:.18,spin:Math.abs(impulse)>15};
          ball.vx=Math.cos(angle)*speed;ball.vy=Math.sin(angle)*speed;ball.x=contactX;ball.y=paddle.y-ball.r;countPiercingPaddleBounce(ball);api.sound?.tap?.();
          chain=0;ball.lastPaddleTouch=++paddleTouchOrder;
        }
        const touching=new Set();let bounced=false;
        for(const brick of nearbyBricks(ball))if(brick.on&&touchBrick(ball,brick)){
          touching.add(brick.id);
          if(ball.contacts.has(brick.id)||bounced)continue;
          if(!brick.solid){brick.hp--;if(brick.hp===0)breakBrick(brick);else api.sound?.tap?.();}
          else if(!ball.piercing)api.sound?.tap?.();
          if(ball.piercing)continue;
          const crossedX=beforeX+ball.r<=brick.x||beforeX-ball.r>=brick.x+brick.w;
          const crossedY=beforeY+ball.r<=brick.y||beforeY-ball.r>=brick.y+brick.h;
          const overlapX=Math.min(ball.x+ball.r-brick.x,brick.x+brick.w-ball.x+ball.r);
          const overlapY=Math.min(ball.y+ball.r-brick.y,brick.y+brick.h-ball.y+ball.r);
          // Deep overlaps (especially around multiball) must not snap a ball across a brick.
          const maxSnap=speed*dt+.25;
          if(crossedX||(!crossedY&&overlapX<overlapY)){
            const edge=ball.vx>0?brick.x-ball.r-.1:brick.x+brick.w+ball.r+.1;
            if(Math.abs(edge-ball.x)<=maxSnap)ball.x=edge;
            ball.vx=-ball.vx;
          }else{
            const edge=ball.vy>0?brick.y-ball.r-.1:brick.y+brick.h+ball.r+.1;
            if(Math.abs(edge-ball.y)<=maxSnap)ball.y=edge;
            ball.vy=-ball.vy;
          }
          avoidVerticalTrap(ball);bounced=true;
        }
        ball.contacts=touching;
      }
      if(bricks.every(brick=>brick.solid||!brick.on)){
        if(level===LEVELS){completed=true;finished=true;drops=[];setNotice('100단계 클리어!');api.end(score);return;}
        stageCleared=true;drops=[];api.stageClear?.(score);return;
      }
      balls=balls.filter(ball=>ball.y<=H+20);
      // One missed ball in a group does not cost a life.
      if(!balls.length){
        lives--;drops=[];api.sound?.bad?.();
        if(lives<=0){finished=true;api.end(score);return;}
        newTurn();setNotice('한 번 더!');return;
      }
      drops=drops.filter(item=>{
        // Black boxes fall 30% slower, giving the player time to avoid them.
        item.y+=125*(ITEMS[item.kind].box==='black'?.7:1)*dt;
        if(item.y+DROP_H/2>=paddle.y&&item.y-DROP_H/2<=paddle.y+paddle.h&&item.x+DROP_W/2>paddle.x&&item.x-DROP_W/2<paddle.x+paddle.w){collect(item);return false;}
        return item.y<H+DROP_H/2;
      });
    }
    fillBricks();newTurn();
    const game={
      update(dt){
        if(finished||stageCleared||!Number.isFinite(dt)||dt<=0)return;
        const elapsed=Math.min(.1,dt),steps=Math.ceil(elapsed*240);noticeTime=Math.max(0,noticeTime-elapsed);
        if(!reduced)orbit+=elapsed;
        if(impact&&(impact.time-=elapsed)<=0)impact=null;
        chainTime=Math.max(0,chainTime-elapsed);
        for(let i=chips.length-1;i>=0;i--){
          const p=chips[i];p.t-=elapsed;p.vy+=660*elapsed;p.x+=p.vx*elapsed;p.y+=p.vy*elapsed;
          if(p.t<=0)chips.splice(i,1);
        }
        // Small physics steps prevent fast balls skipping a brick or paddle.
        for(let i=0;i<steps&&!finished&&!stageCleared;i++)step(elapsed/steps);
      },
      draw(c){
        c.fillStyle='#0b152f';c.fillRect(0,0,W,H);drawOrbit(c);
        c.fillStyle='#202f50';c.fillRect(16,48,W-32,4);
        c.fillStyle='#57e1d4';c.fillRect(16,48,(W-32)*(1-remaining/Math.max(1,total)),4);
        for(const p of chips){c.fillStyle=p.color;c.fillRect(p.x,p.y,4,3);}
        // The final unobstructed approach is predictable, including side wall rebounds.
        if(balls.length===1&&!waiting){
          const b=balls[0],time=(paddle.y-b.r-b.y)/b.vy;
          if(b.vy>0&&time>0&&time<.48&&!bricks.some(k=>k.on&&k.y+k.h>=b.y-b.r)){
            const span=W-2*b.r;
            const pos=((b.x-b.r+time*b.vx)%(2*span)+2*span)%(2*span);
            const landing=b.r+Math.min(pos,2*span-pos);
            c.fillStyle='#ffd95e';c.fillRect(landing-5,paddle.y+19,10,3);
            if(landing>paddle.x-b.r&&landing<paddle.x+paddle.w+b.r){
              const angle=bankAngle(landing,impulse*Math.exp(-time*11));
              for(let d=12;d<49;d+=10){
                const x=landing+Math.cos(angle)*d;
                if(x<b.r||x>W-b.r)break;
                circle(c,x,paddle.y-b.r+Math.sin(angle)*d,1.6,'#92ffeac0');
              }
            }
          }
        }
        if(impact){
          c.beginPath();c.arc(impact.x,paddle.y,6+(.18-impact.time)*150,Math.PI,2*Math.PI);
          c.strokeStyle=impact.spin?'#ffd88b':'#92ffea';c.lineWidth=impact.time*15;c.stroke();
        }
        if(brickContext){
          for(const brick of bricks){
            const state=brick.on?brick.hp:0;
            if(brickPaint[brick.id]===state)continue;
            brickPaint[brick.id]=state;
            const x=Math.floor(brick.x),y=Math.floor(brick.y);
            brickContext.clearRect(x,y,Math.ceil(brick.x+brick.w)-x,Math.ceil(brick.y+brick.h)-y);
            if(brick.on)drawBrick(brickContext,brick);
          }
          c.drawImage(brickLayer,0,0,W,H);
        }else for(const brick of bricks)if(brick.on)drawBrick(c,brick);
        for(const item of drops){
          const box=BOXES[ITEMS[item.kind].box];
          rounded(c,item.x-DROP_W/2,item.y-DROP_H/2,DROP_W,DROP_H,7,box.fill);
          c.strokeStyle=box.edge;c.lineWidth=1.2;c.stroke();
          c.fillStyle=box.ink;c.textAlign='center';c.font='bold 12px sans-serif';c.fillText('?',item.x,item.y+4);
        }
        rounded(c,paddle.x,paddle.y,paddle.w,paddle.h,6,'#51d8cf');
        rounded(c,paddle.x+5,paddle.y+2,paddle.w-10,3,1,'#dcffff');
        for(const dir of [-1,1]){
          const cx=paddle.x+paddle.w/2+dir*(paddle.w/2-6),charged=dir*impulse>15;
          rounded(c,cx-5,paddle.y,10,12,4,charged?'#ffb656':'#417abb');
          c.fillStyle=charged?'#fff8bf':'#92ffea';c.fillRect(cx-2,paddle.y+3,4,6);
        }
        if(waiting){c.fillStyle='#b6ccdf';c.textAlign='center';c.font='13px sans-serif';c.fillText('받을 때 밀어서 방향 전환',W/2,530);}
        if(chainTime>0&&chain>1){
          c.fillStyle='#ffda65';c.font='bold 14px sans-serif';c.textAlign='left';c.fillText(chain+' 연속',16,67);
        }
        for(const ball of balls){
          if(!reduced&&balls.length<=8&&!waiting){
            for(let j=3;j>0;j--)circle(c,ball.x-j*ball.vx*.014,ball.y-j*ball.vy*.014,5-j,'#ffde8960');
          }
          if(ball.piercing){circle(c,ball.x,ball.y,12,'#FFE08B33');c.strokeStyle='#FFE08B';c.lineWidth=1.5;c.beginPath();c.arc(ball.x,ball.y,10,0,Math.PI*2);c.stroke();}
          circle(c,ball.x,ball.y,ball.r,ball.piercing?'#FFF5C9':'#FFD37A');circle(c,ball.x-2,ball.y-2,2,'#FFFFFFB3');
        }
        c.fillStyle='#FFFFFF';c.textAlign='left';c.font='bold 18px sans-serif';c.fillText(score+'점',16,38);
        c.textAlign='right';c.fillStyle='#F0679A';c.fillText('♥'.repeat(lives),W-16,38);
        c.textAlign='center';c.font='13px sans-serif';c.fillStyle='#ACB7DD';c.fillText(level+' / '+LEVELS+'단계',W/2,38);
        c.fillText('공 '+balls.length+'개'+(balls.some(ball=>ball.piercing)?' · 관통 '+balls.find(ball=>ball.piercing).pierceBounces+'회':'') ,W/2,63);
        if(noticeTime>0){rounded(c,80,426,200,29,10,noticeBad?'#111111':'#343B58');c.fillStyle=noticeBad?'#FFFFFF':'#FFF2CA';c.font='bold 14px sans-serif';c.fillText(notice,W/2,446);}
        if(waiting&&!finished){
          const a=serveAngle();
          for(let dist=14;dist<=56;dist+=10)circle(c,paddle.x+paddle.w/2+Math.cos(a)*dist,paddle.y-8+Math.sin(a)*dist,2.1,'#fff3ac');
          c.fillStyle='#FFFFFF';c.font='bold 16px sans-serif';c.fillText('탭한 위치에서 발사',W/2,407);}
      },
      onDown(x){if(finished||stageCleared)return;movePaddle(x);impulse=0;launch();},
      onMove(x){if(!finished&&!stageCleared)movePaddle(x);},
      onKey(key){
        if(finished||stageCleared)return false;
        if(key==='ArrowLeft'){movePaddle(paddle.x+paddle.w/2-30);return true;}
        if(key==='ArrowRight'){movePaddle(paddle.x+paddle.w/2+30);return true;}
        if(key===' '||key==='Enter'){launch();return true;}
        return false;
      },
      continueStage(next){
        if(!stageCleared||finished||next!==level+1||next>LEVELS)return false;
        level=next;stageCleared=false;
        resizePaddle(BASE_PADDLE-paddle.w);setSpeed(280*pace);
        fillBricks();newTurn();setNotice(level+'단계');return true;
      },
      finishRun(){
        if(!stageCleared||finished)return false;
        finished=true;api.end(score);return true;
      },
      get stage(){return level;},
      get stageCleared(){return stageCleared;},
      get resultTitle(){return completed?'100단계 클리어!':'';},
      destroy(){finished=true;balls=[];drops=[];}
    };
    return game;
  }
  window.OjjudaBreakoutGame={create,readStage,levels:LEVELS};
})();
