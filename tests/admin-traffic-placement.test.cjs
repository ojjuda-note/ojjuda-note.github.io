const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname,'..');
const world = fs.readFileSync(path.join(root,'world.html'),'utf8');
const visitors = fs.readFileSync(path.join(root,'admin/visitors.js'),'utf8');

const workspace = fs.readFileSync(path.join(root,'admin/service-workspace.mjs'),'utf8');
const common = fs.readFileSync(path.join(root,'admin/service-workspace-common.mjs'),'utf8');

assert.doesNotMatch(world,/world-admin-visitors|OjjudaAdminVisitors/);
assert.equal((workspace.match(/OjjudaAdminVisitors\.mount/g)||[]).length,1);
assert.match(workspace,/if \(tab === 'visitors'\) return window\.OjjudaAdminVisitors\.mount/);
assert.doesNotMatch(visitors,/compact\s*=\s*false|if\s*\(compact\)/);
assert.match(common,/admin_overview/);
assert.match(common,/admin_log_list/);
console.log('PASS: the dedicated visitor screen and separate overview');
