const assert=require('node:assert/strict');
const path=require('node:path');
const {createRequire}=require('node:module');
const test=require('node:test');
const {JSDOM}=require('jsdom');

const feature=path.resolve(__dirname,'../features/pajang');
const {build}=createRequire(path.join(feature,'package.json'))('esbuild');
const turn=()=>new Promise(resolve=>setTimeout(resolve,10));
let program;
function bundle(){
  return program??=build({stdin:{resolveDir:feature,loader:'tsx',contents:`
    import {useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import {flushSync} from 'react-dom';
    import GenderSwitch from './src/app/gender-switch';
    function Panel({id}){
      const [gender,setGender]=useState('all');
      return <section data-panel={id}><GenderSwitch value={gender} onChange={next=>{
        window.genderChanges.push({id,gender:next});setGender(next);
      }}/><output>{gender}</output></section>;
    }
    function Deck(){
      const [panels,setPanels]=useState(['matches','today-pm','today-am','past-day']);
      const [revision,setRevision]=useState(0);
      window.refreshDeck=()=>flushSync(()=>setRevision(value=>value+1));
      window.addPastDay=()=>flushSync(()=>setPanels(value=>[...value,'older-day']));
      return <main data-revision={revision}>{panels.map(id=><Panel key={id} id={id}/>)}</main>;
    }
    const root=createRoot(document.getElementById('root'));
    window.genderChanges=[];
    window.unmount=()=>root.unmount();
    flushSync(()=>root.render(<Deck/>));
  `},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"'}}).then(result=>result.outputFiles[0].text);
}
async function fixture(t){
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{
    url:'https://pajang.test/',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;w.eval(await bundle());
  t.after(()=>{w.unmount();w.close();});
  const panel=id=>w.document.querySelector('[data-panel="'+id+'"]');
  const selected=(id,value)=>{
    const section=panel(id),checked=[...section.querySelectorAll('input:checked')];
    assert.equal(checked.length,1,id+' must retain one native checked radio');
    assert.equal(checked[0].value,value,id+' checked state must match its filter');
    assert.equal(section.querySelector('output').textContent,value);
    assert.equal(section.querySelector('.answer-genders').dataset.position,value);
  };
  const choose=async(id,value)=>{
    panel(id).querySelector('input[value="'+value+'"]').click();await turn();
  };
  return {w,panel,selected,choose};
}

test('mounted recommendation, today and past-day filters keep independent native radio selections',async t=>{
  const f=await fixture(t),ids=['matches','today-pm','today-am','past-day'];
  for(const id of ids)f.selected(id,'all');
  await f.choose('matches','female');
  f.selected('matches','female');
  for(const id of ids.slice(1))f.selected(id,'all');
  await f.choose('today-am','male');
  f.selected('today-am','male');f.selected('matches','female');
  f.selected('today-pm','all');f.selected('past-day','all');
  assert.deepEqual(JSON.parse(JSON.stringify(f.w.genderChanges)),[
    {id:'matches',gender:'female'},{id:'today-am',gender:'male'}]);
});

test('loading another date and repainting a deck cannot steal selection or merge native keyboard groups',async t=>{
  const f=await fixture(t);
  await f.choose('matches','female');
  const selected=f.panel('matches').querySelector('input[value="female"]');
  selected.focus();
  const before=[...f.w.document.querySelectorAll('.answer-genders')]
    .map(group=>group.querySelector('input').name);
  assert.equal(new Set(before).size,before.length,'each panel is its own native keyboard radio group');
  f.w.addPastDay();f.w.refreshDeck();await turn();
  f.selected('matches','female');
  for(const id of ['today-pm','today-am','past-day','older-day'])f.selected(id,'all');
  assert.equal(f.w.document.activeElement,selected,'a new date does not steal focus');
  const groups=[...f.w.document.querySelectorAll('.answer-genders')];
  const names=groups.map(group=>group.querySelector('input').name);
  assert.deepEqual(names.slice(0,before.length),before,'mounted group identities survive re-rendering');
  assert.equal(new Set(names).size,groups.length);
  for(const group of groups){
    const inputs=[...group.querySelectorAll('input[type="radio"]')];
    assert.equal(inputs.length,3);assert.equal(new Set(inputs.map(input=>input.name)).size,1);
    const nativeGroup=[...f.w.document.querySelectorAll('input[type="radio"]')]
      .filter(input=>input.name===inputs[0].name);
    assert.ok(nativeGroup.every(input=>group.contains(input)),'no radio from another panel shares the native group');
  }
});
