import {useEffect,useRef,useState} from "react";
import {pollWhileVisible} from "../lib/visible-poll";
import {badges,type Station} from "../lib/station";
import {CharacterPortrait} from "./profile-character";
import GenderSwitch,{type Gender} from "./gender-switch";
import {I} from "./icons";

// Value compatibility is one number shared by the first slide, the two boards
// and the profile sheet: the share of the days both of us answered the balance
// with the same side. A pair with no answered day in common has no percentage,
// so the badge quietly stays away instead of inventing 0%.
export type MatchInfo = {percent:number|null;common:number};

export function MatchBadge({percent,common,quiet=false}:{percent:number|null|undefined;common?:number}){
  if(percent===null||percent===undefined) return null;
  const count=common??0;
  return <span className={"match-badge"+(quiet?" quiet":"")} title={count?`함께 답한 질문 ${count}개 기준`:"가치관 궁합"}>
    <I n="heart" s={12}/><span>가치관 <b>{percent}%</b> 일치</span>
    <em>{count}문항</em>
  </span>;
}

export type MatchPerson = {
  id:string; name:string; region:string; interest:string; gender?:string|null;
  avatarId?:number; sent:boolean; received:boolean;
  match:number|null; matchCommon:number;
  commonTests?:number;
  reasons?:{id:string;label:string;mine:number;peer:number;min:number;max:number;testId:string;testTitle:string}[];
  activity?:{kind:string; text:string; day?:string|null; at?:string};
};
type Board = {day:string; windowDays:number; items:MatchPerson[]; total:number; next:number|null};

async function rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
  const db=await window.OjjudaGetClient();
  const {data,error}=await db.rpc(name,args);
  if(error)throw Object.assign(new Error(error.message),{code:error.code});
  return data as T;
}
const message=(cause:unknown,fallback:string)=>
  cause instanceof Error&&cause.message?cause.message:fallback;

const DAY=86400000;
function when(at?:string){
  if(!at) return "";
  const stamp=Date.parse(at);
  if(Number.isNaN(stamp)) return "";
  const days=Math.floor((Date.now()-stamp)/DAY);
  if(days<=0) return "오늘 활동";
  if(days===1) return "어제 활동";
  if(days<7) return days+"일 전 활동";
  return at.slice(0,10).replaceAll("-",".")+" 활동";
}
function activityLine(person:MatchPerson){
  const activity=person.activity;
  const text=(activity?.text??"").trim();
  if(!activity) return "";
  if(activity.kind==="assessment") return text;
  if(activity.kind==="intro") return text?`자기소개 · ${text}`:"자기소개를 새로 남겼어요.";
  if(activity.kind==="answer") return text?`지난 질문 · ${text}`:"지난 질문에 답변을 남겼어요.";
  return text?`속마음 · ${text}`:"오늘의 밸런스에 답했어요.";
}

type Props = {
  station:Station; active:boolean; revision:number;
  onPeople:(items:MatchPerson[])=>void;
  onProfile:(person:MatchPerson)=>void;
  onSignal:(person:MatchPerson)=>void;
  onChat:(id:string)=>void;
  onNext?:()=>void;
  onAssessments?:()=>void;
};

export function MatchPeopleFeed({station,active,revision,onPeople,onProfile,onSignal,onChat,onNext,onAssessments}:Props){
  const [mode,setMode]=useState<"assessments"|"answers">("assessments");
  const [gender,setGender]=useState<Gender>("all");
  const [order,setOrder]=useState<"match"|"latest">("match");
  const [items,setItems]=useState<MatchPerson[]>([]);
  const [meta,setMeta]=useState<{total:number;next:number|null}|null>(null);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const request=useRef(0);
  const itemsRef=useRef<MatchPerson[]>([]);
  const reload=useRef<()=>void>(()=>{});
  const more=useRef<(offset:number)=>void>(()=>{});

  useEffect(()=>{
    let closed=false;
    const current=++request.current;
    let reading=false;
    function read(append:boolean,offset=0){
      if(reading)return;
      reading=true;
      setPending(true);
      void rpc<Board>(mode==="assessments"?"pajang_assessment_matches":"pajang_match_people",{p_gender:gender,p_offset:offset,...(mode==="answers"?{p_order:order}:{})})
        .then(next=>{
          if(closed||current!==request.current) return;
          const rows=append?[...itemsRef.current,...next.items]:next.items;
          itemsRef.current=rows;
          setItems(rows);onPeople(rows);
          setMeta({total:next.total,next:next.next});setError("");
        }).catch(cause=>{
          if(closed||current!==request.current) return;
          if(!append){itemsRef.current=[];setItems([]);onPeople([]);}
          setError(message(cause,"활동 회원을 불러오지 못했어요."));
        }).finally(()=>{
          reading=false;
          if(!closed&&current===request.current) setPending(false);
        });
    }
    reload.current=()=>read(false);
    more.current=offset=>read(true,offset);
    itemsRef.current=[];setItems([]);setMeta(null);onPeople([]);
    if(active) read(false);
    const stop=pollWhileVisible(()=>{if(active) read(false);},60000);
    return ()=>{closed=true;stop();};
  },[active,mode,gender,order,revision,station.day,station.me?.id]);

  return <section id="matches" className="feedsection match-board" aria-label="나와 어울리는 사람">
    <div className="match-head">
      <div className="sectiontitle history-head">
        <div className="history-heading"><h2>나와 어울리는 사람</h2></div>
      </div>
      <p className="match-lead">{mode==="assessments"?"서로 공개한 검사 결과가 가까운 회원을 보여드려요.":"함께 답한 질문에서 같은 선택을 한 정도를 비교해요."}</p>
    </div>
    <div className="assessment-match-mode" role="group" aria-label="추천 기준">
      <button type="button" aria-pressed={mode==="assessments"} onClick={()=>setMode("assessments")}>성향 추천</button>
      <button type="button" aria-pressed={mode==="answers"} onClick={()=>setMode("answers")}>답변 비교</button>
    </div>
    <div className="pj-filter-row">
      <GenderSwitch value={gender} onChange={setGender}/>
      {mode==="answers"&&<label className="sort"><select aria-label="활동 회원 정렬" value={order}
        onChange={event=>setOrder(event.target.value as "match"|"latest")}>
        <option value="match">궁합순</option><option value="latest">최근 활동순</option>
      </select><I n="chevron" s={13}/></label>}
    </div>
    {error?<p className="notice" role="alert">{error}<button onClick={()=>reload.current()}>다시 시도</button></p>:null}
    {pending&&!items.length?<div className="cardgrid" aria-busy="true">
      {[0,1,2].map(index=><div className="answer-skeleton" key={index} aria-hidden="true"><i/><i/><i/><i/></div>)}</div>:null}
    {!!items.length&&<div className="cardgrid" aria-busy={pending}>
      {items.map(item=>{
        const matched=item.sent&&item.received;
        const line=activityLine(item);
        return <article key={item.id} className="answercard matchcard">
          <button type="button" className="person" onClick={()=>onProfile(item)}>
            <CharacterPortrait id={item.avatarId} gender={item.gender}/>
            <span><strong>{item.name}</strong><small>{[item.region,badges(item.interest).name].filter(Boolean).join(" · ")}</small></span>
          </button>
          <div className="match-line">
            {mode==="assessments"?<span className="assessment-match-shared">함께 공개한 검사 {item.commonTests??0}개</span>:item.match!=null
              ?<MatchBadge percent={item.match} common={item.matchCommon}/>
              :<span className="match-badge empty">아직 비교 전</span>}
          </div>
          {line?<p className="quote match-activity">{line}</p>:null}
          {mode==="assessments"&&!!item.reasons?.length&&<div className="assessment-match-reasons">{item.reasons.slice(0,3).map(reason=><span key={reason.testId+reason.id}>{reason.label} · 나 {Number(reason.mine.toFixed(1))} / 상대 {Number(reason.peer.toFixed(1))}점</span>)}</div>}
          <div className="answer-foot">
            <time className="match-when" dateTime={item.activity?.at}>{when(item.activity?.at)}</time>
            <button type="button" className={"sendlink "+(item.sent?"issent":"")}
              disabled={!matched&&(item.sent||(station.remaining===0&&!station.purchasingEnabled))}
              onClick={()=>matched?onChat(item.id):onSignal(item)}>
              <span><I n={matched?"chat":item.sent?"check":"signal"} s={17}/>{matched?"대화하기":item.sent?"보낸 신호":item.received?"신호 수락하기":"신호 보내기"}</span>
            </button>
          </div>
        </article>;
      })}
    </div>}
    {!pending&&!items.length&&!error?<div className="empty">
      <span className="emptyicon" aria-hidden="true"><I n="wave" s={22}/></span>
      <h3>{mode==="assessments"?"아직 비교할 공개 성향이 없어요":gender==="all"?"아직 최근에 활동한 회원이 없어요":"최근 활동한 회원 중 이 조건에 맞는 분이 없어요"}</h3>
      <p>{mode==="assessments"?"검사를 마친 뒤 결과를 공개하면, 같은 검사를 공개한 회원과 연결해 드려요.":"옆으로 넘기면 오늘의 질문으로 이어져요."}</p>
      {mode==="assessments"&&onAssessments&&<button type="button" className="secondary assessment-empty-start" onClick={onAssessments}>성향검사 시작하기</button>}
    </div>:null}
    {meta?.next!=null&&<button type="button" className="secondary history-more" disabled={pending}
      onClick={()=>more.current(meta.next??0)}>
      더 보기<I n="chevron" s={16}/></button>}
    {onNext&&<button type="button" className="textbtn match-next" onClick={onNext}>
      오늘의 질문 보기<I n="right" s={15}/></button>}
    <p className="balance-foot">{mode==="assessments"?"공개한 성격·관계 검사만 추천에 사용해요. 검사별 비중을 같게 두고 응답 경향이 가까운 순으로 비교하며, 연애 성공률을 예측하지 않아요.":"만 19세 이상 파장 회원만 볼 수 있어요. 두 사람이 함께 답한 질문만 비교해요."}</p>
  </section>;
}

// The profile sheet shows the same number for the one person it is about.
export function PeerMatch({peer}:{peer:string}){
  const [info,setInfo]=useState<MatchInfo|null>(null);
  useEffect(()=>{
    let closed=false;
    setInfo(null);
    void rpc<MatchInfo>("pajang_match_of",{p_peer:peer})
      .then(next=>{if(!closed)setInfo(next);})
      .catch(()=>{if(!closed)setInfo(null);});
    return()=>{closed=true;};
  },[peer]);
  if(!info) return null;
  if(info.percent==null) return <p className="match-sheet-note">아직 함께 답한 질문이 없어 비교 전이에요.</p>;
  return <p className="match-sheet"><MatchBadge percent={info.percent} common={info.common}/></p>;
}
