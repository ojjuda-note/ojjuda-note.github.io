import {ProfileCharacter,avatarForCollection,defaultAvatar,sameAvatar,validAvatar,type AvatarCollection,type ProfileAvatar} from "./profile-character";
import {profileGender} from "../lib/station";
import {useEffect, useRef, useState} from "react";
import regionCatalog from "../../regions.json";
import {maskedTextLength,textInputMaxLength} from "../../../../shared/content/text-length.mjs";
import {normalizeProfilePreferences,relationshipIntents,profilePreferenceGroups,type ProfilePreferences,type PreferenceGroupKey} from "../lib/profile-preferences.mjs";
import {ProfileTastesFields,blankTasteDrafts,addTaste,prepareTastes,tastePatch} from "./profile-tastes";

export type ExchangeKind = "profile"|"photos";
type Fields = Partial<Record<"relationship"|"job"|"region"|"religion"|"height"|"bloodType"|"skills"|"hobbies"|"drinking"|"smoking"|"bio",string|number>>;
export type SharedProfile = {fields: Fields; age:number|null; gender:string|null};
type MyProfile = SharedProfile & {ownedCharacters:number[];characterCoins:number|null;avatar:ProfileAvatar;storedAvatar:ProfileAvatar;avatarCollection:AvatarCollection|null;showAge:boolean; showGender:boolean;person:string;name:string;region:string;interest:string;preferences:ProfilePreferences;preferencesVersion:number};
type SavedProfile = MyProfile & {masking?:Partial<Record<keyof Fields,{submitted:unknown;saved:unknown}>>};

function confirmedMask(receipt:SavedProfile["masking"],key:keyof Fields,submitted:string,saved:string) {
  const field=receipt?.[key];
  return Boolean(submitted&&saved.includes("❤️❤️")&&field&&
    field.submitted===submitted&&field.saved===saved);
}

export async function exchange<T>(action:string, options:{p_peer?:string; p_kind?:ExchangeKind; p_data?:object}={}):Promise<T> {
  const db=await window.OjjudaGetClient();
  const {data,error}=await db.rpc("pajang_exchange",{p_action:action,...options});
  if(error) throw Object.assign(new Error(error.message),{code:error.code});
  return data as T;
}

async function profileDetails(action:"mine"|"save",person:string,data:object={}):Promise<SavedProfile>{
  const db=await window.OjjudaGetClient();
  const {data:profile,error}=await db.rpc("pajang_profile_details",{p_action:action,p_data:{...data,avatarCatalog:6}});
  if(error)throw Object.assign(new Error(error.message),{code:error.code});
  if(!profile||profile.person!==person||typeof profile.name!=="string"||typeof profile.region!=="string"||!profile.fields||typeof profile.fields!=="object"||Array.isArray(profile.fields)
    ||typeof profile.showAge!=="boolean"||typeof profile.showGender!=="boolean"||typeof profile.interest!=="string"
    ||!Number.isSafeInteger(profile.preferencesVersion)||profile.preferencesVersion<0
    ||!Array.isArray(profile.preferences?.relationship_intents)
    ||!profilePreferenceGroups.every(group=>Array.isArray(profile.preferences?.[group.key])&&Array.isArray(profile.preferences?.custom?.[group.key])))
    throw new Error(action==="save"?"저장 결과를 확인하지 못했어요. 다시 시도해 주세요.":"프로필을 불러오지 못했어요. 다시 시도해 주세요.");
  const storedAvatar=profile.avatar===undefined?defaultAvatar:profile.avatar;
  if(!validAvatar(storedAvatar))throw new Error("캐릭터 정보를 확인하지 못했어요.");
  const collection=profile.avatarCollection===undefined?profileGender(profile.gender)?.tone:profile.avatarCollection;
  const avatarCollection=collection==="male"||collection==="female"?collection:null;
  return {...profile,fields:Object.fromEntries(Object.entries(profile.fields).filter(([key])=>key!=="mbti")),ownedCharacters:Array.isArray(profile.ownedCharacters)?profile.ownedCharacters:[],
    characterCoins:Number.isSafeInteger(profile.characterCoins)?profile.characterCoins:null,storedAvatar,avatarCollection,avatar:avatarForCollection(storedAvatar,avatarCollection),
    preferences:normalizeProfilePreferences(profile.preferences)};
}

const regions:Record<string,string[]>=regionCatalog;
const labels:{key:keyof Fields; label:string; options?:readonly string[]; limit?:number}[]=[
  {key:"relationship",label:"결혼 이력",options:["싱글","돌싱"]},
  {key:"job",label:"직업"},{key:"region",label:"사는 지역"},{key:"religion",label:"신앙"},
  {key:"height",label:"키"},
  {key:"bloodType",label:"혈액형",options:["A","B","O","AB"]},
  {key:"skills",label:"특기",limit:160},{key:"hobbies",label:"취미",limit:160},
  {key:"drinking",label:"음주 여부",options:["마시지 않아요","가끔 마셔요","자주 마셔요"]},
  {key:"smoking",label:"흡연 여부",options:["피우지 않아요","가끔 피워요","피워요"]},
  {key:"bio",label:"자기소개",limit:1000}
];

function RegionField({value,onChange,label="사는 지역"}:{value:string;onChange:(value:string)=>void;label?:string}) {
  const province=value.split(" ")[0], city=value.slice(province.length).trim();
  const cities=regions[province]||[];
  return <div className="exchange-region">
    <label>{label}<select aria-label={label+" 시·도"} value={province} onChange={e=>onChange(e.target.value)}>
      <option value="">미입력</option>
      {province&&!Object.hasOwn(regions,province)&&<option value={province}>{province}</option>}
      {Object.keys(regions).map(name=><option key={name}>{name}</option>)}
    </select></label>
    {!!cities.length&&<label>시·군<select aria-label={label+" 시·군"} value={city} onChange={e=>onChange([province,e.target.value].filter(Boolean).join(" "))}>
      <option value="">시·도만 표시</option>
      {city&&!cities.includes(city)&&<option value={city}>{city}</option>}
      {cities.map(name=><option key={name}>{name}</option>)}
    </select></label>}
  </div>;
}

export function PeerProfile({profile}:{profile:SharedProfile}) {
  const items:[string,string][]=[];
  if(profile.age!=null)items.push(["나이",`만 ${profile.age}세`]);
  const gender=profileGender(profile.gender);
  if(gender)items.push(["성별",gender.name]);
  for(const field of labels) {
    const val=profile.fields[field.key];
    if(val!==undefined&&val!==null&&String(val).trim())items.push([field.label,String(val)+(field.key==="height"?" cm":field.key==="bloodType"?"형":"")]);
  }
  return items.length?<dl className="exchange-facts" data-gender-tone={gender?.tone}>{items.map(([label,value])=><div key={label} className={label==="성별"?"pajang-screen-reader":undefined}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>:<p className="sub">상대가 교환용 프로필에 작성한 항목이 아직 없어요.</p>;
}

export function ExchangeProfileEditor({profileId,active=true,focusTastes=false,onSaved,onBackground}:{profileId:string;active?:boolean;focusTastes?:boolean;onSaved:(profile:SavedProfile)=>void;onBackground?:()=>void}) {
  const originalVisibility=useRef<Pick<MyProfile,"showAge"|"showGender">|null>(null);
  const [profile,setProfile]=useState<MyProfile|null>(null);
  const [drafts,setDrafts]=useState(blankTasteDrafts);
  const [error,setError]=useState(""),[retry,setRetry]=useState(0),[busy,setBusy]=useState(false);
  const [conflict,setConflict]=useState(false);
  const originalAvatar=useRef<ProfileAvatar>(defaultAvatar);
  const saving=useRef(false),mounted=useRef(false);
  const errorMessage=useRef<HTMLParagraphElement>(null);
  const tastes=useRef<HTMLElement>(null),privateDetails=useRef<HTMLDetailsElement>(null),focusedTastes=useRef(false);
  const profileReady=profile?.person===profileId;
  useEffect(()=>{
    mounted.current=true;
    let current=true;
    setError("");setConflict(false);setProfile(null);setDrafts(blankTasteDrafts());focusedTastes.current=false;
    profileDetails("mine",profileId).then(value=>{if(current){originalAvatar.current=value.avatar;originalVisibility.current=value;setProfile(value);}})
      .catch(()=>{if(current)setError("내 프로필을 불러오지 못했어요.");});
    return ()=>{current=false;mounted.current=false;};
  },[profileId,retry]);
  useEffect(()=>{
    if(!active||!focusTastes||!profileReady||focusedTastes.current)return;
    focusedTastes.current=true;
    tastes.current?.focus({preventScroll:true});
    tastes.current?.scrollIntoView({block:"start"});
  },[active,focusTastes,profileReady]);
  useEffect(()=>{
    if(!active||!error||!profile)return;
    errorMessage.current?.focus({preventScroll:true});
    errorMessage.current?.scrollIntoView({block:"nearest"});
  },[active,error,profile]);
  function change(key:keyof Fields,value:string) {
    setError("");
    setProfile(prior=>prior?{...prior,fields:{...prior.fields,[key]:value}}:prior);
  }
  function add(key:PreferenceGroupKey){
    if(!profileReady||!profile||busy)return;
    const result=addTaste(profile.preferences,key,drafts[key]);setError(result.error);
    if(!result.error){setProfile(current=>current?{...current,preferences:{...result.preferences,relationship_intents:current.preferences.relationship_intents}}:current);setDrafts(previous=>({...previous,[key]:""}));}
  }
  async function purchase(avatar:ProfileAvatar,request:string){
    if(!profileReady||saving.current)throw new Error("잠시 후 다시 시도해 주세요.");
    saving.current=true;setBusy(true);
    try{
      const db=await window.OjjudaGetClient();
      const {data,error}=await db.rpc("pajang_character_purchase",{p_person:profileId,p_character:avatar.id,p_request_id:request});
      if(!error&&data?.reason==="coins"&&Number.isSafeInteger(data.coins)){
        setProfile(current=>current?.person===profileId?{...current,characterCoins:data.coins}:current);
        throw new Error("ZU가 부족해요. 보유 "+data.coins+" ZU");
      }
      if(error||data?.ok!==true||data.person!==profileId||data.character!==avatar.id||
        typeof data.userId!=="string"||!Number.isSafeInteger(data.coins)||![0,10].includes(data.charged))
        throw new Error("구매 결과를 확인하지 못했어요. 다시 시도해 주세요.");
      if(mounted.current)setProfile(current=>current?.person===profileId?{...current,avatar,characterCoins:data.coins,
        ownedCharacters:[...new Set([...current.ownedCharacters,avatar.id])]}:current);
      window.dispatchEvent(new CustomEvent("pajang:balance",{detail:{userId:data.userId,coins:data.coins}}));
    }finally{saving.current=false;if(mounted.current)setBusy(false);}
  }
  async function save(event:React.FormEvent) {
    event.preventDefault();
    if(!profileReady||!profile||saving.current)return;
    if(!(event.currentTarget as HTMLFormElement).reportValidity())return;
    const prepared=prepareTastes(profile.preferences,drafts);
    if(prepared.error){setError(prepared.error);return;}
    saving.current=true;setBusy(true);setError("");setConflict(false);
    const fields=Object.fromEntries(Object.entries(profile.fields).map(([k,v])=>[k,String(v??"").trim()]).filter(([,v])=>v));
    if(fields.height)fields.height=String(Number(fields.height));
    const visibilityPatch={
      ...(profile.showAge!==originalVisibility.current?.showAge?{showAge:profile.showAge}:{}),
      ...(profile.showGender!==originalVisibility.current?.showGender?{showGender:profile.showGender}:{}),
    };
    try {
      const saved=await profileDetails("save",profileId,{profilePerson:profileId,
        ...(!sameAvatar(profile.avatar,originalAvatar.current)?{avatar:profile.avatar,previousAvatar:profile.storedAvatar}:{}),
        name:profile.name.trim(),region:profile.region,
        fields,...visibilityPatch,interest:profile.interest,
        preferences:{...tastePatch(prepared.preferences),relationship_intents:prepared.preferences.relationship_intents},
        preferencesVersion:profile.preferencesVersion});
      const changed=labels.filter(({key})=>{
        const expected=String(fields[key]??"");
        const actual=String(saved.fields[key]??"");
        if(key==="height"&&expected&&actual)return Number(expected)!==Number(actual);
        if(key==="bloodType"&&expected.toUpperCase()===actual.toUpperCase())return false;
        // Only an explicit receipt for this submitted field can explain a changed value.
        // Missing fields and unrelated server changes remain save failures.
        return expected!==actual&&!confirmedMask(saved.masking,key,expected,actual);
      }).map(({label})=>label);
      if(typeof saved.name!=="string"||!saved.name.trim())changed.push("닉네임");
      if(saved.region!==profile.region)changed.push("공개 활동 지역");
      if(JSON.stringify([...saved.preferences.relationship_intents].sort())!==
        JSON.stringify([...prepared.preferences.relationship_intents].sort()))changed.push("원하는 인연");
      if(visibilityPatch.showAge!==undefined&&saved.showAge!==visibilityPatch.showAge)changed.push("나이 공개 설정");
      if(visibilityPatch.showGender!==undefined&&saved.showGender!==visibilityPatch.showGender)changed.push("성별 공개 설정");
      if(!sameAvatar(profile.avatar,originalAvatar.current)&&!sameAvatar(profile.avatar,saved.storedAvatar))changed.push("캐릭터·배경");
      if(changed.length)
        throw new Error(`${changed.join(", ")} 항목이 저장되지 않았어요. 입력 내용은 이 창에 남겨 뒀어요.`);
      if(mounted.current){originalAvatar.current=saved.avatar;originalVisibility.current=saved;setProfile(saved);setDrafts(blankTasteDrafts());onSaved(saved);}
    } catch(err) {
      if(mounted.current){
        setError(err instanceof Error?err.message:"저장하지 못했어요. 다시 시도해 주세요.");
        setConflict(typeof err==="object"&&err!==null&&"code" in err&&["PT412","40001"].includes(String(err.code)));
      }
    } finally {saving.current=false;if(mounted.current)setBusy(false);}
  }
  const gender=profileGender(profile?.gender);
  // Preserve only form state between tabs; remove inputs and character dialogs
  // from the inactive page instead of leaving private UI mounted off-screen.
  if(!active)return null;
  return <>{error&&!profileReady&&<p className="error" role="alert">{error} <button className="quiet" onClick={()=>setRetry(n=>n+1)}>다시 시도</button></p>}
    {!profileReady&&!error&&<p className="sub" role="status">회원정보와 취향을 확인하고 있어요.</p>}
    {profileReady&&profile&&<form className="profileform exchange-editor unified-profile-editor" onSubmit={save} onInvalidCapture={event=>{
      event.preventDefault();
      const input=event.target as HTMLInputElement;
      if(input.name==="height"&&privateDetails.current)privateDetails.current.open=true;
      setError(input.name==="height"?"키는 1~300cm 사이의 숫자로 입력해 주세요.":"입력한 내용을 확인해 주세요.");
    }}>
      <ProfileCharacter key={profileId} owned={profile.ownedCharacters} coins={profile.characterCoins} onPurchase={purchase} avatar={profile.avatar} collection={profile.avatarCollection} showGender={profile.showGender} disabled={busy} onBackground={onBackground} onChange={avatar=>{setError("");setProfile(current=>current?{...current,avatar}:current);}}/>
      <fieldset className="unified-public-profile" data-gender-tone={profile.showGender?gender?.tone:undefined} disabled={busy}>
        <legend>공개 프로필</legend>
        {gender&&<span className="pajang-screen-reader">가입 성별 {gender.name}</span>}
        <label>닉네임<input name="nickname" required value={profile.name}
          maxLength={textInputMaxLength(profile.name,12)}
          onChange={e=>{setError("");setProfile(current=>current?{...current,name:e.target.value}:current);}}/></label>
        <RegionField label="공개할 활동 지역" value={profile.region}
          onChange={v=>{setError("");setProfile(current=>current?{...current,region:v}:current);}}/>
        <fieldset className="profile-intent-field" disabled={busy}>
          <legend>원하는 인연</legend>
          <div className="preference-chips intent-choices">{relationshipIntents.map(intent=>{
            const chosen=profile.preferences.relationship_intents.includes(intent.key);
            return <button type="button" key={intent.key} aria-label={intent.label}
              aria-pressed={chosen} title={intent.description}
              onClick={()=>{setError("");setProfile(current=>current?{...current,preferences:{...current.preferences,
                relationship_intents:current.preferences.relationship_intents.includes(intent.key)
                  ? current.preferences.relationship_intents.filter(key=>key!==intent.key)
                  : [...current.preferences.relationship_intents,intent.key]}}:current);}}>{intent.label}</button>;
          })}</div>
        </fieldset>
      <section ref={tastes} className="exchange-tastes unified-public-tastes" aria-label="나를 표현하는 취향" tabIndex={-1}>
        <ProfileTastesFields value={profile.preferences} interest={profile.interest} disabled={busy}
          onInterest={interest=>{setError("");setProfile(current=>current?{...current,interest}:current);}}
          onChange={preferences=>{setError("");setProfile(current=>current?{...current,preferences:{...preferences,relationship_intents:current.preferences.relationship_intents}}:current);}}
          drafts={drafts} onDraft={(key,value)=>{setError("");setDrafts(previous=>({...previous,[key]:value}));}} onAdd={add}/>
      </section>
      </fieldset>
      <details ref={privateDetails} className="unified-private-profile" open>
        <summary><span><strong>나이·성별 및 교환 정보</strong></span></summary>
        <div className="unified-private-fields">
          <fieldset disabled={busy}><legend>나이·성별 공개 선택</legend>
            <label className="exchange-check"><input type="checkbox" disabled={profile.age==null} checked={profile.showAge} onChange={e=>setProfile(current=>current?{...current,showAge:e.target.checked}:current)}/><span>나이</span><b>{profile.age==null?"연동 정보 없음":`만 ${profile.age}세 · 교환 후`}</b></label>
            <label className="exchange-check"><input type="checkbox" disabled={!profile.gender} checked={profile.showGender} onChange={e=>setProfile(current=>current?{...current,showGender:e.target.checked}:current)}/><span>성별</span>{gender?<span className="pajang-screen-reader">{gender.name}</span>:<b>연동 정보 없음</b>}</label>
          </fieldset>
          <fieldset className="exchange-grid" disabled={busy}><legend>교환 후 공개 정보 (선택)</legend>
            {labels.filter(field=>field.key!=="bio").map(({key,label,options,limit})=>{
              const value=String(profile.fields[key]??"");
              if(key==="region")return <RegionField key={key} value={value} onChange={v=>change(key,v)}/>;
              return <label key={key}>{key==="height"?"키 (cm)":key==="religion"?"나의 신앙 (선택)":label}
                {options?<select value={value} onChange={e=>change(key,e.target.value)}><option value="">미입력</option>{value&&!options.includes(value)&&<option>{value}</option>}{options.map(v=><option key={v} value={v}>{key==="bloodType"?v+"형":v}</option>)}</select>:
                 key==="height"?<input name="height" type="number" inputMode="decimal" min={1} max={300} step="any" value={value} onChange={e=>change(key,e.target.value)}/>:
                 <input maxLength={textInputMaxLength(value,limit||80)} value={value} onChange={e=>change(key,e.target.value)}/>}</label>;
            })}
          </fieldset>
          <label className="exchange-bio">자기소개<textarea rows={4} disabled={busy}
            maxLength={textInputMaxLength(String(profile.fields.bio??""),1000)} value={String(profile.fields.bio??"")}
            onChange={e=>change("bio",e.target.value)}/><small>{maskedTextLength(String(profile.fields.bio??""))} / 1000자</small></label>
        </div>
      </details>
      {error&&<p ref={errorMessage} className="error" role="alert" tabIndex={-1}>{error}{conflict&&<button type="button" className="textbtn" disabled={busy} onClick={()=>{
        if(window.confirm("작성 중인 내용을 지우고 최신 프로필을 불러올까요?"))setRetry(value=>value+1);
      }}>최신 프로필 다시 불러오기</button>}</p>}
      <button type="submit" className="primary wide" disabled={busy}>{busy?"저장 중…":"프로필 저장"}</button>
    </form>}</>;
}
