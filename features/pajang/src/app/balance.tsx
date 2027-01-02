import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {pollWhileVisible} from "../lib/visible-poll";
import {questionVisual} from "../lib/visual-media";
import {openAnswerSubmission} from "../../answer-location.mjs";
import {badges,currentStationQuestion,type Station,type Slot} from "../lib/station";
import {maskedTextLength} from "../../../../shared/content/text-length.mjs";
import {CharacterPortrait} from "./profile-character";
import GenderSwitch,{type Gender} from "./gender-switch";
import {I} from "./icons";
import {MatchBadge} from "./match";
import {ChoiceCopy,QuestionCopy} from "./today-copy";
import catalogue from "../../content/balance-365.json";

type Question = {index:number; kind:"가치관"|"심리"; category:string; prompt:string; choices:string[]; notes?:string[]};
export type BalancePerson = {
  id:string; name:string; region:string; interest:string; gender?:string|null;
  avatarId?:number; sent:boolean; received:boolean;
};
export type BalanceChoice = {choice?:number|null; skipped?:boolean; reason?:string; at?:string};
export type BalanceQuestion = {index:number; kind:string; category:string; prompt:string; choices:string[]};
export type BalanceDay = {
  day:string; slot:Slot; questionIndex:number|null; today:string;
  question?:BalanceQuestion|null;
  mine:BalanceChoice;
  total:number; skipped:number;
  choices:{index:number; count:number}[];
  same:{count:number; items:BalancePerson[]};
  other:{count:number; items:BalancePerson[]};
  remaining:number;
};
export type BalanceFeedItem = BalancePerson & {choice:number; reason:string; at:string;
  match?:number|null; matchCommon?:number};
type Feed = {day:string; slot:Slot; questionIndex:number; question?:BalanceQuestion; mine:{choice?:number|null}; items:BalanceFeedItem[]; total:number; next:number|null};
type FeedMeta = Omit<Feed,"items">;
export type Side = "all"|"same"|"other";

const questions=catalogue as Question[];
const byIndex=new Map(questions.map(question=>[question.index,question]));
const letter=(index:number)=>String.fromCharCode(65+index);
export const heartLimit=200;
// Only reveal a control after the member actively selected an answer; never
// scroll on initial load, polling or account refresh.
function revealAnswerControl(control:HTMLElement|null,trailing?:HTMLElement|null){
  if(!control)return;
  // The browser considers the pixels behind a fixed dock visible. Calculate
  // the unobstructed viewport explicitly, including the save below the editor.
  const dock=document.querySelector('.station-nav');
  const mast=document.querySelector('.pajang-mast');
  const dockBounds=dock?.getBoundingClientRect(), mastBounds=mast?.getBoundingClientRect();
  const top=(mast&&mastBounds&&["fixed","sticky"].includes(getComputedStyle(mast).position)?Math.max(0,mastBounds.bottom):0)+8;
  const bottom=(dock&&dockBounds&&dockBounds.height&&getComputedStyle(dock).position==="fixed"
    ?Math.min(window.innerHeight,dockBounds.top):window.innerHeight)-8;
  const bounds=control.getBoundingClientRect();
  if(!bounds.height||bottom<=top)return;
  const last=Math.max(bounds.bottom,trailing?.getBoundingClientRect().bottom??bounds.bottom);
  const fits=last-bounds.top<=bottom-top;
  const delta=fits&&last>bottom?last-bottom:bounds.top<top||!fits?bounds.top-top:0;
  if(delta)window.scrollBy({top:delta,behavior:"instant"});
}
const slotName=(slot:Slot)=>slot==="am"?"오전":"오후";
// 받침에 따라 '은/는'을 고른다. 가치관은 · 심리는 · 질문은
function topicWord(word:string){
  const code=word.charCodeAt(word.length-1);
  const final=code>=0xac00&&code<=0xd7a3?(code-0xac00)%28:1;
  return word+(final?"은":"는");
}

async function rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
  const db=await window.OjjudaGetClient();
  const {data,error}=await db.rpc(name,args);
  if(error)throw Object.assign(new Error(error.message),{code:error.code});
  return data as T;
}
const message=(cause:unknown,fallback:string)=>
  cause instanceof Error&&cause.message?cause.message:fallback;

function Budget({station,onBuySignals}:{station:Station;onBuySignals:()=>void}){
  return <div className="signal-budget"><span className="budget"><I n="signal" s={13}/>남은 신호
    <b>{station.remaining}{station.paidRemaining?<em>개</em>:<em> / 3</em>}</b></span>
    {!!station.paidRemaining&&<small>무료 {station.freeRemaining??0} · 구매 {station.paidRemaining}</small>}
    {station.purchasingEnabled&&(station.freeRemaining??Math.max(0,station.remaining-(station.paidRemaining??0)))===0&&
      <button type="button" className="signal-buy" onClick={onBuySignals}>신호 더하기<I n="right" s={13}/></button>}
  </div>;
}

type HeroProps = {
  station:Station; active:boolean;
  onToast:(message:string)=>void;
  onBuySignals:()=>void;
  onPastQuestions:()=>void;
  onSuggestion:()=>void;
  onNearby:()=>void;
  onShowSide:(side:Side)=>void;
  onVoted:(choice:number|null)=>void;
  onSetup:()=>void;
  // A question window is answered in place, with the same rules the answer
  // dialog uses (1-220 characters, one year of publication).
  onAnswer:(body:string,previousBody?:string)=>Promise<boolean>;
  onDeleteAnswer:()=>void;answerDeletionRevision:number;
};

// The top sheet asks today's open window. Half of the days open with a value
// balance (choice + one-line heart) and half with an open question (three
// samples + my own words), so the sheet shows whichever the window holds.
export function BalanceHero(props:HeroProps){
  const {station}=props;
  // A draft belongs to one member and one question. A new window must never
  // inherit the previous question's text, even when both are open questions.
  const question=currentStationQuestion(station);
  const identity=JSON.stringify([station.me?.id??"",station.day,station.slot,question?.kind??"",
    question?.id??null,question?.balanceIndex??null,question?.q??null]);
  return <BalanceHeroWindow key={identity} {...props}/>;
}

function BalanceHeroWindow({station,active,onToast,onBuySignals,onPastQuestions,onSuggestion,onNearby,onShowSide,onVoted,onSetup,onAnswer,onDeleteAnswer,answerDeletionRevision}:HeroProps){
  const today=station.day;
  const slot=station.slot;
  const currentQuestion=currentStationQuestion(station);
  const isBalance=Boolean(currentQuestion&&currentQuestion.kind!=="question");
  const [data,setData]=useState<BalanceDay|null>(null);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [attempt,setAttempt]=useState(0);
  const [editing,setEditing]=useState(false);
  const [reason,setReason]=useState("");
  const revision=useRef(0);
  const reasonDirty=useRef(false),saving=useRef(false),mutation=useRef(0);
  const reasonForm=useRef<HTMLFormElement>(null),revealReason=useRef(false);
  useLayoutEffect(()=>{if(revealReason.current&&reasonForm.current){revealReason.current=false;revealAnswerControl(reasonForm.current);}});
  const alive=useRef(true);
  const write=useRef<AbortController|null>(null);
  const owner=station.me?.id;
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;write.current?.abort();};},[]);

  useEffect(()=>{
    if(!isBalance||!active||!owner) return;
    let closed=false,reading=false;
    const current=++revision.current;
    function read(background=false){
      if(saving.current||reading||closed)return;
      reading=true;
      if(!background)setError("");
      const beforeMutation=mutation.current;
      void rpc<BalanceDay>("pajang_balance_day",{p_day:today,p_slot:slot}).then(next=>{
        if(closed||current!==revision.current||beforeMutation!==mutation.current) return;
        setData(next);setError("");
        if(!reasonDirty.current)setReason(next.mine?.reason??"");
      }).catch(cause=>{
        if(background||closed||current!==revision.current||beforeMutation!==mutation.current) return;
        setError(message(cause,"오늘의 밸런스를 불러오지 못했어요."));
      }).finally(()=>{reading=false;});
    }
    read();
    const stop=pollWhileVisible(()=>read(true),60000);
    return ()=>{closed=true;stop();};
  },[active,isBalance,today,slot,owner,attempt]);

  async function record(choice:number|null,skip=false,line?:string){
    if(!alive.current||!isBalance||!question||saving.current||maskedTextLength(line??"")>heartLimit) return;
    saving.current=true;mutation.current++;
    setPending(true);setError("");
    const controller=new AbortController();write.current=controller;
    let submission:Awaited<ReturnType<typeof openAnswerSubmission>>|undefined;
    try{
      submission=await openAnswerSubmission({signal:controller.signal,isCurrent:()=>alive.current});
      const existing=Number.isInteger(currentData?.mine?.choice)&&currentData?.mine?.skipped!==true;
      const location=!skip&&!existing?await submission.capture({enabled:station.locationEnabled===true}):null;
      const next:BalanceDay=await submission.request("pajang_balance_vote_with_location",
        {p_day:today,p_slot:slot,p_choice:skip?null:choice,p_skip:skip,p_reason:line??"",p_location:location,p_expected_person:owner});
      if(!alive.current)return;
      reasonDirty.current=false;
      if(!skip&&line===undefined)revealReason.current=true;
      setData(next);setEditing(false);setReason(next.mine?.reason??"");
      onVoted(skip?null:(next.mine?.choice??null));
      onToast(skip?"이번 선택은 건너뛰었어요.":(line?"속마음을 남겼어요.":"선택을 저장했어요."));
    }catch(cause){
      if(alive.current)setError(message(cause,"선택을 저장하지 못했어요."));
    }finally{
      submission?.dispose();if(write.current===controller)write.current=null;saving.current=false;
      if(alive.current)setPending(false);
    }
  }

  const currentData=currentQuestion&&data?.day===today&&(!data.slot||data.slot===slot)
    &&(currentQuestion.balanceIndex===undefined||currentQuestion.balanceIndex===data.questionIndex)?data:null;
  // Old servers may omit the expanded question, but only their explicit index
  // can select bundled wording. An explicit null means no question is assigned.
  const bundled=currentData&&currentData.question!==null&&Number.isSafeInteger(currentData.questionIndex)
    ?byIndex.get(currentData.questionIndex as number):undefined;
  const candidate=currentData?.question??(currentData?.question===undefined&&bundled?{
    index:bundled.index,kind:bundled.kind,category:bundled.category,prompt:bundled.prompt,choices:bundled.choices}:undefined);
  const question:BalanceQuestion|undefined=candidate&&typeof candidate.prompt==="string"&&candidate.prompt.trim()
    &&Array.isArray(candidate.choices)&&candidate.choices.length>1
    &&candidate.choices.every(choice=>typeof choice==="string"&&choice.trim())?candidate:undefined;
  const choices=question?.choices??[];
  // The bundled interpretation belongs to its original wording and choice
  // order. An administrator's revised question must not inherit that reading.
  const notes=question&&bundled&&question.prompt===bundled.prompt&&choices.length===bundled.choices.length
    &&choices.every((choice,index)=>choice===bundled.choices[index])?bundled.notes:undefined;
  const total=data?.total??0;
  const mine=data?.mine?.choice??null;
  const voted=mine!==null&&mine!==undefined;
  const skipped=Boolean(data?.mine?.skipped);
  const choosing=!voted&&!skipped||editing;
  const counts=new Map((data?.choices??[]).map(row=>[row.index,row.count]));
  const percent=(index:number)=>total?Math.round((counts.get(index)??0)/total*100):0;
  const label=isBalance?(question?.kind??"가치관"):"질문";
  const opened=currentQuestion?.q.join(" ").trim()??"";
  const prompt=isBalance?question?.prompt:opened;
  const scene=prompt?questionVisual(prompt):undefined;

  return <section className="letter-hero balance-hero pj-visual-today pj-today-editorial" data-question-kind={isBalance?"balance":"question"} aria-label={"오늘의 "+label}>
    <nav className="today-actions is-top" aria-label="바로가기 메뉴">
      <button type="button" className="past-questions-open" aria-haspopup="dialog" disabled={!station.me}
        onClick={onPastQuestions}><I n="clock" s={16}/><span>지난 질문 답변</span></button>
      <button type="button" className="question-suggest" aria-haspopup="dialog" disabled={!station.me}
        onClick={onSuggestion}><I n="chat" s={17}/><span>이 질문 어때요?</span></button>
      <button type="button" className="mobile-near" onClick={onNearby}><I n="radar" s={16}/><span>내 주변</span></button>
    </nav>
    <div className="letter-copy">
      <div className="pajang-question-card">
      <div className="letter-date">
        <span className="letter-date-name">오늘의 {label}</span>
        <time dateTime={today}>{today.replaceAll("-",".")} · {slotName(slot)}{question?.category?` · ${question.category}`:""}</time>
        <Budget station={station} onBuySignals={onBuySignals}/>
      </div>
      {station.me&&prompt?<h1><QuestionCopy text={prompt}/></h1>:null}
      {station.me&&scene?<img className="pj-question-scene" src={scene} alt="" aria-hidden="true"
        width={960} height={400} decoding="async"/>:null}
      </div>
      <div className="pajang-answer-card">
      {!station.me?<div className="balance-join">
        <p>오늘의 {topicWord(label)} 오쭈다 소개팅에 참여하면 바로 열려요. 하루에 두 번, 가치관·심리 질문과 이야기 질문이 하나씩 열리고, 같은 선택을 한 사람과 신호를 나눠 보세요.</p>
        <button type="button" className="primary wide" onClick={onSetup}>오쭈다 소개팅에 참여하기<I n="arrow" s={17}/></button>
      </div>:!currentQuestion?<p className="notice" role="status">새 질문을 준비하고 있어요.</p>:!isBalance?<QuestionBody key={answerDeletionRevision} station={station} onAnswer={onAnswer} onDeleteAnswer={onDeleteAnswer} busy={pending}
        onShowSide={()=>onShowSide("all")}/>:error&&!data?<p className="notice" role="alert">{error}<button type="button" onClick={()=>setAttempt(value=>value+1)}>다시 시도</button></p>:
        !question?(data?<p className="notice" role="status">새 질문을 준비하고 있어요.</p>
          :<div className="balance-skeleton" aria-hidden="true"><i/><i/><i/></div>):
        <>
          <div className="pj-answer-heading"><h2>{choosing?"내 선택":"모두의 선택"}</h2></div>
          {choosing?<>
            <p className="pj-visual-choice-help">답을 누르면 바로 저장돼요.</p>
            <div className="balance-choices pj-visual-choices" role="group" aria-label="선택지">
              {choices.map((choice,index)=><button key={choice} type="button" className="balance-choice pj-visual-choice"
                disabled={pending} aria-pressed={voted&&mine===index} onClick={()=>void record(index)}>
                <span className="pj-visual-choice-mark" aria-hidden="true">{voted&&mine===index?<I n="check" s={16}/>:null}</span>
                <span className="pj-visual-choice-caption"><ChoiceCopy text={choice}/></span>
              </button>)}
            </div>
            <div className="balance-skiprow">
              <button type="button" className="textbtn" disabled={pending} onClick={()=>void record(null,true)}>건너뛰기</button>
              {editing&&<button type="button" className="textbtn" disabled={pending} onClick={()=>setEditing(false)}>취소</button>}
            </div>
          </>:<>
            {voted?<div className="balance-follow">
              <form ref={reasonForm} className="balance-reason" onSubmit={event=>{event.preventDefault();void record(mine,false,reason);}}>
                <label className="balance-reason-label" htmlFor="balance-reason">속마음 한마디 (선택)</label>
                <textarea id="balance-reason" rows={2} value={reason} aria-invalid={maskedTextLength(reason)>heartLimit||undefined}
                  placeholder="선택한 이유를 적어 보세요"
                  onChange={event=>{reasonDirty.current=event.target.value.trim()!==(data?.mine?.reason??"").trim();setReason(event.target.value);}} disabled={pending}/>
                <div className="balance-reason-foot">
                  <span className="counter">{maskedTextLength(reason)} / {heartLimit}</span>
                  <button type="submit" className="textbtn"
                    disabled={pending||maskedTextLength(reason)>heartLimit||reason.trim()===(data?.mine?.reason??"").trim()}>남기기</button>
                </div>
              </form>
            </div>:null}
            <div className="balance-results">
              {choices.map((choice,index)=>{
                const value=percent(index);
                return <div key={choice} className={"balance-row pj-visual-result"+(mine===index?" mine":"")}>
                  <div className="balance-label">
                    <span><em>{letter(index)}</em><ChoiceCopy text={choice}/>{mine===index&&<b className="balance-mine">내 선택</b>}</span>
                    <b>{total<5?(counts.get(index)??0)+"명":value+"%"}</b>
                  </div>
                  {total>=5&&<><div className="balance-bar" aria-hidden="true"><i style={{width:value+"%"}}/></div><small>{counts.get(index)??0}명</small></>}
                </div>;
              })}
            </div>
            {notes&&voted&&notes[mine]?
              <p className="balance-read"><span>{letter(mine)}를 고른 사람</span>{notes[mine]}</p>:null}
            <div className="balance-actions">
              <button type="button" className="textbtn" disabled={pending} onClick={()=>setEditing(true)}>
                {skipped?"다시 고르기":"선택 바꾸기"}
              </button>
              <span className="balance-total" role="status">{total}명 참여</span>
            </div>
            {voted&&total<5?<p className="balance-small-sample" role="status">{`아직 ${total}명만 참여했어요. 인원수가 늘면 비율도 보여 드려요.`}</p>:null}
            {voted&&/별\s*(?:보기|보러|을\s*보)|밤하늘|별자리/.test(choices[mine]??"")?<a className="secondary wide" href="/star/" target="_top">오쭈다 별밤에서 오늘 하늘 보기 <I n="right" s={16}/></a>:null}
            {voted?<div className="balance-sides">
              <button type="button" onClick={()=>onShowSide("same")}>같은 선택 <b>{data?.same.count??0}</b>명<I n="right" s={13}/></button>
              <button type="button" onClick={()=>onShowSide("other")}>다른 선택 <b>{data?.other.count??0}명</b><I n="right" s={13}/></button>
            </div>:null}
          </>}
        </>}
      {error&&data&&isBalance?<p className="notice" role="alert">{error}</p>:null}
      </div>
    </div>
  </section>;
}

// A sample answer and a written answer are alternatives. The written draft keeps
// its original save baseline while the member temporarily selects a sample.
const saveMessages={
  unknown:"저장 여부를 확인하지 못했어요. 답변은 이 화면에 남아 있어요.",
  conflict:"저장된 답변이 바뀌었어요. 작성 중인 답변은 그대로 남아 있어요.",
  account:"계정을 확인할 수 없어요. 다시 로그인해 주세요.",
  question:"지금은 저장할 수 없어요. 현재 질문을 확인해 주세요."
};
function QuestionBody({station,onAnswer,onDeleteAnswer,busy,onShowSide}:{
  station:Station;onAnswer:(body:string,previousBody?:string)=>Promise<boolean>;onDeleteAnswer:()=>void;busy:boolean;onShowSide:()=>void;
}){
  const saved=station.me?.body??"";
  const limit=220;
  const samples=(station.question?.answers??[]).filter(sample=>sample.trim()&&maskedTextLength(sample)<=limit);
  const savedSample=samples.includes(saved)?saved:"";
  const [value,setValue]=useState(saved);
  const [picked,setPicked]=useState(savedSample);
  const [writing,setWriting]=useState(!samples.length||Boolean(saved&&!savedSample));
  const [pending,setPending]=useState(false);
  const [error,setError]=useState<keyof typeof saveMessages|"">("");
  const dirty=useRef(false),saving=useRef(false);
  const writtenControl=useRef<HTMLDivElement>(null),saveControl=useRef<HTMLDivElement>(null);
  const revealNext=useRef<"write"|"save"|null>(null);
  useLayoutEffect(()=>{
    if(!revealNext.current)return;
    const target=revealNext.current==="write"?writtenControl.current:saveControl.current;
    const trailing=revealNext.current==="write"?saveControl.current:null;
    revealNext.current=null;revealAnswerControl(target,trailing);
  });
  const draftBase=useRef(saved);
  const customDraft=useRef({body:savedSample?"":saved,base:saved,dirty:false});
  const committed=useRef<"sample"|"write"|null>(null);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
  const length=maskedTextLength(value),tooLong=length>limit;
  const unchanged=Boolean(saved)&&!dirty.current&&value.trim()===saved;
  useLayoutEffect(()=>{
    if(!dirty.current&&!pending&&(committed.current||!customDraft.current.dirty)){
      const choice=samples.includes(saved)?saved:"",mode=committed.current;
      committed.current=null;
      draftBase.current=saved;setValue(saved);setPicked(choice);
      setWriting(!samples.length||Boolean(saved&&!choice));
      if(mode==="write"||(mode==="sample"&&!choice)||(!choice&&!customDraft.current.dirty)){
        customDraft.current={body:saved,base:saved,dirty:false};
      }else if(mode==="sample"){
        const {body,dirty:hadDraft}=customDraft.current;
        customDraft.current={body,base:saved,dirty:(hadDraft||Boolean(body))&&body!==saved};
      }else if(!customDraft.current.dirty){
        customDraft.current.base=saved;
      }
    }
  },[saved,pending]);
  function editDraft(next:string,choice=""){
    // The original text belongs to this draft. A background poll may show a
    // newer answer but must not silently make it the draft's overwrite token.
    if(!dirty.current&&!customDraft.current.dirty)draftBase.current=saved;
    dirty.current=next!==draftBase.current||draftBase.current!==saved;
    setPicked(choice);setValue(next);setError("");
    if(!choice)customDraft.current={body:next,base:draftBase.current,dirty:dirty.current};
  }
  function writeOwnAnswer(){
    const draft=customDraft.current;
    draftBase.current=draft.base;
    dirty.current=draft.body!==draftBase.current||draftBase.current!==saved;
    revealNext.current="write";setWriting(true);setPicked("");setValue(draft.body);setError("");
  }
  async function save(body:string){
    if(!alive.current||!currentStationQuestion(station)||saving.current||busy) return;
    if(!body.trim()||maskedTextLength(body)>limit) return;
    saving.current=true;
    setPending(true);setError("");
    try{
      const done=await onAnswer(body.trim(),draftBase.current||undefined);
      if(!alive.current)return;
      if(done){dirty.current=false;committed.current=writing?"write":"sample";}
      else setError("question");
    }catch(e){
      if(!alive.current)return;
      const code=e instanceof Error&&"code" in e?e.code:null;
      if(code==="PT412")setError("conflict");
      else if(code==="42501"||e instanceof Error&&e.message==="account_changed")
        setError("account");
      else setError("unknown");
    }finally{
      saving.current=false;
      if(alive.current)setPending(false);
    }
  }
  const hasWrittenAnswer=Boolean(saved&&!savedSample&&writing);
  const optionField=samples.length?<fieldset key="options" className="pajang-choices pj-visual-samples pj-answer-options" disabled={pending||busy}>
        <legend className={hasWrittenAnswer?"pj-answer-alternatives":"pajang-screen-reader"}>{hasWrittenAnswer?"다른 답 고르기":"내 답변"}</legend>
        <div className="pj-answer-list">
        {samples.map(sample=><label className="pajang-option pj-visual-option" key={sample}>
          <input type="radio" name="today-sample" value={sample} checked={!writing&&picked===sample}
            onChange={()=>{revealNext.current="save";setWriting(false);editDraft(sample,sample);}}/><span className="pj-visual-option-text"><ChoiceCopy text={sample}/></span></label>)}
        </div>
        <label className="pajang-option pj-visual-option pj-answer-custom">
          <input type="radio" name="today-sample" value="custom" checked={writing} onChange={writeOwnAnswer}/>
          <I n="pencil" s={17}/>
          <span className="pj-visual-option-text">직접 쓰기</span>
        </label>
      </fieldset>:null;
  const writtenField=writing?<div key="written" ref={writtenControl} className="pajang-written">
        <label className="formlabel pajang-screen-reader" htmlFor="today-answer-body">내 답변</label>
        <textarea id="today-answer-body" rows={3} value={value} disabled={pending||busy}
          aria-invalid={tooLong||undefined} aria-describedby="today-answer-count"
          onChange={event=>editDraft(event.target.value)}
          placeholder="평소 내 생각이나 행동을 편하게 적어 주세요."/>
        <div className="counter" id="today-answer-count">
          {tooLong?<span role="alert">{length-limit}자 줄여 주세요. </span>:null}{length} / {limit}
        </div>
      </div>:null;
  return <>
    <div className={"pajang-answer-split pj-answer-flow"+(hasWrittenAnswer?" pj-has-written-answer":"")}>
      {optionField}
      <div className="pj-answer-heading"><h2>내 답변</h2>
        {unchanged&&!pending?<span className="pj-answer-status" role="status">저장됨</span>:null}
      </div>
      {writtenField}
    </div>
    {error?<p id="today-answer-error" className="notice" role="alert">{saveMessages[error]}</p>:null}
    <div ref={saveControl} className="balance-actions">
      {!unchanged||pending?<button type="button" className="primary" disabled={pending||busy||!value.trim()||tooLong||unchanged}
        aria-describedby={error?"today-answer-error":undefined}
        onClick={()=>void save(value)}>{pending?"저장 중…":error==="unknown"?"다시 시도":saved?"변경 저장":"답변 저장"}<I n="arrow" s={17}/></button>:null}
      {saved&&<button type="button" className="textbtn" disabled={pending||busy} onClick={onDeleteAnswer}>답변 삭제</button>}
      {saved?<button type="button" className="textbtn" onClick={onShowSide}>모두의 선택 보기<I n="right" s={13}/></button>:null}
    </div>
  </>;
}

type FeedProps = {
  station:Station; active:boolean; revision:number;
  side:Side; onSide:(side:Side)=>void;
  onToast:(message:string)=>void;
  onPeople:(items:BalanceFeedItem[])=>void;
  onProfile:(person:BalanceFeedItem)=>void;
  onSignal:(person:BalanceFeedItem)=>void;
  onChat:(id:string)=>void;
  // A quiet day is not a locked day: the empty board points to today's question
  // and to the past questions instead of ending in a blank box.
  onGuide?:(kind:"today"|"past")=>void;
  // The balance window this board reads. Older days can open the morning
  // balance while the afternoon question is on top.
  slot?:Slot; day?:string;
};

export function BalanceFeed({station,active,revision,side,onSide,onToast,onPeople,onProfile,onSignal,onChat,onGuide,slot,day}:FeedProps){
  const windowSlot=slot??station.slot;
  const targetDay=day??station.day;
  const isToday=targetDay===station.day;
  const [gender,setGender]=useState<Gender>("all");
  const [order,setOrder]=useState<"latest"|"local"|"match">("latest");
  const [items,setItems]=useState<BalanceFeedItem[]>([]);
  const [meta,setMeta]=useState<FeedMeta|null>(null);
  // My own row is never listed by the feed. The day's payload tells whether I
  // voted and what I wrote, so the deck can keep my card on top of my own page.
  const [mineRow,setMineRow]=useState<BalanceChoice|null>(null);
  const [dayQuestion,setDayQuestion]=useState<{day:string;slot:Slot;question:BalanceQuestion}|null>(null);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const request=useRef(0);
  const itemsRef=useRef<BalanceFeedItem[]>([]);
  const reload=useRef<()=>void>(()=>{});
  const more=useRef<(offset:number)=>void>(()=>{});

  useEffect(()=>{
    let closed=false,reading=false,mineReading=false,expanded=false;
    const current=++request.current;
    function read(append:boolean,offset=0){
      if(!active||closed||reading)return;
      reading=true;
      setPending(true);
      void (isToday
        ? rpc<Feed>("pajang_balance_feed",{p_gender:gender,p_side:side,p_order:order,p_offset:offset,p_slot:windowSlot})
        : rpc<{items:BalanceFeedItem[];total:number;next:number|null;questionIndex:number;choices:{index:number;count:number}[];mine:{choice?:number|null}}>(
            "pajang_pick_day",{p_day:targetDay,p_slot:windowSlot,p_gender:gender,p_side:side,p_order:order,p_offset:offset}))
        .then(next=>{
          if(closed||current!==request.current) return;
          const rows=append?[...new Map([...itemsRef.current,...next.items].map(item=>[item.id,item])).values()]:next.items;
          expanded=append;
          itemsRef.current=rows;
          setItems(rows);onPeople(rows);
          setMeta(next as FeedMeta);
          setError("");
        }).catch(cause=>{
          if(closed||current!==request.current) return;
          if(!append){itemsRef.current=[];setItems([]);onPeople([]);}
          setError(message(cause,"모두의 선택을 불러오지 못했어요."));
        }).finally(()=>{
          reading=false;
          if(!closed&&current===request.current) setPending(false);
        });
    }
    function readMine(){
      if(!active||closed||mineReading)return;
      mineReading=true;
      void rpc<BalanceDay>("pajang_balance_day",{p_day:targetDay,p_slot:windowSlot}).then(next=>{
        if(closed||current!==request.current) return;
        setMineRow(next.mine??null);
        setDayQuestion(next.question?{day:targetDay,slot:windowSlot,question:next.question}:null);
      }).catch(()=>{}).finally(()=>{mineReading=false;});
    }
    reload.current=()=>{read(false);readMine();};
    more.current=offset=>read(true,offset);
    setPending(false);
    if(active){read(false);readMine();}
    // Preserve additional pages while the member is reading them; explicit
    // filters and answer revisions still start a fresh first-page read.
    const stop=pollWhileVisible(()=>{if(active){if(!expanded)read(false);readMine();}},60000);
    return ()=>{closed=true;stop();};
  },[active,gender,side,order,revision,targetDay,windowSlot,isToday]);

  const bundled=meta?byIndex.get(meta.questionIndex):undefined;
  const question=meta?.question??(dayQuestion?.day===targetDay&&dayQuestion.slot===windowSlot?dayQuestion.question:undefined)??bundled;
  const mine=mineRow?.choice??meta?.mine?.choice??null;
  const myVote=mine!==null&&mine!==undefined&&!mineRow?.skipped;
  // 내 선택 stays on top of my own page: never under 다른 선택, and never when
  // the gender filter leaves me out.
  const mineVisible=myVote&&!!station.me&&!!question&&side!=="other"&&
    (gender==="all"||!station.me.gender||station.me.gender===gender);
  const mineLabel=question?.choices?.[mine]??`선택 ${letter(mine)}`;

  return <section id="answers" className="feedsection today-feed" aria-label="모두의 선택">
    <div className="sectiontitle history-head">
      <div className="history-heading"><h2 id="all-answers-title">모두의 선택</h2>
        <small className="deck-window">{slotName(windowSlot)}{isToday?" · 오늘":""}</small></div>
    </div>
    {/* 오늘 오전·오후 칸을 옮겨 볼 때도 어떤 질문의 답인지 알 수 있게 질문을 함께 둡니다. */}
    {question?<div className="feed-question">
      <span className="feed-question-tag">{slotName(windowSlot)} 질문</span>
      <b>{question.prompt}</b>
    </div>:null}
    <div className="pj-filter-row">
      <GenderSwitch value={gender} onChange={setGender}/>
      <label className="sort"><select aria-label="선택 정렬" value={order} onChange={event=>setOrder(event.target.value as "latest"|"local"|"match")}>
        <option value="latest">최신순</option><option value="match">궁합순</option><option value="local">같은 지역순</option>
      </select><I n="chevron" s={13}/></label>
    </div>
    <div className="chips balance-sides" aria-label="선택으로 보기">
      {([["all","전체"],["same","같은 선택"],["other","다른 선택"]] as const).map(([value,label])=>
        <button key={value} type="button" className={side===value?"sel":""} aria-pressed={side===value}
          disabled={value!=="all"&&!myVote} title={value!=="all"&&!myVote?"먼저 오늘의 선택을 남겨 주세요":undefined}
          onClick={()=>onSide(value)}>{label}</button>)}
    </div>
    {!!items.length&&<p className="pj-signal-hint">신호를 누르면 1개를 사용해 바로 보내요.</p>}
    {error?<p className="notice" role="alert">{error}<button onClick={()=>reload.current()}>다시 시도</button></p>:null}
    {pending&&!items.length&&!mineVisible?<div className="cardgrid" aria-busy="true">
      {[0,1,2].map(index=><div className="answer-skeleton" key={index} aria-hidden="true"><i/><i/><i/><i/></div>)}
    </div>:null}
    {(mineVisible||!!items.length)&&<div className="cardgrid" aria-busy={pending}>
      {mineVisible?<article className="answercard choicecard mycard" aria-label="내 선택">
        <div className="person">
          <CharacterPortrait id={station.me?.avatarId} gender={station.me?.gender}/>
          <span><strong>{station.me?.name??"나"}</strong>
            <small>{[station.me?.region,badges(station.me?.interest??"").name].filter(Boolean).join(" · ")}</small></span>
        </div>
        <span className="choice-badge same"><b className="mine-tag">내 선택</b><em>{letter(mine)}</em>{mineLabel}</span>
        {mineRow?.reason?<p className="quote">{mineRow.reason}</p>
          :<p className="quote quiet">속마음은 남기지 않았어요.</p>}
      </article>:null}
      {items.map(item=>{
        const matched=item.sent&&item.received;
        const label=question?.choices?.[item.choice]??`선택 ${letter(item.choice)}`;
        return <article key={item.id} className="answercard choicecard">
          <button type="button" className="person" onClick={()=>onProfile(item)}>
            <CharacterPortrait id={item.avatarId} gender={item.gender}/>
            <span><strong>{item.name}</strong><small>{[item.region,badges(item.interest).name].filter(Boolean).join(" · ")}</small></span>
          </button>
          <span className={"choice-badge"+(mine===item.choice?" same":"")}>
            <em>{letter(item.choice)}</em>{label}</span>
          {item.match!=null?<div className="match-line"><MatchBadge percent={item.match}/></div>:null}
          {item.reason?<p className="quote">{item.reason}</p>:<p className="quote quiet">속마음은 남기지 않았어요.</p>}
          <div className="answer-foot">
            <div className="answer-intents"/>
            <button type="button" className={"sendlink "+(item.sent?"issent":"")}
              disabled={!matched&&(item.sent||(station.remaining===0&&!station.purchasingEnabled))}
              onClick={()=>matched?onChat(item.id):onSignal(item)}>
              <span><I n={matched?"chat":item.sent?"check":"signal"} s={17}/>{matched?"대화하기":item.sent?"보낸 신호":item.received?"신호 수락하기":"신호 보내기"}</span>
            </button>
          </div>
        </article>;
      })}
    </div>}
    {!pending&&!items.length&&!error&&mineVisible?<p className="feed-next">
      {side==="same"?"아직 나와 같은 선택을 한 사람이 없어요":"다른 사람이 고르면 이 아래로 이어져요"}
      <span aria-hidden="true"> · </span>
      {onGuide?<button type="button" className="textbtn" onClick={()=>onGuide("past")}>지난 질문 보기<I n="right" s={13}/></button>:null}
    </p>:null}
    {!pending&&!items.length&&!error&&!mineVisible?<div className="empty deck-empty">
      <span className="emptyicon" aria-hidden="true"><I n="wave" s={22}/></span>
      <h3>{side==="all"?(gender==="all"?"아직 이 질문에 선택을 남긴 사람이 없어요":"선택한 조건에 맞는 회원이 없어요"):
        side==="same"?"아직 나와 같은 선택을 한 사람이 없어요":"아직 다른 선택을 한 사람이 없어요"}</h3>
      {side==="all"&&gender==="all"?<>
        <p>{myVote?"첫 번째 선택이 되었어요. 다른 사람이 고르면 여기에 이어져요.":"답을 고르지 않아도 언제든 둘러볼 수 있어요. 내 선택을 남기면 같은 선택·다른 선택을 나눠 볼 수 있어요."}</p>
        <div className="deck-empty-actions">
          {!myVote&&onGuide?<button type="button" className="secondary" onClick={()=>onGuide("today")}>
            오늘 질문에 답하기<I n="arrow" s={15}/></button>:null}
          {onGuide?<button type="button" className="textbtn" onClick={()=>onGuide("past")}>지난 질문 보기<I n="right" s={15}/></button>:null}
        </div>
      </>:null}
    </div>:null}
    {meta?.next!=null&&<button className="secondary history-more" disabled={pending}
      onClick={()=>more.current(meta.next??0)}>
      더 보기<I n="chevron" s={16}/></button>}
    <p className="balance-foot">오쭈다 소개팅 회원만 볼 수 있어요. 하루에 두 번, 가치관·심리 질문과 이야기 질문이 하나씩 열려요.</p>
  </section>;
}
