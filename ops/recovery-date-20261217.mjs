import fs from 'node:fs';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
const date='2026-12-18';
const base='7556a36f8aeda1bc0daea58a928b7d4e814582f7';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const write=(p,j)=>fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');
const payload=read(process.argv[2]);
const p='features/date-guide/places.json', w='features/doori/walks.json', a='ops/date-guide-audit.json', reg='features/date-guide/registrations.js', entry='date/index.html';
const P=read(p), W=read(w), A=read(a);
if(A.history.some(x=>x.id==='user-candidates-20261217'))throw Error('Already processed');
const rows=payload.verified, candidates=payload.candidates, added=[], outcomes=[];
const omit=new Set([79,87,89,104]); // official detail unavailable or already registered
const exact=new Set([1,11,12,14,29,33,62,64,86,93,104,114,133,134]);
const festival=new Set([21,31,60,77,78,110,125,130]);
const seasonal=new Set([4,5,25,28,30]);
const aliases={105:'천호지(단대호수)와 동일 장소',75:'종포해양공원과 동일 명칭권; 별도 장소로 확정하지 않음',42:'저도연육교와 콰이강의다리의 구교·신교 구분 확인 필요'};
const knownIds=new Set([...P.places,...W.walks].map(x=>x.id));
for (let i=0;i<candidates.length;i++){
  let c=candidates[i], r=rows.find(x=>x.i===i), id='date-user-20261217-'+String(i+1).padStart(3,'0');
  let f={name:c.name,region:c.region,area:c.area,candidateUrl:c.url,reviewedAt:date,decision:'hold',result:'공식 장소·운영·주소 및 별칭 검증 부족, 공개 보류.'};
  if(exact.has(i)){f.decision='keep-existing';f.result='기존 장소 또는 동일 명칭·부속시설 재등록 방지.';f.placeIds=c.matches.filter(m=>m[0]==='places'||m[0]==='walks'||m[0]==='drives').map(m=>m[1]);if(i===104)f.placeIds=['date-kto-e70e18b6'];if(i===134)f.result='기존 고복자연공원과 동일 저수지권으로 중복 등록 보류.'}
  else if(festival.has(i)){f.decision='exclude-festival';f.result='기존 축제 행사장 또는 동일 시설 후보로 공개 데이트 등록 제외.';f.placeIds=c.matches.filter(m=>m[0]==='events').map(m=>m[1])}
  else if(seasonal.has(i)){f.decision='seasonal-hold';f.result='기간이 한정된 행사·조명 후보, 공식 일정 확인 전 상시 코스 제외.'}
  else if(aliases[i]){f.decision='alias-hold';f.result=aliases[i]}
  else if(r&&!omit.has(i)){
    if(knownIds.has(id))throw Error('duplicate '+id);
    let name=({8:'소돌아들바위공원',34:'진해루해변공원',37:'본포수변생태공원',51:'전주 덕진공원',103:'천호지(단대호수)'})[i]||c.name;
    let isUnique=r.cat==='unique';
    const row={id,name,region:c.region,city:r.city,address:r.address,lat:null,lng:null,summary:r.summary,status:'active',indoor:isUnique&&i!==0,category:isUnique?'unique':r.cat,reservation:'unknown',bookingNote:'예약이 필요한 체험은 운영자 안내를 확인해 주세요.',priceNote:'',accessNote:'공식 수치 좌표 미확인으로 지도 이동 경로 계산에 포함하지 않아요.',parkingStatus:'unknown',parkingNote:'',scheduleNote:r.schedule||'방문 전 공식 안내에서 운영·출입 조건을 확인해 주세요.',sourceUrl:r.url,sourceName:r.sourceName,sourceCheckedAt:date,website:r.url,photoPageUrl:r.url,verificationSources:[r.url],suggestedStayMinutes:60,durationNote:'코스 편성을 위한 계획값이며 실제 이용시간과 다를 수 있어요.',tags:[isUnique?'체험':'산책',c.region]};
    if(!isUnique){row.kind='walk';row.indoor=false;}
    if(i===76){row.lat=34.73644;row.lng=127.74710;row.coordinateSource={url:'https://yeosu.mof.go.kr/ko/page.do?menuIdx=4894',method:'official-published-coordinate',checkedAt:'2026-12-17'};row.verificationSources.push(row.coordinateSource.url);row.accessNote='';}
    if(i===63){row.lat=35.32535666;row.lng=126.9866155;row.coordinateSource={url:'https://www.data.go.kr/data/15021141/standard.do',method:'public-tourism-standard-data',checkedAt:'2026-12-17'};row.verificationSources.push(row.coordinateSource.url);row.accessNote='';}
    if(i===104||i===111)row.closedWeekdays=[{day:1,weeks:[1,2,3,4,5]}];
    if(i===118)row.closedDates=['2027-01-01'];
    (isUnique?P.places:W.walks).push(row);added.push(id);knownIds.add(id);
    f.decision='new';f.placeIds=[id];f.result='공식 관광 안내에서 장소와 위치를 확인. 계절 조명 및 미확인 요금·시간은 확정하지 않음.';f.sourceChecks=[{url:r.url,checkedAt:date,access:'direct-read'}];f.limitations=['사진별 재이용 권리 미확인',...(row.lat===null?['공식 수치 좌표 미확인']:[])];
  }
  else if(r){f.result='공식 검색 결과는 확보했으나 상세 원문 직접 확인 실패 또는 동일 시설 검토 필요.';f.sourceChecks=[{url:r.url,access:'search-result',attemptedAt:date}];}
  outcomes.push(f);
}
if(candidates.length!==138||added.length<20)throw Error('candidate count');
for(const d of [P,W]){d.updatedAt=date;const key=d===P?'places':'walks';d.coverageNote=d.coverageNote.replace(/\d+곳을 담았어요/,d[key].length+'곳을 담았어요');}
write(p,P);write(w,W);
const counts=Object.fromEntries([...new Set(outcomes.map(f=>f.decision))].map(k=>[k,outcomes.filter(f=>f.decision===k).length]));
A.history.push({id:'user-candidates-20261217',date,kind:'user-candidate-review',scope:'2026-12-17 첨부 전국 후보 138곳. 공식 확인 가능한 상시 장소만 공개 등록.',sourceCommit:base,addedPlaceIds:added,updatedPlaceIds:[],excludedPlaceIds:[],counts,findings:outcomes,photoReview:{addedPlaces:0,addedPhotos:0,reason:'개별 사진 재이용 권리 미확인'},remaining:'보류 후보는 공식 상세와 중복·좌표·사진 권리 재확인 필요. 기존 정기 지역 인덱스 유지.'});
A.lastReviewDate=date;write(a,A);
let old=fs.readFileSync(reg,'utf8'),parts=old.split('/* registrations */'), groups=JSON.parse(parts[1]);let all=new Set(Object.values(groups).flat());for(const id of added)if(all.has(id))throw Error('registered '+id);groups[payload.stamp]=[...(groups[payload.stamp]||[]),...added.sort()];const code=parts[0]+'/* registrations */'+JSON.stringify(groups).replaceAll('],','],\n')+'/* registrations */'+parts[2];fs.writeFileSync(reg,code);const version=crypto.createHash('sha256').update(code).digest('hex').slice(0,12);let h=fs.readFileSync(entry,'utf8');if([...h.matchAll(/registrations\.js\?v=[\w-]+/g)].length!==1)throw Error('registration cache ref');fs.writeFileSync(entry,h.replace(/registrations\.js\?v=[\w-]+/,'registrations.js?v='+version));
execFileSync('node',['features/date-guide/validate.mjs','--write-exclusions'],{stdio:'inherit'});execFileSync('node',['features/date-guide/validate.mjs'],{stdio:'inherit'});console.log(JSON.stringify({counts,added:added.length}));
