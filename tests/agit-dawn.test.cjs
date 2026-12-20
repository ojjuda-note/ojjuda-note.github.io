const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
const {chromium}=require('playwright');
const browserOptions={headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined};
test('39 arrangements generate stereo sound, one story visit per title, and a final sunrise',async()=>{
 const browser=await chromium.launch(browserOptions);
 try{
 const p=await browser.newPage({viewport:{width:360,height:720}});
 await p.route('http://localhost/**',r=>r.fulfill({contentType:'text/html',body:'<html><body></body></html>'}));
 await p.goto('http://localhost/');
 await p.addScriptTag({path:'shared/games/arcade-music.js'});
 const code=fs.readFileSync('shared/games/arcade-ensemble.mjs','utf8');
 const result=await p.evaluate(async source=>{
  const {scores,perform}=await import(URL.createObjectURL(new Blob([source],{type:'text/javascript'})));
  const keys=Object.keys(scores),peaks=[];
  const delay=window.setTimeout;
  window.setTimeout=(fn,ms,...args)=>delay(fn,ms===850?0:ms,...args);
  for(const id of keys){
   const ctx=new OfflineAudioContext(2,12000,24000);
   const proxy=new Proxy(ctx,{get(target,k){if(k==='state')return 'running';const v=target[k];return typeof v==='function'?v.bind(target):v}});
   const handle=perform(proxy,id);
   const rendered=await ctx.startRendering();handle.stop();handle.disconnect();
   peaks.push(Math.max(...rendered.getChannelData(0).map(Math.abs)));
   OjjudaArcadeMusic.mount(id,null,false);await new Promise(r=>delay(r,12));
   if(document.querySelector('[data-dawn]')?.dataset.dawn!==id)throw Error(id);
  }
  const finale=document.body.innerText;OjjudaArcadeMusic.stop();
  OjjudaArcadeMusic.mount(keys[0],null,false);await new Promise(r=>delay(r,25));
  return [keys.length,Math.min(...peaks),Math.max(...peaks),finale,!!document.querySelector('[data-dawn]')];
 },code);
 assert.equal(result[0],39);assert.ok(result[1]>.001&&result[2]<1);assert.match(result[3],/옥상에 해가 떴다/);assert.equal(result[4],false);
 }finally{await browser.close()}
});
test('solve all six board positions and a single-rail bank shot on a phone layout',async()=>{
 const browser=await chromium.launch(browserOptions);
 try{
 const p=await browser.newPage({viewport:{width:360,height:720}});
 await p.setContent('<button data-drill="chess">체스</button><button data-drill="janggi">장기</button><button data-drill="bank">당구</button>');
 await p.addScriptTag({path:'shared/games/skill-court.js'});
 p.setDefaultTimeout(3500);
 for(const [id,steps] of Object.entries({chess:[[56,0],[41,9],[48,0]],janggi:[[65,11],[57,68],[67,52]]})){
  await p.click('[data-drill='+id+']');
  for(const [a,b] of steps){
   for(const sq of [a,b])await p.click('[data-square="'+sq+'"]');
   await p.click('dialog > button');
  }
 }
 await p.click('[data-drill=bank]');
 const c=await p.locator('canvas').boundingBox();
 await p.mouse.click(c.x+c.width-7-(c.width-14)*20/600,c.y+7+(c.height-14)*(680-515*445/825)/840);
 await p.waitForFunction(()=>document.querySelector('[role=status]').textContent.includes('성공'));
 }finally{await browser.close()}
});
test('new night race pauses and resumes without advancing while paused',async()=>{
 const browser=await chromium.launch(browserOptions);
 try{
 const p=await browser.newPage({viewport:{width:360,height:720}});
 p.setDefaultTimeout(3500);
 await p.goto(require('url').pathToFileURL(require('path').resolve('games/chacha-rush/night.html')).href);
 await p.getByText('야간 질주 시작',{exact:true}).click();
 await p.click('#left');await p.click('#pause');
 const d=()=>p.textContent('#distance'),at=await d();await p.waitForTimeout(140);assert.equal(await d(),at);
 await p.getByText('계속 달리기',{exact:true}).click();await p.waitForTimeout(300);assert.notEqual(await d(),at);
 }finally{await browser.close()}
});
