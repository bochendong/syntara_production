import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
const jiti = createJiti(import.meta.url);
const { visibleCodeTests, findServerTestCase } = await jiti.import(
  '../../lib/problem-bank/visible-code-tests.ts',
);

test('published tests take priority over unrelated sample calls', () => {
  const tests = [{ id: 'public-1', expression: 'current_part(0)', expected: 'False' }];
  assert.equal(
    visibleCodeTests({ publicTests: tests, sampleIO: [{ input: 'other_part(0)', output: '0' }] }),
    tests,
  );
});
test('older examples become runnable cases without inventing expected values', () => {
  assert.deepEqual(visibleCodeTests({ sampleIO: [{ input: 'f([])', output: '[]' }] }), [
    { id: 'sample-1', expression: 'f([])', expected: '[]', description: undefined },
  ]);
  assert.deepEqual(visibleCodeTests({}), []);
});

test('legacy sample rows use their unittest number even when running a single row or receiving results out of order', () => {
  const tests = [{ id: 'sample-1' }, { id: 'sample-2' }];
  const cases = [
    { id: 'tests.Cases.test_case_1', passed: false },
    { id: 'tests.Cases.test_case_0', passed: true },
  ];
  assert.equal(findServerTestCase(cases, tests, 1), cases[0]);
  assert.equal(findServerTestCase(cases, tests, 0), cases[1]);
  assert.equal(findServerTestCase(cases.slice(1), tests, 0), undefined);
  assert.equal(findServerTestCase([cases[1], cases[1]], tests, 0), undefined);
});

test('explicit case IDs and existing numbered visible tests still resolve', () => {
  const tests = [{ id: 'custom' }];
  const visible = { id: 'tests.Course.test_visible_1' };
  const exact = { id: 'custom' };
  assert.equal(findServerTestCase([visible, exact], tests, 0), exact);
  assert.equal(findServerTestCase([visible], tests, 0), visible);
  assert.equal(findServerTestCase([{ id: 'tests.Cases.test_case_0' }], tests, 0), undefined);
});
