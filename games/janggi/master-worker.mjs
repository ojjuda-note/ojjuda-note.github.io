import { analyzeJanggiMasterMove, repetitionCosts, inspectTactics } from './master-ai.mjs?v=20270102-jg28';
import { warmOpeningBook } from './opening-book.mjs?v=20261115-janggi-book1';
import { searchRules } from './search-rules.mjs?v=20270101-jg26';
import { createNeuralPlayer } from './neural-player.mjs?v=20270102-jg28';

import {searchProfile} from './strength.mjs?v=20270102-jg28';

const neural=createNeuralPlayer();
self.onmessage = async ({ data }) => {
 const requestId = data?.requestId;
 try {
  const config=searchProfile(data?.level,data?.grade);
  if (!config) throw new Error('알 수 없는 AI 난이도');
  if (!Array.isArray(data?.state?.b) || data.state.b.length !== 90) throw new Error('잘못된 장기판');
  const started=Date.now(),budgetMs=Math.max(60,Math.min(config.budgetMs,Number(data.budgetMs)||config.budgetMs));
  const avoid=repetitionCosts(data.state,data.recent,searchRules);
  const tactics=config.strongest?inspectTactics(data.state,searchRules):null;
  if(tactics?.forced){
   const {forced:move,nodes,depth}=tactics;
   self.postMessage({requestId,move,nodes,depth,elapsedMs:Date.now()-started,engine:'search'});
   return;
  }
  if(config.openingMargin && data.state.n<16)warmOpeningBook();
  // Introduce the trained engine gradually between the hard and professional presets.
  const useNeural=typeof Worker==='function' && Math.random()<config.neuralChance;
  const learned=useNeural ? await neural.choose(data.state,data.level,searchRules,
   config.strongest?Math.max(60,budgetMs-(Date.now()-started)):budgetMs,avoid,config.neuralNodes,data.grade,tactics?.legal) : null;
  if(learned){
   self.postMessage({requestId,move:learned,engine:'nnue'});return;
  }
  const analysis=analyzeJanggiMasterMove(data.state,searchRules,{
   level:data.level,grade:data.grade,profile:config,rootMoves:tactics?.legal,repetitionCosts:avoid,budgetMs:Math.max(80,budgetMs-(Date.now()-started))
  });
  self.postMessage({requestId,...analysis,engine:'search'});
 } catch (error) {
  self.postMessage({ requestId, error: String(error?.message || error) });
 }
};
