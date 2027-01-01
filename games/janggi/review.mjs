// Only evaluate the move in the finished score sheet. Keep the lesson
// independent of move selection, the player's grade and the live AI worker.
import {searchRules as rules} from './search-rules.mjs?v=20270101-jg26';

export function describePly(state,move){
 const status=rules.status(state);
 if(status.over||!move)throw Error('이미 끝난 국면입니다.');
 const actual=move.pass===1&&!status.check?{pass:1}:
  status.moves.find(m=>m.f===move.f&&m.t===move.t);
 if(!actual)throw Error('잘못된 기보입니다.');
 const next=rules.apply(state,actual);
 if(rules.status(next).over)return '대국 종료';
 // The sign is relative to the side to move. 100 units equal the material
 // value of one game point. This is a static estimate, never a win probability.
 const estimate=position=>position.t==='c'?rules.evaluate(position):-rules.evaluate(position);
 const label=n=>Math.abs(n)<50?'팽팽':(n>0?'초':'한')+(Math.abs(n)>=300?' 우세':' 약우세');
 const before=label(estimate(state)),after=label(estimate(next));
 if(before!==after)return 'AI 형세 추정 · '+before+' → '+after;
 if(after==='팽팽')return 'AI 형세 추정 · 여전히 팽팽해요';
 return 'AI 형세 추정 · '+(after[0]==='초'?'초가 ':'한이 ')+(after.includes('약')?'조금 ':'')+'앞서요';
}
