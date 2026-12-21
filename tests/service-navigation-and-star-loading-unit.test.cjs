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
test('every service settings page shows one tester recruitment banner',()=>{
 let Component;
 const context={document:{createElement:name=>new Tag(name)},HTMLElement:Tag,customElements:{get(){},define(_,c){Component=c;}}};
 vm.runInNewContext(read('shared/brand/service-banners.js'),context);
 for(const current of ['agit','park','pajang','focus','star','lifetime','doori']){
   const el=new Component('ojjuda-service-banners');
   el.setAttribute('current',current);el.connectedCallback();
   const nav=el.children[0];assert.equal(nav.dataset.bannerCount,'1');assert.equal(nav.children.length,1);
   const a=nav.children[0];assert.equal(a.dataset.service,'tester');assert.equal(a.href,'/tester/?from='+current);assert.equal(a.target,'_top');
   const text=a.children[0].children[0].textContent+' '+a.children[0].children[1].textContent;
   assert.match(text,/14일 테스터 참여/);assert.match(text,/6개 앱 먼저 써보기/);
 }
 const bogus=new Component('ojjuda-service-banners');bogus.setAttribute('current','unknown');bogus.connectedCallback();
 assert.equal(bogus.children.length,0,'unknown services do not render a banner');
 const bannerSources=[read('shared/brand/service-banners.js'),read('star/index.html'),read('lifetime/index.html'),read('lifetime-journal/index.html'),read('tester/index.html'),read('features/home/tester-popup.js')].join('\n');
 assert.doesNotMatch(bannerSources,/아메리카노|스타벅스|커피|기프티콘|경품/,'banners and tester entry points never promise a drink or prize');
 for(const [p,from,pattern] of [['star/index.html','star',/id="groundBanners"[\s\S]*?<\/nav>/],['lifetime/index.html','lifetime',/<nav class="service-banners"[\s\S]*?<\/nav>/],['lifetime-journal/index.html','lifetime',/<nav class="service-banners"[\s\S]*?<\/nav>/]]){
   const html=read(p),nav=html.match(pattern)?.[0];assert.ok(nav,p+' keeps its banner container');
   assert.equal((nav.match(/<a\b/g)||[]).length,1,p+' shows exactly one banner');
   assert.ok(nav.includes('href="/tester/?from='+from+'"'),p+' opens the tester page');
   assert.match(nav,/14일 테스터 참여/);
 }
});
function routeFixture(fail,skip=false){
 const els=new Map();
 const make=id=>{const el=new Tag(id);el.hidden=id==='skyLoadRetry';el.media='';el.remove=()=>els.delete(id);el.focus=()=>{};els.set(id,el);return el;};
 for(const id of ['map-screen','stories-screen','skyLoad','skyLoadRetry','skyLoadMessage','meta','map','stories','sleep','depth','chart'])make(id);
 const doc={getElementById:id=>els.get(id),querySelector:s=>s.includes('theme-color')?els.get('meta'):els.get(s.match(/"([^"]+)"/)[1]),querySelectorAll:()=>[],addEventListener(){},body:new Tag('body')};
 const context={document:doc,location:{href:'https://fixture.test/star/',reload(){}},window:{scrollTo(){},addEventListener(){}},history:{state:{},replaceState(){}},URL,AbortController,console:{error(){}},leaveFilm(){},setSleepMode(){},updateMusicButtons(){},setTimeout,clearTimeout};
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
