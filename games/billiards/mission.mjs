// Standalone one-shot challenges. No rewards or network state.
export const missionStages=[
 {title:'스트레이트',hint:'1번 공을 금색 포켓에 넣으세요.',cue:[-4,0],ball:[14,0],pocket:[25.6,0]},
 {title:'코너 샷',hint:'1번 공을 금색 코너에 넣으세요.',cue:[2,8],ball:[15,-28],pocket:[25,-50]},
 {title:'컷 샷',hint:'1번 공의 옆면을 쳐 금색 포켓으로 보내세요.',cue:[-12,3],ball:[5,-10],pocket:[25.6,0]},
 {title:'롱 샷',hint:'먼 거리에서 금색 포켓에 넣으세요.',cue:[0,43],ball:[11,-29],pocket:[25,-50]},
 {title:'뱅크 샷',hint:'1번 공을 쿠션에 맞혀 금색 포켓에 넣으세요.',cue:[2,-34],ball:[-13,-25],pocket:[25.6,0],bank:true},
 {title:'끌어치기',hint:'아래 당점으로 1번을 넣고 흰 공을 푸른 원 안에 세우세요.',cue:[-4,0],ball:[14,0],pocket:[25.6,0],zone:[5.8,0,2.6]},
 {title:'밀어치기',hint:'위 당점으로 1번을 넣고 흰 공을 푸른 원 안에 세우세요.',cue:[-4,0],ball:[14,0],pocket:[25.6,0],zone:[19,0,2.6]},
 {title:'콤비네이션',hint:'1번 공으로 2번 공을 쳐서 금색 포켓에 넣으세요.',cue:[-17,0],ball:[-3,0],second:[14,0],pocket:[25.6,0]},
 {title:'쿠션 먼저',hint:'흰 공을 아래쪽 짧은 쿠션에 먼저 맞혀 1번을 넣으세요.',cue:[2.4,18.88],ball:[19,-20],pocket:[25,-50],kick:true},
 {title:'코너 콤비',hint:'1번 공으로 2번 공을 쳐서 금색 코너에 넣으세요.',cue:[-1,-11],ball:[10,-20],second:[15,-30],pocket:[25,-50]}
];
export function missionRack(i){
 const stage=missionStages[i];
 return {rule:9,turn:0,team:[0,0],shots:1,hand:false,winner:null,missionPocket:stage.pocket,missionZone:stage.zone,
  balls:[{n:0,x:stage.cue[0],z:stage.cue[1]},{n:1,x:stage.ball[0],z:stage.ball[1]},...(stage.second?[{n:2,x:stage.second[0],z:stage.second[1]}]:[])]};
}
export function missionCleared(shot,i){
 const stage=missionStages[i],events=shot.events,target=stage.second?2:1;
 const contact=events.findIndex(e=>e.type==='hit');
 const pot=events.findIndex(e=>e.type==='pot'&&e.n===target);
 if(contact<0||events[contact].n!==1||pot<=contact||events.some(e=>e.type==='pot'&&!e.n))return false;
 if(stage.kick&&!events.slice(0,contact).some(e=>e.type==='rail'&&e.n===0))return false;
 if(stage.bank&&!events.slice(contact+1,pot).some(e=>e.type==='rail'&&e.n===1))return false;
 if(stage.second&&!events.slice(contact+1,pot).some(e=>e.type==='hit'&&e.from===1&&e.n===2))return false;
 const cue=shot.next.balls[0];
 if(stage.zone&&Math.hypot(cue.x-stage.zone[0],cue.z-stage.zone[1])>stage.zone[2])return false;
 const ball=shot.next.balls.find(b=>b.n===target),[x,z]=stage.pocket;
 return !!ball?.out&&Math.hypot(ball.x-x,ball.z-z)<3.4;
}

// Each demonstration goes through the same solver as the player's shot.
export const examples=[
 [Math.PI/2,25],[.341566808,35],[.8221411513490535,45],[.138234466,55],
 [-2.13621956,65],[Math.PI/2,25,-1],[Math.PI/2,25,1],[Math.PI/2,42],
 [2.99464696,75],[.95957,50]
];
