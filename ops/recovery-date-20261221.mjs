import fs from 'node:fs';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {validateRepository} from '../features/date-guide/validate.mjs';
const require=createRequire(import.meta.url);
const model=require('../features/date-guide/model.js');
const files={p:'features/date-guide/places.json',w:'features/doori/walks.json',d:'features/date-guide/drives.json',e:'features/date-guide/exclusions.json',a:'ops/date-guide-audit.json',r:'features/date-guide/registrations.js',h:'date/index.html'};
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const save=(f,o)=>fs.writeFileSync(f,JSON.stringify(o,null,2)+'\n');
const date='2026-12-21', base='2d754974be16e362028beee4e4a80478fbff6338';
const p=read(files.p),w=read(files.w),a=read(files.a),d=read(files.d);
const auditRaw=fs.readFileSync(files.a,'utf8'),initialQueue=a.reviewQueue.length,initialHistory=a.history.length;
const originalIds=new Set([...p.places,...w.walks,...d.drives].map(x=>x.id));
const stamp='1797853545';
const findings=[],added=[],existing=[],excluded=[],countsByDay={};
const names={'20-81':'글라이드엑스 아이스링크','20-111':'바운스 유니버스 부산','20-119':'4233 마음센터 광안리','21-38':'송해온 해수온천','21-200':'놀팍 안동','21-207':'군파크 루지','21-224':'제주맥주 양조장'};
const knownSchedule={'20-18':'09:30~17:30, 월요일·신정·명절 당일 휴관 안내.','21-228':'목요일 정기휴무, 사전 예약제. 공휴일은 전화 확인.','21-241':'기상 상황에 따라 운영이 변경될 수 있으므로 방문 전 공식 운항 안내 확인.'};
function srcName(url) {
 const host=new URL(url).hostname;
 if(host.includes('visitkorea'))return '한국관광공사';
 if(host.includes('visitjeju'))return '제주 공식 관광정보 비짓제주';
 if(host.endsWith('.go.kr') || host.endsWith('.kr')&&['isum.incheon.go.kr','itour.incheon.go.kr'].includes(host))return '공공기관 공식 안내';
 if(host.includes('foresttrip'))return '산림휴양 통합예약 숲나들e';
 return '시설 운영기관 공식 안내';
}
for (const [day,file,n] of [[20,process.argv[2],121],[21,process.argv[3],249]]) {
 const rows=read(file);if(rows.length!==n)throw Error('batch size');
 const counts={new:0,existing:0,excluded:0,hold:0};countsByDay[day]=counts;
 for(const [i,name,region,candidateUrl,decision,...rest] of rows){
  const key=day+'-'+i;
  counts[decision]++;
  const f={name,region,reviewedAt:date,decision,batch:'2026-12-'+day,candidateOrdinal:i,candidateUrl};
  if(decision==='new'){
   const [city,address,summary,kind,sourceUrl]=rest;
   const id='date-user-202612'+day+'-'+String(i).padStart(3,'0');
   if(originalIds.has(id)||added.includes(id))throw Error('ID collision '+id);
   const record={id,name:names[key]||name,region,city,address,lat:null,lng:null,summary,category:kind==='walk'?'trail':kind,status:'active',indoor:kind==='walk'?false:null,reservation:key==='21-228'?'required':'unknown',bookingNote:'예약·입장 조건은 공식 안내를 확인해 주세요.',priceNote:'',accessNote:'공식 수치 좌표 미확인으로 지도 이동 경로 계산에 포함하지 않아요.',parkingStatus:'unknown',parkingNote:'',scheduleNote:knownSchedule[key]||'방문 전 운영 일정 및 이용 조건을 공식 안내에서 확인해 주세요.',sourceUrl,sourceName:srcName(sourceUrl),sourceCheckedAt:date,verificationSources:[sourceUrl],suggestedStayMinutes:60,durationNote:'코스 편성을 위한 계획값이며 실제 이용시간과 다를 수 있어요.',tags:[kind==='walk'?'산책':kind==='cafe'?'카페':'체험·문화',region]};
   if(kind==='walk'){record.kind='walk';record.geoApprox=false;w.walks.push(record);}else p.places.push(record);
   added.push(id);f.placeIds=[id];f.result='공식 상세에서 장소와 주소 확인. 미확인 좌표·사진 권리·세부 이용조건 보류.';
   f.sourceChecks=[{url:sourceUrl,checkedAt:date,access:'direct-read'}];
  }else if(decision==='existing'){
   const [id]=rest;if(!originalIds.has(id))throw Error('existing ID not found '+id);
   existing.push(id);f.placeIds=[id];f.result='기존 목록 동일 시설과 대조. 재등록하지 않고 기존 상태 유지.';
  }else if(decision==='excluded'){
   const [id]=rest;excluded.push(id);f.matchedId=id;f.result='기존 축제·행사 또는 행사장과 중복. 데이트 목록 별도 등록 제외.';
  }else{
   f.result='후보 검색은 수행했으나 해당 지점의 공식 운영 안내·주소·상설 여부 또는 중복 여부를 확정하지 못함. 공개 등록 보류.';
   f.sourceChecks=[{url:candidateUrl,checkedAt:date,access:'candidate-reference-only'}];
   if(!a.reviewQueue.some(q=>q.name===name&&q.region===region))a.reviewQueue.push({name,region,candidateBatch:'user-candidates-202612'+day,lastAttemptAt:date,reason:f.result,sourceUrl:candidateUrl});
  }
  findings.push(f);
 }
}
p.updatedAt=date;w.updatedAt=date;w.sourceCheckedAt=date;
save(files.p,p);save(files.w,w);
let result=validateRepository({writeExclusions:true,checkedAt:date});if(!result.ok)throw Error(result.errors.join('\n'));
const visible=model.normalizeCatalog(p,d,w,{exclusions:read(files.e)}).places;
const pCount=visible.filter(x=>['unique','cafe'].includes(x.category)).length;
const wCount=visible.filter(x=>x.category==='walk').length;
p.coverageNote=p.coverageNote.replace(/\d+곳을 담았어요/,pCount+'곳을 담았어요');
w.coverageNote=w.coverageNote.replace(/\d+곳을 담았어요/,wCount+'곳을 담았어요');
save(files.p,p);save(files.w,w);
result=validateRepository({writeExclusions:true,checkedAt:date});if(!result.ok)throw Error(result.errors.join('\n'));
const visibleIds=new Set(model.normalizeCatalog(p,d,w,{exclusions:read(files.e)}).places.map(x=>x.id));
const excludedNew=added.filter(x=>!visibleIds.has(x));if(excludedNew.length)throw Error('newly excluded '+excludedNew.join(','));
let reg=fs.readFileSync(files.r,'utf8');
reg=reg.replace(/(\/\* registrations \*\/)([\s\S]*?)(\/\* registrations \*\/)/,(_,lhs,json,rhs)=>{const groups=JSON.parse(json);if(groups[stamp])throw Error('registration stamp collision');return lhs+json.replace(/}\s*$/,','+'\n'+JSON.stringify(stamp)+':'+JSON.stringify(added)+'}\n')+rhs;});
fs.writeFileSync(files.r,reg);
let html=fs.readFileSync(files.h,'utf8').replace(/registrations\.js\?v=[a-z0-9]+/,'registrations.js?v='+crypto.createHash('sha256').update(reg).digest('hex').slice(0,12));fs.writeFileSync(files.h,html);
a.lastReviewDate=date;
a.history.push({id:'user-candidates-20261220-21-backlog-20261221',date,kind:'user-candidate-review',scope:'12/20 121곳 및 12/21 249곳 전체 후보 공식 검색·운영 자료 대조',sourceDocument:'daejeon-date-list(9).md',sourceCommit:base,counts:{new:added.length,existing:existing.length,excluded:excluded.length,hold:findings.filter(x=>x.decision==='hold').length},countsByDay,addedPlaceIds:added,updatedPlaceIds:[],excludedPlaceIds:[],duplicateCatalogIds:excluded,existingPlaceIds:existing,findings});
function appendArray(raw,key,items){
 if(!items.length)return raw;
 const start=raw.indexOf('[',raw.indexOf(JSON.stringify(key)+':'));
 let depth=0,quote=false,escape=false,end=-1;
 for(let i=start;i<raw.length;i++){const ch=raw[i];if(quote){if(escape)escape=false;else if(ch==='\\')escape=true;else if(ch==='"')quote=false;continue;}if(ch==='"'){quote=true;continue;}if(ch==='['||ch==='{')depth++;else if(ch===']'||ch==='}')if(--depth===0){end=i;break;}}
 if(end<0)throw Error('cannot locate '+key);
 const before=raw.slice(0,end).trimEnd();
 const suffix=items.map(x=>JSON.stringify(x,null,2).split('\n').map(l=>'    '+l).join('\n')).join(',\n');
 return before+(before.endsWith('[')?'':',')+'\n'+suffix+'\n  '+raw.slice(end);
}
let auditOut=appendArray(auditRaw,'reviewQueue',a.reviewQueue.slice(initialQueue));
auditOut=appendArray(auditOut,'history',a.history.slice(initialHistory));
auditOut=auditOut.replace(/("lastReviewDate":\s*)"[^"]+"/,'$1"'+date+'"');
const parsed=JSON.parse(auditOut);if(JSON.stringify(parsed)!==JSON.stringify(a))throw Error('audit changed unexpectedly');
fs.writeFileSync(files.a,auditOut);
result=validateRepository({checkedAt:date});if(!result.ok)throw Error(result.errors.join('\n'));console.log(JSON.stringify({countsByDay,total:result.visibleCount,added:added.length,excluded:result.excludedCount}));
