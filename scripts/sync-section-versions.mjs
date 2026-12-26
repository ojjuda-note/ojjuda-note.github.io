// Embed the release manifests into the shell so its installed versions remain
// known even when the network is offline or a newer manifest is published.
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=process.argv[2]||fileURLToPath(new URL('../',import.meta.url));
const page=resolve(root,'world.html');
const source=readFileSync(page,'utf8');
let html=source;
for(const [path,field] of [
  ['version.json',/(var Go=")[^"]+(")/],
  ['features/arcade/version.json',/(arcade:\{name:'오락실',version:')[^']+(')/],
  ['park/version.json',/(park:\{name:'오쭈다 마음',version:')[^']+(')/]
]){
  const {version}=JSON.parse(readFileSync(resolve(root,path),'utf8'));
  if(typeof version!=='string'||!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[\da-z-]+(?:\.[\da-z-]+)*)?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i.test(version))throw Error('Invalid release version in '+path);
  if(!field.test(html))throw Error('Missing installed version for '+path);
  html=html.replace(field,(_,before,after)=>before+version+after);
}
if(html!==source)writeFileSync(page,html);

// Feedback must identify the Park page that the member actually loaded. Embed
// the release at build time instead of fetching a possibly newer manifest.
const parkPage=resolve(root,'park/index.html');
if(existsSync(parkPage)){
  const {version}=JSON.parse(readFileSync(resolve(root,'park/version.json'),'utf8'));
  const source=readFileSync(parkPage,'utf8');
  const meta=/<meta\s+name="ojjuda-app-version"\s+content="[^"]*"\s*\/?>/;
  const tag=`<meta name="ojjuda-app-version" content="${version}">`;
  const updated=meta.test(source)?source.replace(meta,tag):source.replace('</head>',`  ${tag}\n</head>`);
  if(updated!==source)writeFileSync(parkPage,updated);
}

// Both withdrawal screens and the deferred Agit panel must load the same cleanup rules.
if (process.argv[2] && existsSync(resolve(root,'features/account/account-deletion.js'))) {
  const tag=createHash('sha256').update(readFileSync(resolve(root,'features/account/account-deletion.js'))).digest('hex').slice(0,12);
  for(const path of ['world.html','park/index.html','app/world/world-deferred-features.js']) {
    const file=resolve(root,path);
    if(!existsSync(file))continue;
    const source=readFileSync(file,'utf8');
    const updated=source.replace(/(\/features\/account\/account-deletion\.js\?v=)[^"'\s]+/g,(_,prefix)=>prefix+tag);
    if(updated!==source)writeFileSync(file,updated);
  }
}

// Changing a deferred dependency must also invalidate the small panel loader.
if (process.argv[2] && existsSync(resolve(root,'app/world/world-deferred-features.js'))) {
  const tag=createHash('sha256').update(readFileSync(resolve(root,'app/world/world-deferred-features.js'))).digest('hex').slice(0,12);
  const source=readFileSync(page,'utf8');
  const updated=source.replace(/(\/app\/world\/world-deferred-features\.js\?v=)[^"'\s]+/g,(_,prefix)=>prefix+tag);
  if(updated!==source)writeFileSync(page,updated);
}

// Refresh the loader key in the dedicated administrator build.
if (process.argv[2] && existsSync(resolve(root,'admin/world-admin-loader.js'))) {
  const tag=createHash('sha256').update(readFileSync(resolve(root,'admin/world-admin-loader.js'))).digest('hex').slice(0,12);
  const file=resolve(root,'admin/index.html');
  const source=readFileSync(file,'utf8');
  const loader=/((?:\/admin\/)?world-admin-loader\.js\?v=)[^"'\s]+/g;
  if([...source.matchAll(loader)].length!==1)throw Error('Expected one administrator loader in admin/index.html');
  const updated=source.replace(loader,(_,prefix)=>prefix+tag);
  if(updated!==source)writeFileSync(file,updated);
}
