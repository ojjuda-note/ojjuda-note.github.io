// Standalone one-shot challenges. No rewards or network state.
export const missionStages=[
 {title:'스트레이트',hint:'1번 공을 금색 포켓에 넣으세요.',cue:[-4,0],ball:[14,0],pocket:[25.6,0]},
 {title:'코너 샷',hint:'1번 공을 금색 코너에 넣으세요.',cue:[2,8],ball:[15,-28],pocket:[25,-50]},
 {title:'컷 샷',hint:'1번 공의 옆면을 쳐 금색 포켓으로 보내세요.',cue:[-12,3],ball:[5,-10],pocket:[25.6,0]},
 {title:'롱 샷',hint:'먼 거리에서 금색 포켓에 넣으세요.',cue:[0,43],ball:[11,-29],pocket:[25,-50]},
 {title:'뱅크 샷',hint:'1번 공을 쿠션에 맞혀 금색 포켓에 넣으세요.',cue:[2,-34],ball:[-13,-25],pocket:[25.6,0],bank:true}
];
export function missionRack(i){
 const stage=missionStages[i];
 return {rule:9,turn:0,team:[0,0],shots:1,hand:false,winner:null,missionPocket:stage.pocket,
  balls:[{n:0,x:stage.cue[0],z:stage.cue[1]},{n:1,x:stage.ball[0],z:stage.ball[1]}]};
}
export function missionCleared(shot,i){
 const events=shot.events,first=events.find(e=>e.type==='hit'),pot=events.findIndex(e=>e.type==='pot'&&e.n===1);
 const ball=shot.next.balls.find(b=>b.n===1),[x,z]=missionStages[i].pocket;
 return ball?.out&&Math.hypot(ball.x-x,ball.z-z)<3.4&&first?.n===1&&pot>=0&&!events.some(e=>e.type==='pot'&&e.n===0)&&
  (!missionStages[i].bank||events.slice(0,pot).some(e=>e.type==='rail'&&e.n===1));
}
