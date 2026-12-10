const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const test=require('node:test');
const {JSDOM}=require('jsdom');
const cssom=require('rrweb-cssom');

// Narrow cascade checks for the editors and focus indicators. JSDOM provides
// selector/focus matching only; its getComputedStyle is not a cascade oracle.
const root=path.resolve(__dirname,'..');
const read=file=>fs.existsSync(path.join(root,file))?fs.readFileSync(path.join(root,file),'utf8'):
  execFileSync('git',['show','HEAD:'+file],{cwd:root,encoding:'utf8'});
const dom=new JSDOM(read('features/pajang/station.html'),{url:'https://pajang.test/features/pajang/station.html'});
const doc=dom.window.document;doc.body.classList.add('pj3');
const station=doc.querySelector('#station');station.hidden=false;
station.innerHTML=`<div class="station-layout"><main class="station-content wrap">
  <div class="seg harmony-seg" role="tablist"><button type="button" role="tab" aria-selected="true" class="on">어울리는 사람</button><button type="button" role="tab" aria-selected="false">질문 답변</button></div>
  <div class="answer-bar"><button type="button" class="question-picker" aria-haspopup="dialog">오늘 오후 질문 고르기</button></div>
  <section class="balance-hero"><div class="letter-copy"><div class="pajang-answer-card">
    <div class="pajang-written"><textarea id="today-answer-body"></textarea></div>
    <form class="balance-reason"><textarea id="balance-reason"></textarea></form>
  </div></div></section></main>
  <dialog class="dialog" open><form class="past-balance-form"><fieldset class="past-choices">
    <label class="balance-choice" aria-pressed="false"><input type="radio" name="past-choice"><span>보기</span></label>
    </fieldset><textarea id="past-balance-reason"></textarea></form></dialog></div>`;

// These are the loaded sheets with rules for these Pajang controls or common
// element focus/font rules. Keep their actual HTML order, including the shared
// header loaded after the member sheet. The other sheets use separate scopes.
const relevant=new Set(['features/pajang/station.css','features/pajang/assessments.css',
  'features/pajang/letterroom.css','features/pajang/entry-design.css',
  'features/pajang/member-v3.css','shared/brand/service-header.css']);
const sheets=[...doc.querySelectorAll('link[rel=stylesheet]')].map(link=>new URL(link.href).pathname.slice(1))
  .filter(file=>relevant.has(file)).map(file=>cssom.parse(process.env.PAJANG_INPUT_MEMBER_REF&&file==='features/pajang/member-v3.css'
    ?execFileSync('git',['show',process.env.PAJANG_INPUT_MEMBER_REF+':'+file],{cwd:root,encoding:'utf8'}):read(file)).cssRules);

function selectors(text){
  const result=[];let depth=0,start=0;
  for(let i=0;i<text.length;i++){
    if(text[i]==='('||text[i]==='[')depth++;
    if(text[i]===')'||text[i]===']')depth--;
    if(text[i]===','&&!depth){result.push(text.slice(start,i));start=i+1;}
  }
  result.push(text.slice(start));return result;
}
function specificity(selector){
  let extra=[0,0,0];
  selector=selector.replace(/:(has|is|not|where)\(([^()]*)\)/g,(_,kind,inside)=>{
    if(kind!=='where'){
      const value=selectors(inside).map(specificity).sort(compare).at(-1);
      extra=extra.map((n,i)=>n+value[i]);
    }
    return '';
  });
  assert.doesNotMatch(selector,/:(?:has|is|not|where)\(/,'extend the narrow selector audit if these controls gain nested pseudo-functions');
  const attrs=(selector.match(/\[[^\]]*\]/g)??[]).length;
  let rest=selector.replace(/\[[^\]]*\]/g,'');
  const ids=(rest.match(/#[\w-]+/g)??[]).length;
  const classes=(rest.match(/\.[\w-]+|:(?!:)[\w-]+/g)??[]).length;
  rest=rest.replace(/#[\w-]+|\.[\w-]+|:{1,2}[\w-]+/g,'');
  return [extra[0]+ids,extra[1]+attrs+classes,extra[2]+(rest.match(/[a-zA-Z][\w-]*/g)??[]).length];
}
function compare(a,b){for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];return 0;}
function expanded(property,value){
  if(property==='font')return {'font-size':value.match(/(?:^|\s)([\d.]+px)(?:\/|\s)/)?.[1]};
  if(property==='background')return {'background-color':value};
  if(property==='outline'){
    const match=value.match(/^([\d.]+px)\s+(solid|dashed|dotted)\s+(.+)$/);
    return match?{'outline-width':match[1],'outline-style':match[2],'outline-color':match[3]}:{'outline-width':'0','outline-style':'none'};
  }
  return {[property]:value};
}
function cascade(node,width){
  const result={};let order=0;
  function visit(rules){for(const rule of rules){
    if(rule.cssRules){
      const media=rule.conditionText||rule.media?.mediaText||'';
      if(/prefers-reduced-motion/.test(media))continue;
      if([...media.matchAll(/\((min|max)-width:\s*([\d.]+)px\)/g)].some(([,kind,n])=>kind==='min'?width<+n:width>+n))continue;
      visit(rule.cssRules);continue;
    }
    if(!rule.selectorText)continue;
    const matches=selectors(rule.selectorText).filter(selector=>{
      if(selector.includes('::'))return false; // Pseudo-elements are not these controls.
      try{return node.matches(selector);}catch(error){throw new Error('Cannot match '+selector+': '+error.message);}
    });
    if(!matches.length)continue;
    const spec=matches.map(specificity).sort(compare).at(-1);
    for(let i=0;i<rule.style.length;i++){
      const property=rule.style[i],value=rule.style.getPropertyValue(property);
      const rank=[rule.style.getPropertyPriority(property)==='important'?1:0,...spec,++order];
      for(const [key,text] of Object.entries(expanded(property,value)))if(text!==undefined&&(!result[key]||compare(rank,result[key].rank)>=0))result[key]={value:text,rank};
    }
  }}
  for(const rules of sheets)visit(rules);return result;
}
function value(node,property,width){
  const current=cascade(node,width)[property]?.value;
  if(current===undefined)return property.startsWith('--')&&node.parentElement?value(node.parentElement,property,width):undefined;
  return current.replace(/var\((--[\w-]+)(?:,([^()]+))?\)/g,(_,key,fallback)=>value(node,key,width)??fallback??'');
}
function contrast(a,b){
  const luminance=text=>{
    assert.match(text,/^#[\da-f]{3}(?:[\da-f]{3})?$/i,'these focused surfaces use resolved hex colours');
    const hex=text.length===4?text.slice(1).split('').map(x=>x+x).join(''):text.slice(1);
    const rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
    return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
  };
  const [hi,lo]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05);
}
function visibleRing(node,width){
  assert.ok(parseFloat(value(node,'outline-width',width))>=2,'keyboard focus has a substantial outline');
  assert.notEqual(value(node,'outline-style',width),'none');
  assert.ok(contrast(value(node,'outline-color',width),value(node,'background-color',width))>=3,
    'the focus outline contrasts with the surface it is drawn on');
}

for(const width of [320,360,430]){
  test('selected harmony tab has a keyboard focus ring at '+width+'px',()=>{
    const tab=doc.querySelector('.harmony-seg [aria-selected=true]');tab.focus();
    assert.equal(doc.activeElement,tab);
    assert.ok(parseFloat(value(tab,'outline-width',width))>=2,'keyboard focus has a substantial outline');
    assert.notEqual(value(tab,'outline-style',width),'none');
    assert.ok(parseFloat(value(tab,'outline-offset',width))<0,'the focus ring stays inside the tab row');
  });
  test('the question picker has visible keyboard focus at '+width+'px',()=>{
    const button=doc.querySelector('.question-picker');button.focus();
    assert.equal(doc.activeElement,button);visibleRing(button,width);
  });
  test('question and reason editors keep the mobile input size and keyboard focus at '+width+'px',()=>{
    for(const id of ['today-answer-body','balance-reason','past-balance-reason']){
      const field=doc.getElementById(id);field.focus();
      assert.ok(parseFloat(value(field,'font-size',width))>=16,id+' must not fall below the established 16px input size');
      visibleRing(field,width);
    }
  });
  test('hidden past-choice radios expose focus on their visible label at '+width+'px',()=>{
    const label=doc.querySelector('.past-choices label'),input=label.querySelector('input');
    input.focus();assert.equal(value(input,'opacity',width),'0');
    for(const selected of ['false','true']){input.checked=selected==='true';label.setAttribute('aria-pressed',selected);visibleRing(label,width);}
  });
}
