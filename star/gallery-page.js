import {asset,el,fail,link,photo,sourceLink} from './reading-ui.js';
import {drawLocator,equatorialText,observerPlace,positionOf,savePlace} from './sky-location.js';

const galleryUrl='./stories.html?section=gallery';
const pageFor=id=>galleryUrl+'&photo='+encodeURIComponent(id);

function searchKey(text){
 return text.toLocaleLowerCase('ko').replace(/메시에|messier/g,'m').replace(/콜드웰|칼드웰|caldwell/g,'c').replace(/[^가-힣a-z0-9]/g,'');
}

function collection(root,items){
 const filters=el('div',undefined,'filters'),grid=el('div',undefined,'cards nasa-grid');
 const count=el('p','','meta');count.setAttribute('role','status');
 const search=el('label',undefined,'search'),input=el('input');
 input.type='search';input.placeholder='사진 이름이나 번호 검색';input.setAttribute('aria-label','사진 이름이나 천체 번호');
 search.append(input);
 const more=el('button','사진 더 보기','action gallery-more');more.type='button';
 const empty=el('p','찾는 사진이 없어요.','meta');
 const categories=['전체',...new Set(items.map(o=>o.category))];
 const saved=history.state?.gallery||{};
 let category=categories.includes(saved.category)?saved.category:'전체';
 let limit=Math.max(24,Number(saved.limit)||0);
 input.value=saved.query||'';
 const records=items.map(item=>({item,key:searchKey([item.title,item.catalogName||'',item.id,item.instrument,item.category].join(' '))}));
 const buttons=new Map();
 function render(reset){
  if(reset)limit=24;
  const key=searchKey(input.value),catalogNumber=/^[mc][0-9]+$/.test(key);
  const matches=records.filter(({item,key:keywords})=>{
   const found=catalogNumber?searchKey(item.id)===key||searchKey(item.catalogName||'')===key:keywords.includes(key);
   return found&&(category==='전체'||item.category===category);
  });
  for(const [name,btn] of buttons)btn.setAttribute('aria-pressed',String(name===category));
  grid.replaceChildren();
  for(const {item} of matches.slice(0,limit)){
   const tile=link('',pageFor(item.id),'tile'),im=el('img');
   im.alt='';im.loading='lazy';im.decoding='async';im.src=item.thumb;
   const copy=el('div',undefined,'copy');copy.append(el('small',item.id.startsWith('caldwell-')?item.category+' · C'+item.id.slice('caldwell-'.length):item.category),el('strong',item.title));
   tile.append(im,copy);grid.append(tile);
  }
  count.textContent=(key||category!=='전체'?'검색 결과 '+matches.length+'장 · 전체 ':'전체 ')+items.length+'장';
  empty.hidden=matches.length>0;more.hidden=matches.length<=limit;
  more.textContent='사진 더 보기 ('+Math.min(limit,matches.length)+'/'+matches.length+')';
  history.replaceState({...history.state,gallery:{category,query:input.value,limit}},'');
 }
 for(const name of categories){
  const btn=el('button',name);btn.type='button';btn.onclick=()=>{category=name;render(true);};
  filters.append(btn);buttons.set(name,btn);
 }
 filters.setAttribute('aria-label','사진 분류');filters.append(search);
 input.oninput=()=>render(true);
 more.onclick=()=>{const shown=grid.childElementCount;limit+=24;render(false);grid.children[shown]?.focus({preventScroll:true});};
 root.append(count,filters,grid,empty,more);render(false);
}

function detail(root,item,items,catalog,signal){
 document.title=item.title+' · NASA 사진첩 · 오쭈다 별보기';
 const back=link('사진 목록',galleryUrl,'back');
 const heading=el('h1',item.title);
 root.replaceChildren(back,heading,el('p',item.instrument+' · '+item.observed,'meta'));
 const layout=el('div',undefined,'article-grid'),figure=el('figure'),frame=el('div',undefined,'picture');
 const image=photo(item.image,item.title);image.width=item.width;image.height=item.height;
 const url='./?photo='+encodeURIComponent(item.id);
 const imageLink=link('',url,'action on-image'),imagePosition=el('strong'),mapText=el('span','지도에서 보기');
 imageLink.append(imagePosition,mapText);frame.append(image,imageLink);
 const caption=el('figcaption');caption.append(el('p',item.caption,'caption'),el('p',item.credit,'credit'),sourceLink('NASA 원본 사진',item.source));
 figure.append(frame,caption);
 const aside=el('section',undefined,'panel');aside.append(el('h2','지금 하늘에서'));
 const locRow=el('div',undefined,'locator'),canvas=el('canvas');canvas.setAttribute('role','img');
 const copy=el('div'),region=el('b'),bearing=el('span'),origin=el('small');copy.append(region,bearing,origin);locRow.append(canvas,copy);
 const equatorial=el('p',(item.coordNote?item.coordNote+' · ':item.coordType==='object'?'천체 중심 · ':'')+equatorialText(item.ra,item.dec),'coord');
 const buttons=el('div',undefined,'links'),gps=el('button','내 위치','action');
 const locStatus=el('small','','credit');locStatus.setAttribute('role','status');locStatus.hidden=true;
 buttons.append(link('지도에서 보기',url,'action primary'),gps);
 aside.append(locRow,equatorial,buttons,locStatus);
 if(item.coordSource&&item.coordSource!==item.source)aside.append(sourceLink('좌표 출처',item.coordSource));
 let site=observerPlace();
 const render=()=>{
  const p=positionOf(item,site,catalog);
  region.textContent=p.con+' · '+p.state;bearing.textContent=p.bearing;origin.textContent=p.site;
  imagePosition.textContent=p.bearing+(p.alt<0?' · 지평선 아래':'');
  imageLink.setAttribute('aria-label','지도에서 보기');
  drawLocator(canvas,p);
 };
 function getLocation(quiet){
  if(signal.aborted)return;
  if(!navigator.geolocation){if(!quiet){locStatus.hidden=false;locStatus.textContent='위치를 지원하지 않는 브라우저예요.';}return;}
  gps.disabled=true;
  navigator.geolocation.getCurrentPosition(result=>{
   if(signal.aborted)return;
   site={lat:result.coords.latitude,lon:result.coords.longitude,live:true};savePlace(site);
   gps.disabled=false;locStatus.hidden=true;render();
  },err=>{
   if(signal.aborted)return;
   gps.disabled=false;if(!quiet){locStatus.hidden=false;locStatus.textContent=err.code===1?'위치 권한을 켜면 내 하늘을 볼 수 있어요.':'현재 위치를 확인할 수 없어요.';}
  },{maximumAge:120000,timeout:10000});
 }
 gps.onclick=()=>getLocation(false);render();
 navigator.permissions?.query({name:'geolocation'}).then(p=>{if(p.state==='granted')getLocation(true);}).catch(()=>{});
 const timer=setInterval(()=>{if(!document.hidden)render();},20000);
 signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
 layout.append(figure,aside);root.append(layout);
 const row=el('nav',undefined,'nav-images');row.setAttribute('aria-label','사진 넘기기');
 const i=items.indexOf(item),prev=items[(i+items.length-1)%items.length],next=items[(i+1)%items.length];
 row.append(link('이전 사진',pageFor(prev.id)),link('다음 사진',pageFor(next.id)));root.append(row);
}

export async function renderGallery(root,params,signal){
 try{
  const items=await asset('nasa/gallery.json');
  if(signal.aborted)return;
  if(params.has('photo')){
   const item=items.find(it=>it.id===params.get('photo'));
   if(!item){fail('사진을 찾을 수 없어요',galleryUrl);return;}
   const catalog=await asset('catalog.json');
   if(!signal.aborted)detail(root,item,items,catalog,signal);
  }else collection(root,items);
 }catch{if(!signal.aborted)fail('사진첩을 불러오지 못했어요',galleryUrl);}
}
