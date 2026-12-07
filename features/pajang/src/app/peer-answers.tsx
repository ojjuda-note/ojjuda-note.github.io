import {useEffect,useRef,useState} from "react";
import {I} from "./icons";

// A peer's published answers, read from pajang_peer_answers. The list is extra
// context on a profile: when the release has not reached the database yet (an
// unknown function or a denied read), the section simply does not appear and
// the profile keeps showing the single answer it already had.
export type PeerAnswer={
  day:string;slot:string;kind:"question"|"balance";
  question:string;choices:string[];choice:number|null;reason:string;body:string;at:number;
};
type Payload={items:PeerAnswer[];total:number;next:number|null};

const slotName=(slot:string)=>slot==="am"?"오전":"오후";
const dayText=(day:string)=>day.replaceAll("-",".");
const letter=(index:number)=>String.fromCharCode(65+index);

function normalize(data:unknown):Payload{
  const value=data as Partial<Payload>|null;
  const items=Array.isArray(value?.items)?value.items.filter((item):item is PeerAnswer=>
    Boolean(item)&&typeof item==="object"&&typeof (item as PeerAnswer).day==="string"):[];
  return {items,total:Number.isInteger(value?.total)?Number(value?.total):items.length,
    next:Number.isInteger(value?.next)?Number(value?.next):null};
}

export default function PeerAnswers({person,pageSize=4}:{person:string;pageSize?:number}){
  const [items,setItems]=useState<PeerAnswer[]>([]);
  const [total,setTotal]=useState(0);
  const [next,setNext]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [open,setOpen]=useState(false);
  const request=useRef(0);
  const alive=useRef(true);

  useEffect(()=>{
    alive.current=true;
    return ()=>{alive.current=false;};
  },[]);

  useEffect(()=>{
    const current=++request.current;
    let closed=false;
    setItems([]);setTotal(0);setNext(null);setFailed(false);setOpen(false);
    void (async()=>{
      try{
        const db=await window.OjjudaGetClient();
        const {data,error}=await db.rpc("pajang_peer_answers",{p_peer:person,p_limit:pageSize,p_offset:0});
        if(error)throw error;
        if(closed||!alive.current||current!==request.current)return;
        const payload=normalize(data);
        setItems(payload.items);setTotal(payload.total);setNext(payload.next);
      }catch{
        // No banner and no retry loop: an older release's profile looks unchanged.
        if(!closed&&alive.current&&current===request.current)setFailed(true);
      }
    })();
    return ()=>{closed=true;};
  },[person,pageSize]);

  async function more(){
    if(busy||next==null)return;
    const current=request.current;
    setBusy(true);
    try{
      const db=await window.OjjudaGetClient();
      const {data,error}=await db.rpc("pajang_peer_answers",{p_peer:person,p_limit:pageSize,p_offset:next});
      if(error)throw error;
      if(!alive.current||current!==request.current)return;
      const payload=normalize(data);
      setItems(previous=>{
        const seen=new Set(previous.map(item=>item.day+"/"+item.slot+"/"+item.kind));
        return [...previous,...payload.items.filter(item=>!seen.has(item.day+"/"+item.slot+"/"+item.kind))];
      });
      setTotal(payload.total);setNext(payload.next);
    }catch{
      if(alive.current&&current===request.current)setNext(null);
    }finally{
      if(alive.current)setBusy(false);
    }
  }

  if(failed||!items.length)return null;
  const rest=Math.max(0,total-items.length);
  return <details className="peer-answers" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary><span>지금까지 남긴 답변</span><b>{total}</b><I n="chevron" s={16}/></summary>
    <ul className="peer-answer-list">
      {items.map(item=><li key={item.day+"/"+item.slot+"/"+item.kind} className="peer-answer">
        <div className="peer-answer-meta">
          <time dateTime={item.day}>{dayText(item.day)}</time>
          <span>{slotName(item.slot)}</span>
          {item.kind==="balance"&&<span className="peer-answer-tag">선택 질문</span>}
        </div>
        <p className="peer-answer-question">{item.question}</p>
        {item.kind==="balance"
          ? (item.choice!=null&&item.choices[item.choice]
            ? <p className="peer-answer-choice"><b>{letter(item.choice)}</b><span>{item.choices[item.choice]}</span></p>
            : <p className="peer-answer-quiet">선택을 남기지 않았어요.</p>)
          : <p className="peer-answer-body">{item.body||"답변을 남기지 않았어요."}</p>}
        {item.kind==="balance"&&item.reason&&<p className="peer-answer-reason">“{item.reason}”</p>}
      </li>)}
    </ul>
    {next!=null&&<button type="button" className="secondary peer-answers-more" disabled={busy} onClick={()=>void more()}>
      {busy?"불러오는 중…":(rest>0?"답변 "+Math.min(rest,pageSize)+"개 더 보기":"더 보기")}<I n="chevron" s={15}/></button>}
  </details>;
}
