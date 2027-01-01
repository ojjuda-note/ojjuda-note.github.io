// Only evaluate the move in the finished score sheet. Keep the lesson
// independent of move selection, the player's grade and the live AI worker.
import {searchRules as rules} from './search-rules.mjs?v=20270101-jg26';
import {pieceTargets} from './worker-rules.mjs?v=20261128-janggi-one-side1';

// Examine the actual checkers and each adjacent palace intersection on a
// copy with the king moved. Counting attacks on the old board would miss
// opened files, captured pieces, blocked horse legs and cannon screens.
const pieces={R:'차',C:'포',H:'마',E:'상',K:'궁',A:'사',P:'졸',p:'병'};
const name=p=>pieces[p]||pieces[p.toUpperCase()];
const particle=(p,open,closed)=>name(p)+(/[졸병궁상]/.test(name(p))?closed:open);
const subject=p=>particle(p,'가','이');
const object=p=>particle(p,'를','을');

function mateReason(state,move,next){
 const side=state.t==='c'?'초':'한',b=next.b;
 const king=b.indexOf(next.t==='c'?'K':'k');
 const attacks=(board,to)=>board.flatMap((p,i)=>p&&
  (p===p.toUpperCase())===(state.t==='c')&&pieceTargets(board,i).includes(to)?[i]:[]);
 const checks=attacks(b,king);
 if(!checks.length)return '어느 말로도 궁을 지킬 수 없어 외통이에요.';
 const from=checks[0],stone=b[from],victim=state.b[move.t];
 const hit=from===move.t&&victim?object(victim)+' 잡고 ':'';
 const lead=checks.length>1?side+'의 말 '+(checks.length===2?'둘이':'여럿이')+' 동시에 장군을 걸었어요.':
  (from===move.t?'':'이 수로 ')+side+'의 '+subject(stone)+' '+hit+'장군을 걸었어요.';
 const paths=pieceTargets(b,king).map(to=>{
  const board=b.slice();
  board[to]=board[king];board[king]='';
  return {to,covered:attacks(board,to)};
 });
 if(!paths.length)return lead+' 궁이 아군에 둘러싸였고 다른 말로도 막지 못해 외통이에요.';
 if(paths.some(p=>!p.covered.length))return lead+' 반복수 제한까지 적용하면 장군을 풀 수 없어 외통이에요.';
 const support=paths.find(p=>p.to===from)?.covered[0];
 if(checks.length===1&&support!==undefined){
  const guard=subject(b[support]);
  const rest=paths.filter(p=>p.to!==from);
  if(!rest.length)return lead+' 궁이 갈 수 있는 한 칸마저 '+guard+' 지켜서 외통이에요.';
  if(rest.every(p=>p.covered.includes(from))){
   if(b[support]===stone)return lead+' 다른 '+guard+' 이 자리를 지켜서 궁이 잡을 수도, 피할 수도 없는 외통이에요.';
   return lead+' '+guard+' '+object(stone)+' 지키고, '+subject(stone)+' 나머지 퇴로를 막아 외통이에요.';
  }
 }
 const coverers=new Set(paths.flatMap(p=>p.covered));
 const names=[...new Set([...coverers].map(i=>name(b[i])))];
 const detail=names.length<=3?names.join('·')+'의 공격 범위':'공격 범위';
 const squares=['','한','두','세','네','다섯','여섯','일곱','여덟'][paths.length];
 return lead+' 궁이 옮겨 갈 '+squares+' 칸'+(paths.length===1?'마저 ':' 모두 ')+detail+' 안이라 외통이에요.';
}

export function describePly(state,move){
 return reviewPly(state,move).estimate;
}

export function reviewPly(state,move){
 const status=rules.status(state);
 if(status.over||!move)throw Error('이미 끝난 국면입니다.');
 const actual=move.pass===1&&!status.check?{pass:1}:
  status.moves.find(m=>m.f===move.f&&m.t===move.t);
 if(!actual)throw Error('잘못된 기보입니다.');
 const next=rules.apply(state,actual);
 const result=rules.status(next);
 if(result.reason==='checkmate')return {estimate:'대국 종료 · 외통',why:mateReason(state,actual,next)};
 return {estimate:result.over?'대국 종료':comparison(state,next)};
}

function comparison(state,next){
 // The sign is relative to the side to move. 100 units equal the material
 // value of one game point. This is a static estimate, never a win probability.
 const estimate=position=>position.t==='c'?rules.evaluate(position):-rules.evaluate(position);
 const label=n=>Math.abs(n)<50?'팽팽':(n>0?'초':'한')+(Math.abs(n)>=300?' 우세':' 약우세');
 const before=label(estimate(state)),after=label(estimate(next));
 if(before!==after)return 'AI 형세 추정 · '+before+' → '+after;
 if(after==='팽팽')return 'AI 형세 추정 · 여전히 팽팽해요';
 return 'AI 형세 추정 · '+(after[0]==='초'?'초가 ':'한이 ')+(after.includes('약')?'조금 ':'')+'앞서요';
}
