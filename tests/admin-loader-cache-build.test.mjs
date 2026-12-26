import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const script=fileURLToPath(new URL('../scripts/sync-section-versions.mjs',import.meta.url));
function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'pajang-admin-cache-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  for(const directory of ['features/arcade','park','admin'])mkdirSync(join(root,directory),{recursive:true});
  for(const file of ['version.json','features/arcade/version.json','park/version.json'])
    writeFileSync(join(root,file),JSON.stringify({version:'1.2.3'}));
  writeFileSync(join(root,'world.html'),`<script>var Go="1.2.3";const releases={arcade:{name:'오락실',version:'1.2.3'},park:{name:'오쭈다 마음',version:'1.2.3'}};</script>
<script src="/other.js?v=keep" defer></script>`);
  writeFileSync(join(root,'admin/index.html'),'<script src="world-admin-loader.js?v=old-standalone" defer></script>');
  writeFileSync(join(root,'admin/world-admin-loader.js'),'// First administrator release\n');
  return root;
}

test('the dedicated administrator entrance uses the exact loader digest',t=>{
  const root=fixture(t),loader=join(root,'admin/world-admin-loader.js');
  const build=()=>execFileSync(process.execPath,[script,root]);
  const digest=()=>createHash('sha256').update(readFileSync(loader)).digest('hex').slice(0,12);
  const key=()=>readFileSync(join(root,'admin/index.html'),'utf8').match(/world-admin-loader\.js\?v=([^"']+)/)[1];
  build();
  const first=digest();
  assert.equal(key(),first);
  assert.doesNotMatch(readFileSync(join(root,'world.html'),'utf8'),/world-admin-loader/);
  assert.match(readFileSync(join(root,'world.html'),'utf8'),/other\.js\?v=keep/);
  build();assert.equal(key(),first);
  writeFileSync(loader,'// Updated question management dependencies\n');
  build();assert.notEqual(digest(),first);assert.equal(key(),digest());
});

test('a missing or duplicated administrator loader fails the publication build',t=>{
  const root=fixture(t),entry=join(root,'admin/index.html');
  writeFileSync(entry,'<main>Missing loader</main>');
  assert.throws(()=>execFileSync(process.execPath,[script,root],{stdio:'pipe'}),/Expected one administrator loader/);
  writeFileSync(entry,'<script src="world-admin-loader.js?v=a"></script><script src="world-admin-loader.js?v=b"></script>');
  assert.throws(()=>execFileSync(process.execPath,[script,root],{stdio:'pipe'}),/Expected one administrator loader/);
});
