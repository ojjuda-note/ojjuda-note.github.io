import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crowdBuffers} from '../games/billiards/crowd.mjs';
test('concurrent requests share one load and successful buffers stay cached',async()=>{
 let calls=0;const buffer={};const bank=crowdBuffers(async()=>{calls++;return buffer});
 const first=bank.request('applause'),second=bank.request('applause');
 assert.equal(first,second);assert.equal(await first,buffer);assert.equal(bank.get('applause'),buffer);
 assert.equal(await bank.request('applause'),buffer);assert.equal(calls,1)
});
test('network rejection can recover after cooldown without fetching on every gesture',async()=>{
 let clock=0,calls=0;const buffer={};const bank=crowdBuffers(async()=>{if(++calls===1)throw Error('offline');return buffer},{now:()=>clock,retryMs:100});
 assert.equal(await bank.request('applause'),undefined);clock=99;
 assert.equal(await bank.request('applause'),undefined);assert.equal(calls,1);clock=100;
 assert.equal(await bank.request('applause'),buffer);assert.equal(calls,2)
});
test('missing or undecodable audio retries separately from cached sounds',async()=>{
 let clock=0,calls=0;const buffer={};const bank=crowdBuffers(name=>name==='applause'?buffer:(++calls===1?null:buffer),{now:()=>clock,retryMs:100});
 assert.equal(await bank.request('applause'),buffer);assert.equal(await bank.request('surprise'),undefined);
 assert.equal(bank.get('surprise'),undefined);clock=100;assert.equal(await bank.request('surprise'),buffer);
 assert.equal(bank.get('applause'),buffer);assert.equal(calls,2)
});
test('synchronous decode errors are contained and retried',async()=>{
 let clock=0,calls=0;const bank=crowdBuffers(()=>{if(++calls===1)throw Error('decode');return {}},{now:()=>clock,retryMs:10});
 assert.equal(await bank.request('surprise'),undefined);clock=10;assert.ok(await bank.request('surprise'))
});
