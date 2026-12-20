(() => {
  'use strict';
  const colors=[
    ['#51d7df','#248fae','#14628b'],['#6897ff','#3e65d1','#264291'],
    ['#a489ff','#7451cb','#513493'],['#fc829e','#da4977','#972f5b'],
    ['#ffb263','#ed713d','#b04731'],['#ffdf69','#efa527','#b1651f']
  ];
  const width=360,height=540;
  function cut(base,block){
    const x=Math.max(base.x,block.x),end=Math.min(base.x+base.w,block.x+block.w);
    if(end<=x)return null;
    if(Math.abs(block.x-base.x)<5)return {x:base.x,w:base.w,perfect:true};
    return {x,w:end-x,perfect:false};
  }
  function skyline(ctx,level){
    ctx.fillStyle=['#0b1436','#16163f','#251639','#0c2539'][Math.floor(level/15)%4];
    ctx.fillRect(0,0,width,height);
    for(let i=0;i<46;i++){
      const x=(i*73+17+i*i*13)%width,y=(i*113+26+i*i*37)%375;
      ctx.fillStyle=i%4?'#546699':'#d8ecff';ctx.fillRect(x,y,i%4?1:2,i%4?1:2);
    }
    for(const [r,color] of [[41,'#ffd88609'],[32,'#ffd88613'],[26,'#ffd88621'],[22,'#ffdf93']]){
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(291,100,r,0,2*Math.PI);ctx.fill();
    }
    ctx.fillStyle='#f7c37a';
    for(const [x,y,r] of [[302,106,5],[296,113,2],[301,91,3],[279,101,3]]){
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
    }
    // Distant ridge, cool silhouettes at two elevations.
    for(let x=0;x<width;x+=3){
      const h=289+Math.sin(x/31)*12+Math.cos(x/10)*4+Math.sin(x/87)*35;
      ctx.fillStyle='#192544';ctx.fillRect(x,h,3,height-h);
    }
    for(let layer=0;layer<2;layer++){
      let x=-12;
      for(let i=0;x<width;i++){
        const w=19+((i*23+layer*42)%27),y=312+layer*72+((i*41+layer*29)%102);
        ctx.fillStyle=layer?'#101a36':'#24325b';ctx.fillRect(x,y,w-2,height-y);
        ctx.fillRect(x+5,y-6,w-12,7);
        if(i%3===0){
          ctx.fillRect(x+10,y-23,2,18);
          ctx.fillStyle='#f78c78';ctx.fillRect(x+10,y-24,2,2);
        }
        for(let j=0;j<5;j++)for(let k=0;k<3;k++){
          if((i*5+j*11+k*3)%7<3)continue;
          ctx.fillStyle=(i+k)%5?'#475b86':'#eeb470';ctx.fillRect(x+4+k*(w-8)/3,y+7+j*10,3,4);
        }
        x+=w;
      }
    }
    ctx.fillStyle='#344976';ctx.fillRect(42,274,5,103);ctx.fillRect(35,271,19,10);
    ctx.fillStyle='#f5b56a';ctx.fillRect(34,273,21,3);ctx.fillRect(44,237,1,34);
    ctx.fillStyle='#ff707b';ctx.fillRect(43,235,3,3);
  }
  function slab(ctx,x,y,w,index,level) {
    const [light,front,edge]=colors[Math.floor(index/3)%colors.length];
    const bevel=Math.min(5,w/3);
    ctx.fillStyle=front;ctx.fillRect(x,y+4,w,17);
    ctx.fillStyle=edge;ctx.fillRect(x,y+18,w,3);ctx.fillRect(x+w-bevel,y+4,bevel,15);
    ctx.fillStyle=light;ctx.beginPath();ctx.moveTo(x,y+5);ctx.lineTo(x+bevel,y);
    ctx.lineTo(x+w,y);ctx.lineTo(x+w-bevel,y+5);ctx.closePath();ctx.fill();
    ctx.fillStyle='#ffffffa0';ctx.fillRect(x,y+5,w-bevel,1);
    // Glass bays stay dark until the floor locks into the grid.
    for(let j=0;j*11+14<=w;j++){
      const u=x+4+j*11;
      ctx.fillStyle='#122344';ctx.fillRect(u,y+8,7,8);
      if(level&&(level.perfect||(index*3+j*7)%5>1)){
        ctx.fillStyle=level.bridge?'#fff3a4':level.perfect?'#d2fffe':light;
        ctx.fillRect(u+1,y+9,5,6);
      }
    }
    if(level?.bridge){
      ctx.fillStyle='#ffdc72';ctx.fillRect(x,y+18,w,3);
      for(let j=0;j<6;j++)for(const side of [x+j,x+w-j-2])ctx.fillRect(side,y+21+j,2,1);
    }
  }
  let previous=0,best=0,player;
  function create(api){
    const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const blocks=[{x:80,w:200}],debris=[],sparks=[];
    let active={x:0,w:200,dir:1},score=0,streak=0,fall=0,scroll=0,flash=0,lock=0,done=false,ended=false;
    if(player!==api.player){player=api.player;previous=best=0;}
    const last=previous,record=best;let clock=0;
    const top=i=>468-i*22+scroll;
    const scene=document.createElement('canvas');scene.width=width;scene.height=height;
    const sky=scene.getContext('2d');
    skyline(sky,0);
    function drop(x,w){
      if(w<=0||reduced)return;
      debris.push({x:x+w/2,y:top(score+1)+10,w,vx:x<blocks.at(-1).x?-60:60,vy:0,a:0,i:score+1});
    }
    function finish(){
      if(ended)return;
      ended=true;previous=score;best=Math.max(score,best);api.end(score);
    }
    function place(){
      if(done||lock>0)return;
      const base=blocks.at(-1),next=cut(base,active);
      if(!next){
        done=true;drop(active.x,active.w);api.sound.bad();
        if(reduced)finish();
        return;
      }
      const left=active.x<next.x;
      if(!next.perfect)drop(left?active.x:next.x+next.w,active.w-next.w);
      streak=next.perfect?streak+1:0;
      if(streak&&streak%3===0){
        // A reinforced skybridge can project eight pixels past either edge.
        next.bridge=true;
        next.gain=Math.min(16,200-next.w);
        next.w+=next.gain;
        next.x=Math.max(0,Math.min(width-next.w,next.x-next.gain/2));
      }
      if(next.perfect)api.sound.bonus();else api.sound.hit();
      flash=.52;lock=.075;
      if(!reduced)for(let i=0;i<(next.perfect?16:6);i++){
        const dir=i%2?1:-1;
        sparks.push({x:next.x+(dir>0?next.w:0),y:top(score+1)+16,vx:dir*(16+i*6),vy:-35-(i*17%85),life:.39});
      }
      blocks.push(next);score++;
      if(score%15===0)skyline(sky,score);
      active={x:score%2?0:width-next.w,w:next.w,dir:score%2?1:-1};
      api.setScore(score);
    }
    function update(dt){
      if(ended)return;
      dt=Math.min(.05,Math.max(0,dt));
      if(!reduced)clock+=dt;
      if(!done){
        const limit=width-active.w;
        active.x+=active.dir*Math.min(430,170+score*9)*dt;
        if(active.x<0){active.x=-active.x;active.dir=1;}
        if(active.x>limit){active.x=2*limit-active.x;active.dir=-1;}
      }
      lock=Math.max(0,lock-dt);flash=Math.max(0,flash-dt);
      scroll+=(Math.max(0,score-11)*22-scroll)*(reduced?1:1-Math.exp(-11*dt));
      for(const list of [debris,sparks])for(let i=list.length-1;i>=0;i--){
        const d=list[i];d.x+=d.vx*dt;d.vy+=(list===debris?1250:380)*dt;d.y+=d.vy*dt;
        if(list===debris)d.a+=d.vx*dt*.065;else d.life-=dt;
        if(d.y>height+110||d.life<=0)list.splice(i,1);
      }
      if(done&&(fall+=dt)>=.34)finish();
    }
    function draw(ctx){
      ctx.save();ctx.drawImage(scene,0,0);
      // Elevated night train passes behind the growing tower.
      ctx.fillStyle='#354779';ctx.fillRect(0,411,width,4);
      for(let x=20;x<width;x+=83)ctx.fillRect(x,415,5,125);
      const train=(clock*36+70)%560-156;
      for(let i=0;i<4;i++){
        const x=train+i*39;
        ctx.fillStyle='#556798';ctx.fillRect(x,400,38,11);
        ctx.fillStyle='#ffd794';for(let j=0;j<5;j++)ctx.fillRect(x+3+j*7,402,4,4);
        ctx.fillStyle='#de677e';ctx.fillRect(x,408,38,2);
      }
      const label=(s,x,y,size,color)=>{
        ctx.fillStyle=color;ctx.font='800 '+size+'px system-ui,sans-serif';ctx.textAlign='center';ctx.fillText(s,x,y);
      };
      label(String(score),180,92,50,'#ffffff');
      if(record>0)label(score>record?'최고 기록 돌파!':'직전 '+last+'층  ·  최고 '+record+'층',180,117,13,'#becff5');
      if(record>0 && score<=record && record-score<=10){
        const y=top(record)+10;
        if(y>160){ctx.fillStyle='#ffdf70';for(let x=4;x<width;x+=13)ctx.fillRect(x,y,6,1);
        label(record+'층',32,y-5,12,'#ffdf70')}
      }
      if(score===0&&!done)label('맞을 때 터치',180,156,17,'#ffda58');
      if(score&&!done){
        const roof=blocks.at(-1);
        if(roof.w<200||roof.gain){
          const filled=roof.bridge&&flash>0?3:streak%3;
          for(let i=0;i<3;i++){
            ctx.fillStyle=i<filled?'#ffe797':'#556894';ctx.fillRect(146+24*i,170,20,4);
          }
          if(!flash||!streak)label('퍼펙트 3회로 폭 회복',180,153,14,'#ffe6ad');
        }
      }
      if(streak&&flash>0&&!done)label(blocks.at(-1).gain?'폭 회복!':streak>1?'퍼펙트 × '+streak:'퍼펙트!',180,153,21,'#ffda58');
      if(!done){
        const base=blocks.at(-1);
        const fit=cut(base,active);
        // The center marks coincide exactly inside the scoring window.
        const mid=base.x+base.w/2,hand=active.x+active.w/2;
        ctx.fillStyle='#ffdf70';ctx.fillRect(mid-1,top(score+1)-16,2,4);
        if(Math.abs(hand-mid)<36){
          ctx.fillStyle=fit?.perfect?'#ffdf70':'#ffffff';
          ctx.fillRect(hand-2,top(score+1)-12,4,7);
        }
        if(fit){
          ctx.fillStyle=fit.perfect?'#ffdf70':'#bafaf2';
          ctx.fillRect(fit.x,top(score+1)-4,fit.w,3);
        }
        ctx.fillStyle='#ffffff45';
        for(const x of [base.x,base.x+base.w-1])for(let y=top(score)-42;y<top(score);y+=7)ctx.fillRect(x,y,1,4);
        slab(ctx,active.x,top(score+1),active.w,score+1);
      }
      for(let i=Math.max(0,score-16);i<=score;i++)slab(ctx,blocks[i].x,top(i),blocks[i].w,i,blocks[i]);
      for(const d of debris){ctx.save();ctx.translate(d.x,d.y);ctx.rotate(d.a);slab(ctx,-d.w/2,-10,d.w,d.i);ctx.restore();}
      for(const p of sparks){ctx.fillStyle=streak?'#ffdf67':'#ffffff';ctx.fillRect(p.x,p.y,3,3);}
      ctx.restore();
    }
    return {update,draw,onDown:place,onKey(key){if(key===' '||key==='Enter'){place();return true;}return false;}};
  }
  window.OjjudaNightStack={create,cut};
})();
