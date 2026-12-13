const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync('shared/location/outing-position.js','utf8');
function fixture(interactive=true) {
  const calls=[], results=[];
  const surface={document:{hidden:false,addEventListener(){}},addEventListener(){},
    navigator:{geolocation:{getCurrentPosition(ok,fail,options){calls.push({ok,fail,options});}}}};
  const timers=new Set();
  vm.runInNewContext(source,{window:surface,setTimeout(fn){timers.add(fn);return fn;},clearTimeout(fn){timers.delete(fn);}});
  const device=surface.OjjudaOutingPosition.device(interactive,()=>!surface.cancelled);
  device.getCurrentPosition(p=>results.push(p),err=>results.push(err.code),{maximumAge:60000,timeout:12000,enableHighAccuracy:false});
  return {calls,results,surface,tick:()=>[...timers].forEach(fn=>fn())};
}
for(const code of [2,3]) test('retry once with fresh precise position after '+code,()=>{
  const {calls,results}=fixture();
  calls[0].fail({code});
  assert.equal(calls[1].options.maximumAge,0);
  assert.equal(calls[1].options.enableHighAccuracy,true);
  calls[0].ok('stale');
  calls[1].ok('fresh');
  calls[1].fail({code});
  assert.deepEqual(results,['fresh']);
  assert.equal(calls.length,2);
});
test('never escalate automatic, denied, cancelled, background or changed account reads',()=>{
  for(const mode of ['auto','denied','cancel','hidden','account']){
    const {calls,surface}=fixture(mode!=='auto');
    if(mode==='cancel')surface.cancelled=true;
    if(mode==='hidden')surface.document.hidden=true;
    if(mode==='account')surface.OjjudaGetClient=()=>({});
    calls[0].fail({code:mode==='denied'?1:2});
    assert.equal(calls.length,1,mode);
  }
});
test('silent providers release the UI once and ignore delayed results',()=>{
  for(const interactive of [false,true]){
    const {calls,results,tick}=fixture(interactive);
    tick();
    if(interactive)tick();
    assert.equal(calls.length,interactive?2:1);
    for(const call of calls)call.ok('late');
    tick();
    assert.deepEqual(results,[3]);
  }
});
