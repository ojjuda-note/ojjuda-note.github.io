const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('note/preview.js'),css=read('park/design.css');
const fit=source.slice(source.indexOf('function fitPhotoQuote('),source.indexOf('function refreshExpandedBodies('));
const editor=source.slice(source.indexOf('function resizeComposerText('),source.indexOf('function composerPhotoOverflows('));
test('long feed and reply text stays at its CSS size, including on refresh',()=>{
 for(const selector of ['#feed-list','#reply-list','.park-fit-probe']) {
  const quote={style:{fontSize:'12px'}};
  const photo={isConnected:true,style:{},getBoundingClientRect:()=>({width:320,height:320}),closest:s=>s.includes(selector),matches:()=>false};
  const ctx={photo,quote,tagRow:{},fitTagRow:()=>{},inkCards:new Map(),photoQuoteClipped:()=>true,getComputedStyle:()=>({fontSize:'18px',aspectRatio:'1 / 1'})};
  vm.runInNewContext(fit+'\nfitPhotoQuote(photo, quote, tagRow);',ctx);
  assert.equal(quote.style.fontSize,'');
 }
 assert.match(css,/#main #feed-list \.card-quote[^\n]*\{font-size:clamp\(17px,4\.5vw,18px\)/);
 assert.match(css,/#main #reply-list \.card-quote[^\n]*\{font-size:16px\}/);
 assert.match(source,/if \(!hiddenEvent\) \{\s*const full = node\('details', 'note-full-body'\)/);
});
test('writing long content retains a readable minimum and uses the existing scroll limit',()=>{
 const text={style:{},scrollHeight:800};
 const ctx={text,$:()=>({clientHeight:320}),fitComposerWidth:()=>{},getComputedStyle:()=>({fontSize:'16px'})};
 vm.runInNewContext(editor+'\nresizeComposerText();',ctx);
 assert.equal(text.style.fontSize,'17px');
 assert.equal(text.style.height,'250px');
 assert.match(css,/#composer-backdrop \.compose-photo #compose-text \{overflow-y:auto\}/);
});
test('Park menus use 16px and app release is synchronized',()=>{
 assert.match(css,/\.bottomnav > button[\s\S]*?font-size:16px; line-height:1\.4/);
 const {version}=JSON.parse(read('park/version.json'));
 assert.ok(read('park/index.html').includes('name="ojjuda-app-version" content="'+version+'"'));
 assert.ok(read('world.html').includes("park:{name:'오쭈다 마음',version:'"+version+"'"));
 assert.match(read('park/index.html'),/\/note\/preview\.js\?v=20261230-readable1/);
});
