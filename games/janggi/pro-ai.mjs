import { analyzeJanggiMasterMove } from './master-ai.mjs?v=20270102-jg28';
import { searchProfile } from './strength.mjs?v=20270102-jg28';
import { warmOpeningBook } from './opening-book.mjs?v=20261115-janggi-book1';
import { searchRules } from './search-rules.mjs?v=20270101-jg26';

// Also used when a device cannot start the background worker.
export function chooseJanggiProMove(state, rules=searchRules, budgetMs=2700, level='pro',current,grade) {
 if(current)return import('./recovery.mjs?v=20270102-jg28')
   .then(({recoverMove})=>recoverMove(state,level,budgetMs,current,grade));
 const config=searchProfile(level,grade) || searchProfile('pro');
 if(config.openingMargin && state.n<16)warmOpeningBook();
 return analyzeJanggiMasterMove(state,rules,{level,grade,profile:config,budgetMs:Math.min(config.budgetMs,budgetMs)}).move;
}
