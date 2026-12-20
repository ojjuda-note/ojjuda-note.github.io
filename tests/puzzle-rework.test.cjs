const test=require('node:test'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom'),fs=require('node:fs'),path=require('node:path');
function fixture(t,game){
  const read=file=>fs.readFileSync(path.join(__dirname,'../games',game,file),'utf8');
  const w=new JSDOM(read('index.html'),{url:'https://fixture.test/games/'+game+'/',runScripts:'outside-only',pretendToBeVisual:true}).window;
  t.after(()=>w.close());
  const d=w.document,load=(...files)=>files.forEach(file=>w.eval(read(file)));
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  w.HTMLElement.prototype.setPointerCapture=()=>{};
  w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({},{get:()=>()=>{}});
  w.matchMedia=()=>({matches:false});w.confirm=()=>true;w.scrollTo=()=>{};
  const pointer=(el,type,x=10)=>el.dispatchEvent(Object.assign(new w.MouseEvent('pointer'+type,{bubbles:true,cancelable:true,clientX:x,clientY:60}),{pointerType:'touch',pointerId:1}));
  return {w,d,load,pointer};
}
test('marking brush never double toggles a visited tile',async t=>{
  const {w,d,load,pointer}=fixture(t,'mines');
  Object.defineProperty(w,'parent',{value:{postMessage(){}}});
  require('./game-results-fixture.cjs')(w);
  load('rules.js','../../shared/games/puzzle-record-queue.js','entry.js');
  w.eval(d.querySelector('script:not([src])').textContent.replace("setMode('dig');\nwindow.OjjudaMinesEntry.connect","window.mineCells=()=>cells;setMode('dig');\nwindow.OjjudaMinesEntry.connect"));
  w.dispatchEvent(new w.MessageEvent('message',{origin:w.location.origin,source:w.parent,data:{source:'ojjuda-world',type:'ojjuda-mines-init',owner:'guest'}}));
  const tiles=d.querySelectorAll('#board .c');
  for(const mark of [true,false]){
    pointer(tiles[0],'down');await new Promise(done=>w.setTimeout(done,410));
    for(const i of [1,2,1,0]){d.elementFromPoint=()=>tiles[i];pointer(tiles[0],'move',i*36);}
    pointer(tiles[0],'up');
    assert(w.mineCells().slice(0,3).every(cell=>cell.flag===mark&&!cell.open));
    assert.equal(w.mineCells()[3].flag,false);
  }
});
test('paired loupe closes without making a guess or buying a hint',async t=>{
  const {w,d,load,pointer}=fixture(t,'spot-difference');
  w.JjudaWallet={getState:()=>({userId:'member-a',coins:100}),subscribe:fn=>fn({userId:'member-a',coins:100}),refresh:async()=>{},buy:()=>assert.fail('unexpected purchase')};
  load('puzzles.js','photo-puzzles.js','masterpiece-puzzles.js','game-core.js','../../shared/games/puzzle-record-queue.js','app.js');
  for(const img of d.querySelectorAll('img'))img.onload?.();
  d.getElementById('start').click();
  const surface=d.getElementById('original').parentElement;
  surface.getBoundingClientRect=()=>({left:0,top:0,width:300,height:200});
  const round=()=>{const progress=JSON.parse(w.localStorage.getItem('jjuda-spot-six-v1'));return progress.rounds[w.JJUDA_PUZZLES[progress.current].id]};
  const hearts=round().hearts;
  pointer(surface,'down');await new Promise(done=>w.setTimeout(done,380));
  const frames=d.querySelectorAll('.comparison-loupe > div > div:first-child');
  assert.equal(frames.length,2);pointer(surface,'move',90);
  assert.equal(frames[0].style.transform,frames[1].style.transform);assert.match(frames[0].style.transform,/-180px/);
  pointer(surface,'up',90);
  assert(!d.querySelector('.comparison-loupe'));assert.equal(round().hearts,hearts);
});
test('tile route is provisional until release and cancel never removes a pair',t=>{
  const {w,d,load,pointer}=fixture(t,'sacheonseong');
  load('engine.js','faces.js','app.js');
  d.getElementById('all-stages').click();d.querySelector('[data-stage="1"]').click();
  const state=JSON.parse(w.localStorage.getItem('ojjuda-sacheonseong-v1'));
  const pair=w.TileGarden.exposedMoves([state.grid]);
  const [a,b]=[pair.a,pair.b].map(p=>d.querySelector('.tile[data-r="'+p.r+'"][data-c="'+p.c+'"]'));
  d.elementFromPoint=()=>b;
  for(const end of ['cancel','up']){
    pointer(a,'down');pointer(a,'move',90);
    assert(d.querySelector('#connection polyline[stroke-dasharray]'));
    pointer(a,end,90);
    assert(!d.querySelector('#connection polyline[stroke-dasharray]'));
    if(end==='cancel')assert(!d.querySelector('#connection polyline'));
    else assert(d.querySelector('#connection polyline'));
  }
});
