import {useEffect,useRef,useState} from "react";
import {pollWhileVisible} from "../lib/visible-poll";
import {badges,type Station} from "../lib/station";
import {CharacterPortrait} from "./profile-character";
import GenderSwitch,{type Gender} from "./gender-switch";
import {I} from "./icons";
import catalogue from "../../content/balance-365.json";

// 한 장에 하루. 그날 열린 창(오전·오후)의 질문과 답변을 함께 보여 준다.
// 가치관·심리 창은 선택 비율과 속마음, 기존 질문 창은 답변 본문을 카드로
// 그린다. 고르는 것도 쓰는 것도 없는 읽기 전용이다.
//
// The board is drawn with the same pieces as 오늘의 모두의 선택 (BalanceFeed):
// the pastel question card, the gender·정렬 row, the 전체·같은 선택·다른 선택
// chips and the white 18px answer cards with their gender spine. A past day and
// today's window differ only in what they say, never in how they look.
type Question = {index:number; kind:"가치관"|"심리"; category:string; prompt:string; choices:string[]; notes?:string[]};
const byIndex=new Map((catalogue as Question[]).map(question=>[question.index,question]));
const letter=(index:number)=>String.fromCharCode(65+index);

export type PickWindow = {
  slot:"am"|"pm"; kind:"balance"|"question"; questionIndex:number|null; question:string;
  choiceLabels?:string[]|null;
  count?:number; mine?:{choice?:number|null;skipped?:boolean;reason?:string;answered?:boolean;body?:string|null};
};
export type PickDay = {
  day:string; kind:"balance"|"question"|"mixed"; questionIndex:number|null;
  answers:number; older?:number; choices:{index:number;count:number}[];
  windows?:PickWindow[];
  questions:{slot:"am"|"pm"; question:string}[];
  mine:{choice?:number|null; skipped?:boolean; reason?:string; answered?:boolean; body?:string|null};
};
export type PickItem = {
  id:string; name:string; region:string; interest:string; gender?:string|null; avatarId?:number;
  sent:boolean; received:boolean; at:number; own:boolean;
  kind?:"balance"|"question";
  choice?:number|null; reason?:string; body?:string; slot?:"am"|"pm"; question?:string;
};
export type PickPage = {
  day:string; today:string; kind:"balance"|"question"|"mixed"; questionIndex:number|null;
  choices:{index:number;count:number}[]; questions:PickWindow[]|{slot:"am"|"pm";question:string}[]; windows?:PickWindow[];
  total:number; offset:number; next:number|null; items:PickItem[];
};
const itemKind=(item:PickItem)=>item.kind??(typeof item.body==="string"?"question":"balance");
const itemKey=(item:PickItem)=>[item.id,item.slot??"",itemKind(item)].join("/");

const WEEK=["일","월","화","수","목","금","토"];
export const stamp=(day:string)=>day.replaceAll("-",".");
const moved=(day:string,days:number)=>new Date(Date.parse(day+"T00:00:00Z")+days*86400000).toISOString().slice(0,10);
export function dayLabel(day:string,today:string){
  if(day===today) return "오늘";
  if(day===moved(today,-1)) return "어제";
  const [year,month,date]=day.split("-").map(Number);
  return `${month}.${date} (${WEEK[new Date(Date.UTC(year,month-1,date)).getUTCDay()]})`;
}
export const slotLabel=(slot:"am"|"pm")=>slot==="am"?"오전":"오후";

async function rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
  const db=await window.OjjudaGetClient();
  const {data,error}=await db.rpc(name,args);
  if(error)throw Object.assign(new Error(error.message),{code:error.code});
  return data as T;
}
const message=(cause:unknown,fallback:string)=>
  cause instanceof Error&&cause.message?cause.message:fallback;

// 지난 날의 비율도 오늘 화면의 결과 줄과 같은 모양(선택지 색 · 퍼센트 · 막대)으로
// 그린다. 위쪽 질문 카드 안에 들어가므로 한 단계 작게만 조정한다.
function Tally({tally,choices,mine}:{tally:{index:number;count:number}[];choices?:string[];mine:number|null}){
  const total=tally.reduce((sum,row)=>sum+row.count,0);
  if(!total) return null;
  const counts=new Map(tally.map(row=>[row.index,row.count]));
  const indexes=choices?.length?choices.map((_,index)=>index)
    :tally.filter(row=>row.count>0).map(row=>row.index);
  if(!indexes.length) return null;
  return <div className="balance-results deck-results">
    {indexes.map(index=>{
      const count=counts.get(index)??0;
      const value=Math.round(count/total*100);
      return <div key={index} className={"balance-row"+(mine===index?" mine":"")}>
        <div className="balance-label">
          <span><em>{letter(index)}</em>{choices?.[index]??`선택 ${letter(index)}`}
            {mine===index?<b className="balance-mine">내 선택</b>:null}</span>
          <b>{total<5?count+"명":value+"%"}</b>
        </div>
        {total>=5&&<div className="balance-bar" aria-hidden="true"><i style={{width:value+"%"}}/></div>}
      </div>;
    })}
  </div>;
}

type Props = {
  station:Station; day:PickDay; active:boolean;
  onPeople:(items:PickItem[])=>void;
  onProfile:(item:PickItem,day:PickDay)=>void;
  onBalanceSignal:(item:PickItem,day:PickDay)=>void;
  onChat:(id:string)=>void;
  // The earlier window of today can still take an answer while the next one is
  // open, so the board offers the way in instead of only reading it.
  onAnswerWindow?:(day:PickDay,window:PickWindow)=>void;
  slot?:"am"|"pm";
};

export function PickDaySlide({station,day,active,onPeople,onProfile,onBalanceSignal,onChat,onAnswerWindow,slot}:Props){
  const [gender,setGender]=useState<Gender>("all");
  const [order,setOrder]=useState<"latest"|"local">("latest");
  const [side,setSide]=useState<"all"|"same"|"other">("all");
  const [page,setPage]=useState<PickPage|null>(null);
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  const [moreBusy,setMoreBusy]=useState(false);
  const request=useRef(0);
  const pageRef=useRef<PickPage|null>(null);
  const reload=useRef<()=>void>(()=>{}),loadMore=useRef<()=>void>(()=>{});
  const people=useRef(onPeople);people.current=onPeople;
  const loadedScope=useRef("");
  const owner=station.me?.id??"";

  useEffect(()=>{
    // A day is read when its page comes into view, so a year of pages never
    // fetches all at once. All requests for this filter share one lifetime:
    // a late "more" response cannot replace the next filter or another day.
    let closed=false,inFlight=false;
    const current=++request.current;
    const args={p_day:day.day,p_slot:slot??null,p_gender:gender,p_side:side,p_order:order,p_offset:0};
    const scope=[owner,day.day,slot??"",gender,side,order].join("/");
    if(loadedScope.current!==scope){
      loadedScope.current=scope;
      pageRef.current=null;setPage(null);setError("");
      if(active)people.current([]);
    }
    setPending(false);setMoreBusy(false);
    async function read(append=false,background=false){
      const before=pageRef.current;
      if(!active||closed||inFlight||(append&&before?.next==null))return;
      inFlight=true;
      if(append)setMoreBusy(true);else setPending(true);
      try{
        const next=await rpc<PickPage>("pajang_pick_day",{...args,p_offset:append?before!.next:0});
        if(closed||current!==request.current)return;
        // A moving feed can repeat a row between pages. Keep one card per
        // member/window/kind without merging that member's two kinds together.
        const items=append?[...new Map<string,PickItem>([...before!.items,...next.items].map(item=>[itemKey(item),item])).values()]:next.items;
        const rows={...next,items};
        pageRef.current=rows;setPage(rows);people.current(rows.items);setError("");
      }catch(cause){
        if(closed||current!==request.current||background)return;
        if(!append){pageRef.current=null;setPage(null);people.current([]);}
        setError(message(cause,append?"더 불러오지 못했어요.":"이 날의 답변을 불러오지 못했어요."));
      }finally{
        inFlight=false;
        if(!closed&&current===request.current){setPending(false);setMoreBusy(false);}
      }
    }
    reload.current=()=>void read();loadMore.current=()=>void read(true);
    if(active)void read();
    const stop=pollWhileVisible(()=>void read(false,true),60000);
    return ()=>{closed=true;stop();};
  },[active,owner,day.day,gender,order,side,slot]);

  // The day list includes per-window count/mine, while older detail RPCs
  // return only the question. Merge by slot AND kind so mixed days keep both.
  const windows=(page?.windows??day.windows??[]).map(item=>{
    const listed=day.windows?.find(candidate=>candidate.slot===item.slot&&candidate.kind===item.kind);
    const own=page?.items.find(row=>row.own&&row.slot===item.slot&&itemKind(row)===item.kind);
    const mine={...listed?.mine,...item.mine};
    if(own){
      if(item.kind==="question"){mine.answered=true;mine.body=own.body;}
      else{mine.choice=own.choice;mine.skipped=false;mine.reason=own.reason;}
    }
    // Only list counts exclude me. Normalize that source once; a detail count
    // or the current window's page.total already counts the visible own row.
    const listedCount=listed?.count;
    const count=(page?.windows?item.count:undefined)??(listedCount==null?undefined
      :listedCount+(item.kind==="question"&&mine.answered?1:0));
    return {...listed,...item,count,choiceLabels:item.choiceLabels??listed?.choiceLabels,mine};
  }) as PickWindow[];
  const balanceWindow=windows.find(item=>item.kind==="balance");
  const mine=day.mine?.choice??balanceWindow?.mine?.choice??null;
  const voted=mine!==null&&mine!==undefined&&!day.mine?.skipped;
  const tally=page?.choices?.length?page.choices:day.choices;
  const total=page?.total??day.answers;
  const headQuestion=(item:PickWindow)=>item.question||byIndex.get(item.questionIndex??0)?.prompt||"";
  const choicesFor=(item?:PickWindow)=>item?.choiceLabels??byIndex.get(item?.questionIndex??0)?.choices;
  const choiceLabel=(item:PickItem,index:number)=>{
    const window=item.slot?windows.find(candidate=>candidate.slot===item.slot&&candidate.kind==="balance"):balanceWindow;
    return choicesFor(window)?.[index]??`선택 ${letter(index)}`;
  };
  // Window counts exclude me and blocked peers; the anonymous vote tally does
  // not. Show the same denominator as the balance percentages beside it.
  const balanceParticipants=tally.reduce((sum,row)=>sum+row.count,0);
  const countOf=(item:PickWindow)=>item.kind==="balance"?balanceParticipants
    :item.count??(windows.length===1?total:undefined);
  // 11/30 처럼 한 날에 선택 질문과 일반 질문이 같이 있으면 슬롯만으로는 어느
  // 질문인지 알 수 없다. 그런 날만 슬롯 뒤에 종류를 붙인다(오전 선택 질문).
  const mixedKinds=windows.some(item=>item.kind==="balance")&&windows.some(item=>item.kind==="question");
  const questionTag=(item:PickWindow)=>`${slotLabel(item.slot)} ${mixedKinds&&item.kind==="balance"?"선택 ":""}질문`;

  return <section className="feedsection today-feed pick-day" aria-label={stamp(day.day)+" 질문과 답변"}>
    {/* 오늘 오전·오후 칸과 같은 파스텔 질문 카드. 지난 날은 날짜와 참여 인원을
        카드 오른쪽에 함께 적어, 어느 날의 어느 창인지 카드 안에서 읽힌다. */}
    <div className="pick-day-questions">
      {windows.map(item=><div key={item.slot+"/"+item.kind} className="feed-question">
        <div className="feed-question-head">
          <span className="feed-question-tag">{questionTag(item)}</span>
          <small className="feed-question-meta">{stamp(day.day)}
            {countOf(item)==null?"":" · "+countOf(item)+"명 참여"}</small>
        </div>
        <b className="deck-question">{headQuestion(item)}</b>
        {item.kind==="balance"?<Tally tally={tally} choices={choicesFor(item)} mine={mine}/>:null}
      </div>)}
    </div>
    {windows.some(item=>item.kind==="question"&&!item.mine?.answered&&onAnswerWindow)
      ?<div className="deck-answer-row">{windows.filter(item=>item.kind==="question"&&!item.mine?.answered).map(item=>
        <button key={item.slot+"/"+item.kind} type="button" className="secondary small" onClick={()=>onAnswerWindow(day,item)}>
          <I n="pencil" s={15}/>{slotLabel(item.slot)} 질문에 답하기</button>)}</div>:null}
    <div className="pj-filter-row">
      <GenderSwitch value={gender} onChange={setGender}/>
      <label className="sort"><select aria-label={stamp(day.day)+" 답변 정렬"} value={order}
        onChange={event=>setOrder(event.target.value as "latest"|"local")}>
        <option value="latest">최신순</option><option value="local">같은 지역순</option>
      </select><I n="chevron" s={13}/></label>
    </div>
    {balanceWindow?<div className="chips balance-sides" aria-label="선택으로 보기">
      {([["all","전체"],["same","같은 선택"],["other","다른 선택"]] as const).map(([value,label])=>
        <button key={value} type="button" className={side===value?"sel":""} aria-pressed={side===value}
          disabled={value!=="all"&&!voted} title={value!=="all"&&!voted?"그날 선택을 남긴 회원만 나눠 볼 수 있어요":undefined}
          onClick={()=>setSide(value)}>{label}</button>)}
    </div>:null}
    {error?<p className="notice" role="alert">{error}<button type="button" disabled={pending||moreBusy} onClick={()=>reload.current()}>다시 시도</button></p>:null}
    {pending&&!page?<div className="cardgrid" aria-busy="true">
      {[0,1,2].map(index=><div className="answer-skeleton" key={index} aria-hidden="true"><i/><i/><i/><i/></div>)}
    </div>:null}
    {!!page?.items.length&&<div className="cardgrid deck-cards" aria-busy={moreBusy}>
      {page.items.map(item=>{
        const matched=item.sent&&item.received;
        const kind=itemKind(item);
        const canSignal=kind==="question"||mine!==null;
        return <article key={day.day+"/"+itemKey(item)}
          className={"answercard "+(kind==="balance"?"choicecard":"textcard")+(item.own?" mycard":"")}>
          <button type="button" className="person" onClick={()=>onProfile(item,day)}>
            <CharacterPortrait id={item.avatarId} gender={item.gender}/>
            <span><strong>{item.name}</strong>
              <small>{[item.region,badges(item.interest).name].filter(Boolean).join(" · ")}{item.own?" · 나":""}</small></span>
          </button>
          {kind==="balance"
            ? <span className={"choice-badge"+(mine===item.choice?" same":"")}>
                {item.own?<b className="mine-tag">내 선택</b>:null}
                <em>{letter(item.choice??0)}</em>{choiceLabel(item,item.choice??0)}</span>
            : (windows.length>1?<span className="slot-badge">{slotLabel(item.slot??"pm")}</span>:null)}
          {kind==="balance"
            ? (item.reason?<p className="quote">{item.reason}</p>:<p className="quote quiet">속마음은 남기지 않았어요.</p>)
            : <p className="quote">{item.body}</p>}
          <div className="answer-foot">
            <div className="answer-intents"/>
            {item.own?<span className="own-mark">내 답변</span>:
              <button type="button" className={"sendlink "+(item.sent?"issent":"")}
                disabled={!matched&&(item.sent||!canSignal||(station.remaining===0&&!station.purchasingEnabled))}
                title={canSignal?undefined:"그날 질문에 답하면 신호를 보낼 수 있어요"}
                onClick={()=>matched?onChat(item.id):onBalanceSignal(item,day)}>
                <span><I n={matched?"chat":item.sent?"check":"signal"} s={17}/>{matched?"대화하기":item.sent?"보낸 신호":item.received?"신호 수락하기":"신호 보내기"}</span>
              </button>}
          </div>
        </article>;
      })}
    </div>}
    {page&&!page.items.length&&!error?<div className="empty deck-empty">
      <span className="emptyicon" aria-hidden="true"><I n="wave" s={22}/></span>
      <h3>{side==="all"?(gender==="all"?"아직 이 창의 답변을 볼 수 없어요":"답을 남긴 회원이 없어요")
        :side==="same"?"아직 나와 같은 선택을 한 사람이 없어요":"아직 다른 선택을 한 사람이 없어요"}</h3>
      {side==="all"?<p>지난 질문은 그날 답한 회원에게만 이어서 보여요. 다른 날 질문은 위에서 옆으로 넘겨 볼 수 있어요.</p>:null}
    </div>:null}
    {page?.next!=null?<button type="button" className="secondary history-more" disabled={pending||moreBusy}
      onClick={()=>loadMore.current()}>더 보기<I n="chevron" s={16}/></button>:null}
    <p className="balance-foot">오쭈다 소개팅 회원만 볼 수 있어요. 지난 질문은 최근 1년까지 남아 있어요.</p>
  </section>;
}
