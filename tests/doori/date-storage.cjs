'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../..',name),'utf8');
test('public discovery retains no private pair, location or saved-course storage path',()=>{
  const html=read('doori/index.html');
  assert.doesNotMatch(html,/doori\/(auth|app|date-storage|date-planner|cycle|location|members|spaces|push)\b|자동추천|커플/);
  assert.doesNotMatch(html,/features\/home\/app-visit\.js/);
  const client=read('features/doori/explore.js')+read('features/doori/discovery.js');
  assert.doesNotMatch(client,/localStorage|sessionStorage|indexedDB|doori_(couple|spaces|members|push|location|cycle)|watchPosition/);
  assert.match(client,/geo\.read\(\{interactive:true,feature:'doori',signal:controller\.signal,/);
  assert.doesNotMatch(client,/geo\.read\(\{[^}]*\bforce:\s*true/);
  assert.match(client,/clearLocation\(\)/);
});
test('the retirement worker releases only its own subscription and does not display pushes',()=>{
  const worker=read('doori/doori-sw.js');
  assert.match(worker,/pathname!==['"]\/doori\//);
  assert.match(worker,/registration\.unregister\(\)/);
  assert.doesNotMatch(worker,/showNotification|caches\.delete/);
});
test('a recorded migration blocks all old service entries without touching member profiles or balances',()=>{
  const sql=read('supabase/migrations/20261213212648_retire_doori_pair_services.sql');
  for(const name of ['couple','cycle','members','location','location_background','spaces','push_device','push_keys','ready','spaces_ready'])assert.ok(sql.includes('public.doori_'+name+'('));
  assert.doesNotMatch(sql,/delete from|truncate|update\s+auth/i);
});
