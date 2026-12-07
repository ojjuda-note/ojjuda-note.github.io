import {useEffect,useRef,useState} from "react";
import {assessmentDate,assessmentError,assessmentRpc} from "../lib/assessments";
import {isStarterState,sameStarterAnswers,type MatchStarterState} from "../lib/match-starter";
import {I} from "./icons";

type Props={person:string;active:boolean;onChanged:()=>void};

export default function MatchStarter({person,active,onChanged}:Props){
  const [state,setState]=useState<MatchStarterState|null>(null),[draft,setDraft]=useState<Record<string,string>>({});
  const [open,setOpen]=useState(false),[step,setStep]=useState(0),[share,setShare]=useState(false);
  const [loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [reload,setReload]=useState(0),[conflict,setConflict]=useState(false),[deleting,setDeleting]=useState(false);
  const owner=useRef(person),alive=useRef(true),lock=useRef(false),request=useRef(0),heading=useRef<HTMLHeadingElement>(null);
  owner.current=person;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current+=1;};},[]);
  useEffect(()=>{
    if(!active)return;
    let closed=false;const current=++request.current;
    setLoading(true);setError("");setConflict(false);
    void assessmentRpc<MatchStarterState>("pajang_match_starter").then(next=>{
      if(closed||current!==request.current||owner.current!==person)return;
      if(!isStarterState(next,person))throw new Error("시작 질문을 확인하지 못했어요. 다시 불러와 주세요.");
      setState(next);setDraft({...next.answers});setShare(next.shared);setStep(0);setDeleting(false);
    }).catch(cause=>{if(!closed&&current===request.current)setError(assessmentError(cause));})
      .finally(()=>{if(!closed&&current===request.current)setLoading(false);});
    return()=>{closed=true;};
  },[active,person,reload]);
  useEffect(()=>{if(open)heading.current?.focus({preventScroll:true});},[open,step]);

  async function mutate(kind:"save"|"delete",answers=draft,publish=share){
    if(!state||loading||lock.current||kind==="save"&&!Object.keys(answers).length)return;
    lock.current=true;setBusy(true);setError("");setNotice("");setConflict(false);
    const current=++request.current,savedOwner=person,revision=state.revision;
    try{
      const next=await assessmentRpc<MatchStarterState>(kind==="delete"?"pajang_match_starter_delete":"pajang_match_starter_save",
        {p_person:savedOwner,p_revision:revision,...(kind==="save"?{p_answers:answers,p_share:publish}:{})});
      if(!isStarterState(next,savedOwner)||next.revision<=revision||kind==="save"&&(!sameStarterAnswers(next.answers,answers)||next.shared!==publish)
        ||kind==="delete"&&(Object.keys(next.answers).length>0||next.shared))throw Object.assign(new Error("저장된 답변을 확인하지 못했어요. 다시 불러와 주세요."),{code:"STARTER_RESPONSE_MISMATCH"});
      if(!alive.current||owner.current!==savedOwner||current!==request.current)return;
      setState(next);setDraft({...next.answers});setShare(next.shared);setOpen(false);setDeleting(false);setStep(0);
      setNotice(kind==="delete"?"답변을 삭제했어요.":next.shared?"추천에 반영했어요.":"나만 보기로 저장했어요.");onChanged();
    }catch(cause){
      if(alive.current&&owner.current===savedOwner&&current===request.current){setError(assessmentError(cause));setConflict(typeof cause==="object"&&cause!==null&&"code" in cause&&(cause.code==="40001"||cause.code==="STARTER_RESPONSE_MISMATCH"));}
    }finally{lock.current=false;if(alive.current&&owner.current===savedOwner)setBusy(false);}
  }
  function choose(choice:string){if(!state)return;setDraft(previous=>({...previous,[state.questions[step].id]:choice}));setError("");setNotice("");}
  function skip(){
    if(!state)return;
    setDraft(previous=>{const next={...previous};delete next[state.questions[step].id];return next;});
    setStep(index=>Math.min(state.questions.length-1,index+1));setError("");setNotice("");
  }
  const hasSaved=!!state&&Object.keys(state.answers).length>0,question=state?.questions[step];
  return <section className={"match-starter"+(open?" is-open":"")} aria-label="시작 질문">
    <div className="match-starter-heading"><span className="match-starter-symbol" aria-hidden="true"><I n="wave" s={21}/></span>
      <div><h3>내가 바라는 만남</h3><p>{hasSaved?(state.shared?"추천에 사용 중":"나만 보기"):"시작 질문으로 나를 알려주세요."}</p></div>
      <button type="button" className="match-starter-toggle" aria-expanded={open} aria-controls="match-starter-editor" disabled={!state||loading||busy}
        onClick={()=>{setOpen(value=>!value);setDeleting(false);setNotice("");}}>{open?"접기":hasSaved?"답변 수정":"답변하기"}<I n="chevron" s={15}/></button>
    </div>
    {loading&&<p className="match-starter-status" role="status">질문을 불러오는 중이에요.</p>}
    {notice&&<p className="match-starter-status" role="status">{notice}</p>}
    {error&&<p className="notice" role="alert">{error}<button type="button" disabled={busy||loading} onClick={()=>{setReload(value=>value+1);setNotice("");}}>다시 불러오기</button></p>}
    {state&&question&&open&&<div id="match-starter-editor" className="match-starter-editor" aria-busy={busy||loading} data-swipe-ignore="true">
      <div className="match-starter-progress"><progress value={step+1} max={state.questions.length} aria-label="현재 시작 질문"/><span>{step+1} / {state.questions.length}</span></div>
      <h4 id="match-starter-question" ref={heading} tabIndex={-1}>{question.text}</h4>
      <fieldset className="match-starter-options" aria-labelledby="match-starter-question" disabled={busy||loading}>
        <legend className="pajang-screen-reader">답변 선택</legend>
        {question.options.map(option=><label key={question.id+":"+option.id} className={draft[question.id]===option.id?"selected":""}>
          <input type="radio" name={"match-starter-"+question.id} value={option.id} checked={draft[question.id]===option.id} onChange={()=>choose(option.id)}/><span>{option.text}</span>
        </label>)}
      </fieldset>
      <div className="match-starter-navigation">
        <button type="button" className="textbtn" disabled={busy||loading||step===0} onClick={()=>setStep(index=>index-1)}><I n="back" s={14}/>이전</button>
        <button type="button" className="textbtn" disabled={busy||loading} onClick={skip}>건너뛰기</button>
        <button type="button" className="secondary" disabled={busy||loading||step===state.questions.length-1} onClick={()=>setStep(index=>index+1)}>다음<I n="right" s={14}/></button>
      </div>
      <label className="match-starter-consent"><input type="checkbox" checked={share} disabled={busy||loading} onChange={event=>setShare(event.target.checked)}/><span>내 답변을 365일 동안 인연 추천에 사용하는 데 동의해요.</span></label>
      {state.shared&&state.sharedUntil&&<p className="match-starter-until">{assessmentDate(state.sharedUntil)}까지 사용 중</p>}
      <button type="button" className="primary match-starter-save" disabled={busy||loading||conflict||!Object.keys(draft).length} onClick={()=>void mutate("save")}>{busy?"저장 중…":share?"저장하고 추천 보기":"나만 보기로 저장"}</button>
      {hasSaved&&<div className="match-starter-manage">
        {state.shared&&<button type="button" className="textbtn" disabled={busy||loading||conflict} onClick={()=>void mutate("save",state.answers,false)}>추천 사용 중지</button>}
        <button type="button" className="textbtn" disabled={busy||loading} onClick={()=>setDeleting(true)}>답변 삭제</button>
      </div>}
      {deleting&&<div className="match-starter-delete" role="group" aria-label="시작 질문 답변 삭제 확인"><p>저장한 시작 질문 답변을 삭제할까요?</p><button type="button" className="secondary" disabled={busy||loading||conflict} onClick={()=>void mutate("delete")}>삭제</button><button type="button" className="textbtn" disabled={busy||loading} onClick={()=>setDeleting(false)}>취소</button></div>}
    </div>}
  </section>;
}
