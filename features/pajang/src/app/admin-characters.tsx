import {useState} from "react";
import {createRoot} from "react-dom/client";
import {characterName, CharacterPortrait, Figure, highDensityScreen, hiddenCharacterId, roster, searchById, type ProfileAvatar} from "./profile-character";
import {characterPhoto} from "../lib/character-photos";
import {characterSearchTerms, matchesCharacter} from "./profile-character-search.mjs";
import {CharacterViewer} from "./character-viewer";

const collectionLabels={female:"여성",male:"남성",hidden:"성별 비공개"} as const;
type Collection=keyof typeof collectionLabels;
type Entry={id:number;name:string;collection:Collection;slot:number};
type Form=ProfileAvatar["form"];
const forms:Record<Form,string>={mini:"대두형",full:"전신형"};
const hiddenEntry:Entry={id:hiddenCharacterId,name:characterName(hiddenCharacterId),collection:"hidden",slot:-1};
const hiddenSearch={name:hiddenEntry.name.replaceAll(" ",""),tags:new Set(characterSearchTerms("성별 비공개 숨김 나무 분장 모자 선글라스 마스크"))};
const catalog:Entry[]=[...roster].sort((a,b)=>b.slot-a.slot);
catalog.push(hiddenEntry);
const pageSize=12;

function Gallery(){
  const [collection,setCollection]=useState<Collection|"all">("all");
  const [query,setQuery]=useState(""),[page,setPage]=useState(0);
  const [preview,setPreview]=useState<{index:number;form:Form}|null>(null);
  const terms=characterSearchTerms(query);
  const results=catalog.filter(entry=>{
    if(collection!=="all"&&entry.collection!==collection)return false;
    if(query.trim()===String(entry.id))return true;
    return matchesCharacter(entry.id===hiddenCharacterId?hiddenSearch:searchById.get(entry.id),terms);
  });
  const pages=Math.ceil(results.length/pageSize);
  const current=preview&&results[preview.index];
  function browse(delta:number){
    setPreview(view=>view&&({...view,index:(view.index+delta+results.length)%results.length}));
  }
  return <section className="pj-admin-gallery" aria-label="캐릭터 도감">
    <header className="pj-admin-heading">
      <h2>캐릭터 도감</h2><span className="pj-admin-count" aria-live="polite">{results.length}종</span>
    </header>
    <div className="pj-admin-filters">
      <select aria-label="캐릭터 분류" value={collection} onChange={e=>{
        setCollection(e.target.value as Collection|"all");setPage(0);
      }}>
        <option value="all">전체</option>
        {Object.entries(collectionLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
      <input type="search" aria-label="캐릭터 검색" placeholder="이름·색상·의상 검색" value={query}
        onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
    </div>
    {pages>1&&<nav className="pj-admin-pages" aria-label="도감 페이지">
      <button type="button" aria-label="이전 페이지" onClick={()=>setPage((page+pages-1)%pages)}>‹</button>
      <span>{page+1} / {pages}</span>
      <button type="button" aria-label="다음 페이지" onClick={()=>setPage((page+1)%pages)}>›</button>
    </nav>}
    <div className="pj-admin-grid">{results.slice(page*pageSize,(page+1)*pageSize).map((entry,offset)=>
      <article key={entry.id} data-character-id={entry.id} data-collection={entry.collection}>
        <h3>{entry.name}</h3><p className="pj-admin-meta">{collectionLabels[entry.collection]} · #{entry.id}</p>
        <div className="pj-admin-pair pj-avatar-pair pj-avatar-photo-card">
          <button type="button" className="pj-avatar-photo-open" aria-haspopup="dialog"
            aria-label={collectionLabels[entry.collection]+" "+entry.name+" "+forms.full}
            onClick={()=>setPreview({index:page*pageSize+offset,form:"full"})}>
            <Figure id={entry.id} form="full" high={highDensityScreen()}/>
            {characterPhoto(entry.id)&&<span className="pj-avatar-ai-badge">AI 사진</span>}
          </button>
          <button type="button" className="pj-avatar-mini-inset" aria-haspopup="dialog"
            aria-label={collectionLabels[entry.collection]+" "+entry.name+" "+forms.mini}
            onClick={()=>setPreview({index:page*pageSize+offset,form:"mini"})}>
            <CharacterPortrait id={entry.id} large/>
          </button>
        </div>
      </article>)}</div>
    {!results.length&&<p className="pj-admin-empty">검색 결과가 없어요.</p>}
    {preview&&current&&<CharacterViewer name={collectionLabels[current.collection]+" · "+current.name}
      form={preview.form} photo={preview.form==="full"&&Boolean(characterPhoto(current.id))}
      onForm={form=>setPreview({...preview,form})} onClose={()=>setPreview(null)}
      previous={results.length>1?()=>browse(-1):undefined} next={results.length>1?()=>browse(1):undefined}>
      <Figure id={current.id} form={preview.form} trim detail/>
    </CharacterViewer>}
  </section>;
}

export function mountCharacterGallery(container:HTMLElement){
  const host=document.createElement("div");
  const shadow=host.attachShadow({mode:"open"});
  // The member stylesheet supplies the real sprite and zoom geometry inside this panel only.
  for(const href of ["/features/pajang/letterroom.css?v=20261209-charphoto7","/admin/pajang-characters.css?v=20261209-charphoto1"]){
    const link=document.createElement("link");
    link.rel="stylesheet";link.href=href;shadow.append(link);
  }
  const panel=document.createElement("div");
  shadow.append(panel);container.append(host);
  const root=createRoot(panel);
  root.render(<Gallery/>);
  return ()=>{root.unmount();host.remove();};
}
