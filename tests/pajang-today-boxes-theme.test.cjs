// The three boxes on 파장 오늘 borrow the world theme palette instead of inventing
// colours. This guard checks that the shared theme engine really publishes a
// palette for every calendar theme and weather state it can produce, and that the
// member stylesheet maps the three boxes onto those variables.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');

const root=path.resolve(__dirname,'..');
const themesJs=fs.readFileSync(path.join(root,'app/world/world-themes.js'),'utf8');
const themesCss=fs.readFileSync(path.join(root,'app/world/world-themes.css'),'utf8');
const memberCss=fs.readFileSync(path.join(root,'features/pajang/member-v3.css'),'utf8');

function catalog(){
  const order=themesJs.match(/const order=\[([^\]]+)\]/);
  assert.ok(order,'world-themes.js keeps an explicit theme order');
  const keys=order[1].split(',').map(value=>value.trim().replace(/^'|'$/g,'')).filter(Boolean);
  const names=[...themesJs.matchAll(/(?:^|[{,])\s*([a-z]+):\{name:'/g)].map(row=>row[1]);
  return {keys,names};
}
const parse=match=>Object.fromEntries(match.map(row=>[row[1],row[2]]));

test('the shared palette publishes one tint and one ink for every calendar theme',()=>{
  const {keys}=catalog();
  assert.equal(keys.length,19,'the calendar engine knows nineteen themes: '+keys.join(','));
  const soft=parse([...themesCss.matchAll(/:root\[data-world-theme="([a-z]+)"\]\{([^}]*)\}/g)]);
  // classic inherits the base :root palette instead of repeating it.
  const base=themesCss.match(/^:root\{([^}]*)\}/m);
  if(base) soft.classic=[soft.classic,base[1]].filter(Boolean).join(';');
  const missing=[];
  for(const key of keys){
    const block=soft[key];
    if(!block||!/--season-soft:/.test(block)||!/--season-accent:/.test(block)) missing.push(key);
  }
  assert.deepEqual(missing,[],'every theme keeps --season-soft and --season-accent');
  const declared=Object.keys(soft);
  assert.deepEqual(declared.filter(key=>!keys.includes(key)),[],'no palette entry without a theme');
});

test('rain and snow repaint the same palette variables',()=>{
  for(const weather of ['rain','snow']){
    const block=themesCss.match(new RegExp(':root\\[data-world-weather="'+weather+'"\\]\\{([^}]*)\\}'));
    assert.ok(block,weather+' has its own palette block');
    assert.match(block[1],/--season-soft:/,weather+' moves the shared tint');
    assert.match(block[1],/--season-accent:/,weather+' moves the shared ink');
  }
});

test('the three today boxes derive their tints from the season palette',()=>{
  const style=memberCss.match(/\.pj3 \{\s*--pj3-box-question-bg:[\s\S]*?\n\}/);
  assert.ok(style,'member-v3.css declares the today box variables');
  const block=style[0];
  for(const name of ['--pj3-box-question-bg','--pj3-box-question-line','--pj3-box-feed-bg','--pj3-box-feed-line','--pj3-box-menu-bg','--pj3-box-menu-line','--pj3-box-accent']){
    assert.match(block,new RegExp(name.replace(/-/g,'\\-')+':color-mix\\(in srgb,var\\(--season-(?:soft|accent)'),
      name+' mixes a season colour instead of a fixed one');
  }
  assert.doesNotMatch(block,/gradient/,'the boxes stay flat colour, never a gradient');
});

test('each box paints its own tint and hairline',()=>{
  const boxes={
    question:{selector:'.pj3 .balance-hero .pajang-question-card',tint:'--pj3-box-question-bg',line:'--pj3-box-question-line'},
    menu:{selector:'.pj3 .balance-hero .today-actions',tint:'--pj3-box-menu-bg',line:'--pj3-box-menu-line'},
    answers:{selector:'.pj3 .today-feed-col',tint:'--pj3-box-feed-bg',line:'--pj3-box-feed-line'}};
  for(const [name,box] of Object.entries(boxes)){
    const escaped=box.selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const bodies=[...memberCss.matchAll(new RegExp(escaped+' \\{([^}]*)\\}','g'))].map(rule=>rule[1]);
    assert.ok(bodies.length,name+' has its own rule');
    assert.ok(bodies.some(body=>new RegExp('background:var\\(\\'+box.tint+'\\)').test(body)),name+' paints '+box.tint);
    assert.ok(bodies.some(body=>new RegExp('border:1px solid var\\(\\'+box.line+'\\)').test(body)),name+' draws its hairline');
  }
});

test('the question alone carries the current theme art and the answer keeps its paper surface',()=>{
  assert.match(memberCss,/\.pj3 \.balance-hero \.letter-copy \{[^}]*background:transparent/,
    'the shared wrapper no longer paints the whole question and form');
  const art=memberCss.match(/\.pj3 \.balance-hero \.pajang-question-card::before \{([^}]*)\}/);
  assert.ok(art,'the question owns its illustration layer');
  assert.match(art[1],/background-image:var\(--hero-art,none\)/,'the illustration comes from the existing theme');
  assert.match(art[1],/pointer-events:none/,'the illustration cannot cover date or budget controls');
  assert.match(memberCss,/\.pj3 \.balance-hero \.pajang-answer-card \{[^}]*background:var\(--pj-card\)/,
    'answer controls have a separate paper background');
});

test('the shortcut menu keeps three equal cells and loses the old dot separators',()=>{
  assert.match(memberCss,/\.pj3 \.balance-hero \.today-actions \{[^}]*grid-template-columns:minmax\(0,1fr\) minmax\(0,1\.22fr\) minmax\(0,1fr\)/,
    'the menu is a three-way grid');
  assert.match(memberCss,/\.pj3 \.balance-hero \.today-actions > \* \+ \*::before \{display:none\}/,
    'the text-row dots are gone');
});

test('the cards stay paper so the box reads above them',()=>{
  const card=memberCss.match(/\.pj3 \.today-feed-col \.answercard,[\s\S]*?\{background:var\(--pj-card\)\}/);
  assert.ok(card,'answer cards keep the white paper fill inside the tinted box');
  assert.match(memberCss,/\.pj3 \.today-feed-col \.answercard,\n/,'the card rule is scoped to the answers box');
});
