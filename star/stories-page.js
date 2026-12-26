import {asset,el,fail,link,sourceLink} from './reading-ui.js';
import {equatorialText,observerPlace,positionOf,bindSkyLocation} from './sky-location.js?v=20261226-evening3';
import {readStar,starLink} from './star-entry.js?v=20261226-evening3';
import {starId} from './deep-sky.js';
import {surveyUrls} from './photos.js?v=20261226-evening3';
import {stories} from './stories.js';

const conLink=id=>'./stories.html?con='+encodeURIComponent(id);
const starIndex='./stories.html?type=stars';
const byName=(a,b)=>a.name.localeCompare(b.name,'ko');
const sections=(parent,title,lines)=>{
 const section=el('section');section.append(el('h2',title));
 for(const line of lines.filter(Boolean))section.append(el('p',line));
 parent.append(section);
};
const readKey='ojjuda:star:read';
function readFigures(figures){
 try{
  const ids=JSON.parse(localStorage.getItem(readKey));
  return new Set(Array.isArray(ids)?ids.filter(id=>figures.has(id)):[]);
 }catch{return new Set();}
}
function constellationThumb(row){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=150;canvas.className='constellation-thumb';canvas.setAttribute('aria-hidden','true');
 const ctx=canvas.getContext('2d');if(!ctx)return canvas;
 const lines=(row.lines||[]).filter(line=>Array.isArray(line)&&line.length>1);
 const rad=Math.PI/180,scale=Math.max(.10,Math.cos(row.dec*rad));
 const pos=([ra,dec])=>[(((ra-row.ra+540)%360)-180)*scale,dec-row.dec];
 const points=lines.flat().map(pos);
 ctx.fillStyle='#1a2637';ctx.fillRect(0,0,320,150);
 if(!points.length)return canvas;
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const k=Math.min(272/Math.max(1,maxX-minX),114/Math.max(1,maxY-minY)),centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
 const pixel=p=>[160+(p[0]-centerX)*k,75-(p[1]-centerY)*k];
 ctx.strokeStyle='#a6b8d2';ctx.lineWidth=1.4;ctx.lineJoin='round';
 for(const line of lines){ctx.beginPath();line.map(pos).map(pixel).forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();}
 ctx.fillStyle='#f9e9c7';for(const p of points){const [x,y]=pixel(p);ctx.beginPath();ctx.arc(x,y,2.8,0,2*Math.PI);ctx.fill();}
 return canvas;
}
function index(root,params,figures,catalog,photos,extras){
 const starMode=params.get('type')==='stars',all=Array.from(figures.values());
 const filters=el('div',undefined,'filters'),grid=el('div',undefined,'cards');
 for(const [label,href,active] of [['별자리','./stories.html',!starMode],['별',starIndex,starMode]]){
  const a=link(label,href);a.setAttribute('aria-current',String(active));filters.append(a);
 }
 const search=el('label',undefined,'search'),input=el('input');input.type='search';input.placeholder=starMode?'별 이름 또는 HIP 번호':'별자리 이름';
 search.append(el('span',input.placeholder,'sr'),input);filters.append(search);
 const more=el('button','더 보기','chip more'),status=el('p','','meta');status.setAttribute('role','status');
 root.append(filters,status,grid,more);
 const popular=['Ori','UMa','Cas','Cyg','Lyr','Sco','And','Aur','Tau','Leo','Aql','Sgr'];
 all.sort((a,b)=>(popular.includes(a.id)?popular.indexOf(a.id):99)-(popular.includes(b.id)?popular.indexOf(b.id):99)||byName(a,b));
 const read=readFigures(figures);
 if(!starMode&&all.length){
  const day=Math.floor((Date.now()+32400000)/86400000);
  const rotated=all.slice(day%all.length).concat(all.slice(0,day%all.length));
  const pick=rotated.find(f=>!read.has(f.id))||rotated[0];
  const daily=link((read.size===all.length?'다시 읽기':'오늘의 별자리 이야기')+' · '+pick.name,conLink(pick.id));
  daily.style.cssText='display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:14px 16px;margin:12px 0;border-radius:14px;background:#203451;color:#fff';
  daily.append(el('small','이 기기에서 읽은 이야기 '+read.size+' / '+all.length));
  status.before(daily);
 }
 const starRows=starMode?catalog.stars.map((row,i)=>{
  const [,,mag,,hip,name,con]=row;
  return {hip,name:name||starId(hip),named:Boolean(name),con,mag,order:i,article:extras[hip]};
 }).sort((a,b)=>Number(Boolean(b.article))-Number(Boolean(a.article))||a.order-b.order):[];
 let limit=24,matches=[];
 function appendPage(){
  const start=grid.children.length;
  for(const row of matches.slice(start,limit)){
   const a=link('',starMode?starLink(row,'./stories.html'):conLink(row.id),'tile'+(starMode?' star-tile':''));
   if(!starMode)a.append(constellationThumb(row));
   const copy=el('div',undefined,'copy');
   copy.append(el('small',starMode?(figures.get(row.con)?.name||starId(row.hip)):row.latin),el('strong',row.name));
   if(!starMode&&read.has(row.id))copy.append(el('small','✓ 읽음'));
   a.append(copy);grid.append(a);
  }
  more.hidden=grid.children.length>=matches.length;
 }
 function apply(){
  const q=input.value.trim().toLocaleLowerCase().replace(/\s+/g,'');
  matches=(starMode?starRows:all).filter(row=>{
   if(!q)return !starMode||row.named||row.article;
   return [row.name,row.latin,row.id,row.article?.latin,row.article?.history,starMode?starId(row.hip):''].some(s=>s&&s.toLocaleLowerCase().replace(/\s+/g,'').includes(q));
  });
  status.textContent=matches.length?'':'검색 결과가 없어요.';
  grid.replaceChildren();limit=24;appendPage();
 }
 input.oninput=apply;more.onclick=()=>{limit+=24;appendPage();};apply();
}
function articleLayout(root,name,subtitle,back,label){
 document.title=name+' · 별 이야기 · 오쭈다 별밤';
 root.replaceChildren(link(label,back,'back'),el('h1',name),el('p',subtitle,'meta'));
 const layout=el('div',undefined,'article-grid'),body=el('article',undefined,'reading'),aside=el('aside',undefined,'panel');
 layout.append(body,aside);root.append(layout);return {body,aside};
}
function facts(aside,pairs,url){
 aside.append(el('h2','별지도에서 찾기'));
 const dl=el('dl',undefined,'record-meta');
 for(const [k,v] of pairs){if(v){dl.append(el('dt',k),el('dd',v));}}
 aside.append(dl,link('지도에서 보기',url,'action primary'));
}
function observation(body,sample,mapUrl,catalog,signal){
 const fig=el('figure'),frame=el('div',undefined,'picture hero-story');
 const image=new Image();image.alt=sample.name+' 주변의 관측 사진';frame.append(image,link('사진 위치 보기',mapUrl,'action on-image'));
 const caption=el('figcaption',sample.name+' 주변 · DSS2 관측 사진','credit');
 const direction=el('div');caption.append(direction);
 const change=site=>{
  const p=positionOf(sample,site,catalog);
  direction.textContent=p.site+' · '+p.con+' · '+p.bearing+' · '+p.state;
 };
 change(observerPlace());
 bindSkyLocation({signal,change,article:true});
 fig.append(frame,caption);body.append(fig);
 const options=[sample.file,...surveyUrls(sample,sample.fov).map(o=>o.url)].filter(Boolean);
 let i=0;image.onerror=()=>{if(++i<options.length)image.src=options[i];else fig.hidden=true;};image.src=options[0];
}
function conArticle(root,f,extra,catalog,photos,starExtra,signal){
 const {body,aside}=articleLayout(root,f.name,f.latin+' · '+f.id,'./stories.html','별자리 목록');
 const sample=photos[f.id];if(sample)observation(body,sample,'./?field='+encodeURIComponent(f.id),catalog,signal);
 const text=el('div',undefined,'reading body-copy');body.append(text);
 sections(text,'이름에 담긴 이야기',[stories[f.id],extra.history]);
 sections(text,'하늘에서 찾기',[extra.observe]);
 const members=catalog.stars.filter(s=>s[6]===f.id&&s[5]).sort((a,b)=>Number(Boolean(starExtra[b[4]]))-Number(Boolean(starExtra[a[4]]))||a[2]-b[2]).slice(0,5);
 if(members.length){
  const group=el('section'),related=el('div',undefined,'related');group.append(el('h2','이 별자리의 별'),related);
  for(const s of members)related.append(link(s[5],starLink({hip:s[4]},'./stories.html'),'chip'));
  text.append(group);
 }
 body.append(sourceLink('자료 · Constellation Guide',extra.source));
 facts(aside,[['국제 약자',f.id],['자리의 기준점',equatorialText(f.ra,f.dec)],['관측 사진',sample?.name]],'./?con='+encodeURIComponent(f.id));
}
function starArticle(root,star,f,extra,photos,catalog,signal){
 const {body,aside}=articleLayout(root,star.name,(extra?.latin?extra.latin+' · ':'')+starId(star.hip),starIndex,'별 목록');
 const sample=photos[star.con];
 const matches=sample&&Math.abs(((star.ra-sample.ra+540)%360)-180)<.002&&Math.abs(star.dec-sample.dec)<.002;
 observation(body,matches?sample:{name:star.name,ra:star.ra,dec:star.dec,fov:.65},starLink(star,'./'),catalog,signal);
 const text=el('div',undefined,'reading body-copy');body.append(text);
 const distance=star.ly>0?'약 '+star.ly.toLocaleString('ko-KR')+'광년':'';
 if(extra){
  sections(text,'별의 이야기',[extra.history]);sections(text,'하늘에서 찾기',[extra.observe]);
 }else{
  sections(text,'관측 기록',[(f?f.name+' 방향에서 찾을 수 있는 별이에요. ':'')+(star.hip>=0x80000000?'티코 별 목록':'히파르코스 별 목록')+'에 기록된 겉보기 밝기는 '+star.mag.toFixed(2)+'등급이에요. 등급 숫자가 작을수록 우리 눈에 더 밝게 보여요.',
   distance?'지구와의 거리는 '+distance+'이에요. 지금 우리에게 닿는 빛은 약 '+star.ly.toLocaleString('ko-KR')+'년 전에 이 별을 떠났어요.':'']);
  sections(text,'하늘에서 찾기',[star.mag>6?'맨눈으로 찾기 어려운 밝기예요. 지도에서 별을 가운데 놓고 확대하면 주변 별과의 배열을 대조할 수 있어요.':'지도에서 위치와 방향을 먼저 맞춘 뒤, 주변 별과 만드는 모양을 관측 사진과 비교해 보세요.']);
 }
 if(f){const group=el('section');group.append(el('h2','별자리 이야기'),link(f.name,conLink(f.id),'original'));text.append(group);}
 const sources=el('div',undefined,'source-list');
 if(extra)sources.append(sourceLink('이야기 자료',extra.source));
 sources.append(sourceLink('천체 목록','https://simbad.cds.unistra.fr/simbad/sim-id?Ident='+encodeURIComponent(starId(star.hip))));body.append(sources);
 facts(aside,[['별자리',f?.name],['겉보기 밝기',star.mag.toFixed(2)+'등급'],['거리',distance],['하늘 좌표',equatorialText(star.ra,star.dec)]],starLink(star,'./'));
}
export async function renderStories(root,params,signal){
 try{
  const [catalog,photos,stellar]=await Promise.all([asset('catalog.json'),asset('photos/index.json'),asset('star-extra.json')]);
  if(signal.aborted)return;
  const figures=new Map();
  for(const [id,name,latin,ra,dec,lines] of catalog.figures)if(!figures.has(id))figures.set(id,{id,name,latin,ra,dec,lines});
  if(params.has('con')){
   const f=figures.get(params.get('con')),extra=await asset('constellation-extra.json');
   if(signal.aborted)return;
   if(f&&extra[f.id]){
    conArticle(root,f,extra[f.id],catalog,photos,stellar,signal);
    const read=readFigures(figures);read.add(f.id);
    try{localStorage.setItem(readKey,JSON.stringify([...read]));}catch{}
   }else fail('별자리를 찾을 수 없어요','./stories.html');
  }else if(params.has('star')){
   const star=await readStar(params,catalog);
   if(signal.aborted)return;
   if(star)starArticle(root,star,figures.get(star.con),stellar[star.hip],photos,catalog,signal);else fail('별을 찾을 수 없어요',starIndex);
  }else index(root,params,figures,catalog,photos,stellar);
 }catch{if(!signal.aborted)fail('별 이야기를 불러오지 못했어요','./stories.html');}
}
