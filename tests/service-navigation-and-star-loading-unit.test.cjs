const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
class Tag{
 constructor(name){this.tagName=name;this.children=[];this.dataset={};this.attributes={};this.isConnected=true;}
 setAttribute(n,v){this.attributes[n]=v;}
 getAttribute(n){return this.attributes[n];}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
}
test('service banner targets and Focus label for every settings page',()=>{
 let Component;
 const context={document:{createElement:name=>new Tag(name)},HTMLElement:Tag,customElements:{get(){},define(_,c){Component=c;}}};
 vm.runInNewContext(read('shared/brand/service-banners.js'),context);
 const expected={agit:'/world.html?tab=hub',park:'/park/',pajang:'/pajang/',focus:'/tester/?from=focus',star:'/star/',lifetime:'/lifetime/'};
 for(const current of [...Object.keys(expected),'doori']){
   const el=new Component('ojjuda-service-banners');
   el.setAttribute('current',current);el.connectedCallback();
   const [menu,nav]=el.children;assert.equal(Number(nav.dataset.bannerCount),current==='doori'?6:5);
   for(const a of nav.children){assert.notEqual(a.dataset.service,current);assert.equal(a.href,'/tester/?from='+a.dataset.service);
     const direct=menu.children[1].children.map(li=>li.children[0]).find(link=>link.dataset.service===a.dataset.service);
     assert.equal(direct.href,expected[a.dataset.service]);assert.equal(a.target,'_top');
     if(a.dataset.service==='focus')assert.equal(a.children[0].children[1].textContent,'테스터 신청');}
 }
 for(const [p,ids] of [['star/index.html',['agit','park','pajang','focus','lifetime']],['lifetime/index.html',['agit','park','pajang','focus','star']]]){
   const html=read(p);
   for(const id of ids)assert.ok(html.includes('href="'+expected[id]+'"'),p+': '+id);
   assert.match(html,/테스터 신청/);
 }
});
function routeFixture(fail,skip=false){
 const els=new Map();
 const make=id=>{const el=new Tag(id);el.hidden=id==='skyLoadRetry';el.media='';el.remove=()=>els.delete(id);el.focus=()=>{};els.set(id,el);return el;};
 for(const id of ['map-screen','stories-screen','skyLoad','skyLoadRetry','skyLoadMessage','meta','map','stories','depth','chart'])make(id);
 const doc={getElementById:id=>els.get(id),querySelector:s=>s.includes('theme-color')?els.get('meta'):els.get(s.match(/"([^"]+)"/)[1]),querySelectorAll:()=>[],addEventListener(){},body:new Tag('body')};
 const context={document:doc,location:{href:'https://fixture.test/star/',reload(){}},window:{scrollTo(){},addEventListener(){}},history:{state:{},replaceState(){}},URL,AbortController,console:{error(){}},leaveFilm(){},updateMusicButtons(){},setTimeout,clearTimeout};
 let resolve,reject;const app=new Promise((r,j)=>{resolve=r;reject=j;});
 context.loadModule=name=>name.includes('app.js')?app:Promise.resolve({});
 // Exercise the original navigation flow with only its module import boundary stubbed.
 const source=read('star/navigation.js').replace(/^import[^\n]+\n/,'').replace("new URL('./',import.meta.url)","new URL('https://fixture.test/star/')").replaceAll('import(','loadModule(').replace('display(new URL(location.href),true);','globalThis.initial=display(new URL(location.href),true);');
 vm.runInNewContext(source,context);
 return {context,els,resolve,reject};
}
test('map loading stays visible until the module is ready, and failure exposes retry',async()=>{
  const success=routeFixture(false);await new Promise(setImmediate);
  assert.equal(success.els.get('skyLoad').hidden,false);
  assert.equal(success.els.get('skyLoadRetry').hidden,true);
  success.resolve({showMap:async()=>{}});
  await success.context.initial;assert.equal(success.els.get('skyLoad').hidden,true);
  const failure=routeFixture(true);await new Promise(setImmediate);failure.reject(new Error('offline'));
  await failure.context.initial;
  assert.equal(failure.els.get('skyLoad').hidden,false);
  assert.equal(failure.els.get('skyLoadRetry').hidden,false);
  assert.match(failure.els.get('skyLoadMessage').textContent,/불러오지 못했어요/);
});
