import {useEffect,useRef} from "react";
import type {DiscoveryAnswer} from "./answer-history";

// Count a member once after another member's answer actually enters the viewport.
export function useAnswerExposure(owner:string|undefined, day:string, active:boolean, answers?:DiscoveryAnswer[]){
  const section=useRef<HTMLElement|null>(null);
  const recorded=useRef("");
  const pending=useRef("");
  useEffect(()=>{
    const key=owner+"/"+day;
    if(!owner||!active||!answers?.length||recorded.current===key||typeof IntersectionObserver==="undefined")return;
    if(navigator.doNotTrack==="1"||(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl)return;
    const targets=section.current?.querySelectorAll(".answer-group [data-peer-answer]");
    if(!targets?.length)return;
    let live=true;
    function visible(){
      if(!live||document.hidden||!section.current?.getClientRects().length||document.querySelector("dialog[open]"))return false;
      if((window as any).OjjudaAdminPreview?.isEnabled?.())return false;
      try{
        const host=window.parent;
        if(host!==window && host.location.origin===location.origin &&
           (host.document.hidden||(host as any).OjjudaAdminPreview?.isEnabled?.()||window.frameElement?.closest("[hidden],dialog:not([open])")))return false;
      }catch{/* Cross-origin frames only expose their own viewport. */}
      return true;
    }
    const observer=new IntersectionObserver(async entries=>{
      if(!visible()||recorded.current===key||pending.current===key||
         !entries.some(e=>e.isIntersecting && e.intersectionRatio>=0.25))return;
      pending.current=key;
      try{
        const db=await window.OjjudaGetClient();
        if(!visible())return;
        const {error}=await db.rpc("pajang_record_answer_view",{p_expected_person:owner});
        if(!error){recorded.current=key;observer.disconnect();}
      }catch{/* The feed works offline; the next visible refresh can retry. */}
      finally{if(pending.current===key)pending.current="";}
    },{threshold:0.25});
    function observe(){
      observer.disconnect();
      if(!document.hidden && recorded.current!==key)targets?.forEach(node=>observer.observe(node));
    }
    observe();
    document.addEventListener("visibilitychange",observe);
    document.addEventListener("close",observe,true);
    return ()=>{live=false;observer.disconnect();document.removeEventListener("visibilitychange",observe);document.removeEventListener("close",observe,true);};
  },[owner,day,active,answers]);
  return section;
}
