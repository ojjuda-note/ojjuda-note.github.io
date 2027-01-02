const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('note/preview.js'),css=read('park/design.css');
const fit=source.slice(source.indexOf('function fitPhotoQuote('),source.indexOf('function refreshExpandedBodies('));
const editor=source.slice(source.indexOf('function resizeComposerText('),source.indexOf('function composerPhotoOverflows('));
test('long feed and reply text stays at its CSS size, including on refresh',()=>{
 for(const selector of ['#feed-list','#reply-list','.park-fit-probe']) {
  const quote={style:{fontSize:'12px'},scrollHeight:360};
  const photo={isConnected:true,style:{},getBoundingClientRect:()=>({width:320,height:320}),closest:s=>s.includes(selector),matches:()=>false};
  const ctx={photo,quote,tagRow:{},fitTagRow:()=>{},inkCards:new Map(),photoQuoteClipped:()=>true,getComputedStyle:()=>({paddingTop:'41px',paddingBottom:'52px',rowGap:'3px'})};
  vm.runInNewContext(fit+'\nfitPhotoQuote(photo, quote, tagRow);',ctx);
  assert.equal(quote.style.fontSize,'');
  assert.equal(photo.style.height,'465px');
 }
 assert.match(css,/#main #feed-list \.card-quote[^\n]*\{font-size:clamp\(20px,5\.65vw,22px\)/);
 assert.match(css,/#main #reply-list \.card-quote[^\n]*\{font-size:18px\}/);
 assert.match(source,/if \(!hiddenEvent\) \{\s*const full = node\('details', 'note-full-body'\)/);
});
test('writing long content retains a readable minimum and uses the existing scroll limit',()=>{
 const text={style:{},scrollHeight:800};
 const ctx={text,$:()=>({clientHeight:320}),fitComposerWidth:()=>{},getComputedStyle:()=>({fontSize:'16px'})};
 vm.runInNewContext(editor+'\nresizeComposerText();',ctx);
 assert.equal(text.style.fontSize,'20px');
 assert.equal(text.style.height,'250px');
 assert.match(css,/#composer-backdrop \.compose-photo #compose-text \{overflow-y:auto;line-height:1\.55;word-break:keep-all;overflow-wrap:anywhere\}/);
});
test('Park menus use 18px and app release is synchronized',()=>{
 assert.match(css,/\.bottomnav > button[\s\S]*?font-size:18px; line-height:1\.4/);
 const {version}=JSON.parse(read('park/version.json'));
 assert.ok(read('park/index.html').includes('name="ojjuda-app-version" content="'+version+'"'));
 assert.ok(read('world.html').includes("park:{name:'오쭈다 마음',version:'"+version+"'"));
 assert.match(read('park/index.html'),/\/note\/preview\.js\?v=20270102-evening2/);
});

test('decorative ink gets a native reading copy; delicate fonts have a contrast floor',()=>{
 assert.match(source,/if \(useInk && !expanded\) \{[\s\S]*?park-reading-copy/);
 assert.match(css,/\.park-reading-copy[\s\S]*?background:#fff9ef;color:#211c17;font:700 clamp\(20px/);
});

test('cards limit the visible tag chips without removing saved tags from the model',()=>{
 const line=source.match(/const cardTags = ([^;]+);/)[1];
 const actual=vm.runInNewContext(line,{card:{tags:['퇴근','소파','회사','저녁','일상']}});
 assert.deepEqual(Array.from(actual),['퇴근','소파','회사']);
});


test('native reading copy and full-text disclosure are mutually exclusive',()=>{
 const create=source.slice(source.indexOf('function cardElement('),source.indexOf('function fillCardQuote('));
 assert.match(create,/if \(useInk && !expanded\) \{[\s\S]*?expandedBodyEntries\.add\(\{ item, photo, quote, tagRow, readable \}\);\s*\} else if \(!hiddenEvent\) \{/);
 const fn=source.slice(source.indexOf('function refreshExpandedBodies('),source.indexOf('// Optional brush engine'));
 for(const [ready,clipped,hidden] of [[true,false,false],[true,true,false],[false,true,false],[false,false,true]]){
  const photo={getBoundingClientRect:()=>({width:320})},readable={},item={isConnected:true};
  const ctx={photo,readable,quoteFitEntries:new Set(),expandedBodyEntries:new Set([{photo,readable,item}]),inkCards:new Map([[photo,{canvas:{dataset:{inkReady:String(ready)}}}]]),$:()=>null,fitTagRow:()=>{},photoQuoteClipped:()=>clipped};
  vm.runInNewContext(fn+'\nrefreshExpandedBodies();',ctx);
  assert.equal(readable.hidden,hidden);
 }
});

test('brush cards keep short messages and display long messages in the native reading font',()=>{
 const helpers=source.slice(source.indexOf('function shortBrushText('),source.indexOf('function applyVisualStyle('));
 const rule=vm.runInNewContext(helpers+';readableCardStyle');
 const saved={font:'calligraphy',size:'large'};
 assert.equal(rule(saved,'오늘도 힘내요').font,'calligraphy');
 assert.equal(rule(saved,'가'.repeat(39)).font,'default');
 assert.equal(rule(saved,'첫 줄\n둘째 줄\n세 번째').font,'default');
 assert.equal(saved.font,'calligraphy');
 assert.equal(rule({font:'serif'},'가'.repeat(100)).font,'serif');
});

test('the keyword label and the actual new-card limit agree, without rewriting stored legacy tags',()=>{
 assert.match(read('park/index.html'),/키워드 · 최대 3개/);
 assert.match(read('note/composer-tools.js'),/키워드 · 최대 3개/);
 const ctx={tags:{value:''},editingId:null,originalEditTags:[],maskedTextLength:s=>[...s].length};
 const init=source.slice(source.indexOf('const MAX_CARD_TAGS'),source.indexOf('let wordTagger,'));
 const tagList=source.match(/^const tagList = [^\n]+;/m)[0];
 const parsed=source.slice(source.indexOf('function parsedTags('),source.indexOf('function validEventBody('));
 vm.createContext(ctx);vm.runInContext(init+'\n'+tagList+'\n'+parsed,ctx);
 assert.equal(vm.runInContext("parsedTags('a b c d')",ctx),null);
 assert.equal(vm.runInContext("parsedTags('a b c').length",ctx),3);
 ctx.editingId='old';vm.runInContext("originalEditTags=['a','b','c','d','e']",ctx);
 assert.equal(vm.runInContext("parsedTags('a b c d e').length",ctx),5);
 assert.equal(vm.runInContext("parsedTags('a b c d f')",ctx),null);
});
