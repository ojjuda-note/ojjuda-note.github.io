const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const {screen,until}=require('./onecard-dom-fixture.cjs');

function pointer(win,target,type,x,y){
  const e=new win.MouseEvent(type,{clientX:x,clientY:y,bubbles:true,cancelable:true});
  Object.assign(e,{pointerId:2,pointerType:'touch',isPrimary:true});
  target.dispatchEvent(e);
}
function section(file,start,stop){
  return fs.readFileSync(path.join(__dirname,'../games',file),'utf8').split(start)[1].split(stop)[0];
}
test('One Card: horizontal pan and cancelled swipe never submit, upward swipe retains suit choice',async()=>{
  const engine=await import('../games/onecard/engine.mjs');
  const state=engine.createGame({players:Array.from({length:5},(_,i)=>({id:i?'bot-'+(i-1):'me',name:'사람'+i,bot:i>0})),seed:7211});
  const deck=engine.makeDeck().filter(id=>!['S-7','S-4','D-9'].includes(id));
  state.players.forEach((p,i)=>{p.hand=i?deck.splice(0,2):['D-9','S-7'];p.calledOne=false;});
  Object.assign(state,{discard:['S-4'],currentSuit:engine.cardInfo('S-4').suit,deck,lastEvents:[]});
  const s=await screen({saved:{state,opponents:4}});
  try{
    s.click('#resume-solo');await until(()=>!s.find('#draw-button').disabled,'resumed');
    const card=s.find('#hand [data-card="S-7"]');
    for(const [x,y,type,open] of [[240,495,'pointerup',false],[130,380,'pointercancel',false],[130,380,'pointerup',true]]){
      pointer(s.w,card,'pointerdown',125,500);
      pointer(s.w,card,'pointermove',x,y);
      pointer(s.w,card,type,x,y);
      assert.equal(s.find('#sheet').open,open);
    }
    assert.equal(s.all('.suit-choice').length,4);assert.deepEqual(s.errors,[]);
  }finally{s.close();}
});
test('Matgo: a matching target is mandatory and a stale turn cancels submission',async()=>{
  const {bindMonthDrop}=await import('../games/matgo/matgo-view.mjs');
  const {window:w}=new JSDOM('<button>3월</button><div></div>');
  const [card,stack]=w.document.body.children;
  stack.getBoundingClientRect=()=>({left:50,right:90,top:100,bottom:150,width:40,height:50});
  let key=1,count=0;
  bindMonthDrop(card,3,()=>[stack],()=>key,()=>count++);
  for(const [x,stale,expected] of [[130,false,0],[65,true,0],[65,false,1]]){
    pointer(w,card,'pointerdown',65,300);
    pointer(w,card,'pointermove',x,125);
    if(stale)key++;
    pointer(w,card,'pointerup',x,125);
    assert.equal(count,expected);assert.equal(stack.style.outline,'');assert.equal(w.document.body.children.length,2);
  }
  w.close();
});
test('Yut: a back tile scores the actual capture without mutating the match',async()=>{
  const rules=await import('../games/yut/rules.mjs');
  const assess=Function('previewMove','HOME','FINISH','nodeName','position','return function assessRoute'+section('yut/play.mjs','function assessRoute','function allMoves'))(rules.move,rules.HOME,rules.FINISH,rules.nodeName,rules.position);
  const state={...rules.newGame(2,12,'island',4,[],[12,21]),eventTiles:{3:'back'},islandTiles:{}};
  state.pawns[1][0]=[1,2];
  const rolled=rules.roll(state,[1,1,1,0]),before=JSON.stringify(rolled);
  const result=assess(rolled,{...rules.moves(rolled,3)[0],steps:3});
  assert.match(result.tip,/1마리 잡기/);assert.equal(JSON.stringify(rolled),before);
});
test('Tank: target from the minimap, release on repeat, restore auto when aiming',()=>{
  const simulate=Function('const cv={width:800,getBoundingClientRect:()=>({left:0,top:0})},dpr=1,miniRight=790,miniY=50,W=800,MH=400,GW=10,scale=1,pickerOpen=false,tanks=[{x:400,y:200,hp:50,name:"BLUE"}],clamp=(n,a,b)=>Math.min(b,Math.max(a,n)),showBanner=()=>{},pan=true;let state="watch",camManual=false;let cameraSeat=-1;'+section('tank/index.html','let cameraSeat=-1;','function drawMini()')+'const tap=()=>{followAt({clientX:700,clientY:94});return cameraSeat;};const results=[tap(),tap(),tap()];state="aim";updateCam();return [...results,cameraSeat];');
  assert.deepEqual(simulate(),[0,-1,0,-1]);
});
test('Tour: follow a surviving seat, track asset differences, release on bankruptcy',()=>{
  const simulate=Function('const G={players:[{money:10},{money:30}],turn:0},assets=p=>p.money,room={status:"active"},spectating=()=>true,camFollow=p=>seen.push(G.players.indexOf(p)),seen=[];let pinnedSeat=null, previousAssets=[], assetChanges=[];'+section('ojjuda-tour/marble-online.js','let pinnedSeat=null, previousAssets=[], assetChanges=[];','function controls()')+'trackStandings(true);pinnedSeat=1;G.players[1].money+=20;trackStandings(false);const change=assetChanges[1];G.players[1].bankrupt=true;trackStandings(false);return [seen,change,pinnedSeat];');
  assert.deepEqual(simulate(),[[0,1,0],20,null]);
});
