// Replay data comes only from a completed, legal move. Keep a few useful moments
// rather than placing an ever-growing copy of the whole match in room snapshots.
export const MAX_ROUND_HIGHLIGHTS=3;
const FINISH=29;
const position=trail=>trail.length?trail[trail.length-1]:-1;
const goals=pieces=>pieces.filter(trail=>position(trail)===FINISH).length;

function copyMove(move){
  return move?{...move,indices:[...move.indices],frames:[...move.frames]}:null;
}
function snapshot(state){
  const keys=['roundId','mode','boardTheme','teamMode','matchFormat','zodiacOffset','team','turnSeat','turn',
    'phase','revision','steps','throwSeed','winner','note','passedBackdo','chosenJar','firstSide','firstSeat'];
  const result=Object.fromEntries(keys.filter(key=>state[key]!==undefined).map(key=>[key,state[key]]));
  result.pawns=state.pawns.map(side=>side.map(trail=>[...trail]));
  for(const key of ['teamAnimals','playerAnimals','computerTeams','seatSides','pieceCounts','pendingRolls']){
    if(Array.isArray(state[key]))result[key]=[...state[key]];
  }
  for(const key of ['eventTiles','islandTiles'])if(state[key])result[key]={...state[key]};
  result.sticks=state.sticks?[...state.sticks]:null;
  result.lastMove=copyMove(state.lastMove);
  if(state.series)result.series={...state.series,scores:[...state.series.scores],
    completedRounds:state.series.completedRounds.map(round=>({...round}))};
  return result;
}

export function rememberMove(before,after,seat){
  const move=after.lastMove;
  if(!move||after.revision===before.revision||before.roundId!==after.roundId)return before.highlights??[];
  const prior=(before.highlights??[]).filter(item=>item.roundId===after.roundId);
  const id=after.roundId+':'+after.revision;
  if(prior.some(item=>item.id===id))return prior;
  const team=move.team,finished=goals(after.pawns[team])-goals(before.pawns[team]);
  const otherGoals=before.pawns.filter((_,side)=>side!==team).map(goals);
  const comeback=finished>0&&goals(before.pawns[team])<Math.max(...otherGoals)&&
    goals(after.pawns[team])>Math.max(...otherGoals);
  const captured=move.captured??0,won=after.phase==='won'&&after.winner===team;
  const priority=(won?1000:0)+(comeback?300:0)+finished*150+captured*90;
  // One ordinary move is a fallback when no capture or goal has happened yet.
  if(!priority&&prior.some(item=>item.priority>0))return prior;
  const candidates=priority?prior.filter(item=>item.priority>0):[];
  if(candidates.length>=MAX_ROUND_HIGHLIGHTS&&candidates.every(item=>item.priority>priority))return prior;
  const kind=comeback?'comeback':won||finished?'finish':captured?'capture':'move';
  const title=comeback?'골인 수를 뒤집은 역전':won?'승리를 만든 마지막 골인':
    captured?'한 번에 '+captured+'마리 잡기':finished?finished+'마리 함께 골인':'다시 보는 마지막 한 수';
  const item={id,roundId:after.roundId,revision:after.revision,turn:before.turn,team,seat,kind,title,
    captured,finished,won,comeback,priority,before:snapshot(before),after:snapshot(after)};
  return [...candidates,item].sort((a,b)=>b.priority-a.priority||b.revision-a.revision)
    .slice(0,MAX_ROUND_HIGHLIGHTS).sort((a,b)=>a.revision-b.revision);
}

function replay(item){
  const before=snapshot(item.before),after=snapshot(item.after);
  return {...item,before,after,frames:[before,after]};
}
export function roundHighlights(state){
  return (state?.highlights??[]).filter(item=>item.roundId===state.roundId).map(replay);
}
export function highlightReplay(state,id){
  const items=state?.highlights??[];
  const item=id==null?[...items].sort((a,b)=>b.priority-a.priority||b.revision-a.revision)[0]:
    items.find(item=>item.id===id);
  return item?.roundId===state?.roundId?replay(item):null;
}
