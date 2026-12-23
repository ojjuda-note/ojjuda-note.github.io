const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
const read=p=>readFileSync(require('node:path').join(__dirname,'..',p),'utf8');
test('pending sleep themes cannot enter playback; buffering has close, Escape and error recovery',async t=>{
 const dom=new JSDOM('<div id="sleep"><main><p></p><nav></nav><section id="tonight"><h2></h2><div id="list"></div></section></main><div id="night" hidden><div id="warm"></div><span hidden></span></div></div>',{runScripts:'outside-only',pretendToBeVisual:true,url:'https://ojjuda.kr/sleep/'});
 const w=dom.window;t.after(()=>w.close());
 w.matchMedia=()=>({matches:true,addEventListener(){}});
 w.fetch=async()=>({json:async()=>['ready','pending'].map(id=>({id,category:'자연',title:id,status:'pending',layers:['소리']}))});
 w.HTMLMediaElement.prototype.pause=function(){};w.HTMLMediaElement.prototype.load=function(){};
 w.HTMLMediaElement.prototype.play=function(){return new Promise(()=>{});};
 w.AudioContext=class{createGain(){return {gain:{value:0},connect(){}};}createMediaElementSource(){return {connect(g){return g;}};}resume(){return Promise.resolve();}close(){return Promise.resolve();}};
 const source=read('sleep/app.mjs').replace(/^import .*\n/gm,'').replace('export function mountSleep','function mountSleep').replace('import.meta.url','"https://ojjuda.kr/sleep/app.mjs"');
 w.eval('const tonight=x=>x, verify=async item=>item.id==="ready"?{video:"https://ojjuda.kr/video",audio:"https://ojjuda.kr/audio"}:null, release=()=>{},remember=()=>{},FADE_IN=1, fadeIn=()=>1, fade=()=>1,warmth=()=>0,START_BRIGHTNESS=1,MAX_WARM_ALPHA=0; class Session{start(){} tick(){return false;}}\n'+source+'\nmountSleep(document.querySelector("#sleep"));');
 const q=s=>w.document.querySelector(s),night=q('#night'),main=q('main');
 await new Promise(r=>setTimeout(r,80));
 assert.equal(q('article.card').getAttribute('aria-disabled'),'true');
 q('article.card').click();assert.equal(night.hidden,true);
 q('button.card').click();assert.equal(night.hidden,false);assert.match(q('#night span').textContent,/준비/);
 q('.night-exit').click();assert.equal(night.hidden,true);assert.equal(main.hidden,false);
 q('button.card').click();w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));assert.equal(night.hidden,true);
 q('button.card').click();q('#night video').dispatchEvent(new w.Event('error'));assert.equal(night.hidden,true);assert.match(q('main p').textContent,/재생할 수 없어요/);
});
test('group filter label is stable and nearby notice stays in the nearby feed',()=>{
 assert.match(read('groups/app.js'),/내 그룹만 보기/);
 assert.match(read('note/preview.js'),/const needsLocation = .*feedMode === 'all'.*feedSort === 'nearby'.*!feedTerm.*note-tag-panel/);
});
test('new schedule uses current time and meal entry has an actionable button',()=>{
 assert.match(read('features/lifetime/health/dashboard-ui.mjs'),/timeinput\(i\?\.tm\|\|nowTime\(\)\)/);
 assert.match(read('features/lifetime/health/tools.mjs'),/식사 기록하기/);
});
