import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { tableEquationRange, tableEquationValue, isTableEquation } = jiti(
  '../../apps/native/src/components/problem-bank/table-equation.ts',
);
const { gradeNativeTable } = jiti('../../apps/native/src/data/table-grading.ts');
const browserPython = jiti('../../lib/client/browser-python.ts');

test('table equations preserve Python literal spelling and unevaluated LaTeX', () => {
  assert.equal(tableEquationValue('−4'), '-4');
  assert.equal(tableEquationValue('− 4.0'), '-4.0');
  for (const value of [
    '-4',
    '-4.0',
    '9007199254740993',
    '0.12345678901234567890',
    '\\frac{1}{2}',
  ]) {
    assert.equal(tableEquationValue(value), value);
  }
});

test('reopen math and numbers, keep the selection or caret for ordinary answers', () => {
  const latex = '\\frac{1}{2}';
  assert.equal(isTableEquation(latex), true);
  assert.deepEqual(tableEquationRange(latex, 0, 0), { start: 0, end: latex.length });
  assert.deepEqual(tableEquationRange('-4.0', 3, 3), { start: 0, end: 4 });
  assert.deepEqual(tableEquationRange('x^2 + y', 0, 3), { start: 0, end: 3 });
  assert.deepEqual(tableEquationRange('a = ', 4, 4), { start: 4, end: 4 });
  assert.equal(isTableEquation("'a^b'"), false);
  assert.equal(isTableEquation('1\n2'), false);
});

test('Python value cells retain per-cell scores and strict types after equation input', async (t) => {
  // Run the grader's generated literal checks for this fixed fixture without downloading Pyodide.
  t.mock.method(browserPython, 'runPythonRowsInBrowser', async ({ rows }) =>
    rows.map(({ id, code }) => ({
      id,
      stdout: execFileSync('python3', ['-I', '-B', '-c', code], {
        encoding: 'utf8',
        timeout: 5000,
      }),
      value: null,
      errorType: null,
    })),
  );
  const content = {
    type: 'table',
    responseKind: 'table_cells',
    stem: 'Give the Python value of each expression.',
    columns: [
      { id: 'code', header: 'Expression', role: 'given', cellKind: 'code' },
      { id: 'value', header: 'Value', role: 'answer', cellKind: 'python_value' },
    ],
    rows: ['-2 ** 2', '17 // -3', '17 % -3', '(-2) ** 2'].map((code, index) => ({
      id: `r${index + 1}`,
      cells: { code },
    })),
  };
  const grading = {
    type: 'table',
    graderKind: 'table_match',
    cells: ['-4', '-6', '-1', '4'].map((answer, index) => ({
      rowId: content.rows[index].id,
      colId: 'value',
      matcher: 'python_value',
      acceptedAnswers: [answer],
    })),
  };
  for (const [answers, wrong] of [
    [['−4', '-6', '-1', '4'], null],
    [['-4', '-6', '1', '4'], 'r3:value'],
    [['-4.0', '-6', '-1', '4'], 'r1:value'],
  ]) {
    const cells = Object.fromEntries(
      answers.map((answer, index) => [`r${index + 1}:value`, tableEquationValue(answer)]),
    );
    const result = await gradeNativeTable(content, grading, cells);
    assert.equal(result.status, wrong ? 'partial' : 'passed');
    assert.equal(result.score, wrong ? 0.75 : 1);
    assert.deepEqual(
      result.cells,
      Object.keys(cells).map((key) => ({ key, correct: key !== wrong })),
    );
  }
});
