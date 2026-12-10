
const fs=require('fs'),cp=require('child_process'),crypto=require('crypto');
const expected={
  "features/date-guide/exclusions.json": [
    "607f236f35e8ac63b2d85b6859ff2c349150d70c",
    "8bdb26c234eb83e554b0a844b3e104c3d9f205f2"
  ],
  "game-release.json": [
    "38d73f0fc04c462966c595e0ea5fbadb64886996",
    "ed832b4a746b2504976c9740174745a77b90f601"
  ],
  "games/certified-restaurants/app.js": [
    "a0e81a169f50fc44d8cf2701dbc1a7f7496e33c1",
    "e79b8951eba5dcdadc47be6927ab7fb28b769310"
  ],
  "games/certified-restaurants/index.html": [
    "ffc29545de069a10196b400f23954a1387328f11",
    "290ab755c6cb98a58db9408b5b836f464bd9fa9f"
  ],
  "games/certified-restaurants/official-gwangju-slot28.json": [
    "d76934712f9f8d24cd436846da51837acefc155c",
    "de5387e083bb37118ae27c89ba8c099a2d8e9487"
  ],
  "games/certified-restaurants/sources.json": [
    "bae345ecf3c2321a82c218813f9bf67df4443f38",
    "14e6846910d88c9eb146eb18dbbef71fa94e2efb"
  ],
  "games/certified-restaurants/world-restaurant-guide.js": [
    "5f52f0064f4aaedbe7d009b3fff8be3a7240d9e8",
    "3ed79890c9525238a8380751be8ae9cd2df9a94f"
  ],
  "ops/restaurant-region-audit-c2s53-20261129.json": [
    "cb4fe6ba9b7528b67fe04adb29c0af9d5dc86957",
    "5bbf54a1f4f3af94627fce075a78c7bb1043b99b"
  ],
  "ops/restaurant-region-audit-c2s54-20261211.json": [
    null,
    "7235081308881b7198e075e889c8297a7ea7a0de"
  ],
  "shared/games/world-game-assets.js": [
    "ba9dccfe28275e7de4e76b58243638dd9c0ffc55",
    "4878fe9b0e87841c85c33071bed09f5e4e6fe77c"
  ],
  "world.html": [
    "b2b1f9ce820cadb4337b9518e3a0a14498fe7e8d",
    "0876fa20c9560a712d95a44156e6e12a9ad1271d"
  ]
};
const hash=f=>{const b=fs.readFileSync(f);return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')};
for(const [f,[before]] of Object.entries(expected)){if(before?(!fs.existsSync(f)||hash(f)!==before):fs.existsSync(f))throw Error('Input blob mismatch: '+f)}
const d='games/certified-restaurants/',rev='20261211-restaurants-c2s54-gwangju1',date='2026-12-11',id='local-gwangju-c2s54-427',main='b4f445f347ae66ab1da36417ed2c5a3dab5d34e0',old='55ed7d6aa0718bb4cdab7f20bf801b0f47987dc2',url='https://tour.gwangju.go.kr/home/tour/info/food.cs?act=view&infoId=427&pageIndex=28&searchCondition=&searchKeyword=';
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
function write(f,j){fs.writeFileSync(f,JSON.stringify(j,null,2)+'\n')}
function replace(f,from,to){let s=fs.readFileSync(f,'utf8');if(s.split(from).length!==2)throw Error('Unexpected anchor '+f+' '+from);fs.writeFileSync(f,s.replace(from,to))}
const file=d+'official-gwangju-slot28.json',existing=read(file);
const row={"id":"local-gwangju-c2s54-427","name":"최다연샤브샤브","category":"한식","region":"광주","district":"서구","address":"전남광주통합특별시 서구 풍암1로21번길 3-16 1층(풍암동)","lat":null,"lng":null,"menu":["샤브샤브"],"guides":[{"provider":"local-guide","label":"광주관광 2024년 맛집 선정 이력","year":2024,"yearType":"selection","sourceUrl":"https://tour.gwangju.go.kr/home/tour/info/food.cs?act=view&infoId=427","sourceName":"광주관광 오매광주 공식 추천식당","verifiedAt":"2026-12-11","status":"official_local_historical_selection","selectionCriteria":"관광 공식 2024년 맛집 표시; 현재 영업 또는 현행 블루리본·미쉐린 등급 확인 아님"}],"addressSourceUrl":"https://tour.gwangju.go.kr/home/tour/info/food.cs?act=view&infoId=427","addressSourceCheckedAt":"2026-12-11","addressCurrentOperatingStatus":"unverified"};
existing.updatedAt=date;existing.sourceUrls.push(row.addressSourceUrl);existing.sourceScope+='; 2026-12-11 2순환54회차 광주관광 2024년 맛집 선정 이력 1곳 추가(전수 아님)';existing.cycle2Slot54={cycle:2,slot:54,scheduledAtKST:"2026-11-23T06:00:00+09:00",checkedAt:date,addedRestaurantIds:[id],newRestaurantCount:1,modifiedRestaurantCount:0,coordinatesAdded:0,locationsExcluded:0,duplicateExcluded:["local-gwangju-1411"],unverified:["current operation","coordinates","full regional coverage"]};existing.restaurants.push(row);write(file,existing);
const sf=d+'sources.json',s=read(sf),before=structuredClone(s.coverage);if(before.uniqueRestaurants!==3802||before.regionalCounts['광주']!==87)throw Error('Coverage changed');
s.coverage.uniqueRestaurants++;s.coverage.providerCounts['local-guide']++;s.coverage.coordinatesMissing++;s.coverage.regionalCounts['광주']++;s.coverage.categoryCounts['한식']++;s.checkedAt=date;
const audit={id:rev,type:'scheduled_regional_municipal_listing',cycle:2,slot:54,checkedAt:date,sourceUrls:[url],scope:'광주 서구 최다연샤브샤브 공식 2024년 맛집 선정 이력과 주소 확인. 현재 영업·좌표·광주 전체 전수 미확인.',previousCoverage:before,currentCoverage:structuredClone(s.coverage),newRestaurantCount:1,modificationCount:0,guideAdditions:1,broadcastNewRestaurantCount:0,broadcastEnrichmentCount:0,coordinateAddedCount:0,locationExcludedCount:0,locationPending:1,locationPendingScope:'신규 1곳만',addedRestaurantIds:[id],enrichedRestaurantIds:[],note:'PR #1501 재개; Pages 및 실화면 검증 전 진도 미확정.'};
s.coverageAuditHistory.push(audit);s.latestCoverageAudit=audit;s.gwangjuCycle2Slot54={cycle:2,slot:54,checkedAt:date,sourceFile:file,sourceUrls:[url],addedCount:1,modifiedCount:0,coordinatesAdded:0,locationPending:1,addedRestaurantIds:[id],completeRegionalCollection:false,currentOperatingStatusVerified:false,auditSupplement:'ops/restaurant-region-audit-c2s54-20261211.json'};const orig=fs.readFileSync(sf,'utf8');fs.writeFileSync(sf,JSON.stringify(s)+(orig.endsWith('\n')?'\n':''));
replace(d+'app.js','official-gwangju-slot28.json?v=20261110-restaurants-c2s28-gwangju8-map1','official-gwangju-slot28.json?v='+rev);replace(d+'index.html','app.js?v=20261210-app-gps1','app.js?v='+rev);replace(d+'world-restaurant-guide.js','index.html?v=20261208-restaurants-c2s53-gunsan2','index.html?v='+rev);replace('game-release.json','20261210-rank-criteria1',rev);replace('shared/games/world-game-assets.js',"const revision='20261210-rank-criteria1'","const revision='"+rev+"'");replace('shared/games/world-game-assets.js',"restaurants:'1.13.22'","restaurants:'1.13.23'");replace('shared/games/world-game-assets.js','world-restaurant-guide.js?v=20261208-restaurants-c2s53-gunsan2','world-restaurant-guide.js?v='+rev);replace('world.html','world-game-assets.js?v=20261210-rank-criteria1','world-game-assets.js?v='+rev);
const ap='ops/restaurant-region-audit-c2s53-20261129.json',a=read(ap);a.status='merged_pages_success_live_screens_verified';a.lastLivePageVerified=true;a.livePageVerified=true;a.deploymentVerified=true;a.blockers=['광주 #1501 기존 병합 충돌 및 공통 회귀 검사 실패: 최신 main 기준 재개'];a.nextSlot=54;a.nextRegion='광주 서구 2/54 PR #1501';a.runReviews.push({checkedAtKST:date,main,cycle:2,slot:53,lastMergedSlot:53,lastMergedPR:1638,pagesRun:'https://github.com/ojjuda-note/ojjuda-note.github.io/actions/runs/48634609056',pagesStatus:'success',liveDataVerified:true,livePageVerified:true,livePageReview:'단독 및 아지트 iframe 실제 검색에서 군산아나고/이레식당 각각 1곳 및 군산시 모범음식점 지정 표시 확인, 검색 전 전국 3802곳. 좌표 미확인 유지.',newAdditionsThisRun:0,newModificationsThisRun:0,nextSlot:54,deploymentVerified:true});write(ap,a);
write('ops/restaurant-region-audit-c2s54-20261211.json',{schemaVersion:1,cycle:2,slot:54,checkedAtKST:date,baseMain:main,priorPrHead:old,pr:1501,status:'candidate_verified_pr_rebuild_pending_ci',lastCompletedSlot:53,lastCompletedRegion:'전북 군산시',lastCompletedPR:1638,lastCompletedPagesRun:'https://github.com/ojjuda-note/ojjuda-note.github.io/actions/runs/47919158771',priorLiveScreenVerified:true,candidateCount:1,candidateIds:[id],candidateDataPath:file,sourceUrls:[url],scope:'광주 서구 공식 선정 1곳 확인; 본목록 및 지역 sidecar JSON 배열에서 이름, 도로명, ID 대조. 광주 전수 아님.',rowsCompared:3802,duplicateMatches:0,proposedAdditions:1,proposedCorrections:0,deployedAdditions:0,deployedCorrections:0,pendingAdditions:1,projectedCoverage:s.coverage,coordinatesAdded:0,currentOperatingStatusVerified:false,livePageVerified:false,deploymentVerified:false,nextSlot:54,nextRegion:'광주 서구 PR #1501 최종 head 자동 Guide publication checks 확인 후 병합 및 실제 화면 확인; 완료 후 경북 2/55',extraAutomatedChecksRun:false});
const ex='features/date-guide/exclusions.json',exText=fs.readFileSync(ex,'utf8');if(exText.split('"checkedAt": "2026-12-10"').length!==7)throw Error('Unexpected exclusions');fs.writeFileSync(ex,exText.replaceAll('"checkedAt": "2026-12-10"','"checkedAt": "2026-12-11"'));
for(const [f,[,after]] of Object.entries(expected)){if(hash(f)!==after)throw Error('Output blob mismatch: '+f+' '+hash(f));console.log(f+' '+after)}
cp.execFileSync('git',['add','--',...Object.keys(expected)],{stdio:'inherit'});
