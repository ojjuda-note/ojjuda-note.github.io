// A member card carries one colour on its left edge, and that colour is the
// gender the filter dots already use: sky for a man, rose for a woman, a quiet
// lavender when the profile keeps its gender private. This guard keeps the bar
// on every board that shows a member card, keeps it the same width and corner as
// the card, and keeps the two tones apart from each other.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');

const root=path.resolve(__dirname,'..');
const css=fs.readFileSync(path.join(root,'features/pajang/member-v3.css'),'utf8');

function hexes(name){
  const match=css.match(new RegExp('--'+name+'\\s*:\\s*(#[0-9a-fA-F]{6})'));
  return match?match[1].toUpperCase():null;
}
function luminance(hex){
  const channels=[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16)/255)
    .map(value=>value<=0.03928?value/12.92:Math.pow((value+0.055)/1.055,2.4));
  return 0.2126*channels[0]+0.7152*channels[1]+0.0722*channels[2];
}
function hue(hex){
  const [r,g,b]=[1,3,5].map(index=>parseInt(hex.slice(index,index+2),16));
  return {warm:r>g&&r>b,cool:b>r&&b>g};
}

test('the gender bar takes its colour from the avatar the card already carries',()=>{
  assert.match(css,/\.pj3 \.answercard:has\(\.avatar\[data-gender-tone=male\]\)\s*\{--pj-gender-bar:#[0-9a-fA-F]{6}\}/,
    'a card with a male portrait turns its bar');
  assert.match(css,/\.pj3 \.answercard:has\(\.avatar\[data-gender-tone=female\]\)\s*\{--pj-gender-bar:#[0-9a-fA-F]{6}\}/,
    'a card with a female portrait turns its bar');
});

test('a card without a gender keeps a neutral bar instead of a wrong one',()=>{
  assert.match(css,/\.pj3 \.answercard \{--pj-gender-bar:#[0-9a-fA-F]{6}\}/,'every card has a fallback tone');
});

test('the bar is a five pixel spine on the card corner',()=>{
  for(const board of ['#answers','#intros','#matches','.pick-day']){
    const selector=board.startsWith('#')?'\\.pj3 '+board.replace('#','\\#'):'.pj3 '+board;
    assert.match(css,new RegExp(selector+' \\.answercard::before\\s*[,\\{]'),board+' draws a bar on its cards');
  }
  const bodies=[...css.matchAll(/\.answercard::before\s*(?:,\s*[^{]+)?\{([^}]*)\}/g)].map(row=>row[1]);
  assert.ok(bodies.length>=2,'the bar rules are present');
  for(const body of bodies){
    assert.match(body,/width:5px/,'the bar is 5px wide');
    assert.match(body,/border-radius:18px 0 0 18px/,'the bar follows the card corner');
    assert.match(body,/left:0/,'the bar sits on the left edge');
  }
});

test('the two genders stay apart in lightness and hue',()=>{
  const male=(css.match(/data-gender-tone=male\]\)\s*\{--pj-gender-bar:(#[0-9a-fA-F]{6})\}/)||[])[1];
  const female=(css.match(/data-gender-tone=female\]\)\s*\{--pj-gender-bar:(#[0-9a-fA-F]{6})\}/)||[])[1];
  assert.ok(male&&female,'both tones are declared');
  assert.ok(hue(male).cool&&!hue(male).warm,'the male bar is the sky of the filter dot: '+male);
  assert.ok(hue(female).warm&&!hue(female).cool,'the female bar is the rose of the filter dot: '+female);
  for(const [name,tone] of [['male',male],['female',female]]){
    const light=luminance(tone);
    assert.ok(light>0.35&&light<0.85,name+' bar stays a pastel: '+tone+' ('+light.toFixed(2)+')');
  }
  assert.notEqual(male,female,'the two bars are different colours');
});

test('no decorative stripe is left on the cards the bar replaced',()=>{
  assert.doesNotMatch(css,/answercard:nth-of-type\(4n\+[234]\)::before/,'the old four-colour stripe cycle is gone');
});
