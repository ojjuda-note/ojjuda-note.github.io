import test from 'node:test';
import assert from 'node:assert/strict';
import {satelliteLayer} from '../../star/satellites.js';

function setup(t,blocked=false){
 const storage=new Map(),elements=new Map(),workers=[];
 const element=id=>{
  if(!elements.has(id)){
   const flags=new Set();
   elements.set(id,{
    value:'',open:false,checked:false,flags,
    classList:{toggle:(name,on)=>on?flags.add(name):flags.delete(name)},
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
 globalThis.Worker=class{
  constructor(){workers.push(this);}
  postMessage(){}
  terminate(){this.stopped=true;}
 };
 const init=()=>{
  const layer=satelliteLayer({place:{lat:36,lon:128},isActive:()=>true,redraw(){},onRemove(){}});
  t.after(()=>layer.pause());
  return layer;
 };
 t.after(()=>{for(const k of ['localStorage','document','Worker'])delete globalThis[k];});
 return {init,workers,element};
}

test('위성 표시를 꺼도 창이 유지되며 다시 열거나 새로고침해도 켜지지 않는다',t=>{
 const {init,workers,element}=setup(t);
 const toggle=element('satelliteLayer'),dialog=element('satelliteFinder'),picker=element('satellitePicker');
 const layer=init();
 layer.open();
 assert.equal(toggle.checked,true);
 assert.equal(picker.flags.has('on'),true);
 toggle.checked=false;toggle.onchange();
 assert.equal(dialog.open,true);
 assert.equal(toggle.checked,false);
 assert.equal(picker.flags.has('on'),false);
 assert.equal(dialog.flags.has('data-off'),true);
 assert.ok(workers[0].stopped);
 dialog.close();layer.open();layer.resume();
 assert.equal(toggle.checked,false);
 dialog.close();const fresh=init();fresh.resume();fresh.open();
 assert.equal(toggle.checked,false);
 assert.equal(workers.length,1);
 toggle.checked=true;toggle.onchange();
 assert.equal(dialog.open,true);
 assert.equal(dialog.flags.has('data-off'),false);
 assert.equal(picker.flags.has('on'),true);
 assert.equal(workers.length,2);
 dialog.close();fresh.open();assert.equal(toggle.checked,true);
 assert.equal(workers.length,2);
});
test('저장소가 차단돼도 창을 다시 열면 위성 표시 설정을 유지한다',t=>{
 const {init,element}=setup(t,true),layer=init();
 layer.open();
 const sat=element('satelliteLayer');
 sat.checked=false;sat.onchange();element('satelliteFinder').close();
 layer.open();assert.equal(sat.checked,false);
 sat.checked=true;sat.onchange();element('satelliteFinder').close();
 layer.open();assert.equal(sat.checked,true);
});
