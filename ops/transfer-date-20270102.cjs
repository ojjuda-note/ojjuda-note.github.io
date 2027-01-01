const fs=require('fs'),crypto=require('crypto'),cp=require('child_process');
const day='2027-01-02', base='1faedee49f390397ff089dfe2a9b4e6c6d96de62';
const files=['features/date-guide/places.json','features/doori/walks.json','ops/date-guide-audit.json'];
const [p,w,a]=files.map(f=>JSON.parse(fs.readFileSync(f,'utf8')));
const read=(f)=>JSON.parse(fs.readFileSync(f,'utf8'));
const save=(f,x)=>fs.writeFileSync(f,JSON.stringify(x,null,2)+'\n');
if(cp.execSync('git rev-parse HEAD').toString().trim()!==base)throw Error('wrong base');
const coords=[
['date-user-20261231-047','916351b7-08ec-44d5-b6be-32e45e8a9964',36.530210278948374,127.36972068272225],
['date-sejong-second-second','dade1f88-9955-441c-a537-ebde00152ca8',36.64693230901995,127.2675],
['date-user-20261222-037','2f1921ad-1ddc-455e-9630-f2d562264929',36.4923112410356,127.260577313847]];
const findings=[];
for(const [id,cotId,lat,lng] of coords){
const x=[...p.places,...w.walks].find(x=>x.id===id);
if(!x||x.lat!==null||x.lng!==null)throw Error('coordinate target changed '+id);
const url='https://korean.visitkorea.or.kr/detail/ms_detail.do?cotid='+cotId;
Object.assign(x,{lat,lng,coordinateSource:{url,method:'official-page-public-map-response',checkedAt:day,endpoint:'https://korean.visitkorea.or.kr/call',command:'TOUR_CONTENT_BODY_DETAIL',contentId:cotId,responseFields:['body.detail.mapY','body.detail.mapX'],note:'공식 관광 안내의 대표 위치이며 실제 입구와 다를 수 있어요.'}});
x.verificationSources=[...new Set([...(x.verificationSources||[]),url])];
findings.push({id,result:'updated',sourceUrl:url,note:'공식 상세가 읽는 공개 지도 응답의 이름·주소 및 mapY/mapX 일치 확인. 운영 정보 확인일은 유지.'});
}
const common={category:'unique',region:'세종',city:'세종시',lat:null,lng:null,indoor:true,status:'active',reservation:'unknown',sourceCheckedAt:day,parkingStatus:'unknown',parkingNote:'',accessNote:'',suggestedStayMinutes:60,durationNote:'코스 편성을 위한 계획값이며 실제 이용시간과 다를 수 있어요.'};
const n=[
{...common,id:'date-sejong-textbook-museum',name:'교과서박물관',address:'세종특별자치시 연동면 청연로 492-14',summary:'시대별 교과서와 옛 교실, 인쇄 기계 전시를 둘러보며 학창 시절 이야기를 나누기 좋은 박물관이에요.',tags:['박물관','교육','실내'],priceNote:'관람 무료.',bookingNote:'15인 이상 단체는 방문 10일 전 사전 예약이 필요해요. 개인 관람 조건은 문의해 주세요.',scheduleNote:'화~일 09:30~17:00(입장 마감 16:30). 월요일, 1월 1일, 12월 25일, 설·추석 연휴 휴관.',closedWeekdays:[{day:1,weeks:[1,2,3,4,5]}],closedDates:['2027-01-01','2027-12-25'],parkingStatus:'available',parkingNote:'무료 주차장 안내가 있어요.',parkingSourceUrl:'https://news.sejong.go.kr/news/articleView.html?idxno=4938',parkingSourceCheckedAt:day,website:'http://www.textbookmuseum.com',sourceUrl:'https://access.visitkorea.or.kr/ms/detail.do?cotId=0b22b31e-ebe7-4301-aa5f-a3e709df98c2',sourceName:'한국관광공사·세종시',verificationSources:['https://access.visitkorea.or.kr/ms/detail.do?cotId=0b22b31e-ebe7-4301-aa5f-a3e709df98c2','https://news.sejong.go.kr/news/articleView.html?idxno=4938']},
{...common,id:'date-sejong-dadam-archive',name:'마을기록문화관 다담',address:'세종특별자치시 연동면 내송길 20',summary:'옛 보건지소를 활용한 주민자치 기록 전시 공간이에요. 마을의 소식지와 지역 기록을 살펴볼 수 있어요.',tags:['기록전시','지역문화','실내'],bookingNote:'일반 전시 관람 및 별도 프로그램 이용 조건은 운영기관에 확인해 주세요.',priceNote:'',scheduleNote:'월~금 09:00~18:00. 주말·공휴일 휴관.',closedWeekdays:[{day:0,weeks:[1,2,3,4,5]},{day:6,weeks:[1,2,3,4,5]}],website:'https://www2.sejong.go.kr/sejongmaeul/archive/Webpage.do?page_id=444',sourceUrl:'https://www2.sejong.go.kr/sejongmaeul/archive/Webpage.do?page_id=444',sourceName:'세종시 마을기록문화관',verificationSources:['https://www2.sejong.go.kr/sejongmaeul/archive/Webpage.do?page_id=444','https://news.sejong.go.kr/news/articleView.html?idxno=4938']}
];
const d=read('features/date-guide/drives.json'),r=read('games/certified-restaurants/restaurants.json'),e=read('games/festival-schedule/events.json');
const all=[...p.places,...w.walks,...d.drives,...r.restaurants,...e.events];
for(const x of n){const rx=x.id.endsWith('museum')?/교과서\s*박물관|청연로\s*492-14/:/마을기록문화관|내송길\s*20/;
if(all.some(y=>y.id===x.id||rx.test(JSON.stringify(y))))throw Error('duplicate '+x.id);
p.places.push(x);findings.push({id:x.id,name:x.name,result:'added',sourceUrl:x.sourceUrl,note:'공식 운영·주소 확인. 기존 목록 및 맛집·축제 대조. 좌표·사진 미확인으로 미기재.'});}
findings.push(
{name:'세종전통문화체험관',result:'hold',sourceUrl:'https://access.visitkorea.or.kr/ms/detail.do?cotId=ef1865f9-65e4-421c-a152-f1dedf9e7c17',note:'국문 연중무휴와 영문 월요일 휴관이 상충하고 운영자 사이트 접근 실패.'},
{name:'국립세종수목원',result:'duplicate',sourceUrl:'https://sjna.koagi.or.kr/sjna/viewngGdnc/useGdnc.jsp',note:'축제 sejong-arboretum-winter-heart-202627 및 sejong-egg-run-2026 행사장 중복으로 신규 등록하지 않음.'},
{name:'베어트리파크',result:'duplicate',sourceUrl:'https://www.beartreepark.com/information',note:'축제 sejong-beartree-christmas-fantasy-202627 행사장 중복으로 신규 등록하지 않음.'},
{name:'조치원1927아트센터',result:'hold',sourceUrl:'https://www.metrosejong.com/news/articleView.html?idxno=8564',note:'기간 전시와 재개 예정 안내만 확인. 상시 운영자 공식 공지 미확인.'},
{name:'농촌테마공원 도도리파크',result:'hold',sourceUrl:'https://access.visitkorea.or.kr/ms/detail.do?cotId=48cd7228-5f9c-4ef9-962f-8da7791fd032',note:'운영자 페이지 접근 실패. 어린이 중심 시설 및 과거 축제 장소 확인, 일반 체험 및 중복 추가 확인 필요.'},
{id:'official:sejong-geumgang-arboretum-outdoor',result:'hold',sourceUrl:'https://news.sejong.go.kr/news/articleView.html?idxno=4956',note:'전면 개방은 1월 예상일 뿐 실제 재개 및 2027년 요금 미확인.'},
{id:'date-unique-f5433080',result:'hold',sourceUrl:'https://www.sorakcablecar.co.kr/guide',note:'운행시간 확인중 표기. 현재 운행 여부 미확인으로 기존 상태와 날짜 유지.'},
{id:'date-kto-103c08af',result:'unchanged',sourceUrl:'https://belleforetresort.com/attraction/10',note:'1월 1일 반영한 동계 운영 안내 유지.'}
);
const remaining=[...p.places,...w.walks].filter(x=>x.lat==null||x.lng==null).length;
a.lastReviewDate=day;
a.history.push({id:'sejong-rotation-20270102',date:day,kind:'regional-review',region:'세종',scope:'신규 체험 발굴 및 기존 장소 좌표 보정, 우선 재점검 일부. 미완료 지역 순환은 유지.',sourceCommit:base,addedPlaceIds:n.map(x=>x.id),updatedPlaceIds:coords.map(x=>x[0]),excludedPlaceIds:[],findings,coordinateReview:{corrected:3,remainingNull:remaining,scope:'places.json + walks.json'},photoReview:{added:0,result:'공식 관광 및 운영 안내 사진의 개별 재사용 권리 미확인으로 미반영.'},limitations:['운영자 사이트 일부 접근 실패, 남은 우선 재점검 및 카페·드라이브 신규 조사 미완료로 세종 인덱스 유지.','사진 사용조건 및 신규 좌표 미확인.']});
p.updatedAt=day;w.updatedAt=day;
save(files[0],p);save(files[1],w);save(files[2],a);
// Recover registration times by verifying each audit ID against its first main merge and parent.
const reg='features/date-guide/registrations.js', entry='date/index.html', original=fs.readFileSync(reg,'utf8'),groups=JSON.parse(original.split('/* registrations */')[1]),known=new Set(Object.values(groups).flat());
function idsAt(sha){return new Set([['features/date-guide/places.json','places'],['features/date-guide/drives.json','drives'],['features/doori/walks.json','walks']].flatMap(([f,k])=>JSON.parse(cp.execFileSync('git',['show',sha+':'+f],{maxBuffer:24*1024*1024}))[k].map(x=>x.id)))}
for(const [hid,sha] of [['user-candidates-20261231','6cffc309b112d42fbaedcee8c3acf549a4bff8b3'],['user-candidates-20270101','4a53a6bfeec3de649aa5b464398ab5ea428d6acf']]){
const h=a.history.find(x=>x.id===hid), before=idsAt(sha+'^'),after=idsAt(sha), t=cp.execFileSync('git',['show','-s','--format=%ct',sha]).toString().trim();const added=h.addedPlaceIds.filter(x=>!known.has(x));
if(!added.every(x=>after.has(x)&&!before.has(x)))throw Error('registration ancestry mismatch '+hid);
groups[t]=[...(groups[t]||[]),...added.sort()];added.forEach(x=>known.add(x));console.log('restored',hid,added.length,t)}
const allIds=[...p.places,...w.walks,...d.drives].map(x=>x.id),missing=allIds.filter(x=>!known.has(x)).sort();
if(missing.join('|')!==n.map(x=>x.id).sort().join('|'))throw Error('unexpected missing registrations');
const stamp='1798842125';groups[stamp]=[...(groups[stamp]||[]),...missing];
const payload=JSON.stringify(groups).replace(/\],/g,'],\n');
const code=original.replace(/\/\* registrations \*\/[\s\S]*?\/\* registrations \*\//,'/* registrations */'+payload+'/* registrations */').replace(/\r\n/g,'\n');
fs.writeFileSync(reg,code);const version=crypto.createHash('sha256').update(code).digest('hex').slice(0,12);
const html=fs.readFileSync(entry,'utf8');if((html.match(/registrations\.js\?v=[\w-]+/g)||[]).length!==1)throw Error('registration cache ref');
fs.writeFileSync(entry,html.replace(/registrations\.js\?v=[\w-]+/,'registrations.js?v='+version));
console.log('new',n.map(x=>x.id),'corrected',coords.length,'remaining null',remaining,'registration stamp',stamp);
