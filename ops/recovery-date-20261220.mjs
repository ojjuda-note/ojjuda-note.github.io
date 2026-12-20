import fs from 'node:fs';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
const unpack = p => p.rows.map(r=>Object.fromEntries(r.flatMap((v,i)=>v<0?[]:[[p.keys[i],p.values[v]]])));
const batches=process.argv.slice(2).map(p=>JSON.parse(fs.readFileSync(p,'utf8')));
const {date,epoch,sourceCommit}=batches[0];
const findings=batches.flatMap(b=>unpack(b.results));
const newRecords=batches.flatMap(b=>unpack(b.recs).map(({dataset,...record})=>({dataset,record})));
const files={places:'features/date-guide/places.json',walks:'features/doori/walks.json'};
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const write=(p,j)=>fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');
const added=[];
for (const [key,path] of Object.entries(files)) {
 const doc=read(path), current=new Set(doc[key].map(r=>r.id));
 for (const {dataset,record} of newRecords) if (dataset===key) {
  if(current.has(record.id)) throw Error('Already exists '+record.id);
  doc[key].push(record); added.push(record.id); current.add(record.id);
 }
 doc.updatedAt=date; if(key==='walks')doc.sourceCheckedAt=date;write(path,doc);
}
const regs='features/date-guide/registrations.js';
let reg=fs.readFileSync(regs,'utf8');
let match=reg.match(/\/\* registrations \*\/([\s\S]*?)\/\* registrations \*\//);
if(!match)throw Error('registrations format');
const groups=JSON.parse(match[1]); if(groups[epoch])throw Error('registration timestamp collision'); 
groups[epoch]=added.slice().sort();
const serialized='{'+Object.entries(groups).map(([k,v])=>JSON.stringify(k)+':'+JSON.stringify(v)).join(',\n')+'}';
reg=reg.replace(match[0],'/* registrations */'+serialized+'/* registrations */');
fs.writeFileSync(regs,reg);
const html='date/index.html';const cache=crypto.createHash('sha256').update(reg).digest('hex').slice(0,12);
fs.writeFileSync(html,fs.readFileSync(html,'utf8').replace(/registrations\.js\?v=[a-z0-9]+/,'registrations.js?v='+cache));
execFileSync('node',['features/date-guide/validate.mjs','--write-exclusions'],{stdio:'inherit'});
const exc=read('features/date-guide/exclusions.json');
const exclusions=new Set((exc.excludedIds||exc.exclusions||exc.excluded||[]).map(x=>typeof x==='string'?x:x.id));
const auditPath='ops/date-guide-audit.json';const audit=read(auditPath);
for(const f of findings) if(f.decision==='new'&&f.placeIds.some(id=>exclusions.has(id))){f.result+=' 자동 중복 대조에서 공개 제외됨.';f.decision='cross-catalog';}
const counts=Object.fromEntries([...new Set(findings.map(f=>f.decision))].map(k=>[k,findings.filter(f=>f.decision===k).length]));
const byBatch=Object.fromEntries(['2026-12-18','2026-12-19'].map(b=>[b,Object.fromEntries([...new Set(findings.map(f=>f.decision))].map(k=>[k,findings.filter(f=>f.batch===b&&f.decision===k).length]))]));
const id='user-candidates-20261218-19-backlog-20261220';
if(audit.history.some(f=>f.id===id)) throw Error('audit exists');
audit.history.push({id,date,kind:'user-candidate-review',scope:'12/18 90곳·12/19 131곳 전체 대조 (12/18 기존 5곳 재등록 없음)',sourceDocument:'daejeon-date-list(7).md',sourceCommit,addedPlaceIds:added,updatedPlaceIds:[],excludedPlaceIds:added.filter(x=>exclusions.has(x)),counts:{candidateTotal:findings.length,...counts,byBatch},findings,photoReview:'실제 장소 사진의 재이용 권리 확인이 끝나지 않아 신규 사진을 복사하지 않음. 공식 안내 링크 보존.',remaining:'공식 주소나 현재 운영을 충분히 확인하지 못한 hold 후보는 이후 재점검. 기간 한정 행사는 축제 목록에서 관리.',localValidation:'카탈로그 원본과 중복 제외 재생성, 공개 데이터 검증.'});
audit.lastReviewDate=date;write(auditPath,audit);