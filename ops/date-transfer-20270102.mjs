import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const spec=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const write=(p,o)=>fs.writeFileSync(p,JSON.stringify(o,null,2)+'\n');
for (const [p,sha] of Object.entries(spec.inputs)) if(execFileSync('git',['hash-object',p],{encoding:'utf8'}).trim()!==sha) throw Error('input blob mismatch '+p);
const pp='features/date-guide/places.json',wp='features/doori/walks.json',ap='ops/date-guide-audit.json',ep='features/date-guide/exclusions.json';
const places=read(pp),walks=read(wp),audit=read(ap);
const originalIds=new Set([...places.places,...walks.walks,...read('features/date-guide/drives.json').drives].map(r=>r.id));
if(audit.history.some(h=>h.id==='user-candidates-20270102'))throw Error('already recorded');
for(const {target,row} of spec.rows){if(originalIds.has(row.id))throw Error('ID collision '+row.id);(target==='p'?places.places:walks.walks).push(row);}
const writeData=()=>{places.updatedAt=spec.date;walks.updatedAt=walks.sourceCheckedAt=spec.date;places.coverageNote=places.coverageNote.replace(/\d+곳을 담았어요/,places.places.length+'곳을 담았어요');walks.coverageNote=walks.coverageNote.replace(/\d+곳을 담았어요/,walks.walks.length+'곳을 담았어요');write(pp,places);write(wp,walks);};
writeData();
const {validateRepository}=await import(pathToFileURL(path.resolve('features/date-guide/validate.mjs')));
const validate=(writeExclusions)=>{const r=validateRepository({checkedAt:spec.date,writeExclusions});if(!r.ok)throw Error(JSON.stringify(r));return r;};
validate(true);
const extras=read(ep).exclusions.filter(x=>!originalIds.has(x.id));
if(extras.length){const ids=new Set(extras.map(x=>x.id));places.places=places.places.filter(r=>!ids.has(r.id));walks.walks=walks.walks.filter(r=>!ids.has(r.id));for(const e of extras){const f=spec.findings.find(x=>x.placeId===e.id);if(!f)throw Error('unexpected exclusion');f.result='excluded';f.reason='검증기 교차 목록 중복: '+e.matchedName;f.catalogId=e.matchedId;delete f.placeId;}writeData();}
const final=validate(true);validate(false);
const counts={new:0,hold:0,existing:0,excluded:0},countsByRegion={};
for(const f of spec.findings){counts[f.result]++;const region=countsByRegion[f.region]??={new:0,hold:0,existing:0,excluded:0};region[f.result]++;if(f.result==='hold')audit.reviewQueue.push({name:f.name,region:f.region,candidateBatch:'user-candidates-20270102',lastAttemptAt:spec.date,reason:f.reason,candidateSourceUrl:f.candidateSourceUrl,sourceUrls:f.sourceUrls||[]});}
if(Object.values(counts).reduce((a,b)=>a+b,0)!==106)throw Error('unexpected total');
audit.history.push({id:'user-candidates-20270102',date:spec.date,kind:'user-candidates',scope:'1/2 첨부 106개 전국 후보를 기존 데이트·산책·드라이브·맛집·축제와 대조.',sourceDocument:'daejeon-date-list(20270102-113531).md',sourceCommit:spec.base,counts,countsByRegion,addedPlaceIds:spec.findings.filter(f=>f.result==='new').map(f=>f.placeId),existingPlaceIds:spec.findings.filter(f=>f.result==='existing').map(f=>f.placeId),duplicateCatalogIds:spec.findings.filter(f=>f.result==='excluded').map(f=>f.catalogId),findings:spec.findings});audit.lastReviewDate=spec.date;write(ap,audit);
console.log(JSON.stringify({counts,visible:final.visibleCount,excluded:final.excludedCount,raw:final.counts,extraDuplicates:extras}));
