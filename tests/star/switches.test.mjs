import test from 'node:test';
import assert from 'node:assert/strict';
import {satelliteLayer} from '../../star/satellites.js';
import {aircraftLayer} from '../../star/aircraft.js';

function setup(t,blocked=false){
 const storage=new Map(),elements=new Map(),workers=[];
 const element=id=>{
  if(!elements.has(id)){
   const flags=new Set();
   elements.set(id,{
    value:'',open:false,checked:false,flags,
    classList:{toggle:(name,on)=>on?flags.add(name):flags.delete(name),add:n=>flags.add(n),remove:n=>flags.delete(n)},
    toggleAttribute(name,on){if(on)flags.add(name);else flags.delete(name);},
    showModal(){this.open=true;},close(){this.open=false;},setAttribute(){},addEventListener(){},replaceChildren(){}
   });
  }
  return elements.get(id);
 };
 globalThis.localStorage={
  getItem(k){if(blocked)throw Error();return storage.get(k)??null;},
  setItem(k,v){if(blocked)throw Error();storage.set(k,v);}
 };
 globalThis.document={getElementById:element};
 globalThis.Path2D=class{};
 globalThis.Worker=class{
  constructor(){workers.push(this);}
  postMessage(){}
  terminate(){this.stopped=true;}
 };
 const requests=[];
 t.mock.method(globalThis,'fetch',(_url,opt)=>{requests.push(opt.signal);return new Promise(()=>{});});
 t.mock.timers.enable({apis:['setInterval','setTimeout','Date']});
 const init=()=>{
  const options={place:{lat:36,lon:128},isActive:()=>true,redraw(){},onRemove(){}};
  const layers={satellite:satelliteLayer(options),aircraft:aircraftLayer(options)};
  t.after(()=>{layers.satellite.pause();layers.aircraft.pause();});
  return layers;
 };
 t.after(()=>{for(const k of ['localStorage','document','Path2D','Worker'])delete globalThis[k];});
 return {init,requests,workers,element};
}

for(const kind of ['satellite','aircraft']){
 test(kind+' 스위치를 꺼도 창이 유지되며 재진입·새로고침 후에도 직접 켤 때까지 꺼져 있다',t=>{
  const {init,requests,workers,element}=setup(t);
  const toggle=element(kind+'Layer'),dialog=element(kind+'Finder'),picker=element(kind+'Picker');
  const layer=init()[kind];
  layer.open();
  assert.equal(toggle.checked,true);
  assert.equal(picker.flags.has('on'),true);
  toggle.checked=false;toggle.onchange();
  assert.equal(dialog.open,true);
  assert.equal(toggle.checked,false);
  assert.equal(picker.flags.has('on'),false);
  assert.equal(dialog.flags.has('data-off'),true);
  if(kind==='satellite')assert.ok(workers[0].stopped);
  else assert.ok(requests[0].aborted);
  dialog.close();layer.open();layer.resume();
  assert.equal(toggle.checked,false);
  dialog.close();const fresh=init()[kind];fresh.resume();fresh.open();
  assert.equal(toggle.checked,false);
  t.mock.timers.tick(60000);
  assert.equal(workers.length+requests.length,1);
  toggle.checked=true;toggle.onchange();
  assert.equal(dialog.open,true);
  assert.equal(dialog.flags.has('data-off'),false);
  assert.equal(picker.flags.has('on'),true);
  assert.equal(workers.length+requests.length,2);
  dialog.close();fresh.open();assert.equal(toggle.checked,true);
  assert.equal(workers.length+requests.length,2);
 });
}
test('저장소 사용이 차단돼도 인공위성과 비행기 표시를 독립적으로 유지한다',t=>{
 const {init,element}=setup(t,true),layers=init();
 layers.satellite.open();
 const sat=element('satelliteLayer'),air=element('aircraftLayer');
 sat.checked=false;sat.onchange();element('satelliteFinder').close();
 layers.aircraft.open();assert.equal(air.checked,true);
 air.checked=false;air.onchange();element('aircraftFinder').close();
 layers.satellite.open();assert.equal(sat.checked,false);
 sat.checked=true;sat.onchange();element('satelliteFinder').close();
 layers.aircraft.open();assert.equal(air.checked,false);assert.equal(sat.checked,true);
});
