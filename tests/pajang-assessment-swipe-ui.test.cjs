const assert=require('node:assert/strict');
const test=require('node:test');
const path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
const esbuild=require('../features/pajang/node_modules/esbuild');
const definitions=require('../features/pajang/assessments/catalog.json');
const {wait}=require('./pajang-today-fixture.cjs');
const turn=()=>new Promise(resolve=>setTimeout(resolve,20));
const clone=value=>JSON.parse(JSON.stringify(value));
const feature=path.resolve(__dirname,'../features/pajang');
const program=esbuild.buildSync({stdin:{resolveDir:feature,loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client';import {AssessmentHub} from './src/app/assessments';
  const root=createRoot(document.getElementById('root'));
  window.paint=()=>root.render(<AssessmentHub {...window.hubProps}/>);
  window.unmount=()=>root.unmount();window.paint();
`},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',
  define:{'process.env.NODE_ENV':'"production"'}}).outputFiles[0].text;

async function fixture(t,{adult=true,reduced=false}={}){
  const errors=[],console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM('<header class="pajang-mast"></header><main id="root"></main><nav class="station-nav"></nav>',{
    url:'https://pajang.test/features/pajang/station.html',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console});
  const w=dom.window,doc=w.document,calls=[],scrolls=[];
  w.PointerEvent=class extends w.MouseEvent {constructor(type,init={}){super(type,init);Object.defineProperties(this,{
    pointerId:{value:init.pointerId??1},pointerType:{value:init.pointerType??'mouse'},isPrimary:{value:true}
  });}};
  w.matchMedia=query=>({media:query,matches:reduced,addEventListener(){},removeEventListener(){}});
  w.HTMLElement.prototype.scrollIntoView=function(options){scrolls.push({node:this,options:clone(options)});};
  const love=definitions.find(item=>item.id==='ipip_love');
  const saved={testId:love.id,version:love.version,revision:1,answers:Object.fromEntries(love.questions.map(item=>[item.id,3])),
    scores:[{id:love.dimensions[0].id,label:love.dimensions[0].label,raw:27,min:9,max:45,position:50}],
    shared:false,visible:false,sharedUntil:null,createdAt:'2026-12-01T00:00:00Z',updatedAt:'2026-12-01T00:00:00Z'};
  const catalog=definitions.filter(item=>adult||!item.adult).map(item=>({...item,enabled:true}));
  const states={
    'member-a':{catalog,results:[saved],intro:{body:'이 계정에 남긴 소개'}},
    'member-b':{catalog,results:[],intro:null}
  };
  w.OjjudaGetClient=async()=>({rpc:async(name,args)=>{
    calls.push({name,args:clone(args??{}),owner:w.hubProps.station.me.id});
    assert.equal(name,'pajang_assessments','swiping or entering a view must never write private results');
    return {data:clone(states[w.hubProps.station.me.id]),error:null};
  }});
  w.hubProps={station:{me:{id:'member-a'},day:'2026-12-01',remaining:3,authenticated:true},
    active:true,revision:0,onToast(){},onChanged(){assert.fail('navigation must not change saved results');},onMatches(){}};
  w.eval(program);
  t.after(()=>{w.unmount();w.close();assert.deepEqual(errors,[]);});
  const host=()=>doc.querySelector('.assessment-category-browser');
  const panel=()=>doc.querySelector('.assessment-category-panel');
  const selected=()=>doc.querySelector('.assessment-categories [aria-pressed="true"]')?.textContent.replace(/ \d+$/,'');
  const category=label=>[...doc.querySelectorAll('.assessment-categories button')].find(node=>node.textContent.replace(/ \d+$/,'')===label);
  const button=label=>[...doc.querySelectorAll('button')].find(node=>node.textContent.trim()===label);
  const settled=()=>wait(()=>!host()?.dataset.swipePhase,'category motion settles');
  const choose=async label=>{category(label).click();await wait(()=>selected()===label);};
  await wait(()=>host()?.dataset.swipeScope==='category'&&doc.querySelector('.assessment-card'));
  return {w,doc,calls,scrolls,host,panel,selected,category,button,settled,choose,
    set(patch){w.hubProps={...w.hubProps,...patch};w.paint();},
    setReduced(value){reduced=value;}
  };
}

function event(f,target,mode,type,x,y){
  let result;
  if(mode==='touch'){
    const point={identifier:1,clientX:x,clientY:y,target};
    result=new f.w.Event(type,{bubbles:true,cancelable:true});
    Object.defineProperties(result,{touches:{value:/end|cancel/.test(type)?[]:[point]},changedTouches:{value:[point]}});
  }else result=new f.w.PointerEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0});
  target.dispatchEvent(result);return result;
}
function drag(f,{mode='touch',target=f.panel(),dx=-90,dy=0,cancel=false}={}){
  event(f,target,mode,mode==='touch'?'touchstart':'pointerdown',200,100);
  const move=event(f,target,mode,mode==='touch'?'touchmove':'pointermove',200+dx,100+dy);
  return {move,finish:()=>event(f,target,mode,mode+(cancel?'cancel':mode==='touch'?'end':'up'),200+dx,100+dy)};
}
function rect(node,top,bottom,width=360){node.getBoundingClientRect=()=>({top,bottom,left:0,right:width,width,height:bottom-top,x:0,y:top,toJSON(){}});}

for(const mode of ['touch','pointer'])test(`${mode} category drags visibly follow the finger, snap to all available categories and stop at their boundaries`,async t=>{
  const f=await fixture(t);
  assert.equal(f.host().dataset.mainSwipe,'off');
  assert.equal(f.doc.querySelector('.assessment-find').closest('[data-main-swipe="off"]'),null);
  assert.equal(f.doc.querySelector('.assessment-intro').closest('[data-main-swipe="off"]'),null);
  assert.equal(f.doc.querySelector('.assessment-category-prev').disabled,true);
  assert.equal(f.doc.querySelectorAll('.assessment-category-dots i').length,6);
  const labels=['관계','감정','성인 취향','마음 건강','내 결과','마음 건강','성인 취향','감정','관계','성격'];
  for(let index=0;index<labels.length;index++){
    const previous=f.selected(),dx=index<5?-90:90;
    const gesture=drag(f,{mode,dx});
    assert.equal(f.host().dataset.swipePhase,'dragging');
    assert.equal(f.host().dataset.swipeLabel,labels[index]);
    assert.equal(f.panel().style.transform,`translate3d(${dx}px, 0, 0)`);
    assert.equal(f.selected(),previous,'moving before release does not commit a category');
    gesture.finish();assert.equal(f.host().dataset.swipePhase,'outgoing');
    await wait(()=>f.selected()===labels[index]);
    await wait(()=>f.host().dataset.swipePhase==='incoming');
    assert.match(f.panel().style.transition,/transform|none/);
    await f.settled();assert.equal(f.panel().style.transform,'');assert.equal(f.panel().style.transition,'');
    assert.equal(f.doc.querySelectorAll('.assessment-category-dots [data-active="true"]').length,1);
    assert.equal([...f.doc.querySelectorAll('.assessment-category-dots i')].findIndex(dot=>dot.dataset.active==='true'),['성격','관계','감정','성인 취향','마음 건강','내 결과'].indexOf(labels[index]));
    if(index===4)assert.equal(f.doc.querySelector('.assessment-category-next').disabled,true);
  }
  drag(f,{mode,dx:120}).finish();await f.settled();assert.equal(f.selected(),'성격');
  assert.equal(f.calls.length,1,'category navigation reuses the private owner read without saving or reloading');
});

test('category arrows follow all six groups in order and keep saved results available',async t=>{
  const f=await fixture(t);const order=['성격','관계','감정','성인 취향','마음 건강','내 결과'];
  for(const direction of ['next','prev']){
    const expected=direction==='next'?order.slice(1):order.slice(0,-1).reverse();
    for(const label of expected){
      f.doc.querySelector('.assessment-category-'+direction).click();await wait(()=>f.selected()===label);
      assert.equal(f.doc.querySelector('.assessment-category-progress .pajang-screen-reader').textContent,(order.indexOf(label)+1)+' / 6');
      assert.equal([...f.doc.querySelectorAll('.assessment-category-dots i')].findIndex(dot=>dot.dataset.active==='true'),order.indexOf(label));
      if(label==='내 결과'){assert.equal(f.doc.querySelector('.assessment-category-next').disabled,true);assert.equal(f.doc.querySelector('.assessment-card h3').textContent,definitions.find(item=>item.id==='ipip_love').title);}
    }
  }
  assert.equal(f.doc.querySelector('.assessment-category-prev').disabled,true);
  assert.equal(f.calls.length,1,'changing groups does not rewrite or refetch the saved result');
});

test('card and button drags do not start a test; category taps and arrows retain their normal actions',async t=>{
  const f=await fixture(t);
  for(const mode of ['touch','pointer']){
    const target=f.doc.querySelector('.assessment-card button');
    drag(f,{target,mode}).finish();
    const click=new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1});target.dispatchEvent(click);
    assert.equal(click.defaultPrevented,true);assert.equal(f.doc.querySelector('.assessment-introduction'),null);
    await wait(()=>f.selected()===(mode==='touch'?'관계':'감정'));await f.settled();
  }
  f.doc.querySelector('.assessment-category-prev').click();await wait(()=>f.selected()==='관계');
  f.doc.querySelector('.assessment-category-next').click();await wait(()=>f.selected()==='감정');
  await f.choose('성격');
  const oldPanel=f.panel();drag(f).finish();
  await f.choose('마음 건강');await new Promise(resolve=>setTimeout(resolve,220));
  assert.equal(f.selected(),'마음 건강','a later tab tap cancels a pending swipe instead of being overwritten');
  assert.equal(oldPanel.style.transform,'');
  f.doc.querySelector('.assessment-card button').click();await wait(()=>f.doc.querySelector('.assessment-introduction'));
  assert.equal(f.host(),null);assert.equal(f.doc.querySelector('input[type="checkbox"]').checked,false);
  assert.equal(f.button('검사 시작').disabled,true,'clinical consent still requires a deliberate choice');
});

test('top category images accept touch and mouse swipes while vertical scrolling and normal taps remain available',async t=>{
  const f=await fixture(t);
  for(const mode of ['touch','pointer']){
    await f.choose('성격');
    const image=f.category('감정').querySelector('img');
    const horizontal=drag(f,{target:image,mode});
    assert.equal(horizontal.move.defaultPrevented,true);
    assert.equal(f.host().dataset.swipeLabel,'관계');
    assert.notEqual(f.panel().style.transform,'');
    horizontal.finish();
    const generated=new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1});image.dispatchEvent(generated);
    assert.equal(generated.defaultPrevented,true,'dragging an image does not also select the category beneath it');
    await wait(()=>f.selected()==='관계');await f.settled();
    const vertical=drag(f,{target:image,mode,dx:-15,dy:100});vertical.finish();
    assert.equal(vertical.move.defaultPrevented,false);assert.equal(f.selected(),'관계');
    const reverse=drag(f,{target:image,mode,dx:90});reverse.finish();
    await wait(()=>f.selected()==='성격');await f.settled();
    event(f,image,mode,mode==='touch'?'touchstart':'pointerdown',200,100);
    event(f,image,mode,mode==='touch'?'touchend':'pointerup',200,100);
    const tap=new f.w.MouseEvent('click',{bubbles:true,cancelable:true,detail:1});image.dispatchEvent(tap);
    assert.equal(tap.defaultPrevented,false);await wait(()=>f.selected()==='감정');
  }
  assert.equal(f.calls.length,1,'category gestures never save or reload answers');
});

test('short, cancelled and vertical category gestures restore their surface without changing selection',async t=>{
  const f=await fixture(t);
  for(const mode of ['touch','pointer']){
    for(const options of [{dx:-40},{dx:-100,cancel:true}]){
      const gesture=drag(f,{mode,...options});assert.notEqual(f.panel().style.transform,'');gesture.finish();
      await f.settled();assert.equal(f.selected(),'성격');assert.equal(f.panel().style.transform,'');
    }
    const vertical=drag(f,{mode,dx:-20,dy:100});vertical.finish();
    assert.equal(vertical.move.defaultPrevented,false);assert.equal(f.panel().style.transform,'');
  }
  const input=f.doc.createElement('input');input.value='입력 보호';f.panel().append(input);
  const field=drag(f,{target:input});field.finish();
  assert.equal(field.move.defaultPrevented,false);assert.equal(input.value,'입력 보호');assert.equal(f.selected(),'성격');
});

test('inactive or changed owners cancel pending motion and never carry a previous member result into the new account',async t=>{
  const f=await fixture(t),oldPanel=f.panel(),oldHost=f.host();
  drag(f).finish();f.set({active:false});
  await wait(()=>!oldHost.dataset.swipePhase);await new Promise(resolve=>setTimeout(resolve,220));
  assert.equal(f.selected(),'성격');assert.equal(oldPanel.style.transform,'');
  f.set({active:true});await wait(()=>f.host().dataset.swipeScope==='category');
  drag(f).finish();f.set({station:{...f.w.hubProps.station,me:{id:'member-b'}}});
  await wait(()=>f.calls.some(call=>call.owner==='member-b'));
  await wait(()=>f.doc.querySelector('#assessment-intro-body')?.value==='');
  await new Promise(resolve=>setTimeout(resolve,220));
  assert.equal(f.selected(),'성격');assert.equal(f.panel().style.transform,'');
  await f.choose('내 결과');assert.match(f.doc.querySelector('.assessment-category-panel').textContent,/아직 저장한 검사 결과가 없어요/);
  assert.doesNotMatch(f.doc.body.textContent,/이 계정에 남긴 소개/);
  assert.ok(f.calls.every(call=>call.name==='pajang_assessments'));
});

test('questionnaire consent, unfinished answers and private result views are outside category gestures',async t=>{
  const f=await fixture(t);
  await f.choose('내 결과');f.button('내 결과 보기').click();await wait(()=>f.doc.querySelector('.assessment-result'));
  assert.equal(f.host(),null);assert.match(f.doc.querySelector('.assessment-result').textContent,/나만 보기/);
  const result=f.doc.querySelector('.assessment-result');drag(f,{target:result}).finish();await turn();
  assert.equal(f.doc.querySelector('.assessment-result'),result);assert.equal(f.calls.length,1);
  f.button('검사 목록').click();await wait(()=>f.host());await f.choose('마음 건강');
  f.doc.querySelector('.assessment-card button').click();await wait(()=>f.button('검사 시작'));
  const consent=f.doc.querySelector('input[type="checkbox"]');consent.click();await wait(()=>!f.button('검사 시작').disabled);
  f.set({active:false});await turn();f.set({active:true});await turn();
  assert.equal(f.doc.querySelector('input[type="checkbox"]'),consent);assert.equal(consent.checked,true);
  f.button('검사 시작').click();await wait(()=>f.doc.querySelector('.assessment-options input[value="1"]'));
  const first=f.doc.querySelector('#assessment-question-title').textContent;
  f.doc.querySelector('.assessment-options input[value="1"]').click();await wait(()=>!f.button('다음').disabled);
  f.button('다음').click();await wait(()=>f.doc.querySelector('#assessment-question-title').textContent!==first);
  const question=f.doc.querySelector('#assessment-question-title').textContent;
  f.set({active:false});await turn();f.set({active:true});await turn();
  assert.equal(f.doc.querySelector('#assessment-question-title').textContent,question);assert.equal(f.host(),null);
  f.button('이전').click();await wait(()=>f.doc.querySelector('#assessment-question-title').textContent===first);
  assert.equal(f.doc.querySelector('.assessment-options input[value="1"]').checked,true);
  assert.ok(f.calls.every(call=>call.name==='pajang_assessments'),'no save, share or delete is caused by navigation');
});

test('catalogs without adult assessments keep five category stops and scroll hidden controls only when needed',async t=>{
  const f=await fixture(t,{adult:false});
  assert.equal(f.doc.querySelectorAll('.assessment-category-dots i').length,5);
  assert.deepEqual([...f.doc.querySelectorAll('.assessment-categories button')].map(node=>node.textContent.replace(/ \d+$/,'')),['성격','관계','감정','마음 건강','내 결과']);
  assert.equal(f.category('성인 취향'),undefined);
  const controls=f.doc.querySelector('.assessment-category-controls');
  rect(f.doc.querySelector('.pajang-mast'),0,80);rect(f.doc.querySelector('.station-nav'),650,720);
  rect(controls,140,190);
  drag(f).finish();await wait(()=>f.selected()==='관계');await f.settled();
  assert.equal(f.scrolls.length,0,'visible category headings keep their window position');
  rect(controls,-250,-200);await f.choose('내 결과');await wait(()=>f.scrolls.length===1);
  assert.equal(f.scrolls[0].node,controls);assert.deepEqual(f.scrolls[0].options,{block:'start',behavior:'auto'});
  rect(controls,680,730);await f.choose('성격');await wait(()=>f.scrolls.length===2);
  assert.equal(f.scrolls[1].node,controls,'a heading behind the bottom menu is brought back above it');
  f.setReduced(true);rect(controls,-250,-200);
  const gesture=drag(f);
  assert.equal(f.panel().style.transform,'','reduced motion does not translate with the gesture');
  gesture.finish();await wait(()=>f.selected()==='관계');await wait(()=>f.scrolls.length===3);
  assert.equal(f.panel().style.transform,'');assert.equal(f.host().dataset.swipePhase,undefined);
  assert.deepEqual(f.scrolls[2].options,{block:'start',behavior:'auto'});
});
