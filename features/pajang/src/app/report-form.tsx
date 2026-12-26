import {useEffect,useRef,useState} from "react";
import {openAccount} from "../lib/account-actions.mjs";
import {createReportSubmission,reportError,reportReasons} from "../lib/reporting.mjs";

export type ReportTarget={kind:"profile"|"answer"|"message";peer:string;name:string;body?:string;context?:string;question?:string;messageId?:string};

export function ReportForm({profileId,target,onBusyChange}:{profileId:string;target:ReportTarget;onBusyChange:(busy:boolean)=>void}) {
  const [reason,setReason]=useState("abuse"),[detail,setDetail]=useState("");
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[invalidated,setInvalidated]=useState(false),[error,setError]=useState("");
  const scope=useRef<any>(null),busyChange=useRef(onBusyChange);
  busyChange.current=onBusyChange;
  useEffect(()=>{
    const current={active:true,pending:false,submit:null as any};scope.current=current;
    let account:any;
    void openAccount(false,()=>{
      if(!current.active)return;
      setReady(false);setBusy(false);setDone(false);setDetail("");setInvalidated(true);busyChange.current(false);
      setError(reportError(Error("account_changed")));
    }).then(value=>{
      account=value;
      if(!current.active){account.dispose();return;}
      current.submit=createReportSubmission(account,profileId,target);setReady(true);
    }).catch(problem=>{if(current.active)setError(reportError(problem));});
    return()=>{current.active=false;account?.dispose();busyChange.current(false);};
  },[profileId,target]);
  async function submit(event:React.FormEvent) {
    event.preventDefault();
    const current=scope.current;
    if(!ready||busy||done||!current?.submit||current.pending)return;
    current.pending=true;setBusy(true);setError("");busyChange.current(true);
    const isCurrent=()=>current.active&&scope.current===current;
    try {
      await current.submit({reason,detail,isCurrent});
      if(isCurrent())setDone(true);
    }catch(problem){if(isCurrent()){
      setError(reportError(problem));
      if(problem instanceof Error&&problem.message==="account_changed"){setReady(false);setDetail("");setInvalidated(true);}
    }}
    finally{current.pending=false;if(isCurrent()){setBusy(false);busyChange.current(false);}}
  }
  if(invalidated)return <section className="pajang-report"><h2>신고하기</h2><p className="error" role="alert">{error}</p></section>;
  if(done)return <section className="pajang-report" role="status"><h2>신고를 접수했어요</h2><p className="sub">운영팀이 내용을 확인해요. 내 오쭈다 소개팅 → 문의·의견에서 접수 내용과 답변을 확인할 수 있어요.</p></section>;
  return <form className="pajang-report" onSubmit={submit} aria-busy={busy}>
    <h2>{target.kind==="profile"?"프로필":target.kind==="message"?"메시지":"답변"} 신고</h2>
    <p className="sub">신고 내용은 본인과 운영팀만 볼 수 있고, 상대에게 알려지지 않아요.</p>
    <p className="pajang-report-person">{target.name}</p>
    {target.body&&<blockquote>{Array.from(target.body).slice(0,300).join("")}</blockquote>}
    <fieldset disabled={!ready||busy}><legend>신고 사유</legend>
      {reportReasons.map(([code,label]:string[])=><label key={code}><input type="radio" name="pajang-report-reason" value={code} checked={reason===code} onChange={()=>setReason(code)}/><span>{label}</span></label>)}
    </fieldset>
    <label htmlFor="pajang-report-detail" className="pajang-report-detail">자세한 내용 (선택)</label>
    <textarea id="pajang-report-detail" rows={3} maxLength={450} disabled={!ready||busy} value={detail} onChange={event=>setDetail(event.target.value)}/>
    <p className="sub pajang-report-limit">문의와 신고를 합쳐 24시간 동안 3건까지 접수할 수 있어요.</p>
    {error&&<p className="error" role="alert">{error}</p>}
    <button type="submit" className="primary wide" disabled={!ready||busy}>{busy?"신고를 접수하는 중…":"신고하기"}</button>
  </form>;
}
