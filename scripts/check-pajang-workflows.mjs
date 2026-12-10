import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

// Check source commands only. Generated build outputs and artifact directories
// are deliberately not treated as checked-in inputs.
export function sourceReferences(source){
  const commands=source.replace(/^\s*#.*$/gm,'');
  const refs=new Set([...commands.matchAll(/\b(?:tests|scripts|ops)\/[\w./*?-]+/g)]
    .map(match=>match[0]).filter(name=>/\.(?:cjs|mjs|js|py|\*)$/.test(name)));
  for(const match of commands.matchAll(/(?:^|\s)-s\s+(tests(?:\/[\w/-]+)?)\s+-p\s+['"]([^'"]+)['"]/g)){
    refs.add(`${match[1]}/${match[2]}`);
  }
  return [...refs].sort();
}

function globPattern(value){
  let result='';
  for(let i=0;i<value.length;i++){
    const char=value[i];
    if(char==='*'){
      if(value[i+1]==='*'){result+='.*';i++;}
      else result+='[^/]*';
    }else if(char==='?')result+='[^/]';
    else result+=char.replace(/[\\^$.*+?()[\]{}|]/g,'\\$&');
  }
  return new RegExp(`^${result}$`);
}

export function missingReferences(source,files){
  const available=[...files];
  return sourceReferences(source).filter(name=>{
    const pattern=globPattern(name);
    return !available.some(file=>pattern.test(file));
  });
}

export function checkPajangWorkflows(directory=root){
  // Git knows about sparse-checkout inputs, while explicit deletions must fail.
  const listing=args=>execFileSync('git',['ls-files','-z',...args],{cwd:directory,encoding:'utf8'}).split('\0').filter(Boolean);
  const deleted=new Set(listing(['--deleted']));
  const files=new Set(listing(['--cached','--others','--exclude-standard']).filter(file=>!deleted.has(file)));
  const workflows=readdirSync(path.join(directory,'.github/workflows')).filter(name=>/^pajang-.*\.ya?ml$/.test(name));
  const errors=[];
  let checked=0;
  for(const name of workflows){
    const source=readFileSync(path.join(directory,'.github/workflows',name),'utf8');
    checked+=sourceReferences(source).length;
    for(const missing of missingReferences(source,files))errors.push(`${name}: missing source input ${missing}`);
  }
  if(errors.length)throw new Error(errors.join('\n'));
  return {workflows:workflows.length,references:checked};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const result=checkPajangWorkflows();
    console.log(`Verified ${result.references} source references across ${result.workflows} Pajang workflows.`);
  }catch(error){console.error(error.message);process.exitCode=1;}
}
