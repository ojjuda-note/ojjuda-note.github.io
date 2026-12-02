const assert = require('node:assert/strict');
const identity = require('../shared/auth/signup-identity.js');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const today = '2026-09-29';
for (const [birth, code, gender, age] of [
  ['120929', '3', 'male', 14], ['120929', '4', 'female', 14],
  ['110930', '3', 'male', 14], ['110929', '3', 'male', 15],
  ['560930', '1', 'male', 69], ['560929', '2', 'female', 70],
  ['000101', '1', 'male', 126], ['000229', '3', 'male', 26]
]) {
  const result = identity.parseBirth(birth, code, today);
  assert.equal(result.gender, gender); assert.equal(result.age, age);
}
for (const [birth, code] of [
  ['120930', '3'], ['130929', '4'], ['990229', '1'], ['001300', '3'],
  ['000230', '3'], ['270101', '3'], ['110929', '5'], ['110929', '0'], ['110929123', '1']
]) assert.throws(() => identity.parseBirth(birth, code, today));
assert.equal(identity.ageAt('2000-02-29', '2025-02-28'), 24);
assert.equal(identity.ageAt('2000-02-29', '2025-03-01'), 25);
assert.equal(identity.todayKorea(new Date('2026-09-28T14:59:59Z')), '2026-09-28');
assert.equal(identity.todayKorea(new Date('2026-09-28T15:00:00Z')), today);
assert.equal(identity.normalizePhone('+82 10-1234-5678'), '01012345678');
for (const value of ['010123', 'abc01012345678', '010123456789', '+8201012345678']) assert.throws(() => identity.normalizePhone(value));
let onInput;
const fields = { birth:{value:'070930'},code:{value:'3'},result:{textContent:'',dataset:{}} };
const group = {dataset:{identityPrefix:'signup',pajangSignup:'true'},querySelector:selector=>fields[selector.split('-').at(-1)]};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../shared/auth/signup-identity.js'),'utf8'), {
  window:{},document:{addEventListener:(_event,listener)=>{onInput=listener;}},
  Date:class extends Date {constructor(...args){super(...(args.length?args:['2026-09-29T03:00:00Z']));}},Intl
});
const refresh = () => onInput({target:{type:'text',closest:()=>group}});
refresh(); assert.equal(fields.result.dataset.invalid,'true'); assert.match(fields.result.textContent,/만 19세/);
fields.birth.value='070929';refresh();assert.equal(fields.result.dataset.invalid,'false');assert.match(fields.result.textContent,/만 19세/);
group.dataset.pajangSignup='false';fields.birth.value='120929';refresh();assert.equal(fields.result.dataset.invalid,'false');
fields.birth.value='120930';refresh();assert.equal(fields.result.dataset.invalid,'true');assert.match(fields.result.textContent,/만 14세/);
group.dataset.parkSignup='true';fields.birth.value='140929';refresh();assert.equal(fields.result.dataset.invalid,'false');
group.dataset.parkSignup='false';group.dataset.pajangSignup='true';refresh();assert.equal(fields.result.dataset.invalid,'true');assert.match(fields.result.textContent,/만 19세/);
console.log('PASS: birth dates, age boundaries, leap years, gender codes, KST midnight, telephone format');
