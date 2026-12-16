const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function scopeAndMenu() {
  const window={document:{addEventListener(){}}};
  for (const file of ['admin/service-scope.js','admin/navigation.js']) vm.runInNewContext(read(file),{window});
  return {scope:window.OjjudaAdminScope,menu:window.OjjudaAdminNavigation};
}
test('every current tab is either shared by all services or dedicated to exactly one service',()=>{
  const {scope,menu}=scopeAndMenu();
  const services=Object.keys(scope.services);
  const expected={
    agit:['messages','groups','outing-review','photo-stages','drinking-prompts','fortune-purchases','trash-messages','assets'],
    park:['cards','risk','map','note-users','spam','trash-cards'],
    focus:['focus-review'],
    pajang:['pajang-answers','pajang-catalog','pajang-assessments','pajang-questions','pajang-chats','pajang-characters']
  };
  const registered=new Set([...menu.GROUPS.flatMap(group=>group.items.map(([,tab])=>tab)), 'rewards', 'focus-review']);
  const classified=new Set([...scope.common,...Object.values(scope.dedicated).flat()]);
  assert.deepEqual([...classified].sort(),[...registered].sort(),'new registry tabs must be assigned a service scope');
  for(const service of services){
    assert.deepEqual(Array.from(scope.dedicated[service]),expected[service]);
    for(const tab of registered){
      const allowed=services.filter(candidate=>scope.allows(candidate,tab));
      assert.deepEqual(allowed,scope.common.includes(tab)?services:[scope.owner(tab)],tab);
    }
  }
  for(const invalid of ['',null,undefined,'constructor','__proto__',{},['park']]){
    assert.equal(scope.valid(invalid),false);
    assert.equal(scope.normalize(invalid),'agit');
  }
  assert.equal(scope.owner('pajang-assessments'),'pajang');
  assert.equal(scope.allows('pajang','pajang-assessments'),true);
  for(const service of ['agit','park'])assert.equal(scope.allows(service,'pajang-assessments'),false,
    'the assessment workspace must not leak into another service');
});
