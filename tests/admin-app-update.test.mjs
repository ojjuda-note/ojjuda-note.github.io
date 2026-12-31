import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { validateRelease, compareVersion, downloadPath } from '../admin/app/updates.mjs';
const release = JSON.parse(readFileSync(new URL('../admin/app/release.json', import.meta.url), 'utf8'));
test('release is tied to the exact published preview APK', () => {
  const apk = readFileSync(new URL('../admin/app/ojjuda-admin.apk', import.meta.url));
  assert.equal(validateRelease(release), release);
  assert.equal(apk.length, release.bytes);
  assert.equal(createHash('sha256').update(apk).digest('hex'), release.sha256);
  assert.equal(downloadPath(release), '/admin/app/ojjuda-admin.apk?v=' + release.versionCode + '-' + release.sha256);
});
test('reject invalid, unrelated or mismatched release metadata', () => {
  for (const invalid of [
    null, {...release, schema:2}, {...release, packageName:'kr.ojjuda.admin'},
    {...release, signerSha256:'a'.repeat(64)}, {...release, sha256:'invalid'},
    {...release, versionCode:0}, {...release, versionName:'0.9.6-beta'},
    {...release, releasedOn:'2026-02-30'}, {...release, bytes:0}
  ]) assert.throws(() => validateRelease(invalid));
});
test('numeric versions, equal and newer versions are distinguished', () => {
  assert.equal(compareVersion('0.9.6','0.9.7'), -1);
  assert.equal(compareVersion('0.9.6','0.9.6'), 0);
  assert.equal(compareVersion('0.10.0','0.9.6'), 1);
  assert.equal(compareVersion('1.0.0','0.9.6'), 1);
  assert.equal(compareVersion('','0.9.6'), null);
});
