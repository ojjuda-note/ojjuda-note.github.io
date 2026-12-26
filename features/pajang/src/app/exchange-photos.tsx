import {pollWhileVisible} from "../lib/visible-poll";
import {useEffect, useRef, useState,type ChangeEvent} from "react";

const bucket = "pajang-exchange-photos";
const maxSize = 2 * 1024 * 1024;
const maxCount = 10;
export type Photo = {id:string; slot:number; path:string};
type Db = Awaited<ReturnType<typeof window.OjjudaGetClient>>;

export async function photos<T>(db:Db, action:string, peer?:string, id?:string):Promise<T> {
  const {data,error} = await db.rpc("pajang_photos",{p_action:action,p_peer:peer??null,p_photo:id??null});
  if (error) throw Object.assign(new Error(error.message), {code:error.code});
  return data as T;
}

export async function backgroundPhotos<T>(db:Db,action:string,id?:string):Promise<T> {
  const {data,error}=await db.rpc("pajang_background_photos",{p_action:action,p_photo:id??null});
  if(error)throw Object.assign(new Error(error.message),{code:error.code});
  return data as T;
}

export async function removeAllExchangePhotos(expectedPerson:string) {
  const db = await window.OjjudaGetClient();
  const {data:{session}}=await db.auth.getSession();
  const owner=session?.user?.id;
  if(!owner)throw new Error("다시 로그인해 주세요.");
  const {data:profile,error:profileError}=await db.rpc("pajang_card_background",{p_expected_person:expectedPerson});
  if(profileError||profile?.person!==expectedPerson)throw new Error("계정이 바뀌었어요. 다시 열어 주세요.");
  const lists=await Promise.all([photos<Photo[]>(db,"list"),backgroundPhotos<Photo[]>(db,"list")]);
  if(lists.some(list=>!Array.isArray(list)))throw new Error("사진 목록을 확인하지 못했어요. 다시 시도해 주세요.");
  const files=lists.flat();
  const {data:{session:current}}=await db.auth.getSession();
  if(current?.user?.id!==owner||files.some(file=>!file.path.startsWith(expectedPerson+"/")))throw new Error("계정이 바뀌었어요. 다시 열어 주세요.");
  if (!files.length) return;
  const {error} = await db.storage.from(bucket).remove(files.map(item=>item.path));
  if (error) throw new Error("사진을 모두 지우지 못했어요. 다시 시도해 주세요.");
  // The profile-delete transaction releases all now-empty reservations via its FK cascade.
}

export async function downloadPhoto(file:Photo, signal:AbortSignal):Promise<Blob> {
  const db = await window.OjjudaGetClient();
  const {data:{session}} = await db.auth.getSession();
  if (!session || !/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.jpg$/.test(file.path)) throw Error();
  const config = (window as Window & {OJJUDA_CONFIG:{supabaseUrl:string;supabaseKey:string}}).OJJUDA_CONFIG;
  const url = new URL("/storage/v1/object/authenticated/"+bucket+"/"+file.path,config.supabaseUrl);
  const response = await fetch(url,{headers:{Authorization:"Bearer "+session.access_token,apikey:config.supabaseKey},cache:"no-store",signal});
  if (!response.ok) throw Error();
  const bytes = await response.blob();
  if (!bytes.size || bytes.size>maxSize) throw Error();
  const signature = new Uint8Array(await bytes.slice(0,3).arrayBuffer());
  if (signature[0]!==255 || signature[1]!==216 || signature[2]!==255) throw Error();
  return bytes.slice(0,bytes.size,"image/jpeg");
}

async function jpeg(file:File) {
  if (!file.size || file.size>32*1024*1024) throw new Error("32MB 이하의 사진을 골라 주세요.");
  if (file.type==="image/svg+xml" || /\.svgz?$/i.test(file.name)) throw new Error("휴대폰 사진이나 JPG·PNG 이미지를 골라 주세요.");
  const url=URL.createObjectURL(file);
  const image=new Image();
  try {
    await new Promise<void>((ok,fail)=>{image.onload=()=>ok();image.onerror=()=>fail(new Error("사진을 열 수 없어요. JPG나 PNG로 저장해서 다시 골라 주세요."));image.src=url;});
    const ratio=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const ctx=canvas.getContext("2d");
    if (!ctx) throw new Error("사진을 준비하지 못했어요.");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for (const quality of [0.86,0.68,0.50]) {
      const result=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",quality));
      if (result && result.size<=maxSize) return result;
    }
    throw new Error("사진 크기를 줄인 뒤 다시 올려 주세요.");
  } finally {URL.revokeObjectURL(url);}
}

function PrivatePhoto({photo,number}:{photo:Photo;number:number}) {
  const [url,setUrl]=useState(""),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    let objectUrl="";
    setUrl("");setFailed(false);
    downloadPhoto(photo,abort.signal).then(blob=>{
      if (!abort.signal.aborted) {objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);}
    }).catch(()=>{if(!abort.signal.aborted)setFailed(true);});
    return ()=>{abort.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[photo.path,retry]);
  return url?<img src={url} alt={"교환 사진 "+number}/>:failed?
    <button type="button" className="secondary" aria-label={number+"번 사진 다시 보기"} onClick={()=>setRetry(x=>x+1)}>사진 다시 보기</button>:
    <span className="photo-pending" role="status">사진을 불러오는 중…</span>;
}

export async function uploadExchangePhoto(db:Db,file:File,owner:string,signal?:AbortSignal):Promise<Photo> {
  return uploadPhoto(db,file,owner,"exchange",signal);
}

export async function uploadBackgroundPhoto(db:Db,file:File,owner:string,signal?:AbortSignal):Promise<Photo> {
  return uploadPhoto(db,file,owner,"background",signal);
}

export async function removeBackgroundPhoto(db:Db,photo:Photo,owner:string) {
  const {data:{session}}=await db.auth.getSession();
  if(session?.user?.id!==owner)throw new Error("로그인 계정이 바뀌었어요. 다시 열어 주세요.");
  const {error}=await db.storage.from(bucket).remove([photo.path]);
  if(error)throw new Error("사진을 지우지 못했어요. 다시 시도해 주세요.");
  const {data:{session:current}}=await db.auth.getSession();
  if(current?.user?.id!==owner)throw new Error("로그인 계정이 바뀌었어요. 다시 열어 주세요.");
  await backgroundPhotos(db,"release",photo.id);
}

async function uploadPhoto(db:Db,file:File,owner:string,purpose:"exchange"|"background",signal?:AbortSignal):Promise<Photo> {
  const request=<T,>(action:string,id?:string)=>purpose==="background"?backgroundPhotos<T>(db,action,id):photos<T>(db,action,undefined,id);
  const body=await jpeg(file);
  signal?.throwIfAborted();
  const {data:{session}}=await db.auth.getSession();
  signal?.throwIfAborted();
  if(session?.user?.id!==owner) throw new Error("로그인 계정이 바뀌었어요. 사진을 다시 선택해 주세요.");
  const id=crypto.randomUUID();
  const item=await request<Photo>("reserve",id);
  try {
    signal?.throwIfAborted();
    const {data:{session:current}}=await db.auth.getSession();
    signal?.throwIfAborted();
    if(current?.user?.id!==owner)throw new Error("로그인 계정이 바뀌었어요. 사진을 다시 선택해 주세요.");
    const {error}=await db.storage.from(bucket).upload(item.path,body,{contentType:"image/jpeg",cacheControl:"0",upsert:false});
    if(error) throw error;
    return item;
  } catch (cause) {
    const {data:{session:current}}=await db.auth.getSession();
    if(current?.user?.id!==owner)throw cause;
    // A connection can drop after Storage accepted the file. Re-read before freeing the reservation.
    const listed=await request<Photo[]>("list");
    const uploaded=listed.find(p=>p.id===id);
    if(uploaded)return uploaded;
    await request("release",id);
    throw new Error("사진을 올리지 못했어요. 다시 시도해 주세요.",{cause});
  }
}

function PhotoLibrary({peer}:{peer?:string}) {
  const [items,setItems]=useState<Photo[]>([]),[loading,setLoading]=useState(true);
  const [error,setError]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
  const working=useRef(false),mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    let alive=true, sequence=0;
    const pull=async()=>{
      const request=++sequence;
      try {
        let deadline: ReturnType<typeof setTimeout>|undefined;
        try {
          const list=await Promise.race([window.OjjudaGetClient().then(db=>photos<Photo[]>(db,"list",peer)),new Promise<never>((_,reject)=>{deadline=setTimeout(()=>reject(new Error("photo_list_timeout")),8000);})]);
          if(alive && request===sequence){setItems(Array.isArray(list)?list:[]);setError("");}
        } finally {if(deadline!==undefined)clearTimeout(deadline);}
      } catch {
        if(alive && request===sequence){setItems([]);setError(peer?"사진 교환 상태를 확인해 주세요.":"사진 목록을 불러오지 못했어요.");}
      } finally {if(alive && request===sequence)setLoading(false);}
    };
    setLoading(true);setError("");void pull();
    const onVisibility=()=>{
      if(document.hidden && peer){sequence++;setItems([]);setLoading(true);}
      else if(!document.hidden)void pull();
    };
    document.addEventListener("visibilitychange",onVisibility);
    const stopPoll=peer?pollWhileVisible(()=>void pull(),12000):undefined;
    return ()=>{alive=false;stopPoll?.();document.removeEventListener("visibilitychange",onVisibility);};
  },[peer,revision]);
  async function change(work:(db:Db)=>Promise<string>) {
    if(working.current) return;
    working.current=true;setBusy(true);setNote("");
    try {
      const db=await window.OjjudaGetClient();
      const result=await work(db);
      if(mounted.current)setNote(result);
    } catch (err) {if(mounted.current)setNote(err instanceof Error?err.message:"다시 시도해 주세요.");}
    finally {working.current=false;if(mounted.current){setBusy(false);setRevision(v=>v+1);}}
  }
  const upload=async(files:File[])=>{
    if(!files.length)return;
    if(files.length+items.length>maxCount){setNote("사진은 10장까지예요. 남은 자리에 맞춰 골라 주세요.");return;}
    await change(async db=>{
      const {data:{session}}=await db.auth.getSession();
      if(!session?.user?.id)throw new Error("다시 로그인해 주세요.");
      for(const file of files){if(!mounted.current)break;await uploadExchangePhoto(db,file,session.user.id);}
      return "선택한 사진을 등록했어요.";
    });
  };
  const remove=(item:Photo)=>change(async db=>{
    const {error}=await db.storage.from(bucket).remove([item.path]);
    if(error) throw new Error("사진을 지우지 못했어요. 다시 시도해 주세요.");
    await photos(db,"release",undefined,item.id);
    return "사진을 삭제했어요.";
  });
  const pickerDisabled=loading||busy||items.length>=maxCount||!!error;
  const pickFiles=(event:ChangeEvent<HTMLInputElement>)=>{
    const files=Array.from(event.currentTarget.files??[]);event.currentTarget.value="";
    if(!pickerDisabled)void upload(files);
  };
  const slotCount=Math.min(maxCount,Math.max(6,Math.ceil(Math.min(items.length+1,maxCount)/3)*3));
  return <section className={"exchange-photos"+(!peer?" own-photos":"")} aria-label={peer?"교환한 사진":"내 교환 사진"}>
    {!peer&&
      <label className="photo-picker">사진 추가하기 <span>({items.length}/10)</span>
        <input type="file" accept="image/*" multiple disabled={pickerDisabled} onChange={pickFiles}/>
      </label>}
    {error?<p role="alert">{error} <button type="button" className="textbtn" onClick={()=>setRevision(v=>v+1)}>다시 시도</button></p>:
      peer&&!items.length?<p className="photo-empty" role="status">{loading?"사진 목록을 불러오는 중…":"상대가 등록한 사진이 없어요."}</p>:null}
    {(items.length>0||!peer)&&<ul className={!peer?"photo-slot-grid":undefined}>{items.map((photo,i)=><li key={photo.id}><PrivatePhoto photo={photo} number={i+1}/>
      {!peer&&<button type="button" className="photo-remove" disabled={busy} aria-label={(i+1)+"번 사진 삭제"} onClick={()=>void remove(photo)}>삭제</button>}</li>)}
      {!peer&&Array.from({length:Math.max(0,slotCount-items.length)},(_,index)=>index===0?
        <li key="add-photo" className="photo-slot-empty photo-slot-uploader"><label className="photo-slot-add" title="사진 추가하기">
          <span aria-hidden="true">+</span><input type="file" accept="image/*" multiple aria-label="빈칸에 사진 추가하기" disabled={pickerDisabled} onChange={pickFiles}/>
        </label></li>:<li key={"empty-"+index} className="photo-slot-empty" aria-hidden="true"/>)}</ul>}
    {!peer&&<p className="photo-sharing-note">내 사진은 대화에서 상대가 수락하면 볼 수 있어요.</p>}
    <p role="status">{busy?"사진을 정리하고 있어요.":loading&&!peer?"사진 목록을 불러오는 중…":note}</p>
  </section>;
}

export function MyExchangePhotos() { return <PhotoLibrary/>; }
export function SharedExchangePhotos({peer}:{peer:string}) { return <PhotoLibrary key={peer} peer={peer}/>; }
