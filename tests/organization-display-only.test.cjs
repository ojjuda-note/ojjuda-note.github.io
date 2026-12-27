'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(base,file),'utf8');

test('Member settings use public guides and app links while administration retains the organization chart',()=>{
 const world=read('world.html');
 assert.ok(world.includes('/guide.html?from=my'));
 assert.ok(!world.includes('/features/organization/?from=agit'));
 assert.ok(!world.includes('ojjuda-creator-entry'));
 for(const file of ['park/index.html','park/integration.js']){
  assert.ok(!read(file).includes('/features/organization/?from=park'),file+' preserves the current Park cleanup');
 }
 const settings=read('features/pajang/src/app/account-settings.tsx');
 assert.ok(!settings.includes('/features/organization/?from=pajang'));
 assert.ok(settings.includes('오쭈다 소개팅 · 현재 앱'));
 assert.ok(settings.includes('오쭈다 라운지'));
 const page=read('features/organization/index.html');
 assert.ok(page.includes('page.js?'));
 assert.ok(page.includes('chart.js?'));
 assert.ok(!page.includes('http-equiv="refresh"'));
 assert.ok(read('admin/operations.html').includes('operations.js?'));
 assert.ok(read('admin/app.js').includes('/admin/operations.html'));
});

test('organization goal chips come from company_goal data with the current December target as fallback',()=>{
 const chart=read('features/organization/chart.js');
 assert.ok(chart.includes('companyGoalChips(payload.company_goal)'));
 assert.ok(chart.includes('GOAL_FALLBACK'));
 assert.ok(chart.includes('테스터 12명·14일'));
 assert.ok(chart.includes('6개 앱 프로덕션 출시'));
 assert.ok(!chart.includes("'회원가입 '"));
 assert.ok(!chart.includes("'Play 스토어 등록'"));
 const publicData=JSON.parse(read('features/organization/organization.json'));
 assert.deepEqual(publicData.company_goal.chips,['테스터 12명·14일','6개 앱 프로덕션 출시']);
});

test('organization chart has no department AI assignment connection',()=>{
 const chart=read('features/organization/chart.js');
 const publicData=JSON.parse(read('features/organization/organization.json'));
 assert.ok(Array.isArray(publicData.organization.headquarters));
 assert.ok(publicData.organization.headquarters.length>0);
 assert.equal(Object.hasOwn(publicData,'ai_assignments'),false);
 assert.doesNotMatch(chart,/assignedAgent|departmentAgents|ai_assignments|assignment_status/);
 assert.ok(read('admin/operations.js').includes("rpc('admin_organization_read')"));
});

test('public organization lists the live services and drops the retired ones',()=>{
 const publicData=JSON.parse(read('features/organization/organization.json'));
 const text=JSON.stringify(publicData.organization);
 for(const live of ['바이오리듬','오늘의 운세','오쭈다 나들이','데이트 장소','라운지','마음','소개팅','건강노트','별밤','카메라','테스터','G2 스마트글라스','막고']){
  assert.ok(text.includes(live),'조직도에 '+live+'가 있어야 합니다');
 }
 for(const gone of ['오쭈다 같이','사주','타로','궁합','팬페이지','세븐포커']){
  assert.ok(!text.includes(gone),'삭제된 '+gone+'가 조직도에 남아 있습니다');
 }
});
