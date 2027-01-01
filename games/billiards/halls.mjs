// The horizon is the feature to keep above the far cushion at cue height.
// Align the walls with the animation and clear coat.
export const halls=Object.freeze({
 night:{name:'서울',detail:'한강의 퇴근길',art:'seoul-night',focus:.607,center:.5,tint:0xfff2d9,side:-1},
 lake:{name:'호숫가',detail:'물안개 속 해돋이',focus:.59,center:.4,tint:0xffdeb4,side:1},
 grand:{name:'그랜드 홀',detail:'결승전 관중석',focus:.14,center:.5,tint:0xffcf99,side:1},
 roof:{name:'옥상 당구장',detail:'별빛 아래 테라스',focus:.55,center:.565,tint:0xdce8ff,side:1},
 rain:{name:'비 오는 창가',detail:'강 건너 소나기',focus:.69,center:.38,tint:0xd5e1ff,side:1},
 orbit:{name:'우주 정거장',detail:'지구를 도는 밤',focus:.515,center:.46,tint:0xceebff,side:-1},
 abyss:{art:'reef',name:'심해 당구장',detail:'산호초 너머로',focus:.5,center:.46,tint:0xc0f1ff,side:-1},
 lodge:{name:'설산 별장',detail:'눈 내리는 저녁',focus:.567,center:.651,tint:0xffdfa9,side:1},
 hotel:{name:'고급 호텔',detail:'샹들리에와 벽난로',focus:.65,center:.416,tint:0xffd7ae,side:-1},
 hanok:{name:'전통 한옥',detail:'봄바람과 풍경 소리',focus:.52,center:.453,tint:0xffe1bd,side:-1}
});
export function hallKey(value){
 if(value===true)return 'lake';
 return Object.hasOwn(halls,value)?value:'night'
}
export const hallURL=value=>'./'+(halls[hallKey(value)].art||hallKey(value))+'.webp?v=1';
// A table retains only its current plate. A slow image completing after a
// venue change must never replace the new floor or reflection.
export function hallPlate(refresh,create=typeof Image==='undefined'?null:()=>new Image()){
 let current,source,serial=0;
 return key=>{
  if(key===current)return source?.naturalWidth?source:null;
  current=key;
  const token=++serial;
  if(!create)return null;
  const existing=key==='night'?globalThis.document?.getElementById('skyArt'):null;
  const img=source=existing?.src?existing:create();
  img.decoding='async';
  if(img.naturalWidth&&img.complete)return img;
  img.addEventListener('load',()=>{if(token===serial&&img.naturalWidth)refresh()},{once:true});
  if(!existing?.src)img.src=hallURL(key);
  return null
 }
}
// Slow intervals shed the optional surface before dropping table resolution.
// Never resume animation just because a modal opened or the tab was hidden.
export function sceneryClock(){
 let last=0,due=0,load=0,clear=0,low=false;
 return (t,on,moving)=>{
  const dt=t-last;
  last=on?t:0;
  if(!on||dt<=0||dt>220){load=clear=0;return false}
  if(dt>22){load+=2;clear=0}else{load=Math.max(0,load-1);clear++}
  if(load>=7)low=true;
  if(low&&clear>=210){low=false;load=0}
  if(low||t<due)return false;
  due=t+(moving?118:65);
  return true
 }
}
