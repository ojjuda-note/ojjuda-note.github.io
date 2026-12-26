const fs=require('fs'),cp=require('child_process'),crypto=require('crypto');
const prior='6a78f54a4eb80a0e0c86eaec46f89b7320dfe0da',latest='3f27235d6e7e24157a51f768cd18e139967bd3d5',dir='games/festival-schedule/',eventFile=dir+'events.json',regFile=dir+'registrations.js',htmlFile=dir+'index.html',auditFile='ops/festival-candidate-audit-20261226.json';
function read(ref,file){return cp.execFileSync('git',['show',ref+':'+file],{encoding:'utf8',maxBuffer:16*1024*1024});}
const old=JSON.parse(read(prior,eventFile)),cur=JSON.parse(read(latest,eventFile)),audit=JSON.parse(read(prior,auditFile)),currentIds=new Set(cur.events.map(e=>e.id)),oldIds=new Set(old.events.map(e=>e.id)),base=cur.events.length;
const editIds=audit.findings.filter(x=>x.decision==='update').map(x=>x.id),newIds=audit.findings.filter(x=>x.decision==='new').map(x=>x.id);
if(base!==1162||newIds.length!==15||editIds.length!==3||newIds.some(id=>currentIds.has(id)))throw Error('unexpected base or overlap');
for(const id of editIds){const idx=cur.events.findIndex(e=>e.id===id);if(idx<0)throw Error(id);cur.events[idx]=old.events.find(e=>e.id===id);}
for(const id of newIds){const e=old.events.find(e=>e.id===id);if(!e)throw Error(id);cur.events.push(e);}
cur.updatedAt='2026-12-26';fs.writeFileSync(eventFile,JSON.stringify(cur,null,2)+'\n');
const parts=read(latest,regFile).split('/* registrations */'),groups=JSON.parse(parts[1]),oldGroups=JSON.parse(read(prior,regFile).split('/* registrations */')[1]),known=new Set(Object.values(groups).flat());
const concurrent=cur.events.filter(e=>!oldIds.has(e.id)&&!known.has(e.id)).map(e=>e.id).sort();
if(concurrent.length!==11)throw Error('unexpected concurrent registration count '+concurrent.length);
const concurrentStamp=String(Date.parse('2026-12-26T00:07:07Z')/1000);
groups[concurrentStamp]=[...(groups[concurrentStamp]||[]),...concurrent];concurrent.forEach(id=>known.add(id));
for(const [stamp,ids] of Object.entries(oldGroups)){const pending=ids.filter(id=>newIds.includes(id)&&!known.has(id));if(pending.length){groups[stamp]=[...(groups[stamp]||[]),...pending];pending.forEach(id=>known.add(id));}}
if(newIds.some(id=>!known.has(id)))throw Error('missing new registration');
const registration=parts[0]+'/* registrations */'+JSON.stringify(groups).replaceAll('],','],\n')+'/* registrations */'+parts[2];
const cache=crypto.createHash('sha256').update(registration).digest('hex').slice(0,12);fs.writeFileSync(regFile,registration);fs.writeFileSync(htmlFile,read(latest,htmlFile).replace(/registrations\.js\?v=[\w-]+/,'registrations.js?v='+cache));
audit.baseCommit=latest;audit.scope+=' Concurrent #2263: distinct 11 records retained; first-registration metadata backfilled from verified main merge timestamp. No change to older registrations.';
audit.counts.baseline=base;audit.counts.total=cur.events.length;audit.counts.remainingUnmapped=cur.events.filter(e=>e.status==='scheduled'&&e.end>='2026-12-26'&&e.lat==null).length;
audit.concurrent={pullRequest:2263,mergeCommit:latest,mergedAt:'2026-12-26T00:07:07Z',preservedIds:concurrent};
fs.writeFileSync(auditFile,JSON.stringify(audit,null,2)+'\n');
console.log(JSON.stringify({counts:audit.counts,concurrentRegistrations:concurrent.length,cache}));
