const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const directory = path.join(__dirname,'../features/pajang');
const html = fs.readFileSync(path.join(directory,'index.html'),'utf8');
const entry = fs.readFileSync(path.join(directory,'entry.mjs'),'utf8');
const confirm = entry.slice(entry.indexOf('async function confirmPublicVisit()'),entry.indexOf('let entry = await confirmPublicVisit()'));

function open(t, {route='/pajang/', beforeParse}={}) {
  const page = new JSDOM(html,{url:'https://ojjuda.kr'+route,runScripts:'dangerously',beforeParse});
  t.after(()=>page.window.close());
  const win = page.window;
  return {doc:win.document, check:win.eval("const $ = id => document.getElementById(id); const client = () => window.OjjudaGetClient(); "+confirm+";confirmPublicVisit"),win};
}

test('a fresh visitor can use the public entrance before auth or member code arrives', async t=>{
  const {doc,win,check} = open(t);
  const title = doc.querySelector('#gate h1');
  assert.equal(title.textContent,'마음이 닿는오늘의 한마디.');
  assert.equal(doc.querySelector('#gate .ojjuda-guest-account-login').getAttribute('href'),'/?auth=login&next=pajang');
  assert.equal(doc.querySelector('#gate a[href*="organization"]'),null);
  assert.deepEqual([...doc.querySelectorAll('#gate .pajang-public-settings summary .ojjuda-settings-label')].map(node=>node.textContent),['설정','앱 다운로드']);
  assert.equal(doc.querySelector('#welcome').hidden,true);
  assert.equal(doc.querySelector('#station').hidden,true);
  win.OjjudaGetClient=async()=>({auth:{getSession:async()=>({data:{session:null},error:null})}});
  assert.equal(await check(),true);
  assert.equal(doc.querySelector('#gate h1'),title);
  assert.equal(doc.getElementById('pajang-initial-loading'),null);
});

test('saved members, auth returns, invitations and unavailable storage take the regular entrance', t=>{
  const cases = [
    {beforeParse:w=>w.localStorage.setItem('sb-project-auth-token','saved')},
    {beforeParse:w=>w.sessionStorage.setItem('ojjuda:signup-referral','pending')},
    {beforeParse:w=>{w.OjjudaGetClient=()=>{};}},
    {beforeParse:w=>Object.defineProperty(w,'localStorage',{get(){throw Error('blocked');}})},
    {route:'/pajang/?code=callback'},{route:'/pajang/#access_token=callback'},
    {route:'/pajang/?embed=1'},{route:'/pajang/?tab=profile'}
  ];
  for (const options of cases) {
    const {doc} = open(t,options);
    assert.ok(doc.querySelector('#gate .flight-scene'));
    assert.equal(doc.querySelector('#gate .pajang-invitation'),null);
  }
});

test('a new session or lookup failure restores the loading screen for full verification', async t=>{
  for(const response of [{data:{session:{user:{id:'new-member'}}}}, {error:{status:503}}, {data:{}}]){
    const {doc,win,check}=open(t);
    win.OjjudaGetClient=async()=>({auth:{getSession:async()=>response}});
    assert.equal(await check(),false);
    assert.ok(doc.querySelector('#gate .flight-scene'));
    assert.equal(doc.querySelector('#gate .pajang-invitation'),null);
    assert.equal(doc.querySelector('#station').hidden,true);
  }
});

test('verified public gates retain referral links, the access message and profile settings',t=>{
  const {doc,win}=open(t,{route:'/pajang/?tab=profile'});
  const member=fs.readFileSync(path.join(directory,'member.mjs'),'utf8').replace(/^export /gm,'');
  const design=fs.readFileSync(path.join(directory,'entry-design.mjs'),'utf8').replace(/^export /gm,'');
  win.eval(member+";showGate('접근 안내',true);");
  const link=doc.querySelector('#gate .ojjuda-guest-account-login');
  link.href+='&ref=preserved';
  assert.equal(win.eval(design+';enhanceGuestGate();'),true);
  assert.equal(doc.querySelector('#gate .ojjuda-guest-account-login'),link);
  assert.ok(link.href.endsWith('&ref=preserved'));
  assert.equal(doc.querySelector('#gate .pajang-entry-access').textContent,'접근 안내');
  assert.equal(doc.querySelector('#gate .pajang-public-settings details').open,true);
  assert.equal(doc.querySelector('#gate a[href*="organization"]'),null);
});
