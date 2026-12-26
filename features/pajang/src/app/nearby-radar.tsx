"use client";
import { useEffect, useRef, useState } from "react";
import { currentStationQuestion, introDetails, profileGender, type NearbyAnswer, type NearbyPerson, type Station } from "../lib/station";
import { compassDirections, directionName, radarPosition, rangeNames, type RadarBand, type RadarCell } from "../lib/radar";
import {radarBands as bands, radarMarkers} from "../lib/radar-markers";
import {CharacterPortrait,hiddenCharacterId} from "./profile-character";
import { I } from "./icons";
import { useCompass } from "./use-compass";
import {readLocationCell} from "../../location.mjs";

type LocatedPerson = NearbyPerson & { range: RadarBand };
type Props = {
  station: Station;
  sample: boolean;
  autoLocation?: {pending:boolean;message:string};
  onLocationChange?: () => void;
  onProfile: (id: string, answer?: NearbyAnswer) => void;
  onJoin: () => void;
  onSettings: (cell: RadarCell | null, accountId: string) => Promise<boolean>;
};

function bearingLabel(person: LocatedPerson) {
  if (person.bearing !== undefined) return directionName(person.bearing) + "쪽";
  return person.sameCell ? "같은 위치 구역" : "방향 비공개";
}

const recentAnswerPeriod=7*24*60*60*1000;
function hasAnswerLocation(person:NearbyPerson,now:number){
  const anchor=person.answers?.[0];
  return person.locationBasis==="last-answer"&&typeof person.locationAt==="number"
    &&Number.isFinite(person.locationAt)&&person.locationAt<=now&&person.locationAt>now-recentAnswerPeriod
    &&anchor?.at===person.locationAt&&(anchor.kind==="question"||anchor.kind==="balance")
    &&typeof anchor.body==="string"&&Boolean(anchor.body.trim());
}
function answerLocationTime(at:number){
  return new Intl.DateTimeFormat("ko-KR",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",
    hour12:false,timeZone:"Asia/Seoul"}).format(new Date(at));
}

function Grid({heading}:{heading:number}){
  return <svg aria-hidden="true" className="radar-grid" viewBox="0 0 400 400">
    <circle cx="200" cy="200" r="196" fill="#FBFAF7"/>
    <g className="radar-compass" transform={`rotate(${-heading} 200 200)`}>
      {Array.from({length:60},(_,i)=><line key={i} x1="200" y1="4" x2="200" y2={i%5===0?"11":"8"}
        transform={`rotate(${i*6} 200 200)`} stroke="#D8D2C7" strokeOpacity={i%5===0?"1":".6"}/>)}
      {[0,45,90,135].map(deg=><line key={deg} x1="17" y1="200" x2="383" y2="200" transform={`rotate(${deg} 200 200)`} stroke="#E8E4DC" strokeWidth=".9"/>)}
      <path d="m200 3 -3.5 8 h7 Z" fill="#3A5A6B"/>
    </g>
    <g className="radar-sweep">
      <path d="M200 200 L110.8 32.2" stroke="#3A5A6B" strokeOpacity=".28" strokeWidth="1"/>
    </g>
    {bands.map(b=><g key={b.limit}><circle cx="200" cy="200" r={b.ring} fill="none" stroke="#E8E4DC" strokeWidth="1"/>
      <text x="200" y={200-b.ring+(b.limit===15?23:11)} textAnchor="middle" fill="#A8A49C" fontSize="10" fontWeight="500" stroke="#FBFAF7" strokeWidth="3" paintOrder="stroke">{b.limit}km</text></g>)}
    <g className="radar-bearings" textAnchor="middle" dominantBaseline="central" fontSize="12" fontWeight="600" stroke="#FBFAF7" strokeWidth="3" paintOrder="stroke" pointerEvents="none">
      {compassDirections.map((label,i)=>{
        const {x,y}=radarPosition(i*45,heading,184);
        return <text key={label} x={x+"%"} y={y+"%"} fill={i===0?"#3A5A6B":"#75797C"}>{label}</text>;
      })}
    </g>
  </svg>;
}

export default function NearbyRadar({station,sample,autoLocation,onLocationChange,onProfile,onJoin,onSettings}:Props){
  const [selected,setSelected]=useState(""),[page,setPage]=useState(0);
  const [pending,setPending]=useState(false),[feedback,setFeedback]=useState("");
  const message=feedback||autoLocation?.message||(!autoLocation?station.locationNotice:"");
  const alive=useRef(true), working=useRef(false);
  const locationRead=useRef<AbortController|null>(null);
  const [locating,setLocating]=useState(false);
  useEffect(()=>{
    alive.current=true;
    const cancel=()=>locationRead.current?.abort();
    window.addEventListener('pagehide',cancel);
    return()=>{alive.current=false;cancel();window.removeEventListener('pagehide',cancel);};
  },[]);
  const candidates:NearbyPerson[]=station.nearbyPeople??(sample?station.people:[]);
  const now=Date.now();
  const located=candidates.filter((p):p is LocatedPerson=>
    (sample||(station.locationEnabled!==false&&Boolean(station.radarOn)))&&Boolean(p.range&&
      bands.some(b=>b.limit===p.range)&&(sample?(p.answers?.some(answer=>Boolean(answer.body))||p.body):hasAnswerLocation(p,now))));
  const grouped=bands.map(b=>located.filter(p=>p.range===b.limit));
  const pageCount=Math.max(1,...grouped.map(group=>Math.ceil(group.length/3)));
  const current=Math.min(page,pageCount-1);
  const compass=useCompass();
  const heading=compass.heading ?? 0;
  const visible=grouped.flatMap(group=>group.slice(current*3,current*3+3));
  const person=visible.find(p=>p.id===selected)||visible[0];
  const currentQuestion=currentStationQuestion(station);
  const answers:NearbyAnswer[]=person?.answers??(sample&&person?.body?[{kind:"question",day:station.day,slot:station.slot,
    question:currentQuestion?.q.join(" ")??"",body:person.body,at:person.at??0}]:[]);
  const locationAt=person?.locationAt;
  const markers=radarMarkers(visible,heading);
  const enabled=sample||station.locationEnabled!==false;
  const locatedNow=sample||Boolean(station.radarOn);

  async function toggleLocation(enable:boolean){
    if(working.current)return;
    onLocationChange?.();
    working.current=true;setPending(true);setFeedback("");
    const controller=new AbortController();locationRead.current=controller;
    try {
      const db=await window.OjjudaGetClient();
      const {data:{session}}=await db.auth.getSession();
      if(!alive.current||controller.signal.aborted)return;
      if(!session?.user||session.user.is_anonymous)throw Error("회원 정보를 다시 확인해 주세요.");
      let cell:RadarCell|null=null;
      if(enable){
        setLocating(true);
        cell=await readLocationCell({db,accountId:session.user.id,allowDisabled:true,signal:controller.signal,fresh:true,
          onProgress:(message:string)=>{if(alive.current)setFeedback(message);}});
        setLocating(false);
      }
      if(!alive.current||controller.signal.aborted)return;
      setFeedback("설정을 저장하고 있어요.");
      if(!await onSettings(cell,session.user.id))throw Error("설정을 저장하지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.");
      if(alive.current)setFeedback(enable?"위치 공개를 켰어요.":"위치를 숨겼어요.");
    }catch(e){if(alive.current)setFeedback(e instanceof Error&&e.name==='AbortError'?"위치 확인을 취소했어요. 기존 설정은 그대로예요.":e instanceof Error?e.message:"다시 시도해 주세요.");}
    finally{controller.abort();locationRead.current=null;working.current=false;if(alive.current){setPending(false);setLocating(false);}}
  }

  return <section className="nearby-section" aria-labelledby="nearby-title">
    <div className="nearby-heading"><h1 id="nearby-title">주변 레이더</h1><p className="sub">최근 7일</p></div>
    {!sample&&<div className="radar-location-setting"><div><strong id="location-switch-label">내 위치 공개</strong><small> · 오쭈다 소개팅에서만 적용</small></div>
      <button type="button" role="switch" aria-labelledby="location-switch-label" aria-checked={enabled} disabled={pending||!station.me} onClick={()=>void toggleLocation(!enabled)}><span aria-hidden="true"/></button></div>}
    {message&&<div className="radar-location-feedback"><p className="radar-feedback" role="status">{message}</p>{locating&&<button type="button" className="secondary small" onClick={()=>locationRead.current?.abort()}>위치 확인 취소</button>}</div>}
    <div className="radar-layout">
      <div className="dial-panel">
        <div className="dial-info"><span>{sample?"예시 · ":""}반경 약 15km</span><span>{!enabled?"위치 숨김":locatedNow?"주변 "+located.length+"명":"위치 확인 필요"}</span></div>
        <div className="radar-scope" role="group" aria-label="거리와 방위별 프로필">
          <Grid heading={heading}/>
          <svg className="radar-links" aria-hidden="true" viewBox="0 0 100 100">
            {markers.map(({person:p,x,y,anchor})=>anchor&&<g key={p.id} opacity={Math.hypot(x-anchor.x,y-anchor.y)>2?1:0}>
              <line data-person-id={p.id} x1={anchor.x} y1={anchor.y} x2={x} y2={y}/>
              <circle cx={anchor.x} cy={anchor.y} r=".65"/>
            </g>)}
          </svg>
          <span className="scope-self">{station.me&&<CharacterPortrait id={station.me.avatarId}/>}<span className="scope-self-name">나</span></span>
          {markers.map(({person:p,x,y,anchor,compact})=>{
            const gender=p.avatarId===hiddenCharacterId?undefined:profileGender(p.gender);
            const label=p.name+(gender?", "+gender.name:"")+", 마지막 답변 위치, "+bearingLabel(p)+", "+rangeNames[p.range];
            const picked=p.id===person?.id;
            return <button key={p.id} type="button" data-gender-tone={gender?.tone} className={"scope-person"+(!anchor?" scope-same-cell":"")+(compact?" scope-person-compact":"")+(picked?" picked":"")} style={{left:x+"%",top:y+"%"}}
              aria-label={label+", 답변 보기"} aria-pressed={picked} onClick={()=>setSelected(p.id)}>
              {!compact&&<CharacterPortrait id={p.avatarId}/>}
              <span className="scope-person-name" aria-hidden="true" hidden={compact}>{Array.from(p.name.trim())[0]}</span>
              {compact&&<span className="scope-person-dot" aria-hidden="true"/>}
            </button>;
          })}

        </div>
        <div className="compass-controls"><div><b>{compass.heading===null?"북쪽 고정":"화면 위 · "+directionName(heading)+"쪽"}</b>{(compass.status==="waiting"||compass.status==="error")&&<p role="status">{compass.message}</p>}</div>
          {compass.status==="on"||compass.status==="waiting"?<button onClick={compass.stop}>북쪽 고정하기</button>:<button onClick={()=>void compass.start()}>휴대폰 방향 켜기</button>}</div>
        {pageCount>1&&<div className="dial-foot" style={{justifyContent:"flex-end"}}><div className="scope-pages"><button aria-label="이전 레이더 페이지" disabled={current===0} onClick={()=>setPage(current-1)}>‹</button>{current+1}/{pageCount}<button aria-label="다음 레이더 페이지" disabled={current+1===pageCount} onClick={()=>setPage(current+1)}>›</button></div></div>}
      </div>
      <div className="radar-details" aria-live="polite">
        {person?<><div className="radar-kicker"><I n="signal" s={16}/>{rangeNames[person.range]} · {bearingLabel(person)}</div>
          <p className="sub radar-location-time">마지막 답변 위치{typeof locationAt==="number"&&Number.isFinite(locationAt)&&<> · <time dateTime={new Date(locationAt).toISOString()}>{answerLocationTime(locationAt)} 작성</time></>}</p>
          <div className="radar-identity"><CharacterPortrait id={person.avatarId} gender={person.gender} large/><div><h2>{person.name}</h2><p>{introDetails(person)}</p></div></div>
          <div className="radar-answer-list" aria-label="이 회원의 최근 답변">{answers.map(answer=><article className="radar-answer" key={answer.kind+"/"+answer.day+"/"+answer.slot+"/"+(answer.questionIndex??answer.question)}>
            <div className="radar-answer-meta"><time dateTime={answer.day}>{answer.day.replaceAll("-", ".")} · {answer.slot==="am"?"오전":"오후"}</time>{answer.kind==="balance"&&<span>모두의 선택</span>}{currentQuestion&&answer.day===station.day&&answer.slot===station.slot&&(currentQuestion.kind??"question")===answer.kind&&currentQuestion.q.join(" ")===answer.question&&<span>현재 질문</span>}</div>
            {answer.question&&<h3 className="radar-answer-question">{answer.question}</h3>}<p className="radar-quote">{answer.body}</p>
            {answer.kind==="balance"&&answer.reason&&<p className="sub radar-answer-reason">{answer.reason}</p>}
          </article>)}</div><button className="primary radar-primary" onClick={()=>onProfile(person.id,person.answers?.[0])}>공개 정보 보기<I n="arrow" s={17}/></button>
          {visible.length>1&&<div className="radar-alternates"><h3>주변 사람</h3><div>{visible.map(p=><button className={p.id===person.id?"sel":""} key={p.id} aria-pressed={p.id===person.id} onClick={()=>setSelected(p.id)}>{p.name}</button>)}</div></div>}</>:
          <div className="radar-empty"><span className="modalicon"><I n="pin" s={23}/></span><h2>{!enabled?"위치를 숨겼어요":locatedNow?"표시할 회원이 없어요":"현재 위치를 확인해 주세요"}</h2>{enabled&&locatedNow&&<p>최근 7일 안에 답변할 때 위치를 남긴 주변 회원을 표시해요.</p>}
          {enabled&&!locatedNow&&<button className="primary" disabled={pending||autoLocation?.pending} onClick={()=>void toggleLocation(true)}>{pending||autoLocation?.pending?"위치 확인 중…":"위치 다시 확인"}</button>}</div>}

      </div>
    </div>
    <p className="radar-consent">{sample?"거리와 방향은 예시예요.":"최근 7일의 마지막 답변 위치를 약 1km 구역으로 표시해요."}</p>
  </section>;
}
