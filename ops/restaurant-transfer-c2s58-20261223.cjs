const fs=require('node:fs'),crypto=require('node:crypto'),cp=require('node:child_process');
const d='games/certified-restaurants/',date='2026-12-23',url='https://www.junggu.seoul.kr/tour/content.do?cmsid=14934',base='3c3dcb600ebde32f2a7c5ce66d7f6ffb2bc8b074';
const outputs={
[d+'app.js']:'249ce750e79b51a6dc68145051a0fc6309405720',
[d+'index.html']:'159b5b83cb155125bd78d155c3bcf48b67f83374',
[d+'official-seoul-junggu-slot58.json']:'668187742d90dfb17dcd2870cbf7de94fc0f0063',
[d+'registrations.js']:'e5d0347b8c1c1f9a34f01fb41cff39e06ac424c9',
[d+'sources.json']:'536675dae16a3e3575d3a0d2349ab3aeb064a8d3',
'ops/restaurant-region-audit-c2s58-20261223.json':'05c39bf0876fafd495c3fdadf0b66bbcb2368936'};
const inputs={[d+'app.js']:'134f398b1ea23d9dd402e078993bb2376c4a75b7',[d+'index.html']:'33f42e53694d25336e370631d2dd5c9e71e9dc2e',[d+'registrations.js']:'239853be5d32c7f5e78a5eccc434f9a574024edb',[d+'sources.json']:'184173f4c232804d1a2e8dd18394a190e32b09b1'};
const git=(...args)=>cp.execFileSync('git',args,{encoding:'utf8'}).trim();
if(git('rev-parse',base)!==base)throw Error('base mismatch');
for(const [p,h] of Object.entries(inputs))if(git('rev-parse',base+':'+p)!==h||git('hash-object',p)!==h)throw Error('input mismatch '+p);
for(const p of Object.keys(outputs))if(!inputs[p]&&fs.existsSync(p))throw Error('unexpected file '+p);
const rows=[
['mijeong-galbi','미정갈비','삼일대로12길 23 (수표동)','한식','2001-08-13'],
['baejae-banjeom','배재반점','서소문로 103 (서소문동)','중식','2009-12-16'],
['hoseong','호성','을지로14길 21 (을지로3가)','일식','2001-08-13'],
['jungang-hoegwan','중앙회관','명동8나길 19 (충무로1가)','한식','2012-12-21'],
['daebok','대복','세종대로14길 22 (북창동)','한식','2006-12-22'],
['serim','세림','을지로1길 32-3 (다동)','한식','2003-10-13'],
['manboklim-huam','만복림','후암로 98 (남대문로5가, STX 남산타워 지하1층)','중식','2001-08-13'],
['dongbang-myeongju','동방명주','퇴계로 186 (필동1가)','중식','2018-12-13'],
['seoul-samgyetang','서울 삼계탕','남대문로1길 55 (태평로2가)','한식','2004-08-07'],
['seorabeol','서라벌','을지로43길 9 (을지로6가, 75호)','한식','2013-07-15'],
['arirang-garden','아리랑가든','퇴계로36길 11, 1층 (필동2가)','한식','2005-09-07'],
['eunseong','은성','충무로5길 2 (을지로3가)','한식','2012-05-29'],
['jeju-bonga','제주본가','을지로1길 8 (을지로1가, 1층)','한식','2012-12-21'],
['bonga-wonjo-dakhanmari','본가원조닭한마리','마른내로2길 19 (초동)','한식','2012-05-29'],
['midori-hoejip','미도리회집','퇴계로22길 7 (남산동3가)','일식','2001-08-13'],
['okdoljeong','옥돌정','퇴계로48길 12 (묵정동)','한식','2002-04-17']];
const found=rows.map(([slug,name,street,category,designation])=>({id:'local-seoul-junggu-c2s58-'+slug,name,category,region:'서울',district:'중구',address:'서울특별시 중구 '+street,lat:null,lng:null,menu:[],guides:[{provider:'local-guide',label:'서울 중구 모범음식점 명단',year:null,yearType:'listing',sourceUrl:url,sourceName:'서울특별시 중구 문화관광',verifiedAt:date,status:'official_publication_listing',selectionCriteria:'공식 목록 지정일 '+designation+'. 목록 수록 이력이며 현재 영업 및 지정 유지 여부는 별도 확인 필요.'}],addressSourceUrl:url,addressSourceCheckedAt:date,addressCurrentOperatingStatus:'unverified'}));
const p=d+'official-seoul-junggu-slot58.json';const write=(p,obj)=>fs.writeFileSync(p,JSON.stringify(obj,null,2)+'\n');
write(p,{updatedAt:date,cycle:2,slot:58,region:'서울 중구',sourceName:'서울특별시 중구 문화관광 모범음식점 목록',sourceUrl:url,completeRegionalCollection:false,selectionScope:'공식 목록 지정 이력 중 중복 없는 업소. 현재 영업 및 지정 유지, 가격, 지도, 사진 미확인.',restaurants:found});
const app=d+'app.js';let a=fs.readFileSync(app,'utf8');
const replace=(old,v)=>{if(a.split(old).length!==2)throw Error('unexpected marker');a=a.replace(old,v);};
replace('candidateUpdateResponse] = await Promise.all([','candidateUpdateResponse, slot58JungguResponse] = await Promise.all([');
replace("fetch('./official-candidate-updates-20261217.json?v=20261222-candidates109', requestOptions)","fetch('./official-candidate-updates-20261217.json?v=20261222-candidates109', requestOptions),\n      fetch('./official-seoul-junggu-slot58.json?v=20261223-c2s58', requestOptions)");
replace('    const candidateUpdate = await candidateUpdateResponse.json();',"    const candidateUpdate = await candidateUpdateResponse.json();\n    if (!slot58JungguResponse.ok) throw new Error('Official Junggu slot58 HTTP ' + slot58JungguResponse.status);\n    const slot58Junggu = await slot58JungguResponse.json();\n    if (!slot58Junggu || slot58Junggu.cycle !== 2 || slot58Junggu.slot !== 58 || !Array.isArray(slot58Junggu.restaurants) || slot58Junggu.restaurants.length > 20 || !slot58Junggu.restaurants.every(row => row && row.id && row.name && row.region === '서울' && row.district === '중구' && row.address && row.lat === null && row.lng === null && Array.isArray(row.guides) && row.guides.some(g => g.provider === 'local-guide' && safeHttps(g.sourceUrl)))) throw new Error('Invalid official Junggu slot58 listings');");
replace('...candidateUpdate.restaurants])','...candidateUpdate.restaurants, ...slot58Junggu.restaurants])');
replace('candidateUpdate.updatedAt].filter(validDate)','candidateUpdate.updatedAt, slot58Junggu.updatedAt].filter(validDate)');
fs.writeFileSync(app,a);
const reg=d+'registrations.js',oldReg=fs.readFileSync(reg,'utf8'),groups=JSON.parse(oldReg.split('/* registrations */')[1]),newIds=found.map(r=>r.id).sort();
if(newIds.some(id=>Object.values(groups).flat().includes(id)))throw Error('duplicate registration');
groups['1797973434']=[...(groups['1797973434']||[]),...newIds];
const newReg=oldReg.split('/* registrations */')[0]+'/* registrations */'+JSON.stringify(groups).replaceAll('],','],\n')+'/* registrations */'+oldReg.split('/* registrations */')[2];
fs.writeFileSync(reg,newReg);
const version=crypto.createHash('sha256').update(newReg).digest('hex').slice(0,12);
const index=d+'index.html';
fs.writeFileSync(index,fs.readFileSync(index,'utf8').replace('app.js?v=20261222-candidates109','app.js?v=20261223-c2s58').replace(/registrations\.js\?v=[\w-]+/,'registrations.js?v='+version));
const source=d+'sources.json',s=JSON.parse(fs.readFileSync(source,'utf8'));
s.coverage={"uniqueRestaurants":3937,"providerCounts":{"michelin":237,"blue-ribbon":531,"local-guide":3175,"post-office":240},"coordinatesAvailable":1240,"coordinatesMissing":2697,"regionalCounts":{"서울":388,"부산":390,"충북":275,"충남":147,"울산":43,"경남":385,"강원":143,"전북":232,"경기":458,"인천":348,"제주":148,"대구":148,"전남":257,"세종":100,"대전":125,"경북":259,"광주":91},"categoryCounts":{"한식":2397,"중식":162,"일식":164,"기타":571,"양식":234,"분식":49,"디저트":360},"broadcastRestaurants":37,"broadcastOnlyRestaurants":31};
s.cycle2Slot58Junggu={verifiedAt:date,sourceUrl:url,sourceFile:p,newRestaurants:found.length,previousCoverageRecomputed:true,operatingStatusConfirmed:0,coordinateCorrections:0,photos:0,completeRegionalCollection:false};
fs.writeFileSync(source,JSON.stringify(s)+'\n');
write('ops/restaurant-region-audit-c2s58-20261223.json',{date,cycle:2,slot:58,region:'서울·인천 (서울 중구 부분 반영)',status:'source_verified_pending_ci_deployment_and_ui',mainReviewed:base,prior:{auditPr:2109,auditMerge:base,priorCandidatePr:2222,priorCandidatePages:51051009629,priorCandidateNew:17,priorCandidatePending:86,slot57UiVerificationPending:true},sourceUrl:url,sourceFile:p,changes:{newRestaurants:found.length,correctedRestaurants:0,coordinateCorrections:0,photoPlaces:0,photos:0,duplicatesSkipped:0},skipped:[],coverage:{uniqueRestaurants:3937,coordinatesAvailable:1240,coordinatesMissing:2697},verification:{directoryCount:3937,plannerCount:3937,newIds,allNewIdsInBoth:true,sourceDesignationHistorical:true,registrationIndex:'기존 ID와 시각 유지, Windows Python 실행 파일 부재로 동일 형식의 Node 처리 사용',currentOperatingStatusUnverified:true,photosUnverified:true},remaining:{incheon:'공식 서구/서해구 주소 명칭 및 동일 업소 대조 추가 필요',daejeonAndDaegu:'태화장 및 대덕식당 공식 주소 확인, 공식 수치 좌표 및 사진 이용허락 미확인으로 미반영',priorCandidatePending:86,slot57Ui:'운영 화면 재검증 미완료'},next:'서울 중구 잔여 및 인천 공식 목록 검증, 대전·대구 좌표 및 관광공사 사진 확인. Pages 배포 및 단독·임베드·나들이 화면 검증 전 완료 처리하지 않음.'});
for(const [p,h] of Object.entries(outputs)){const actual=git('hash-object',p);if(actual!==h)throw Error('output hash mismatch '+p+' '+actual);console.log(p,actual);}
git('add','--',...Object.keys(outputs));console.log('Verified all six output blobs against independent local commit.');
