const assert=require('node:assert/strict');

// Use the host's real menu and handlers. No account, invitation or network.
module.exports=async function checkStart(context){
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  const widths=[[320,568],[411,726],[568,320],[740,360],[900,551],[1366,812]];
  await page.goto('https://fixture.test/games/billiards/index.html');
  for(const [width,height] of widths){
   await page.setViewportSize({width,height});
   assert(await page.evaluate(()=>{
    const links=[...document.querySelectorAll('.rules a,.train a')];
    return document.documentElement.scrollWidth<=innerWidth&&links.length===7&&links.every(a=>{
     const r=a.getBoundingClientRect();
     return r.height>=44&&r.bottom<=innerHeight&&r.x>=0&&r.right<=innerWidth
    })
   }),'public entry '+width)
  }
  await page.goto('https://fixture.test/world.html');
  await page.waitForFunction(()=>window.billiardTest);
  for(const name of ['game-entry','multiplayer-entry'])await page.addScriptTag({url:'/shared/games/'+name+'.js'});
  await page.evaluate(()=>window.billiardTest.picker('carom4'));
  const card=page.locator('#bd-menu>.mp-entry[data-entry-key=billiards]');
  await card.waitFor();
  for(const [width,height] of widths){
   await page.setViewportSize({width,height});
   const ok=await card.evaluate(el=>{
    const host=el.closest('.mp-board-host');
    const y=host.querySelector('.mp-entry-bar').getBoundingClientRect().bottom;
    const controls=el.querySelectorAll('.bl-pick button,.ge-play-modes button,[data-entry-panel=computer] button,.bl-opening select,:scope>.ge-secondary,:scope>.ge-more>summary');
    return controls.length>=13&&host.scrollWidth<=innerWidth&&[...controls].every(b=>{
     const r=b.getBoundingClientRect();
     return r.top>=y-1&&r.height>=44&&r.left>=0&&r.bottom<=innerHeight+1&&r.right<=innerWidth+.5&&b.scrollWidth<=b.clientWidth+1
    })
   });
   assert(ok,'billiards actions visible '+width+'×'+height)
  }
  for(const kind of ['carom3','pool9','carom4','pool8']){
   const sel='[data-act=bl-kind][data-v='+kind+']';
   await card.locator(sel).click();
   await card.locator(sel+'[aria-pressed=true]').waitFor();
   assert.equal(await card.locator('[data-act=bl-kind][aria-pressed=true]').count(),1);
   assert.equal(await card.locator('[data-entry-panel=computer] .ge-primary').innerText(),({carom3:'3쿠션',carom4:'4구',pool8:'8볼',pool9:'9볼'})[kind]+' 시작하기');
  }
  await card.locator('[data-entry-mode=opponent]').click();
  await card.locator('[data-entry-panel=opponent]').waitFor();
  await card.locator('[data-entry-mode=computer]').click();
  await card.locator('details:has(.bl-practice) summary').click();
  await card.locator('.bl-practice a').first().waitFor();
  await page.locator('.mp-entry-back').click();
  await card.waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
  console.log('billiards entrance fits narrow phones, landscape and desktop without scrolling')
 }finally{await page.close()}
}
