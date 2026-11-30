import {useEffect,useRef,useState} from "react";
import {pollWhileVisible} from "../lib/visible-poll";
import {badges,type Station} from "../lib/station";
import {CharacterPortrait} from "./profile-character";
import GenderSwitch,{type Gender} from "./gender-switch";
import {I} from "./icons";
import {MatchBadge} from "./match";
import catalogue from "../../content/balance-365.json";

type Question = {index:number; kind:"가치관"|"심리"; category:string; prompt:string; choices:string[]; notes?:string[]};
export type BalancePerson = {
  id:string; name:string; region:string; interest:string; gender?:string|null;
  avatarId?:number; sent:boolean; received:boolean;
};
export type BalanceChoice = {choice?:number|null; skipped?:boolean; reason?:string; at?:string};
export type BalanceDay = {
  day:string; questionIndex:number; today:string;
  mine:BalanceChoice;
  total:number; skipped:number;
  choices:{index:number; count:number}[];
  same:{count:number; items:BalancePerson[]};
  other:{count:number; items:BalancePerson[]};
  remaining:number;
};
export type BalanceFeedItem = BalancePerson & {choice:number; reason:string; at:string;
  match?:number|null; matchCommon?:number};
type Feed = {day:string; questionIndex:number; mine:{choice?:number|null}; items:BalanceFeedItem[]; total:number; next:number|null};
export type Side = "all"|"same"|"other";

const questions=catalogue as Question[];
const byIndex=new Map(questions.map(question=>[question.index,question]));
const letter=(index:number)=>String.fromCharCode(65+index);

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
};

export function BalanceHero({station,active,onToast,onBuySignals,onPastQuestions,onSuggestion,onNearby,onShowSide,onVoted,onSetup}:HeroProps){
  const today=station.day;
  const [data,setData]=useState<BalanceDay|null>(null);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [editing,setEditing]=useState(false);
  const [reason,setReason]=useState("");
  const revision=useRef(0);

  useEffect(()=>{
    if(!active||!station.me) return;
    let closed=false;
    const current=++revision.current;
    void rpc<BalanceDay>("pajang_balance_day",{p_day:today}).then(next=>{
      if(closed||current!==revision.current) return;
      setData(next);setError("");setReason(next.mine?.reason??"");
    }).catch(cause=>{
      if(closed||current!==revision.current) return;
      setData(null);setError(message(cause,"오늘의 밸런스를 불러오지 못했어요."));
    });
    const stop=pollWhileVisible(()=>{
      void rpc<BalanceDay>("pajang_balance_day",{p_day:today}).then(next=>{
        if(!closed&&current===revision.current&&!document.hidden) setData(next);
      }).catch(()=>{});
    },60000);
    return ()=>{closed=true;stop();};
  },[active,today,station.me]);

  async function record(choice:number|null,skip=false,line?:string){
    if(pending) return;
    setPending(true);setError("");
    try{
      const next=await rpc<BalanceDay>("pajang_balance_vote",
        {p_day:today,p_choice:skip?null:choice,p_skip:skip,p_reason:line??""});
      setData(next);setEditing(false);setReason(next.mine?.reason??"");
      onVoted(skip?null:(next.mine?.choice??null));
      onToast(skip?"이번 선택은 건너뛰었어요.":(line?"속마음을 남겼어요.":"선택을 저장했어요."));
    }catch(cause){
      setError(message(cause,"선택을 저장하지 못했어요."));
    }finally{
      setPending(false);
    }
  }

  const question=data?byIndex.get(data.questionIndex):undefined;
  const choices=question?.choices??[];
  const total=data?.total??0;
  const mine=data?.mine?.choice??null;
  const voted=mine!==null&&mine!==undefined;
  const skipped=Boolean(data?.mine?.skipped);
  const counts=new Map((data?.choices??[]).map(row=>[row.index,row.count]));
  const percent=(index:number)=>total?Math.round((counts.get(index)??0)/total*100):0;
  const kind=question?.kind??"가치관";

  return <section className="letter-hero balance-hero" aria-label={"오늘의 "+kind}>
    <div className="letter-copy">
      <div className="letter-date">
        <span className="letter-date-name">오늘의 {kind}</span>
        <time dateTime={today}>{today.replaceAll("-",".")}{question?` · ${question.category}`:""}</time>
        <Budget station={station} onBuySignals={onBuySignals}/>
      </div>
      {!station.me?<div className="balance-join">
        <p>오늘의 {kind}는 파장에 참여하면 바로 열려요. 하루 한 가지 질문에 답하고, 같은 선택을 한 사람과 신호를 나눠 보세요.</p>
        <button type="button" className="primary wide" onClick={onSetup}>파장에 참여하기<I n="arrow" s={17}/></button>
      </div>:error&&!data?<p className="notice" role="alert">{error}<button onClick={()=>setError("")}>닫기</button></p>:
        !question?<div className="balance-skeleton" aria-hidden="true"><i/><i/><i/></div>:
        <>
          <h1>{question.prompt}</h1>
          {!voted&&!skipped||editing?<>
            <div className="balance-choices" role="group" aria-label="선택지">
              {choices.map((choice,index)=><button key={choice} type="button" className="balance-choice"
                disabled={pending} aria-pressed={voted&&mine===index} onClick={()=>void record(index)}>
                <em>{letter(index)}</em><span>{choice}</span>
              </button>)}
            </div>
            <div className="balance-skiprow">
              <button type="button" className="textbtn" disabled={pending} onClick={()=>void record(null,true)}>건너뛰기</button>
              {editing&&<button type="button" className="textbtn" disabled={pending} onClick={()=>setEditing(false)}>취소</button>}
            </div>
          </>:<>
            <div className="balance-results">
              {choices.map((choice,index)=>{
                const value=percent(index);
                return <div key={choice} className={"balance-row"+(mine===index?" mine":"")}>
                  <div className="balance-label">
                    <span><em>{letter(index)}</em>{choice}{mine===index&&<b className="balance-mine">내 선택</b>}</span>
                    <b>{value}%</b>
                  </div>
                  <div className="balance-bar" aria-hidden="true"><i style={{width:value+"%"}}/></div>
                  <small>{counts.get(index)??0}명</small>
                </div>;
              })}
            </div>
            {question.notes&&voted&&question.notes[mine]?
              <p className="balance-read"><span>{letter(mine)}를 고른 사람</span>{question.notes[mine]}</p>:null}
            {voted?<div className="balance-follow">
              <form className="balance-reason" onSubmit={event=>{event.preventDefault();void record(mine,false,reason);}}>
                <label className="pajang-screen-reader" htmlFor="balance-reason">한 줄 속마음</label>
                <input id="balance-reason" maxLength={80} value={reason} placeholder="한 줄 속마음 (선택)"
                  onChange={event=>setReason(event.target.value)} disabled={pending}/>
                <button type="submit" className="textbtn"
                  disabled={pending||reason.trim()===(data?.mine?.reason??"").trim()}>남기기</button>
              </form>
              {!!data?.mine?.reason&&<p className="balance-myreason">내 속마음 · {data.mine.reason}</p>}
            </div>:null}
            <div className="balance-actions">
              <button type="button" className="textbtn" disabled={pending} onClick={()=>setEditing(true)}>
                {skipped?"다시 고르기":"선택 바꾸기"}
              </button>
              <span className="balance-total" role="status">{total}명 참여</span>
            </div>
            {voted?<div className="balance-sides">
              <button type="button" onClick={()=>onShowSide("same")}>같은 선택 <b>{data?.same.count??0}</b>명<I n="right" s={13}/></button>
              <button type="button" onClick={()=>onShowSide("other")}>다른 선택 <b>{data?.other.count??0}</b>명<I n="right" s={13}/></button>
            </div>:null}
          </>}
        </>}
      {error&&data?<p className="notice" role="alert">{error}</p>:null}
    </div>
    {/* 바로가기 메뉴: 질문 박스와 답변 박스 사이의 한 줄 구획. 세 버튼은 같은
        폭으로 나뉘고, 자기 연한 틴트 위에 놓여 두 박스를 갈라 준다. */}
    <nav className="today-actions" aria-label="바로가기 메뉴">
      <button type="button" className="past-questions-open" aria-haspopup="dialog" disabled={!station.me}
        onClick={onPastQuestions}><I n="clock" s={16}/>지난 질문</button>
      <button type="button" className="question-suggest" aria-haspopup="dialog" disabled={!station.me}
        onClick={onSuggestion}><I n="chat" s={17}/><span>이 질문 어때요?</span></button>
      <button type="button" className="mobile-near" onClick={onNearby}><I n="radar" s={16}/>내 주변</button>
    </nav>
  </section>;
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
};

export function BalanceFeed({station,active,revision,side,onSide,onToast,onPeople,onProfile,onSignal,onChat,onGuide}:FeedProps){
  const [gender,setGender]=useState<Gender>("all");
  const [order,setOrder]=useState<"latest"|"local"|"match">("latest");
  const [items,setItems]=useState<BalanceFeedItem[]>([]);
  const [meta,setMeta]=useState<{day:string;questionIndex:number;mine:{choice?:number|null};total:number;next:number|null}|null>(null);
  // My own row is never listed by the feed. The day's payload tells whether I
  // voted and what I wrote, so the deck can keep my card on top of my own page.
  const [mineRow,setMineRow]=useState<BalanceChoice|null>(null);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const request=useRef(0);
  const itemsRef=useRef<BalanceFeedItem[]>([]);
  const reload=useRef<()=>void>(()=>{});

  useEffect(()=>{
    let closed=false;
    const current=++request.current;
    function read(append:boolean,offset=0){
      setPending(true);
      void rpc<Feed>("pajang_balance_feed",{p_gender:gender,p_side:side,p_order:order,p_offset:offset})
        .then(next=>{
          if(closed||current!==request.current) return;
          const rows=append?[...itemsRef.current,...next.items]:next.items;
          itemsRef.current=rows;
          setItems(rows);onPeople(rows);
          setMeta(next);setError("");
        }).catch(cause=>{
          if(closed||current!==request.current) return;
          if(!append){itemsRef.current=[];setItems([]);onPeople([]);}
          setError(message(cause,"모두의 선택을 불러오지 못했어요."));
        }).finally(()=>{
          if(!closed&&current===request.current) setPending(false);
        });
    }
    function readMine(){
      void rpc<BalanceDay>("pajang_balance_day",{p_day:station.day}).then(next=>{
        if(closed||current!==request.current) return;
        setMineRow(next.mine??null);
      }).catch(()=>{});
    }
    reload.current=()=>{read(false);readMine();};
    if(active){read(false);readMine();}
    const stop=pollWhileVisible(()=>{if(active){read(false);readMine();}},60000);
    return ()=>{closed=true;stop();};
  },[active,gender,side,order,revision,station.day]);

  const question=meta?byIndex.get(meta.questionIndex):undefined;
  const mine=mineRow?.choice??meta?.mine?.choice??null;
  const myVote=mine!==null&&mine!==undefined&&!mineRow?.skipped;
  // 내 선택 stays on top of my own page: never under 다른 선택, and never when
  // the gender filter leaves me out.
  const mineVisible=myVote&&!!station.me&&!!question&&side!=="other"&&
    (gender==="all"||!station.me.gender||station.me.gender===gender);
  const mineLabel=question?.choices?.[mine]??`선택 ${letter(mine)}`;

  return <section id="answers" className="feedsection today-feed" aria-label="모두의 선택">
    <div className="sectiontitle history-head">
      <div className="history-heading"><h2 id="all-answers-title">모두의 선택</h2></div>
    </div>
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
    {error?<p className="notice" role="alert">{error}<button onClick={()=>reload.current()}>다시 시도</button></p>:null}
    {pending&&!items.length&&!mineVisible?<div className="cardgrid" aria-busy="true">
      {[0,1,2].map(index=><div className="answer-skeleton" key={index} aria-hidden="true"><i/><i/><i/><i/></div>)}</div>:null}
    {(mineVisible||!!items.length)&&<div className="cardgrid" aria-busy={pending}>
      {mineVisible?<article className="answercard choicecard mycard" aria-label="내 선택">
        <div className="person">
          <CharacterPortrait id={station.me?.avatarId} gender={station.me?.gender}/>
          <span><strong>{station.me?.name??"나"}</strong>
            <small>{[station.me?.region,badges(station.me?.interest??"").name].filter(Boolean).join(" · ")}</small></span>
        </div>
        <span className="choice-badge same"><b className="mine-tag">내 선택</b><em>{letter(mine)}</em>{mineLabel}</span>
        {mineRow?.reason?<p className="quote">{mineRow.reason}</p>
          :<p className="quote quiet">한 줄 속마음은 남기지 않았어요.</p>}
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
          {item.match!=null?<div className="match-line"><MatchBadge percent={item.match} common={item.matchCommon}/></div>:null}
          {item.reason?<p className="quote">{item.reason}</p>:<p className="quote quiet">한 줄 속마음은 남기지 않았어요.</p>}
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
      <h3>{side==="all"?(gender==="all"?"아직 오늘의 선택을 남긴 사람이 없어요":"선택한 조건에 맞는 회원이 없어요"):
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
      onClick={()=>{const offset=meta.next??0;
        void rpc<Feed>("pajang_balance_feed",{p_gender:gender,p_side:side,p_order:order,p_offset:offset})
          .then(next=>{
            const rows=[...itemsRef.current,...next.items];
            itemsRef.current=rows;setItems(rows);onPeople(rows);setMeta(next);
          })
          .catch(cause=>setError(message(cause,"더 불러오지 못했어요.")));}}>
      더 보기<I n="chevron" s={16}/></button>}
    <p className="balance-foot">만 19세 이상 파장 회원만 볼 수 있어요. 매일 새 가치관 밸런스와 심리게임이 열려요.</p>
  </section>;
}
