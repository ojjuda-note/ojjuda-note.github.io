const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const labels={profile:'프로필',answer:'답변',message:'메시지'};
export const reportReasons=[
  ['abuse','욕설·비방'],['sexual','음란·불쾌'],['spam','스팸·광고'],
  ['impersonation','사칭'],['child-safety','아동·청소년 성적 학대·착취'],['other','기타']
];
const text=(value,limit)=>Array.from(String(value??'')).slice(0,limit).join('');
const line=(value,limit)=>text(value,limit).replace(/[\r\n\t]+/g,' ');

export function reportBody(profileId,target,reason,detail) {
  const label=labels[target?.kind],reasonLabel=reportReasons.find(item=>item[0]===reason)?.[1];
  if(!label||!reasonLabel||!profileId||!target.peer||target.peer===profileId)throw Error('invalid_report');
  if(target.kind==='message'&&!target.messageId)throw Error('invalid_report');
  return [
    `[파장 신고 · ${label}]`,
    `신고자 파장 프로필: ${line(profileId,80)}`,
    `대상 파장 프로필: ${line(target.peer,80)}`,
    `표시 이름: ${line(target.name,80)}`,
    target.context&&`대상: ${line(target.context,140)}`,
    target.messageId&&`메시지 ID: ${line(target.messageId,80)}`,
    target.question&&`질문: ${line(target.question,220)}`,
    `신고 사유: ${reasonLabel}`,
    detail?.trim()&&`추가 설명: ${text(detail.trim(),450)}`,
    target.body&&`확인한 내용 (발췌):\n${text(target.body,500)}`
  ].filter(Boolean).join('\n');
}

// Use the existing private inquiry channel. No report creates a block, removes
// content, reads another member's data, or grants access to a private profile.
export function createReportSubmission(account,profileId,target) {
  const snapshot=Object.freeze({...target});
  const requests=new Map();
  return async ({reason,detail,isCurrent=()=>true})=>{
    const check=()=>{if(!isCurrent()||!account.isCurrent())throw Error('account_changed');};
    check();
    const body=reportBody(profileId,snapshot,reason,detail);
    let requestId=requests.get(body);
    if(!requestId){requestId=crypto.randomUUID();requests.set(body,requestId);}
    const {data,error}=await account.db.auth.getSession();
    check();
    const session=data?.session;
    if(error||session?.user?.id!==account.userId||session.user.is_anonymous||!session.access_token)throw Error('account_changed');
    // Pin this request to the member who opened the form, even if another tab
    // changes the shared client's session while the HTTP request is in flight.
    const result=await account.db.schema('ojjuda_note').rpc('submit_inquiry',{
      p_app:'pajang',p_request_id:requestId,p_body:body
    }).setHeader('Authorization',`Bearer ${session.access_token}`);
    check();
    if(result.error)throw result.error;
    if(typeof result.data!=='string'||!uuid.test(result.data))throw Error('report_unconfirmed');
    return result.data;
  };
}

export function reportError(error) {
  if(error?.message==='account_changed')return '계정이 바뀌었어요. 창을 닫고 현재 계정으로 다시 시도해 주세요.';
  if(error?.code==='22023')return '문의와 신고는 합쳐서 24시간 동안 3건까지 접수할 수 있어요. 잠시 후 다시 시도해 주세요.';
  return '신고를 접수하지 못했어요. 작성한 내용은 그대로 남아 있어요. 다시 시도해 주세요.';
}
