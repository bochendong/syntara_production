import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
const jiti = createJiti(import.meta.url);
const { visibleCodeTests, findServerTestCase, publicSuiteRows } = await jiti.import(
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

test('public suite retains the expressions and order of known rows and includes independent checks', () => {
  const tests = [
    { id: 'docstring-example-1', expression: 'f(1)', expected: '1' },
    { id: 'docstring-example-2', expression: 'f(2)', expected: '2' },
  ];
  const cases = ['test_source_requirements', 'test_example_2', 'test_example_1'].map((name) => ({
    id: 'tests.Public.' + name,
  }));
  const rows = publicSuiteRows(cases, tests);
  assert.deepEqual(
    rows.map((row) => row.expression),
    ['f(1)', 'f(2)', 'course_check()'],
  );
  assert.deepEqual(
    rows.map((_, i) => findServerTestCase(cases, rows, i)),
    [cases[2], cases[1], cases[0]],
  );
  assert.equal(publicSuiteRows(cases.slice(1), tests), tests);
});

test('doctest requirements report their own results even when example and suite lengths coincide', () => {
  const samples = visibleCodeTests({
    sampleIO: [
      { input: 'f(1)', output: '1' },
      { input: 'f(2)', output: '2' },
    ],
  });
  const cases = ['tests.Public.test_examples_present', 'tests.Public.test_expected_results'].map(
    (id) => ({ id }),
  );
  const rows = publicSuiteRows(cases, samples);
  assert.deepEqual(
    rows.map((row) => row.id),
    cases.map((row) => row.id),
  );
  assert.deepEqual(
    rows.map((row) => row.description),
    ['examples present', 'expected results'],
  );
});
