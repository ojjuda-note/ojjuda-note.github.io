import assert from 'node:assert/strict';
import test from 'node:test';
import {JSDOM} from 'jsdom';
import {createGameFeedback} from '../games/yut/feedback.mjs';

function fixture(t,{system=false,vibration=true}={}){
  const dom=new JSDOM('<body></body>',{url:'https://fixture.test/games/yut/',pretendToBeVisual:true}),w=dom.window;
  const pulses=[],media={matches:system,addEventListener(_type,fn){this.changed=fn;}};
  w.matchMedia=()=>media;
  if(vibration)w.navigator.vibrate=pattern=>{pulses.push(pattern);return true;};
  t.after(()=>w.close());
  return {w,media,pulses,feedback:createGameFeedback(w)};
}

test('motion and optional vibration survive reload without changing the game appearance preferences',t=>{
  const {w,feedback,pulses}=fixture(t);
  w.localStorage.setItem('ojjuda.yut.storybook.v1','{"animal":12,"boardTheme":"forest"}');
  assert.equal(feedback.matches,false);assert.equal(feedback.haptics,false);
  assert.equal(feedback.pulse('select'),false);assert.deepEqual(pulses,[]);
  feedback.setReduced(true);feedback.setHaptics(true);feedback.pulse('reveal');
  assert.equal(w.document.documentElement.dataset.yutMotion,'reduced');
  assert.deepEqual(pulses,[[18,35,22]]);
  const again=createGameFeedback(w);
  assert.equal(again.matches,true);assert.equal(again.haptics,true);
  assert.equal(w.localStorage.getItem('ojjuda.yut.storybook.v1'),'{"animal":12,"boardTheme":"forest"}');
});

test('system reduced motion wins and updates an already open game',t=>{
  const {w,media,feedback}=fixture(t,{system:true});let changes=0;
  feedback.addEventListener('change',()=>changes++);
  feedback.setReduced(false);assert.equal(feedback.matches,true);assert.equal(feedback.systemReduced,true);
  media.matches=false;media.changed();
  assert.equal(feedback.matches,false);assert.equal(w.document.documentElement.dataset.yutMotion,'full');
  assert.equal(changes,2);
});

test('disabled, unsupported and hidden-page vibration never fires a game pulse',t=>{
  const {w,feedback,pulses}=fixture(t);feedback.setHaptics(true);
  Object.defineProperty(w.document,'hidden',{configurable:true,value:true});
  assert.equal(feedback.pulse('capture'),false);assert.deepEqual(pulses,[]);
  Object.defineProperty(w.document,'hidden',{configurable:true,value:false});
  feedback.pulse('capture');feedback.setHaptics(false);feedback.pulse('finish');
  assert.deepEqual(pulses,[[18,35,18],0]);
  const noVibration=fixture(t,{vibration:false}).feedback;
  noVibration.setHaptics(true);assert.equal(noVibration.supported,false);assert.equal(noVibration.pulse('select'),false);
});

test('blocked storage retains the current preference and malformed storage keeps safe defaults',t=>{
  const {w}=fixture(t);w.localStorage.setItem('ojjuda.yut.feedback.v1','broken');
  const feedback=createGameFeedback(w);assert.equal(feedback.matches,false);assert.equal(feedback.haptics,false);
  Object.defineProperty(w,'localStorage',{get(){throw Error('unavailable');}});
  feedback.setReduced(true);feedback.setHaptics(true);
  assert.equal(feedback.matches,true);assert.equal(feedback.haptics,true);
  assert.doesNotThrow(()=>createGameFeedback(w));
});
