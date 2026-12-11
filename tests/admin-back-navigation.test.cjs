const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {JSDOM}=require('jsdom');

const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

for (const service of ['agit','park','pajang']) {
  test('reward Back stays with the '+service+' administration workspace',()=>{
    const dom=new JSDOM(read('admin/rewards.html'),{
      url:'https://fixture.test/admin/rewards.html?from='+service, runScripts:'outside-only'
    });
    try {
      const {window}=dom, {document}=window;
      window.eval(read('admin/back-navigation.js'));
      const script=document.querySelector('script[data-return-to="admin"]');
      assert.equal(new URL(script.src).pathname,'/shared/navigation/section-back.js');
      Object.defineProperty(document,'currentScript',{value:script});
      window.eval(read('shared/navigation/section-back.js'));
      const back=document.querySelector('[data-section-return]');
      const expected='/admin/'+(service==='agit'?'':'?from='+service);
      assert.equal(back.getAttribute('href'),expected);
    } finally {dom.window.close();}
  });
}
