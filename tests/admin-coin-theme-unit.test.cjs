const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const world = fs.readFileSync(path.join(root, 'world.html'), 'utf8');
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

const {test}=require('node:test');
const {JSDOM}=require('jsdom');
test('dedicated administrator ZU adjustment requires a valid balance, reason and confirmation',async t=>{
  const {memberActions}=await import('../admin/service-workspace-common.mjs');
  const dom=new JSDOM('');
  global.document=dom.window.document;
  global.window=dom.window;
  t.after(()=>{delete global.document;delete global.window;dom.window.close();});
  const calls=[],prompts=[];
  window.prompt=()=>prompts.shift()??null;
  window.alert=()=>{};
  let allowed=false;
  window.confirm=()=>allowed;
  const box=memberActions({area:'account',owner:'operator',
    rpc:(name,args)=>calls.push({name,args}),mutate:action=>action()},
    {nickname:'<회원>',id:'member-1',coins:1000});
  const adjust=box.querySelector('button');
  for(const value of ['-1001','200.5','1000001']){prompts.push(value);adjust.click();}
  prompts.push('-200','');adjust.click();
  prompts.push('-200','관리자 확인 정정');adjust.click();
  assert.deepEqual(calls,[]);
  allowed=true;
  prompts.push('-200','관리자 확인 정정');adjust.click();
  prompts.push('200','관리자 확인 정정');adjust.click();
  assert.deepEqual(calls,[-200,200].map(p_delta=>({
    name:'admin_adjust_coins',args:{p_user:'member-1',p_delta,p_reason:'관리자 확인 정정'}
  })));
});

{
  const start = world.indexOf('function worldNoticeMarkup()');
  const end = world.indexOf('function Zg()', start);
  assert.ok(start > 0 && end > start);
  const handlers = {};
  const context = vm.createContext({
    window: { OjjudaThemes: {getCurrent:()=> 'autumn',catalog:{autumn:{name:'가을',copy:'차 한 잔 같은 여유.'},christmas:{name:'크리스마스',copy:'따뜻한 마음이 모이는 날.'}}},addEventListener(name,fn){handlers[name]=fn;} },
    document: {}, g:{tab:'arcade'},D:{online:true},wt:{notice:'서비스 <공지>'},w:escapeHtml,Ts(){}
  });
  vm.runInContext(fs.readFileSync(path.join(root,'shared/brand/service-notice.js'),'utf8'),context);
  vm.runInContext(world.slice(start,end),context);
  const first=context.worldNoticeMarkup();
  assert.equal((first.match(/class="nb-announcement"/g)||[]).length,2,'the seamless marquee has two copies');
  assert.ok(first.indexOf('nb-announcement') < first.indexOf('nb-season'),'announcement precedes the seasonal line');
  assert.ok(first.includes('가을 · 차 한 잔 같은 여유.'));
  assert.ok(first.includes('서비스 &lt;공지&gt;'));
  context.window.OjjudaThemes.getCurrent=()=> 'christmas';
  const holiday=context.worldNoticeMarkup();
  assert.ok(holiday.includes('크리스마스 · 따뜻한 마음이 모이는 날.'));
  assert.equal(typeof handlers['ojjuda:themechange'],'function');
  context.D.online=false;assert.equal(context.worldNoticeMarkup(),'');
  console.log('PASS: seasons and holidays follow the notice in both ticker copies; signed-out screens stay clear');
}

{
  const source=fs.readFileSync(path.join(root,'app/world/world-themes.js'),'utf8');
  let now=Date.parse('2026-11-03T03:00:00Z');
  const changes=[],greeting={textContent:''};
  class Clock extends Date {
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return now;}
  }
  const rootElement={dataset:{}};
  const context={Date:Clock,Event:class{constructor(type){this.type=type;}},document:{documentElement:rootElement,querySelectorAll:()=>[greeting],addEventListener(){}},localStorage:{removeItem(){}},setTimeout:()=>1,clearTimeout(){},console};
  context.window=context;context.matchMedia=()=>({matches:false,addEventListener(){}});
  context.addEventListener=()=>{};context.dispatchEvent=e=>changes.push(e.type);
  vm.runInNewContext(source,context);
  assert.equal(context.OjjudaThemes.getCurrent(),'autumn');
  assert.equal(greeting.textContent,'오쭈다에서 가을빛 안부를 천천히 나눠요.');
  now=Date.parse('2026-11-04T03:00:00Z');context.OjjudaThemes.sync();
  assert.equal(context.OjjudaThemes.getCurrent(),'pepero');
  assert.equal(changes.length,2,'the script announces the one-week-early event change');
  now=Date.parse('2026-11-11T03:00:00Z');context.OjjudaThemes.sync();
  assert.equal(context.OjjudaThemes.getCurrent(),'pepero');
  assert.equal(changes.length,2,'the event day does not repeat an unchanged theme notification');
  console.log('PASS: Korean seasonal/event themes change the greeting and emit the ticker update event');
}
