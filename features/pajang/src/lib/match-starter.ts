export type MatchScoreStatus="ready"|"provisional"|"unknown";
export type MatchScore={combinedScore?:number|null;scoreStatus?:MatchScoreStatus;directionalScores?:{mine:number|null;peer:number|null}};
export type StarterQuestion={id:string;text:string;options:{id:string;text:string}[]};
export type MatchStarterState={person:string;version:number;questions:StarterQuestion[];answers:Record<string,string>;revision:number;shared:boolean;sharedUntil:string|null};

export function isStarterState(value:unknown,person:string):value is MatchStarterState{
  if(!value||typeof value!=="object")return false;
  const state=value as MatchStarterState;
  if(state.person!==person||state.version!==1||!Number.isInteger(state.revision)||state.revision<0||typeof state.shared!=="boolean"
    ||!Array.isArray(state.questions)||state.questions.length!==8||!state.answers||typeof state.answers!=="object"||Array.isArray(state.answers))return false;
  if(!state.questions.every(question=>question&&typeof question.id==="string"&&typeof question.text==="string"
    &&Array.isArray(question.options)&&question.options.length>=2&&question.options.every(option=>option&&typeof option.id==="string"&&typeof option.text==="string")
    &&new Set(question.options.map(option=>option.id)).size===question.options.length))return false;
  if(new Set(state.questions.map(question=>question.id)).size!==state.questions.length)return false;
  if(state.shared&&(!state.sharedUntil||!Number.isFinite(Date.parse(state.sharedUntil))))return false;
  return Object.entries(state.answers).every(([id,choice])=>state.questions.some(question=>question.id===id&&question.options.some(option=>option.id===choice)));
}

export function sameStarterAnswers(first:Record<string,string>,second:Record<string,string>){
  const keys=Object.keys(first);
  return keys.length===Object.keys(second).length&&keys.every(key=>first[key]===second[key]);
}
