const {test}=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),{chromium}=require('playwright');
test('Agit 2 rooftop characters and places respond independently on a narrow phone',async()=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 try{
  const page=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
  await page.route('https://ojjuda.kr/agit2/**',r=>r.fulfill({path:path.join(__dirname,'../agit2',path.basename(new URL(r.request().url()).pathname.replace(/\/$/,'/index.html')))}));
  await page.route('https://ojjuda.kr/games/certified-restaurants/restaurants.json',r=>r.fulfill({json:{restaurants:[{name:'옥상',address:'대전',region:'대전',category:'한식'}]}}));
  await page.goto('https://ojjuda.kr/agit2/');
  const tap=s=>page.locator(s).first().tap();
  const home=()=>tap('nav [data-a=roof]');
  await page.waitForSelector('.terrace.ready');
  const changes=await page.evaluate(async()=>{
   const c=document.querySelector('.terrace canvas').getContext('2d'),read=()=>[[725,690],[215,638],[127,920],[139,475]].map(([x,y])=>c.getImageData(x,y,120,150).data);
   const first=read();await new Promise(r=>setTimeout(r,580));return read().map((v,i)=>v.some((n,j)=>Math.abs(n-first[i][j])>32));
  });
  assert.deepEqual(changes,[true,true,true,true]);
  await tap('[data-a=settings]');await tap('[data-v=motion]');await tap('[data-a=dismiss]');
  await tap('[data-zone=arcade]');await page.waitForSelector('[data-roof-game=tower]');
  for(const id of ['tower','dash','post']){
   await tap('[data-roof-game='+id+']');await tap('.rg-stage canvas');await tap('[data-roof-exit]');
  }
  await home();await tap('[data-zone=go]');await page.waitForSelector('#out-query');
  await page.goBack();await page.waitForSelector('.terrace.ready');
  await tap('[data-zone=cat]');await page.waitForSelector('[data-form=create]');await tap('[data-a=dismiss]');
  await tap('[data-zone=duck]');await page.waitForSelector('[data-a=side]');await home();
  await tap('[data-zone=chair]');await page.waitForSelector('[data-a=create]');
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});
