const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../features/lifetime/health/daily-report.mjs');
test('manual sleep wins over phone estimates, overlapping phone records are not added', async()=>{
 const {sleepDays,withSleep}=await import('../features/lifetime/health/device.mjs');
 const end=Date.parse('2026-12-22T08:00:00+09:00');
 const rows=sleepDays([[end-27000000,end,10],[end-27000000,end,10]],end);
 assert.equal(rows.length,1);assert.equal(rows[0].v,440);assert.equal(rows[0].shared,undefined);
 assert.equal(withSleep([{d:rows[0].d,k:'sleep',v:423}],rows)[0].v,423);
});
test('briefing uses previous steps in morning and next appointment, ignores missing days',async()=>{
 const {report,briefing}=await load();
 const x={events:[],goals:{steps:8000,water:2000,sleep:480},entries:[
  {k:'steps',d:'2026-12-21',v:8400},{k:'steps',d:'2026-12-22',v:0},{k:'sleep',d:'2026-12-22',v:435}]};
 const m=briefing(x,'2026-12-22','08:00',[{tm:'07:30'},{tm:'13:30'}]);
 assert.match(m.parts.join(' '),/7시간 15분.*8,400걸음.*13:30/);
 assert.match(briefing(x,'2026-12-22','20:00').parts.join(' '),/오늘 0걸음/);
 const a=report(x,'2026-12-22')[1];
 assert.equal(a.count,2);assert.equal(a.hits,1);assert.equal(a.mean,4200);assert.equal(a.change,null);
});
test('route speed bands do not span a break',async()=>{
 const {pace,travel}=await load();
 const a={lat:36,lng:127,t:1700000000000};
 const b={...a,lat:36.00012,t:a.t+10000};
 const c={...b,lat:36.00112,t:b.t+10000};
 assert.equal(pace(a,b),'walk');assert.equal(pace(b,c),'fast');
 assert.equal(travel([a,b,{...c,cut:true}]).fast,0);
});
test('stride learns consistent walking and rejects poor accuracy, vehicles and tiny samples',t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'length-'));t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const src=fs.readFileSync('ops/android-apps/app/src/lifetime/java/kr/ojjuda/lifetime/recording/WalkingLength.java','utf8');
 const file=path.join(tmp,'Stride.java');
 fs.writeFileSync(file,`class Stride {
 public static void main(String[] args) {
  WalkingLength x=new WalkingLength();
  if(x.sample(24,20000,32,4)!=75||x.sample(24,20000,32,22)!=0||x.sample(95,20000,32,4)!=0||x.sample(6,4000,8,2)!=0)throw new AssertionError();
  for(int i=0;i<5;i++)if(x.add(75)!=0)throw new AssertionError();
  if(x.add(96)!=75)throw new AssertionError();
 }
}\n`+src.slice(src.indexOf('final class WalkingLength')));
 require('node:child_process').execFileSync('java',[file]);
});

test('Bedtime trends use the main session only, without counting nap-only days or changing daily totals',async()=>{
 const {sleepPattern}=await import('../features/lifetime/health/fitness-stats.mjs');
 const entries=[
  {k:'sleep',d:'2026-12-30',estimate:true,v:40,nap:40,mainBed:'13:00',mainWake:'13:40',mainMinutes:40},
  {k:'sleep',d:'2026-12-31',estimate:true,v:485,nap:35,mainBed:'23:00',mainWake:'07:00',mainMinutes:450}
 ];
 const p=sleepPattern({entries},'2026-12-31',7);
 assert.equal(p.nights.length,1);
 assert.equal(p.typical,'23:00');
 assert.equal(p.nights[0].v,450);
 assert.equal(entries[1].v,485);
 assert.equal(entries[1].bed,undefined);
});
