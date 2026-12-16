import {el,sourceLink} from './reading-ui.js';

const stories=[
 ['UFO와 UAP','하늘을 가로지른 빛, 왜 정체를 모를까?',
  '밤하늘을 가로지른 빛 한 점을 영상으로 찍었어요. 화면에는 방향이 남지만 물체까지의 거리는 알기 어렵죠. 가까운 작은 물체와 멀리 있는 큰 물체가 같은 크기로 찍힐 수도 있어요.',
  'UFO는 정체를 모르는 비행 물체를 뜻해요. NASA가 쓰는 UAP는 아직 확인되지 않은 현상을 더 폭넓게 가리켜요. NASA는 지금까지 UAP가 외계에서 왔다는 증거를 찾지 못했어요.',
  'https://science.nasa.gov/uap/faqs/'],
 ['달 탐사','달 뒷면을 처음 본 날',
  '지구에서 바라보는 달은 늘 비슷한 얼굴이에요. 그렇다면 달 뒤편의 바다와 산은 어떻게 지도에 그렸을까요?',
  '1959년 10월 7일, 루나 3호가 달 뒤편에서 사진을 찍었어요. 지구에 도착한 흐릿한 영상 속에는 우리가 보던 얼굴보다 어두운 평원, 이른바 달의 바다가 훨씬 적었어요.',
  'https://science.nasa.gov/resource/first-photo-of-the-lunar-far-side/'],
 ['보이저 1호','카메라를 끄기 전, 지구를 돌아보다',
  '1990년 2월 14일, 태양에서 약 60억 km 떨어진 보이저 1호의 카메라가 지구를 향했어요. 렌즈에 햇빛이 흩어져 생긴 띠 위로 작은 점 하나가 찍혔죠.',
  '그 점의 크기는 사진의 한 픽셀에도 못 미쳐요. 지금 별을 올려다보는 우리 모두가 그 작은 점 위에 살고 있어요. 원본 사진에서 지구를 찾아보세요.',
  'https://science.nasa.gov/mission/voyager/voyager-1s-pale-blue-dot/'],
 ['금성','1년이 지나도 한 바퀴를 다 못 돈 행성',
  '태양 주위를 도는 금성 옆에 별 하나를 기준으로 세워 봐요. 금성이 태양을 한 바퀴 도는 데에는 지구 시간으로 약 225일이 걸려요. 그동안 금성은 제자리에서 한 바퀴도 채 돌지 못해요.',
  '먼 별을 기준으로 금성이 한 번 자전하는 데에는 약 243일이 걸려요. 게다가 지구와는 반대 방향으로 돌아서 금성에서는 태양이 서쪽에서 떠요.',
  'https://science.nasa.gov/venus/venus-facts/']
];
let news;
const feed='https://science.nasa.gov/feed/';
const koreanDate=time=>new Date(time+9*3600000).toISOString().slice(0,10).replaceAll('-','.');

function headlines(xml){
 if(/<!DOCTYPE/i.test(xml))throw Error('unsupported');
 // The NASA Science feed occasionally omits whitespace between its apod and media namespaces.
 const fixed=xml.replace('/apod/"xmlns:media=', '/apod/" xmlns:media=');
 const doc=new DOMParser().parseFromString(fixed,'application/xml');
 const items=[];
 for(const item of doc.querySelectorAll('channel > item')){
  const title=item.querySelector('title')?.textContent.trim();
  const link=item.querySelector('link')?.textContent.trim();
  const time=Date.parse(item.querySelector('pubDate')?.textContent);
  if(!title||title.length>180||!Number.isFinite(time)||time>Date.now()||
     !/^https:\/\/(science|www)\.nasa\.gov\/[\w/-]+\/?$/.test(link))continue;
  const topic=link.includes('/spacestation/')?'우주 정거장':link.includes('/earth/')?'우주에서 본 지구':
   /^APOD:/i.test(title)?'천문 사진':link.includes('/solar-system/')?'태양계':
   link.includes('/universe/')?'우주':link.includes('/moon/')?'달':link.includes('/mars/')?'화성':null;
  if(topic||link.startsWith('https://science.nasa.gov/'))items.push({title,link,time,topic:topic||'NASA 과학'});
 }
 if(!items.length)throw Error('missing');
 return items.sort((a,b)=>b.time-a.time).slice(0,5);
}

export function renderJournal(page,signal){
 const grid=el('div',undefined,'journal-grid');
 const library=el('section',undefined,'journal-stories'),updates=el('section',undefined,'journal-news');
 library.append(el('h2','우주 이야기'));
 const today=Math.floor((Date.now()+9*3600000)/86400000)%stories.length;
 for(const [topic,title,first,second,path] of [stories[today],...stories.filter((_,i)=>i!==today)]){
  const card=el('details'),label=el('summary');
  label.append(el('small',topic),el('strong',title));
  card.append(label,el('p',first),el('p',second),sourceLink('NASA 자료 보기','https://science.nasa.gov/'+path));
  library.append(card);
 }
 const list=el('div');
 list.setAttribute('aria-live','polite');
 updates.append(el('h2','NASA 새 소식'),el('p','한국 날짜 기준 · 영문 원문','night-note'),list);
 grid.append(updates,library);page.append(grid);
 async function refresh(){
  const request=new AbortController();
  const stop=()=>request.abort();
  signal.addEventListener('abort',stop,{once:true});
  const timeout=setTimeout(stop,8000);
  list.replaceChildren(el('p','새 소식을 확인하고 있어요.'));
  try{
   if(!news||Date.now()-news.at>=900000){
    const response=await fetch(feed,{credentials:'omit',referrerPolicy:'no-referrer',signal:request.signal});
    if(!response.ok)throw Error('rss');
    news={at:Date.now(),items:headlines(await response.text())};
   }
   if(signal.aborted)return;
   list.replaceChildren();
   for(const {title,link,time,topic} of news.items){
    const a=sourceLink('',link);
    a.className='journal-item';a.lang='en';
    const meta=el('small',topic+' · '+koreanDate(time));
    meta.lang='ko';
    a.append(meta,el('strong',title));list.append(a);
   }
  }catch{
   if(signal.aborted)return;
   const retry=el('button','다시 시도','night-retry');
   retry.onclick=refresh;
   list.replaceChildren(el('p','새 소식을 불러오지 못했어요. 우주 이야기는 계속 읽을 수 있어요.'),retry);
  }finally{clearTimeout(timeout);signal.removeEventListener('abort',stop);}
 }
 refresh();
}
