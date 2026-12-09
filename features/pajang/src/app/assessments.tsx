import {useEffect,useRef,useState} from "react";
import type {Station} from "../lib/station";
import {assessmentRpc,assessmentError,assessmentDate,assessmentNumber,assessmentTypeSummary,assessmentTypeCodes,assessmentSelectedType,type AssessmentDefinition,type AssessmentResult,type AssessmentState,type AssessmentPeer} from "../lib/assessments";
import {I} from "./icons";
import {MatchSummary} from "./match";
import {maskedTextLength,textInputMaxLength} from "../../../../shared/content/text-length.mjs";
import {attachHorizontalSwipe} from "../lib/station-swipe.mjs";
import {hasReadingCopy,readingDescription,readingInstructions,readingQuestion,readingScaleLabels} from "../lib/assessment-reading";
import {visualMedia} from "../lib/visual-media";

type AssessmentCategory="personality"|"relationship"|"emotion"|"adult"|"clinical"|"results";
const assessmentCategories:[AssessmentCategory,string][]=[
  ["personality","성격"],["relationship","관계"],["emotion","감정"],["adult","성인 취향"],["clinical","마음 건강"],["results","내 결과"]
];
const assessmentImages:Record<AssessmentCategory,string>={
  personality:"personality",relationship:"together",emotion:"emotion",adult:"intimacy",clinical:"calm",results:"art"
};
const clinicalTestIds=new Set(["phq9","gad7","kessler_k10"]);
const separateCompatibility=(test:Pick<AssessmentDefinition,"compatibility">)=>test.compatibility?.available===true&&test.compatibility.requiresConsent===true;
const matchingCopy=(test:AssessmentDefinition,text?:string)=>test.compatibility?.available
  ?text?.replace("결과는 회원 추천이나 궁합에 사용하지 않아요.","별도로 동의한 경우에만 궁합에 반영해요.")
  :text;

function assessmentCategory(test:AssessmentDefinition):Exclude<AssessmentCategory,"results">{
  if(test.clinical)return "clinical";
  if(test.adult)return "adult";
  if(test.category==="관계")return "relationship";
  if(test.category==="감정")return "emotion";
  return "personality";
}

function AssessmentArtwork({test}:{test:AssessmentDefinition}){
  const kind=test.typeProfile?"types":test.adult?"adult":test.clinical?"care":test.id==="ipip_big_five_50"?"five":test.id==="ipip_love"||test.id==="ipip_forgiveness"?"connection":"emotion";
  return <div className={"assessment-art pj-assessment-art assessment-art-"+kind} aria-hidden="true">
    <img src={visualMedia(assessmentImages[assessmentCategory(test)])} alt="" loading="lazy" decoding="async"/>
  </div>;
}

function assessmentEvidence(test:Pick<AssessmentDefinition,"clinical"|"evidence">){
  if(test.evidence)return test.evidence;
  return test.clinical?{kind:"clinical",label:"전문 선별검사",note:""}:null;
}

function EvidenceBadge({test}:{test:Pick<AssessmentDefinition,"clinical"|"evidence">}){
  const evidence=assessmentEvidence(test);
  return evidence?<span className={"assessment-evidence is-"+evidence.kind}>{evidence.label}</span>:null;
}

function Source({test}:{test:AssessmentDefinition}){
  return <details className="assessment-source"><summary>검사 출처와 채점 안내</summary>
    {test.evidence?.note&&<p className="assessment-evidence-note">{test.evidence.note}</p>}
    <p><a href={test.source.url} target="_blank" rel="noopener noreferrer">{test.source.name}</a></p>
    <p>{test.source.translationNote}</p><p>{matchingCopy(test,test.interpretation?.note)}</p>
    {test.compatibility?.available&&<p>검사의 원래 채점과 별도로 파장의 궁합 계산 기준을 적용해요. 궁합 점수는 진단이나 관계의 성공 확률이 아니에요.</p>}
    {test.id==="ipip_type_40"&&test.version===1&&<p>16유형 궁합은 파장이 제공하는 참고 점수예요. 관계의 성공을 예측하는 점수는 아니에요.</p>}
    {hasReadingCopy(test)&&<p>질문과 선택지의 뜻은 유지하면서 한국어 표현을 쉽게 다듬었어요.{test.clinical?" 마음 건강 문항은 원문을 그대로 보여주고, 필요한 곳에 쉬운 풀이를 붙였어요.":""}</p>}
    <p><a href={test.source.licenseUrl} target="_blank" rel="noopener noreferrer">{test.source.license}</a></p>
    {test.interpretation?.sourceUrl&&test.interpretation.sourceUrl!==test.source.url&&<a href={test.interpretation.sourceUrl} target="_blank" rel="noopener noreferrer">원래 채점·해석 기준</a>}
  </details>;
}

export function AssessmentScores({test,result}:{test:Pick<AssessmentDefinition,"dimensions"|"clinical"|"interpretation"|"typeProfile"|"evidence">;result:AssessmentResult}){
  if(result.inputMethod==="self_selected")return <div className="assessment-scores"><section className="assessment-type-profile" aria-label="직접 선택한 MBTI"><span className="assessment-eyebrow">직접 선택한 MBTI</span><h4>{assessmentSelectedType(result)??"유형을 확인해 주세요"}</h4><p>본인이 직접 선택한 유형이에요.</p></section></div>;
  const type=assessmentTypeSummary(test,result);
  const roles=result.testId==="pajang_sm_roles_42"&&result.version===1&&test.evidence?.kind==="exploration";
  const scores=roles?result.scores.map((score,index)=>({score,index})).sort((a,b)=>b.score.raw-a.score.raw||a.index-b.index).map(item=>item.score):result.scores;
  const allMinimum=roles&&scores.length>0&&scores.every(score=>score.raw===score.min);
  const allMiddle=roles&&scores.length>0&&scores.every(score=>score.raw===(score.min+score.max)/2);
  return <div className={"assessment-scores"+(roles?" assessment-role-scores":"")} aria-label={roles?"14가지 SM 역할별 점수":undefined}>
    {roles&&<div className="assessment-role-overview"><h4>14가지 역할별 응답</h4><p>각 역할의 3문항을 더한 0–12점이에요. 높은 점수부터 보여주고, 같은 점수는 그대로 함께 보여줘요.</p><p>{allMinimum?"모든 역할이 0점이에요. 특정 역할을 선택한 것으로 해석하지 않아요.":allMiddle?"모든 역할 점수가 범위의 중간이에요. 하나의 유형으로 정하지 않고 그대로 보여줘요.":"여러 역할이 겹칠 수 있어요. 점수는 역할의 확정이나 인구 내 순위가 아니에요."}</p></div>}
    {type&&<section className="assessment-type-profile" aria-label="16유형 성향 요약">
    <span className="assessment-eyebrow">이번 응답의 유형 요약</span><h4>{type.code}</h4>
    <div className="assessment-type-axes">{type.axes.map(axis=><div key={axis.dimension}><strong>{axis.letter}</strong><span>{axis.label}</span>{axis.balanced&&<small>중간에 가까움</small>}</div>)}</div>
    <p>IPIP 문항 기반 참고 결과이며 정식 MBTI 검사는 아니에요.</p>
    {!!type.balanced.length&&<p>중간에 가까운 성향은 다시 검사할 때 글자가 달라질 수 있어요.{type.code.includes("X")?" X는 정확히 중간인 성향이에요.":""}</p>}
  </section>}{scores.map(score=>{
    const dimension=test.dimensions.find(item=>item.id===score.id);
    const band=test.clinical?test.interpretation?.bands.find(item=>(!item.dimension||item.dimension===score.id)&&score.raw>=item.min&&score.raw<=item.max):undefined;
    return <section className={"assessment-score"+(roles?" assessment-role-score":"")} key={score.id} data-role={roles?score.id:undefined}>
      <div className="assessment-score-heading"><h4>{score.label}</h4><strong>{assessmentNumber(score.raw)}<small> / {assessmentNumber(score.max)}점</small></strong></div>
      <meter min={score.min} max={score.max} value={score.raw} aria-label={score.label+" 점수"}>{assessmentNumber(score.raw)}점</meter>
      {!roles&&<div className="assessment-score-ends"><span>{dimension?.lowLabel} · {assessmentNumber(score.min)}점</span><span>{dimension?.highLabel} · {assessmentNumber(score.max)}점</span></div>}
      {band?<div className="assessment-interpretation"><strong>{band.label}</strong><p>{band.description}</p></div>:dimension?.highDescription?<details className="assessment-score-guide"><summary>{roles?"역할 설명과 점수 읽기":"점수 읽는 법"}</summary><p>{roles&&<strong>낮은 점수의 의미</strong>}{dimension.lowDescription}</p><p>{roles&&<strong>높은 점수의 의미</strong>}{dimension.highDescription}</p></details>:null}
    </section>;
  })}</div>;
}

function SafetyNote({test,result}:{test:AssessmentDefinition;result:AssessmentResult}){
  const safety=test.safety;
  if(!safety||result.answers?.[safety.questionId]==null||result.answers[safety.questionId]<safety.minValue)return null;
  return <aside className="assessment-support" role="status"><h4>지금의 안전이 가장 중요해요</h4>
    <p>죽음이나 자해에 관한 문항에 어려움을 표시하셨어요. 총점과 관계없이 가까운 사람이나 정신건강 전문가에게 지금의 마음을 알려 주세요.</p>
    <p>지금 자신을 다칠 위험이 있다면 혼자 있지 말고 가까운 응급실이나 지역 응급전화로 즉시 도움을 요청해 주세요.</p>
    <p>한국에서는 자살예방상담전화 <a href="tel:+82109?oai_link_source=model_response_hotline">109</a>로 마음을 이야기할 수 있어요. <a href="https://www.129.go.kr/109?oai_link_source=model_response_hotline" target="_blank" rel="noopener noreferrer">상담 안내</a></p>
  </aside>;
}

function Questionnaire({test,person,previous,startWithQuestions=false,onSaved,onCancel,onReload}:{test:AssessmentDefinition;person:string;previous?:AssessmentResult;startWithQuestions?:boolean;onSaved:(result:AssessmentResult)=>void;onCancel:()=>void;onReload:()=>void}){
  const [step,setStep]=useState(startWithQuestions?0:-1),[answers,setAnswers]=useState<Record<string,number>>({});
  const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [exit,setExit]=useState(false);const heading=useRef<HTMLHeadingElement>(null),alive=useRef(true),lock=useRef(false);
  const canSelectType=test.id==="ipip_type_40"&&test.version===1&&!test.clinical&&!test.sensitive&&!test.adult;
  const selectionRevision=useRef(previous?.revision??0);
  const [selectedType,setSelectedType]=useState(()=>{const code=assessmentSelectedType(previous)??(previous?assessmentTypeSummary(test,previous)?.code:undefined);return assessmentTypeCodes.some(type=>type===code)?code!:"";});
  const [selectionConflict,setSelectionConflict]=useState(false);
  useEffect(()=>()=>{alive.current=false;},[]);
  useEffect(()=>{
    const title=heading.current;if(!title)return;
    title.focus({preventScroll:true});
    if(step<0)return;
    const view=title.ownerDocument.defaultView;if(!view)return;
    const frame=view.requestAnimationFrame(()=>{
      if(!title.isConnected||heading.current!==title||title.ownerDocument.activeElement!==title)return;
      const bounds=title.getBoundingClientRect();if(bounds.width<=0||bounds.height<=0)return;
      const viewport=view.visualViewport;
      let top=viewport?.offsetTop??0,bottom=top+(viewport?.height??(view.innerHeight||title.ownerDocument.documentElement.clientHeight));
      const mast=title.ownerDocument.querySelector(".pajang-mast")?.getBoundingClientRect();
      const footer=title.ownerDocument.querySelector(".station-nav")?.getBoundingClientRect();
      if(mast&&mast.height>0&&mast.top<=top&&mast.bottom>top)top=Math.min(bottom,mast.bottom);
      if(footer&&footer.height>0&&footer.top<bottom&&footer.bottom>=bottom&&footer.left<bounds.right&&footer.right>bounds.left)bottom=Math.max(top,footer.top);
      if(bottom<=top||bounds.top>=top&&bounds.bottom<=bottom)return;
      const gap=Math.min(12,Math.max(0,(bottom-top-bounds.height)/2));
      const distance=bounds.top<top||bounds.height>bottom-top?bounds.top-top-gap:bounds.bottom-bottom+gap;
      // The member view scrolls with the document. Keep visible questions still,
      // and reveal only the hidden edge without animating a page transition.
      if(distance)view.scrollBy({top:distance,left:0,behavior:"instant"});
    });
    return()=>view.cancelAnimationFrame(frame);
  },[step]);
  const requiresConsent=test.clinical||test.sensitive;
  const question=test.questions[step],scale=question?.scale??test.scale;
  const reading=question?readingQuestion(test,question):undefined;
  const labels=question?readingScaleLabels(test,question):scale.labels;
  const instructions=readingInstructions(test);
  const required=test.questions.filter(item=>item.required!==false);
  const complete=required.every(item=>Number.isInteger(answers[item.id]));
  const completed=required.filter(item=>Number.isInteger(answers[item.id])).length;
  async function finish(){
    if(lock.current||exit||test.enabled===false||!complete||(requiresConsent&&!consent))return;
    lock.current=true;setBusy(true);setError("");
    try{
      const result=await assessmentRpc<AssessmentResult>("pajang_assessment_save",{p_person:person,p_test:test.id,p_version:test.version,p_answers:answers,p_sensitive_consent:consent});
      if(alive.current)onSaved(result);
    }catch(cause){if(alive.current)setError(assessmentError(cause));}
    finally{lock.current=false;if(alive.current)setBusy(false);}
  }
  async function selectType(){
    if(lock.current||!canSelectType||test.enabled===false||!assessmentTypeCodes.some(code=>code===selectedType))return;
    lock.current=true;setBusy(true);setError("");setSelectionConflict(false);
    try{
      const next=await assessmentRpc<AssessmentResult>("pajang_assessment_type_select",{p_person:person,p_type:selectedType,p_revision:selectionRevision.current});
      if(!next||assessmentSelectedType(next)!==selectedType||next.shared!==false||!Array.isArray(next.scores)||next.scores.length!==0||!Number.isInteger(next.revision)||next.revision<=selectionRevision.current)throw new Error("선택한 MBTI를 확인하지 못했어요. 목록을 다시 확인해 주세요.");
      if(alive.current)onSaved(next);
    }catch(cause){if(alive.current){setError(assessmentError(cause));setSelectionConflict(typeof cause==="object"&&cause!==null&&"code" in cause&&cause.code==="40001");}}
    finally{lock.current=false;if(alive.current)setBusy(false);}
  }
  if(step<0)return <section className="assessment-introduction">
    <button type="button" className="textbtn" disabled={busy} onClick={onCancel}><I n="back" s={14}/>검사 목록</button>
    <AssessmentArtwork test={test}/>
    <span className="assessment-eyebrow">{test.clinical?"마음 건강 · 나만 보기":test.adult?"성인 관계 취향 · 선택 참여":test.category}</span>
    <EvidenceBadge test={test}/>
    <h3 ref={heading} tabIndex={-1}>{test.title}</h3><p className="assessment-description">{readingDescription(test)}</p>
    {test.evidence?.note&&<p className="assessment-evidence-note">{test.evidence.note}</p>}
    <div className="assessment-meta"><span>{required.length}문항</span><span>약 {Math.max(2,Math.ceil(required.length/7))}분</span><span>결과는 나만 보기로 저장</span></div>
    {instructions&&<p className="assessment-instructions">{instructions}</p>}
    {test.clinical&&<p className="assessment-private-note">지금의 마음 상태를 살펴보는 검사예요. 전문가의 진단을 대신하지 않아요. {separateCompatibility(test)?"답변과 세부 결과는 본인만 볼 수 있어요. 저장 후 별도로 동의하면 궁합 계산에 반영할 수 있어요.":"답변과 결과는 본인만 볼 수 있고, 사람을 추천할 때도 사용하지 않아요."}</p>}
    {test.adult&&<p className="assessment-private-note">서로 동의한 성인 사이의 관계 취향을 살펴보는 검사예요. 구체적인 성인 취향 문항이 포함돼요. 결과는 행동에 대한 동의나 권유를 뜻하지 않아요.</p>}
    {!test.clinical&&test.recommendationEligible===false&&<p className="assessment-recommendation-note">{separateCompatibility(test)?"공개와 별도로 궁합 반영을 선택할 수 있어요.":"공개해도 사람 추천 점수에는 사용하지 않아요."}</p>}
    {requiresConsent&&<label className="checkrow assessment-consent"><input type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)}/><span>선택한 검사 답변과 결과{test.clinical?"(건강정보)":test.sensitiveLabel?"("+test.sensitiveLabel+")":""}를 내 결과 확인을 위해 저장하는 데 동의해요. 삭제하거나 회원탈퇴할 때 지워지며, 동의하지 않아도 다른 파장 기능을 이용할 수 있어요.</span></label>}
    <button type="button" className="primary" disabled={busy||test.enabled===false||requiresConsent&&!consent} onClick={()=>{setError("");setStep(0);}}>검사 시작</button>
    {canSelectType&&<div className="assessment-type-select">
      <div className="assessment-type-select-row"><select aria-label="내 MBTI 선택" value={selectedType} disabled={busy||test.enabled===false} onChange={event=>{setSelectedType(event.target.value);setError("");setSelectionConflict(false);}}><option value="">내 MBTI 선택</option>{assessmentTypeCodes.map(code=><option key={code} value={code}>{code}</option>)}</select><button type="button" className="secondary" disabled={busy||test.enabled===false||!assessmentTypeCodes.some(code=>code===selectedType)} onClick={()=>void selectType()}>{busy?"저장 중…":"확인"}</button></div>
      {selectionRevision.current>0&&<p className="assessment-type-select-note">확인하면 기존 결과를 바꾸고 나만 보기로 저장해요. 공개하려면 다시 동의해 주세요.</p>}
      {error&&<p className="notice" role="alert">{error}{selectionConflict&&<button type="button" className="textbtn" onClick={onReload}>목록 새로 확인</button>}</p>}
    </div>}
    <Source test={test}/>
  </section>;
  return <section className="assessment-questionnaire" aria-label={test.title}>
    <div className="assessment-run-heading"><span>{test.title}</span><button className="textbtn" type="button" disabled={busy||exit} onClick={()=>{if(!lock.current)Object.keys(answers).length?setExit(true):onCancel();}}>그만하기</button></div>
    {exit&&<div className="assessment-confirm" role="group" aria-label="검사 종료 확인"><p>검사를 그만할까요? 진행 중인 답변은 저장되지 않아요.</p><button type="button" className="secondary" disabled={busy} onClick={()=>{if(!lock.current)onCancel();}}>그만하기</button><button type="button" className="textbtn" disabled={busy} onClick={()=>{if(!lock.current)setExit(false);}}>계속하기</button></div>}
    <div className="assessment-progress"><progress value={completed} max={required.length} aria-label="검사 진행"/><span>{step+1} / {test.questions.length}{question.required===false?" · 선택 문항":""}</span></div>
    {test.timeframe&&<p className="assessment-timeframe">{test.timeframe}</p>}
    <h3 ref={heading} tabIndex={-1} id="assessment-question-title" aria-describedby={reading?.help?"assessment-question-help":undefined}>{reading?.text??question.text}</h3>
    {reading?.help&&<p className="assessment-question-help" id="assessment-question-help"><span>쉽게 읽으면</span>{reading.help}</p>}
    <fieldset className="assessment-options" disabled={busy||exit} aria-labelledby="assessment-question-title" aria-describedby={reading?.help?"assessment-question-help":undefined}><legend className="pajang-screen-reader">답변 선택</legend>
      {labels.map((label,index)=>{const value=scale.min+index;return <label key={question.id+":"+value} className={answers[question.id]===value?"selected":""}>
        <input type="radio" name={"assessment-"+question.id} value={value} checked={answers[question.id]===value} onChange={()=>{setAnswers(previous=>({...previous,[question.id]:value}));setError("");}}/><span>{label}</span>
      </label>;})}
    </fieldset>
    {error&&<p className="notice" role="alert">{error}</p>}
    <div className="assessment-run-actions"><button type="button" className="secondary" disabled={busy||exit||step===0} onClick={()=>setStep(index=>index-1)}>이전</button>
      {step<test.questions.length-1?<button type="button" className="primary" disabled={busy||exit||(question.required!==false&&answers[question.id]==null)} onClick={()=>setStep(index=>index+1)}>{question.required===false&&answers[question.id]==null?"건너뛰기":"다음"}</button>:<button type="button" className="primary" disabled={busy||exit||!complete} onClick={()=>void finish()}>{busy?"저장 중…":"결과 저장하고 보기"}</button>}
    </div>
    <p className="assessment-run-note">정답은 없어요. {test.clinical?"안내한 기간의 상태":test.adult?"지금의 내 느낌":"평소의 나"}와 가장 가까운 답을 골라 주세요.</p>
  </section>;
}

function Result({test,result,person,onChanged,onRetake,onTypeChange,onBack}:{test:AssessmentDefinition;result:AssessmentResult;person:string;onChanged:(next:AssessmentResult|null)=>void;onRetake:()=>void;onTypeChange:()=>void;onBack:()=>void}){
  const [action,setAction]=useState<"share"|"matching"|"delete"|null>(null),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const selfSelected=result.inputMethod==="self_selected";
  const recommendationEligible=test.recommendationEligible!==false;
  const matchingAvailable=separateCompatibility(test),matchingActive=matchingAvailable&&result.matchingEnabled===true;
  const alive=useRef(true),lock=useRef(false);useEffect(()=>()=>{alive.current=false;},[]);
  async function matching(enabled:boolean){
    if(lock.current||enabled&&!consent)return;
    lock.current=true;setBusy(true);setError("");
    try{
      const next=await assessmentRpc<AssessmentResult>("pajang_assessment_matching",{
        p_person:person,p_test:test.id,p_version:result.version,p_revision:result.revision,
        p_enabled:enabled,p_consent:enabled&&consent,p_matching_revision:result.matchingRevision??0
      });
      if(!next||next.testId!==result.testId||next.version!==result.version||!Number.isInteger(next.revision)||next.revision<result.revision
        ||!Number.isInteger(next.matchingRevision)||(next.matchingRevision??0)<=(result.matchingRevision??0)
        ||next.matchingEnabled!==enabled||!Array.isArray(next.scores)
        ||enabled&&(!next.matchingUntil||!Number.isFinite(Date.parse(next.matchingUntil)))
        ||!enabled&&next.matchingUntil!=null||test.clinical&&next.shared!==false)
        throw new Error("궁합 반영 상태를 확인하지 못했어요. 목록을 다시 확인해 주세요.");
      if(alive.current){setAction(null);setConsent(false);onChanged(next);}
    }catch(cause){if(alive.current)setError(assessmentError(cause));}
    finally{lock.current=false;if(alive.current)setBusy(false);}
  }
  async function mutate(kind:"share"|"delete",share=false){
    if(lock.current)return;lock.current=true;setBusy(true);setError("");
    try{
      const args={p_person:person,p_test:test.id,p_revision:result.revision};
      const next=kind==="delete"?await assessmentRpc("pajang_assessment_delete",args):await assessmentRpc<AssessmentResult>("pajang_assessment_share",{...args,p_version:result.version,p_share:share,p_sensitive_consent:consent});
      if(alive.current){setAction(null);onChanged(kind==="delete"?null:next as AssessmentResult);}
    }catch(cause){if(alive.current)setError(assessmentError(cause));}
    finally{lock.current=false;if(alive.current)setBusy(false);}
  }
  return <section className="assessment-result">
    <button type="button" className="textbtn" disabled={busy} onClick={onBack}><I n="back" s={14}/>검사 목록</button>
    <div className="assessment-result-title"><div><span className="assessment-eyebrow">{selfSelected?"내 성향":"내 검사 결과"}</span><h3>{selfSelected?"내 MBTI":test.title}</h3></div><span className={"assessment-privacy "+(result.shared&&!test.clinical?"is-shared":"")}>{result.shared&&!test.clinical?(test.enabled===false?"공개 일시 중단":"공개 중"):"나만 보기"}</span></div>
    {!selfSelected&&<EvidenceBadge test={test}/>}
    <p className="assessment-result-date">{assessmentDate(result.updatedAt)} 최근 변경{result.sharedUntil&&!test.clinical&&result.shared?" · "+assessmentDate(result.sharedUntil)+"까지 공개":""}</p>
    {matchingAvailable&&<p className="assessment-result-date" role="status">{matchingActive?"궁합 반영 중"+(result.matchingUntil?" · "+assessmentDate(result.matchingUntil)+"까지":""):"궁합에 반영하지 않음"}</p>}
    <SafetyNote test={test} result={result}/><AssessmentScores test={test} result={result}/>
    {test.clinical?<p className="assessment-private-note">진단 결과가 아니에요. 증상이 계속되거나 일상생활이 힘들다면 정신건강 전문가와 상담해 주세요. 이 검사 결과는 본인만 볼 수 있어요.</p>:!selfSelected&&<p className="assessment-result-note">점수는 답변 경향을 보여줘요. 사람의 좋고 나쁨이나 관계의 성공을 뜻하지 않아요.</p>}
    {!test.clinical&&!recommendationEligible&&<p className="assessment-recommendation-note">{matchingAvailable?"공개와 별도로 궁합 반영을 선택할 수 있어요.":"공개해도 사람 추천 점수에는 사용하지 않아요."}</p>}
    <div className="assessment-result-actions">
      {matchingAvailable&&<button type="button" className={matchingActive?"secondary":"primary"} disabled={busy||test.enabled===false&&!matchingActive} onClick={()=>{if(matchingActive)void matching(false);else{setConsent(false);setAction("matching");}}}>{matchingActive?"궁합 반영 끄기":"궁합에 반영하기"}</button>}
      {!test.clinical&&<button type="button" className={result.shared?"secondary":"primary"} disabled={busy||test.enabled===false&&!result.shared} onClick={()=>{if(result.shared)void mutate("share",false);else{setConsent(false);setAction("share");}}}>{result.shared?"비공개로 바꾸기":recommendationEligible?"공개하고 추천받기":"결과 공개"}</button>}
      {selfSelected&&<button type="button" className="secondary" disabled={busy||test.enabled===false} onClick={onTypeChange}>유형 변경</button>}
      <button type="button" className="secondary" disabled={busy||test.enabled===false} onClick={onRetake}>{selfSelected?"질문으로 검사":"다시 검사"}</button><button type="button" className="textbtn" disabled={busy} onClick={()=>setAction("delete")}>결과 삭제</button>
    </div>
    {action==="share"&&<div className="assessment-confirm" role="group" aria-label={selfSelected?"MBTI 유형 공개 동의":"검사 결과 공개 동의"}><p>{selfSelected?"직접 선택한 MBTI 유형을 365일 동안 파장 성인 회원에게 공개하고 성향 추천에 사용할까요?":<>선택한 검사 결과{test.sensitiveLabel?"("+test.sensitiveLabel+")":""}를 365일 동안 파장 성인 회원에게 {recommendationEligible?"공개하고 성향 추천에 사용할까요?":"공개할까요?"} 문항별 답변은 공개하지 않아요.</>}</p>
      {!recommendationEligible&&<p>{matchingAvailable?"공개와 궁합 반영은 따로 선택해요. 이 공개 동의만으로 궁합에 반영되지는 않아요.":"공개해도 사람 추천 점수에는 사용하지 않아요."}</p>}
      {recommendationEligible&&test.adult&&<p>궁합은 참고 점수예요. 관계의 성공이나 개별 행동의 동의를 판단하는 점수는 아니에요.</p>}
      <label className="checkrow"><input type="checkbox" checked={consent} disabled={busy} onChange={event=>setConsent(event.target.checked)}/><span>{selfSelected?"이 MBTI 유형의 공개와 추천 이용에 동의해요.":<>{test.sensitiveLabel?test.sensitiveLabel+"를 포함한 ":""}이 검사 결과의 {recommendationEligible?"공개와 추천 이용":"공개"}에 동의해요.</>}</span></label>
      <button type="button" className="primary" disabled={!consent||busy} onClick={()=>void mutate("share",true)}>공개하기</button><button className="textbtn" type="button" disabled={busy} onClick={()=>{setAction(null);setConsent(false);}}>취소</button>
    </div>}
    {action==="matching"&&<div className="assessment-confirm" role="group" aria-label="궁합 반영 동의">
      <p>{test.clinical?<>이 마음건강 결과를 최근 검사일부터 {test.compatibility!.validDays}일 동안 파장 성인 회원과의 궁합 계산에 사용할까요? 답변과 세부 결과는 상대에게 공개하지 않지만, 궁합 점수에서 마음 상태가 추정될 수 있어요.</>:<>이 검사 결과{test.sensitiveLabel?"("+test.sensitiveLabel+")":""}를 동의한 날부터 {test.compatibility!.validDays}일 동안 파장 성인 회원과의 궁합 계산에 사용할까요? 결과의 공개 설정은 바뀌지 않지만, 궁합 점수에서 성향이 추정될 수 있어요.</>}</p>
      <p>내 입장과 상대 입장의 점수를 따로 계산해요. 파장의 계산 기준에 따른 참고 점수이며, 진단이나 관계의 성공 확률이 아니에요. 동의하지 않았다는 이유로 감점하지 않아요.</p>
      <p>언제든 궁합 반영을 끌 수 있어요. 다시 검사하거나 공개 설정을 바꾸면 다시 동의해 주세요. 결과를 삭제하면 궁합 반영도 해제돼요.</p>
      <label className="checkrow"><input type="checkbox" checked={consent} disabled={busy} onChange={event=>setConsent(event.target.checked)}/><span>{test.clinical?"건강정보를 포함한 이 결과를 궁합 계산에 사용하는 데 동의해요.":(test.sensitiveLabel?test.sensitiveLabel+"를 포함한 ":"")+"이 결과를 궁합 계산에 사용하는 데 동의해요."}</span></label>
      <button type="button" className="primary" disabled={!consent||busy} onClick={()=>void matching(true)}>동의하고 반영하기</button><button type="button" className="textbtn" disabled={busy} onClick={()=>{setAction(null);setConsent(false);}}>취소</button>
    </div>}
    {action==="delete"&&<div className="assessment-confirm" role="group" aria-label={selfSelected?"MBTI 유형 삭제 확인":"검사 결과 삭제 확인"}><p>{selfSelected?"직접 선택한 MBTI 유형을 삭제할까요? 공개 프로필과 추천에서도 사라져요.":recommendationEligible||matchingAvailable?"이 검사의 답변과 결과를 삭제할까요? 공개된 결과와 궁합 반영에서도 사라져요.":"이 설문의 답변과 결과를 삭제할까요? 공개한 결과도 사라져요."}</p><button type="button" className="secondary" disabled={busy} onClick={()=>void mutate("delete")}>삭제하기</button><button type="button" className="textbtn" disabled={busy} onClick={()=>setAction(null)}>취소</button></div>}
    {error&&<p role="alert" className="notice">{error}<button type="button" onClick={onBack}>목록 새로 확인</button></p>}
    {!selfSelected&&<Source test={test}/>}
  </section>;
}

function ShortIntro({mine,person,onSaved,onToast}:{person:string;mine:AssessmentState["intro"];onSaved:()=>void;onToast:(text:string)=>void}){
  const [editor,setEditor]=useState({draft:mine?.body??"",saved:mine?.body??""}),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const draft=editor.draft;
  const [confirm,setConfirm]=useState(false);const alive=useRef(true),lock=useRef(false);useEffect(()=>()=>{alive.current=false;},[]);
  useEffect(()=>{const saved=mine?.body??"";setEditor(previous=>({draft:previous.draft===previous.saved?saved:previous.draft,saved}));},[mine?.body]);
  async function save(remove=false){
    if(lock.current)return;lock.current=true;setBusy(true);setError("");
    try{
      let saved="";
      if(remove)await assessmentRpc("pajang_assessment_intro_delete",{p_person:person});
      else{
        const response=await assessmentRpc<{body?:unknown}|null>("pajang_assessment_intro_save",{p_person:person,p_body:draft});
        if(typeof response?.body!=="string")throw new Error("저장된 소개글을 확인하지 못했어요. 다시 시도해 주세요.");
        saved=response.body;
      }
      if(alive.current){setEditor({draft:saved,saved});setConfirm(false);onSaved();onToast(remove?"소개글을 삭제했어요.":"소개글을 저장했어요.");}
    }
    catch(cause){if(alive.current)setError(assessmentError(cause));}finally{lock.current=false;if(alive.current)setBusy(false);}
  }
  return <details className="assessment-intro"><summary>짧은 소개 {mine?"수정":"남기기"}</summary><p>내가 직접 남기는 소개예요. 저장하면 파장 회원에게 보여요.</p>
    <form onSubmit={event=>{event.preventDefault();void save();}}><label htmlFor="assessment-intro-body">짧은 소개</label><textarea id="assessment-intro-body" value={draft} rows={3} disabled={busy} maxLength={textInputMaxLength(draft,300)} onChange={event=>{const draft=event.target.value;setEditor(previous=>({...previous,draft}));}}/><span className="counter">{maskedTextLength(draft)} / 300</span>
    <button type="submit" className="secondary" disabled={busy||!draft.trim()||maskedTextLength(draft)>300||draft===editor.saved}>소개 저장</button>{mine&&<button type="button" className="textbtn" disabled={busy} onClick={()=>setConfirm(true)}>삭제</button>}</form>
    {confirm&&<div className="assessment-confirm"><p>소개글을 삭제할까요?</p><button className="secondary" disabled={busy} onClick={()=>void save(true)}>삭제하기</button><button className="textbtn" disabled={busy} onClick={()=>setConfirm(false)}>취소</button></div>}
    {error&&<p className="notice" role="alert">{error}</p>}
  </details>;
}

export function AssessmentHub({station,active,revision,onToast,onChanged,onMatches}:{station:Station;active:boolean;revision:number;onToast:(text:string)=>void;onChanged:()=>void;onMatches:()=>void}){
  const [state,setState]=useState<AssessmentState|null>(null),[error,setError]=useState("");
  const [loading,setLoading]=useState(false),[refresh,setRefresh]=useState(0),[category,setCategory]=useState<AssessmentCategory>("personality");
  const [selected,setSelected]=useState<{id:string;version:number;mode:"test"|"result";startWithQuestions?:boolean}|null>(null);
  const request=useRef(0);const person=station.me?.id??"";const previousPerson=useRef(person);
  const owner=useRef(person);owner.current=person;
  const categoryHost=useRef<HTMLDivElement|null>(null),categoryPanel=useRef<HTMLDivElement|null>(null),categoryControls=useRef<HTMLDivElement|null>(null);
  const categorySwipe=useRef<ReturnType<typeof attachHorizontalSwipe>|null>(null),scrollCategory=useRef(false);
  useEffect(()=>{
    if(!active||!person)return;
    let closed=false;const current=++request.current;setLoading(true);setError("");
    void assessmentRpc<AssessmentState>("pajang_assessments").then(next=>{if(!closed&&current===request.current)setState(next);}).catch(cause=>{if(!closed&&current===request.current)setError(assessmentError(cause));}).finally(()=>{if(!closed&&current===request.current)setLoading(false);});
    return()=>{closed=true;};
  },[active,person,revision,refresh]);
  useEffect(()=>{if(previousPerson.current===person)return;previousPerson.current=person;scrollCategory.current=false;setState(null);setSelected(null);setCategory("personality");setError("");},[person]);
  const reload=()=>setRefresh(value=>value+1);
  const test=state?.catalog.find(item=>item.id===selected?.id&&item.version===selected.version);
  const result=state?.results.find(item=>item.testId===test?.id&&item.version===test.version);
  const categories=assessmentCategories.filter(([id])=>id!=="adult"||state?.catalog.some(item=>assessmentCategory(item)==="adult"));
  const currentCategory=categories.some(([id])=>id===category)?category:"personality";
  const categoryIndex=categories.findIndex(([id])=>id===currentCategory);
  const browsing=Boolean(person)&&!(test&&selected?.mode==="test")&&!(test&&result&&selected?.mode==="result");
  function commitCategory(next:AssessmentCategory){
    if(next===currentCategory||!categories.some(([id])=>id===next))return;
    scrollCategory.current=true;setCategory(next);
  }
  function revealCategory(){
    const controls=categoryControls.current,host=categoryHost.current;if(!controls||!host)return;
    const bounds=controls.getBoundingClientRect();
    const mast=controls.ownerDocument.querySelector(".pajang-mast")?.getBoundingClientRect();
    const footer=controls.ownerDocument.querySelector(".station-nav")?.getBoundingClientRect();
    const top=Math.max(0,mast?.bottom??0),height=window.innerHeight||controls.ownerDocument.documentElement.clientHeight;
    const bottom=footer&&footer.height>0&&footer.top>height/2?Math.min(height,footer.top):height;
    if(bounds.top<top||bounds.bottom>bottom)host.scrollIntoView({block:"start",behavior:"auto"});
  }
  function chooseCategory(next:AssessmentCategory){
    categorySwipe.current?.cancel();
    if(next===currentCategory){revealCategory();return;}
    commitCategory(next);
  }
  const categoryState=useRef({person,active,browsing,category:currentCategory,categories,ready:Boolean(state),commitCategory});
  categoryState.current={person,active,browsing,category:currentCategory,categories,ready:Boolean(state),commitCategory};
  useEffect(()=>{
    const host=categoryHost.current;
    if(!host||!active||!browsing)return;
    const owner=person;
    const swipe=attachHorizontalSwipe(host,{
      order:()=>categoryState.current.categories.map(([id])=>id),
      getValue:()=>categoryState.current.category,
      onNavigate:(next:AssessmentCategory)=>categoryState.current.commitCategory(next),
      getSurface:()=>categoryPanel.current,
      getLabel:(value:AssessmentCategory)=>categoryState.current.categories.find(([id])=>id===value)?.[1]??"",
      isBlocked:()=>categoryState.current.person!==owner||!categoryState.current.active||!categoryState.current.browsing||!categoryState.current.ready,
      controls:{mouseButtons:true},
      scope:"category"
    });
    categorySwipe.current=swipe;
    return()=>{swipe();if(categorySwipe.current===swipe)categorySwipe.current=null;};
  },[person,active,browsing]);
  useEffect(()=>{
    if(!active||!browsing){scrollCategory.current=false;return;}
    if(!scrollCategory.current)return;
    scrollCategory.current=false;
    const frame=window.requestAnimationFrame(revealCategory);
    return()=>window.cancelAnimationFrame(frame);
  },[currentCategory,person,active,browsing]);
  function update(next:AssessmentResult|null){
    if(owner.current!==person)return;
    setState(previous=>previous?{...previous,results:[...previous.results.filter(item=>item.testId!==test?.id),...(next?[next]:[])]}:previous);
    if(!next){setSelected(null);onToast(result?.inputMethod==="self_selected"?"선택한 MBTI 유형을 삭제했어요.":"검사 답변과 결과를 삭제했어요.");}
    onChanged();reload();
  }
  if(!person)return <div className="empty"><h3>프로필을 만들고 검사를 시작해 보세요.</h3></div>;
  if(test&&selected?.mode==="test")return <Questionnaire key={person+test.id+test.version} test={test} person={person} previous={result} startWithQuestions={selected.startWithQuestions} onCancel={()=>setSelected(null)} onReload={()=>{setSelected(null);reload();}} onSaved={next=>{if(owner.current!==person)return;update(next);setSelected({id:test.id,version:test.version,mode:"result"});onToast(next.inputMethod==="self_selected"?"MBTI 유형을 나만 보기로 저장했어요.":"검사 결과를 나만 보기로 저장했어요.");}}/>;
  if(test&&result&&selected?.mode==="result")return <Result key={person+test.id+result.revision} test={test} result={result} person={person} onChanged={update} onRetake={()=>setSelected({...selected,mode:"test",startWithQuestions:result.inputMethod==="self_selected"})} onTypeChange={()=>setSelected({...selected,mode:"test",startWithQuestions:false})} onBack={()=>{setSelected(null);reload();}}/>;
  const catalog=(state?.catalog.filter(item=>currentCategory==="results"?state.results.some(row=>row.testId===item.id&&row.version===item.version):assessmentCategory(item)===currentCategory)??[]).sort((a,b)=>Number(!!b.typeProfile)-Number(!!a.typeProfile));
  return <section className="assessment-hub" aria-label="성향검사">
    <div className="assessment-hub-heading"><h2>성향검사</h2></div>
    <div className="assessment-categories pj-assessment-categories" role="group" aria-label="검사 종류" data-main-swipe="off">{categories.map(([id,label])=><button key={id} type="button" className="pj-assessment-category" aria-pressed={currentCategory===id} onClick={()=>chooseCategory(id)}>
      <img className="pj-assessment-category-image" src={visualMedia(assessmentImages[id])} alt="" loading="lazy" decoding="async"/>
      <span className="pj-assessment-category-label">{label}{id==="results"&&state&&<span className="pj-assessment-category-count">{" "+state.results.length}</span>}</span>
    </button>)}</div>
    <div className="assessment-category-browser" data-main-swipe="off" ref={categoryHost}>
    <div className="assessment-category-controls" ref={categoryControls}>
      <button type="button" className="assessment-category-prev" aria-label="이전 검사 종류" disabled={categoryIndex===0} onClick={()=>chooseCategory(categories[categoryIndex-1][0])}><I n="chevron" s={18}/></button>
      <span className="assessment-category-progress" role="status" aria-live="polite"><span>{categories[categoryIndex][1]}</span><span className="assessment-category-dots" aria-hidden="true">{categories.map(([id])=><i key={id} data-active={currentCategory===id?"true":"false"}/>)}</span><span className="pajang-screen-reader">{categoryIndex+1} / {categories.length}</span></span>
      <button type="button" className="assessment-category-next" aria-label="다음 검사 종류" disabled={categoryIndex===categories.length-1} onClick={()=>chooseCategory(categories[categoryIndex+1][0])}><I n="chevron" s={18}/></button>
    </div>
    <div className="assessment-category-viewport"><div className="assessment-category-panel" ref={categoryPanel}>
    {currentCategory==="adult"&&<p className="assessment-private-note">SM 성향을 알아보는 선택 검사예요. 저장과 공개에 각각 동의한 범위에서만 이용해요.</p>}
    {currentCategory==="clinical"&&<p className="assessment-private-note">{state?.catalog.some(item=>item.clinical&&separateCompatibility(item))?"마음 건강 답변과 세부 결과는 본인만 볼 수 있어요. 결과 화면에서 별도로 동의하면 궁합 계산에 반영할 수 있어요.":"마음 건강 검사 결과는 본인만 볼 수 있어요. 회원 추천이나 공개 프로필에는 사용하지 않아요."}</p>}
    {error&&<p className="notice" role="alert">{error}<button type="button" onClick={reload}>다시 시도</button></p>}
    {loading&&!state?<p className="assessment-loading" role="status">검사를 불러오고 있어요…</p>:null}
    <div className="assessment-grid">{catalog.map(item=>{const saved=state?.results.find(row=>row.testId===item.id&&row.version===item.version);const count=item.questions.filter(question=>question.required!==false).length;return <article className="assessment-card" key={item.id+item.version}>
      <button type="button" className="pj-assessment-open" aria-label={item.title+(saved?" 결과 보기":" 검사하기")} disabled={!saved&&item.enabled===false}
        onClick={()=>setSelected({id:item.id,version:item.version,mode:saved?"result":"test"})}><AssessmentArtwork test={item}/></button><div className="assessment-card-body">
      <div className="assessment-card-top">{assessmentEvidence(item)?<EvidenceBadge test={item}/>:<span className="assessment-category-label">{item.category}</span>}{saved&&<span className="assessment-privacy">{saved.shared&&!item.clinical?(item.enabled===false?"공개 일시 중단":"공개 중"):"결과 있음"}{separateCompatibility(item)&&saved.matchingEnabled?" · 궁합 반영 중":""}</span>}</div>
      <h3>{item.title}</h3><div className="assessment-card-meta"><span>{count}문항</span><span>약 {Math.max(2,Math.ceil(count/7))}분</span>{item.clinical&&<span>나만 보기</span>}</div>
      <button type="button" className={saved?"secondary":"primary"} disabled={!saved&&item.enabled===false} onClick={()=>setSelected({id:item.id,version:item.version,mode:saved?"result":"test"})}>{saved?"내 결과 보기":item.enabled===false?"잠시 쉬는 검사":"검사하기"}<I n="chevron" s={16}/></button>
      </div>
    </article>;})}</div>
    {!loading&&!error&&currentCategory==="results"&&!catalog.length&&<div className="empty"><h3>아직 저장한 검사 결과가 없어요.</h3><p>관심 있는 검사부터 하나씩 시작해 보세요.</p><button className="secondary" onClick={()=>chooseCategory("personality")}>검사 고르기</button></div>}
    </div></div>
    </div>
    {state&&<><button className="assessment-find secondary" type="button" onClick={onMatches}>나와 어울리는 사람 보기</button><ShortIntro key={person} person={person} mine={state.intro} onSaved={reload} onToast={onToast}/></>}
  </section>;
}

export function PeerAssessments({person,viewer,revision=0}:{person:string;viewer:string;revision?:number}){
  const [state,setState]=useState<AssessmentPeer|null>(null),[error,setError]=useState("");
  const [reload,setReload]=useState(0);
  useEffect(()=>{let alive=true;setState(null);setError("");void assessmentRpc<AssessmentPeer>("pajang_assessment_peer",{p_peer:person}).then(next=>{if(alive)setState(next);}).catch(cause=>{if(alive)setError(assessmentError(cause));});return()=>{alive=false;};},[person,viewer,revision,reload]);
  if(error)return <p className="assessment-peer-error">공개 성향을 불러오지 못했어요. <button className="textbtn" onClick={()=>setReload(value=>value+1)}>다시 시도</button></p>;
  if(!state)return null;
  const clinical=new Set([...clinicalTestIds,...(state.catalog??[]).filter(item=>item.clinical).map(item=>item.id),
    ...state.results.filter(item=>item.clinical).map(item=>item.testId)]);
  const publicResults=state.results.filter(row=>!clinical.has(row.testId));
  return <section className="assessment-peer" aria-label="공개 성향과 비교">{state.match&&<MatchSummary value={state.match} detailed/>}<h3>공개한 성향</h3>
    {state.intro?.body&&<p className="assessment-peer-intro">{state.intro.body}</p>}
    {!publicResults.length?<p className="preference-help">아직 공개한 검사 결과가 없어요.</p>:publicResults.map(row=>{
      const definition=state.catalog?.find(item=>item.id===row.testId&&item.version===row.version);
      const display=definition??{dimensions:row.dimensions??[],clinical:false,typeProfile:row.typeProfile,evidence:row.evidence,recommendationEligible:row.recommendationEligible,compatibility:row.compatibility};
      const selfSelected=row.inputMethod==="self_selected";
      return <details key={row.testId} className="assessment-peer-test">
        <summary>{selfSelected?"직접 선택한 MBTI":definition?.title??row.title??row.scores.map(score=>score.label).join(" · ")}</summary>
        {!selfSelected&&<EvidenceBadge test={display}/>}
        {!selfSelected&&display.evidence?.note&&<p className="assessment-evidence-note">{display.evidence.note}</p>}
        <AssessmentScores test={display} result={row}/>
        {display.recommendationEligible===false&&<p className="assessment-recommendation-note">{display.compatibility?.available?"공개와 궁합 반영은 각각 동의한 범위에서 이용해요.":"공개해도 사람 추천 점수에는 사용하지 않아요."}</p>}
        {!selfSelected&&row.source&&<p className="assessment-source"><a href={row.source.url} target="_blank" rel="noopener noreferrer">{row.source.name}</a></p>}
      </details>;
    })}
  </section>;
}
