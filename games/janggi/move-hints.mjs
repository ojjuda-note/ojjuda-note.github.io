import { analyzeJanggiMasterMove, JANGGI_LEVELS } from './master-ai.mjs?v=20261129-pro-hint-light1';
import { searchRules as rules } from './search-rules.mjs?v=20261128-janggi-one-side1';

export function recommendMoves(state) {
 const result=analyzeJanggiMasterMove(state,rules,{level:'pro',rankHints:true});
 if(result.recommendations.length || !result.move)return result.recommendations;
 if(result.move.pass)return [result.move];
 throw new Error('프로 추천수를 계산하지 못했어요.');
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
   timer = setTimeout(local, JANGGI_LEVELS.pro.budgetMs+2500);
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
 return '<div class="jg-hints" role="group" aria-label="이번 차례 프로 추천수"><strong>프로 추천수</strong>'+moves.map((m,i)=>{
  const piece=state.b[m.f];
  const name=m.pass?'한 수 쉬기':(names[piece]||names[piece.toUpperCase()]);
  const title=(i+1)+'순위 · '+name+(m.hintRisk?' · 위험':'');
  const detail=m.pass?title:title+' '+square(m.f)+'에서 '+square(m.t);
  return '<button type="button" class="btn sm" data-act="bd-hint-pick" data-i="'+i+'" aria-label="'+detail+'" aria-pressed="'+(i===hints.index)+'">'+title+'</button>';
 }).join('')+'</div>';
}

export function hintLights(hints,state,coordinates) {
 const move=hints.position===state && hints.moves?.[hints.index];
 if(!move||move.pass)return '';
 const [x,y]=coordinates(move.f),[tx,ty]=coordinates(move.t);
 const center=state.b[move.t]?'':'<circle r="4" fill="#fff9d4"/>';
 return `<g pointer-events="none" aria-hidden="true">
  <defs>
   <radialGradient id="jg-hint-source"><stop offset=".55" stop-color="#58e7ff" stop-opacity="0"/><stop offset=".76" stop-color="#6aefff" stop-opacity=".95"/><stop offset="1" stop-color="#159bc4" stop-opacity="0"/></radialGradient>
   <radialGradient id="jg-hint-target"><stop offset=".43" stop-color="#fff8bc" stop-opacity="0"/><stop offset=".66" stop-color="#fffbdc"/><stop offset=".83" stop-color="#ffd14a" stop-opacity=".9"/><stop offset="1" stop-color="#ffb000" stop-opacity="0"/></radialGradient>
  </defs>
  <g class="jg-hint-source" transform="translate(${x} ${y})">
   <circle r="22" fill="url(#jg-hint-source)"/><circle r="16.5" fill="none" stroke="#14768b" stroke-width="1.7"/><circle r="18.5" fill="none" stroke="#c9faff" stroke-width="1.5"/>
  </g>
  <g class="jg-hint-target" transform="translate(${tx} ${ty})">
   <circle class="jg-hint-halo" r="24" fill="url(#jg-hint-target)"/><circle r="16" fill="none" stroke="#835110" stroke-width="1.8"/><circle r="18" fill="none" stroke="#fff9cf" stroke-width="2.5"/>${center}
  </g></g>`;
}
