const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');

const html=fs.readFileSync(path.join(__dirname,'../world.html'),'utf8');
function memberRoute(){
  const start=html.indexOf('function captureWorldRoute()'),end=html.indexOf('function worldRootBack()',start);
  const context={URL,location:{href:'https://fixture.test/world.html?admin=overview'},P:{},
    worldNavigation:null,worldParkNotes:null,document:{querySelectorAll:()=>[]},
    sr:{tab({tab}){context.tab=tab;}},worldMainTab:()=>context.tab};
  vm.runInNewContext(html.slice(start,end),context);
  return context;
}
test('restoring a retired history entry drops its administrator data and opens settings',()=>{
  const context=memberRoute();
  context.restoreWorldRoute({tab:'admin',service:'park',owner:'previous-member',section:'cards'});
  assert.equal(context.tab,'my');
  assert.equal(new URL(context.worldRouteUrl(context.captureWorldRoute())).search,'?tab=my');
});

test('ordinary World routes keep their own hash and return to normal settings',()=>{
  const context=memberRoute();
  context.location.href='https://fixture.test/world.html?game=restaurants&restaurantId=cafe&from=together&source=doori&play_store=1#agit-daily';
  const url=new URL(context.worldRouteUrl({tab:'my'}));
  assert.equal(url.search,'?play_store=1&tab=my');
  assert.equal(url.hash,'');
  context.location.href='https://fixture.test/world.html?tab=group#room=joined';
  assert.equal(new URL(context.worldRouteUrl({tab:'group'})).hash,'#room=joined');
});
