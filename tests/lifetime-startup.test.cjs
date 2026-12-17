const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {JSDOM}=require('jsdom');
const html=readFileSync(resolve(__dirname,'../lifetime/index.html'),'utf8');
test('classic UI is visually and interactively hidden before the dashboard is ready',()=>{
 const w=new JSDOM(html,{runScripts:'outside-only'}).window;
 try{
  const doc=w.document, classic=doc.getElementById('classicClock'),dashboard=doc.getElementById('healthDashboard'),startup=doc.getElementById('lifetimeStartup');
  assert.equal(w.getComputedStyle(classic).visibility,'hidden');
  assert.equal(w.getComputedStyle(classic).opacity,'0');
  assert.equal(classic.hasAttribute('inert'),true);
  assert.equal(classic.getAttribute('aria-hidden'),'true');
  assert.equal(dashboard.hidden,true);
  assert.equal(w.getComputedStyle(startup).display,'grid');
  dashboard.hidden=false;
  assert.equal(w.getComputedStyle(startup).display,'none');
 }finally{w.close()}
});
test('startup failure offers a retry without revealing the old clock',()=>{
 const w=new JSDOM(html,{runScripts:'outside-only'}).window;
 try{
  const doc=w.document;
  let timeout;
  w.setTimeout=(fn,ms)=>{assert.equal(ms,10000);timeout=fn;return 1};
  const script=[...doc.scripts].find(s=>s.textContent.includes('lifetimeStartupRetry'));
  assert(script);
  w.eval(script.textContent);
  assert.equal(doc.getElementById('lifetimeStartupRetry').hidden,true);
  timeout();
  assert.equal(doc.getElementById('lifetimeStartupRetry').hidden,false);
  assert.equal(doc.getElementById('lifetimeStartupMessage').textContent,'화면을 불러오지 못했어요.');
  assert.equal(w.getComputedStyle(doc.getElementById('classicClock')).visibility,'hidden');
  doc.getElementById('healthDashboard').hidden=false;
  assert.equal(w.getComputedStyle(doc.getElementById('lifetimeStartup')).display,'none');
 }finally{w.close()}
});
