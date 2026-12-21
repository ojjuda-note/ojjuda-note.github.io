const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../features/lifetime/health/device.mjs');
const t=s=>Date.parse('2026-12-'+s+':00+09:00');
const now=t('21T18:00');
const night=[t('20T23:30'),t('21T07:00')];
test('overnight estimates use the Korean wake date and merge overlap',async()=>{
 const {sleepDays}=await load();
 const [day]=sleepDays([night,night,[t('21T06:00'),t('21T07:10')]],now);
 assert.deepEqual([day.d,day.bed,day.wake,day.v],['2026-12-21','23:30','07:10',460]);
});
test('separate sleeps do not count awake gaps or create one false bedtime',async()=>{
 const {sleepDays}=await load();
 const [day]=sleepDays([[t('21T13:00'),t('21T13:30')],night],now);
 assert.equal(day.v,480);assert.equal(day.bed,undefined);assert.equal(day.wake,undefined);
});
test('missing, invalid, future and stale events are ignored',async()=>{
 const {sleepDays}=await load();
 assert.deepEqual(sleepDays([null,[now,now],[now-60000,now+1],[0,100000],['1','2'],[now-86400001,now]],now),[]);
 assert.deepEqual(sleepDays(undefined,now),[]);
});
test('manual entries and hidden dates take precedence, updates are idempotent',async()=>{
 const {sleepDays,withSleep}=await load();
 const a=sleepDays([night],now),m={d:a[0].d,k:'sleep',v:380};
 assert.deepEqual(withSleep([m],a),[m]);
 assert.deepEqual(withSleep(a,a),a);
 assert.deepEqual(withSleep(a,[]),[]);
 assert.deepEqual(withSleep(a,a,[m.d]),[]);
});
