const assert=require('node:assert/strict');
const {test}=require('node:test');
const path=require('node:path');
const {createRequire}=require('node:module');
const {JSDOM}=require('jsdom');
const {wait}=require('./pajang-today-fixture.cjs');
const starter=require('../features/pajang/assessments/match-starter.json');
const feature=path.resolve(__dirname,'../features/pajang');
const {build}=createRequire(path.join(feature,'package.json'))('esbuild');
const settle=()=>new Promise(resolve=>setTimeout(resolve,25));
let bundled;
async function fixture(t,kind,read){
  bundled??=build({stdin:{resolveDir:feature,loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import {MatchPeopleFeed} from './src/app/match';
    import {BalanceFeed,BalanceHero} from './src/app/balance';
    const root=createRoot(document.getElementById('root'));
    const noop=()=>{};
    window.auditRender=(revision=0)=>root.render(window.auditKind==='match'
      ?<MatchPeopleFeed station={window.auditStation} active={true} revision={revision}
        onPeople={noop} onProfile={noop} onSignal={noop} onChat={noop}/>
      :window.auditKind==='feed'
      ?<BalanceFeed station={window.auditStation} active={true} revision={revision} side="all"
        onSide={noop} onToast={noop} onPeople={noop} onProfile={noop} onSignal={noop} onChat={noop}/>
      :<BalanceHero station={window.auditStation} active={true} onToast={noop} onBuySignals={noop}
        onPastQuestions={noop} onSuggestion={noop} onNearby={noop} onShowSide={noop}
        onVoted={noop} onSetup={noop} onAnswer={async()=>true}/>);
    window.auditUnmount=()=>root.unmount();window.auditRender();
  `},bundle:true,write:false,format:'iife',platform:'browser',jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"'}}).then(result=>result.outputFiles[0].text);
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'https://ojjuda.kr/features/pajang/',
    runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,timers=new Map(),calls=[];let timerId=0;
  w.setInterval=(callback,period)=>{timers.set(++timerId,{callback,period});return timerId;};
  w.clearInterval=id=>timers.delete(id);
  w.pajangArt={};w.auditKind=kind;
  w.auditStation={day:'2026-12-02',slot:'am',remaining:3,me:{id:'owner',name:'회원',interest:'book'},
    question:{kind:'balance',id:900002,q:['오늘의 질문']}};
  w.OjjudaGetClient=async()=>({rpc(name,args){
    calls.push({name,args});
    if(name==='pajang_match_starter')return Promise.resolve({data:{person:'owner',...starter,
      answers:{},revision:0,shared:false,sharedUntil:null},error:null});
    return Promise.resolve(read(name,args));
  }});
  w.eval(await bundled);t.after(()=>{w.auditUnmount();w.close();});
  return {w,calls,tick(){for(const {callback,period} of timers.values())if(period===60000)callback();},
    cards:()=>[...w.document.querySelectorAll(kind==='feed'
      ?'.choicecard:not(.mycard) .person strong':'.matchcard .person strong')].map(node=>node.textContent)};
}

test('reading additional matches survives background polls while filters and revisions still refresh',async t=>{
  const peers=Array.from({length:28},(_,index)=>({id:'peer-'+index,name:'회원 '+index,
    region:'서울',interest:'book',gender:index%2?'male':'female',sent:false,received:false,
    combinedScore:index<26?80-index:null,scoreStatus:index<26?'provisional':'unknown'}));
  const f=await fixture(t,'match',(name,args)=>{
    assert.equal(name,'pajang_assessment_matches');
    const filtered=peers.filter(peer=>args.p_gender==='all'||peer.gender===args.p_gender);
    return {data:{items:filtered.slice(args.p_offset,args.p_offset+24),total:filtered.length,
      next:filtered.length>args.p_offset+24?args.p_offset+24:null},error:null};
  });
  const count=()=>f.calls.filter(call=>call.name==='pajang_assessment_matches').length;
  await wait(()=>f.cards().length===24);
  f.tick();await wait(()=>count()===2);await settle();
  f.w.document.querySelector('.history-more').click();await wait(()=>f.cards().length===28);
  const before=count(),names=f.cards();f.tick();f.tick();await settle();
  assert.equal(count(),before,'expanded lists do not issue wasteful first-page replacement reads');
  assert.deepEqual(f.cards(),names,'later scored members and unknown tail remain in their server order');
  f.w.document.querySelector('input[value="female"]').click();await wait(()=>f.cards().length===14);
  const filtered=count();f.tick();await wait(()=>count()===filtered+1);await settle();
  f.w.auditRender(1);await wait(()=>count()===filtered+2);await settle();
  assert.equal(f.cards().length,14,'explicit score revisions still re-read the current filter');
});

test('overlapping match pages update the existing member without duplicate cards or reordered results',async t=>{
  const peers=Array.from({length:25},(_,index)=>({id:'peer-'+index,name:'회원 '+index,
    region:'서울',interest:'book',gender:'female',sent:false,received:false,
    combinedScore:80-index,scoreStatus:'provisional'}));
  const updated={...peers[23],name:'변경된 회원 23'};
  const f=await fixture(t,'match',(name,args)=>{
    assert.equal(name,'pajang_assessment_matches');
    return {data:{items:args.p_offset?[updated,peers[24]]:peers.slice(0,24),
      total:25,next:args.p_offset?null:24},error:null};
  });
  await wait(()=>f.cards().length===24);
  f.w.document.querySelector('.history-more').click();
  await wait(()=>!f.w.document.querySelector('.history-more'));
  assert.deepEqual(f.cards(),[...peers.slice(0,23),updated,peers[24]].map(peer=>peer.name));
});

test('reading additional answers survives background polls while filters and revisions still refresh',async t=>{
  const peers=Array.from({length:28},(_,index)=>({id:'peer-'+index,name:'회원 '+index,
    region:'서울',interest:'book',gender:index%2?'male':'female',sent:false,received:false,
    choice:0,reason:'같이 산책하고 싶어요.',at:'2026-12-02T01:00:00Z'}));
  const f=await fixture(t,'feed',(name,args)=>{
    if(name==='pajang_balance_day')return {data:{day:'2026-12-02',slot:'am',questionIndex:2,
      mine:{},total:28,skipped:0,choices:[],same:{count:0,items:[]},other:{count:0,items:[]}},error:null};
    assert.equal(name,'pajang_balance_feed');
    const filtered=peers.filter(peer=>args.p_gender==='all'||peer.gender===args.p_gender);
    return {data:{day:'2026-12-02',slot:'am',questionIndex:2,mine:{},
      items:filtered.slice(args.p_offset,args.p_offset+24),total:filtered.length,
      next:filtered.length>args.p_offset+24?args.p_offset+24:null},error:null};
  });
  const count=()=>f.calls.filter(call=>call.name==='pajang_balance_feed').length;
  await wait(()=>f.cards().length===24);
  f.tick();await wait(()=>count()===2);await settle();
  f.w.document.querySelector('.history-more').click();await wait(()=>f.cards().length===28);
  const before=count(),names=f.cards();f.tick();f.tick();await settle();
  assert.equal(count(),before,'expanded answer lists skip first-page background replacements');
  assert.deepEqual(f.cards(),names,'all loaded answer cards remain in their server order');
  f.w.document.querySelector('input[value="female"]').click();await wait(()=>f.cards().length===14);
  const filtered=count();f.tick();await wait(()=>count()===filtered+1);await settle();
  f.w.auditRender(1);await wait(()=>count()===filtered+2);await settle();
  assert.equal(f.cards().length,14,'explicit answer revisions still re-read the current filter');
});

test('slow today question reads do not overlap on polling ticks',async t=>{
  let finish;
  const f=await fixture(t,'balance',name=>{
    assert.equal(name,'pajang_balance_day');return new Promise(resolve=>{finish=resolve;});
  });
  await wait(()=>finish);f.tick();f.tick();await settle();
  assert.equal(f.calls.length,1,'only one question read stays in flight');
  finish({data:{day:'2026-12-02',slot:'am',questionIndex:2,mine:{},total:0,skipped:0,
    choices:[],same:{count:0,items:[]},other:{count:0,items:[]},remaining:3},error:null});
  await wait(()=>f.w.document.querySelector('.balance-choice'));
  f.tick();await wait(()=>f.calls.length===2);
});
