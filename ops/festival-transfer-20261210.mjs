import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const patch=JSON.parse(fs.readFileSync('ops/festival-transfer-20261210.json','utf8'));
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
if (git('rev-parse','HEAD^')!==patch.base) throw Error('Wrong base');
for (const [path,sha] of Object.entries(patch.inputs)) if(git('hash-object',path)!==sha) throw Error('Input blob mismatch '+path);
const path='games/festival-schedule/events.json';
const data=JSON.parse(fs.readFileSync(path,'utf8'));
for (const event of patch.additions) {if(data.events.some(e=>e.id===event.id)) throw Error('Duplicate ID '+event.id);data.events.push(event);}
data.updatedAt=patch.day;
fs.writeFileSync(path,JSON.stringify(data,null,2)+'\n');
if(git('hash-object',path)!==patch.expected[path]) throw Error('Event output mismatch');
execFileSync('node',['features/date-guide/validate.mjs','--write-exclusions'],{stdio:'inherit'});
for(const [p,sha] of Object.entries(patch.expected)) if(git('hash-object',p)!==sha) throw Error('Output blob mismatch '+p);
git('add',...Object.keys(patch.expected));
git('-c','user.name=github-actions[bot]','-c','user.email=41898282+github-actions[bot]@users.noreply.github.com','commit','-m','Materialize verified festival catalog and exclusions');
git('push','origin','HEAD:refs/heads/transfer/festival-20261210-once');
console.log(JSON.stringify({commit:git('rev-parse','HEAD'),blobs:patch.expected}));
