// Node limits keep the steps comparable across devices. Wall time also caps
// latency. A smaller score band makes each successive level more selective.
export const JANGGI_LEVELS = Object.freeze({
 easy:        { budgetMs: 200,  nodes: 400,    maxDepth: 1,  quiescence: 1, moveMargin: 140, openingMargin: 0,  neuralChance: 0, basicThreatsOnly: true, materialFirst:true },
 normal:      { budgetMs: 450,  nodes: 1600,   maxDepth: 2,  quiescence: 1, moveMargin: 52,  openingMargin: 0,  neuralChance: 0 },
 hard:        { budgetMs: 1050, nodes: 6400,   maxDepth: 3,  quiescence: 2, moveMargin: 42,  openingMargin: 0,  neuralChance: 0 },
 pro:         { budgetMs: 2700, nodes: 25600,  maxDepth: 5,  quiescence: 3, moveMargin: 12,   openingMargin: 10, neuralChance: 1/3 },
 master:      { budgetMs: 4500, nodes: 102400, maxDepth: 7,  quiescence: 4, moveMargin: 5,   openingMargin: 7,  neuralChance: 2/3 },
 grandmaster: { budgetMs: 7500, nodes: 409600, maxDepth: 10, quiescence: 5, moveMargin: 0,   openingMargin: 5,  neuralChance: 1 }
});

// A grade is a game setting, not a rating or an official qualification.
// Keep the six stored server categories intact. Never submit the higher
// preset's record until the player actually reaches that preset.
const anchors=Object.freeze({easy:1,normal:5,hard:9,pro:13,master:16,grandmaster:19});
const names=Object.keys(anchors);
export const MAX_GRADE=21;
export const validGrade=n=>Number.isInteger(n)&&n>=1&&n<=MAX_GRADE;
export const gradeText=n=>validGrade(n)?(n<=12?(13-n)+'급':(n-12)+'단'):'';
export const baseGrade=level=>typeof level==='string'&&Object.hasOwn(anchors,level)?anchors[level]:null;
export const gradeLevel=n=>validGrade(n)?names.slice().reverse().find(id=>n>=anchors[id]):null;
export const normalizeGrade=(level,n)=>validGrade(n)&&gradeLevel(n)===level?n:baseGrade(level);

const mix=(a,b,t)=>a+(b-a)*t;
const geometric=(a,b,t)=>Math.round(a*(b/a)**t);
const neuralNodes={hard:4000,pro:12000,master:40000,grandmaster:120000};

// Fractional depth is resolved once at the start of a turn, never inside
// a search. Every intermediate grade has its own node cap and time budget.
// An anchor returns its profile without consuming a random number.
export function searchProfile(level,grade,random=Math.random){
 const base=baseGrade(level);
 if(!base)return null;
 const g=normalizeGrade(level,grade),a=JANGGI_LEVELS[level];
 if(g===base)return a;
 // 7단 retains the original grandmaster. The last two steps extend the
 // search instead of weakening the entry point for a grandmaster streak.
 if(level==='grandmaster'){
  const step=g-base;
  return {...a,budgetMs:a.budgetMs+750*step,nodes:a.nodes*1.5**step,
   maxDepth:a.maxDepth+step,quiescence:a.quiescence+(step===2?1:0),
   // At 9단 devote the full clock to finding the best line. No book lottery.
   strongest:step===2,openingMargin:step===2?0:3,neuralNodes:neuralNodes[level]*(step===2?16:2)};
 }
 const higher=names[names.indexOf(level)+1],b=JANGGI_LEVELS[higher];
 const t=(g-base)/(anchors[higher]-base);
 const roll=random(),next=roll<t;
 const steps=(a,b)=>Math.ceil(mix(a,b,t)-roll);
 const book=a.openingMargin||next&&b.openingMargin;
 const config={
  budgetMs:Math.round(mix(a.budgetMs,b.budgetMs,t)),
  nodes:geometric(a.nodes,b.nodes,t),
  maxDepth:steps(a.maxDepth,b.maxDepth),
  quiescence:steps(a.quiescence,b.quiescence),
  basicThreatsOnly:!!a.basicThreatsOnly&&!next,
  moveMargin:Math.round(mix(a.moveMargin,b.moveMargin,t)),
  openingMargin:book?Math.round(mix(a.openingMargin||a.moveMargin,b.openingMargin,t)):0,
  neuralChance:mix(a.neuralChance,b.neuralChance,t)
 };
 // First notice pieces that can be taken, then learn to see a recapture,
 // and finally look at threats elsewhere. Still answer every check.
 if(level==='easy'){
  const stage=g-base;
  config.materialFirst=roll>=[0,0.65,0.914,1][stage];
  config.maxDepth=roll<[0,0.2,0.44,0.725][stage]?2:1;
  config.moveMargin=[140,113,88,71][stage];
  config.basicThreatsOnly=roll>=[0,0.23,0.51,0.744][stage];
 }
 if(config.neuralChance)config.neuralNodes=geometric(neuralNodes[level],neuralNodes[higher],t);
 return config;
}
