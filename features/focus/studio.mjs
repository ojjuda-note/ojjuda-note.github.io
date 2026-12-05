import {looks,ratios,frame,develop,defaults,statistics,dimensions,surface} from './render.mjs?v=20261206-2';
import {readAlbum, savePhoto} from './album.mjs?v=20261206-2';
const $=id=>document.getElementById(id);
const canvas=$('preview'),stage=$('stage'),tabs=[...document.querySelectorAll('[role="tab"]')];
const examples=[
  ['바닷가의 오후','/assets/game-media/photo-16-preview-17d1fe7b8701.jpg'],
  ['밤거리','/assets/game-media/photo-05-preview-3b6c68bbd39d.jpg'],
  ['꽃이 있는 정원','/assets/game-media/photo-13-preview-b38e14cd844e.jpg']
];
const items=[],sliders=new Map();
let section='studio',albumFilter='all',albumReady;
let current,tab='styles',before,after,fit='cover',comparison=false,drawRequest=0,selection=0;
let repairBusy=false,maskPaths=[],brushSize=6,paintPoint=null,renderedExport=null,exportVersion=0;
const note=message=>{$('status').textContent=message;};
function makeItem(name,url,example=false){
  const settings=defaults();if(example)settings.look='film';
  return {name,url,example,image:null,stats:null,settings,undo:[],redo:[]};
}
function load(url){
  const image=new Image();image.src=url;
  return image.decode().then(()=>image);
}
function releaseExport(){
  exportVersion++;if(renderedExport)URL.revokeObjectURL(renderedExport.url);renderedExport=null;
}
function remember(){
  if(!current)return;current.undo.push({...current.settings});current.redo.length=0;
  if(current.undo.length>24)current.undo.shift();
}
function setEdits(change,keep=true){
  if(!current?.image||repairBusy)return;
  if(keep)remember();Object.assign(current.settings,change);releaseExport();update();
}
function history(back){
  if(!current||repairBusy)return;
  const src=back?current.undo:current.redo,dst=back?current.redo:current.undo;
  if(!src.length)return;dst.push({...current.settings});current.settings=src.pop();maskPaths=[];releaseExport();update();
}
function controls(){
  const s=current?.settings;
  $('undo').disabled=repairBusy||!current?.undo.length;$('redo').disabled=repairBusy||!current?.redo.length;
  $('save').disabled=!current?.image||repairBusy;$('open').disabled=repairBusy;
  if(!s)return;
  $('styleName').textContent=looks.find(l=>l[0]===s.look)[1];
  for(const b of $('presets').children)b.setAttribute('aria-pressed',String(b.dataset.id===s.look));
  for(const b of $('ratios').children)b.setAttribute('aria-pressed',String(+b.dataset.ratio===s.ratio));
  for(const [key,{input,output}] of sliders){
    const v=key==='brush'?brushSize:s[key];input.value=v;
    input.style.setProperty('--pct',100*(v-input.min)/(input.max-input.min)+'%');
    output.textContent=key==='strength'||key==='brush'?v+'%':key==='zoom'?(100+v)+'%':v;
  }
  $('refName').textContent=s.reference?.name||'';$('clearRef').hidden=!s.reference;
  $('repair').disabled=repairBusy||!maskPaths.length;$('unpaint').disabled=repairBusy||!maskPaths.length;
  $('compare').setAttribute('aria-pressed',String(comparison));$('compare').disabled=!current.image||tab==='erase';
  $('divider').hidden=!comparison||tab==='erase';$('fit').setAttribute('aria-pressed',String(fit==='contain'));
  $('fit').setAttribute('aria-label',fit==='contain'?'화면 채우기':'전체 사진 보기');$('fit').title=$('fit').getAttribute('aria-label');
  if(current.image){const [w,h]=dimensions(current.image);$('sizeInfo').textContent=w+' × '+h+' px';}
}
function update(){
  controls();cancelAnimationFrame(drawRequest);drawRequest=requestAnimationFrame(render);
}
function render(){
  if(!current?.image)return;
  try{
    const s=current.settings,paint=tab==='erase',base=s.repair||current.image;
    if(paint){before=frame(base,defaults(),1200);after=before;}
    else{before=frame(current.image,s,1100);const src=s.repair?frame(base,s,1100):before;after=develop(src,s,current.stats);}
    draw();
  }catch{note('미리보기를 만들 수 없어요. 사진을 다시 열어 주세요.');}
}
function geometry(image){
  const w=stage.clientWidth,h=stage.clientHeight;const [iw,ih]=dimensions(image);
  const cover=fit==='cover'&&tab!=='erase';const scale=(cover?Math.max:Math.min)(w/iw,h/ih);
  const dw=iw*scale,dh=ih*scale;
  return {w,h,dw,dh,x:(w-dw)*.5,y:(h-dh)*(cover && current.example ? .12 : .5)};
}
function draw(){
  if(!before||!after)return;
  const {w,h,dw,dh,x,y}=geometry(after);if(!w||!h)return;
  const dpr=Math.min(window.devicePixelRatio||1,2),cw=Math.round(w*dpr),ch=Math.round(h*dpr);
  if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
  const ctx=canvas.getContext('2d');ctx.setTransform(cw/w,0,0,ch/h,0,0);ctx.fillStyle='#0b0e0c';ctx.fillRect(0,0,w,h);ctx.imageSmoothingQuality='high';
  ctx.drawImage(after,x,y,dw,dh);
  if(comparison&&tab!=='erase'){const split=+$('wipe').value;ctx.save();ctx.beginPath();ctx.rect(0,0,w*split/100,h);ctx.clip();ctx.drawImage(before,x,y,dw,dh);ctx.restore();$('divider').style.setProperty('--wipe',split+'%');}
  if(tab==='erase'){ctx.save();ctx.beginPath();ctx.rect(x,y,dw,dh);ctx.clip();paintPaths(ctx,x,y,dw,dh,'rgba(211,244,140,.78)');ctx.restore();}
  canvas.hidden=false;$('poster').hidden=true;
}
function paintPaths(ctx,x,y,w,h,color){
  ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=color;ctx.fillStyle=color;
  for(const stroke of maskPaths){
    const [first,...rest]=stroke.points,thickness=stroke.width*Math.min(w,h)/100;
    if(!rest.length){ctx.beginPath();ctx.arc(x+first.x*w,y+first.y*h,thickness/2,0,2*Math.PI);ctx.fill();continue;}
    ctx.lineWidth=thickness;ctx.beginPath();ctx.moveTo(x+first.x*w,y+first.y*h);
    for(const p of rest)ctx.lineTo(x+p.x*w,y+p.y*h);ctx.stroke();
  }
}
function chooseTab(id,focus=false){
  if(repairBusy)return;tab=id;for(const b of tabs){
    const selected=b.getAttribute('aria-controls')===tab;b.setAttribute('aria-selected',String(selected));b.tabIndex=selected?0:-1;$(b.getAttribute('aria-controls')).hidden=!selected;
    if(selected&&focus)b.focus();
  }
  stage.classList.toggle('painting',tab==='erase');update();
}
tabs.forEach((b,i)=>{b.onclick=()=>chooseTab(b.getAttribute('aria-controls'));b.onkeydown=e=>{
  if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;e.preventDefault();
  const j=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
  chooseTab(tabs[j].getAttribute('aria-controls'),true);
};});
function library(){
  $('library').replaceChildren(...items.filter(item=>item.example||item===current||item.image).slice(-18).map(item=>{
    const btn=document.createElement('button'),img=document.createElement('img');btn.type='button';img.src=item.url;img.alt='';btn.append(img);
    btn.setAttribute('aria-label',(item.example?'예시 사진 · ':'')+item.name);btn.title=btn.getAttribute('aria-label');
    btn.setAttribute('aria-pressed',String(item===current));btn.disabled=repairBusy;btn.onclick=()=>select(item);return btn;
  }));
}
async function select(item){
  if(repairBusy)return;const token=++selection;
  try{
    const image=item.image||await load(item.url);if(token!==selection)return;
    item.image=image;item.stats??=statistics(image);current=item;maskPaths=[];fit=item.example?'cover':'contain';comparison=false;$('wipe').value=50;
    $('sourceTag').textContent=item.example?'예시 사진':'내 사진';$('photoTitle').textContent=item.name;
    $('repairInfo').textContent='처음 사용할 때 편집 모델을 기기에 내려받습니다.';note('');releaseExport();library();swatches();update();
  }catch{if(token===selection)note('사진을 열 수 없어요. JPEG 또는 PNG 사진을 선택하세요.');}
}
async function addFiles(files){
  if(repairBusy)return;const accepted=[...files].filter(f=>!f.type||f.type.startsWith('image/'));
  if(!accepted.length){note('이미지 파일을 선택하세요.');return;}
  const token=++selection,opened=[];let rejected=0;
  for(const f of accepted.slice(0,12)){
    const url=URL.createObjectURL(f);
    try{const img=await load(url);const item=makeItem(f.name,url);item.image=img;
      item.record={id:crypto.randomUUID(),time:Date.now(),name:f.name,kind:'original',blob:f,favorite:false};
      opened.push(item);}
    catch{URL.revokeObjectURL(url);rejected++;}
  }
  if(token!==selection){opened.forEach(p=>URL.revokeObjectURL(p.url));return;}
  if(!opened.length){note('사진을 열 수 없어요. JPEG 또는 PNG 사진을 선택하세요.');return;}
  items.push(...opened);openSection('studio');await select(opened[0]);
  try{await Promise.all(opened.map(item=>savePhoto(item.record)));}
  catch{note('이 브라우저는 사진을 계속 보관할 수 없어요. 닫기 전에 편집본을 내려받으세요.');}
  if(rejected||accepted.length>12)note(opened.length+'장을 열었어요. 한 번에 최대 12장을 열 수 있습니다.');
}
function swatches(){
  const original=frame(current.image,{...defaults(),ratio:2,y:14},100);
  for(const b of $('presets').children){
    const c=develop(original,{...defaults(),look:b.dataset.id,strength:100},current.stats);
    b.firstChild.replaceChildren(c);
  }
}
for(const [id,name] of looks){
  const b=document.createElement('button'),swatch=document.createElement('span');b.className='preset';swatch.className='swatch';b.dataset.id=id;
  b.append(swatch,document.createTextNode(name));b.onclick=()=>{if(current?.settings.look!==id)setEdits({look:id});};$('presets').append(b);
}
for(const [i,[name,ratio]] of ratios.entries()){
  const b=document.createElement('button'),value=document.createElement('b');value.textContent=ratio;b.dataset.ratio=i;b.append(value,document.createTextNode(name));
  b.onclick=()=>{if(current?.settings.ratio!==i){fit='contain';setEdits({ratio:i,x:50,y:50});}};$('ratios').append(b);
}
function slider(parent,key,name,min,max){
  const label=document.createElement('label'),line=document.createElement('span'),out=document.createElement('output'),input=document.createElement('input');
  label.className='slider';input.type='range';input.min=min;input.max=max;input.setAttribute('aria-label',name);line.append(name,out);label.append(line,input);$(parent).append(label);
  let start=null;
  input.oninput=()=>{if(!current||repairBusy)return;if(key==='brush'){brushSize=+input.value;controls();return;}
    if(start===null){start=current.settings[key];remember();}setEdits({[key]:+input.value},false);};
  input.onchange=input.onblur=()=>{start=null;};sliders.set(key,{input,output:out});
}
slider('intensity','strength','효과 강도',0,100);
for(const [key,title] of [['exposure','밝기'],['contrast','대비'],['saturation','채도'],['warmth','색온도']])slider('adjustments',key,title,-70,70);
slider('framing','zoom','확대',0,100);slider('framing','x','가로 위치',0,100);slider('framing','y','세로 위치',0,100);
slider('brushSettings','brush','붓 크기',1,22);
$('resetAdjust').onclick=()=>setEdits({exposure:0,contrast:0,saturation:0,warmth:0});
$('undo').onclick=()=>history(true);$('redo').onclick=()=>history(false);$('open').onclick=()=>$('files').click();
$('files').onchange=async()=>{const files=[...$('files').files];$('files').value='';await addFiles(files);};
$('reference').onclick=()=>$('refFile').click();$('clearRef').onclick=()=>setEdits({reference:null});
$('refFile').onchange=async()=>{
  const file=$('refFile').files[0],target=current;$('refFile').value='';if(!file||!target)return;const url=URL.createObjectURL(file);
  try{const ref=await load(url);if(target===current)setEdits({reference:{name:file.name,stats:statistics(ref)}});}
  catch{note('참고 사진을 열 수 없어요.');}finally{URL.revokeObjectURL(url);}
};
$('compare').onclick=()=>{comparison=!comparison;controls();draw();};
$('fit').onclick=()=>{if(tab==='erase')return;fit=fit==='cover'?'contain':'cover';controls();draw();};$('wipe').oninput=draw;
for(const event of ['dragover','drop','dragleave'])stage.addEventListener(event,e=>{
  e.preventDefault();stage.classList.toggle('dragging',event==='dragover');if(event==='drop')addFiles(e.dataTransfer.files);
});
new ResizeObserver(draw).observe(stage);
function point(e){
  if(!after)return null;const {x,y,dw,dh}=geometry(after),rect=stage.getBoundingClientRect();return {x:(e.clientX-rect.left-x)/dw,y:(e.clientY-rect.top-y)/dh};
}
canvas.onpointerdown=e=>{
  if(tab!=='erase'||repairBusy||e.button!==0)return;const p=point(e);if(!p||p.x<0||p.x>1||p.y<0||p.y>1)return;
  canvas.setPointerCapture(e.pointerId);paintPoint={width:brushSize,points:[p]};maskPaths.push(paintPoint);controls();draw();
};
canvas.onpointermove=e=>{if(!paintPoint)return;const p=point(e);if(p){paintPoint.points.push({x:Math.min(1,Math.max(0,p.x)),y:Math.min(1,Math.max(0,p.y))});draw();}};
canvas.onpointerup=canvas.onpointercancel=()=>{paintPoint=null;};
$('unpaint').onclick=()=>{if(!repairBusy){maskPaths.pop();controls();draw();}};
function runWorker(rgba,mask){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./repair-worker.mjs?v=20261206-2',import.meta.url),{type:'module'});
    const timer=setTimeout(()=>finish(null,new Error('timeout')),120000);
    function finish(pixels,err){clearTimeout(timer);worker.terminate();if(err)reject(err);else resolve(pixels);}
    worker.onerror=()=>finish(null,new Error('worker'));
    worker.onmessage=({data})=>{
      if(data.phase){$('repairInfo').textContent=data.phase==='model'?'기기 내 AI를 준비하고 있어요…':'선택한 곳의 배경을 복원하고 있어요…';return;}
      if(data.error)finish(null,new Error(data.error));else finish(data.pixels);
    };
    worker.postMessage({pixels:rgba.buffer,mask:mask.buffer},[rgba.buffer,mask.buffer]);
  });
}
$('repair').onclick=async()=>{
  if(repairBusy||!maskPaths.length||!current)return;repairBusy=true;controls();library();const item=current;
  try{
    const source=item.settings.repair||item.image,base=frame(source,defaults(),3072);
    const mask=surface(base.width,base.height);paintPaths(mask.getContext('2d'),0,0,mask.width,mask.height,'white');
    let l=1,t=1,r=0,b=0;
    for(const s of maskPaths){const radius=s.width*Math.min(base.width,base.height)/200;
      for(const p of s.points){l=Math.min(l,p.x-radius/base.width);r=Math.max(r,p.x+radius/base.width);t=Math.min(t,p.y-radius/base.height);b=Math.max(b,p.y+radius/base.height);}}
    const side=Math.max(160,(r-l)*base.width*2.4,(b-t)*base.height*2.4),size=Math.min(side,Math.max(base.width,base.height));
    const w=Math.min(size,base.width),h=Math.min(size,base.height),x=Math.max(0,Math.min(base.width-w,(l+r)*base.width/2-w/2)),y=Math.max(0,Math.min(base.height-h,(t+b)*base.height/2-h/2));
    const raw=surface(512,512),m=surface(512,512),ctx=raw.getContext('2d',{willReadFrequently:true}),mc=m.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(base,x,y,w,h,0,0,512,512);mc.drawImage(mask,x,y,w,h,0,0,512,512);
    const pixels=ctx.getImageData(0,0,512,512).data,ink=mc.getImageData(0,0,512,512).data,holes=new Uint8Array(512*512);let count=0;
    for(let i=0;i<holes.length;i++){holes[i]=ink[i*4+3]>10?0:255;if(!holes[i])count++;}
    if(count<2||count>holes.length*.8)throw new Error('area');
    const output=await runWorker(pixels,holes);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(output),512,512),0,0);
    const overlay=surface(base.width,base.height),oc=overlay.getContext('2d');
    oc.drawImage(raw,x,y,w,h);oc.globalCompositeOperation='destination-in';oc.drawImage(mask,0,0);base.getContext('2d').drawImage(overlay,0,0);
    repairBusy=false;maskPaths=[];setEdits({repair:base});$('repairInfo').textContent='복원했어요. 되돌리기로 이전 사진을 볼 수 있어요.';
  }catch(err){$('repairInfo').textContent=err.message==='area'?'주변 배경이 보이도록 선택 범위를 줄여 주세요.':'AI를 실행할 수 없어요. 연결을 확인한 뒤 다시 시도하거나 포커스 앱에서 열어 주세요.';}
  finally{repairBusy=false;controls();library();update();}
};
async function prepareExport(){
  if(!current?.image||repairBusy)return;releaseExport();const token=exportVersion,item=current,s={...item.settings},dialog=$('export');
  $('exportStatus').textContent='사본 만드는 중…';$('download').disabled=true;$('share').hidden=true;$('exportImage').removeAttribute('src');$('exportInfo').textContent='';
  dialog.showModal();await new Promise(r=>setTimeout(r,25));
  try{
    const raw=frame(s.repair||item.image,s,3072),result=develop(raw,s,item.stats);
    const blob=await new Promise(resolve=>result.toBlob(resolve,'image/jpeg',.96));if(!blob)throw Error();if(token!==exportVersion||!dialog.open)return;
    const name=(item.name.replace(/\.[^.]+$/,'')||'Focus')+'-Focus.jpg',url=URL.createObjectURL(blob);renderedExport={url,blob,name,id:crypto.randomUUID()};
    $('exportImage').src=url;$('exportInfo').textContent=result.width+' × '+result.height+' px · JPEG';$('exportStatus').textContent='';$('download').disabled=false;
    const file=new File([blob],name,{type:blob.type});$('share').hidden=!(navigator.share&&navigator.canShare?.({files:[file]}));
  }catch{$('exportStatus').textContent='저장할 수 없어요. 사진을 다시 열어 주세요.';}
}
$('save').onclick=prepareExport;$('closeExport').onclick=()=>$('export').close();$('export').onclose=releaseExport;
$('download').onclick=()=>{if(!renderedExport)return;const a=document.createElement('a');a.href=renderedExport.url;a.download=renderedExport.name;document.body.append(a);a.click();a.remove();$('exportStatus').textContent='사진 다운로드를 시작했어요.';keepExport(renderedExport);};
$('share').onclick=async()=>{if(!renderedExport)return;try{const {blob,name}=renderedExport;const item=renderedExport;await navigator.share({files:[new File([blob],name,{type:blob.type})]});if(item)await keepExport(item);}catch(err){if(err.name!=='AbortError')$('exportStatus').textContent='공유할 수 없어요. 사진 저장을 이용해 주세요.';}};
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!['INPUT','TEXTAREA'].includes(e.target.tagName)&&!$('export').open){e.preventDefault();history(!e.shiftKey);}});
items.push(...examples.map(([name,url])=>makeItem(name,url,true)));library();select(items[0]);

const albumGrid=$('albumGrid');
function openSection(name){
  if(repairBusy)return;
  section=name;note('');$('studioView').hidden=name!=='studio';$('albumView').hidden=name==='studio';
  for(const button of $('sections').querySelectorAll('[data-section]')){
    if(button.dataset.section===name)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  }
  if(name!=='studio'){
    albumFilter='all';$('albumTitle').textContent=name==='gallery'?'갤러리':'내 작업';
    $('importGallery').hidden=name==='works';renderAlbum();albumReady?.then(()=>{if(section===name)renderAlbum();});
  }else{update();}
  window.scrollTo(0,0);
}
async function keepExport(file){
  if(!file||items.some(item=>item.record?.id===file.id))return;
  const record={id:file.id,time:Date.now(),kind:'edit',name:file.name,blob:file.blob,favorite:false};
  const item=makeItem(record.name,URL.createObjectURL(record.blob));item.record=record;items.push(item);
  try{await savePhoto(record);}catch{$('exportStatus').textContent='내 작업을 계속 보관할 수 없어요. 내려받은 사진을 확인하세요.';}
  if(section!=='studio')renderAlbum();
}
function renderAlbum(){
  albumGrid.replaceChildren();
  const edits=section==='works', records=items.filter(item=>item.record&&(item.record.kind==='edit')===edits&&
    (albumFilter!=='favorites'||item.record.favorite)).sort((a,b)=>b.record.time-a.record.time);
  for(const filter of $('albumFilters').children)filter.setAttribute('aria-pressed',String(filter.dataset.filter===albumFilter));
  if(!records.length){
    const empty=document.createElement('div');empty.className='emptyAlbum';
    const title=document.createElement('h2'),hint=document.createElement('p');
    title.textContent=albumFilter==='favorites'?'즐겨찾는 사진이 없어요':edits?'저장한 편집본이 없어요':'아직 사진이 없어요';
    hint.textContent=albumFilter==='favorites'?'사진의 별을 누르면 여기서 모아볼 수 있어요.':edits?'편집 화면에서 저장한 사진을 여기서 다시 열 수 있어요.':'사진을 불러오거나 촬영하면 여기에 모여요.';
    empty.append(title,hint);albumGrid.append(empty);return;
  }
  let previousDate='';
  for(const item of records){
    const date=new Date(item.record.time).toLocaleDateString('ko-KR',{year:'numeric',month:'long',day:'numeric'});
    if(date!==previousDate){const heading=document.createElement('h2');heading.textContent=date;albumGrid.append(heading);previousDate=date;}
    const card=document.createElement('div'),open=document.createElement('button'),img=document.createElement('img'),
      favorite=document.createElement('button'),caption=document.createElement('span');
    card.className='albumPhoto';img.src=item.url;img.alt='';img.loading='lazy';caption.textContent=item.name;
    open.append(img,caption);open.onclick=()=>{openSection('studio');select(item);};
    favorite.className='star';favorite.setAttribute('aria-label',item.name+' 즐겨찾기');favorite.setAttribute('aria-pressed',String(item.record.favorite));
    favorite.textContent=item.record.favorite?'★':'☆';favorite.onclick=async()=>{
      item.record.favorite=!item.record.favorite;renderAlbum();
      try{await savePhoto(item.record);}catch{note('이 브라우저에서는 즐겨찾기 변경을 계속 보관할 수 없어요.');}
    };
    card.append(open,favorite);albumGrid.append(card);
  }
}
$('sections').querySelectorAll('[data-section]').forEach(button=>button.onclick=()=>openSection(button.dataset.section));
$('capture').onclick=()=>{if(!repairBusy)$('captureFile').click();};
$('captureFile').onchange=async()=>{const files=[...$('captureFile').files];$('captureFile').value='';if(files.length)await addFiles(files);};
$('importGallery').onclick=()=>$('files').click();
$('albumFilters').onclick=event=>{const filter=event.target.closest('[data-filter]');if(filter){albumFilter=filter.dataset.filter;renderAlbum();}};
albumReady=readAlbum().then(records=>{
  for(const record of records){if(items.some(item=>item.record?.id===record.id))continue;
    const item=makeItem(record.name,URL.createObjectURL(record.blob));item.record=record;items.push(item);
  }
}).catch(()=>{});
