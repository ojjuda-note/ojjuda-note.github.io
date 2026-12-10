import assert from 'node:assert/strict';
import test from 'node:test';
import {missingReferences,sourceReferences,checkPajangWorkflows} from '../scripts/check-pajang-workflows.mjs';

test('Pajang workflow source commands resolve to current files',()=>{
  const result=checkPajangWorkflows();
  assert.ok(result.workflows>=3);
  assert.ok(result.references>0);
});

test('a deleted literal test is reported even beside a matching test group',()=>{
  const source='run: node --test tests/pajang-removed.test.cjs tests/pajang-live-*.test.cjs';
  assert.deepEqual(missingReferences(source,new Set(['tests/pajang-live-one.test.cjs'])),['tests/pajang-removed.test.cjs']);
});

test('a wildcard test group must contain at least one source file',()=>{
  const source='run: node --test tests/pajang-next-question-*.test.cjs';
  assert.deepEqual(missingReferences(source,new Set()),['tests/pajang-next-question-*.test.cjs']);
  assert.deepEqual(missingReferences(source,new Set(['tests/pajang-next-question-db.test.cjs'])),[]);
});

test('Python discovery and helper scripts are checked without treating screenshots as source',()=>{
  const source=`# tests/pajang-old.test.cjs\nrun: python -m unittest discover -s tests -p 'test_pajang_program_publish.py'\nrun: python ops/publish-pajang-program.py\npath: tests/artifacts/pajang-discovery/`;
  assert.deepEqual(sourceReferences(source),['ops/publish-pajang-program.py','tests/test_pajang_program_publish.py']);
});
