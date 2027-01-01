// All six levels share one search. It normally runs in a module Worker, so
// longer searches cannot freeze the board or its close/undo controls.
import {pickByGrade} from './training.mjs?v=20270102-jg28';
import { openingCounts } from './opening-book.mjs?v=20261115-janggi-book1';

import { JG_PLY_LIMIT } from './worker-rules.mjs?v=20261128-janggi-one-side1';

const VALUES = Object.freeze({ R: 1300, C: 700, H: 500, E: 300, A: 300, P: 200, K: 0 });

const MATE = 100000;
const TIMEOUT = Symbol('janggi-master-timeout');

import {JANGGI_LEVELS} from './strength.mjs?v=20270102-jg28';
export {JANGGI_LEVELS};

const sameMove = (a, b) => !!a && !!b && a.f === b.f && a.t === b.t;
const moveId = move => move.pass ? 8100 : move.f * 90 + move.t;
const pieceValue = piece => VALUES[piece?.toUpperCase()] || 0;

// Repetition, bikjang and two-shuttle history affect the legal continuations.
// Their state must be included in the transposition-table key.
function positionKey(state) {
 const shuttle = state.shuttle || {};
 const shuttleString = side => {
  const last = shuttle[side];
  return last ? `${last.f},${last.t},${last.run}` : '-';
 };
 return `${state.t}|${state.b.map(piece => piece || '.').join('')}|${state.passes || 0}|${state.n}|${shuttleString('c')}|${shuttleString('h')}|${state.bikjangKeys ? JSON.stringify(state.bikjangKeys) : ''}`;
}

// A strategic preference at the root, never a move filter. Undo restores this
// short, same-turn history along with the board. Only a quiet move changing
// exactly two intersections can return the position to an earlier board.
export function repetitionCosts(state,recent,rules){
 const cost=new Map();
 const last=state.shuttle?.[state.t],b=state.b;
 if(!last||state.n>=JG_PLY_LIMIT-1||state.passes||rules.isCheck(state))return cost;
 if(last.run>=2&&!b[last.f]&&b[last.t])cost.set(last.t*90+last.f,26);
 if(!Array.isArray(recent))return cost;
 for(const board of recent.slice(-12)){
  if(typeof board!=='string'||board.length!==90)continue;
  let f=-1,t=-1,valid=true;
  for(let i=0;i<90;i++){
   const a=b[i]||'.',prior=board[i];
   if(a===prior)continue;
   if(prior==='.'&&f<0)f=i;
   else if(a==='.'&&t<0)t=i;
   else{valid=false;break}
  }
  if(!valid||f<0||t<0||b[f]!==board[t])continue;
  const id=f*90+t;
  cost.set(id,Math.min(112,(cost.get(id)||0)+67));
 }
 return cost;
}

// The final grade verifies forcing replies under the local rules before
// sending the root to the neural engine. A move is unsafe only if the
// opponent can end the game with a win on the very next ply. A draw and a
// forced loss are different. Never filter the sole evasion from the root.
export function inspectTactics(state,rules){
 let nodes=0;
 const moves=rules.moves(state),safe=[];
 const terminal=node=>{
  nodes++;
  if(rules.pointsDue(node))return rules.status(node).result;
  if(rules.isCheck(node)&&!rules.moves(node).length)return node.t==='c'?'h':'c';
  if(rules.isDraw(node))return 'draw';
  return null;
 };
 function outcome(move){
  const next=rules.apply(state,move);
  const result=terminal(next);
  if(result!==null)return result;
  // A reply by passing can close a points game, but cannot give mate.
  if((next.passes||next.n===JG_PLY_LIMIT-1)&&!rules.isCheck(next)){
   if(terminal(rules.apply(next,{pass:1}))===next.t)return next.t;
  }
  for(const reply of rules.moves(next)){
   if(terminal(rules.apply(next,reply))===next.t)return next.t;
  }
  return null;
 }
 for(const move of moves){
  const result=outcome(move);
  if(result===state.t)return {forced:move,nodes,depth:1};
  if(result===null||result==='draw')safe.push(move);
 }
 const checked=rules.isCheck(state);
 if(!checked&&(!safe.length||state.passes||state.n===JG_PLY_LIMIT-1)){
  const pass={pass:1},result=outcome(pass);
  if(result===state.t||(!safe.length&&(result===null||result==='draw')))
   return {forced:pass,nodes,depth:result===state.t?1:2};
 }
 if(checked&&moves.length===1)return {forced:moves[0],nodes,depth:1};
 return {legal:safe.length?safe:moves,nodes};
}

export function analyzeJanggiMasterMove(state, rules, options = {}) {
 const config = options.profile || JANGGI_LEVELS[options.level] || JANGGI_LEVELS.master;
 const budgetMs = Math.max(60, Math.min(9000, Number(options.budgetMs) || config.budgetMs));
 const maxDepth = Math.max(1, Math.min(12, Number(options.maxDepth) || config.maxDepth));
 const { moves, apply, evaluate, isCheck, isDraw, status } = rules;
 const started = Date.now(), deadline = started + budgetMs;
 const table = new Map(), history = new Int32Array(90 * 90 + 1);
 const killers = Array.from({ length: 24 }, () => []);
 let nodes = 0, depthReached = 0;
 const report = move => ({
  move, depth: depthReached, nodes, elapsedMs: Date.now() - started
 });

 if (terminal(state,0)!==null) return report(null);
 const legal = options.rootMoves || moves(state);
 if (!legal.length) return report(isCheck(state) ? null : { pass: 1 });

 function checkTime() {
  if (nodes >= config.nodes || ((nodes & 63) === 0 && Date.now() >= deadline)) throw TIMEOUT;
  nodes++;
 }

 function terminal(node, ply) {
  const pointsDue=rules.pointsDue ? rules.pointsDue(node) : node.n>=JG_PLY_LIMIT || node.passes>=2;
  if (!pointsDue) return isDraw(node) ? 0 : null;
  const result = status(node);
  if (!result.over) return null;
  return result.result === 'draw' ? 0 : result.result === node.t ? MATE - ply : -MATE + ply;
 }

 // Passing is a real choice even when other moves are available. Consider
 // voluntary passes only when they settle the game immediately.
 function passScore(node, ply) {
  if ((node.passes!==1 && node.n!==JG_PLY_LIMIT-1) || isCheck(node)) return null;
  const score=terminal(apply(node,{pass:1}),ply+1);
  return score===null?null:-score;
 }

 function ordered(node, list, pv, ply) {
  const activeKillers = killers[Math.min(ply, killers.length - 1)];
  return list.map(move => {
   const captured = node.b[move.t];
   const captureScore = captured ? 100000 + pieceValue(captured) * 20 - pieceValue(node.b[move.f]) : 0;
   const killerScore = activeKillers.some(killer => sameMove(killer, move)) ? 75000 : 0;
   return { move, priority: (sameMove(move, pv) ? 1000000 : 0) + captureScore + killerScore + history[moveId(move)] };
  }).sort((a, b) => b.priority - a.priority).map(entry => entry.move);
 }

 function quiescence(node, alpha, beta, ply, remaining) {
  checkTime();
  const gameOver = terminal(node, ply);
  if (gameOver !== null) return gameOver;
  const checked = isCheck(node);
  const available = checked ? moves(node) : null;
  if (checked && !available.length) return -MATE + ply;
  const settlement=passScore(node,ply);
  if (settlement!==null) {
   if (settlement>=beta || settlement>0) return settlement;
   alpha=Math.max(alpha,settlement);
  }
  if (!checked) {
   const standPat=evaluate(node);
   if (standPat >= beta) return standPat;
   alpha = Math.max(alpha, standPat);
  }
  if (!checked && (remaining<=0 || config.materialFirst)) return alpha;
  // At the normal horizon still search the legal answers to a check.
  if (checked && remaining<=-2) return evaluate(node);
  let tactical = checked ? available : rules.captures ? rules.captures(node) : moves(node).filter(move => node.b[move.t]);
  if (config.basicThreatsOnly && !checked) {
   const justMoved = node.shuttle?.[node.t === 'c' ? 'h' : 'c'];
   // Beginners also notice a loose chariot or cannon elsewhere on the board.
   tactical = tactical.filter(move => move.t === justMoved?.t || pieceValue(node.b[move.t]) >= VALUES.C);
  }
  for (const move of ordered(node, tactical, null, ply)) {
   const score = -quiescence(apply(node, move), -beta, -alpha, ply + 1, remaining - 1);
   if (score >= beta) return score;
   alpha = Math.max(alpha, score);
  }
  return alpha;
 }

 function search(node, depth, alpha, beta, ply) {
  checkTime();
  const gameOver = terminal(node, ply);
  if (gameOver !== null) return gameOver;
  if (depth <= 0) return quiescence(node, alpha, beta, ply, config.quiescence);

  const key = positionKey(node), prior = table.get(key);
  if (prior && prior.depth >= depth) {
   if (prior.bound === 'exact') return prior.score;
   if (prior.bound === 'lower') alpha = Math.max(alpha, prior.score);
   if (prior.bound === 'upper') beta = Math.min(beta, prior.score);
   if (alpha >= beta) return prior.score;
  }
  const alphaBefore = alpha, betaBefore = beta;
  const legal = moves(node);
  if (!legal.length) {
   if (isCheck(node)) return -MATE + ply;
   return -search(apply(node, { pass: 1 }), depth - 1, -beta, -alpha, ply + 1);
  }

  const checked = isCheck(node);
  const settlement=passScore(node,ply);
  if(settlement!==null && (settlement>=beta || settlement>0))return settlement;
  let bestScore=settlement??-Infinity, bestMove=settlement===null?null:{pass:1};
  alpha=Math.max(alpha,bestScore);
  // With the score deadline in sight, a quiet waiting move (including
  // a legal pass) can win outright. Do not reduce the last few plies.
  const finish=config.strongest&&node.n>=JG_PLY_LIMIT-5;
  if(finish&&!checked&&settlement===null)legal.push({pass:1});
  const nextMoves = ordered(node, legal, prior?.move, ply);
  for (let index = 0; index < nextMoves.length; index++) {
   const move = nextMoves[index], capture = !!node.b[move.t];
   const child = apply(node, move);
   let score;
   // Reduce late, quiet moves, but never checking moves or check evasions.
   const reduced = !finish && depth >= 3 && index >= 4 && !capture && !checked && !isCheck(child);
   if (reduced) {
    score = -search(child, depth - 2, -alpha - 1, -alpha, ply + 1);
    if (score > alpha) score = -search(child, depth - 1, -beta, -alpha, ply + 1);
   } else if (index && Number.isFinite(alpha)) {
    score = -search(child, depth - 1, -alpha - 1, -alpha, ply + 1);
    if (score > alpha && score < beta) score = -search(child, depth - 1, -beta, -alpha, ply + 1);
   } else {
    score = -search(child, depth - 1, -beta, -alpha, ply + 1);
   }
   if (score > bestScore) { bestScore = score; bestMove = move; }
   alpha = Math.max(alpha, score);
   if (alpha >= beta) {
    if (!capture) {
     const id = moveId(move);
     history[id] = Math.min(45000, history[id] + depth * depth);
     const list = killers[Math.min(ply, killers.length - 1)];
     if (!list.some(item => sameMove(item, move))) list.unshift(move);
     if (list.length > 2) list.pop();
    }
    break;
   }
  }
  if (table.size >= 40000) table.clear();
  table.set(key, { depth, score: bestScore, move: bestMove,
   bound: bestScore <= alphaBefore ? 'upper' : bestScore >= betaBefore ? 'lower' : 'exact' });
  return bestScore;
 }

 const avoid=options.repetitionCosts;
 const settlement=passScore(state,0);
 if(settlement>0)return report({pass:1});
 const wait=config.strongest&&state.n>=JG_PLY_LIMIT-5&&settlement===null&&!isCheck(state);
 const rootMoves=settlement===0||wait?[...legal,{pass:1}]:legal;
 let root=ordered(state,rootMoves,null,0), chosen=root[0], alternatives=[chosen];
 const counts=config.openingMargin ? openingCounts(state) : null;
 const opening=(state.n<10||!!counts)&&!state.passes&&!isCheck(state);
 const margin=opening && config.openingMargin ? config.openingMargin : config.moveMargin;
 for (let depth=1;depth<=maxDepth;depth++) {
  const ranked=[];
  try {
   let best=-Infinity;
   for(const move of root){
    checkTime();
    // A score inside the level’s candidate band must be exact. Fail-low
    // bounds from ordinary alpha-beta cannot be used to pick alternatives.
    const threshold=best-margin-1;
    const child=apply(state,move);
    let score=-search(child,depth-1,-Infinity,-threshold,1);
    // Apply after the full search, so a bound can never promote a losing
    // alternative. Preserve mate, point wins, bikjang and forced defences.
    const penalty=avoid?.get(moveId(move));
    if(penalty&&Math.abs(score)<MATE-400&&!isDraw(child))score-=penalty;
    const entry={move,score};
    ranked.push(entry);
    if(score>best){
     best=score;
     if(!depthReached)chosen=move;
    }
   }
   ranked.sort((a,b)=>b.score-a.score);
   chosen=ranked[0].move;
   root=ranked.map(entry=>entry.move);
   alternatives=margin && (!config.openingMargin || depth>=2) && Math.abs(best)<MATE-400
    ? ranked.filter(entry=>entry.score>=best-margin).map(entry=>entry.move)
    : [chosen];
   depthReached=depth;
   if(best>=MATE-20 || (config.strongest&&state.n+depth>=JG_PLY_LIMIT))break;
  } catch(error) {
   if(error!==TIMEOUT)throw error;
   break;
  }
 }
 if(depthReached && alternatives.length>1){
  const random=options.random??Math.random;
  const fresh=avoid?.size?alternatives.filter(move=>!avoid.has(moveId(move))):alternatives;
  chosen=pickByGrade(state,fresh.length?fresh:alternatives,counts,options.level,options.grade,random);
 }
 return report(chosen);
}

export function chooseJanggiMasterMove(state, rules, options) {
 return analyzeJanggiMasterMove(state, rules, options).move;
}
