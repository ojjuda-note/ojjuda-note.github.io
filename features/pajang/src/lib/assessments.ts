export type AssessmentScale={min:number;max:number;labels:string[]};
export type AssessmentQuestion={id:string;text:string;original?:string;required?:boolean;scale?:AssessmentScale};
export type AssessmentDimension={id:string;label:string;lowLabel:string;highLabel:string;lowDescription?:string;highDescription?:string;method:"sum"|"mean";items:{id:string;reverse?:boolean;weight?:number}[]};
export type AssessmentDefinition={
  id:string;version:number;title:string;category:string;description:string;enabled?:boolean;
  clinical:boolean;sensitive:boolean;instructions?:string;timeframe?:string;
  source:{name:string;url:string;license:string;licenseUrl:string;translationNote:string};
  scale:AssessmentScale;questions:AssessmentQuestion[];dimensions:AssessmentDimension[];
  interpretation?:{note:string;sourceUrl:string;bands:{min:number;max:number;label:string;description:string;dimension?:string}[]};
  safety?:{questionId:string;minValue:number;action:string};
};
export type AssessmentScore={id:string;label:string;raw:number;min:number;max:number;position:number};
export type AssessmentResult={testId:string;version:number;revision:number;answers?:Record<string,number>;scores:AssessmentScore[];shared:boolean;sharedUntil?:string|null;createdAt:string;updatedAt:string};
export type AssessmentState={catalog:AssessmentDefinition[];results:AssessmentResult[];intro:{body:string;updatedAt?:string}|null};
export type AssessmentPeerResult=AssessmentResult&{title?:string;clinical?:boolean;sensitive?:boolean;dimensions?:AssessmentDimension[];source?:AssessmentDefinition["source"]};
export type AssessmentPeer={results:AssessmentPeerResult[];catalog?:AssessmentDefinition[];comparison:{testId:string;title:string;scores:{id:string;label:string;mine:number;peer:number;min:number;max:number}[]}[];intro?:{body:string}|null};

export async function assessmentRpc<T>(name:string,args:Record<string,unknown>={}):Promise<T>{
  const db=await window.OjjudaGetClient();
  const {data,error}=await db.rpc(name,args);
  if(error)throw Object.assign(new Error(error.message||"잠시 후 다시 시도해 주세요."),{code:error.code});
  return data as T;
}
export function assessmentError(error:unknown){return error instanceof Error?error.message:"처리하지 못했어요. 다시 시도해 주세요.";}
export function assessmentDate(value?:string|null){
  return value?new Intl.DateTimeFormat("ko-KR",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Asia/Seoul"}).format(new Date(value)):"";
}
export function assessmentNumber(value:number){return Number.isInteger(value)?String(value):value.toFixed(1);}
