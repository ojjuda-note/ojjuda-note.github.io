import { analyzeJanggiMasterMove, JANGGI_LEVELS } from './master-ai.mjs?v=20261129-pro-hint-light1';
import { searchRules as rules } from './search-rules.mjs?v=20261128-janggi-one-side1';

const hintLevel='grandmaster';

export function recommendMoves(state) {
 const result=analyzeJanggiMasterMove(state,rules,{level:hintLevel,rankHints:true});
 if(result.recommendations.length || !result.move)return result.recommendations;
 if(result.move.pass)return [result.move];
 throw new Error('그랜드마스터 추천수를 계산하지 못했어요.');
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
 self.onmessage = ({data}) => self.postMessage(recommendMoves(data));
}

export async function readHints(state,think,isCurrent) {
 // Share the warm grandmaster engine with the opponent across alternating turns.
 if(think){
  try {return await think(state,hintLevel,true);}
  catch(error){if(isCurrent && !isCurrent())throw error;}
 }
 // If that worker fails, retry with the same level on the independent search.

 return new Promise((resolve,reject) => {
  let worker, timer;
  const stop = () => {clearTimeout(timer);worker?.terminate();};
  const local = () => {
   stop();
   if(isCurrent && !isCurrent()){reject(new Error('차례가 바뀌었어요.'));return;}
   try {resolve(recommendMoves(state));} catch(error) {reject(error);}
  };
  try {
   worker = new Worker(import.meta.url, {type:'module'});
   worker.onmessage = ({data}) => {stop();resolve(data);};
   worker.onerror = local;
   timer = setTimeout(local, JANGGI_LEVELS[hintLevel].budgetMs+2500);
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
 return '<div class="jg-hints" role="group" aria-label="이번 차례 그랜드마스터 추천수"><strong>추천수</strong>'+moves.map((m,i)=>{
  const piece=state.b[m.f];
  const name=m.pass?'한 수 쉬기':(names[piece]||names[piece.toUpperCase()]);
  const title=(i+1)+'순위 · '+name+(m.hintRisk?' · 위험':'');
  const detail=m.pass?title:title+' '+square(m.f)+'에서 '+square(m.t);
  return '<button type="button" class="btn sm" data-act="bd-hint-pick" data-i="'+i+'" aria-label="'+detail+'" aria-pressed="'+(i===hints.index)+'">'+title+'</button>';
 }).join('')+'</div>';
}

export function hintLights(hints,state,coordinates) {
 const moves=hints.position===state && hints.moves;
 if(!moves?.length)return '';
 const cells=new Map(), selected=hints.index+1;
 function mark(square,role,rank) {
  if(!cells.has(square))cells.set(square,{square,role,ranks:[]});
  cells.get(square).ranks.push(rank);
 }
 moves.forEach((move,index)=>{
  if(move.pass)return;
  mark(move.f,'source',index+1);
  mark(move.t,'target',index+1);
 });
 if(!cells.size)return '';

 const glows=[],labels=[];
 for(const {square,role,ranks} of cells.values()){
  const [x,y]=coordinates(square),active=ranks.includes(selected),source=role==='source';
  const transform=`translate(${x} ${y})`;
  const color=source?'#155e75':'#754600';
  const light=source?'#c9faff':'#fff9cf';
  const center=source||state.b[square]?'':'<circle r="4" fill="#fff9d4"/>';
  glows.push(`<g class="jg-hint-${role}" transform="${transform}" data-square="${square}" data-active="${active}">
   <circle class="${active&&!source?'jg-hint-halo':''}" r="${active?24:21}" fill="url(#jg-hint-${role})" opacity="${active?1:.72}"/>
   <circle r="16.5" fill="none" stroke="${color}" stroke-width="1.7"/><circle r="18.5" fill="none" stroke="${light}" stroke-width="${active?2.6:1.4}"/>${center}</g>`);
  // Number badges sit inside the board edges and leave the piece glyph free.
  // A shared origin or destination carries every applicable rank on one ring.
  const labelY=source?-13:13;
  const middle=(source?-1:1)*Math.min(11,16-(ranks.length-1)*6);
  ranks.forEach((rank,index)=>{
   const cx=middle+(index-(ranks.length-1)/2)*12;
   labels.push(`<g class="jg-hint-rank" data-square="${square}" data-rank="${rank}" transform="translate(${x+cx} ${y+labelY})">
    <circle r="${rank===selected?7.1:6.4}" fill="${color}" stroke="${light}" stroke-width="${rank===selected?1.8:1}"/>
    <text y=".34em" text-anchor="middle" fill="white" stroke="none" font-family="system-ui,sans-serif" font-size="10" font-weight="750">${rank}</text></g>`);
  });
 }
 return `<g pointer-events="none" aria-hidden="true">
  <defs>
   <radialGradient id="jg-hint-source"><stop offset=".55" stop-color="#58e7ff" stop-opacity="0"/><stop offset=".76" stop-color="#6aefff" stop-opacity=".95"/><stop offset="1" stop-color="#159bc4" stop-opacity="0"/></radialGradient>
   <radialGradient id="jg-hint-target"><stop offset=".43" stop-color="#fff8bc" stop-opacity="0"/><stop offset=".66" stop-color="#fffbdc"/><stop offset=".83" stop-color="#ffd14a" stop-opacity=".9"/><stop offset="1" stop-color="#ffb000" stop-opacity="0"/></radialGradient>
  </defs>
  ${glows.join('')}${labels.join('')}</g>`;
}
