import {useEffect,useRef,useState} from "react";
import {maskedTextLength} from "../../../../shared/content/text-length.mjs";
import type {Slot} from "../lib/station";
import {I} from "./icons";
import {openAnswerSubmission} from "../../answer-location.mjs";

// A past balance window is answered by choice, not by text. The three or four
// choices are the 객관식 this window always had; the one-line heart under them
// is optional and may run to 200 characters with line breaks.
export type BalancePastTarget={day:string;slot:Slot;question:string;choices:string[];questionIndex?:number|null;
  myChoice?:number|null;reason?:string};

const letter=(index:number)=>String.fromCharCode(65+index);
const heartLimit=200;

export function PastBalanceForm({target,owner,locationEnabled=false,onBusyChange,onDirtyChange,onSaved}:{
  target:BalancePastTarget;owner:string;
  locationEnabled?:boolean;
  onBusyChange:(busy:boolean)=>void;
  onDirtyChange:(dirty:boolean)=>void;
  onSaved:(choice:number)=>boolean;
}){
  const [choice,setChoice]=useState<number|null>(target.myChoice??null);
  const [reason,setReason]=useState(target.reason??"");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [ready,setReady]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const locked=useRef(false),active=useRef(true);
  const existingAnswer=useRef(false),write=useRef<AbortController|null>(null);
  const tooLong=maskedTextLength(reason)>heartLimit;

  useEffect(()=>{
    active.current=true;
    return()=>{active.current=false;write.current?.abort();if(locked.current){locked.current=false;onBusyChange(false);}onDirtyChange(false);};
  },[]);
  useEffect(()=>{
    let cancelled=false;
    setReady(false);
    void window.OjjudaGetClient().then(async db=>{
      const {data,error:identityError}=await db.auth.getSession();
      if(cancelled) return;
      if(identityError)throw identityError;
      if(!data?.session?.user||data.session.user.is_anonymous){
        setError("회원 로그인이 필요해요. 창을 닫고 다시 열어 주세요.");
        return;
      }
      // The past-question list omits the private note. Load the actual window
      // before editing so a choice change cannot replace that note with "".
      const {data:window,error}=await db.rpc("pajang_balance_day",{p_day:target.day,p_slot:target.slot});
      if(cancelled)return;
      if(error||!window?.mine||window.day!==target.day)throw error??Error("missing_balance_window");
      const current=window.mine.choice;
      existingAnswer.current=Number.isInteger(current)&&current>=0&&current<target.choices.length&&window.mine.skipped!==true;
      setChoice(Number.isInteger(current)&&current>=0&&current<target.choices.length?current:null);
      setReason(typeof window.mine.reason==="string"?window.mine.reason:target.reason??"");
      setReady(true);
    }).catch(()=>{if(!cancelled) setError("선택을 불러오지 못했어요. 다시 확인해 주세요.");});
    return()=>{cancelled=true;};
  },[attempt]);

  async function save(){
    if(choice===null||locked.current||!ready||tooLong||!active.current) return;
    locked.current=true;setBusy(true);setError("");onBusyChange(true);
    let saved:number|null=null;
    const controller=new AbortController();write.current=controller;
    let submission:Awaited<ReturnType<typeof openAnswerSubmission>>|undefined;
    try{
      submission=await openAnswerSubmission({signal:controller.signal,isCurrent:()=>active.current});
      const location=existingAnswer.current?null:await submission.capture({enabled:locationEnabled});
      await submission.request("pajang_balance_vote_with_location",
        {p_day:target.day,p_slot:target.slot,p_choice:choice,p_skip:false,p_reason:reason,p_location:location,p_expected_person:owner});
      if(!active.current)return;
      saved=choice;
    }catch(cause){
      const code=(cause as {code?:string})?.code;
      if(active.current)setError(code==="42501"?"회원 정보를 확인하지 못했어요. 창을 닫고 다시 열어 주세요.":
        code==="22023"?(cause as Error).message||"선택을 저장할 수 없어요.":"저장하지 못했어요. 다시 시도해 주세요.");
    }finally{
      submission?.dispose();if(write.current===controller)write.current=null;locked.current=false;
      if(active.current){setBusy(false);onBusyChange(false);}
    }
    if(saved!==null&&active.current){onDirtyChange(false);onSaved(saved);}
  }

  return <form className="past-balance-form" aria-busy={busy}
    onSubmit={event=>{event.preventDefault();void save();}}>
    <span className="modalicon"><I n="signal"/></span><h2>지난 선택 질문</h2>
    <p className="sub"><time dateTime={target.day}>{target.day.replaceAll("-",".")}</time> · {target.slot==="am"?"오전":"오후"}</p>
    <p className="questionbox">{target.question}</p>
    <fieldset className="balance-choices past-choices" disabled={busy||!ready}>
      <legend className="pajang-screen-reader">선택지</legend>
      {target.choices.map((option,index)=><label key={option} className="balance-choice"
        aria-pressed={choice===index}>
        <input type="radio" name="past-balance-choice" checked={choice===index}
          onChange={()=>{setChoice(index);onDirtyChange(true);}}/>
        <em>{letter(index)}</em><span>{option}</span>
      </label>)}
    </fieldset>
    <label className="formlabel" htmlFor="past-balance-reason">속마음 (선택)</label>
    <textarea id="past-balance-reason" rows={2} value={reason} disabled={busy||!ready} aria-invalid={tooLong||undefined}
      placeholder="왜 그렇게 골랐는지 한두 줄로 남겨 보세요."
      onChange={event=>{setReason(event.target.value);onDirtyChange(true);}}/>
    <div className="counter">{maskedTextLength(reason)} / {heartLimit}</div>
    {tooLong&&<p className="error" role="alert">속마음은 200자까지 남길 수 있어요.</p>}
    {error&&<p className="error" role="alert">{error}</p>}
    {!ready&&!error&&<p className="sub" role="status">계정을 확인하고 있어요.</p>}
    {error&&!ready&&<button type="button" className="secondary wide" onClick={()=>{setError("");setAttempt(n=>n+1);}}>다시 확인</button>}
    <p className="publication-note">선택과 속마음은 그날의 모두의 선택에 남아요. 최근 1년 안의 질문만 다시 고를 수 있어요.</p>
    <button type="submit" className="primary wide" disabled={busy||!ready||choice===null||tooLong}>
      {busy?"저장하는 중…":target.myChoice!=null?"선택 바꾸기":"선택 남기기"}<I n="arrow" s={17}/>
    </button>
  </form>;
}
