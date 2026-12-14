const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const {JSDOM}=require('jsdom');
const {build}=require('../features/pajang/node_modules/esbuild');

const root=path.resolve(__dirname,'..'),feature=path.join(root,'features/pajang');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const route=JSON.parse(read('shared/navigation/short-links.json')).routes.find(item=>item.slug==='pajang');
const canonical='https://entry.test/features/pajang/station.html';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(check){for(let i=0;i<60;i++){if(check())return;await tick();}assert.fail('entry did not reach the expected state');}

async function published(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pajang-entry-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'features/pajang'),{recursive:true});
  for(const name of ['index.html','station.html','feed.html'])fs.copyFileSync(path.join(feature,name),path.join(dir,'features/pajang',name));
  const {buildShortLinks}=await import(pathToFileURL(path.join(root,'scripts/build-short-links.mjs')).href);
  buildShortLinks(dir,{routes:[route]});
  return dir;
}

let bundle;
function entryProgram(){
  return bundle ||= build({entryPoints:[path.join(feature,'entry.mjs')],bundle:true,write:false,format:'esm',platform:'browser',plugins:[{
    name:'entry-server-fixture',setup(builder){
      builder.onLoad({filter:/entry\.mjs$/},()=>({loader:'js',contents:read('features/pajang/entry.mjs')
        .replace('location.replace(destination.href)','window.entryFixture.redirects.push(destination.href)')}));
      builder.onResolve({filter:/^\.\/(member|load-station|entry-design)\.mjs(?:\?.*)?$/},args=>({path:args.path.split('?')[0],namespace:'fixture'}));
      builder.onLoad({filter:/.*/,namespace:'fixture'},({path:name})=>({loader:'js',contents:name==='./member.mjs'?`
        export const client=async()=>window.entryFixture.db;
        export const sameMember=async()=>true;
        export const call=async(action,data)=>{
          const state=window.entryFixture;state.calls.push({action,data});
          return action==='entry'?state.entry:{authenticated:true,me:{id:'saved-person'}};
        };
        export const showGate=message=>{window.entryFixture.gates.push(message);};
        export async function requireMember(action,onClient,onResult){
          const state=window.entryFixture;
          if(state.entry.authenticated){onClient(state.db);onResult(state.entry);}
          return state.entry;
        }
      `:name==='./load-station.mjs'?`
        export const prepareProgram=async()=>({});
        export async function mountStation(before,saved){
          const state=window.entryFixture;
          if(state.failProgram)throw Error('program unavailable');
          await before();state.handoffs.push({url:location.href,saved});
        }
      `:'export const enhanceGuestGate=()=>{};'}));
    },
  }]}).then(result=>result.outputFiles[0].text);
}

async function fixture(t,{pathName='/pajang/',query='',joined=false,missingBase=false,failProgram=false}={}){
  const dir=await published(t);
  let html=fs.readFileSync(path.join(dir,pathName.startsWith('/pajang/')?'pajang/index.html':'features/pajang/index.html'),'utf8');
  if(missingBase)html=html.replace(/<base\b[^>]*>/i,'');
  const dom=new JSDOM(html,{url:'https://entry.test'+pathName+query,runScripts:'outside-only',pretendToBeVisual:true});
  t.after(()=>dom.window.close());
  const w=dom.window,doc=w.document;
  w.scrollTo=()=>{};w.fetch=async()=>({ok:true,json:async()=>({'서울특별시':['마포구']})});
  const state=w.entryFixture={entry:{joined,authenticated:joined,nickname:'새 회원',accountGender:'female',me:joined?{id:'existing-person'}:undefined},
    db:{auth:{getSession:async()=>({data:{session:{user:{id:'verified-account'}}}})}},
    calls:[],handoffs:[],redirects:[],gates:[],failProgram};
  const running=w.eval('(async()=>{'+await entryProgram()+'\n})()');
  const form=doc.querySelector('#participation-form');
  if(!joined)await running;
  return {w,doc,state,form,running,async save(){
    form.elements.namedItem('name').value='새 회원';
    form.elements.consent.checked=true;form.elements.consent.dispatchEvent(new w.Event('change'));
    form.requestSubmit();
    await until(()=>state.calls.some(x=>x.action==='participate'));
  },async finish(){
    await until(()=>doc.querySelector('link[data-pajang-station-style="main"]'));
    doc.querySelector('link[data-pajang-station-style="main"]').dispatchEvent(new w.Event('load'));
    await until(()=>state.handoffs.length||state.redirects.length);
  }};
}

for(const pathName of ['/pajang/','/features/pajang/'])for(const missingBase of [false,true])
test(`a newly saved profile enters the canonical member page from ${pathName}${missingBase?' with a legacy base-less document':''}`,async t=>{
  const f=await fixture(t,{pathName,missingBase});
  assert.equal(f.form.hidden,false);assert.equal(f.state.handoffs.length,0);
  await f.save();await f.finish();
  assert.equal(f.state.calls.filter(x=>x.action==='participate').length,1);
  assert.equal(f.state.handoffs[0].saved.me.id,'saved-person');
  assert.equal(f.w.location.href,canonical);
  assert.deepEqual(f.state.redirects,[]);assert.deepEqual(f.state.gates,[]);
});

test('existing members at the short entrance keep their destination without creating a second profile',async t=>{
  const f=await fixture(t,{joined:true,query:'?view=feed&next=profile'});await f.finish();await f.running;
  assert.equal(f.w.location.href,canonical+'?tab=profile');
  assert.equal(f.state.handoffs[0].saved.me.id,'existing-person');
  assert.equal(f.state.calls.some(x=>x.action==='participate'),false);
});

test('a failed member-program handoff from a legacy short page reloads the canonical page',async t=>{
  const f=await fixture(t,{missingBase:true,failProgram:true});await f.save();await f.finish();
  assert.deepEqual(f.state.redirects,[canonical]);assert.equal(f.state.handoffs.length,0);
});

test('the attached onboarding frame also leaves through the canonical member address',async t=>{
  const dir=await published(t),html=fs.readFileSync(path.join(dir,'pajang/index.html'),'utf8').replace(/<base\b[^>]*>/i,'');
  const dom=new JSDOM(html,{url:'https://entry.test/pajang/?embed=1'});t.after(()=>dom.window.close());
  const entry=read('features/pajang/entry.mjs');
  const addresses=entry.slice(entry.indexOf('const main = '),entry.indexOf('const params = '));
  const handoff=entry.slice(entry.indexOf('function enterMain('),entry.indexOf('\nfunction setupProfile('));
  const assigned=[];
  vm.runInNewContext(addresses+handoff+';enterMain();',{URL,document:dom.window.document,
    location:{origin:'https://entry.test'},window:{top:{location:{assign:url=>assigned.push(url)}},frameElement:{isConnected:true}},
    params:new URLSearchParams('embed=1'),leaveEntry(){}});
  assert.deepEqual(assigned,[canonical]);
});

test('the previously missing short member URL is published as a safe redirect preserving tabs and anchors',async t=>{
  const dir=await published(t),file=path.join(dir,'pajang/station.html');
  assert.ok(fs.existsSync(file),'the old /pajang/station.html bookmark must no longer be a GitHub Pages 404');
  const dom=new JSDOM(fs.readFileSync(file,'utf8'),{url:'https://entry.test/pajang/station.html?tab=profile&play_store=1#answers'});
  t.after(()=>dom.window.close());
  assert.equal(dom.window.document.querySelector('meta[name="ojjuda-short-target"]').content,'/features/pajang/station.html');
  assert.match(fs.readFileSync(file,'utf8'),/<noscript><meta http-equiv="refresh"/);
  const destinations=[];
  vm.runInNewContext(read('shared/navigation/short-link.js'),{URL,URLSearchParams,document:dom.window.document,
    location:{origin:'https://entry.test',pathname:'/pajang/station.html',search:'?tab=profile&play_store=1',hash:'#answers',replace:url=>destinations.push(url)}});
  assert.deepEqual(destinations,[canonical+'?tab=profile&play_store=1#answers']);
});
