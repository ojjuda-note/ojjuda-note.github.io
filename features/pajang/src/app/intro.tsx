import {useEffect,useRef,useState} from "react";
import {pollWhileVisible} from "../lib/visible-poll";
import {badges,type Station} from "../lib/station";
import {maskedTextLength,textInputMaxLength} from "../../../../shared/content/text-length.mjs";
import {CharacterPortrait} from "./profile-character";
import GenderSwitch,{type Gender} from "./gender-switch";
import {I} from "./icons";
import {MatchBadge} from "./match";

export type IntroPerson = {
  id:string; name:string; region:string; interest:string; gender?:string|null;
  avatarId?:number; body:string; at:string; sent:boolean; received:boolean;
  match?:number|null; matchCommon?:number;
};
export type IntroMine = {body:string;createdAt?:string;updatedAt?:string};
type Board = {mine:IntroMine|null; items:IntroPerson[]; total:number; next:number|null};

const LIMIT=300;
const day=(at?:string)=>at?at.slice(0,10).replaceAll("-","."):"";

async function rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
  const db=await window.OjjudaGetClient();
  const {data,error}=await db.rpc(name,args);
  if(error)throw Object.assign(new Error(error.message),{code:error.code});
  return data as T;
}
const message=(cause:unknown,fallback:string)=>
  cause instanceof Error&&cause.message?cause.message:fallback;

type Props = {
  station:Station; active:boolean; revision:number;
  onToast:(message:string)=>void;
  onPeople:(items:IntroPerson[])=>void;
  onProfile:(person:IntroPerson)=>void;
  onSignal:(person:IntroPerson)=>void;
  onChat:(id:string)=>void;
};

export function IntroFeed({station,active,revision,onToast,onPeople,onProfile,onSignal,onChat}:Props){
  const [gender,setGender]=useState<Gender>("all");
  const [order,setOrder]=useState<"latest"|"local"|"match">("latest");
  const [items,setItems]=useState<IntroPerson[]>([]);
  const [mine,setMine]=useState<IntroMine|null>(null);
  const [meta,setMeta]=useState<{total:number;next:number|null}|null>(null);
  const [composing,setComposing]=useState(false);
  const [draft,setDraft]=useState("");
  const [confirming,setConfirming]=useState(false);
  const [pending,setPending]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const request=useRef(0);
  const itemsRef=useRef<IntroPerson[]>([]);
  const reload=useRef<()=>void>(()=>{});

  useEffect(()=>{
    let closed=false;
    const current=++request.current;
    function read(append:boolean,offset=0){
      setPending(true);
      void rpc<Board>("pajang_intros_list",{p_gender:gender,p_order:order,p_offset:offset})
        .then(next=>{
          if(closed||current!==request.current) return;
          const rows=append?[...itemsRef.current,...next.items]:next.items;
          itemsRef.current=rows;
          setItems(rows);onPeople(rows);
          setMine(next.mine);setMeta({total:next.total,next:next.next});setError("");
        }).catch(cause=>{
          if(closed||current!==request.current) return;
          if(!append){itemsRef.current=[];setItems([]);onPeople([]);}
          setError(message(cause,"자기소개를 불러오지 못했어요."));
        }).finally(()=>{
          if(!closed&&current===request.current) setPending(false);
        });
    }
    reload.current=()=>read(false);
    if(active) read(false);
    const stop=pollWhileVisible(()=>{if(active) read(false);},60000);
    return ()=>{closed=true;stop();};
  },[active,gender,order,revision,station.day]);

  const count=maskedTextLength(draft);
  const canSave=!saving&&count>0&&count<=LIMIT&&draft.trim()!==""&&changed(draft,mine);

  async function save(){
    if(!canSave) return;
    setSaving(true);setError("");
    try{
      const next=await rpc<IntroMine>("pajang_intro_upsert",{p_body:draft});
      setMine(next);setComposing(false);setDraft("");
      onToast("자기소개를 저장했어요.");
      reload.current();
    }catch(cause){
      setError(message(cause,"자기소개를 저장하지 못했어요."));
    }finally{
      setSaving(false);
    }
  }

  async function remove(){
    if(saving) return;
    setSaving(true);setError("");
    try{
      await rpc<{deleted:boolean}>("pajang_intro_delete",{});
      setMine(null);setConfirming(false);setComposing(false);setDraft("");
      onToast("자기소개를 삭제했어요.");
      reload.current();
    }catch(cause){
      setError(message(cause,"자기소개를 삭제하지 못했어요."));
    }finally{
      setSaving(false);
    }
  }

  return <section id="intros" className="feedsection today-feed intro-feed" aria-label="자기소개">
    <div className="intro-own">
      {mine
        ? <div className="intro-own-bar">
            <div className="intro-own-copy">
              <strong>내 자기소개</strong>
              <p>{mine.body}</p>
              <small>{day(mine.updatedAt??mine.createdAt)} 저장</small>
            </div>
            <div className="intro-own-actions">
              <button type="button" className="textbtn" disabled={saving}
                onClick={()=>{setDraft(mine.body);setComposing(true);setConfirming(false);}}>내 자기소개 수정</button>
              <button type="button" className="textbtn" disabled={saving}
                onClick={()=>setConfirming(true)}>삭제</button>
            </div>
            {confirming&&<div className="intro-confirm" role="group" aria-label="자기소개 삭제 확인">
              <p>자기소개를 삭제할까요? 보낸 신호와 대화는 그대로 남아요.</p>
              <button type="button" className="secondary small" disabled={saving} onClick={()=>void remove()}>삭제</button>
              <button type="button" className="textbtn" disabled={saving} onClick={()=>setConfirming(false)}>취소</button>
            </div>}
          </div>
        : <button type="button" className="primary intro-write-button" disabled={!station.me}
            onClick={()=>{setDraft("");setComposing(true);}}><I n="pencil" s={15}/>내 자기소개 쓰기</button>}
    </div>
    {composing&&<form className="intro-composer" onSubmit={event=>{event.preventDefault();void save();}}>
      <label htmlFor="intro-body">자기소개</label>
      <textarea id="intro-body" rows={5} value={draft} disabled={saving} aria-describedby="intro-counter" autoFocus
        placeholder="어떤 사람인지, 어떤 인연을 찾고 있는지 편하게 적어 주세요."
        maxLength={textInputMaxLength(draft,LIMIT)}
        onChange={event=>setDraft(event.target.value)}/>
      <div className="counter" id="intro-counter">{count} / {LIMIT}</div>
      <div className="intro-composer-actions">
        <button type="submit" className="primary" disabled={!canSave}>{saving?"저장 중…":"저장하기"}</button>
        <button type="button" className="textbtn" disabled={saving}
          onClick={()=>{setComposing(false);setDraft("");}}>취소</button>
      </div>
    </form>}
    <div className="pj-filter-row">
      <GenderSwitch value={gender} onChange={setGender}/>
      <label className="sort"><select aria-label="자기소개 정렬" value={order}
        onChange={event=>setOrder(event.target.value as "latest"|"local"|"match")}>
        <option value="latest">최신순</option><option value="match">궁합순</option><option value="local">같은 지역순</option>
      </select><I n="chevron" s={13}/></label>
    </div>
    {error?<p className="notice" role="alert">{error}<button onClick={()=>reload.current()}>다시 시도</button></p>:null}
    {pending&&!items.length?<div className="cardgrid" aria-busy="true">
      {[0,1].map(index=><div className="answer-skeleton" key={index} aria-hidden="true"><i/><i/><i/></div>)}</div>:null}
    {!!items.length&&<div className="cardgrid" aria-busy={pending}>
      {items.map(item=>{
        const matched=item.sent&&item.received;
        return <article key={item.id} className="answercard introcard">
          <button type="button" className="person" onClick={()=>onProfile(item)}>
            <CharacterPortrait id={item.avatarId} gender={item.gender}/>
            <span><strong>{item.name}</strong><small>{[item.region,badges(item.interest).name].filter(Boolean).join(" · ")}</small></span>
          </button>
          {item.match!=null?<div className="match-line"><MatchBadge percent={item.match} common={item.matchCommon}/></div>:null}
          <p className="quote intro-body">{item.body}</p>
          <div className="answer-foot">
            <time className="intro-date" dateTime={item.at}>{day(item.at)}</time>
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
      <h3>{mine?"아직 다른 회원의 자기소개가 없어요":"아직 자기소개를 남긴 회원이 없어요"}</h3>
      <p>{mine?"조금 있으면 이 자리에 인연이 소개를 남길 거예요.":"내 자기소개를 남기면 다른 회원에게도 보여요."}</p>
    </div>:null}
    {meta?.next!=null&&<button type="button" className="secondary history-more" disabled={pending}
      onClick={()=>{const offset=meta.next??0;
        void rpc<Board>("pajang_intros_list",{p_gender:gender,p_order:order,p_offset:offset})
          .then(next=>{
            const rows=[...itemsRef.current,...next.items];
            itemsRef.current=rows;setItems(rows);onPeople(rows);
            setMine(next.mine);setMeta({total:next.total,next:next.next});
          })
          .catch(cause=>setError(message(cause,"더 불러오지 못했어요.")));}}>
      더 보기<I n="chevron" s={16}/></button>}
    <p className="balance-foot">만 19세 이상 파장 회원만 볼 수 있어요. 자기소개는 언제든 고치거나 지울 수 있어요.</p>
  </section>;
}

// A save is only offered when the text actually changes, so a stray tap never
// moves the card to the top of the board for nothing.
function changed(draft:string,mine:IntroMine|null){
  return !mine||draft.trim()!==mine.body.trim();
}
