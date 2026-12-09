import {useEffect,useId,useRef,useState} from "react";
import figureWidths from "./profile-character-widths.json";
import femaleNames from "./profile-character-names.json";
import maleNames from "./profile-character-male-names.json";
import {characterSearchIndex,characterSearchTerms,matchesCharacter} from "./profile-character-search.mjs";
import {CharacterViewer} from "./character-viewer";
import {characterPhoto} from "../lib/character-photos";
import {profileGender} from "../lib/station";

export type ProfileAvatar={id:number;form:"full"|"mini";bg:number};
export const defaultAvatar:ProfileAvatar={id:1,form:"full",bg:0};
export const hiddenCharacterId=201;
const backgrounds=["없음","햇살 공방","장미 정원","재즈 라운지","등대 해변","달빛 숲","가을 골목","겨울 온실","네온 도시"];
const groups=["전체","일상복","직업 유니폼","드레스·판타지"];
const assetRoot="/features/pajang/assets/";
const backgroundUrl=(id:number)=>assetRoot+"avatar-bg-20261125-"+id+".webp";
const formName=(form:ProfileAvatar["form"])=>form==="mini"?"대두형":"전신형";
export type AvatarCollection="female"|"male";
// IDs 1–200 belong to the original atlases. ID 201 is reserved for the public disguise.
const pairedOutfits=[
  {female:206,male:207,name:"도시의 산책",sheet:"avatars-city-walk-20261127.webp"},
  {female:208,male:209,name:"그레이 핀스트라이프",sheet:"avatars-pinstripe-20261128.webp"},
  {female:210,male:211,name:"모카 데이트",sheet:"avatars-mocha-20261128.webp"},
  {female:212,male:213,name:"블랙 클래식",sheet:"avatars-winter-20261129-01.webp"},
  {female:214,male:215,name:"아이보리 데이트",sheet:"avatars-winter-20261129-02.webp"},
  {female:216,male:217,name:"블랙 스웨이드",sheet:"avatars-winter-20261129-03.webp"},
  {female:218,male:219,name:"차콜과 오트밀",sheet:"avatars-winter-20261129-04.webp"},
  {female:220,male:221,name:"레더와 벨벳",sheet:"avatars-winter-20261129-05.webp"},
  {female:222,male:223,name:"차콜과 아이보리",sheet:"avatars-winter-20261129-06.webp"}
];
const collections:Record<AvatarCollection,{id:number;name:string;sheet?:string}[]>={
  female:[
    ...femaleNames.map((name,index)=>({id:index+1,name})),
    {id:202,name:"정류장의 오후"},{id:204,name:"갤러리 산책"},
    ...pairedOutfits.map(({female:id,name,sheet})=>({id,name,sheet}))
  ],
  male:[
    ...maleNames.map((name,index)=>({id:index+101,name})),
    {id:203,name:"정류장의 오후"},{id:205,name:"갤러리 산책"},
    ...pairedOutfits.map(({male:id,name,sheet})=>({id,name,sheet}))
  ]
};
export const roster=(["female","male"] as const).flatMap(collection=>
  collections[collection].map((entry,slot)=>({...entry,slot,collection,
    group:groups[slot<40||slot>=100?1:slot<80?2:3]})));
export const searchById=new Map(roster.map(c=>[c.id,characterSearchIndex(c)]));
const byId=new Map(roster.map(entry=>[entry.id,entry]));

export function sameAvatar(a:ProfileAvatar,b:ProfileAvatar){
  return a.id===b.id&&a.form===b.form&&a.bg===b.bg;
}
export function avatarForCollection(avatar:ProfileAvatar,collection:AvatarCollection|null):ProfileAvatar{
  const entry=byId.get(avatar.id);
  if(!entry||!collection||entry.collection===collection)return avatar;
  return {...avatar,id:collections[collection][entry.slot].id};
}
export function validAvatar(value:unknown):value is ProfileAvatar{
  if(!value||typeof value!=="object")return false;
  const a=value as ProfileAvatar;
  return isCharacterId(a.id)
    &&(a.form==="mini"||a.form==="full")&&Number.isInteger(a.bg)&&a.bg>=0&&a.bg<backgrounds.length;
}
// Source sprite cells are 312 × 492. The first collection has varying headroom;
// these are the top painted rows of its miniatures, measured in atlas order.
const femaleMiniTop=[
  106,80,98,107,89,85,76,78,61,66,57,65,86,89,76,82,95,99,94,89,
  99,95,97,105,83,75,74,73,88,91,59,79,103,106,92,121,95,94,78,78,
  101,93,103,100,98,100,90,115,83,84,72,91,84,68,83,82,86,91,71,83,
  125,109,105,129,94,85,91,81,106,106,100,111,82,94,97,100,88,85,72,74,
  133,125,127,126,91,88,78,83,105,112,93,99,104,108,106,96,91,102,101,109
];
function wrapIndex(index:number,count:number){
  return (index+count)%count;
}
function isCharacterId(id:unknown):id is number{
  return typeof id==="number"&&byId.has(id);
}
function isDisplayId(id:unknown):id is number{return id===hiddenCharacterId||isCharacterId(id);}
export function characterName(id:number){return id===hiddenCharacterId?"나무 분장":byId.get(id)!.name;}
// The station, administrator gallery and detail-image build share this cell mapping.
export function characterSprite(id:number,form:ProfileAvatar["form"]){
  if(id===hiddenCharacterId)return {file:"avatar-tree-20261125.webp",
    column:form==="mini"?0:1,row:0,columns:2,rows:1};
  if(form==="full"&&(id===153||id===204)){
    const file=id===204?"avatar-204-full-20261129.webp":"avatar-153-full-20261126.webp";
    return {file,column:0,row:0,columns:1,rows:1};
  }
  const {slot:index,collection,sheet}=byId.get(id)!;
  if(sheet)return {file:sheet,
    column:(collection==="female"?0:2)+(form==="mini"?0:1),row:0,columns:4,rows:1};
  const prefix=collection==="male"?"avatars-male-":"avatars-";
  const revision=id>=202&&id<=205&&(collection==="male"||form==="mini")?"20261126":"20261125";
  const atlas=String(Math.floor(index/4)+1).padStart(2,"0");
  return {file:prefix+revision+"-"+atlas+".webp",
    column:(index%2)*2+(form==="mini"?0:1),row:Math.floor((index%4)/2),columns:4,rows:2};
}
const atlasImage=(file:string,high:boolean)=>'url("'+assetRoot+(high?"hd/":"")+file+'?v=20261129-sharp1")';
export const highDensityScreen=()=>window.devicePixelRatio>=2;

// The centered width and top trim are expressed in logical 312 × 492 cell pixels
// for both the atlas and the single-cell detail image.
export function Figure({id,form,trim=false,high=true,detail=false}:{
  id:number;form:ProfileAvatar["form"];trim?:boolean;high?:boolean;detail?:boolean
}){
  const [failed,setFailed]=useState("");
  const [failedPhotos,setFailedPhotos]=useState<string[]>([]);
  const fullPhoto=form==="full"&&id!==hiddenCharacterId?characterPhoto(id,true):undefined;
  const thumbnail=fullPhoto?characterPhoto(id):undefined;
  if(fullPhoto){
    const photo=(detail||high?[fullPhoto,thumbnail]:[thumbnail,fullPhoto])
      .find((url):url is string=>Boolean(url)&&!failedPhotos.includes(url!));
    return <span className="pj-character-figure full pj-character-photo" data-character-id={id} aria-hidden="true"
      style={{"--pj-ratio":2/3,aspectRatio:"2 / 3",overflow:"hidden"} as React.CSSProperties}>
      {photo?<img key={photo} className="pj-character-photo-image" src={photo} alt="" draggable={false}
        width={photo===fullPhoto?1024:480} height={photo===fullPhoto?1536:720}
        loading={detail?"eager":"lazy"} decoding="async"
        onError={()=>setFailedPhotos(current=>current.includes(photo)?current:[...current,photo])}
        style={{display:"block",width:"100%",height:"100%",objectFit:"contain"}}/>:
        <span className="pj-character-photo-error">사진을 불러오지 못했어요.</span>}
    </span>;
  }
  const sprite=characterSprite(id,form);
  const cellWidth=figureWidths[id-1][form==="mini"?0:1],width=sprite.columns*312;
  const side=(312-cellWidth)/2,x=sprite.column*312+side;
  const cut=trim&&form==="mini"?Math.max(0,(femaleMiniTop[id-1]??113)-6):0;
  const cellHeight=492-cut,height=sprite.rows*492;
  const y=height===cellHeight?0:(sprite.row*492+cut)/(height-cellHeight)*100;
  const detailUrl=detail?assetRoot+"detail-20261129/"+id+"-"+form+".webp":"";
  const showDetail=detail&&detailUrl!==failed;
  const frame={"--pj-ratio":cellWidth/cellHeight,aspectRatio:cellWidth+" / "+cellHeight};
  const style=showDetail?{...frame,position:"relative",overflow:"hidden"}:{
    ...frame,backgroundImage:atlasImage(sprite.file,high||detail),
    backgroundSize:(width/cellWidth*100)+"% "+(height/cellHeight*100)+"%",
    backgroundPosition:(width===cellWidth?0:x/(width-cellWidth)*100)+"% "+y+"%"
  };
  return <span className={"pj-character-figure "+form} aria-hidden="true" style={style as React.CSSProperties}>
    {showDetail&&<img key={detailUrl} src={detailUrl} alt="" draggable={false} decoding="async"
      onError={()=>setFailed(detailUrl)} style={{position:"absolute",pointerEvents:"none",maxWidth:"none",maxHeight:"none",
        left:(-side/cellWidth*100)+"%",top:(-cut/cellHeight*100)+"%",
        width:(312/cellWidth*100)+"%",height:(492/cellHeight*100)+"%"}}/>}
  </span>;
}

function ZoomableFigure({id,form,label,className,children}:{id:number;form:ProfileAvatar["form"];label:string;className:string;children:React.ReactNode}){
  const [view,setView]=useState<ProfileAvatar["form"]|null>(null);
  return <><button type="button" className={className} aria-haspopup="dialog" aria-label={label+" 확대"} onClick={()=>setView(form)}>{children}</button>
    {view&&<CharacterViewer name={characterName(id)} form={view} photo={view==="full"&&Boolean(characterPhoto(id))} onForm={setView} onClose={()=>setView(null)}>
      <Figure id={id} form={view} trim detail/>
    </CharacterViewer>}</>;
}

export function CharacterPortrait({id,gender,large=false,fullBodyPreview=false}:{id?:number;gender?:string|null;large?:boolean;fullBodyPreview?:boolean}){
  const selected=isDisplayId(id)?id:defaultAvatar.id;
  const sprite=characterSprite(selected,"mini");
  const top=femaleMiniTop[selected-1]??113;
  const visibleGender=selected===hiddenCharacterId?undefined:profileGender(gender);
  const name=characterName(selected)+(fullBodyPreview?" 대두형 전신":" 대두형 상반신");
  const label=visibleGender?name+" · "+visibleGender.name:name;
  const width=sprite.columns*312,height=sprite.rows*492;
  if(fullBodyPreview&&characterPhoto(selected)){
    return <ZoomableFigure id={selected} form="full" label={characterName(selected)+" AI 사진"} className="pj-portrait-open pj-portrait-photo-open">
      <span className="pj-character-photo-preview" role="img" aria-label={characterName(selected)+" AI 사진"} data-gender-tone={visibleGender?.tone}>
        <Figure id={selected} form="full"/>
        <span className="pj-avatar-stage-inset"><CharacterPortrait id={selected} gender={gender} large/></span>
        <span className="pj-avatar-ai-badge">AI 사진</span>
      </span>
    </ZoomableFigure>;
  }
  if(fullBodyPreview){
    // Center the painted figure, leaving room for hair and shoes inside the circle.
    const cropTop=top-5;
    const cropHeight=492-cropTop;
    return <ZoomableFigure id={selected} form="mini" label={name} className="pj-portrait-open"><span className="pj-character-preview" role="img" aria-label={label} data-gender-tone={visibleGender?.tone}>
      <span className="pj-character-preview-art" aria-hidden="true" style={{
        aspectRatio:"312 / "+cropHeight,backgroundImage:atlasImage(sprite.file,fullBodyPreview||large||highDensityScreen()),
        backgroundSize:(sprite.columns*100)+"% "+(height/cropHeight*100)+"%",
        backgroundPosition:(sprite.column/(sprite.columns-1)*100)+"% "+((sprite.row*492+cropTop)/(height-cropHeight)*100)+"%"
      }}/>
    </span></ZoomableFigure>;
  }
  const size=Math.round((488-top)*0.65);
  const x=sprite.column*312+(312-size)/2;
  const y=sprite.row*492+top-9;
  return <span className={"avatar pj-character-portrait"+(large?" large":"")} role="img" data-gender-tone={visibleGender?.tone}
    aria-label={label} style={{
      backgroundImage:atlasImage(sprite.file,fullBodyPreview||large||highDensityScreen()),backgroundSize:(width/size*100)+"% "+(height/size*100)+"%",
      backgroundPosition:(x/(width-size)*100)+"% "+(y/(height-size)*100)+"%"
    }}/>;
}

export function ChatScenery({self,peer}:{self?:number;peer?:number}){
  const [scene]=useState(()=>1+Math.floor(Math.random()*(backgrounds.length-1)));
  const people=[{id:peer,side:"peer"},{id:self,side:"self"}].filter((person):person is {id:number;side:string}=>isDisplayId(person.id));
  if(people.some(person=>Boolean(characterPhoto(person.id))))return <div className="pj-chat-scenery pj-chat-photo-panels" aria-hidden="true">
    {people.map(person=><div key={person.side} className={"pj-chat-photo-panel "+person.side} data-photo-ready={Boolean(characterPhoto(person.id))}>
      <Figure id={person.id} form="full"/>
      <span className="pj-chat-photo-inset"><CharacterPortrait id={person.id}/></span>
    </div>)}
  </div>;
  return <div className="pj-chat-scenery" aria-hidden="true">
    <div className="pj-chat-backdrop" style={{backgroundImage:'url("'+backgroundUrl(scene)+'")'}}/>
    {isDisplayId(peer)&&<div className="pj-chat-peer"><Figure id={peer} form="full"/></div>}
    {isDisplayId(self)&&<div className="pj-chat-self"><Figure id={self} form="full"/></div>}
  </div>;
}
export function ProfileCharacter({avatar,collection,showGender,onChange,disabled,owned,coins,onPurchase}:{owned:number[];coins:number|null;onPurchase:(avatar:ProfileAvatar,request:string)=>Promise<void>;avatar:ProfileAvatar;collection:AvatarCollection|null;showGender:boolean;onChange:(avatar:ProfileAvatar)=>void;disabled:boolean}){
  const [panel,setPanel]=useState<"background"|"character"|null>(null);
  const [group,setGroup]=useState("전체"),[query,setQuery]=useState(""),[page,setPage]=useState(0);
  const id=useId(),charButton=useRef<HTMLButtonElement>(null),bgButton=useRef<HTMLButtonElement>(null);
  const [pending,setPending]=useState<{avatar:ProfileAvatar;request:string}|null>(null);
  const [purchaseError,setPurchaseError]=useState("");
  const [view,setView]=useState<ProfileAvatar|null>(null);
  const confirming=useRef(false),purchasePanel=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(pending)purchasePanel.current?.focus();},[pending]);
  const search=characterSearchTerms(query);
  const isFree=(outfit:number)=>outfit===1||outfit===101;
  function pick(next:ProfileAvatar){
    if(isFree(next.id)||owned.includes(next.id)){choose(next);return;}
    setPurchaseError("");setPending({avatar:next,request:crypto.randomUUID()});
  }
  async function confirm(){
    if(!pending||confirming.current||disabled)return;
    confirming.current=true;setPurchaseError("");
    try{
      await onPurchase(pending.avatar,pending.request);
      setPending(null);setView(null);setPanel(null);charButton.current?.focus();
    }catch(err){setPurchaseError(err instanceof Error?err.message:"구매 결과를 확인해 주세요.");}
    finally{confirming.current=false;}
  }
  const filtered=roster.filter(c=>c.collection===collection&&(group==="전체"||group===c.group)&&matchesCharacter(searchById.get(c.id),search));
  const pageSize=8,pageCount=Math.ceil(filtered.length/pageSize);
  const viewIndex=view?filtered.findIndex(c=>c.id===view.id):-1;
  function browse(index:number){setView(current=>current?{...current,id:filtered[wrapIndex(index,filtered.length)].id}:null);}
  const previewId=showGender?avatar.id:hiddenCharacterId;
  const previewPhoto=avatar.form==="full"&&Boolean(characterPhoto(previewId));
  function choose(next:ProfileAvatar){
    if(disabled)return;
    if((next.id!==avatar.id||next.form!==avatar.form)&&byId.get(next.id)?.collection!==collection)return;
    onChange(next);setView(null);setPanel(null);
    (panel==="background"?bgButton:charButton).current?.focus();
  }
  function openCharacter(){
    if(!collection)return;
    setView(null);setPending(null);setPurchaseError("");
    if(panel==="character"){setPanel(null);return;}
    setGroup("전체");setQuery("");setPage(Math.floor((byId.get(avatar.id)?.slot??0)/pageSize));setPanel("character");
  }
  return <section aria-label="내 캐릭터" className="pj-avatar">
    {/* 미리보기는 왼쪽의 작은 카드로, 배경·캐릭터 선택은 그 오른쪽에 두 단으로 쌓는다. */}
    <div className="pj-avatar-row">
      <ZoomableFigure id={previewId} form={avatar.form} label={characterName(previewId)} className="pj-stage-open"><div
        className={"pj-avatar-stage"+(previewPhoto?" pj-avatar-stage-photo":"")} data-background={avatar.bg} data-selected-form={avatar.form}
        role="img" aria-label={characterName(previewId)+" "+formName(avatar.form)+(previewPhoto?" · AI 사진":"")+" · 배경 "+backgrounds[avatar.bg]}>
        {avatar.bg>0&&<span className="pj-avatar-backdrop" style={{backgroundImage:'url("'+backgroundUrl(avatar.bg)+'")'}}/>}
        <Figure id={previewId} form={avatar.form}/>
        {previewPhoto&&<><span className="pj-avatar-stage-inset"><CharacterPortrait id={previewId} large/></span>
          <span className="pj-avatar-ai-badge">AI 사진</span></>}
      </div></ZoomableFigure>
      <div className="pj-avatar-actions">
        <button ref={bgButton} type="button" disabled={disabled} aria-expanded={panel==="background"} aria-controls={id+"-bg"} onClick={()=>{setPending(null);setPanel(panel==="background"?null:"background");}}>배경 선택</button>
        <button ref={charButton} type="button" disabled={disabled||!collection} aria-expanded={panel==="character"} aria-controls={id+"-character"} aria-describedby={collection?undefined:id+"-collection-note"} onClick={openCharacter}>캐릭터 선택</button>
      </div>
    </div>
    {!collection&&<small id={id+"-collection-note"}>가입 성별을 확인해야 캐릭터를 선택할 수 있어요.</small>}
    {panel==="background"&&<div id={id+"-bg"} className="pj-avatar-scenes" aria-label="배경 목록">
      {backgrounds.map((name,bg)=><button key={bg} type="button" disabled={disabled} aria-pressed={avatar.bg===bg} onClick={()=>choose({...avatar,bg})}>
        <span className="pj-avatar-swatch">{bg>0&&<img loading="lazy" src={backgroundUrl(bg)} alt=""/>}</span>{name}</button>)}
    </div>}
    {panel==="character"&&collection&&<div id={id+"-character"} className="pj-avatar-picker" aria-label="캐릭터 목록">
      {pending?<div ref={purchasePanel} tabIndex={-1} className="pj-avatar-purchase" role="group" aria-label="캐릭터 구매">
        <strong>{characterName(pending.avatar.id)}</strong>
        <p>10 ZU에 구매하면 두 가지 모습 모두 쓸 수 있어요.{coins!=null&&" · 보유 "+coins+" ZU"}</p>
        {purchaseError&&<p className="error" role="alert">{purchaseError}</p>}
        <div className="pj-avatar-actions"><button type="button" className="primary" disabled={disabled} onClick={confirm}>{disabled?"구매 중…":"10 ZU로 구매"}</button>
          <button type="button" disabled={disabled} onClick={()=>setPending(null)}>취소</button></div>
      </div>:<><div className="pj-avatar-filters"><select aria-label="의상 분류" value={group} disabled={disabled} onChange={e=>{setGroup(e.target.value);setPage(0);}}>{groups.map(g=><option key={g} value={g}>{g==="전체"?"전체 ("+collections[collection].length+"종)":g}</option>)}</select>
      <input aria-label="캐릭터 검색" type="search" placeholder="이름·색상·의상·분위기" onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}} value={query} disabled={disabled} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></div>
      {pageCount>1&&<div className="pj-avatar-pages"><button type="button" disabled={disabled} onClick={()=>setPage(p=>wrapIndex(p-1,pageCount))}>이전</button><span>{page+1} / {pageCount}</span><button type="button" disabled={disabled} onClick={()=>setPage(p=>wrapIndex(p+1,pageCount))}>다음</button></div>}
      <div className="pj-avatar-grid" data-collection={collection==="male"?"남자":"여자"}>{filtered.slice(page*pageSize,(page+1)*pageSize).map(c=><div className="pj-avatar-card" key={c.id} data-character-id={c.id}>
        <div className="pj-avatar-pair pj-avatar-photo-card">
          <button type="button" className="pj-avatar-photo-open" disabled={disabled}
            data-photo-ready={Boolean(characterPhoto(c.id))} aria-pressed={avatar.id===c.id&&avatar.form==="full"}
            aria-label={c.name+" "+formName("full")} aria-haspopup="dialog" onClick={()=>setView({...avatar,id:c.id,form:"full"})}>
            <Figure id={c.id} form="full" high={highDensityScreen()}/>
            {characterPhoto(c.id)&&<span className="pj-avatar-ai-badge">AI 사진</span>}
          </button>
          <button type="button" className="pj-avatar-mini-inset" disabled={disabled}
            aria-pressed={avatar.id===c.id&&avatar.form==="mini"} aria-label={c.name+" "+formName("mini")}
            aria-haspopup="dialog" onClick={()=>setView({...avatar,id:c.id,form:"mini"})}>
            <CharacterPortrait id={c.id} large/>
          </button>
        </div>
        <button type="button" className="pj-outfit-name" aria-label={c.name+" 미리보기"} aria-haspopup="dialog" disabled={disabled}
          onClick={()=>setView({...avatar,id:c.id})}><strong>{c.name}</strong><small>{isFree(c.id)?"기본":owned.includes(c.id)?"보유":"10 ZU"}</small></button></div>)}</div>
      {!filtered.length&&<p>검색 결과가 없어요.</p>}
      </>}
    </div>}
    {panel==="character"&&view&&viewIndex>=0&&!pending&&<CharacterViewer name={filtered[viewIndex].name} form={view.form}
      photo={view.form==="full"&&Boolean(characterPhoto(view.id))}
      onForm={form=>setView({...view,form})} onClose={()=>setView(null)}
      previous={filtered.length>1?()=>browse(viewIndex-1):undefined} next={filtered.length>1?()=>browse(viewIndex+1):undefined}
      actionLabel={isFree(view.id)||owned.includes(view.id)?"이 모습 선택":"구매하기"} onSelect={()=>pick(view)}>
      <Figure id={view.id} form={view.form} trim detail/>
    </CharacterViewer>}
  </section>;
}
