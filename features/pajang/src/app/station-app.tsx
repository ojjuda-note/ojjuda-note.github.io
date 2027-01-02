"use client";
import {pollWhileVisible} from "../lib/visible-poll";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {currentStationQuestion,introDetails,signalsWith,type Person,type Message,type Station,type NearbyAnswer,type DiscoveryAnswer} from "../lib/station";
import {interestVisual} from "../lib/visual-media";

import {CharacterPortrait,ChatScenery,hiddenCharacterId} from "./profile-character";
import {I} from "./icons";
import NearbyRadar from "./nearby-radar";
import {prepareLocation} from "../../location.mjs";
import {openAnswerSubmission} from "../../answer-location.mjs";
import {maskedTextLength,textInputMaxLength} from "../../../../shared/content/text-length.mjs";
import MyAnswers from "./my-answers";
import {BalanceHero,BalanceFeed,type BalancePerson,type Side} from "./balance";
import {type IntroPerson} from "./intro";
import {AssessmentHub,PeerAssessments} from "./assessments";
import {MatchPeopleFeed,type MatchPerson} from "./match";
import {PickDaySlide,dayLabel,slotLabel,type PickDay,type PickItem,type PickWindow} from "./pick-day";
import {PastBalanceForm,type BalancePastTarget} from "./past-balance";

import {ChatExchange} from "./chat-exchange";
import {ExchangeProfileEditor} from "./exchange-profile";
import {MyExchangePhotos,removeAllExchangePhotos} from "./exchange-photos";
import {CardBackgroundEditor} from "./card-background";
import {AccountSettings,AccountActionForm} from "./account-settings";
import {QuestionSuggestionForm} from "./question-suggestion";
import {ReportForm,type ReportTarget} from "./report-form";
import {AnswerEditForm,type AnswerEditTarget} from "./answer-edit";
import {AnswerLike,AnswerLikesProvider} from "./answer-likes";
import {PastAnswerForm,PastQuestions,SelectedQuestionAnswer,type PastQuestion} from "./past-questions";
import {AnswerPicker,type AnswerGroup,type AnswerOption} from "./answer-picker";
import {ProfileForm,PublicProfilePreferences} from "./public-profile";
import {SignalPurchaseForm} from "./signal-purchase";
import PeerAnswers from "./peer-answers";
import {type SignalCounts,type SignalWallet} from "../lib/signal-wallet";

import {StationNavigation,readRoute,routeHref,type Tab,type RouteAnchor} from "./station-navigation";
import {createStationHistory} from "../lib/navigation.mjs";
import {attachStationSwipe} from "../lib/station-swipe.mjs";
type BalanceContext={choice:number;reason:string;day?:string;slot?:"am"|"pm";question?:string;body?:string;at?:number;signalable?:boolean};
type Modal = {kind:"deleteAnswer"|"cancelSignal"|"answer"|"historyAnswer"|"pastQuestions"|"pastAnswer"|"pastBalance"|"questionPicker"|"cardBackground"|"suggestion"|"signal"|"buySignals"|"result"|"setup"|"channels"|"help"|"block"|"delete"|"person"|"answers"|"logout"|"withdraw"|"report";reportTarget?:ReportTarget;cardOwner?:string;peer?:string;period?:string;originalBody?:string;questionId?:number;questionPrompt?:string;answer?:DiscoveryAnswer;editTarget?:AnswerEditTarget&{replacementId?:string};signalAt?:number;pastQuestion?:PastQuestion;pastOwner?:string;balanceTarget?:BalancePastTarget;balance?:BalanceContext;intro?:{body:string;at?:string};match?:{text?:string;assessment?:boolean}};
const fmtClock=(at:number)=>new Intl.DateTimeFormat("ko-KR",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Seoul"}).format(new Date(at));
function cancellationState(state:Station,dialog:Modal|null,recommendations:MatchPerson[]){
  if(dialog?.kind!=="cancelSignal"||!dialog.peer||!state.authenticated||!dialog.pastOwner||dialog.pastOwner!==state.me?.id)return null;
  const person=state.people.find(p=>p.id===dialog.peer);
  const relation=signalsWith(state,dialog.peer);
  if(relation.match)return person?{person,matched:true}:null;
  if(!relation.outgoing||relation.outgoing.at!==dialog.signalAt)return null;
  // A freshly sent signal can precede its inbox row. Only use the active
  // recommendation for a pending signal, never to grant chat access.
  const recipient=person??recommendations.find(p=>p.id===dialog.peer);
  return recipient?{person:recipient,matched:false}:null;
}
async function request<T,>(url:string,init?:RequestInit):Promise<T>{
  const params=init?.body?JSON.parse(String(init.body)):{};
  const peer=new URL(url,location.origin).searchParams.get("thread");
  const action=peer?"thread":params.action||"state";
  const db=await window.OjjudaGetClient();
  const query=action==="profile"||action==="participate"
    ?db.rpc("pajang_profile_save",{p_data:params,p_setup:action==="participate"})
    :action==="delete-answer"
      ?db.rpc("pajang_answer_delete",{p_person:params.expectedPerson,p_day:params.day,p_slot:params.slot,p_question:params.question,p_body:params.body,p_replacement:params.replacementId??null})
      :action==="cancel-signal"
        ?db.rpc("pajang_signal_cancel",{p_person:params.expectedPerson,p_peer:params.peer,p_at:params.at})
        :db.rpc("pajang_member",{p_action:action,p_data:peer?{peer}:params});
  const {data,error}=await (init?.signal && query.abortSignal?query.abortSignal(init.signal):query);
  if(error)throw Object.assign(new Error(error.message),{code:error.code});
  return data as T;
}
function Blank({icon,title,body,button,onClick}:{icon:string;title:string;body:string;button?:string;onClick?:()=>void}){return <div className="empty"><span className="emptyicon"><I n={icon} s={27}/></span><h3>{title}</h3>{body&&<p>{body}</p>}{button&&<button className="secondary" onClick={onClick}>{button}<I n="arrow" s={16}/></button>}</div>;}
function moveTab(event:React.KeyboardEvent<HTMLButtonElement>,select:(index:number)=>void){
  if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
  const buttons=Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')??[]);
  const current=buttons.indexOf(event.currentTarget);
  if(current<0||!buttons.length)return;
  event.preventDefault();
  const next=event.key==="Home"?0:event.key==="End"?buttons.length-1:
    (current+(event.key==="ArrowRight"?1:-1)+buttons.length)%buttons.length;
  select(next);buttons[next].focus({preventScroll:true});
}
function Dialog({children,close,title,busy=false}:{children:React.ReactNode;close:()=>void;title:string;busy?:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const node=ref.current;if(node&&!node.open)node.showModal();node?.querySelector<HTMLElement>('[data-autofocus]')?.focus({preventScroll:true});const overflow=document.body.style.overflow;document.body.style.overflow="hidden";return()=>{node?.close();document.body.style.overflow=overflow;};},[]);
  return <dialog ref={ref} className="dialog" aria-label={title} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===ref.current){const b=ref.current.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close();}}}>
    <div className="sheet-bar"><button className="iconbtn" aria-label="닫기" disabled={busy} onClick={close}><I n="close"/></button></div>{children}</dialog>;
}
function Editor({initial="",max,label,submit,onSave,busy,hint,optional=false,publicationNote=false,onDraftChange,choices}:{initial?:string;max:number;label:string;submit:string;onSave:(v:string)=>void;busy:boolean;hint:string;optional?:boolean;publicationNote?:boolean;choices?:string[];onDraftChange?:(v:string)=>void}){
  const options=choices?.filter(text=>text.trim()&&maskedTextLength(text)<=max)??[];
  const [selected,setSelected]=useState(options.includes(initial)?initial:"");
  const [value,setValue]=useState(selected?"":initial);
  const body=selected||value;
  const field=<><label className="formlabel" htmlFor="editor">{options.length?"주관식":label}</label><textarea id="editor" aria-describedby={publicationNote?"member-publication-note":undefined} value={value} onChange={e=>{setSelected("");setValue(e.target.value);onDraftChange?.(e.target.value);}} placeholder={options.length?"직접 쓰기":hint} maxLength={textInputMaxLength(value,max)} rows={4} required={!optional&&!selected}/><div className="counter">{maskedTextLength(value)} / {max}</div></>;
  return <form onSubmit={e=>{e.preventDefault();if(!busy&&maskedTextLength(body)<=max&&(optional||body.trim()))onSave(body.trim());}}>
    {options.length?<div className="pajang-answer-split"><fieldset className="pajang-choices" disabled={busy}><legend>객관식</legend>
      {options.map(option=><label className="pajang-option" key={option}><input type="radio" name="sample-answer" checked={selected===option} onChange={()=>{setValue("");setSelected(option);onDraftChange?.(option);}}/>{option}</label>)}</fieldset>
      <div className="pajang-written">{field}</div></div>:field}
    {publicationNote&&<p className="publication-note" id="member-publication-note">질문과 답변은 질문이 올라온 날부터 최대 365일간 오쭈다 소개팅 회원에게 보여요.</p>}
    <button className="primary wide" disabled={busy||maskedTextLength(body)>max||(!optional&&!body.trim())}>{submit}<I n="arrow" s={17}/></button></form>;
}
function ListPerson({p,type,station,busy,onProfile,onAction,onCancel,loadedMessages=[]}:{
  p:Person;type:"received"|"sent"|"chat";station:Station;busy:boolean;
  onProfile:()=>void;onAction:()=>void;onCancel?:()=>void;loadedMessages?:Message[];
}){
    const v=signalsWith(station,p.id);const sig=type==="received"?v.incoming:v.outgoing;
    if(type==="chat"){
      const owner=station.authenticated?station.me?.id:undefined;
      const latest=owner?[...station.messages,...loadedMessages].reduce<Message|undefined>((last,message)=>{
        if(!((message.src===owner&&message.dst===p.id)||(message.src===p.id&&message.dst===owner)))return last;
        return !last||message.at>last.at?message:last;
      },undefined):undefined;
      const time=latest&&Number.isFinite(new Date(latest.at).getTime())?new Date(latest.at):null;
      return <div className="listperson pj-visual-chat-item"><button type="button" className="person pj-visual-chat-row"
        data-kind="chat" disabled={busy} aria-label={p.name+"님과 대화 열기"} onClick={onAction}>
        <CharacterPortrait id={p.avatarId} gender={p.gender}/>
        <span className="pj-visual-chat-copy"><strong>{p.name}</strong><span>{latest?.body||"서로의 신호가 닿았어요."}</span></span>
        {time&&<time className="pj-visual-chat-time" dateTime={time.toISOString()}>{fmtClock(time.getTime())}</time>}
        <I n="right" s={17}/>
      </button></div>;
    }
    if(type==="received")return <div className="listperson pj-visual-incoming">
      <img className="pj-visual-incoming-image" src={interestVisual(p.interest)} alt="" aria-hidden="true"
        width={768} height={1024} loading="lazy" decoding="async"/>
      <div className="pj-visual-incoming-caption">
        <button type="button" className="person pj-visual-incoming-person" aria-label={p.name+"님 프로필 보기"} onClick={onProfile}>
          <CharacterPortrait id={p.avatarId} gender={p.gender} large/>
          <span><strong>{p.name}</strong><small>{introDetails(p)}</small></span>
        </button>
        <p>{sig?.note||"신호를 보내왔어요."}</p>
        <button type="button" className="secondary small pj-visual-incoming-action" data-kind="received"
          disabled={busy||(!station.remaining&&!station.purchasingEnabled)} onClick={onAction}>
          수락하고 대화하기<I n="right" s={15}/>
        </button>
      </div>
    </div>;
    return <div className="listperson"><button type="button" className="person" onClick={onProfile}><CharacterPortrait id={p.avatarId} gender={p.gender}/><span><strong>{p.name}</strong><small>{introDetails(p)}</small></span></button><p>{sig?.note||(v.match?"서로의 신호가 닿았어요.":"상대의 신호를 기다리고 있어요.")}</p>{sig&&<small className="muted">{Number.isFinite(sig.at)&&sig.at>0?new Intl.DateTimeFormat("ko-KR",{year:"numeric",month:"long",day:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Seoul"}).format(new Date(sig.at)):sig.day} 보냄 · {v.match?"대화 연결됨":"응답 대기 중 · 취소 가능"}</small>}<button type="button" className="secondary small" data-kind="sent" disabled={busy} onClick={onAction}>{v.match?"대화 열기":"상태 보기"}<I n="right" s={15}/></button>{!v.match&&sig&&onCancel&&<button type="button" className="secondary small" disabled={busy} onClick={onCancel}>신호 취소</button>}</div>;
  }

export default function StationApp({initialStation}:{initialStation:Station}){
  const [live,setLive]=useState<Station>(initialStation);
  const [route,setRoute]=useState(readRoute);
  const {tab,thread}=route;
  const [visitedToday,setVisitedToday]=useState(tab==="today");
  const [visitedAssessments,setVisitedAssessments]=useState(tab==="assessments");
  const [visitedHarmony,setVisitedHarmony]=useState(tab==="harmony");
  const [profileDraftOwner,setProfileDraftOwner]=useState(initialStation.authenticated&&tab==="profile"?initialStation.me?.id??"":"");
  // 사람은 추천과 질문 답변을 나누어 보여 준다.
  const [harmonyView,setHarmonyView]=useState<"people"|"answers">(location.hash==="#answers"?"answers":"people");
  const [answerView,setAnswerView]=useState<{day:string;slot:"am"|"pm";kind?:"balance"|"question";question?:string}>({day:initialStation.day,slot:initialStation.slot});
  const answerDay=useRef(initialStation.day);
  const swipeHost=useRef<HTMLDivElement|null>(null);
  const swipeState=useRef({tab,blocked:false,go:(next:Tab)=>{}});
  const scrollPositions=useRef(new Map<string,number>());
  const routeKey=tab+"/"+thread;
  const currentRoute=useRef(routeKey);
  const navigationId=useRef(0),refreshInFlight=useRef(false),threadRead=useRef<AbortController|null>(null);
  const navigation=useRef<ReturnType<typeof createStationHistory>|null>(null);
  const restoredScroll=useRef<number|null>(null);
  const pendingMessages=useRef(new Map<string,{body:string;id:string}>());
  const draftByPeer=useRef(new Map<string,string>());
  const loadedThreads=useRef({owner:initialStation.authenticated?initialStation.me?.id??"":"",messages:new Map<string,Message[]>()});
  const signalDrafts=useRef(new Map<string,string>());
  const historyEditDirty=useRef(false);
  const currentPeer=useRef(thread);
  currentPeer.current=thread;
  const [pendingModal,setModal]=useState<Modal|null>(null),[inbox,setInbox]=useState<"received"|"sent"|"chat">("received");
  const [feedSide,setFeedSide]=useState<Side>("all");
  const [feedRevision,setFeedRevision]=useState(0);
  const [balancePeople,setBalancePeople]=useState<BalancePerson[]>([]);
  const [matchPeople,setMatchPeople]=useState<MatchPerson[]>([]);
  const [pickDays,setPickDays]=useState<PickDay[]>([]);
  // The deck starts with the newest few days and grows on request, up to the
  // year the answers stay published. The SQL scans older days only when asked.
  const [pickDaysWant,setPickDaysWant]=useState(8);
  const [pickDaysEnd,setPickDaysEnd]=useState(false);
  const [pickFirstDay,setPickFirstDay]=useState("");
  const [pickDaysError,setPickDaysError]=useState("");
  const [pickDaysLoading,setPickDaysLoading]=useState(false);
  const [pickDaysRevision,setPickDaysRevision]=useState(0);
  const [pendingDay,setPendingDay]=useState<string|null>(null);
  const [messages,setMessages]=useState<Message[]>([]),[draft,setDraft]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[toast,setToast]=useState(initialStation.locationNotice||""),[net,setNet]=useState("");
  const [historyRevision,setHistoryRevision]=useState(0);
  const [answerDeletionRevision,setAnswerDeletionRevision]=useState(0);
  const lock=useRef(false),serverRevision=useRef(0),bottom=useRef<HTMLDivElement>(null);
  const liveRef=useRef(live);liveRef.current=live;
  const answerWrite=useRef<AbortController|null>(null);
  useEffect(()=>()=>{answerWrite.current?.abort();},[]);
  const locationAccount=useRef("");
  const locationDay=useRef(initialStation.day);
  const locationRead=useRef<AbortController|null>(null);
  const [autoLocation,setAutoLocation]=useState({pending:false,message:initialStation.locationNotice||""});
  function cancelAutoLocation(){
    locationRead.current?.abort();locationRead.current=null;
    setAutoLocation({pending:false,message:""});
  }
  useEffect(()=>{
    let closed=false,unsubscribe=()=>{};
    const day=live.day,changedDay=locationDay.current!==day;
    locationDay.current=day;
    if(changedDay)setAutoLocation({pending:false,message:""});
    void window.OjjudaGetClient().then(async db=>{
      const {data:{session}}=await db.auth.getSession();
      if(closed||liveRef.current.day!==day||!session?.user||session.user.is_anonymous)return;
      const accountId=session.user.id;
      if(locationAccount.current&&locationAccount.current!==accountId)return;
      locationAccount.current=accountId;
      const service=(window as any).OjjudaLocation;
      const current=liveRef.current;
      service.acceptPreference(accountId,{enabled:current.locationEnabled!==false,version:current.locationVersion??0},true);
      function locate(state:Station){
        if(state.locationEnabled===false||locationRead.current)return;
        const controller=new AbortController();locationRead.current=controller;
        const revision=serverRevision.current;
        setAutoLocation({pending:true,message:"위치를 확인하고 있어요."});
        void prepareLocation(state,db,accountId,{signal:controller.signal,onProgress:(message:string)=>{
          if(!closed&&!controller.signal.aborted)setAutoLocation({pending:true,message});
        }}).then(result=>{
          if(closed||controller.signal.aborted)return;
          setAutoLocation({pending:false,message:result.locationNotice||""});
          // A slow position must not replace an answer or setting changed after entry.
          if(serverRevision.current===revision){
            serverRevision.current++;liveRef.current=result;setLive(result);
          }else if(!lock.current)void refresh();
          if(result!==state&&result.radarOn===true&&!result.locationNotice)setFeedRevision(value=>value+1);
        }).finally(()=>{if(locationRead.current===controller)locationRead.current=null;});
      }
      unsubscribe=service.subscribe(accountId,(choice:{enabled:boolean;version:number})=>{
        const previous=liveRef.current;
        if(closed||choice.version<(previous.locationVersion??0)||
          (choice.version===previous.locationVersion&&choice.enabled===previous.locationEnabled))return;
        const next={...previous,locationEnabled:choice.enabled,locationVersion:choice.version,
          radarOn:choice.enabled?previous.radarOn:false};
        cancelAutoLocation();
        liveRef.current=next;setLive(next);
        serverRevision.current++;
        setFeedRevision(value=>value+1);
        if(choice.enabled)locate({...next,locationChecked:false} as Station);
      });
      // A checked position belongs to its question date. Refresh it once when
      // the server advances the day, without restarting at noon or on polls.
      locate(changedDay?{...liveRef.current,locationChecked:false} as Station:liveRef.current);
    }).catch(()=>{});
    return()=>{
      closed=true;unsubscribe();
      const pending=locationRead.current;locationRead.current=null;pending?.abort();
    };
  },[live.day]);
  useEffect(()=>{
    if(locationAccount.current)(window as any).OjjudaLocation.acceptPreference(locationAccount.current,
      {enabled:live.locationEnabled!==false,version:live.locationVersion??0},true);
  },[live.locationEnabled,live.locationVersion]);
  const s=live,me=s.me,theme=currentStationQuestion(s),period=s.day+"/"+s.slot;
  const currentProfileOwner=s.authenticated?me?.id??"":"";
  useEffect(()=>{
    // Keep an opened form in this member session only. A different member or
    // a signed-out state unmounts it before another profile can be shown.
    setProfileDraftOwner(previous=>tab==="profile"?currentProfileOwner:previous===currentProfileOwner?previous:"");
  },[tab,currentProfileOwner]);
  const themeText=theme?.q.join(" ")??"";
  const slotName=s.slot==="am"?"오전":"오후";
  const obsoleteAnswer=pendingModal?.kind==="answer" && (!theme||pendingModal.questionId!==theme.id ||
    pendingModal.questionPrompt!==themeText||
    (pendingModal.originalBody===undefined && Boolean(me?.body)));
  const modal=(pendingModal?.period && pendingModal.period!==period) || obsoleteAnswer ||
    (pendingModal?.pastOwner&&pendingModal.pastOwner!==me?.id) ||
    (pendingModal?.cardOwner&&pendingModal.cardOwner!==me?.id) ||
    (pendingModal?.editTarget&&pendingModal.editTarget.owner!==me?.id) ? null : pendingModal;
  const recommendations=tab==="harmony"&&harmonyView==="people"?matchPeople:[];
  const cancellation=cancellationState(s,modal,recommendations);
  const editingAnswer=modal?.kind==="answer" && modal.originalBody!==undefined;
  const answerTitle=slotName+(editingAnswer?" 답변 수정":" 답변");
  const row=modal?.answer;
  const peer=row?{...row,id:row.peer}:s.people.find(p=>p.id===modal?.peer)??s.nearbyPeople?.find(p=>p.id===modal?.peer)??balancePeople.find(p=>p.id===modal?.peer)??matchPeople.find(p=>p.id===modal?.peer);
  const active=s.people.find(p=>p.id===thread);
  const incoming=s.people.filter(p=>signalsWith(s,p.id).incoming),sent=s.people.filter(p=>signalsWith(s,p.id).outgoing),matches=s.people.filter(p=>signalsWith(s,p.id).match);
  const validThread=Boolean(active&&signalsWith(s,thread).match);
  const available=s.remaining;
  swipeState.current={tab,blocked:Boolean(pendingModal)||busy,go:next=>navigate(next)};
  useEffect(()=>{
    const node=swipeHost.current;
    if(!node)return;
    return attachStationSwipe(node,{
      getTab:()=>swipeState.current.tab,
      // Assessment drafts stay mounted while the member moves between tabs.
      isBlocked:()=>swipeState.current.blocked||lock.current||historyEditDirty.current,
      onNavigate:(next:Tab)=>swipeState.current.go(next)
    });
  },[s.authenticated,me?.id]);
  async function refresh(){
    if(refreshInFlight.current)return;
    refreshInFlight.current=true;
    const rev=++serverRevision.current;
    try{const next=await request<Station>("/api/station");if(serverRevision.current===rev){liveRef.current=next;setLive(next);setNet("");}}
    catch{if(serverRevision.current===rev)setNet("회원 채널을 불러오지 못했어요.");}
    finally{refreshInFlight.current=false;}
  }
  useEffect(()=>{
    const tick=()=>{if(!document.hidden&&!lock.current)void refresh();};
    const stopPoll=pollWhileVisible(tick,12000);
    const boundary=setTimeout(tick,Math.max(0,Date.parse(s.nextAt)-Date.now())+100);
    document.addEventListener("visibilitychange",tick);
    return()=>{stopPoll();clearTimeout(boundary);document.removeEventListener("visibilitychange",tick);};
  },[s.nextAt]);
  useEffect(()=>{if(pendingModal&&!modal){historyEditDirty.current=false;dismiss();}},[pendingModal,modal]);
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(""),3500);return()=>clearTimeout(t);},[toast]);
  const [threadError,setThreadError]=useState("");
  useEffect(()=>{
    if(tab!=="harmony") return;
    let closed=false;
    setPickDaysLoading(true);setPickDaysError("");
    void window.OjjudaGetClient().then(db=>db.rpc("pajang_pick_days",{p_days:pickDaysWant}))
      .then(({data,error})=>{
        if(closed)return;
        if(error||!data)throw new Error("날짜 목록을 불러오지 못했어요.");
        const rows=Array.isArray(data.items)?data.items as PickDay[]:[];
        setPickDays(rows);
        if(typeof data.firstDay==="string")setPickFirstDay(data.firstDay);
        setPickDaysEnd(rows.length<pickDaysWant||pickDaysWant>=365);
      }).catch(()=>{if(!closed)setPickDaysError("날짜 목록을 불러오지 못했어요.");})
      .finally(()=>{if(!closed)setPickDaysLoading(false);});
    return()=>{closed=true;};
  },[tab,feedRevision,historyRevision,s.day,pickDaysWant,pickDaysRevision]);
  async function readThread(id:string,replace=false){
    if(threadRead.current&&!replace)return;
    const state=liveRef.current,owner=state.authenticated?state.me?.id:undefined;
    if(!owner||!signalsWith(state,id).match)return;
    threadRead.current?.abort();
    const controller=new AbortController();
    threadRead.current=controller;
    try{
      const rows=await request<Message[]>("/api/station?thread="+encodeURIComponent(id),{signal:controller.signal});
      const current=liveRef.current;
      if(!controller.signal.aborted&&current.authenticated&&current.me?.id===owner&&signalsWith(current,id).match){
        const visible=rows.filter(message=>(message.src===owner&&message.dst===id)||(message.src===id&&message.dst===owner));
        if(loadedThreads.current.owner!==owner){loadedThreads.current.owner=owner;loadedThreads.current.messages.clear();}
        const latest=visible.reduce<Message|undefined>((last,message)=>!last||message.at>last.at?message:last,undefined);
        loadedThreads.current.messages.set(id,latest?[latest]:[]);
        if(currentPeer.current===id){setMessages(visible);setThreadError("");}
      }
    }catch{
      if(!controller.signal.aborted)setThreadError("대화를 불러오지 못했어요.");
    }finally{if(threadRead.current===controller)threadRead.current=null;}
  }
  const threadOwner=s.authenticated?me?.id??"":"";
  useLayoutEffect(()=>{
    if(loadedThreads.current.owner!==threadOwner){
      loadedThreads.current.owner=threadOwner;loadedThreads.current.messages.clear();
    }
    setDraft(validThread?(draftByPeer.current.get(thread)??""):"");
    setMessages([]);setThreadError("");
    if(!validThread||tab!=="chat")return;
    void readThread(thread);
    const tick=()=>{if(!document.hidden&&!lock.current)void readThread(thread);};
    const stopPoll=pollWhileVisible(tick,4000);
    document.addEventListener("visibilitychange",tick);
    return ()=>{
      stopPoll();document.removeEventListener("visibilitychange",tick);
      threadRead.current?.abort();threadRead.current=null;
    };
  },[thread,tab,validThread,threadOwner]);
  const threadMessages=messages;
  const lastMsg=threadMessages.at(-1)?.id;
  const followChat=useRef(true);
  useLayoutEffect(()=>{followChat.current=true;},[thread]);
  useEffect(()=>{
    const log=bottom.current?.parentElement;
    if(log && lastMsg && followChat.current)log.scrollTop=log.scrollHeight;
  },[lastMsg,thread]);
  useEffect(()=>{
    const permitted=new Set(matches.map(person=>person.id));
    for(const map of [draftByPeer.current,pendingMessages.current,loadedThreads.current.messages])
      for(const id of map.keys())if(!permitted.has(id))map.delete(id);
  },[s]);
  useLayoutEffect(()=>{
    currentRoute.current=routeKey;
    window.scrollTo(0,restoredScroll.current??scrollPositions.current.get(routeKey)??0);
    restoredScroll.current=null;
  },[route]);
  useEffect(()=>{
    const previous=history.scrollRestoration;
    history.scrollRestoration="manual";
    const controller=createStationHistory(window,(dialog:Modal|null,scroll:number,cause:string)=>{
      navigationId.current++;
      scrollPositions.current.set(currentRoute.current,window.scrollY);
      const next=readRoute();
      restoredScroll.current=Number.isFinite(scroll)?scroll:null;
      if(next.tab==="today")setVisitedToday(true);
      if(next.tab==="assessments")setVisitedAssessments(true);
      if(next.tab==="harmony"){
        setVisitedHarmony(true);
        // A restored dialog keeps the page it was opened from; a route or a
        // traversal follows the address it lands on.
        if(cause!=="modal")setHarmonyView(location.hash==="#answers"?"answers":"people");
      }
      setModal(dialog);setError("");setRoute(next);
    },{
      canLeave:canLeaveDialog,
      persistDialog:(dialog:Modal|null)=>dialog?.kind==="suggestion"?"suggestion":null,
      restoreDialog:(kind:string)=>kind==="suggestion"&&readRoute().tab==="today"&&liveRef.current.me?{kind:"suggestion"}:null
    });
    navigation.current=controller;
    const bridge={openExternal:controller.openExternal,closeExternal:controller.closeExternal,canLeave:controller.canLeave};
    (window as any).OjjudaPajangHistory=bridge;
    window.dispatchEvent(new Event("pajang:history-ready"));
    const beforeUnload=(event:BeforeUnloadEvent)=>{
      if(!historyEditDirty.current)return;
      event.preventDefault();event.returnValue="";
    };
    window.addEventListener("beforeunload",beforeUnload);
    return ()=>{
      window.removeEventListener("beforeunload",beforeUnload);
      history.scrollRestoration=previous;controller.dispose();navigation.current=null;
      if((window as any).OjjudaPajangHistory===bridge)delete (window as any).OjjudaPajangHistory;
    };
  },[]);
  function canLeaveDialog(){
    if(lock.current)return false;
    if(!historyEditDirty.current)return true;
    if(!window.confirm("수정한 내용을 저장하지 않고 닫을까요?"))return false;
    historyEditDirty.current=false;
    return true;
  }
  function navigate(next:Tab,peer="",anchor:RouteAnchor="",replace=false){
    if(historyEditDirty.current&&!canLeaveDialog())return;
    const href=routeHref(next,peer,anchor);
    if(navigation.current?.visit(href,replace))return;
    navigationId.current++;
    scrollPositions.current.set(currentRoute.current,window.scrollY);
    if(href!==location.pathname+location.search+location.hash){
      if(replace)history.replaceState(history.state,"",href);else history.pushState(history.state,"",href);
    }
    if(next==="today")setVisitedToday(true);
    if(next==="assessments")setVisitedAssessments(true);
    if(next==="harmony"){
      setVisitedHarmony(true);
      setHarmonyView(anchor==="answers"?"answers":"people");
    }
    setModal(null);setError("");setRoute({tab:next,thread:peer});
  }
  useEffect(()=>{
    if(thread&&!validThread){
      navigate("inbox","","",true);
      setToast("이 대화방을 열 수 없어요.");
    }
  },[thread,validThread]);
  function open(m:Modal){
    if(historyEditDirty.current&&!canLeaveDialog())return;
    setError("");
    if(m.kind==="suggestion"&&(lock.current||pendingModal?.kind==="suggestion"||!me))return;
    if(m.kind==="answer"){
      if(me?.body)return;
      if(!theme){setToast("새 질문을 준비하고 있어요.");return;}
      const next={...m,period,questionId:theme.id,questionPrompt:themeText};
      if(!navigation.current?.open(next))setModal(next);
      return;
    }
    const next=m.answer||m.kind==="signal"?{...m,period}:m;
    if(!navigation.current?.open(next))setModal(next);
  }
  function editOwnAnswer(answer:AnswerEditTarget,stack=false){
    const state=liveRef.current;
    if(!state.authenticated||!state.me||answer.owner!==state.me.id||!canLeaveDialog())return;
    const question=currentStationQuestion(state);
    const current=Boolean(question&&answer.day===state.day&&answer.slot===state.slot&&answer.question===question.q.join(" "));
    const next:Modal=current
      ? {kind:"answer",period:state.day+"/"+state.slot,questionId:question!.id,questionPrompt:question!.q.join(" "),originalBody:state.me.body||answer.body,editTarget:answer}
      : {kind:"historyAnswer",editTarget:answer};
    setError("");
    if(!navigation.current?.open(next,null,{stack}))setModal(next);
  }
  function deleteOwnAnswer(answer:AnswerEditTarget&{replacementId?:string},stack=false){
    const state=liveRef.current;
    if(!state.authenticated||state.me?.id!==answer.owner||!canLeaveDialog())return;
    const next:Modal={kind:"deleteAnswer",editTarget:answer};setError("");
    if(!navigation.current?.open(next,null,{stack}))setModal(next);
  }
  function cancelOwnSignal(person:string,stack=false){
    const state=liveRef.current,owner=state.me?.id,relationship=signalsWith(state,person);
    if(lock.current||!state.authenticated||!owner||!relationship.outgoing||relationship.match)return;
    const next:Modal={kind:"cancelSignal",peer:person,signalAt:relationship.outgoing.at,pastOwner:owner};setError("");
    if(!navigation.current?.open(next,null,{stack}))setModal(next);
  }
  function answerPastQuestion(question:PastQuestion,stack=false){
    const owner=liveRef.current.me?.id;
    if(!owner||!liveRef.current.authenticated||!canLeaveDialog())return;
    // A balance window is answered by choice, an open one by words.
    if(question.kind==="balance"){
      const target:BalancePastTarget={day:question.day,slot:question.slot,question:question.question,
        choices:question.choices??[],questionIndex:question.questionIndex??null,myChoice:question.myChoice??null};
      const next:Modal={kind:"pastBalance",balanceTarget:target,pastOwner:owner};setError("");
      if(!navigation.current?.open(next,null,{stack}))setModal(next);
      return;
    }
    if(question.answered){
      if(question.canEdit&&typeof question.body==="string")editOwnAnswer({...question,body:question.body,owner,samples:question.samples},stack);
      return;
    }
    const next:Modal={kind:"pastAnswer",pastQuestion:question,pastOwner:owner};setError("");
    if(!navigation.current?.open(next,null,{stack}))setModal(next);
  }
  function dismiss(){if(historyEditDirty.current&&!canLeaveDialog())return;if(!navigation.current?.close())setModal(null);setError("");}
  function close(){if(!lock.current)dismiss();}
  function accountBusy(value:boolean){
    lock.current=value;setBusy(value);
    if(value){cancelAutoLocation();threadRead.current?.abort();}
  }
  function signalDraftKey(peerId:string,answer?:DiscoveryAnswer){return me?.id+"/"+peerId+"/"+(answer?.day??s.day)+"/"+(answer?.slot??s.slot);}
  function applySignalQuota(value:SignalCounts|SignalWallet,profileId:string){
    const previous=liveRef.current;
    if(previous.me?.id!==profileId)return;
    const next={...previous,remaining:value.remaining,freeRemaining:value.freeRemaining,paidRemaining:value.paidRemaining,
      ...("purchasingEnabled" in value?{purchasingEnabled:value.purchasingEnabled}:{})};
    serverRevision.current++;liveRef.current=next;setLive(next);
  }
  function go(t:Tab){navigate(t);}
  function startChat(p:string){setInbox("chat");navigate("chat",p);}
  function goBack(fallback:Tab){
    if(fallback==="inbox")setInbox("chat");
    if(navigation.current)navigation.current.back(routeHref(fallback));
    else navigate(fallback,"","",true);
  }
  async function act(action:string,b:Record<string,any>,forceLive=false):Promise<Station|null>{
    if(lock.current)return null;
    if(action==="answer"||action==="edit-answer"){
      const current=liveRef.current,question=currentStationQuestion(current);
      if(!question||b.day!==current.day||b.slot!==current.slot||b.questionId!==question.id){
        setToast(question?"질문이 바뀌었어요. 새 질문을 확인해 주세요.":"새 질문을 준비하고 있어요.");return null;
      }
      b={...b,expectedPerson:current.me?.id};
    }
    if((action==="delete-answer"||action==="cancel-signal")&&(!liveRef.current.authenticated||!b.expectedPerson||liveRef.current.me?.id!==b.expectedPerson))return null;
    const origin=navigationId.current;lock.current=true;setBusy(true);setError("");
    try{
      if(action==="delete"){
        const expectedPerson=me?.id;
        if(!expectedPerson)throw Error("account_changed");
        await removeAllExchangePhotos(expectedPerson);
        if(liveRef.current.me?.id!==expectedPerson)throw Error("account_changed");
      }
      serverRevision.current++;
      let next:Station;
      if(action==="answer"){
        const state=liveRef.current,owner=state.me?.id,question=currentStationQuestion(state);
        const controller=new AbortController();answerWrite.current=controller;
        const submission=await openAnswerSubmission({signal:controller.signal,isCurrent:()=>{
          const latest=liveRef.current,assigned=currentStationQuestion(latest);
          return latest.authenticated&&latest.me?.id===owner&&latest.day===b.day&&latest.slot===b.slot
            &&assigned?.id===b.questionId&&assigned?.q.join(" ")===question?.q.join(" ");
        }});
        try{
          const answerLocation=await submission.capture({enabled:state.locationEnabled===true});
          next=await submission.request("pajang_member",{p_action:action,p_data:{action,...b,answerLocation}});
          if(!next?.authenticated||next.me?.id!==owner)throw Error("account_changed");
        }finally{submission.dispose();if(answerWrite.current===controller)answerWrite.current=null;}
      }else next=await request<Station>("/api/station",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...b})});
      if((action==="delete-answer"||action==="cancel-signal")&&(!next?.authenticated||next.me?.id!==b.expectedPerson||liveRef.current.me?.id!==b.expectedPerson))return null;
      serverRevision.current++;if(action==="delete"){location.replace("./");return next;}setLive(next);setNet("");
      if(action==="radar-enable"||action==="radar-disable"||action==="delete-answer"||action==="cancel-signal")setFeedRevision(value=>value+1);
      if(action==="delete-answer"&&!b.replacementId&&b.day===next.day&&b.slot===next.slot)setAnswerDeletionRevision(v=>v+1);
      if(action==="block"||action==="answer"||action==="edit-answer"||action==="delete-answer"||action==="cancel-signal"||action==="profile"||action==="participate")setHistoryRevision(n=>n+1);
      return next;
    }catch(e){
      if(action==='radar-enable'||action==='radar-disable'){
        if(e instanceof Error && 'code' in e && e.code==='PT412')await refresh();
        throw e;
      }
      if(origin!==navigationId.current)return null;
      if(action==="cancel-signal"){
        if(e instanceof Error && "code" in e && (e.code==="PT409"||e.code==="42501")){
          await refresh();
          if(origin!==navigationId.current)return null;
          const current=cancellationState(liveRef.current,modal,recommendations);
          // Invalidate the confirmation even if the read failed or returned stale data.
          if(e.code==="42501"||!current?.matched)setModal({kind:"cancelSignal",pastOwner:b.expectedPerson});
        }else setError("취소 결과를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.");
        return null;
      }
      if(b.answerDay && e instanceof Error && "code" in e && (e.code==="PT409"||e.code==="42501")){
        dismiss();setToast("이 답변은 더 이상 볼 수 없어요.");setHistoryRevision(n=>n+1);void refresh();
      }else if(action!=="delete-answer"&&e instanceof Error && "code" in e && e.code==="PT409"){
        dismiss();setToast("질문 시간이 바뀌었어요. 새 질문을 확인해 주세요.");void refresh();
      }else{
        // The inline editor handles its own errors. Keep RPC messages out of unrelated dialogs.
        if(!modal&&(action==="answer"||action==="edit-answer")){
          if(e instanceof Error && "code" in e && e.code==="PT412")await refresh();
          throw e;
        }
        setError(e instanceof Error?(e.message==="account_changed"?"계정이 바뀌었어요. 다시 열어 주세요.":e.message):"다시 시도해 주세요.");
        if(e instanceof Error && "code" in e && e.code==="PT412")await refresh();
      }
      return null;
    }
    finally{lock.current=false;setBusy(false);}
  }
  function report(target:ReportTarget){
    if(!me||target.peer===me.id)return;
    open({kind:"report",reportTarget:target,pastOwner:me.id});
  }
  function reportAnswer(){
    if(!peer||!modal)return;
    const context=modal.intro?"자기소개"+(modal.intro.at?" · "+modal.intro.at:""):
      modal.balance?(modal.balance.day??s.day)+" · "+(modal.balance.slot?slotLabel(modal.balance.slot)+" · ":"")+"모두의 선택 · 선택 "+(modal.balance.choice+1):
      (row?.day??s.day)+" · "+(row?.slot??s.slot);
    report({kind:"answer",peer:peer.id,name:peer.name,context,
      body:modal.intro?.body??(modal.balance?[modal.balance.body,modal.balance.reason].filter(Boolean).join("\n"):peer.body),
      question:modal.intro?"자기소개":modal.balance?(modal.balance.question??"모두의 선택"):row?.question??themeText});
  }
  function signal(p:Person){const v=signalsWith(s,p.id);if(v.match){startChat(p.id);return;}if(v.outgoing){open({kind:"result",peer:p.id});return;}if(!available&&!s.purchasingEnabled){setToast("오늘의 신호를 모두 썼어요. 내일 다시 만나요.");return;}open({kind:"signal",peer:p.id});}
  function openNearbyProfile(id:string,answer?:NearbyAnswer){
    const person=s.nearbyPeople?.find(item=>item.id===id);
    if(!person)return;
    if(!answer){open({kind:"person",peer:id});return;}
    if(answer.kind==="balance"){
      const choice=answer.choice;
      if(typeof choice!=="number"||!Number.isInteger(choice)||choice<0)return;
      open({kind:"person",peer:id,balance:{choice,reason:answer.reason??"",day:answer.day,slot:answer.slot,
        question:answer.question,body:answer.body,at:answer.at}});
      return;
    }
    const relation=signalsWith(s,id);
    open({kind:"person",peer:id,answer:{...answer,peer:id,name:person.name,region:person.region,
      interest:person.interest,avatarId:person.avatarId,gender:person.gender,own:id===me?.id,sent:!!relation.outgoing,received:!!relation.incoming}});
  }
  async function balanceSignal(person:BalancePerson,day:string,note="",slot?:"am"|"pm"):Promise<{remaining:number;match:boolean}|null>{
    if(lock.current)return null;
    const state=liveRef.current;
    if(!state.remaining&&!state.purchasingEnabled){setToast("오늘의 신호를 모두 썼어요. 내일 다시 만나요.");return null;}
    lock.current=true;setBusy(true);setError("");
    try{
      const db=await window.OjjudaGetClient();
      const {data,error}=await db.rpc("pajang_balance_signal",{p_peer:person.id,p_day:day,p_note:note,...(slot?{p_slot:slot}:{})});
      if(error)throw Object.assign(new Error(error.message),{code:error.code});
      const result=data as {remaining:number;match:boolean};
      setFeedRevision(value=>value+1);
      void refresh();
      return result;
    }catch(cause){
      setToast(cause instanceof Error?cause.message:"신호를 보내지 못했어요.");
      return null;
    }finally{lock.current=false;setBusy(false);}
  }
  function openBalanceSignal(person:BalancePerson&{choice?:number;reason?:string;day?:string;signalable?:boolean}){
    if(lock.current)return;
    const balance={choice:person.choice??0,reason:person.reason??"",day:person.day,signalable:person.signalable};
    if(balance.signalable===false){open({kind:"person",peer:person.id,balance});return;}
    if(liveRef.current.remaining>0){void deliver(person.id,"",undefined,balance);return;}
    open({kind:"signal",peer:person.id,balance});
  }
  function deckAnswer(item:PickItem,day:PickDay):DiscoveryAnswer{
    return {peer:item.id,avatarId:item.avatarId,gender:item.gender,name:item.name,region:item.region,
      interest:item.interest,day:day.day,slot:item.slot??"pm",at:item.at,question:item.question??"",
      body:item.body??"",own:item.own,sent:item.sent,received:item.received};
  }
  async function introSignal(person:{id:string},note=""):Promise<{remaining:number;match:boolean}|null>{
    if(lock.current)return null;
    const state=liveRef.current;
    if(!state.remaining&&!state.purchasingEnabled){setToast("오늘의 신호를 모두 썼어요. 내일 다시 만나요.");return null;}
    lock.current=true;setBusy(true);setError("");
    try{
      const db=await window.OjjudaGetClient();
      const {data,error}=await db.rpc("pajang_intro_signal",{p_peer:person.id,p_note:note});
      if(error)throw Object.assign(new Error(error.message),{code:error.code});
      const result=data as {sent:boolean;match:boolean;remaining:number};
      setFeedRevision(value=>value+1);
      void refresh();
      return result;
    }catch(cause){
      setToast(cause instanceof Error?cause.message:"신호를 보내지 못했어요.");
      return null;
    }finally{
      lock.current=false;setBusy(false);
    }
  }
  function openIntroSignal(person:IntroPerson){
    open({kind:"signal",peer:person.id,intro:{body:person.body,at:person.at}});
  }
  async function matchSignal(person:{id:string},note="",assessment=false):Promise<{remaining:number;match:boolean}|null>{
    if(lock.current)return null;
    const state=liveRef.current;
    if(!state.remaining&&!state.purchasingEnabled){setToast("오늘의 신호를 모두 썼어요. 내일 다시 만나요.");return null;}
    lock.current=true;setBusy(true);setError("");
    try{
      const db=await window.OjjudaGetClient();
      const {data,error}=await db.rpc(assessment?"pajang_assessment_signal":"pajang_match_signal",{p_peer:person.id,p_note:note,...(assessment?{p_person:state.me?.id}:{})});
      if(error)throw Object.assign(new Error(error.message),{code:error.code});
      const result=data as {sent:boolean;match:boolean;remaining:number};
      setFeedRevision(value=>value+1);
      void refresh();
      return result;
    }catch(cause){
      setToast(cause instanceof Error?cause.message:"신호를 보내지 못했어요.");
      return null;
    }finally{
      lock.current=false;setBusy(false);
    }
  }
  function openMatchSignal(person:MatchPerson){
    if(lock.current)return;
    const match={text:person.activity?.text??"",assessment:person.activity?.kind==="assessment"};
    if(liveRef.current.remaining>0){void deliver(person.id,"",undefined,undefined,undefined,match);return;}
    open({kind:"signal",peer:person.id,match});
  }
  async function openHistoryChat(id:string) {
    if(signalsWith(s,id).match && s.people.some(person=>person.id===id)){startChat(id);return;}
    const origin=navigationId.current;
    const next=await act("state",{});
    if(origin!==navigationId.current)return;
    if(next && signalsWith(next,id).match)startChat(id);
    else {setToast("이 대화방을 열 수 없어요.");setHistoryRevision(n=>n+1);}
  }
  async function enterMember(){
    if(lock.current)return;setBusy(true);lock.current=true;setError("");
    try{const n=await request<Station>("/api/station");setLive(n);setNet("");if(!n.authenticated){setError("회원 채널은 로그인이 필요해요.");return;}
      if(n.me){go("today");}else{location.replace("./");}}
    catch{setError("회원 채널에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.");}finally{lock.current=false;setBusy(false);}
  }
  const waiting=incoming.filter(p=>!signalsWith(s,p.id).match);
  const signalCount=waiting.length;
  const shownSignals=inbox==="sent"?sent:waiting;
  async function deliver(peerId:string,note:string,answer?:DiscoveryAnswer,balance?:BalanceContext,intro?:{body:string;at?:string},match?:{text?:string;assessment?:boolean}){
    if(match){
      const origin=navigationId.current;
      const result=await matchSignal({id:peerId},note,match.assessment===true);
      if(!result||origin!==navigationId.current)return;
      signalDrafts.current.delete(signalDraftKey(peerId,answer));
      if(result.match){setToast("서로의 신호가 닿았어요.");void openHistoryChat(peerId);}
      else{if(modal?.kind==="signal")dismiss();setToast("신호를 보냈어요. 남은 신호 "+result.remaining+"개");}
      return;
    }
    if(intro){
      const origin=navigationId.current;
      const result=await introSignal({id:peerId},note);
      if(!result||origin!==navigationId.current)return;
      signalDrafts.current.delete(signalDraftKey(peerId,answer));
      if(result.match){setToast("서로의 신호가 닿았어요.");void openHistoryChat(peerId);}
      else{if(modal?.kind==="signal")dismiss();setToast("신호를 보냈어요. 남은 신호 "+result.remaining+"개");}
      return;
    }
    if(balance){
      const origin=navigationId.current;
      const result=await balanceSignal({id:peerId} as BalancePerson,balance.day??s.day,note,balance.slot);
      if(!result||origin!==navigationId.current)return;
      signalDrafts.current.delete(signalDraftKey(peerId,answer));
      if(result.match){setToast("서로의 신호가 닿았어요.");void openHistoryChat(peerId);}
      else{if(modal?.kind==="signal")dismiss();setToast("신호를 보냈어요. 남은 신호 "+result.remaining+"개");}
      return;
    }
    const draftKey=signalDraftKey(peerId,answer);signalDrafts.current.set(draftKey,note);
    if(!available){
      if(s.purchasingEnabled)open({kind:"signal",peer:peerId,answer});
      else setToast("오늘의 신호를 모두 썼어요. 내일 다시 만나요.");
      return;
    }
    const origin=navigationId.current;
    const next=await act("signal",{peer:peerId,note,...(answer?{answerDay:answer.day,answerSlot:answer.slot}:{day:s.day,slot:s.slot})});
    if(!next)return;
    signalDrafts.current.delete(draftKey);
    setHistoryRevision(n=>n+1);
    setFeedRevision(n=>n+1);
    if(origin!==navigationId.current)return;
    if(signalsWith(next,peerId).match)startChat(peerId);
    else{if(modal?.kind==="signal")dismiss();setToast("신호를 보냈어요. 남은 신호 "+next.remaining+"개");}
  }
  async function sendMessage(){
    const submitted=draft,body=submitted.trim(),peerId=thread;
    if(!body||maskedTextLength(body)>500||lock.current||!validThread)return;
    let message=pendingMessages.current.get(peerId);
    if(!message||message.body!==body){
      message={body,id:crypto.randomUUID()};pendingMessages.current.set(peerId,message);
    }
    const saved=await act("message",{peer:peerId,...message});
    if(!saved)return;
    pendingMessages.current.delete(peerId);
    if(draftByPeer.current.get(peerId)===submitted){
      draftByPeer.current.delete(peerId);
      if(currentPeer.current===peerId)setDraft("");
    }
    if(currentPeer.current===peerId){followChat.current=true;void readThread(peerId,true);}
  }
  // 사람의 두 화면. '어울리는 사람'은 추천 목록이고, '질문 답변'은 고른 질문 하나의
  // 답변만 보여 준다. 지난 질문으로 가는 길은 질문 선택 단추 하나뿐이다.
  const pastDays=pickDays.filter(item=>item.day!==s.day);
  // Two windows open a day. The top sheet asks the one that is open now; after
  // noon the morning window is still readable behind it.
  const windowIsBalance=Boolean(theme&&theme.kind!=="question");
  const otherSlot:"am"|"pm"=s.slot==="am"?"pm":"am";
  const todayCard=pickDays.find(item=>item.day===s.day);
  const otherWindow=todayCard?.windows?.find(item=>item.slot===otherSlot&&item.question?.trim());
  const otherKind:"balance"|"question"|null=s.slot==="pm"
    ?otherWindow?.kind??(theme?.kind?(windowIsBalance?"question":"balance"):null):null;
  const yearStart=new Date(Date.parse(s.day+"T00:00:00Z")-364*86400000).toISOString().slice(0,10);
  const firstPickDay=pickFirstDay>yearStart?pickFirstDay:yearStart;
  const viewingToday=answerView.day===s.day;
  const pickerLabel=(viewingToday?"오늘":dayLabel(answerView.day,s.day))+" "+slotLabel(answerView.slot);
  // A day lists the windows it actually holds, so each 오전·오후 row in the sheet
  // names the question behind it instead of only its date.
  function windowsOf(item:PickDay):PickWindow[]{
    if(item.windows?.length)return item.windows;
    return (item.questions??[]).map(question=>({slot:question.slot,
      kind:(item.kind==="question"?"question":"balance") as "balance"|"question",
      questionIndex:null,question:question.question}));
  }
  const windowCount=(slot:"am"|"pm")=>todayCard?.windows?.find(item=>item.slot===slot)?.count??null;
  const answerGroups:AnswerGroup[]=[];
  if(theme){
    answerGroups.push({day:s.day,label:"오늘",options:[{key:"today/"+s.slot,day:s.day,slot:s.slot,
      kind:windowIsBalance?"balance":"question",title:themeText,
      count:windowCount(s.slot),own:Boolean(me?.body)}]});
  }
  if(otherKind&&(answerGroups.length||otherWindow)){
    if(!answerGroups.length)answerGroups.push({day:s.day,label:"오늘",options:[]});
    answerGroups[0].options.push({key:"today/"+otherSlot,day:s.day,slot:otherSlot,kind:otherKind,
      title:otherWindow?.question??"",
      count:windowCount(otherSlot),own:false});
  }
  for(const item of pastDays){
    const options:AnswerOption[]=windowsOf(item).map((window,index)=>({
      key:item.day+"/"+window.slot+"/"+window.kind+"/"+index,day:item.day,slot:window.slot,
      title:window.question||"",kind:window.kind,count:window.count??null,
      own:Boolean(window.mine?.answered||window.mine?.choice!=null)
    }));
    if(options.length)answerGroups.push({day:item.day,label:dayLabel(item.day,s.day),options});
  }
  function selectHarmony(view:"people"|"answers"){
    setHarmonyView(view);
    // The sub-tab belongs to the page it is on, so the address follows it with
    // no extra Back step between 어울리는 사람 and 질문 답변.
    const href=routeHref("harmony","",view==="answers"?"answers":"");
    if(href===location.pathname+location.search+location.hash)return;
    if(!navigation.current?.visit(href,true))history.replaceState(history.state,"",href);
  }
  function chooseAnswer(day:string,slot:"am"|"pm",option:AnswerOption){
    setPendingDay(null);
    setAnswerView({day,slot,kind:option.kind==="mixed"?undefined:option.kind,question:option.title||undefined});dismiss();
  }
  function chooseAnswerDay(day:string){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<firstPickDay||day>s.day)return;
    if(day===s.day){setAnswerView({day:s.day,slot:s.slot});dismiss();return;}
    const found=pastDays.find(item=>item.day===day);
    if(found){setAnswerView({day,slot:windowsOf(found)[0]?.slot??"pm"});dismiss();return;}
    // The date list grows only as far as this date needs. The answer arrives in
    // the effect below, after the list knows whether that day holds anything.
    const days=Math.floor((Date.parse(s.day+"T00:00:00Z")-Date.parse(day+"T00:00:00Z"))/86400000)+1;
    setPickDaysLoading(true);setPendingDay(day);
    setPickDaysWant(value=>Math.max(value,Math.min(365,days)));
    setPickDaysRevision(value=>value+1);
  }
  useEffect(()=>{
    if(!pendingDay||pickDaysLoading||pickDaysError)return;
    const found=pastDays.find(item=>item.day===pendingDay);
    if(found)setAnswerView({day:found.day,slot:windowsOf(found)[0]?.slot??"pm"});
    else setToast("선택한 날짜의 질문을 찾지 못했어요.");
    dismiss();setPendingDay(null);
  },[pendingDay,pickDays,pickDaysLoading,pickDaysError]);
  useEffect(()=>{
    // A new day starts on its own question instead of this time yesterday.
    if(answerDay.current===s.day)return;
    answerDay.current=s.day;
    setAnswerView({day:s.day,slot:s.slot});setPendingDay(null);
  },[s.day]);
  const selectedCurrent=answerView.day===s.day&&answerView.slot===s.slot;
  const selectedDay=pickDays.find(item=>item.day===answerView.day);
  const selectedWindow=selectedDay?windowsOf(selectedDay).find(item=>item.slot===answerView.slot
    &&(!answerView.kind||item.kind===answerView.kind)&&(!answerView.question||item.question===answerView.question)):undefined;
  const selectedQuestion:PastQuestion|null=selectedCurrent?(theme?{
    day:s.day,slot:s.slot,kind:windowIsBalance?"balance":"question",question:themeText,
    samples:theme.answers,choices:theme.answers,questionIndex:theme.balanceIndex,
    answered:Boolean(me?.body),body:me?.body,canEdit:Boolean(me?.body)
  }:null):selectedWindow?{
    day:answerView.day,slot:answerView.slot,kind:selectedWindow.kind,question:selectedWindow.question,
    choices:selectedWindow.choiceLabels,questionIndex:selectedWindow.questionIndex
  }:viewingToday&&otherKind?{
    day:answerView.day,slot:answerView.slot,kind:otherKind,question:otherWindow?.question??""
  }:null;
  const answerActionScope=useRef("");
  const selectedScope=JSON.stringify([me?.id??"",selectedQuestion?.day,selectedQuestion?.slot,
    selectedQuestion?.kind,selectedQuestion?.question,selectedCurrent?theme?.id:null]);
  answerActionScope.current=selectedScope;
  function answerSelectedQuestion(question:PastQuestion){
    const state=liveRef.current;
    if(answerActionScope.current!==selectedScope||!state.authenticated||state.me?.id!==me?.id
      ||question.day!==answerView.day||question.slot!==answerView.slot
      ||(selectedQuestion?.question&&question.question!==selectedQuestion.question))return;
    if(selectedCurrent&&question.kind==="question"){
      const latest=currentStationQuestion(state);
      if(state.day!==question.day||state.slot!==question.slot||latest?.id!==theme?.id
        ||latest?.q.join(" ")!==question.question)return;
      if(state.me?.body)editOwnAnswer({...question,owner:state.me.id,body:state.me.body});
      else open({kind:"answer"});
      return;
    }
    answerPastQuestion(question);
  }
  // One question, one board. 
  function answerBoard(){
    const active=tab==="harmony"&&harmonyView==="answers";
    if(answerView.day!==s.day){
      const item=pastDays.find(candidate=>candidate.day===answerView.day);
      if(!item)return <div className="empty deck-empty"><span className="emptyicon" aria-hidden="true"><I n="clock" s={22}/></span>
        <h3>그날의 질문을 불러오지 못했어요</h3><p>질문 고르기에서 다른 날짜를 골라 주세요.</p>
        <button className="secondary" type="button" onClick={()=>setAnswerView({day:s.day,slot:s.slot})}>오늘 질문 보기<I n="arrow" s={16}/></button></div>;
      return <PickDaySlide station={s} day={item} slot={answerView.slot} active={active}
        onPeople={rows=>setBalancePeople(rows.map(row=>({...row,choice:row.choice??undefined,reason:row.reason??""})))}
        onProfile={(row,day)=>(row.kind??day.kind)==="balance"
          ?open({kind:"person",peer:row.id,balance:{choice:row.choice??0,reason:row.reason??"",day:day.day,signalable:day.mine?.choice!=null}})
          :open({kind:"person",peer:row.id,answer:deckAnswer(row,day)})}
        onBalanceSignal={(row,day)=>(row.kind??day.kind)==="question"
          ?open({kind:"signal",peer:row.id,answer:deckAnswer(row,day)})
          :openBalanceSignal({...row,day:day.day,signalable:day.mine?.choice!=null})}
        onChat={startChat}/>;
    }
    const guide=(kind:"today"|"past")=>{if(kind==="past")open({kind:"questionPicker"});else go("today");};
    if(answerView.slot!==s.slot&&otherKind){
      return otherKind==="balance"
        ? <BalanceFeed station={s} active={active} revision={feedRevision} side={feedSide} onSide={setFeedSide} slot={otherSlot}
            onToast={setToast} onPeople={setBalancePeople}
            onProfile={item=>open({kind:"person",peer:item.id,balance:{choice:item.choice,reason:item.reason}})}
            onSignal={item=>openBalanceSignal(item)} onChat={startChat} onGuide={guide}/>
        : <PickDaySlide station={s} slot={otherSlot}
            day={{day:s.day,kind:"question",questionIndex:null,answers:0,choices:[],questions:[],mine:{}}}
            active={active}
            onPeople={rows=>setBalancePeople(rows.map(row=>({...row,choice:row.choice??undefined,reason:row.reason??""})))}
            onProfile={(row,day)=>open({kind:"person",peer:row.id,answer:deckAnswer(row,day)})}
            onBalanceSignal={(row,day)=>open({kind:"signal",peer:row.id,answer:deckAnswer(row,day)})}
            onChat={startChat}/>;
    }
    if(!theme)return <p className="notice" role="status">새 질문을 준비하고 있어요.</p>;
    return windowIsBalance
      ? <BalanceFeed station={s} active={active} revision={feedRevision} side={feedSide} onSide={setFeedSide} slot={s.slot}
          onToast={setToast} onPeople={setBalancePeople}
          onProfile={item=>open({kind:"person",peer:item.id,balance:{choice:item.choice,reason:item.reason}})}
          onSignal={item=>openBalanceSignal(item)} onChat={startChat} onGuide={guide}/>
      : <PickDaySlide station={s} slot={s.slot}
          day={{day:s.day,kind:"question",questionIndex:null,answers:0,choices:[],questions:[],mine:{}}}
          active={active}
          onPeople={rows=>setBalancePeople(rows.map(row=>({...row,choice:row.choice??undefined,reason:row.reason??""})))}
          onProfile={(row,day)=>open({kind:"person",peer:row.id,answer:deckAnswer(row,day)})}
          onBalanceSignal={(row,day)=>open({kind:"signal",peer:row.id,answer:deckAnswer(row,day)})}
          onChat={startChat}/>;
  }
  function goAnswers(){
    setAnswerView({day:s.day,slot:s.slot});
    if(tab!=="harmony"){navigate("harmony","","answers");return;}
    selectHarmony("answers");
  }
  function goAssessments(){navigate("assessments");}
  function goMatches(){
    if(tab!=="harmony"){navigate("harmony");return;}
    selectHarmony("people");
  }
  const modalTitle=modal?({answer:answerTitle,historyAnswer:"답변 수정",deleteAnswer:"답변 삭제",cancelSignal:"신호 취소",pastQuestions:"지난 질문",pastAnswer:"지난 질문에 답변하기",pastBalance:"지난 선택 질문",questionPicker:"질문 고르기",cardBackground:"배경 꾸미기",suggestion:"이 질문 어때요?",signal:"신호 보내기",buySignals:"추가 신호 구매",result:"신호 상태",setup:"회원 프로필 만들기",channels:"채널 선택",help:"오쭈다 소개팅 이용 안내",block:"프로필 차단",report:"신고하기",delete:"오쭈다 소개팅 기록 삭제",person:"상대 프로필",answers:"내가 남긴 답변",logout:"로그아웃",withdraw:"오쭈다 회원탈퇴"}[modal.kind]):"";
  return <AnswerLikesProvider key={s.authenticated?me?.id:"guest"} owner={me?.id??""}><div className="station-layout" ref={swipeHost}>
    <StationNavigation tab={tab} onGo={go} pending={signalCount}/>
    <main className="wrap station-content" id="station-content">
    {(net||threadError)&&<div className="notice" role="status">{net||threadError}<button onClick={()=>{void refresh();if(thread)void readThread(thread);}}>다시 연결</button></div>}
    {tab==="radar"&&<><button className="return-today" onClick={()=>go("today")}><I n="back" s={15}/>오늘</button><NearbyRadar station={s} sample={false} autoLocation={autoLocation} onLocationChange={cancelAutoLocation} onProfile={openNearbyProfile} onJoin={()=>location.assign("./")} onSettings={async (cell,accountId)=>Boolean(await act(cell?"radar-enable":"radar-disable",cell?{...cell,consent:true,shareBearing:true,accountId,locationVersion:s.locationVersion}:{accountId,locationVersion:s.locationVersion},true))}/></>}
    {visitedToday&&<div className="today-page" hidden={tab!=="today"}>
      <BalanceHero station={s} active={tab==="today"} onToast={setToast}
        onAnswer={async (body,previousBody)=>{const saved=await act(previousBody===undefined?"answer":"edit-answer",{
          body,day:s.day,slot:s.slot,questionId:theme?.id,
          ...(previousBody===undefined?{archive:true,publicationPolicy:"year-v1"}:{previousBody})});
          if(saved)setToast(previousBody===undefined?"답변을 저장했어요.":"답변을 수정했어요.");return Boolean(saved);}}
        onDeleteAnswer={()=>{if(me?.body&&theme)deleteOwnAnswer({owner:me.id,day:s.day,slot:s.slot,question:themeText,body:me.body});}}
        answerDeletionRevision={answerDeletionRevision}
        onBuySignals={()=>open({kind:"buySignals"})}
        onPastQuestions={()=>open({kind:"pastQuestions",pastOwner:me?.id})}
        onSuggestion={()=>open({kind:"suggestion"})}
        onNearby={()=>go("radar")}
        onVoted={choice=>{setFeedRevision(value=>value+1);if(choice===null)setFeedSide("all");}}
        onSetup={()=>open({kind:"setup"})}
        onShowSide={side=>{setFeedSide(side);goAnswers();}}/>
    </div>}
    {visitedAssessments&&<section className="innerpage assessments-page" hidden={tab!=="assessments"} aria-label="성향검사">
      <AssessmentHub key={me?.id??"guest"} station={s} active={tab==="assessments"} revision={feedRevision}
        onToast={setToast} onChanged={()=>setFeedRevision(value=>value+1)} onMatches={goMatches}/>
    </section>}
    {visitedHarmony&&<section className="harmony-page" id="harmony" hidden={tab!=="harmony"} aria-labelledby="harmony-heading">
      <div className="harmony-heading"><h1 id="harmony-heading">사람</h1></div>
      <div className="seg harmony-seg" role="tablist" aria-label="사람 보기">
        {([["people","어울리는 사람"],["answers","질문 답변"]] as const).map(([key,label])=>
          <button key={key} type="button" role="tab" id={"harmony-tab-"+key} aria-controls={"harmony-panel-"+key}
            aria-selected={harmonyView===key} tabIndex={harmonyView===key?0:-1} className={harmonyView===key?"on":""}
            onKeyDown={event=>moveTab(event,index=>selectHarmony(index===0?"people":"answers"))}
            onClick={()=>selectHarmony(key)}>{label}</button>)}
      </div>
      <div className="harmony-panel" role="tabpanel" id="harmony-panel-people" aria-labelledby="harmony-tab-people"
        hidden={harmonyView!=="people"}>
        <MatchPeopleFeed station={s} active={tab==="harmony"&&harmonyView==="people"} revision={feedRevision}
          onPeople={setMatchPeople}
          onChanged={()=>setFeedRevision(value=>value+1)}
          onProfile={item=>open({kind:"person",peer:item.id,match:{text:item.activity?.text??"",assessment:item.activity?.kind==="assessment"}})}
          onSignal={openMatchSignal} onCancelSignal={cancelOwnSignal} onChat={startChat} onNext={goAnswers} onToday={()=>go("today")} onAssessments={goAssessments}/>
      </div>
      <div className="harmony-panel" role="tabpanel" id="harmony-panel-answers" aria-labelledby="harmony-tab-answers"
        hidden={harmonyView!=="answers"}>
        <div className="answer-bar">
          <button type="button" className="question-picker" aria-haspopup="dialog"
            onClick={()=>open({kind:"questionPicker"})}>
            <I n="clock" s={15}/>
            <span className="question-picker-label">{pickerLabel}</span>
            <span className="question-picker-note">질문 고르기</span>
            <I n="chevron" s={14}/>
          </button>
          <SelectedQuestionAnswer key={selectedScope} owner={s.authenticated?me?.id??"":""}
            question={selectedQuestion} current={selectedCurrent} currentDay={s.day} currentSlot={s.slot}
            active={tab==="harmony"&&harmonyView==="answers"} revision={historyRevision+feedRevision}
            onChoose={answerSelectedQuestion}/>
        </div>
        {pickDaysError?<p className="notice" role="alert">{pickDaysError}
          <button type="button" onClick={()=>setPickDaysRevision(value=>value+1)}>다시 시도</button></p>:null}
        <div className="answer-board" key={answerView.day+"/"+answerView.slot+"/"+historyRevision}>{answerBoard()}</div>
      </div>
    </section>}
    {tab==="inbox"&&<section className="innerpage inbox-page pj-visual-inbox">
      <div className="channel-heading"><h1>대화</h1></div>
      <section aria-labelledby="inbox-signals-title">
        <div className="pj-visual-inbox-heading">
          <h2 id="inbox-signals-title">{inbox==="sent"?"보낸 신호":"받은 신호"} <span>{shownSignals.length}</span></h2>
          <button type="button" className="textbtn" onClick={()=>setInbox(inbox==="sent"?"received":"sent")}>
            {inbox==="sent"?"받은 신호":"보낸 신호"} {inbox==="sent"?waiting.length:sent.length}<I n="right" s={15}/>
          </button>
        </div>
        {shownSignals.length?<div className={inbox==="sent"?"listbox":"pj-visual-incoming-grid"}>
          {shownSignals.map(p=><ListPerson key={p.id} p={p} station={s} busy={busy}
            onProfile={()=>open({kind:"person",peer:p.id})}
            onCancel={inbox==="sent"?()=>cancelOwnSignal(p.id):undefined} onAction={()=>inbox==="sent"?signal(p):void deliver(p.id,"")} type={inbox==="sent"?"sent":"received"}/>)}
        </div>:<Blank icon="letter" title={inbox==="sent"?"아직 보낸 신호가 없어요":"아직 받은 신호가 없어요"}
          body="마음이 닿는 사람에게 먼저 인사해 보세요." button="사람 둘러보기" onClick={goMatches}/>}
        {inbox!=="sent"&&waiting.length>0&&<small className="accept-note">수락하면 신호 1개를 써요 · 남은 {available}개{!!s.paidRemaining&&` (무료 ${s.freeRemaining??0} · 구매 ${s.paidRemaining})`}</small>}
        {inbox==="sent"&&sent.length>0&&<small className="accept-note">상대가 신호를 보내면 대화가 열려요.</small>}
      </section>
      <section className="pj-visual-chats" aria-labelledby="inbox-chats-title">
        <div className="pj-visual-inbox-heading"><h2 id="inbox-chats-title">이어지는 대화 <span>{matches.length}</span></h2></div>
        {matches.length?<div className="listbox">{matches.map(p=><ListPerson key={p.id} p={p} station={s} busy={busy}
          loadedMessages={loadedThreads.current.owner===threadOwner?loadedThreads.current.messages.get(p.id):undefined}
          onProfile={()=>open({kind:"person",peer:p.id})} onAction={()=>startChat(p.id)} type="chat"/>)}</div>:
          <Blank icon="chat" title="아직 이어지는 대화가 없어요" body="서로 신호를 보내면 대화가 열려요."/>}
      </section>
      {error&&!modal&&<p className="error" role="alert">{error}</p>}
    </section>}
    {tab==="chat"&&active&&validThread&&<section className="innerpage" key={thread}>
      <ChatExchange key={active.id} peer={active.id} owner={me?.id||""} name={active.name} region={active.region} avatarId={active.avatarId} lastMessage={lastMsg}>
        {({notification,actions})=><><div className="chatbox">
          <div className="chatheader">
            <button className="iconbtn" aria-label="뒤로가기" onClick={()=>goBack("inbox")}><I n="back"/></button>
            <button className="person" onClick={()=>open({kind:"person",peer:active.id})}>
              <CharacterPortrait id={active.avatarId} gender={active.gender}/>
              <span><strong>{active.name}</strong><small>서로 신호를 보낸 회원</small></span>
            </button>
            <button className="quiet" onClick={()=>report({kind:"profile",peer:active.id,name:active.name})}>신고</button>
            <button className="quiet" onClick={()=>open({kind:"block",peer:active.id})}>차단</button>
          </div>
          <div className="pj-chat-view">
            <ChatScenery key={me?.id} self={me?.avatarId} peer={active.avatarId}/>
            <div className="chatlog" onScroll={event=>{const log=event.currentTarget;followChat.current=log.scrollHeight-log.scrollTop-log.clientHeight<64;}}>
              {threadMessages.length===0?<div className="chatintro"><I n="wave" s={32}/><p>두 사람의 대화가 열렸어요.</p><small>오늘의 답변을 떠올리며 첫인사를 건네 보세요.</small></div>:<>
                {threadMessages.length>=100&&<p className="chatnote">최근 메시지 100개</p>}
                {threadMessages.map(m=><div key={m.id} className={"bubbleline "+(m.src===me?.id?"mine":"")}><p>{m.body}</p><span className="bubblemeta"><time>{fmtClock(m.at)}</time>{m.src===active.id&&m.dst===me?.id&&<button type="button" className="message-report" aria-label={fmtClock(m.at)+"에 받은 메시지 신고"} onClick={()=>report({kind:"message",peer:active.id,name:active.name,messageId:m.id,body:m.body,context:new Date(m.at).toISOString()})}>신고</button>}</span></div>)}
              </>}
              {notification}<div ref={bottom}/>
            </div>
          </div>
          {error&&!modal&&<p className="error" role="alert">{error}</p>}
          <form className="composer" onSubmit={e=>{e.preventDefault();void sendMessage();}}>
            <input maxLength={textInputMaxLength(draft,500)} aria-label="메시지" placeholder="메시지를 입력해 주세요" value={draft}
              onChange={e=>{setDraft(e.target.value);draftByPeer.current.set(thread,e.target.value);}}/>
            <button aria-label="메시지 보내기" disabled={busy||!draft.trim()||maskedTextLength(draft.trim())>500}><I n="send" s={18}/></button>
          </form>
        </div>{actions}</>}
      </ChatExchange>
    </section>}

    {(tab==="profile"||Boolean(currentProfileOwner&&profileDraftOwner===currentProfileOwner))&&<section className="station-account innerpage" hidden={tab!=="profile"}>
      <div className="channel-heading account-heading pj-visual-profile-heading"><h1>내 정보</h1>
        {s.authenticated&&me&&<div className="pj-visual-profile-identity"><CharacterPortrait id={me.avatarId} gender={me.gender} large/>
          <span><strong>{me.name}</strong><small>{introDetails(me)}</small></span>
        </div>}
      </div>
      {/* 프로필 수정과 교환용 사진은 한 번 더 누르지 않아도 바로 펼쳐진다. */}
      {s.authenticated&&me?<div className="ojjuda-settings">
        {tab==="profile"&&<section className="profile-inline profile-inline-photos" aria-labelledby="profile-photos-title">
          <h2 id="profile-photos-title">내 사진</h2>
          <MyExchangePhotos key={me.id}/>
        </section>}
        <section className="profile-inline profile-inline-editor" aria-labelledby="profile-edit-title">
          <h2 id="profile-edit-title">내 프로필 수정</h2>
          <ExchangeProfileEditor key={me.id} profileId={me.id} active={tab==="profile"} onBackground={()=>open({kind:"cardBackground",cardOwner:me.id})} onSaved={saved=>{
            const current=liveRef.current;if(current.me?.id!==saved.person)return;
            const next={...current,me:{...current.me,name:saved.name,region:saved.region,interest:saved.interest,
              gender:saved.showGender?(saved.gender??saved.avatarCollection):null,avatarId:saved.showGender?saved.avatar.id:hiddenCharacterId}};
            serverRevision.current++;liveRef.current=next;setLive(next);setHistoryRevision(n=>n+1);
            setToast("프로필을 저장했어요.");void refresh();
          }}/>
        </section>
        {tab==="profile"&&<AccountSettings profileId={me.id} onOpen={kind=>open({kind})}/>}
      </div>:
      <div className="ojjuda-settings"><Blank icon="user" title="오쭈다 소개팅에 참여해 주세요" body="오쭈다 회원 정보로 시작할 수 있어요." button="참여하기" onClick={()=>void enterMember()}/></div>}</section>}
    </main>{toast&&<div role="status" className="toast">{toast}</div>}
  {modal&&<Dialog key={modal.kind} close={close} title={cancellation?.matched?"신호 연결":modalTitle} busy={busy}>
    {modal.kind==="cardBackground"&&s.authenticated&&me&&<CardBackgroundEditor key={me.id} person={me}
      onBusyChange={accountBusy} onChanged={()=>setFeedRevision(value=>value+1)}
      onSaved={()=>{
        if(liveRef.current.me?.id!==me.id)return;
        setFeedRevision(value=>value+1);dismiss();setToast("내 카드 배경을 바꿨어요.");
      }}/>}
    {modal.kind==="report"&&me&&modal.reportTarget&&<ReportForm key={me.id+modal.reportTarget.kind+modal.reportTarget.peer+(modal.reportTarget.messageId??"")} profileId={me.id} target={modal.reportTarget} onBusyChange={accountBusy}/>}

    {(modal.kind==="buySignals"||(modal.kind==="signal"&&available===0&&s.purchasingEnabled))&&me&&<SignalPurchaseForm key={me.id}
      onBusyChange={accountBusy} onWallet={wallet=>applySignalQuota(wallet,me.id)}
      onPurchased={receipt=>{applySignalQuota(receipt,me.id);setError("");if(modal.kind==="buySignals")close();setToast(`신호 ${receipt.quantity}개를 구매했어요. 남은 신호 ${receipt.remaining}개`);}}/>}
    {modal.kind==="suggestion"&&me&&<QuestionSuggestionForm key={me.id} period={period} onBusyChange={accountBusy} onSaved={()=>{close();setToast("질문을 보냈어요. 고마워요!");}}/>}
    {(modal.kind==="logout"||modal.kind==="withdraw")&&<AccountActionForm action={modal.kind} close={close} onBusyChange={accountBusy}/>}
    {modal.kind==="answers"&&me&&<MyAnswers key={me.id+period} owner={me.id} answered={Boolean(me.body)} revision={historyRevision}
      onEdit={answer=>editOwnAnswer({...answer,owner:me.id},true)} onDelete={answer=>deleteOwnAnswer({...answer,owner:me.id},true)} onWrite={()=>open({kind:"answer"})}/>}
    {modal.kind==="pastQuestions"&&me&&<PastQuestions key={me.id} owner={me.id} revision={historyRevision} onChoose={question=>answerPastQuestion(question,true)}/>}
    {modal.kind==="questionPicker"&&<AnswerPicker groups={answerGroups} day={answerView.day} slot={answerView.slot}
      onChoose={chooseAnswer} onMore={()=>setPickDaysWant(value=>Math.min(365,value+20))}
      hasMore={!pickDaysEnd} busy={pickDaysLoading} loading={pendingDay!==null&&pickDaysLoading}
      firstDay={firstPickDay} lastDay={s.day} onDate={chooseAnswerDay}/>}
    {modal.kind==="pastBalance"&&modal.balanceTarget&&modal.pastOwner&&<PastBalanceForm
      key={modal.pastOwner+"/"+modal.balanceTarget.day+"/"+modal.balanceTarget.slot}
      target={modal.balanceTarget} owner={modal.pastOwner} locationEnabled={s.locationEnabled===true} onBusyChange={accountBusy}
      onDirtyChange={dirty=>{historyEditDirty.current=dirty;}}
      onSaved={choice=>{
        if(liveRef.current.me?.id!==modal.pastOwner)return false;
        setHistoryRevision(value=>value+1);setFeedRevision(value=>value+1);dismiss();
        setToast("선택을 남겼어요.");void refresh();return true;
      }}/>}
    {modal.kind==="pastAnswer"&&modal.pastQuestion&&modal.pastOwner&&<PastAnswerForm
      key={modal.pastOwner+"/"+modal.pastQuestion.day+"/"+modal.pastQuestion.slot} question={modal.pastQuestion} owner={modal.pastOwner}
      locationEnabled={s.locationEnabled===true}
      onBusyChange={accountBusy} onDirtyChange={dirty=>{historyEditDirty.current=dirty;}}
      onExisting={answer=>editOwnAnswer(answer)} onMyAnswers={()=>open({kind:"answers"})}
      onSaved={()=>{
        if(liveRef.current.me?.id!==modal.pastOwner)return false;
        setHistoryRevision(value=>value+1);dismiss();setToast("답변을 남겼어요.");void refresh();return true;
      }}/>}
    {modal.kind==="historyAnswer"&&modal.editTarget&&<><AnswerEditForm
      key={modal.editTarget.owner+"/"+modal.editTarget.day+"/"+modal.editTarget.slot} answer={modal.editTarget}
      onBusyChange={accountBusy} onDirtyChange={dirty=>{historyEditDirty.current=dirty;}}
      onSaved={next=>{
        if(next.me?.id!==modal.editTarget?.owner||liveRef.current.me?.id!==modal.editTarget.owner)return false;
        serverRevision.current++;liveRef.current=next;setLive(next);setNet("");setHistoryRevision(value=>value+1);
        dismiss();setToast("답변을 수정했어요.");return true;
      }}/><button type="button" className="secondary wide" disabled={busy} onClick={()=>deleteOwnAnswer(modal.editTarget!)}>답변 삭제</button></>}
    {modal.kind==="answer"&&theme&&<><span className="modalicon"><I n="pencil"/></span><h2>{answerTitle}</h2><p className="questionbox">{themeText}</p>
      {editingAnswer&&<p className="sub">저장하면 공개 기간이 남아 있는 답변에 수정한 내용이 보여요. 공개 기간은 바뀌지 않아요.</p>}
      <Editor key={period+themeText} initial={modal.originalBody} choices={theme.answers} max={220} label="내 이야기" hint="평소 내 생각이나 행동을 편하게 적어 주세요."
        onDraftChange={body=>{historyEditDirty.current=editingAnswer&&body.trim()!==modal.originalBody?.trim();}}
        publicationNote={!editingAnswer} submit={editingAnswer?"수정 저장하기":"답변하기"} busy={busy} onSave={async body=>{
          const origin=navigationId.current;
          const data={body,day:s.day,slot:s.slot,questionId:modal.questionId};
          const next=editingAnswer?await act("edit-answer",{...data,previousBody:modal.originalBody}):await act("answer",{...data,archive:true,publicationPolicy:"year-v1"});
          if(!next||origin!==navigationId.current)return;
          historyEditDirty.current=false;dismiss();setToast(slotName+(editingAnswer?" 답변을 수정했어요.":" 답변을 저장했어요."));
        }}/>
      {editingAnswer&&modal.editTarget&&<button type="button" className="secondary wide" disabled={busy} onClick={()=>deleteOwnAnswer(modal.editTarget!)}>답변 삭제</button>}
    </>}
    {modal.kind==="deleteAnswer"&&modal.editTarget&&<><h2>이 답변을 삭제할까요?</h2><p className="questionbox">{modal.editTarget.question}<br/>{modal.editTarget.body}</p><p className="sub">삭제한 답변은 복구할 수 없어요.</p>
      <button className="primary wide" disabled={busy} onClick={async()=>{const target=modal.editTarget!,origin=navigationId.current;
        const next=await act("delete-answer",{expectedPerson:target.owner,day:target.day,slot:target.slot,question:target.question,body:target.body,replacementId:target.replacementId});
        if(next&&origin===navigationId.current){dismiss();setToast("답변을 삭제했어요.");}
      }}>답변 삭제하기</button><button className="textbtn" disabled={busy} onClick={close}>취소</button></>}
    {modal.kind==="cancelSignal"&&<>
      <div role="status" aria-atomic="true" style={{overflowWrap:"anywhere"}}>
        {!cancellation?<h2>이 신호는 더 이상 취소할 수 없어요</h2>
          :cancellation.matched?<><h2>{cancellation.person.name}님과 연결됐어요</h2><p className="sub">상대도 신호를 보냈어요. 이제 대화할 수 있어요.</p></>
          :<><h2>{cancellation.person.name}님에게 보낸 신호를 취소할까요?</h2><p className="sub">사용한 신호는 반환되지 않아요.</p></>}
      </div>
      {cancellation&&(cancellation.matched
        ?<button key="chat" className="primary wide" disabled={busy} onClick={()=>{
          const current=cancellationState(liveRef.current,modal,recommendations);
          if(current?.matched)startChat(current.person.id);
        }}>대화 시작하기<I n="arrow" s={17}/></button>
        :<button key="cancel" className="primary wide" disabled={busy} onClick={async()=>{
          const current=cancellationState(liveRef.current,modal,recommendations);
          if(!current||current.matched||lock.current)return;
          const origin=navigationId.current;
          const next=await act("cancel-signal",{expectedPerson:modal.pastOwner,peer:modal.peer,at:modal.signalAt});
          if(next&&origin===navigationId.current){dismiss();setInbox("sent");setToast("신호를 취소했어요.");}
        }}>{busy?"취소 중…":"신호 취소하기"}</button>)}
      <button className="textbtn wide" style={{minHeight:44}} disabled={busy} onClick={close}>돌아가기</button>
    </>}
    {modal.kind==="signal"&&peer&&!(available===0&&s.purchasingEnabled)&&<><CharacterPortrait id={peer.avatarId} gender={peer.gender} large/><h2>{peer.name}님{row?.received || signalsWith(s,peer.id).incoming?"의 신호 수락":"에게 신호 보내기"}</h2><p className="sub">{available?"서로 신호를 보내면 대화를 시작할 수 있어요.":"오늘의 신호를 모두 썼어요. 내일 다시 만나요."}</p><div className="questionbox">{row&&<small>{row.question}</small>}{modal.intro?<><small>{modal.intro.at?"자기소개 · "+modal.intro.at.slice(0,10).replaceAll("-","."):"자기소개"}</small>{modal.intro.body}</>:modal.balance?<><small>{(modal.balance.day??s.day).replaceAll("-",".")} {modal.balance.slot?slotLabel(modal.balance.slot):""} · {modal.balance.question??"모두의 선택"}</small>{modal.balance.body&&<b>{modal.balance.body}</b>}{modal.balance.reason?<p>{modal.balance.reason}</p>:!modal.balance.body?"한 줄 속마음은 남기지 않았어요.":null}</>:modal.match?<><small>{modal.match.assessment?"공개 성향 비교":"최근 활동"}</small>{modal.match.text||"최근에 오쭈다 소개팅에 활동을 남긴 회원이에요."}</>:peer.body||signalsWith(s,peer.id).incoming?.note}</div><Editor key={signalDraftKey(peer.id,row)} initial={signalDrafts.current.get(signalDraftKey(peer.id,row))} onDraftChange={value=>signalDrafts.current.set(signalDraftKey(peer.id,row),value)} max={120} label="함께 보낼 한마디 (선택)" hint="어떤 부분에 마음이 닿았나요?" submit={(row?.received || signalsWith(s,peer.id).incoming?"신호 수락하기":"신호 보내기")+" · 남은 "+available+"개"} busy={busy||available===0} optional onSave={note=>void deliver(peer.id,note,row,modal.balance,modal.intro,modal.match)}/></>}
    {modal.kind==="result"&&peer&&<div className="result"><span className="resultart"><CharacterPortrait id={peer.avatarId} gender={peer.gender} large/><i><I n={signalsWith(s,peer.id).match?"wave":"signal"}/></i></span><h2>{signalsWith(s,peer.id).match?"서로의 신호가 닿았어요":"신호를 보냈어요"}</h2><p className="sub">{signalsWith(s,peer.id).match?peer.name+"님도 당신에게 신호를 보냈어요. 이제 첫인사를 건네 보세요.":peer.name+"님도 신호를 보내면 대화방이 열려요."}</p><button className="primary wide" onClick={()=>signalsWith(s,peer.id).match?startChat(peer.id):(setInbox("sent"),go("inbox"))}>{signalsWith(s,peer.id).match?"대화 시작하기":"보낸 신호 보기"}<I n="arrow" s={17}/></button>{!signalsWith(s,peer.id).match&&signalsWith(s,peer.id).outgoing&&<button className="secondary wide" disabled={busy} onClick={()=>cancelOwnSignal(peer.id)}>신호 취소</button>}</div>}
    {modal.kind==="person"&&peer&&me&&<>
      <PublicProfilePreferences key={me.id+peer.id} viewer={me.id} person={peer.id} avatarId={peer.avatarId} fullBodyPreview>
        <h2>{peer.name}</h2><p className="sub">{introDetails(peer)}</p><PeerAnswers key={peer.id} person={peer.id}/><PeerAssessments key={me.id+peer.id} viewer={me.id} person={peer.id} revision={feedRevision}/>{modal.intro?<div className="questionbox"><small>자기소개</small>{modal.intro.body}</div>:null}{peer.body&&!modal.balance&&!modal.intro&&<div className="questionbox"><small>{row?.question||themeText}</small>{peer.body}</div>}{modal.balance&&<div className="questionbox"><small>{(modal.balance.day??s.day).replaceAll("-",".")} {modal.balance.slot?slotLabel(modal.balance.slot):""} · {modal.balance.question??"모두의 선택"}</small>{modal.balance.body&&<b>{modal.balance.body}</b>}{modal.balance.reason?<p>{modal.balance.reason}</p>:!modal.balance.body?"한 줄 속마음은 남기지 않았어요.":null}</div>}{row&&<AnswerLike answer={row}/>}
      </PublicProfilePreferences>
      {modal.balance?.signalable===false&&!((row?.sent&&row?.received)||signalsWith(s,peer.id).match)&&
        <p className="sub deck-signal-note">그날 질문에 답하면 신호를 보낼 수 있어요.</p>}
      <button className="primary wide" disabled={modal.balance?.signalable===false&&!((row?.sent&&row?.received)||signalsWith(s,peer.id).match)} onClick={()=>{
        if(modal.intro){
          if(signalsWith(s,peer.id).match)return void openHistoryChat(peer.id);
          if(signalsWith(s,peer.id).outgoing){setInbox("sent");go("inbox");return;}
          openIntroSignal({id:peer.id,name:peer.name,region:peer.region,interest:peer.interest,
            gender:peer.gender,avatarId:peer.avatarId,body:modal.intro.body,at:modal.intro.at??"",
            sent:false,received:false});
          return;
        }
        if(modal.balance){
          if(signalsWith(s,peer.id).match)return void openHistoryChat(peer.id);
          if(signalsWith(s,peer.id).outgoing){setInbox("sent");go("inbox");return;}
          open({kind:"signal",peer:peer.id,balance:modal.balance});
          return;
        }
        if(modal.match){
          if(signalsWith(s,peer.id).match)return void openHistoryChat(peer.id);
          if(signalsWith(s,peer.id).outgoing){setInbox("sent");go("inbox");return;}
          open({kind:"signal",peer:peer.id,match:modal.match});
          return;
        }
        if(!row)return signal(peer);
        if((row.sent&&row.received)||signalsWith(s,row.peer).match)return void openHistoryChat(row.peer);
        if(row.sent||signalsWith(s,row.peer).outgoing){setInbox("sent");go("inbox");return;}
        open({kind:"signal",peer:row.peer,answer:row});
      }}>{(row?.sent&&row?.received)||signalsWith(s,peer.id).match?"대화 열기":((modal.balance||modal.match)?signalsWith(s,peer.id).outgoing:row?.sent||signalsWith(s,peer.id).outgoing)?"보낸 신호 확인":row?.received||signalsWith(s,peer.id).incoming?"신호 수락하기":"신호 보내기"}<I n="signal" s={17}/></button><div className="pajang-profile-safety">
        <button type="button" className="textbtn" onClick={()=>report({kind:"profile",peer:peer.id,name:peer.name,body:[peer.name,peer.region,peer.interest].filter(Boolean).join(" · ")})}>이 프로필 신고</button>
        {(modal.intro?.body||modal.balance||peer.body)&&<button type="button" className="textbtn" onClick={reportAnswer}>이 답변 신고</button>}
        <button className="textbtn" onClick={()=>open({kind:"block",peer:peer.id,answer:row})}>이 프로필 차단</button>
      </div></>}
    {modal.kind==="setup"&&<><h2>회원 프로필 만들기</h2><p className="sub">닉네임과 활동 지역, 원하는 인연을 정해 주세요.</p><ProfileForm key="new" person={null} isNew busy={busy} onSave={async b=>{if(await act("participate",b,true)){go("profile");setToast("프로필을 저장했어요.");}}}/></>}
    {modal.kind==="block"&&peer&&<><span className="modalicon"><I n="shield"/></span><h2>{peer.name}님을 차단할까요?</h2><p className="sub">서로의 답변과 신호, 대화가 목록에서 사라져요. 이후 메시지도 보낼 수 없어요.</p><button className="primary wide" disabled={busy} onClick={async()=>{if(await act("block",{peer:peer.id})){go("today");setToast("프로필을 차단했어요.");}}}>차단하기</button><button className="textbtn" onClick={close}>취소</button></>}
    {modal.kind==="delete"&&<><h2>오쭈다 소개팅 기록을 삭제할까요?</h2><p className="sub">오쭈다 소개팅 프로필과 답변, 검사 응답·결과, 신호·대화·교환용 사진을 삭제해요. 삭제한 내용은 복구할 수 없으며, 오쭈다 계정은 유지돼요.</p><button className="primary wide" disabled={busy} onClick={async()=>{if(await act("delete",{})){location.replace("./");}}}>오쭈다 소개팅 기록 삭제</button><button className="textbtn" onClick={close}>취소</button></>}
    {modal.kind==="help"&&<><span className="modalicon"><I n="headphones"/></span><h2>오쭈다 소개팅 이용 안내</h2><div className="guidelist">{[["하루 두 번, 새 질문이 열려요","오전과 오후에 질문이 하나씩 열려요. 보기에서 고르거나 내 생각을 적고, 사람에서 다른 사람들의 답변을 볼 수 있어요."],["같은 선택, 다른 선택에 신호를 보내요","사람에서 카드의 선택과 한 줄 속마음을 읽고 마음이 닿으면 신호를 보내 보세요. 하루 무료 신호 3개를 함께 써요."],
      ["검사하고 어울리는 사람을 만나요","오쭈다 소개팅의 성향검사에서 나를 알아보고, 원하는 결과만 공개해 보세요. 사람에서 어울리는 사람과 오늘의 선택을 볼 수 있어요."],["마음 건강은 나만 확인해요","마음 건강 검사의 답변과 세부 결과는 본인만 볼 수 있어요. 별도로 동의하면 궁합에 반영할 수 있으며, 전문 진단을 대신하지 않아요."],["서로 닿으면 대화해요","대화에서 받은 신호를 수락하면 두 사람의 대화방이 열려요. 상대 프로필과 답변, 받은 메시지에서 신고할 수 있고, 상대 프로필에서 언제든 차단할 수 있어요."],["프로필과 사진을 교환해요","대화방에서 각자 메시지를 5개 이상 보낸 뒤 프로필이나 사진 교환을 신청할 수 있어요. 상대가 수락하면 서로 볼 수 있어요."],["지난 질문과 내 답변은 그대로 있어요","오늘 화면 위의 지난 질문 답변을 누르면 놓친 질문에 답할 수 있어요. 사람의 질문 답변에서는 날짜를 골라 다른 회원의 답변도 볼 수 있어요."]].map(([a,b],i)=><div key={a}><b>{i+1}</b><div><strong>{a}</strong><p>{b}</p></div></div>)}</div><button className="primary wide" onClick={close}>알겠어요</button></>}
    {error&&(modal.kind!=="cancelSignal"||(cancellation&&!cancellation.matched))&&<p role="alert" className="error">{error}</p>}
  </Dialog>}</div></AnswerLikesProvider>;
}
