import {useEffect,useRef,useState} from "react";
import {pollWhileVisible} from "../lib/visible-poll";
import {badges,type Station} from "../lib/station";
import {CharacterPortrait} from "./profile-character";
import GenderSwitch,{type Gender} from "./gender-switch";
import {I} from "./icons";
import MatchStarter from "./match-starter";
import type {MatchScore} from "../lib/match-starter";
import {PersonCover,type BackgroundPhoto} from "./card-background";

// Value compatibility is one number shared by the first slide, the two boards
// and the profile sheet: the share of the days both of us answered the balance
// with the same side. A pair with no answered day in common has no percentage,
// so the badge quietly stays away instead of inventing 0%.
export function MatchBadge({percent,quiet=false}:{percent:number|null|undefined;quiet?:boolean}){
  if(percent===null||percent===undefined) return null;
  return <span className={"match-badge"+(quiet?" quiet":"")} title="가치관 궁합">
    <I n="heart" s={12}/><span>가치관 <b>{percent}%</b> 일치</span>
  </span>;
}

export type MatchPerson = MatchScore&{
  id:string; name:string; region:string; interest:string; gender?:string|null;
  avatarId?:number; sent:boolean; received:boolean;
  match:number|null; matchCommon:number;
  answerPercent?:number|null;answerCommon?:number;answerSame?:number;assessmentSimilarity?:number|null;
  commonTests?:number;
  reasons?:{id:string;label:string;peerLabel?:string;mode?:string;mine:number;peer:number;min:number;max:number;testId:string;testTitle:string}[];
  activity?:{kind:string; text:string; day?:string|null; at?:string};
};
type Board = {day:string; windowDays:number; items:MatchPerson[]; total:number; next:number|null};

export function MatchSummary({value,detailed=false}:{value:MatchScore;detailed?:boolean}){
  const known=Number.isFinite(value.combinedScore)&&value.scoreStatus!=="unknown";
  if(!known&&!value.scoreStatus)return null;
  const direction=value.directionalScores;
  const hasDirections=known&&detailed&&direction&&typeof direction.mine==="number"&&typeof direction.peer==="number"
    &&Number.isFinite(direction.mine)&&Number.isFinite(direction.peer)&&direction.mine>=0&&direction.mine<=100&&direction.peer>=0&&direction.peer<=100;
  return <><div className={"match-line assessment-combined"+(!known?" is-unknown":"")} aria-label="인연점수">
    {known?<div className="assessment-combined-score"><span>인연점수{value.scoreStatus==="provisional"&&<em className="match-score-provisional">잠정</em>}</span><strong>{Math.round(value.combinedScore!)}<small>점</small></strong></div>
      :<div className="match-score-unknown"><I n="wave" s={24}/><span>알아가는 중</span></div>}
  </div>{hasDirections&&<div className="assessment-peer-comparison" aria-label="양쪽 입장의 궁합">
    <div><p><strong>내 입장</strong> {Math.round(direction.mine!)}점 · <strong>상대 입장</strong> {Math.round(direction.peer!)}점</p>
    <small>오쭈다 소개팅의 계산 기준으로 살펴본 참고 점수예요. 실제 감정이나 관계의 성공 확률을 뜻하지 않아요.</small></div>
  </div>}</>;
}

async function rpc<T>(name:string,args:Record<string,unknown>,signal?:AbortSignal):Promise<T>{
  const db=await window.OjjudaGetClient();
  const query=db.rpc(name,args);
  const {data,error}=await (signal&&typeof query.abortSignal==="function"?query.abortSignal(signal):query);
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
type Props = {
  station:Station; active:boolean; revision:number;
  onPeople:(items:MatchPerson[])=>void;
  onProfile:(person:MatchPerson)=>void;
  onSignal:(person:MatchPerson)=>void;
  onCancelSignal:(id:string)=>void;
  onChat:(id:string)=>void;
  onNext?:()=>void;
  onToday?:()=>void;
  onAssessments?:()=>void;
  onChanged?:()=>void;
};

export function MatchPeopleFeed({station,active,revision,onPeople,onProfile,onSignal,onCancelSignal,onChat,onNext,onToday,onAssessments,onChanged}:Props){
  const [gender,setGender]=useState<Gender>("all");
  const [items,setItems]=useState<MatchPerson[]>([]);
  const [meta,setMeta]=useState<{total:number;next:number|null}|null>(null);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const request=useRef(0);
  const itemsRef=useRef<MatchPerson[]>([]);
  const dataScope=useRef("");
  const scope=JSON.stringify([station.authenticated?station.me?.id??"":"",station.day,gender,revision]);
  const reload=useRef<()=>void>(()=>{});
  const more=useRef<(offset:number)=>void>(()=>{});
  const [covers,setCovers]=useState<{owner:string;photos:Record<string,BackgroundPhoto>}>({owner:"",photos:{}});
  const coverOwner=station.authenticated?station.me?.id??"":"";
  const coverIds=items.map(item=>item.id).join("/");

  useEffect(()=>{
    let closed=false,sequence=0;
    if(!active||!coverOwner||!coverIds){setCovers({owner:coverOwner,photos:{}});return;}
    const ids=coverIds.split("/");
    async function read(){
      if(document.hidden)return;
      const current=++sequence;
      try{
        const groups=[];
        for(let i=0;i<ids.length;i+=100)groups.push(ids.slice(i,i+100));
        const results=await Promise.all(groups.map(p_people=>rpc<{person:string;photo:BackgroundPhoto}[]>("pajang_card_backgrounds",{p_people})));
        if(closed||current!==sequence)return;
        const photos:Record<string,BackgroundPhoto>={};
        for(const result of results)for(const row of Array.isArray(result)?result:[]){
          if(ids.includes(row.person)&&row.photo?.path?.startsWith(row.person+"/"))photos[row.person]=row.photo;
        }
        setCovers({owner:coverOwner,photos});
      }catch{
        if(!closed&&current===sequence)setCovers({owner:coverOwner,photos:{}});
      }
    }
    const visibility=()=>{
      if(document.hidden){sequence++;setCovers({owner:coverOwner,photos:{}});}
      else void read();
    };
    void read();
    const stop=pollWhileVisible(()=>void read(),60000);
    document.addEventListener("visibilitychange",visibility);
    return()=>{closed=true;sequence++;stop();document.removeEventListener("visibilitychange",visibility);};
  },[active,coverOwner,coverIds,revision]);

  useEffect(()=>{
    let closed=false;
    const current=++request.current;
    let reading=false,expanded=false,controller:AbortController|null=null;
    if(dataScope.current!==scope){
      dataScope.current=scope;itemsRef.current=[];setItems([]);setMeta(null);onPeople([]);setError("");
    }
    if(!active){setPending(false);return;}

    function read(append:boolean,offset=0){
      if(reading)return;
      reading=true;
      setPending(true);
      controller=new AbortController();
      const signal=controller.signal;
      let timer:ReturnType<typeof setTimeout>;
      const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{
        controller?.abort();reject(new Error("연결이 지연되고 있어요."));
      },12000);});
      void Promise.race([rpc<Board>("pajang_assessment_matches",{p_gender:gender,p_offset:offset},signal),timeout])
        .then(next=>{
          if(closed||current!==request.current) return;
          const rows=append?[...new Map([...itemsRef.current,...next.items].map(item=>[item.id,item])).values()]:next.items;
          expanded=append;
          itemsRef.current=rows;
          setItems(rows);onPeople(rows);
          setMeta({total:next.total,next:next.next});setError("");
        }).catch(cause=>{
          if(closed||current!==request.current) return;
          if(!append&&!itemsRef.current.length){setItems([]);onPeople([]);}
          setError(message(cause,"활동 회원을 불러오지 못했어요."));
        }).finally(()=>{
          clearTimeout(timer);controller=null;reading=false;
          if(!closed&&current===request.current) setPending(false);
        });
    }
    reload.current=()=>read(false);
    more.current=offset=>read(true,offset);
    read(false);
    // Keep the member's place while reading additional pages. A first-page
    // background refresh would otherwise discard every loaded later page.
    const stop=pollWhileVisible(()=>{if(active&&!expanded) read(false);},60000);
    return ()=>{closed=true;controller?.abort();stop();};
  },[active,scope]);

  const visibleItems=dataScope.current===scope?items:[];
  const waiting=active&&(pending||dataScope.current!==scope);
  return <section id="matches" className="feedsection match-board" aria-label="나와 어울리는 사람">
    <div className="match-head">
      <div className="sectiontitle history-head">
        <div className="history-heading"><h2>나와 어울리는 사람</h2></div>
      </div>
    </div>
    {station.me&&<MatchStarter key={station.me.id} person={station.me.id} active={active} onChanged={()=>{if(onChanged)onChanged();else reload.current();}}/>}
    <div className="pj-filter-row">
      <GenderSwitch value={gender} onChange={setGender}/>
    </div>
    {!!visibleItems.length&&<p className="pj-signal-hint">신호를 누르면 1개를 사용해 바로 보내요.</p>}
    {dataScope.current===scope&&error?<p className="notice" role="alert">{error}<button onClick={()=>reload.current()}>다시 시도</button></p>:null}
    {waiting&&!visibleItems.length?<p className="notice" role="status">추천할 사람을 불러오는 중이에요…</p>:null}
    {!!visibleItems.length&&<div className="cardgrid" aria-busy={waiting}>
      {visibleItems.map(item=>{
        const matched=item.sent&&item.received;
        return <article key={item.id} className="answercard matchcard pj-visual-person" data-person={item.id}>
          <PersonCover key={coverOwner+"/"+item.id} photo={active&&covers.owner===coverOwner?covers.photos[item.id]:null} interest={item.interest}/>
          <span className="pj-person-interest">{badges(item.interest).name}</span>
          <div className="pj-person-content">
            <button type="button" className="person" onClick={()=>onProfile(item)}>
              <CharacterPortrait id={item.avatarId} gender={item.gender}/>
              <span><strong>{item.name}</strong><small>{[item.region,badges(item.interest).name].filter(Boolean).join(" · ")}</small></span>
            </button>
            <MatchSummary value={item}/>
            <div className="answer-foot">
              <time className="match-when" dateTime={item.activity?.at}>{when(item.activity?.at)}</time>
              <button type="button" className={"sendlink "+(item.sent?"issent":"")}
                disabled={!matched&&!item.sent&&station.remaining===0&&!station.purchasingEnabled}
                onClick={()=>matched?onChat(item.id):item.sent?onCancelSignal(item.id):onSignal(item)}>
                <span><I n={matched?"chat":item.sent?"check":"signal"} s={17}/>{matched?"대화하기":item.sent?"보낸 신호 취소":item.received?"신호 수락하기":"신호 보내기"}</span>
              </button>
            </div>
          </div>
        </article>;
      })}
    </div>}
    {!waiting&&!visibleItems.length&&!error?<div className="empty">
      <span className="emptyicon" aria-hidden="true"><I n="wave" s={22}/></span>
      <h3>아직 추천할 회원이 없어요</h3>
      <p>오늘의 질문에 답하고 성향검사를 완료해 보세요. 추천은 조건에 맞는 회원이 있을 때 갱신돼요.</p>
      <p className="pj-signal-hint">정확한 추천 시간은 정해져 있지 않아요. 서로 신호를 보낸 경우에만 대화가 열려요.</p>
      {onToday&&<button type="button" className="secondary assessment-empty-start" onClick={onToday}>오늘의 질문 답하기</button>}
      {onAssessments&&<button type="button" className="secondary assessment-empty-start" onClick={onAssessments}>성향검사 시작하기</button>}
    </div>:null}
    {dataScope.current===scope&&meta?.next!=null&&<button type="button" className="secondary history-more" disabled={pending}
      onClick={()=>more.current(meta.next??0)}>
      더 보기<I n="chevron" s={16}/></button>}
    {onNext&&<button type="button" className="textbtn match-next" onClick={onNext}>
      오늘의 질문 보기<I n="right" s={15}/></button>}
  </section>;
}
