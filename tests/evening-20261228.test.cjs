const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('health tips are appropriate for Korean time and remain valid across dates',async()=>{
 const {dailyTipIndex,dailyTipHeadline}=await import('../features/lifetime/health/time-tip.mjs');
 assert.equal(dailyTipHeadline(4,20,'오후 커피 한 잔 바꿔 보기'),'잠들기 전에는 카페인 없는 음료로');
 assert.equal(dailyTipHeadline(4,15,'오후 커피 한 잔 바꿔 보기'),'오후 커피 한 잔 바꿔 보기');
 for(let d=-10;d<=30;d++){
  for(const hour of [0,2,20,23])assert.ok([0,4].includes(dailyTipIndex(d,hour)));
  for(const hour of [6,10,12])assert.ok([1,2,3,5].includes(dailyTipIndex(d,hour)));
 }
});
test('sitemap differentiates the two Star modes and does not revive the retired app',()=>{
 const html=fs.readFileSync('sitemap.html','utf8');
 assert.match(html,/href="\/sleep\/"[^>]*><strong>오쭈다 별밤 · 숙면 소리/);
 assert.doesNotMatch(html,/href="\/agit2\//);
 assert.doesNotMatch(html,/파티룸/);
});
