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
test('awake minutes are removed once and a corrected total stays editable',async()=>{
 const {sleepDays}=await load();
 const a=[...night,15];
 const [item]=sleepDays([a,a],now);
 assert.equal(item.v,435);assert.equal(item.awake,15);
 assert.equal(item.bed,undefined);
 assert.deepEqual(sleepDays([[...night,450],[...night,-5],[...night,451]],now),[]);
 assert.equal(sleepDays([night],now)[0].v,450);
});
test('Android awake evidence ignores passive video, media unlocks and duplicate walking',t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sleep-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const src=fs.readFileSync('ops/android-apps/app/src/lifetime/java/kr/ojjuda/lifetime/recording/AwakeMinutes.java','utf8');
 const file=path.join(dir,'Check.java');
 fs.writeFileSync(file,'import java.util.TreeSet;\n'+`class Check {
  static void check(boolean value){if(!value)throw new AssertionError();}
  public static void main(String[] args){
   AwakeMinutes a=new AwakeMinutes();long m=60000L,t=10000*m;
   check(!a.unlock(t,false));
   check(a.overlap(t,t+90*m)==0);
   check(!a.unlock(t+1000,false));
   check(!a.unlock(t+m,true)&&!a.unlock(t+2*m,true));
   check(!a.unlock(t+3*m,false));
   check(a.overlap(t,t+90*m)==0);
   a.reset();
   check(!a.steps(t,4)&&a.steps(t+2000,1));
   check(!a.unlock(t,false)&&!a.unlock(t+30000,false));
   check(a.unlock(t+m,false)&&a.overlap(t,t+4*m)==2);
   check(a.overlap(t+3*m,t+4*m)==0);
   check(!a.unlock(t+65*m,false)&&a.overlap(t,t+65*m)==2);
   AwakeMinutes b=new AwakeMinutes();b.restore(a.encode(t+70*m),t+70*m);
   check(b.overlap(t,t+70*m)==2);
   check(b.encode(t+3000*m).isEmpty());
   b.steps(t+3000*m,5);b.reset();check(b.overlap(t,t+3010*m)==0);
  }
 }\n`+src.slice(src.indexOf('final class AwakeMinutes')));
 require('node:child_process').execFileSync('java',[file]);
});
test('watch and Health Connect sleep reading are removed while phone sleep and step link remain',()=>{
 const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
 const read=f=>fs.readFileSync(f,'utf8');
 const native='ops/android-apps/app/src/lifetime/java/kr/ojjuda/lifetime/';
 assert.equal(fs.existsSync(native+'recording/SharedSleep.java'),false);
 const manifest=execFileSync('python3',['-c',"import sys;sys.path.insert(0,'ops/android-apps/scripts');from prepare_resources import flavor_manifest;print(flavor_manifest('lifetime','winter'))"],{encoding:'utf8'});
 assert.doesNotMatch(manifest,/READ_SLEEP/);
 assert.match(manifest,/android\.permission\.health\.READ_STEPS/);
 assert.match(manifest,/ACTIVITY_RECOGNITION/);
 assert.match(manifest,/SleepReceiver/);
 const tracking=read(native+'recording/TrackingActivity.java');
 assert.doesNotMatch(tracking,/SharedSleep|READ_SLEEP|워치 수면|헬스 커넥트 수면/);
 assert.match(tracking,/toggleSleep/);
 const snapshot=read(native+'recording/ActivitySnapshot.java');
 assert.doesNotMatch(snapshot,/SharedSleep|sharedSleep/);
 assert.match(snapshot,/sleepState/);
 assert.match(snapshot,/SleepReceiver\.records/);
 const privacy=read(native+'recording/PrivacyActivity.java');
 assert.doesNotMatch(privacy,/워치 수면|헬스 커넥트에서 최근 14일의 수면/);
 assert.match(privacy,/자동 수면 측정/);
 assert.doesNotMatch(read(native+'LauncherActivity.java'),/SharedSleep/);
 const device=read('features/lifetime/health/device.mjs'),ui=read('features/lifetime/health/dashboard-ui.mjs');
 assert.doesNotMatch(device,/sharedSleep|combinedSleep/);
 assert.match(device,/sleepDays\(data\.sleep\)/);
 assert.doesNotMatch(ui,/헬스 커넥트 수면|· 연동/);
 assert.match(ui,/휴대폰 추정/);
});
