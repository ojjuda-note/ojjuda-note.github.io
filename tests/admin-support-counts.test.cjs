const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const root = process.env.ADMIN_WEB_ROOT || path.resolve(__dirname, '..');

function setup(t) {
  const dom = new JSDOM('<main></main>', {url:'https://ojjuda.test/admin/',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  dom.window.eval(fs.readFileSync(path.join(root,'admin/navigation.js'),'utf8'));
  return {window:dom.window,host:dom.window.document.querySelector('main'),nav:dom.window.OjjudaAdminNavigation};
}

test('overview and menu use the combined pending support count', t => {
  const {host,nav}=setup(t),summary={feedback_open:0,support_open:2,reports_open:0,errors_24h:0};
  host.innerHTML=nav.renderOverview(summary)+nav.render({summary});
  assert.equal(host.querySelector('.adm-queue-row[data-v="feedback"] strong').textContent,'2');
  const badge=host.querySelector('[data-admin-count="support:feedback"]');
  assert.equal(badge.textContent,'2');
  assert.equal(badge.hidden,false);
});

test('missing support data stays unknown while a successful zero remains zero', t => {
  const {host,nav}=setup(t);
  host.innerHTML=nav.renderOverview({feedback_open:0});
  assert.equal(host.querySelector('.adm-queue-row[data-v="feedback"] strong').textContent,'—');
  for(const bad of [null,'',-1,1.5,'invalid']){
    host.innerHTML=nav.renderOverview({support_open:bad,feedback_open:0});
    assert.equal(host.querySelector('.adm-queue-row[data-v="feedback"] strong').textContent,'—');
  }
  host.innerHTML=nav.renderOverview({support_open:0,feedback_open:7});
  assert.equal(host.querySelector('.adm-queue-row[data-v="feedback"] strong').textContent,'0');
});

test('combined report counts preserve a verified zero and do not fabricate partial counts',async()=>{
 const {combinedReportCount}=await import('../admin/service-workspace-common.mjs');
 assert.equal(combinedReportCount(0,0),0);
 assert.equal(combinedReportCount('2',3),5);
 for(const bad of [null,undefined,'',-1,'invalid',1.5]) {
   assert.equal(combinedReportCount(bad,2),null);
   assert.equal(combinedReportCount(2,bad),null);
 }
});
