// Compare the opponent's best reply to each legal move using the live Janggi rules.
import { searchRules as rules } from './search-rules.mjs?v=20261128-janggi-one-side1';

function terminalScore(state, ply) {
 if (!rules.pointsDue(state) && !rules.isDraw(state) && !rules.isCheck(state)) return null;
 const result = rules.status(state);
 if (!result.over) return null;
 if (result.result === 'draw') return 0;
 return (result.result === state.t ? 1 : -1) * (100000 - ply);
}

function candidates(state, moves) {
 if (rules.isCheck(state)) return moves;
 if (!moves.length || rules.pointsDue(rules.apply(state, {pass:1}))) return [...moves, {pass:1}];
 return moves;
}

export function recommendMoves(state) {
 if (terminalScore(state, 0) !== null) return [];
 const scored = candidates(state, rules.moves(state)).map(move => {
  const next = rules.apply(state, move);
  const terminal = terminalScore(next, 1);
  const position = -rules.evaluate(next);
  if (terminal !== null) return {move, score:-terminal, position};
  let score = Infinity;
  for (const reply of candidates(next, rules.moves(next))) {
   const after = rules.apply(next, reply);
   score = Math.min(score, terminalScore(after, 2) ?? rules.evaluate(after));
  }
  return {move, score, position};
 });
 return scored.sort((a,b) => b.score-a.score || b.position-a.position).slice(0,3).map(item=>item.move);
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
 self.onmessage = ({data}) => self.postMessage(recommendMoves(data));
}

export function readHints(state) {
 return new Promise((resolve,reject) => {
  let worker, timer;
  const stop = () => {clearTimeout(timer);worker?.terminate();};
  const local = () => {
   stop();
   try {resolve(recommendMoves(state));} catch(error) {reject(error);}
  };
  try {
   worker = new Worker(import.meta.url, {type:'module'});
   worker.onmessage = ({data}) => {stop();resolve(data);};
   worker.onerror = local;
   timer = setTimeout(local, 3500);
   worker.postMessage(state);
  } catch {local();}
 });
}

const names = {R:'차', C:'포', H:'마', E:'상', A:'사', K:'궁', P:'졸', p:'병'};
const square = i => (i%9+1)+','+(Math.floor(i/9)+1);

export function hintPanel(hints,state) {
 const moves=hints.position===state ? hints.moves : null;
 if(hints.failed&&hints.position===state)return '<button type="button" class="btn sm" data-act="bd-hint-retry">추천수 다시 보기</button>';
 if(!moves)return '<div class="jg-hints" role="status">추천수를 살펴보는 중…</div>';
 return '<div class="jg-hints" role="group" aria-label="이번 차례 추천수"><strong>추천수</strong>'+moves.map((m,i)=>{
  const piece=state.b[m.f];
  const label=m.pass?'한 수 쉬기':(names[piece]||names[piece.toUpperCase()])+' '+square(m.f)+' → '+square(m.t);
  return '<button type="button" class="btn sm" data-act="bd-hint-pick" data-i="'+i+'" aria-pressed="'+(i===hints.index)+'">'+(i+1)+'. '+label+'</button>';
 }).join('')+'</div>';
}

export function hintArrow(hints,state,coordinates) {
 const m=hints.position===state && hints.moves?.[hints.index];
 if(!m||m.pass)return '';
 const [x,y]=coordinates(m.f),[tx,ty]=coordinates(m.t);
 const angle=Math.atan2(ty-y,tx-x)*180/Math.PI;
 const length=Math.hypot(tx-x,ty-y)-9;
 return `<g pointer-events="none" aria-hidden="true" transform="translate(${x} ${y}) rotate(${angle})" fill="none" stroke-linejoin="round">
  <circle r="16" stroke="#125138" stroke-width="2.5"/>
  <path d="M13 0 H${length} m-6 -4 6 4 -6 4" stroke="#fff" stroke-width="5.5"/>
  <path d="M13 0 H${length} m-6 -4 6 4 -6 4" stroke="#125138" stroke-width="2.7"/></g>`;
}
