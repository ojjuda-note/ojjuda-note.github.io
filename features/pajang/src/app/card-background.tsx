import {useEffect,useRef,useState,type PointerEvent,type KeyboardEvent} from "react";
import {badges,introDetails,type Person} from "../lib/station";
import {interestVisual} from "../lib/visual-media";
import {CharacterPortrait} from "./profile-character";
import {downloadPhoto,backgroundPhotos,uploadBackgroundPhoto,removeBackgroundPhoto,type Photo} from "./exchange-photos";
import {I} from "./icons";

type PhotoStatus="loading"|"ready"|"failed";
type PhotoPosition={x:number;y:number};
export type BackgroundPhoto=Photo&{position?:PhotoPosition};
type Background={person:string;photo:BackgroundPhoto|null};
const center={x:50,y:50};
const percent=(value:unknown)=>typeof value==="number"&&Number.isFinite(value)?Math.round(Math.max(0,Math.min(100,value))*100)/100:50;
const positionOf=(photo?:BackgroundPhoto|null):PhotoPosition=>({x:percent(photo?.position?.x),y:percent(photo?.position?.y)});
const samePosition=(a:PhotoPosition,b:PhotoPosition)=>a.x===b.x&&a.y===b.y;
function cropOverflow(element:HTMLElement){
  const image=element.querySelector(".pj-person-cover>img") as HTMLImageElement|null;
  if(!image?.naturalWidth||!image.naturalHeight)return {x:0,y:0};
  const {width,height}=element.getBoundingClientRect(),scale=Math.max(width/image.naturalWidth,height/image.naturalHeight);
  return {x:Math.max(0,image.naturalWidth*scale-width),y:Math.max(0,image.naturalHeight*scale-height)};
}
const movePosition=(position:PhotoPosition,overflow:PhotoPosition,dx:number,dy:number):PhotoPosition=>({
  x:overflow.x>.5?percent(position.x-100*dx/overflow.x):position.x,
  y:overflow.y>.5?percent(position.y-100*dy/overflow.y):position.y
});

// Private photo bytes stay in memory. Hide/re-entry and account changes always
// go through authenticated Storage again; token refresh alone does not reload.
function usePhotoImage(photo?:Photo|null) {
  const element=useRef<HTMLSpanElement>(null),[retry,setRetry]=useState(0);
  const key=photo?photo.id+":"+photo.path:"";
  const [image,setImage]=useState({key:"",url:"",status:"loading" as PhotoStatus});
  useEffect(()=>{
    if(!photo)return;
    let alive=true,near=false,sequence=0,objectUrl="",account:string|null|undefined;
    let controller:AbortController|null=null,unsubscribe=()=>{};
    const clear=()=>{
      sequence++;controller?.abort();controller=null;
      if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl="";
      if(alive)setImage({key,url:"",status:"loading"});
    };
    const load=()=>{
      if(!alive||!near||document.hidden||!account||controller||objectUrl)return;
      const request=++sequence,abort=new AbortController();controller=abort;
      downloadPhoto(photo,abort.signal).then(blob=>{
        if(!alive||abort.signal.aborted||request!==sequence)return;
        objectUrl=URL.createObjectURL(blob);
        setImage({key,url:objectUrl,status:"loading"});
      }).catch(()=>{
        if(alive&&!abort.signal.aborted&&request===sequence)setImage({key,url:"",status:"failed"});
      }).finally(()=>{if(request===sequence)controller=null;});
    };
    const visible=()=>{if(document.hidden)clear();else load();};
    document.addEventListener("visibilitychange",visible);
    const observer=typeof IntersectionObserver==="undefined"?null:new IntersectionObserver(entries=>{
      near=entries.some(entry=>entry.isIntersecting);if(near)load();
    },{rootMargin:"180px"});
    if(observer&&element.current)observer.observe(element.current);else near=true;
    void window.OjjudaGetClient().then(async db=>{
      if(!alive)return;
      const {data:{subscription}}=db.auth.onAuthStateChange((_event,session)=>{
        if(!alive)return;
        const next=session?.user?.is_anonymous?null:session?.user?.id??null;
        if(account!==undefined&&account!==next)clear();
        account=next;
        // Do not call back into auth while its state-change callback is running.
        if(next)queueMicrotask(load);
      });
      unsubscribe=()=>subscription.unsubscribe();
      const {data:{session},error}=await db.auth.getSession();
      if(!alive)return;
      if(error)throw error;
      if(account===undefined)account=session?.user?.is_anonymous?null:session?.user?.id??null;
      if(account)load();else setImage({key,url:"",status:"failed"});
    }).catch(()=>{if(alive)setImage({key,url:"",status:"failed"});});
    return()=>{alive=false;clear();observer?.disconnect();unsubscribe();document.removeEventListener("visibilitychange",visible);};
  },[key,retry]);
  const current=image.key===key?image:{key,url:"",status:"loading" as PhotoStatus};
  const mark=(status:PhotoStatus)=>setImage(value=>value.key===key&&value.url===current.url?{...value,status}:value);
  return {element,url:current.url,status:photo?current.status:"ready" as PhotoStatus,
    ready:()=>mark("ready"),failed:()=>mark("failed"),retry:()=>setRetry(value=>value+1)};
}

export function PersonCover({photo,interest,onStatusChange}:{
  photo?:BackgroundPhoto|null;interest:string;onStatusChange?:(status:PhotoStatus)=>void;
}) {
  const image=usePhotoImage(photo),showPhoto=!!image.url&&image.status!=="failed";
  const position=positionOf(showPhoto?photo:null);
  useEffect(()=>{onStatusChange?.(image.status);},[image.status,onStatusChange]);
  return <span ref={image.element} className="pj-person-cover" aria-hidden="true">
    <img src={showPhoto?image.url:interestVisual(interest)} alt="" decoding="async" draggable={false} style={{objectPosition:position.x+"% "+position.y+"%"}}
      onLoad={showPhoto?image.ready:undefined} onError={showPhoto?image.failed:undefined}/>
  </span>;
}

function PhotoChoice({photo,number,selected,disabled,onSelect}:{
  photo:Photo;number:number;selected:boolean;disabled:boolean;onSelect:()=>void;
}) {
  const image=usePhotoImage(photo);
  return <button type="button" className="pj-background-choice" aria-pressed={selected} disabled={disabled}
    aria-label={number+"번 사진"+(selected?", 선택됨":"")} onClick={()=>{if(image.status==="failed")image.retry();onSelect();}}>
    <span ref={image.element} className="pj-background-thumbnail">
      {image.url&&image.status!=="failed"?<img src={image.url} alt="" decoding="async" draggable={false} onLoad={image.ready} onError={image.failed}/>:
        <span className="pj-background-photo-status">{image.status==="failed"?"다시 보기":"불러오는 중"}</span>}
      {selected&&<span className="pj-background-check"><I n="check" s={15}/></span>}
    </span>
    <span>{number}번 사진</span>
  </button>;
}

export function CardBackgroundEditor({person,onBusyChange,onSaved,onChanged}:{
  person:Person;onBusyChange:(busy:boolean)=>void;onSaved:()=>void;onChanged?:()=>void;
}) {
  const [items,setItems]=useState<Photo[]>([]),[selected,setSelected]=useState<string|null>(null),[current,setCurrent]=useState<string|null>(null);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[loadError,setLoadError]=useState("");
  const [saveError,setSaveError]=useState(""),[locked,setLocked]=useState(false),[revision,setRevision]=useState(0);
  const [uploading,setUploading]=useState(false),[removing,setRemoving]=useState(false),[uploadError,setUploadError]=useState("");
  const uploadInput=useRef<HTMLInputElement>(null);
  const preview=useRef<HTMLDivElement>(null),[overflow,setOverflow]=useState<PhotoPosition>({x:0,y:0});
  const [position,setPosition]=useState<PhotoPosition>(center),[currentPosition,setCurrentPosition]=useState<PhotoPosition>(center);
  const drag=useRef<{id:number;photo:string;x:number;y:number;position:PhotoPosition;overflow:PhotoPosition}|null>(null);
  const [previewStatus,setPreviewStatus]=useState<PhotoStatus>("ready"),[previewRetry,setPreviewRetry]=useState(0);
  const mounted=useRef(false),working=useRef(false),owner=useRef<string|null>(null),write=useRef<AbortController|null>(null);
  const callbacks=useRef({onBusyChange,onSaved,onChanged});callbacks.current={onBusyChange,onSaved,onChanged};
  const activePerson=useRef(person.id);activePerson.current=person.id;
  useEffect(()=>{mounted.current=true;return()=>{
    mounted.current=false;write.current?.abort();
    if(working.current)callbacks.current.onBusyChange(false);
  };},[]);
  useEffect(()=>{
    let alive=true,unsubscribe=()=>{};
    const abort=new AbortController(),expectedPerson=person.id;
    setLoading(true);setLoadError("");setSaveError("");setUploadError("");setLocked(false);setItems([]);setSelected(null);setCurrent(null);owner.current=null;
    setPosition(center);setCurrentPosition(center);drag.current=null;
    const changed=()=>{
      if(!alive)return;
      abort.abort();write.current?.abort();owner.current=null;
      setLocked(true);setLoading(false);setItems([]);setSelected(null);setCurrent(null);
      setPosition(center);setCurrentPosition(center);drag.current=null;
      setLoadError("로그인 계정이 바뀌었어요. 창을 닫고 다시 열어 주세요.");
    };
    void (async()=>{
      const db=await window.OjjudaGetClient();
      const {data:{session},error}=await db.auth.getSession();
      if(!alive)return;
      if(error||!session?.user?.id||session.user.is_anonymous)throw Error("session");
      const account=session.user.id;owner.current=account;
      const {data:{subscription}}=db.auth.onAuthStateChange((_event,next)=>{
        if(next?.user?.id!==account||next.user.is_anonymous)changed();
      });
      unsubscribe=()=>subscription.unsubscribe();
      const query=db.rpc("pajang_card_background",{p_expected_person:expectedPerson});
      const [list,result]=await Promise.all([backgroundPhotos<Photo[]>(db,"list"),query.abortSignal?query.abortSignal(abort.signal):query]);
      if(!alive||abort.signal.aborted||activePerson.current!==expectedPerson||owner.current!==account)return;
      if(result.error||result.data?.person!==expectedPerson||!Array.isArray(list))throw Error("background");
      const background=result.data as Background;
      const chosen=background.photo&&list.some(photo=>photo.id===background.photo?.id)?background.photo.id:null;
      setItems(list);setCurrent(chosen);setSelected(chosen);
      const savedPosition=positionOf(chosen?background.photo:null);setPosition(savedPosition);setCurrentPosition(savedPosition);
    })().catch(()=>{
      if(alive&&!abort.signal.aborted)setLoadError("배경 사진을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
    }).finally(()=>{if(alive&&!abort.signal.aborted)setLoading(false);});
    return()=>{alive=false;abort.abort();unsubscribe();write.current?.abort();};
  },[person.id,revision]);
  const selectedPhoto=items.find(photo=>photo.id===selected)??null;
  useEffect(()=>{
    const element=preview.current;
    if(!element||!selectedPhoto||previewStatus!=="ready"){setOverflow({x:0,y:0});return;}
    const measure=()=>setOverflow(cropOverflow(element));measure();
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;
    observer?.observe(element);if(!observer)window.addEventListener("resize",measure);
    return()=>{observer?.disconnect();window.removeEventListener("resize",measure);};
  },[selectedPhoto?.id,previewStatus]);
  const choose=(id:string|null)=>{
    setSelected(id);setSaveError("");setUploadError("");drag.current=null;
    if(id!==selected){setPreviewStatus(id?"loading":"ready");setPosition(id===current?currentPosition:center);}
  };
  const canPosition=!!selectedPhoto&&previewStatus==="ready"&&!loading&&!busy&&!locked&&!loadError&&(overflow.x>.5||overflow.y>.5);
  const canSave=!loading&&!busy&&!locked&&!loadError&&(selected!==current||(!!selectedPhoto&&!samePosition(position,currentPosition)))&&(!selectedPhoto||previewStatus==="ready");
  function beginDrag(event:PointerEvent<HTMLDivElement>){
    if(!canPosition||!selected||!event.isPrimary||event.button!==0)return;
    const overflow=cropOverflow(event.currentTarget);
    if(overflow.x<=.5&&overflow.y<=.5)return;
    event.preventDefault();event.currentTarget.focus({preventScroll:true});event.currentTarget.setPointerCapture(event.pointerId);
    drag.current={id:event.pointerId,photo:selected,x:event.clientX,y:event.clientY,position,overflow};
  }
  function moveDrag(event:PointerEvent<HTMLDivElement>){
    const start=drag.current;if(!canPosition||!start||start.id!==event.pointerId||start.photo!==selected)return;
    event.preventDefault();setSaveError("");setPosition(movePosition(start.position,start.overflow,event.clientX-start.x,event.clientY-start.y));
  }
  function endDrag(event:PointerEvent<HTMLDivElement>){
    if(drag.current?.id!==event.pointerId)return;
    drag.current=null;if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function positionKey(event:KeyboardEvent<HTMLDivElement>){
    if(!canPosition||event.altKey||event.ctrlKey||event.metaKey)return;
    const direction:{[key:string]:[number,number]}={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]};
    if(event.key==="Home"){event.preventDefault();setSaveError("");setPosition(center);}
    else if(direction[event.key]){
      const [dx,dy]=direction[event.key],space=cropOverflow(event.currentTarget);
      if((dx&&space.x<=.5)||(dy&&space.y<=.5))return;
      event.preventDefault();setSaveError("");setPosition(value=>movePosition(value,space,dx,dy));
    }
  }
  async function upload(file:File) {
    if(loading||busy||locked||loadError||working.current||items.length>=10)return;
    const expectedPerson=person.id,expectedOwner=owner.current;
    const abort=new AbortController();write.current=abort;working.current=true;
    setBusy(true);setUploading(true);setUploadError("");setSaveError("");callbacks.current.onBusyChange(true);
    const isCurrent=()=>mounted.current&&!abort.signal.aborted&&activePerson.current===expectedPerson&&owner.current===expectedOwner;
    try {
      const db=await window.OjjudaGetClient();
      const {data:{session},error}=await db.auth.getSession();
      if(!isCurrent())return;
      if(error||!expectedOwner||session?.user?.id!==expectedOwner)throw new Error("다시 로그인한 뒤 사진을 골라 주세요.");
      const photo=await uploadBackgroundPhoto(db,file,expectedOwner,abort.signal);
      if(!isCurrent())return;
      setItems(previous=>[...previous.filter(item=>item.id!==photo.id),photo].sort((a,b)=>a.slot-b.slot));
      choose(photo.id);
    } catch(error) {
      if(isCurrent())setUploadError(error instanceof Error?error.message:"사진을 올리지 못했어요. 다시 시도해 주세요.");
    } finally {
      working.current=false;
      if(write.current===abort)write.current=null;
      if(mounted.current&&activePerson.current===expectedPerson){setBusy(false);setUploading(false);callbacks.current.onBusyChange(false);}
    }
  }
  async function save() {
    if(!canSave||working.current)return;
    const expectedPerson=person.id,expectedOwner=owner.current,expectedPhoto=selectedPhoto?.id??null,expectedPosition={...position};
    const abort=new AbortController();write.current=abort;working.current=true;
    setBusy(true);setSaveError("");callbacks.current.onBusyChange(true);
    let saved=false;
    const isCurrent=()=>mounted.current&&!abort.signal.aborted&&activePerson.current===expectedPerson&&owner.current===expectedOwner;
    try {
      const db=await window.OjjudaGetClient();
      const {data:{session},error}=await db.auth.getSession();
      if(!isCurrent())return;
      if(error||!expectedOwner||session?.user?.id!==expectedOwner)throw Error("account");
      const args=expectedPhoto?{p_expected_person:expectedPerson,p_photo:expectedPhoto,p_publish:true,p_position_x:expectedPosition.x,p_position_y:expectedPosition.y}:{p_expected_person:expectedPerson,p_clear:true};
      const query=db.rpc("pajang_card_background",args);
      const result=await (query.abortSignal?query.abortSignal(abort.signal):query);
      if(!isCurrent())return;
      if(result.error||result.data?.person!==expectedPerson||(result.data.photo?.id??null)!==expectedPhoto||(expectedPhoto&&!samePosition(positionOf(result.data.photo),expectedPosition)))throw Error("save");
      setCurrent(expectedPhoto);setCurrentPosition(expectedPhoto?expectedPosition:center);saved=true;
    } catch {
      if(isCurrent())setSaveError("배경을 적용하지 못했어요. 연결을 확인하고 다시 눌러 주세요.");
    } finally {
      working.current=false;
      if(write.current===abort)write.current=null;
      if(mounted.current&&activePerson.current===expectedPerson){setBusy(false);callbacks.current.onBusyChange(false);}
    }
    if(saved&&isCurrent())callbacks.current.onSaved();
  }
  async function removeSelected(){
    if(!selectedPhoto||loading||busy||locked||loadError||working.current)return;
    const expectedPerson=person.id,expectedOwner=owner.current,photo=selectedPhoto;
    const abort=new AbortController();write.current=abort;working.current=true;
    setBusy(true);setRemoving(true);setUploadError("");setSaveError("");callbacks.current.onBusyChange(true);
    const isCurrent=()=>mounted.current&&!abort.signal.aborted&&activePerson.current===expectedPerson&&owner.current===expectedOwner;
    try{
      const db=await window.OjjudaGetClient();if(!isCurrent()||!expectedOwner)return;
      await removeBackgroundPhoto(db,photo,expectedOwner);if(!isCurrent())return;
      setItems(previous=>previous.filter(item=>item.id!==photo.id));choose(current!==photo.id?current:null);
      if(current===photo.id){setCurrent(null);setCurrentPosition(center);}
      callbacks.current.onChanged?.();
    }catch(error){if(isCurrent())setUploadError(error instanceof Error?error.message:"사진을 지우지 못했어요. 다시 시도해 주세요.");}
    finally{
      working.current=false;if(write.current===abort)write.current=null;
      if(mounted.current&&activePerson.current===expectedPerson){setBusy(false);setRemoving(false);callbacks.current.onBusyChange(false);}
    }
  }
  return <section className="pj-card-background-editor" aria-labelledby="pj-background-title" aria-busy={loading||busy}>
    <h2 id="pj-background-title">배경 꾸미기</h2>
    <div ref={preview} className="pj-background-preview" role="group" aria-label={canPosition?"배경 사진 위치 조절":"내 카드 미리보기"} tabIndex={canPosition?0:undefined}
      aria-describedby={canPosition?"pj-background-position-help":undefined} data-positionable={canPosition||undefined}
      onPointerDown={beginDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={()=>{drag.current=null;}} onKeyDown={positionKey}>
      <PersonCover key={person.id+":"+previewRetry} photo={selectedPhoto?{...selectedPhoto,position}:null} interest={person.interest} onStatusChange={setPreviewStatus}/>
      <span className="pj-background-preview-label">미리보기</span>
      {badges(person.interest).name&&<span className="pj-background-interest">{badges(person.interest).name}</span>}
      <div className="pj-background-identity"><CharacterPortrait id={person.avatarId} gender={person.gender}/><span><strong>{person.name}</strong><small>{introDetails(person)}</small></span></div>
    </div>
    {selectedPhoto&&(overflow.x>.5||overflow.y>.5)&&<div className="pj-background-position-tools"><span>사진을 끌어 위치 조절</span><button type="button" className="textbtn" disabled={!canPosition||samePosition(position,center)} onClick={()=>{setSaveError("");setPosition(center);}}>가운데로</button>
      <span id="pj-background-position-help" className="pajang-screen-reader">방향키로 사진을 움직이고 Home 키로 가운데로 맞출 수 있어요.</span></div>}
    {selectedPhoto&&previewStatus!=="ready"&&<p className="pj-background-preview-status" role="status">{previewStatus==="loading"?"미리보기를 불러오는 중…":<>사진을 불러오지 못했어요. <button type="button" className="textbtn" disabled={busy} onClick={()=>{setPreviewStatus("loading");setPreviewRetry(value=>value+1);}}>다시 보기</button></>}</p>}
    {loadError?<p className="pj-background-error" role="alert">{loadError}{!locked&&<button type="button" className="textbtn" onClick={()=>setRevision(value=>value+1)}>다시 시도</button>}</p>:
      loading?<p className="pj-background-loading" role="status">배경 사진을 불러오는 중…</p>:<>
        {uploading&&<p className="pj-background-loading" role="status">사진을 올리는 중…</p>}
        {removing&&<p className="pj-background-loading" role="status">사진을 지우는 중…</p>}
        {uploadError&&<p className="pj-background-error" role="alert">{uploadError}</p>}
        <fieldset className="pj-background-options" disabled={busy}>
          <legend>배경 사진</legend>
          <input ref={uploadInput} type="file" accept="image/*" aria-label="배경 사진 올리기" hidden style={{display:"none"}} disabled={busy||items.length>=10}
            onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value="";if(file)void upload(file);}}/>
          {items.length?<div className="pj-background-grid">{items.map((photo,index)=><PhotoChoice key={person.id+":"+photo.id} photo={photo} number={index+1} selected={photo.id===selected} disabled={busy} onSelect={()=>choose(photo.id)}/>)}</div>:
            <div className="pj-background-empty"><p>아직 올린 사진이 없어요.</p><button type="button" className="secondary" onClick={()=>uploadInput.current?.click()}>사진 올리기</button></div>}
          {items.length>0&&<div className="pj-background-library-actions"><button type="button" className="textbtn pj-background-add" disabled={items.length>=10} onClick={()=>uploadInput.current?.click()}>{items.length>=10?"사진 10장 등록됨":"사진 더 올리기"}</button>
            {selectedPhoto&&<button type="button" className="textbtn" onClick={()=>void removeSelected()}>사진 삭제</button>}</div>}
          <button type="button" className="pj-background-default" aria-pressed={selected===null} onClick={()=>choose(null)}>
            <span>기본 배경으로</span>{selected===null&&<I n="check" s={18}/>}</button>
        </fieldset>
        <div className="pj-background-apply">
          {selectedPhoto&&<p className="pj-background-disclosure"><I n="info" s={17}/><span>이 사진은 다른 회원에게 보여요.</span></p>}
          {saveError&&<p className="pj-background-error" role="alert">{saveError}</p>}
          <button type="button" className="primary wide" disabled={!canSave} onClick={()=>void save()}>{uploading?"사진을 올리는 중…":removing?"사진을 지우는 중…":busy?"적용하는 중…":selectedPhoto?"이 사진 적용":"기본 배경 적용"}</button>
        </div>
      </>}
  </section>;
}
