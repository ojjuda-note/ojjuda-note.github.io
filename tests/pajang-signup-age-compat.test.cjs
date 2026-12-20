const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
const source=fs.readFileSync(path.join(root,'app/portal/portal.js'),'utf8');
const identity=require('../shared/auth/signup-identity.js');

for(const legacy of [false,true])for(const [destination,age] of [['pajang',19],['world',14]]){
  test(`${destination} signup keeps its native checkbox with ${legacy?'cached legacy':'current'} entrance HTML`,async t=>{
    const markup=legacy?html.replace(/<span id="age-check-text">([^<]+)<\/span>/,'$1'):html;
    const dom=new JSDOM(markup,{url:`https://ojjuda.kr/?auth=signup&next=${destination}`,
      runScripts:'outside-only',virtualConsole:new VirtualConsole()});
    t.after(()=>dom.window.close());
    const w=dom.window,document=w.document,checkbox=document.getElementById('age-check'),warnings=[];
    assert.equal(document.getElementById('age-check-text')===null,legacy,'the fixture really has the old label shape');
    checkbox.checked=true;
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
    w.HTMLDialogElement.prototype.close=function(){this.open=false;};
    w.console.warn=(...args)=>warnings.push(args);
    w.OjjudaIdentity=identity;
    w.OJJUDA_CONFIG={supabaseUrl:'https://example.invalid',supabaseKey:'fixture'};
    w.supabase={createClient:()=>({auth:{onAuthStateChange(){},async getSession(){return {data:{session:null}};}},
      async rpc(){return {data:false};}})};
    w.eval(source);
    for(let turn=0;turn<5;turn++)await new Promise(resolve=>setImmediate(resolve));
    assert.equal(document.getElementById('auth-dialog').open,true,'cached markup must not break account entry');
    assert.deepEqual(warnings,[]);
    for(const id of ['signup-birth','signup-code','signup-phone'])assert.equal(document.getElementById(id),null);
    assert.equal(document.querySelector('.password-confirm-field').hidden,true);
    assert.equal(document.getElementById('age-check'),checkbox,'upgrade preserves the original input node');
    assert.equal(checkbox.labels[0].control,checkbox);
    assert.equal(checkbox.labels[0].textContent.trim(),'만 14세 이상입니다.','visible text is also the native accessible name');
    assert.equal(checkbox.checked,true,'only a changed age statement clears prior consent');
    assert.equal(document.querySelectorAll('#age-check-text').length,1);
    checkbox.checked=true;
    document.querySelector('[data-auth-mode="login"]').click();
    document.querySelector('[data-auth-mode="signup"]').click();
    assert.equal(document.getElementById('age-check'),checkbox);
    assert.equal(checkbox.checked,true,'same-context mode changes preserve the intended consent state');
    assert.equal(checkbox.labels[0].textContent.trim(),'만 14세 이상입니다.');
    assert.equal(document.querySelectorAll('#age-check-text').length,1,'mode changes do not duplicate the label');
  });
}
