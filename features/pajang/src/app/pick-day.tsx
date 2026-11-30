import {useEffect,useRef,useState} from "react";
import {pollWhileVisible} from "../lib/visible-poll";
import {badges,type Station} from "../lib/station";
import {CharacterPortrait} from "./profile-character";
import GenderSwitch,{type Gender} from "./gender-switch";
import {I} from "./icons";
import catalogue from "../../content/balance-365.json";

// 한 장에 하루. 오늘의 밸런스는 히어로가 이미 묻고 있으니 지난 날만 이 장으로
// 넘겨 본다. 밸런스가 열린 날은 그날의 선택 비율과 한 줄 속마음을, 그 전 날은
// 아직 공개 중인 질문 답변을 보여 준다. 고르는 것도 쓰는 것도 없는 읽기 전용이다.
type Question = {index:number; kind:"가치관"|"심리"; category:string; prompt:string; choices:string[]; notes?:string[]};
const byIndex=new Map((catalogue as Question[]).map(question=>[question.index,question]));
const letter=(index:number)=>String.fromCharCode(65+index);

export type PickDay = {
  day:string; kind:"balance"|"question"; questionIndex:number|null;
  answers:number; older?:number; choices:{index:number;count:number}[];
  questions:{slot:"am"|"pm"; question:string}[];
  mine:{choice?:number|null; skipped?:boolean; reason?:string; answered?:boolean};
};
export type PickItem = {
  id:string; name:string; region:string; interest:string; gender?:string|null; avatarId?:number;
  sent:boolean; received:boolean; at:number; own:boolean;
  choice?:number|null; reason?:string; body?:string; slot?:"am"|"pm"; question?:string;
};
export type PickPage = {
  day:string; today:string; kind:"balance"|"question"; questionIndex:number|null;
  choices:{index:number;count:number}[]; questions:{slot:"am"|"pm"; question:string}[];
  total:number; offset:number; next:number|null; items:PickItem[];
};

const WEEK=["일","월","화","수","목","금","토"];
export const stamp=(day:string)=>day.replaceAll("-",".");
const moved=(day:string,days:number)=>new Date(Date.parse(day+"T00:00:00Z")+days*86400000).toISOString().slice(0,10);
export function dayLabel(day:string,today:string){
  if(day===today) return "오늘";
  if(day===moved(today,-1)) return "어제";
  const [year,month,date]=day.split("-").map(Number);
  return `${month}.${date} (${WEEK[new Date(Date.UTC(year,month-1,date)).getUTCDay()]})`;
}

async function rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
  const db=await window.OjjudaGetClient();
  const {data,error}=await db.rpc(name,args);
  if(error)throw Object.assign(new Error(error.message),{code:error.code});
  return data as T;
}
const message=(cause:unknown,fallback:string)=>
  cause instanceof Error&&cause.message?cause.message:fallback;

function Tally({tally,choices,mine}:{tally:{index:number;count:number}[];choices?:string[];mine:number|null}){
  const total=tally.reduce((sum,row)=>sum+row.count,0);
  if(!total) return null;
  return <div className="deck-tally">
    <div className="deck-tally-bar" aria-hidden="true">
      {tally.filter(row=>row.count>0).map(row=>
        <i key={row.index} className={"seg"+row.index+(mine===row.index?" mine":"")} style={{flexGrow:row.count}}/>)}
    </div>
    <p className="deck-tally-legend">{tally.filter(row=>row.count>0).map(row=>
      <span key={row.index} className={mine===row.index?"mine":""}><em>{letter(row.index)}</em>
        {choices?.[row.index]??`선택 ${letter(row.index)}`} <b>{Math.round(row.count/total*100)}%</b></span>)}</p>
  </div>;
}

type Props = {
  station:Station; day:PickDay; active:boolean;
  onPeople:(items:PickItem[])=>void;
  onProfile:(item:PickItem,day:PickDay)=>void;
  onBalanceSignal:(item:PickItem,day:PickDay)=>void;
  onChat:(id:string)=>void;
};

export function PickDaySlide({station,day,active,onPeople,onProfile,onBalanceSignal,onChat}:Props){
  const [gender,setGender]=useState<Gender>("all");
  const [order,setOrder]=useState<"latest"|"local">("latest");
  const [page,setPage]=useState<PickPage|null>(null);
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  const [moreBusy,setMoreBusy]=useState(false);
  const request=useRef(0);
  const pageRef=useRef<PickPage|null>(null);

  useEffect(()=>{
    // A day is read when its page comes into view, so a year of pages never
    // fetches all at once.
    if(!active) return;
    let closed=false;
    const current=++request.current;
    setPending(true);
    void rpc<PickPage>("pajang_pick_day",{p_day:day.day,p_gender:gender,p_side:"all",p_order:order,p_offset:0})
      .then(next=>{
        if(closed||current!==request.current) return;
        pageRef.current=next;setPage(next);onPeople(next.items);setError("");
      }).catch(cause=>{
        if(closed||current!==request.current) return;
        pageRef.current=null;setPage(null);onPeople([]);
        setError(message(cause,"이 날의 답변을 불러오지 못했어요."));
      }).finally(()=>{
        if(!closed&&current===request.current) setPending(false);
      });
    const stop=pollWhileVisible(()=>{
      if(!active) return;
      void rpc<PickPage>("pajang_pick_day",{p_day:day.day,p_gender:gender,p_side:"all",p_order:order,p_offset:0})
        .then(next=>{if(!closed&&current===request.current&&document&&!document.hidden){pageRef.current=next;setPage(next);}})
        .catch(()=>{});
    },60000);
    return ()=>{closed=true;stop();};
  },[active,day.day,gender,order]);

  async function more(){
    const before=pageRef.current;
    if(!before||before.next==null||moreBusy) return;
    setMoreBusy(true);
    try{
      const next=await rpc<PickPage>("pajang_pick_day",{p_day:day.day,p_gender:gender,p_side:"all",
        p_order:order,p_offset:before.next});
      const rows={...next,items:[...before.items,...next.items]};
      pageRef.current=rows;setPage(rows);onPeople(rows.items);setError("");
    }catch(cause){
      setError(message(cause,"더 불러오지 못했어요."));
    }finally{
      setMoreBusy(false);
    }
  }

  const question=day.questionIndex?byIndex.get(day.questionIndex):undefined;
  const mine=day.mine?.choice??null;
  const canSignal=day.kind==="question"||mine!==null;
  const tally=page?.choices??day.choices;

  return <section className="feedsection pick-day" aria-label={stamp(day.day)+" 질문과 답변"}>
    <header className="balance-deck-head">
      <div className="deck-headrow">
        <time dateTime={day.day}>{stamp(day.day)}</time>
        <span className="deck-tag">{day.kind==="balance"?(question?.kind??"밸런스"):"지난 질문"}</span>
        {day.day===station.day?<span className="deck-today">오늘</span>:null}
        <small className="deck-count">{page?.total??day.answers}명 {day.kind==="balance"?"참여":"답변"}</small>
      </div>
      {day.kind==="balance"
        ? <p className="deck-question">{question?.prompt??""}</p>
        : <div className="deck-questions">{day.questions.map(item=>
            <p key={item.slot} className="deck-question">{day.questions.length>1?<span>{item.slot==="am"?"오전":"오후"}</span>:null}{item.question}</p>)}</div>}
      {day.kind==="balance"?<Tally tally={tally} choices={question?.choices} mine={mine}/>:null}
    </header>
    <div className="pj-filter-row">
      <GenderSwitch value={gender} onChange={setGender}/>
      <label className="sort"><select aria-label={stamp(day.day)+" 답변 정렬"} value={order}
        onChange={event=>setOrder(event.target.value as "latest"|"local")}>
        <option value="latest">최신순</option><option value="local">같은 지역순</option>
      </select><I n="chevron" s={13}/></label>
    </div>
    {error?<p className="notice" role="alert">{error}<button type="button" onClick={()=>setOrder(value=>value)}>다시 시도</button></p>:null}
    {pending&&!page?<div className="cardgrid" aria-busy="true">
      {[0,1].map(index=><div className="answer-skeleton" key={index} aria-hidden="true"><i/><i/><i/><i/></div>)}</div>:null}
    {!!page?.items.length&&<div className="cardgrid deck-cards" aria-busy={moreBusy}>
      {page.items.map(item=>{
        const matched=item.sent&&item.received;
        const label=item.choice!=null?(question?.choices?.[item.choice]??`선택 ${letter(item.choice)}`):"";
        return <article key={item.id+"/"+(item.slot??"")} className={"answercard "+(day.kind==="balance"?"choicecard":"textcard")+(item.own?" own":"")}>
          <button type="button" className="person" onClick={()=>onProfile(item,day)}>
            <CharacterPortrait id={item.avatarId} gender={item.gender}/>
            <span><strong>{item.name}</strong>
              <small>{[item.region,badges(item.interest).name].filter(Boolean).join(" · ")}{item.own?" · 나":""}</small></span>
          </button>
          {day.kind==="balance"
            ? <span className={"choice-badge"+(mine===item.choice?" same":"")}><em>{letter(item.choice??0)}</em>{label}</span>
            : (day.questions.length>1?<span className="slot-badge">{item.slot==="am"?"오전":"오후"}</span>:null)}
          {day.kind==="balance"
            ? (item.reason?<p className="quote">{item.reason}</p>:<p className="quote quiet">한 줄 속마음은 남기지 않았어요.</p>)
            : <p className="quote">{item.body}</p>}
          <div className="answer-foot">
            <div className="answer-intents"/>
            {item.own?<span className="own-mark">내 답변</span>:
              <button type="button" className={"sendlink "+(item.sent?"issent":"")}
                disabled={!matched&&(item.sent||!canSignal||(station.remaining===0&&!station.purchasingEnabled))}
                title={canSignal?undefined:"그날 질문에 답하면 신호를 보낼 수 있어요"}
                onClick={()=>matched?onChat(item.id):onBalanceSignal(item,day)}>
                <span><I n={matched?"chat":item.sent?"check":"signal"} s={17}/>
                  {matched?"대화하기":item.sent?"보낸 신호":item.received?"신호 수락하기":"신호 보내기"}</span>
              </button>}
          </div>
        </article>;
      })}
    </div>}
    {page&&!page.items.length&&!error?<p className="deck-quiet">이 날의 답변은 지금 볼 수 없어요.</p>:null}
    {page?.next!=null?<button type="button" className="secondary history-more" disabled={moreBusy}
      onClick={()=>void more()}>더 보기<I n="chevron" s={16}/></button>:null}
    <p className="balance-foot">만 19세 이상 파장 회원만 볼 수 있어요. 지난 질문은 최근 1년까지 남아 있어요.</p>
  </section>;
}
