const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const read=name=>fs.readFileSync(require('path').join(__dirname,'..',name),'utf8');
function page(t,html){
  const dom=new JSDOM(html,{url:'https://ojjuda.kr',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  return dom.window;
}
test('seven-day log keeps the current run through yesterday and supports undo',t=>{
  const w=page(t,'<div id="daily-goal"><select></select><button></button><output></output></div>');
  const day=Math.floor((w.Date.now()+32400000)/86400000);
  w.localStorage.setItem('ojjuda:lifetime:week',JSON.stringify({[day-1]:0,[day-2]:1,[day-4]:2}));
  w.eval(read('features/lifetime/daily.js'));
  const output=w.document.querySelector('output'),button=w.document.querySelector('button');
  assert.match(output.textContent,/2일 연속 완료/);
  button.click();assert.match(output.textContent,/3일 연속 완료/);
  button.click();assert.match(output.textContent,/2일 연속 완료/);
});
test('combined tag search uses only checked pins and respects account changes',t=>{
  const w=page(t,'<div></div>');
  const source=read('note/preview.js');
  w.localStorage.setItem('park:pinned-tags:a',JSON.stringify(['대전','공연','산책']));
  w.eval(`const session={user:{id:'a'}},pins=document.querySelector('div'),parkMember=()=>true,parkJunior=()=>false,
    node=(tag,cls,text)=>Object.assign(document.createElement(tag),{className:cls,textContent:text||''}),
    searchTag=value=>window.term=value,tagList=value=>[value];
    var identityEpoch=1;
    ${source.slice(source.indexOf('function renderPins()'),source.indexOf('let popularTagsAt'))}
    renderPins();`);
  const click=text=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===text).click();
  click('관심 태그 함께 찾기');click('#대전');click('#산책');click('선택한 태그 모두 포함');
  assert.equal(w.term,'대전 산책');
  click('관심 태그 함께 찾기');click('#공연');w.identityEpoch++;click('선택한 태그 모두 포함');
  assert.equal(w.term,'대전 산책');
});
test('planet recommendation respects twilight, terrain, altitude and brightness',t=>{
  const w=page(t,'<div id="planetList"></div><div id="moonPosition"></div><div id="moonRise"></div><div id="moonThumb"></div>');
  const src=read('star/app.js');
  w.eval(`const $=id=>document.getElementById(id),rad=Math.PI/180,dir=()=>'',signedAngle=()=>'',planetStatus=()=>'',
    aboveTerrain=local=>local,lunarStatus=()=>({visible:false}),shownObject=null,
    light={sun:{local:[0,0,-.5]}},planets=[
      {id:'low',local:true,alt:8,mag:-3},{id:'hidden',local:false,alt:50,mag:-2},
      {id:'dim',local:true,alt:55,mag:5},{id:'good',local:true,alt:45,mag:0}];
    ${src.slice(src.indexOf('function planetList()'),src.indexOf('function updateRise('))}
    window.refresh=z=>{light.sun.local[2]=z;planetList()}`);
  w.refresh(-.5);
  const marked=()=>[...w.document.querySelectorAll('button')].filter(b=>b.textContent.includes('지금 추천')).map(b=>b.dataset.body);
  assert.deepEqual(marked(),['good']);
  w.refresh(.2);assert.deepEqual(marked(),[]);
});
