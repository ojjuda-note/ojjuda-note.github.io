import {launch,advance} from './stroke.mjs?v=1';
// Coordinates in tenths of the original 500 x 1000 playfield. Positive z faces the break end.
export const R=1.12, D=R*2, holes=[[-25,-50],[25,-50],[-25,50],[25,50],[-25.6,0],[25.6,0]];
const len=Math.hypot, group=n=>n<8?1:2;
// Approximately 2.55 cm per table unit. Slow rolling resistance is ~0.0127 g.
// Smoothly blend into the original faster-shot losses; this is an approximation
// of cloth and skid resistance rather than a full angular-velocity solver.
// Low-speed reference only. 4.9 * .0255 = .12495 m/s², within the
// .124–.126 rolling band reported for snooker by Mathavan et al. (2009),
// DOI 10.1119/1.3157159. The faster arcade blend is not a measured fit.
export function clothDeceleration(v){
  const blend=Math.min(1,Math.max(0,(v-15)/25)),mix=blend*blend*(3-2*blend);
  return 4.9+(12+Math.min(v,36)*.65+v*.13-4.9)*mix;
}
// Old personal bests have no model tag. Replay them on the original cloth.
function archivedDeceleration(v){
  const blend=Math.min(1,Math.max(0,(v-12)/28)),mix=blend*blend*(3-2*blend);
  return 4.6+(12+Math.min(v,36)*.65+v*.13-4.6)*mix;
}
export function shotSpeed(power){
  const p=Math.min(1,Math.max(0,power));
  return 4+80*p+140*p*p;
}
export function rack(rule=8) {
  const order=rule===9?[1,4,2,7,9,5,6,3,8]:[1,10,3,12,8,6,4,15,2,13,9,5,11,14,7];
  const balls=[{n:0,x:0,z:27}];
  for(const [i,count] of (rule===9?[1,2,3,2,1]:[1,2,3,4,5]).entries())
    for(let j=0;j<count;j++)balls.push({n:order.shift(),x:(j-(count-1)/2)*(D+.005),z:-25-i*(D+.005)*Math.sqrt(.75)});
  return {balls,rule,turn:0,team:[0,0],shots:0,hand:true,winner:null};
}
export function targets(s){
  const live=s.balls.filter(b=>b.n&&!b.out);
  if(s.rule===9)return [Math.min(...live.map(b=>b.n))];
  const g=s.team[s.turn],own=live.filter(b=>b.n!==8&&(!g||group(b.n)===g));
  return own.length?own.map(b=>b.n):[8];
}
export function legal(s,x,z,ignore=0){
  return Math.abs(x)<=25-R&&Math.abs(z)<=50-R&&(s.shots||z>=25)&&
    holes.every(([a,b])=>len(a-x,b-z)>3)&&s.balls.every(b=>b.out||b.n===ignore||len(b.x-x,b.z-z)>D+.01);
}
function spot(s,n){
  const ball=s.balls.find(b=>b.n===n);
  ball.out=true;
  for(const x of [0,4,-4,8,-8,12,-12,16,-16,20,-20])
    for(let i=0;i<94;i++){
      const z=((i+(n?22:74))%94)-47;
      if(legal(s,x,z,n)){Object.assign(ball,{x,z,out:false});return;}
    }
}
export function resolve(s,balls,events){
  const next={...s,balls,team:[...s.team],shots:s.shots+1,hand:false};
  const p=s.turn,first=events.find(e=>e.type==='hit'),sunk=events.filter(e=>e.type==='pot').map(e=>e.n);
  const contact=events.indexOf(first),badFirst=!first||!targets(s).includes(first.n);
  const off=events.some(e=>e.type==='off'),foul=off||sunk.includes(0)||badFirst||!events.some((e,i)=>i>contact&&['rail','pot'].includes(e.type));
  let note=off?'흰 공이 테이블을 벗어났어요':sunk.includes(0)?'흰 공이 빠졌어요':!first?'공을 맞히지 못했어요':badFirst?'먼저 맞힐 공이 달라요':foul?'쿠션에 닿지 않았어요':'';
  if(s.rule===9&&sunk.includes(9)){
    if(foul)spot(next,9);else next.winner=p;
  }
  if(s.rule===8&&sunk.includes(8)){
    if(!s.shots)spot(next,8);
    else next.winner=!foul&&targets(s)[0]===8?p:1-p;
  }
  if(next.winner!==null)return {next,note:next.winner===p?s.rule+'번 공 성공':'8번 공 파울'};
  if(foul){next.hand=true;next.turn=1-p;spot(next,0);note+=' · 자유 배치';}
  else{
    if(s.rule===8&&s.shots&&!s.team[p]&&sunk.length){
      next.team[p]=group(sunk[0]);next.team[1-p]=3-next.team[p];
    }
    const keep=sunk.some(n=>s.rule===9||!next.team[p]||group(n)===next.team[p]);
    if(!keep)next.turn=1-p;
    note=keep?'성공 · 한 번 더':'차례 교대';
  }
  return {next,note};
}
// Fixed step, independent of frame rate. A complete shot is recorded once for slow motion.
export function shoot(s,angle,power,side=0,top=0,lift=0,archived=false){
  return simulate(s,angle,power,side,top,true,lift,false,false,archived?archivedDeceleration:clothDeceleration);
}
function simulate(...args){
  return trajectory(...args).next().value;
}
// During a stationary local precision gesture do small slices of the same
// solver. Normal shots and previews never take the yielding branch.
export function prepareShot(s,angle,power,side,top,lift){
  return trajectory(s,angle,power,side,top,true,lift,false,true);
}
function* trajectory(s,angle,power,side,top,capture,lift=0,preview=false,sliced=false,drag=clothDeceleration){
  // The solver reads only these fields. Keep one layout even when the
  // incoming rack omits out or a replay carries drawing metadata.
  const balls=s.balls.map(b=>({n:b.n,x:b.x,z:b.z,out:!!b.out,vx:0,vz:0})),cue=balls[0],events=[],frames=[];
  // First flat rail of a stationary object struck directly by the cue.
  // Approximate residual skid using elapsed time and incoming speed in
  // table units/s. Fade to the rolling model as sliding wears off.
  // Alciatore TP B.27 (2023): tan(out)/tan(in) ~ 1/1.2 for a sliding
  // bank. Limit the tangential impulse for grazing contacts.
  let sliding=-1,contactTime=0;
  function bankFactor(time,normal,tangent){
    sliding=-1;
    const slip=Math.hypot(normal,tangent)-270*(time-contactTime);
    const u=Math.min(1,Math.max(0,(slip-10)/36));
    const loss=tangent?Math.min(1-.82/(1.2*.977),.32*normal/Math.abs(tangent)):0;
    return 1-loss*u*u*(3-2*u)
  }
  const speed=shotSpeed(power);
  cue.vx=Math.sin(angle)*speed;cue.vz=-Math.cos(angle)*speed;
  const flight=lift?launch(speed,Math.min(75,Math.max(0,lift)),side,top):null;
  const sin=Math.sin(angle),cos=Math.cos(angle);
  let free=!!flight;
  const record=()=>{
    if(!capture)return;
    const frame=new Array(balls.length*3);
    let index=0;
    for(const b of balls){frame[index++]=b.x;frame[index++]=b.z;frame[index++]=b.out?1:0}
    if(flight)frame.height=flight.h;
    frames.push(frame);
  };
  const rails=[['x',25,'vx','vz'],['z',50,'vz','vx']];
  const dt=1/360;
  const changed=new Uint8Array(balls.length);
  // Only a flat local opening rack needs the short sequence of impulses
  // between saved frames. Preserve the original events and wire format.
  const opening=capture&&!preview&&!s.online&&!flight&&!s.shots&&!s.missionPocket&&
    (s.rule===8&&balls.length===16||s.rule===9&&balls.length===10);
  const clusters=opening?new Map():null;
  function rememberBreak(event,contact,i,j){
    Object.defineProperty(event,'contact',{value:contact});
    const time=event.t*60,at=Math.abs(time-Math.round(time))<1e-9?Math.round(time):time;
    const group=clusters.get(at)??[];
    group.push({i,j,contact});
    clusters.set(at,group)
  }
  // The same ball can transfer momentum to several others in one tick.
  // Use one pose for that instant, keeping all unstruck balls still.
  // These sparse samples only affect drawing. Neither the solver nor
  // the recording sent to another client reads them.
  function settleBreak(){
    const first=frames.firstHit,paths=first.paths=balls.map(()=>[]);
    const samples=[],times=new Set(clusters.keys()),last=Math.max(...times);
    const contactsByBall=paths.map(()=>[]);
    for(const [t,group] of clusters){
      for(const {i,j,contact:c} of group){
        contactsByBall[i].push({t,x:c.ax,z:c.az});
        contactsByBall[j].push({t,x:c.bx,z:c.bz})
      }
    }
    for(let at=Math.ceil(first.t);at<=last;at++)times.add(at);
    for(const at of [...times].sort((a,b)=>a-b)){
      const group=clusters.get(at)??[],index=Math.floor(at);
      const f=frames[index],g=frames[index+1]||f;
      if(!f)break;
      const sample=k=>f[k]+(g[k]-f[k])*(at-index);
      const pose=paths.map((path,j)=>{
        if(!path.length)return {t:at,x:s.balls[j].x,z:s.balls[j].z,fixed:j!==0};
        const prev=path.at(-1);
        const next=contactsByBall[j].find(p=>p.t>=at&&p.t<=index+1);
        const high=next?.t??index+1;
        if(Number.isInteger(at))return {t:at,x:sample(j*3),z:sample(j*3+1)};
        const u=(at-prev.t)/(high-prev.t);
        return {t:at,x:prev.x+((next?.x??g[j*3])-prev.x)*u,
          z:prev.z+((next?.z??g[j*3+1])-prev.z)*u}
      });
      const contacts=new Set();
      for(const {i,j,contact:c} of group){
        contacts.add(i*balls.length+j);
        if(!pose[i].fixed){pose[i].x=c.ax;pose[i].z=c.az}
        if(!pose[j].fixed){pose[j].x=c.bx;pose[j].z=c.bz}
      }
      // Resolve coincident contacts together, without letting a moving
      // centre pass through a neighbouring ball between saved frames.
      for(let pass=0;pass<24;pass++){
        let error=0;
        for(let i=0;i<pose.length;i++)for(let j=i+1;j<pose.length;j++){
          const a=pose[i],b=pose[j];
          if(a.fixed&&b.fixed)continue;
          const x=b.x-a.x,z=b.z-a.z,d2=x*x+z*z;
          if(!d2||d2>=D*D&&!contacts.has(i*balls.length+j))continue;
          // Taper the last corrections so conflicting contacts in a
          // tight rack share the residual instead of favouring one pair.
          const weight=pass<16?1:1/(pass-14);
          const d=Math.sqrt(d2),scale=weight*(d-D)/d*(a.fixed||b.fixed?1:.5);
          error=Math.max(error,Math.abs(d-D));
          if(!a.fixed){a.x+=x*scale;a.z+=z*scale}
          if(!b.fixed){b.x-=x*scale;b.z-=z*scale}
        }
        if(error<1e-6)break
      }
      samples.push({pose,contacts,group});
      for(const {i,j} of group){
        if(!paths[i].length)paths[i].push(pose[i]);
        if(!paths[j].length)paths[j].push(pose[j])
      }
      for(let i=0;i<paths.length;i++){
        const path=paths[i];
        if(path.length&&path.at(-1).t!==at)path.push(pose[i])
      }
    }
    // A solver tick may settle several overlapping balls together.
    // Resolve short display intervals in both directions. Keep every
    // first touch anchored, and leave the recorded frames untouched.
    function bound(a,b){
      const dx=b.x-a.x,dz=b.z-a.z;
      const limit=Math.abs(b.t-a.t)*first.speed/60;
      if(dx*dx+dz*dz<=limit*limit+1e-15)return false;
      const u=limit/Math.hypot(dx,dz);
      b.x=a.x+dx*u;b.z=a.z+dz*u;
      return true
    }
    // Unstruck neighbours can be nudged by the solver's overlap
    // correction. They stay at rest during the recorded contact chain.
    for(let j=1;j<paths.length;j++){
      if(paths[j].length)continue;
      const {x,z}=s.balls[j],k=j*3;
      if(samples.some(({pose})=>{
        const f=frames[Math.ceil(pose[j].t)];
        return f&&(f[k]!==x||f[k+1]!==z)
      }))paths[j]=samples.map(({pose})=>pose[j])
    }
    let touched=false;
    for(const path of paths){
      for(let m=path.length-1;m>1;m--)if(bound(path[m],path[m-1]))touched=true;
      for(let m=1;m<path.length;m++)if(bound(path[m-1],path[m]))touched=true
    }
    if(touched){
      // Enforce simultaneous contacts and keep other neighbours apart.
      const edges=[];
      for(const {pose,contacts} of samples){
        for(let i=0;i<pose.length;i++)for(let j=i+1;j<pose.length;j++){
          const a=pose[i],b=pose[j];
          if(a.fixed&&b.fixed)continue;
          const dx=b.x-a.x,dz=b.z-a.z,hit=contacts.has(i*balls.length+j);
          if(hit||dx*dx+dz*dz<(D+.4)**2)edges.push({a,b,hit})
        }
      }
      for(let pass=0;pass<64;pass++){
        let error=0;
        for(const {a,b,hit} of edges){
          const x=b.x-a.x,z=b.z-a.z,d2=x*x+z*z;
          if(!d2||(!hit&&d2>=D*D))continue;
          const d=Math.sqrt(d2);
          if(Math.abs(d-D)<=.002)continue;
          const scale=(d-D)/d*(a.fixed||b.fixed?1:.5);
          error=Math.max(error,Math.abs(d-D));
          if(!a.fixed){a.x+=x*scale;a.z+=z*scale}
          if(!b.fixed){b.x-=x*scale;b.z-=z*scale}
        }
        if(!error)break;
        for(const path of paths){
          for(let m=1;m<path.length;m++){
            const a=path[m-1],b=path[m],x=b.x,z=b.z;
            if(bound(a,b)&&m>1){
              const dx=(x-b.x)*.5,dz=(z-b.z)*.5;
              a.x+=dx;a.z+=dz;b.x+=dx;b.z+=dz
            }
          }
        }
      }
    }
    for(const [j,path] of paths.entries()){
      for(let m=1;m<path.length;m++)bound(path[m-1],path[m]);
      if(!path.length)continue;
      const a=path.at(-1),t=Math.floor(a.t)+1,f=frames[t];
      if(!f)continue;
      const b={t,x:f[j*3],z:f[j*3+1]};
      if(bound(a,b))path.push(b)
    }
    // Keep the flashes and stereo positions on the adjusted centres.
    for(const {pose,group} of samples)for(const {i,j,contact} of group){
      contact.ax=pose[i].x;contact.az=pose[i].z;
      contact.bx=pose[j].x;contact.bz=pose[j].z
    }
  }
  // Only the local replay needs to distinguish a rounded pocket jaw
  // from a flat rail. Keep the wire event and the shot result unchanged.
  function rail(index,b,t,impact,axis,sign,jaw){
    const event={type:'rail',n:b.n,t,v:impact,wall:axis==='x'?(sign>0?'right':'left'):(sign>0?'bottom':'top')};
    changed[index]=1;events.push(event);
    if(!capture||preview)return;
    const centre={x:b.x,z:b.z};
    Object.defineProperty(event,'jaw',{value:jaw?centre:null});
    // A straight chord across a rebound can stop well short of the rail.
    // Share the solver turn with the renderer, spin, pan and cloth sound.
    // Direct banks already have their own fractional contact sample.
    const at=t*60,bank=frames.bank;
    if(!jaw){
      if(s.online||drag!==clothDeceleration||bank?.slot===index&&bank.t===at)return;
      Object.defineProperty(event,'railCentre',{value:centre});
      if(Math.abs(at-Math.round(at))<1e-9)return
    }
    const start=frames.at(-1);
    if(!start.turns)Object.defineProperty(start,'turns',{value:[]});
    const turn={slot:index,t:at,...centre};
    if(!jaw)turn.incoming=len(impact,axis==='x'?b.vz:b.vx);
    start.turns.push(turn)
  }
  // The first object can reach a flat cushion in the same tick as
  // the cue strike. Finish the unused fraction along the rebound.
  // Leave jaws, pocket mouths and archived tapes on their original path.
  function slidingBank(index,b,t,span,axis,limit,u,w){
    const sign=Math.sign(b[axis]),wall=limit-R,impact=b[u]*sign;
    const over=Math.abs(b[axis])-wall;
    if(!(impact>0&&over>0))return false;
    const past=over/impact;
    if(past>span+1e-9)return false;
    const other=axis==='x'?'z':'x',cross=b[other]-b[w]*past;
    if(axis==='x'?Math.abs(cross)<2.6||Math.abs(cross)>47.4:Math.abs(cross)>22.3)return false;
    const at=Math.max(contactTime,t-past);
    // Preserve ordering if another ball has already emitted a later
    // event in this tick. Keep the original step in that case.
    if(at<events.at(-1)?.t)return false;
    const factor=bankFactor(at,impact,b[w]);
    b[axis]=sign*wall;b[other]=cross;
    if(capture)Object.defineProperty(frames,'bank',{value:{
      slot:index,t:at*60,x:b.x,z:b.z,
      incoming:len(impact,b[w]),outgoing:len(impact*.82,b[w]*factor*.977)
    }});
    b[u]*=-.82;b[w]*=factor*.977;
    rail(index,b,at,impact,axis,sign,false);
    b[axis]+=b[u]*past;b[other]+=b[w]*past;
    return true
  }
  record();
  // A 60 Hz chord hides a mid-air strike or a short final bounce.
  // Retain only the five intermediate heights for local airborne frames.
  // Keep these drawing samples out of saves, previews and archived shots.
  const traceAir=flight&&capture&&!preview&&!s.online&&drag===clothDeceleration;
  let touched=false,airborneInFrame=false,airPath;
  for(let step=1;step<=360*24;step++){
    if(sliced&&step%96===0)yield;
    changed.fill(0);
    let moving=false;
    const t=step*dt;
    if(flight&&(flight.h||flight.up))airborneInFrame=true;
    for(let index=0;index<balls.length;index++){
      const b=balls[index];
      if(b.out)continue;
      if(index===0&&flight&&(free||flight.h||flight.up)){
        const land=advance(flight,dt,drag);
        if(traceAir&&land){
          airPath??=new Float64Array(5);
          // A soft cloth contact can be below the sound threshold.
          (airPath.land??=[]).push((step-1)%6+1-land.rest/dt)
        }
        if(land&&land.speed>7)events.push({type:'land',n:0,t:Math.max(events.at(-1)?.t??0,t-land.rest),v:land.speed});
        if(free){
          b.vx=sin*flight.forward+cos*flight.right;
          b.vz=-cos*flight.forward+sin*flight.right;
        }
      }
      const flying=index===0&&flight&&flight.h>0;
      if(!b.vx&&!b.vz&&!flying)continue;
      const v=len(b.vx,b.vz);
      const k=index===0&&(free||flying)?1:Math.max(0,1-drag(v)*dt/v);
      b.vx*=k;b.vz*=k;b.x+=b.vx*dt;b.z+=b.vz*dt;
      moving=true;
      if(flying&&flight.h>1.45){
        if(Math.abs(b.x)>25||Math.abs(b.z)>50){
          b.out=true;events.push({type:'off',n:0,t,v});
        }
        continue
      }
      // Mirror into one quadrant. Neither a cushion nor any pocket
      // reaches into this central area. Outside it only the nearest
      // corner and side pocket of the symmetric table can win.
      const ax=Math.abs(b.x),az=Math.abs(b.z);
      if(ax<25-2.6&&az<=50-R)continue;
      if((25-ax)**2+(50-az)**2<2.6**2||(25.6-ax)**2+az*az<2.27**2||ax>27||az>52){
        b.out=true;events.push({type:'pot',n:b.n,t,v});continue;
      }
      for(const [axis,limit,u,w] of rails){
        const sign=Math.sign(b[axis]);
        if(Math.abs(b[axis])<=limit-R)continue;
        // Round the contact normal around each exposed cushion end.
        // Match the visible 44.8 and 44.6 unit rail segments.
        const other=axis==='x'?'z':'x',along=Math.abs(b[other]);
        const end=axis==='x'?(along<2.6?2.6:along>47.4?47.4:null):along>22.3?22.3:null;
        if(end!==null){
          const dx=b[axis]-sign*limit,dy=b[other]-Math.sign(b[other]||1)*end;
          const distance=len(dx,dy);
          if(distance>=R||!distance)continue;
          const nx=dx/distance,ny=dy/distance;
          b[axis]+=nx*(R-distance);b[other]+=ny*(R-distance);
          const impact=-(nx*b[u]+ny*b[w]);
          if(impact>0){
            if(index===sliding)sliding=-1;
            b[u]+=1.82*impact*nx;b[w]+=1.82*impact*ny;
            rail(index,b,t,impact,axis,sign,true);
          }
          continue;
        }
        if(index===sliding&&s.bankV===2&&slidingBank(index,b,t,dt,axis,limit,u,w))continue;
        b[axis]=sign*(limit-R);
        if(sign*b[u]<=0)continue;
        const impact=Math.abs(b[u]);
        if(index===sliding){
          const factor=bankFactor(t,impact,b[w]);
          if(capture)Object.defineProperty(frames,'bank',{value:{
            slot:index,t:t*60,x:b.x,z:b.z,
            incoming:len(impact,b[w]),outgoing:len(impact*.82,b[w]*factor*.977)
          }});
          b[w]*=factor
        }
        rail(index,b,t,impact,axis,sign,false);
        b[u]*=-.82;b[w]*=.977;
        if(!b.n){b[w]+=side*impact*.28*sign*(axis==='x'?-1:1);side*=.54;}
      }
    }
    if(changed[0])free=false;
    for(let i=0;i<balls.length;i++){
      const a=balls[i];if(a.out)continue;
      for(let j=i+1;j<balls.length;j++){
        const b=balls[j];if(b.out)continue;
        // A glancing hit can already be past the contact circle. Keep
        // the full relative travel of this tick on both axes.
        const x=b.x-a.x,ux=a.vx-b.vx;
        if(Math.abs(x)>D+Math.abs(ux)*dt)continue;
        const z=b.z-a.z,uz=a.vz-b.vz;
        if(Math.abs(z)>D+Math.abs(uz)*dt)continue;
        const l2=x*x+z*z;
        if(i===0&&flight?.h>0){
          // Use the sphere normal including height, not a flat overlap test.
          const h=flight.h,dist=Math.sqrt(l2+h*h);
          if(dist>=D)continue;
          const nx=x/dist,nz=z/dist,ny=h/dist;
          const v=(a.vx-b.vx)*nx+(a.vz-b.vz)*nz-flight.up*ny;
          const fix=(D-dist+.00001)*.5;
          a.x-=fix*nx;a.z-=fix*nz;b.x+=fix*nx;b.z+=fix*nz;
          flight.h+=fix*2*ny;
          if(v<=0)continue;
          const impulse=v*.982;
          a.vx-=impulse*nx;a.vz-=impulse*nz;flight.up+=impulse*ny;
          b.vx+=impulse*nx;b.vz+=impulse*nz;
          if(j===sliding)sliding=-1;
          free=false;touched=true;changed[i]=changed[j]=1;
          events.push({type:'hit',from:0,n:b.n,t,v});
          continue
        }
        if(l2>=D*D&&!a.vx&&!a.vz&&!b.vx&&!b.vz)continue;
        // Rewind free travel to the first contact within this step. A fast
        // glancing hit can enter and leave the contact circle between samples.
        let back=0,nx,nz;
        if(!changed[i]&&!changed[j]){
          const speed2=ux*ux+uz*uz,along=x*ux+z*uz;
          if(l2>=D*D&&(along>=0||l2+2*along*dt>=D*D))continue;
          const disc=speed2*D*D-(x*uz-z*ux)**2;
          if(speed2>0&&disc>0){
            const root=(Math.sqrt(disc)-along)/speed2;
            if(root>0&&root<=dt+1e-10)back=root;
          }
        }
        if(back){
          nx=(x+ux*back)/D;nz=(z+uz*back)/D;
        }else{
          if(l2>=D*D)continue;
          const l=Math.sqrt(l2)||.0001,fix=(D-l+.0001)*.5;
          nx=x/l;nz=z/l;
          a.x-=nx*fix;a.z-=nz*fix;b.x+=nx*fix;b.z+=nz*fix;
        }
        changed[i]=changed[j]=1;
        const v=ux*nx+uz*nz;
        if(v<=0)continue;
        const impulse=v*.982,spin=i===0&&!touched?top*.59:0;
        if(sliding===i||sliding===j)sliding=-1;
        if(!i&&!touched&&(s.bankV===1||s.bankV===2)&&s.shots>0&&!s.online&&!s.missionPocket&&
            !preview&&drag===clothDeceleration&&!b.vx&&!b.vz){
          sliding=j;contactTime=t-back
        }
        // Only the lost normal component can be recovered by follow/draw.
        // Reapplying the tangential velocity made thin cuts faster than the shot.
        // Keep the exact first direct contact for local playback. The
        // object has not moved yet, even on a tightly packed break.
        // A raised cue can settle before the first hit. Only split a
        // fully grounded interval so no landing is interpolated away.
        if(capture&&!preview&&!s.online&&!events.length&&!i&&back>0&&
            (!flight||(s.shots>0&&!s.missionPocket&&drag===clothDeceleration&&!airborneInFrame))){
          Object.defineProperty(frames,'firstHit',{value:{
            t:(t-back)*60,slot:j,ax:a.x-a.vx*back,az:a.z-a.vz*back,
            bx:b.x,bz:b.z,speed:len(a.vx,a.vz)
          }})
        }
        const captureHit=opening&&frames.firstHit&&
          (!events.length||t-back-events[0].t<=.042);
        const measured=captureHit?{
          ax:a.x-a.vx*back,az:a.z-a.vz*back,bx:b.x-b.vx*back,bz:b.z-b.vz*back,
          cut:(uz*nx-ux*nz)/(len(ux,uz)||1)
        }:null;
        const tx=nx*v*spin,tz=nz*v*spin;
        a.vx+=tx-impulse*nx;a.vz+=tz-impulse*nz;b.vx+=impulse*nx;b.vz+=impulse*nz;
        if(i===0){touched=true;free=false}
        // Apply the change in velocity only over the post-impact interval.
        a.x+=(tx-impulse*nx)*back;a.z+=(tz-impulse*nz)*back;
        b.x+=impulse*nx*back;b.z+=impulse*nz*back;
        events.push({type:'hit',from:a.n,n:b.n,t:Math.max(events.at(-1)?.t??0,t-back),v});
        if(measured)rememberBreak(events.at(-1),measured,i,j);
        if(j===sliding&&s.bankV===2&&back>0){
          for(const [axis,limit,u,w] of rails){
            if(slidingBank(j,b,t,back,axis,limit,u,w))break
          }
        }
      }
    }
    if(preview&&(changed[0]||cue.out||!moving))break;
    side*=.999;top*=.9978;
    if(traceAir&&airborneInFrame&&!frames.at(-1)[2]){
      const tick=step%6;
      if(tick){
        if(flight.h)(airPath??=new Float64Array(5))[tick-1]=flight.h;
        if(airPath)airPath.used=tick
      }else if(airPath){
        Object.defineProperty(frames.at(-1),'airPath',{value:airPath});
        airPath=null
      }
    }
    if(!(step%6)){record();airborneInFrame=false}
    if(!moving)break;
  }
  // A foul can end a shot before six ticks have elapsed. Hold the
  // exit height only after the last simulated tick of that interval.
  if(airPath){
    airPath.fill(flight.h,airPath.used);
    Object.defineProperty(frames.at(-1),'airPath',{value:airPath})
  }
  record();
  if(preview)return {frames,events};
  if(clusters?.size)settleBreak();
  return {frames,events,...resolve(s,balls.map(({n,x,z,out})=>({n,x,z,out:!!out})),events)};
}
export function ray(s,a,radius=R){
  const c=s.balls[s.cue||0],dx=Math.sin(a),dz=-Math.cos(a);
  // A ball may be on a cushion, including during a near-parallel shot.
  // Divide only along a real direction; an inward shot must use the far rail.
  const wall=(pos,dir,limit)=>Math.abs(dir)<1e-9?Infinity:Math.max(0,((dir>0?limit:-limit)-pos)/dir);
  let d=Math.min(wall(c.x,dx,25-radius),wall(c.z,dz,50-radius)),hit;
  for(const b of s.balls){
    if(b.out||b===c)continue;
    const x=b.x-c.x,z=b.z-c.z,u=x*dx+z*dz,h=4*radius*radius-(x*dz-z*dx)**2;
    if(u<=0||h<0)continue;
    const k=Math.max(0,u-Math.sqrt(h));
    if(k<d){d=k;hit=b;}
  }
  return {x:c.x+dx*d,z:c.z+dz*d,hit};
}
// Unfold the rails in reverse order. Scale distance beyond each cushion
// by the ratio between tangent and normal restitution.
const banks=[['x',25-R],['x',R-25],['z',50-R],['z',R-50]];
function kickRoute(s,ball,rails){
  const c=s.balls[0],target={x:ball.x,z:ball.z},ratio=.977/.82;
  for(let i=rails.length-1;i>=0;i--){
    const [axis,wall]=rails[i];
    target[axis]=wall+(wall-target[axis])*ratio;
  }
  const angle=Math.atan2(target.x-c.x,c.z-target.z);
  let current=c,travel=0;
  const trial={...s,balls:[c,...s.balls.slice(1)]};
  for(const [axis,wall] of rails){
    const q=ray(trial,Math.atan2(target.x-current.x,current.z-target.z));
    if(q.hit||Math.abs(q[axis]-wall)>.001)return;
    const across=Math.abs(axis==='x'?q.z:q.x);
    if(axis==='x'?across<3.6||across>46:across>21)return;
    const leg=len(q.x-current.x,q.z-current.z);
    if(leg<R)return;
    travel+=leg;
    trial.balls[0]=current=q;
    target[axis]=wall+(wall-target[axis])/ratio;
  }
  if(ray(trial,Math.atan2(ball.x-current.x,current.z-ball.z)).hit!==ball)return;
  travel+=len(current.x-ball.x,current.z-ball.z);
  if(travel>195)return;
  return {angle,power:Math.min(.98,.39+.003*travel+(rails.length-1)*.09),score:-rails.length-travel*.01,kick:true,rails:rails.length};
}
export function plan(s,level){
  // Search a short clear approach after a foul, never move the break ball.
  if(s.hand&&s.shots){
    const valid=targets(s),trial={...s,balls:[{...s.balls[0]},...s.balls.slice(1)]};
    let place,best=-Infinity;
    for(const b of trial.balls){
      if(b.out||!valid.includes(b.n))continue;
      for(const [x,z] of holes){
        const dist=len(b.x-x,b.z-z);
        if(!dist)continue;
        const dx=(b.x-x)/dist,dz=(b.z-z)/dist;
        const blocked=trial.balls.some(o=>{
          if(o.out||!o.n||o===b)return false;
          const along=(b.x-o.x)*dx+(b.z-o.z)*dz;
          return along>0&&along<dist&&Math.abs((b.x-o.x)*dz-(b.z-o.z)*dx)<D;
        });
        for(const run of [10,6,3]){
          const cx=b.x+dx*run,cz=b.z+dz*run;
          if(!legal(s,cx,cz))continue;
          Object.assign(trial.balls[0],{x:cx,z:cz});
          if(ray(trial,Math.atan2(-dx,dz)).hit!==b)continue;
          const score=(blocked?-150:0)-dist+run*.1;
          if(score>best){best=score;place={x:cx,z:cz}}
          break;
        }
      }
    }
    if(place){
      Object.assign(trial.balls[0],place);
      return {...plan({...trial,hand:false},level),place};
    }
  }
  const c=s.balls[0],valid=targets(s),options=[];
  if(!s.shots)return {angle:0,power:.97};
  for(const b of s.balls){
    if(b.out||!valid.includes(b.n))continue;
    const direct=Math.atan2(b.x-c.x,c.z-b.z);
    options.push({angle:direct,power:Math.max(.36,.28+len(b.x-c.x,b.z-c.z)*.0026),score:ray(s,direct).hit===b?0:-5});
    for(const [x,z] of holes){
      const travel=len(x-b.x,z-b.z),dx=(x-b.x)/travel,dz=(z-b.z)/travel;
      const gx=b.x-D*dx,gz=b.z-D*dz,run=len(gx-c.x,gz-c.z);
      const dot=((gx-c.x)*dx+(gz-c.z)*dz)/run,angle=Math.atan2(gx-c.x,c.z-gz);
      if(dot<.25||ray(s,angle).hit!==b)continue;
      const blocked=s.balls.some(o=>{
        if(o.out||!o.n||o===b)return false;
        const along=(o.x-b.x)*dx+(o.z-b.z)*dz;
        return along>0&&along<travel&&Math.abs((o.x-b.x)*dz-(o.z-b.z)*dx)<D;
      });
      if(!blocked)options.push({angle,power:Math.min(.89,.13+Math.sqrt(75*(run+travel/dot**2))/260+Math.max(0,run+travel-75)*.0017),score:4+dot-(travel+run)*.011});
    }
  }
  // When snookered, account for the different normal and tangent losses
  // at a cushion. Reject pocket mouths and obstructions on either leg.
  if(level>=2&&options.every(o=>o.score<0)){
    const objects=s.balls.filter(b=>!b.out&&valid.includes(b.n));
    for(const b of objects)for(const rail of banks){
      const route=kickRoute(s,b,[rail]);
      if(route)options.push(route);
    }
    if(level>=3&&!options.some(o=>o.kick)){
      for(const b of objects)for(const first of banks)for(const second of banks){
        if(first===second)continue;
        const route=kickRoute(s,b,[first,second]);
        if(route)options.push(route);
      }
    }
  }
  const best=options.sort((a,b)=>b.score-a.score)[0];
  const offset=(Math.random()-.5)*[.17,.085,.036,.014,.003][level];
  // Merely reaching the target can still foul if no ball gets to a rail
  // after impact. Spend at most three simulations on a blocked pro shot.
  if(level===4&&best.kick){
    const alternate=options.find(o=>o.kick&&o!==best);
    for(const choice of [best,{...best,power:Math.min(1,best.power+.16)},alternate]){
      if(!choice)continue;
      const angle=choice.angle+offset;
      const {next}=simulate(s,angle,choice.power,0,0,false);
      if(!next.hand&&next.winner!==1-s.turn)return {...choice,angle};
    }
  }
  best.angle+=offset;
  return best;
}


// Short direction hints only. Never extend through another ball or a rail.
export function tableStroke(power,side,top,lift){
 if(!lift)return null;
 const f=launch(Math.round(shotSpeed(power)*10)/10,lift,Math.round(side*100)/100,Math.round(top*100)/100);
 f.angle=lift;
 f.step=dt=>advance(f,dt,clothDeceleration);
 return f
}
export function guideSegments(s,a,[english,follow,lift=0]=[0,0],power=0){
 if(s.embedded&&!s.online&&s.preview&&lift){
  const origin=s.balls[s.cue||0],p=power||.65;
  const tape=s.preview(a,p,english,follow,origin.x,origin.z,tableStroke(p,english,follow,lift));
  if(tape){
   const j=3*(s.cue||0);
   const path=tape.frames.map(f=>({x:f[j]/10-25,z:f[j+1]/10-50,h:f.height||0}));
   const q=path.at(-1),event=tape.events.find(e=>e.t!=='land');
   if(event?.t==='hit')q.hit=s.balls[event.a===s.cue?event.b:event.a];
   return {path,q,short:!event,stop:event?null:q,kind:event?.t==='pocket'?'pot':event?.t}
  }
 }
 if(!s.embedded&&!s.online&&lift){
  const {frames,events}=simulate(s,a,power||.65,english,follow,true,lift,true);
  const path=frames.map(f=>({x:f[0],z:f[1],h:f.height||0}));
  const q=path.at(-1),event=events.find(e=>e.type!=='land');
  if(event?.type==='hit')q.hit=s.balls.find(b=>b.n===event.n);
  return {path,q,short:!event,stop:event?null:q,kind:event?.type}
 }
 const host=s.embedded,online=s.online,radius=host?1.1:R;
 const origin=s.balls[s.cue||0];
 const q=ray(s,a,radius),dx=Math.sin(a),dz=-Math.cos(a);
 // At rest show a medium-power reference. While pulling, use the selected
 // strength and integrate only the straight approach to the first contact.
 const strength=power||.65;
 let speed=online?(120+2980*strength)/10:shotSpeed(strength);
 // The embedded table sends integer speed in tenths of a table unit.
 if(host&&!online)speed=Math.round(40+800*strength+1400*strength*strength)/10;
 const distance=len(q.x-origin.x,q.z-origin.z),hz=host?600:360;
 if(english||follow||power){
  let travel=0,steps=0;
  while(travel<distance&&speed>0&&steps<hz*24){
   let drag;
   if(host){
    const k=Math.min(1,Math.max(0,(speed-15)/25)),loss=38*Math.min(1,.28+.72*speed/32)+.12*speed;
    drag=online?loss:4.9+(loss-4.9)*k*k*(3-2*k)
   }else drag=clothDeceleration(speed);
   speed-=drag/hz;travel+=Math.max(0,speed)/hz;steps++
  }
  if(power&&travel<distance)return {q,short:true,stop:{x:origin.x+dx*travel,z:origin.z+dz*travel}};
  const elapsed=Math.max(0,steps-1);
  english*=Math.pow(host?1-.25/hz:.999,elapsed);
  follow*=Math.pow(host?1-.9/hz:.9978,elapsed)
 }
 function segment(start,x,z,length,skip){
  const speed=len(x,z);
  if(speed<.09)return;
  x/=speed;z/=speed;
  let d=length*Math.min(1,speed);
  if(Math.abs(x)>1e-9)d=Math.min(d,(Math.sign(x)*(25-radius)-start.x)/x);
  if(Math.abs(z)>1e-9)d=Math.min(d,(Math.sign(z)*(50-radius)-start.z)/z);
  for(const b of s.balls){
   if(b.out||b===s.balls[s.cue||0]||b===skip)continue;
   const u=b.x-start.x,v=b.z-start.z,along=x*u+z*v,h=4*radius*radius-(u*z-v*x)**2;
   if(along>0&&h>0)d=Math.min(d,along-Math.sqrt(h))
  }
  if(d>.15)return [start.x,start.z,start.x+x*d,start.z+z*d]
 }
 if(q.hit){
  const b=q.hit,nx=(b.x-q.x)/(2*radius),nz=(b.z-q.z)/(2*radius),dot=nx*dx+nz*dz;
  const fraction=dot*((host ? .98 : .982)-(online?0:follow*.59));
  const tangent=online?1+follow*.78:1;
  return {q,object:segment(b,nx,nz,7,b),cue:segment(q,dx*tangent-fraction*nx,dz*tangent-fraction*nz,8,b)}
 }
 // Round jaws and pocket mouths do not behave like a flat cushion.
 const vertical=Math.abs(q.x)>=25-radius-1e-6;
 const side=vertical?Math.sign(q.x):Math.sign(q.z);
 if(!s.carom&&(vertical?Math.abs(q.z)<3||Math.abs(q.z)>47:Math.abs(q.x)>22))return {q};
 const restitution=host ? .8 : .82,tangent=host ? .97 : .977,spin=english*(host ? .32*.97 : .28)*side;
 const vx=vertical?-restitution*dx:tangent*dx+spin*Math.abs(dz);
 const vz=vertical?tangent*dz-spin*Math.abs(dx):-restitution*dz;
 return {q,cue:segment(q,vx,vz,9)}
}
