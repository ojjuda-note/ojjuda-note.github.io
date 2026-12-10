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

async function fixture(t,{adult=true}={}){
  const errors=[],console=new VirtualConsole();console.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM('<header class="pajang-mast"></header><main id="root"></main><nav class="station-nav"></nav>',{
    url:'https://pajang.test/features/pajang/station.html',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:console});
  const w=dom.window,doc=w.document,calls=[],scrolls=[];
  w.matchMedia=query=>({media:query,matches:false,addEventListener(){},removeEventListener(){}});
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
  const selected=()=>doc.querySelector('.assessment-categories [aria-pressed="true"]')?.textContent.replace(/ \d+$/,'');
  const category=label=>[...doc.querySelectorAll('.assessment-categories button')].find(node=>node.textContent.replace(/ \d+$/,'')===label);
  const button=label=>[...doc.querySelectorAll('button')].find(node=>node.textContent.trim()===label);
  const choose=async label=>{category(label).click();await wait(()=>selected()===label);};
  await wait(()=>doc.querySelector('.assessment-card'));
  return {w,doc,calls,scrolls,host,selected,category,button,choose,
    set(patch){w.hubProps={...w.hubProps,...patch};w.paint();}
  };
}

function rect(node,top,bottom,width=360){node.getBoundingClientRect=()=>({top,bottom,left:0,right:width,width,height:bottom-top,x:0,y:top,toJSON(){}});}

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

test('category images and assessment buttons retain their normal actions and explicit consent',async t=>{
  const f=await fixture(t);
  f.category('감정').querySelector('img').click();await wait(()=>f.selected()==='감정');
  f.doc.querySelector('.assessment-category-prev').click();await wait(()=>f.selected()==='관계');
  f.doc.querySelector('.assessment-category-next').click();await wait(()=>f.selected()==='감정');
  await f.choose('마음 건강');
  f.doc.querySelector('.assessment-card button').click();await wait(()=>f.doc.querySelector('.assessment-introduction'));
  assert.equal(f.host(),null);assert.equal(f.doc.querySelector('input[type="checkbox"]').checked,false);
  assert.equal(f.button('검사 시작').disabled,true,'clinical consent still requires a deliberate choice');
});

test('a returning member keeps the selected category and a changed owner cannot see the previous member result',async t=>{
  const f=await fixture(t);
  await f.choose('내 결과');f.set({active:false});await turn();
  f.set({active:true});await wait(()=>f.calls.length===2);
  assert.equal(f.selected(),'내 결과');
  f.set({station:{...f.w.hubProps.station,me:{id:'member-b'}}});
  await wait(()=>f.calls.some(call=>call.owner==='member-b'));
  await wait(()=>f.doc.querySelector('#assessment-intro-body')?.value==='');
  assert.equal(f.selected(),'성격');
  await f.choose('내 결과');assert.match(f.doc.querySelector('.assessment-category-panel').textContent,/아직 저장한 검사 결과가 없어요/);
  assert.doesNotMatch(f.doc.body.textContent,/이 계정에 남긴 소개/);
  assert.ok(f.calls.every(call=>call.name==='pajang_assessments'));
});

test('questionnaire consent, unfinished answers and private result views survive leaving and returning',async t=>{
  const f=await fixture(t);
  await f.choose('내 결과');f.button('내 결과 보기').click();await wait(()=>f.doc.querySelector('.assessment-result'));
  assert.equal(f.host(),null);assert.match(f.doc.querySelector('.assessment-result').textContent,/나만 보기/);
  assert.equal(f.calls.length,1);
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
  await f.choose('관계');
  assert.equal(f.scrolls.length,0,'visible category headings keep their window position');
  rect(controls,-250,-200);await f.choose('내 결과');await wait(()=>f.scrolls.length===1);
  assert.equal(f.scrolls[0].node,controls);assert.deepEqual(f.scrolls[0].options,{block:'start',behavior:'auto'});
  rect(controls,680,730);await f.choose('성격');await wait(()=>f.scrolls.length===2);
  assert.equal(f.scrolls[1].node,controls,'a heading behind the bottom menu is brought back above it');
});
