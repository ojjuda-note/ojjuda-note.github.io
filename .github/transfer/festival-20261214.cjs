const fs=require('fs'),cp=require('child_process');
const main='335980d5dffdb8100dd514f6a9f4c916dc07a5ef', old='8d9ea4de1ca2f186c6fbaadbce41c6f56ea97a2b', path='games/festival-schedule/events.json', day='2026-12-14';
const git=(...args)=>cp.execFileSync('git',args,{maxBuffer:40000000});
const read=(ref,p)=>git('show',ref+':'+p);
if(git('rev-parse',main+':'+path).toString().trim()!=='bc2ec074885400a087b058cae439719bf204f5fb'||git('rev-parse',old+':'+path).toString().trim()!=='b479620a754650c514846524690142cc5a58167c')throw Error('input mismatch');
const a=JSON.parse(read(main,path)), b=JSON.parse(read(old,path)), ids=new Set(a.events.map(e=>e.id));
if(a.events.some(e=>!b.events.some(x=>x.id===e.id)))throw Error('missing existing ID');
const expired=b.events.filter(e=>!ids.has(e.id)&&e.end&&e.end<day).map(e=>e.id);
b.events=b.events.filter(e=>!expired.includes(e.id));
function geo(id,lat,lng,url,address,price){
const e=b.events.find(e=>e.id===id); if(!e||e.lat!==null||e.lng!==null)throw Error(id);
e.lat=lat;e.lng=lng;e.geoApprox=true;delete e.locationStatus;e.sourceCheckedAt=day;
e.verificationSources=[...new Set([...(e.verificationSources||[]),url])];if(address)e.address=address;if(price)e.priceNote=price;
}
geo('busan-haeundae-light-festival-202627',35.15816108762864,129.1597463366407,'https://visitbusan.net/schedule/view.do?boardId=BBS_0000009&dataSid=6503&menuCd=DOM_000000204012000000');
geo('yangpyeong-ice-smelt-trout-festival-202627',37.5144962721903,127.657393002485,'https://korean.visitkorea.or.kr/kfes/detail/fstvlDetail.do?fstvlCntntsId=ee90ecd1-8a54-4858-ac6d-b95e7f8d113a');
geo('busan-dongnae-oncheoncheon-light-202627',35.2059399035993,129.079016900369,'https://korean.visitkorea.or.kr/kfes/detail/fstvlDetail.do?fstvlCntntsId=dc91678e-3dff-402a-986a-7fd5fbfb0743','부산 동래구 온천천로 151 (명륜동) 일원','무료');
const newer=[
{id:'seoul-ongi-market-202627',title:'서로잇다 온기마켓',category:'local',section:'festival',start:'2026-12-11',end:'2027-01-10',region:'서울',city:'종로구',venue:'의정부지',address:'서울 종로구 세종로 76-14번지 일원',lat:37.5748036513699,lng:126.977967142855,geoApprox:true,summary:'지역 겨울 과일 등을 만나는 농산물 직거래 장터.',scheduleNote:'기간 중 금·토·일에만 16:00~21:00 운영. 평일(월~목) 미운영.',priceNote:'상품 구매 별도. 입장 조건은 공식 안내 확인.',sourceUrl:'https://festival.seoul.go.kr/festival/main/festivalView.do?festacode=998',sourceName:'서울특별시 공식 축제 안내',sourceCheckedAt:day,status:'scheduled',tags:['겨울','마켓','직거래']},
{id:'seoul-plaza-ice-rink-202627',title:'서울광장 스케이트장 서울 온 아이스',category:'local',section:'festival',start:'2026-12-18',end:'2027-02-09',region:'서울',city:'중구',venue:'서울광장',address:'서울 중구 서울시청 앞 서울광장',lat:null,lng:null,geoApprox:false,locationStatus:'unmapped',summary:'서울광장에서 운영하는 겨울 야외 스케이트장.',scheduleNote:'일~목 10:00~21:30, 금·토 10:00~다음 날 00:30. 12/24·31은 다음 날 01:00까지.',priceNote:'1회 1시간 1,000원(스케이트·헬멧 포함). 개장일 무료.',accessNote:'2020년생 이전 출생자, 발 사이즈 180mm 이상. 온라인 및 현장 예약. 방문 전 공식 안내 확인.',sourceUrl:'https://festival.seoul.go.kr/festival/main/festivalView.do?festacode=355',sourceName:'서울특별시 공식 축제 안내',sourceCheckedAt:day,status:'scheduled',verificationSources:['https://mediahub.seoul.go.kr/archives/2020215','https://seoulskate.kr/?redirect=no'],tags:['겨울','스케이트','서울광장']}
];for(const e of newer){if(b.events.some(x=>x.id===e.id))throw Error(e.id);b.events.push(e);}
b.updatedAt=day;
for(const p of ['features/date-guide/places.json','features/date-guide/drives.json','features/date-guide/model.js','features/doori/walks.json','games/certified-restaurants/restaurants.json','games/festival-schedule/registrations.js','games/festival-schedule/index.html'])fs.writeFileSync(p,read(main,p));
fs.writeFileSync(path,JSON.stringify(b,null,2)+'\n');
console.log(JSON.stringify({total:b.events.length,expired,added:b.events.filter(e=>!ids.has(e.id)).length,missing:b.events.filter(e=>(e.end>=day||e.dateStatus==='undecided')&&e.lat===null&&e.lng===null).length,mainCount:a.events.length}));