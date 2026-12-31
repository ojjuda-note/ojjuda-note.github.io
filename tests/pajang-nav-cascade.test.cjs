const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');
const cssom=require('rrweb-cssom');

// A narrow cascade regression for the actual Pajang navigation selectors.
// This does not render a browser or use JSDOM's getComputedStyle (which does
// not reliably resolve selector specificity). It checks the known CSS rules,
// their media ranges, declaration order and actual document matching only.
const root=path.resolve(__dirname,'..');
const feature=path.join(root,'features/pajang');
const read=relative=>fs.existsSync(path.join(root,relative))
  ?fs.readFileSync(path.join(root,relative),'utf8')
  :execFileSync('git',['show','HEAD:'+relative],{cwd:root,encoding:'utf8'});
const previousMember=process.env.PAJANG_NAV_MEMBER_REF;
const splitValues=text=>text.match(/(?:[^\s()]+|\((?:[^()]|\([^()]*\))*\))+/g)??[];
const four=values=>values.length===1?[values[0],values[0],values[0],values[0]]:
  values.length===2?[values[0],values[1],values[0],values[1]]:
  values.length===3?[values[0],values[1],values[2],values[1]]:values;

function specificity(selector){
  // Matching nav/content selectors currently use only IDs, classes, element
  // names, attributes and simple pseudo-classes. Fail rather than guess if
  // these known rules acquire selector-list pseudo-functions.
  assert.doesNotMatch(selector,/:(?:is|where|not|has)\(/,'extend this narrow audit for '+selector);
  const attributes=selector.match(/\[[^\]]*\]/g)??[];
  let rest=selector.replace(/\[[^\]]*\]/g,'');
  const ids=rest.match(/#[\w-]+/g)??[];
  const classes=rest.match(/\.[\w-]+/g)??[];
  const pseudo=rest.match(/:(?!:)[\w-]+/g)??[];
  rest=rest.replace(/#[\w-]+|\.[\w-]+|:{1,2}[\w-]+/g,'');
  return [ids.length,classes.length+attributes.length+pseudo.length,(rest.match(/[a-zA-Z][\w-]*/g)??[]).length];
}
function stronger(a,b){
  if(!b)return true;
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]>b[i];
  return true;
}
function mediaMatches(media,width){
  return media.split(',').some(part=>{
    const widths=[...part.matchAll(/\((min|max)-width\s*:\s*([\d.]+)px\)/g)];
    return widths.every(([,kind,value])=>kind==='min'?width>=Number(value):width<=Number(value));
  });
}
function expanded(property,value){
  if(property==='inset')return Object.fromEntries(['top','right','bottom','left'].map((key,index)=>[key,four(splitValues(value))[index]]));
  if(property==='padding')return Object.fromEntries(['top','right','bottom','left'].map((key,index)=>['padding-'+key,four(splitValues(value))[index]]));
  if(property==='font')return {'font-size':value.match(/(?:^|\s)(\d+(?:\.\d+)?px)(?:\/|\s)/)?.[1]};
  return {[property]:value};
}

function loadPage(entry){
  const dom=new JSDOM(read('features/pajang/'+entry),{url:'https://pajang.test/features/pajang/'+entry});
  const document=dom.window.document;
  if(entry==='index.html'){
    // Follow the two actual insertion anchors used by the member handoff.
    const source=read('features/pajang/entry.mjs');
    assert.match(source,/querySelector\('link\[href\*="shell\.css"\]'\)\.before\(style\)/);
    assert.match(source,/v3Anchor\.after\(v3\)/);
    for(const template of document.querySelectorAll('template[data-pajang-member-asset]'))template.replaceWith(template.content);
    const station=document.createElement('link');station.rel='stylesheet';
    station.href=source.match(/\bstyle\.href=['"]([^'"]+)['"]/)[1];
    document.querySelector('link[href*="shell.css"]').before(station);
    const member=document.createElement('link');member.rel='stylesheet';
    member.href=source.match(/\bv3\.href=['"]([^'"]+)['"]/)[1];
    document.querySelector('link[href*="entry-design.css"]').after(member);
    document.getElementById('entry-style').remove(); // disabled on member mount
  }
  document.body.classList.add('pj3');
  const station=document.getElementById('station');station.hidden=false;
  station.innerHTML='<div class="station-layout"><nav class="station-nav"><a aria-current="page"><span class="station-nav-icon"><svg></svg></span><span>오늘</span></a><a>사람</a><a>대화</a><a>검사</a><a>내 정보</a></nav><main class="wrap station-content" id="station-content"></main></div>';
  const files=[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>new URL(link.href,document.baseURI))
    .filter(url=>url.origin==='https://pajang.test').map(url=>url.pathname.slice(1));
  assert.ok(files.indexOf('shared/brand/service-header.css')>files.indexOf('features/pajang/member-v3.css'),
    'the real later shared header sheet must participate in this regression');
  assert.ok(files.indexOf('features/pajang/visual.css')>files.indexOf('shared/brand/service-header.css'),
    'the approved visual layer participates after the shared header stylesheet');
  const sheets=files.map(file=>{
    const source=previousMember&&file==='features/pajang/member-v3.css'
      ?execFileSync('git',['show',previousMember+':'+file],{cwd:root,encoding:'utf8'}):read(file);
    // Other loaded sheets are inspected for these selectors but do not enter
    // this navigation-only audit when they contain none.
    return {file,rules:/station-nav|station-content/.test(source)?cssom.parse(source).cssRules:[]};
  });
  return {dom,document,sheets};
}

function cascade(page,node,width){
  const winners={};let order=0;
  function visit(rules){
    for(const rule of rules){
      if(rule.type===4){if(mediaMatches(rule.conditionText||rule.media.mediaText,width))visit(rule.cssRules);continue;}
      if(!rule.selectorText)continue;
      const matching=rule.selectorText.split(',').filter(selector=>/station-nav|station-content/.test(selector)&&node.matches(selector));
      if(!matching.length)continue;
      const spec=matching.map(specificity).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]).at(-1);
      for(let i=0;i<rule.style.length;i++){
        const property=rule.style[i],value=rule.style.getPropertyValue(property);
        const rank=[rule.style.getPropertyPriority(property)==='important'?1:0,...spec,++order];
        for(const [key,text] of Object.entries(expanded(property,value))){
          if(text!==undefined&&stronger(rank,winners[key]?.rank))winners[key]={value:text,rank,selector:matching.join(',')};
        }
      }
    }
  }
  for(const sheet of page.sheets)visit(sheet.rules);
  return property=>winners[property]?.value;
}

for(const entry of ['station.html','index.html']){
  const page=loadPage(entry);
  for(const width of [320,360,430,900,901,1024])test(entry+' member navigation cascade at '+width+'px',()=>{
    const nav=cascade(page,page.document.querySelector('.station-nav'),width);
    const link=cascade(page,page.document.querySelector('.station-nav a'),width);
    const content=cascade(page,page.document.querySelector('.station-content'),width);
    assert.equal(nav('grid-template-columns'),'none','a later shared three-column rule must not win');
    assert.equal(nav('grid-auto-columns'),'minmax(0,1fr)','each destination gets one equal track whatever their number');
    assert.equal(nav('grid-auto-flow'),'column');assert.equal(nav('grid-template-rows'),'auto');
    assert.equal(nav('position'),'fixed');assert.equal(nav('top'),'auto');assert.equal(nav('bottom'),'10px');
    assert.equal(nav('left'),'50%');assert.equal(nav('right'),'auto');assert.equal(nav('transform'),'translateX(-50%)');
    assert.equal(nav('width'),'min(510px,calc(100% - 24px))');assert.equal(nav('gap'),'2px');
    assert.equal(nav('padding-bottom'),'calc(6px + env(safe-area-inset-bottom))');
    assert.equal(nav('padding-left'),'8px');
    assert.equal(nav('padding-right'),'8px');
    assert.equal(link('min-height'),'54px');assert.equal(link('font-size'),'11px');assert.equal(link('gap'),'3px');
    assert.equal(content('padding-bottom'),width<=700?'calc(124px + env(safe-area-inset-bottom,0px))':'calc(112px + env(safe-area-inset-bottom))','content must clear the floating bottom bar and safe area');
  });
}
