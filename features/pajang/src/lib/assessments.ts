import type {MatchScore} from "./match-starter";
export type AssessmentScale={min:number;max:number;labels:string[]};
export type AssessmentQuestion={id:string;text:string;original?:string;required?:boolean;scale?:AssessmentScale};
export type AssessmentDimension={id:string;label:string;lowLabel:string;highLabel:string;lowDescription?:string;highDescription?:string;method:"sum"|"mean";items:{id:string;reverse?:boolean;weight?:number}[]};
export type AssessmentTypeProfile={axes:{dimension:string;low:string;high:string}[];midpoint:number;balancedMin:number;balancedMax:number};
export type AssessmentEvidence={kind:"clinical"|"research"|"exploration";label:string;note:string};
export type AssessmentCompatibility={available:boolean;requiresConsent:boolean;clinical:boolean;policyVersion:string;validDays:number};
export type AssessmentDefinition={
  id:string;version:number;title:string;category:string;description:string;enabled?:boolean;
  clinical:boolean;sensitive:boolean;adult?:boolean;sensitiveLabel?:string;instructions?:string;timeframe?:string;
  typeProfile?:AssessmentTypeProfile;
  evidence?:AssessmentEvidence;recommendationEligible?:boolean;
  compatibility?:AssessmentCompatibility;
  matching?:{mode:"reciprocal";pairs:{mine:string;peer:string}[]};
  source:{name:string;url:string;license:string;licenseUrl:string;translationNote:string};
  scale:AssessmentScale;questions:AssessmentQuestion[];dimensions:AssessmentDimension[];
  interpretation?:{note:string;sourceUrl:string;bands:{min:number;max:number;label:string;description:string;dimension?:string}[]};
  safety?:{questionId:string;minValue:number;action:string};
};
export type AssessmentScore={id:string;label:string;raw:number;min:number;max:number;position:number};
export type AssessmentResult={testId:string;version:number;revision:number;answers?:Record<string,number>;scores:AssessmentScore[];inputMethod?:"self_selected";typeCode?:string;shared:boolean;sharedUntil?:string|null;matchingEnabled?:boolean;matchingUntil?:string|null;matchingRevision?:number;createdAt:string;updatedAt:string};
export type AssessmentState={catalog:AssessmentDefinition[];results:AssessmentResult[];intro:{body:string;updatedAt?:string}|null};
export type AssessmentPeerResult=AssessmentResult&{title?:string;clinical?:boolean;sensitive?:boolean;adult?:boolean;typeProfile?:AssessmentTypeProfile;dimensions?:AssessmentDimension[];source?:AssessmentDefinition["source"];evidence?:AssessmentEvidence;recommendationEligible?:boolean;compatibility?:AssessmentCompatibility};
export type AssessmentPeer={match?:(MatchScore&{answerPercent:number|null;answerCommon:number;answerSame:number;assessmentSimilarity:number|null;commonTests:number})|null;results:AssessmentPeerResult[];catalog?:AssessmentDefinition[];comparison:{testId:string;title:string;scores:{id:string;label:string;peerId?:string;peerLabel?:string;mode?:string;mine:number;peer:number;min:number;max:number}[]}[];intro?:{body:string}|null};

export const assessmentTypeCodes=["INFP","ENFP","INFJ","ENFJ","INTJ","ENTJ","INTP","ENTP","ISFP","ESFP","ISTP","ESTP","ISFJ","ESFJ","ISTJ","ESTJ"] as const;
export function assessmentSelectedType(result?:AssessmentResult|null){
  return result?.testId==="ipip_type_40"&&result.version===1&&result.inputMethod==="self_selected"&&assessmentTypeCodes.some(code=>code===result.typeCode)?result.typeCode:null;
}

// Type letters are a display summary of source-keyed continuous scores, not a
// clinical classification. Exactly neutral answers stay X instead of a forced type.
export function assessmentTypeSummary(test:Pick<AssessmentDefinition,"typeProfile"|"dimensions">,result:AssessmentResult){
  if(result.inputMethod==="self_selected")return null;
  const profile=test.typeProfile;
  if(!profile||profile.axes.length!==4||new Set(profile.axes.map(axis=>axis.dimension)).size!==4)return null;
  const axes=profile.axes.map(axis=>{
    const score=result.scores.find(item=>item.id===axis.dimension);
    const dimension=test.dimensions.find(item=>item.id===axis.dimension);
    if(!score||!dimension||!Number.isFinite(score.position)||score.position<0||score.position>100)return null;
    const letter=score.position===profile.midpoint?"X":score.position>profile.midpoint?axis.high:axis.low;
    return {...axis,letter,label:letter==="X"?"중간":letter===axis.high?dimension.highLabel:dimension.lowLabel,
      balanced:score.position>=profile.balancedMin&&score.position<=profile.balancedMax};
  });
  if(axes.some(axis=>axis===null))return null;
  const complete=axes.filter((axis):axis is NonNullable<typeof axis>=>axis!==null);
  return {code:complete.map(axis=>axis.letter).join(""),axes:complete,balanced:complete.filter(axis=>axis.balanced)};
}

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
