import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { practicePages } = load('../../apps/native/src/data/handout-layout.ts');
const { draftPaperQuestions } = load(
  '../../apps/native/src/components/problem-bank/draft-word-paper.ts',
);
const { paperMarks } = load('../../lib/problem-bank/paper-marks.ts');
const { wordSampleText } = load('../../lib/problem-bank/code-statement-presentation.ts');

test('show printed marks only when their scope and labels are known', () => {
  assert.deepEqual(paperMarks('pdf', { topLevelLabel: 'Q3.10', notes: 'private' }, {}), {
    sourceQuestion: '3.10',
  });
  assert.deepEqual(paperMarks('pdf', { topLevelLabel: '3 — correct A' }, {}), {});
  assert.deepEqual(paperMarks('manual', { topLevelLabel: 'Q3.10' }, {}), {});
  const content = { parts: [{ label: 'a' }, { label: 'b' }] };
  const meta = { marks: 5, partMarks: { b: 2, a: 3 }, notes: 'teacher only', pdfDigest: 'abc' };
  assert.deepEqual(paperMarks('pdf', meta, content), { sourceMarks: 5, sourcePartMarks: [3, 2] });
  assert.deepEqual(paperMarks('pdf', meta, {}), { sourceMarks: 5 });
  assert.deepEqual(
    paperMarks('pdf', meta, { parts: [{ label: 'a.i' }, { label: 'a.ii' }, { label: 'b' }] }),
    { sourceMarks: 5 },
  );
  assert.deepEqual(
    paperMarks(
      'pdf',
      { marks: 4, partMarks: { b: 2 } },
      { parts: [{ label: 'b' }, { label: 'b' }] },
    ),
    { sourceMarks: 4 },
  );
  for (const partMarks of [
    { a: 3 },
    { a: 0, b: 5 },
    { a: 1, b: 3 },
    { a: '3', b: 2 },
    { a: NaN, b: 2 },
    Object.create({ a: 3, b: 2 }),
    undefined,
  ]) {
    assert.deepEqual(paperMarks('pdf', { ...meta, partMarks }, content), { sourceMarks: 5 });
  }
  for (const marks of [null, undefined, 0, -1, Infinity, NaN, '5']) {
    assert.deepEqual(paperMarks('pdf', { ...meta, marks }, content), {});
  }
  assert.deepEqual(paperMarks('manual', meta, content), {});
});

test('teacher download uses printed labels and safe numeric fallback without private fields', () => {
  const row = {
    pdfIndex: 12,
    sourceFileName: 'private.pdf',
    sourceLabel: 'Question 4.1',
    grading: { referenceAnswer: 'key' },
    id: 'internal',
    publicContent: { type: 'proof', stem: 'Please explain.' },
    sourceMarks: 3,
  };
  const [item] = draftPaperQuestions([row], false);
  assert.deepEqual(item.edition, { course: 'Practice', source: 'Q4.1', marks: 3 });
  assert.doesNotMatch(JSON.stringify(item), /private|referenceAnswer|internal/);
  for (const sourceLabel of ['private 1', 'Q1\nkey', '1 > 2', undefined]) {
    const [safe] = draftPaperQuestions([{ ...row, sourceLabel }], true);
    assert.equal(safe.edition.source, '第 12 题');
  }
  assert.equal(
    draftPaperQuestions([{ ...row, sourceLabel: '第 3 题' }], false)[0].edition.source,
    'Q3',
  );
});

test('Python return values of None are visible in a reproducible sample session', () => {
  for (const input of ['update(a)', '>>> update(a)', 'print(update(a))']) {
    assert.equal(
      wordSampleText({ input, output: 'None' }, 'Python3'),
      '>>> print(update(a))\nNone',
    );
  }
  assert.equal(wordSampleText({ input: 'f(3)', output: '9' }), '>>> f(3)\n9');
  assert.equal(wordSampleText({ input: '> (sq 2)', output: '4' }, 'Racket'), '> (sq 2)\n4');
});

test('a bank starter that fits alone stays on one sheet, while long code can continue', () => {
  const plan = (stem, reserve, bankProgram = true) =>
    practicePages(
      [
        { height: stem, lift: 0, choice: 'a', page: false, keep: true },
        { height: reserve, lift: 0, choice: 'a', panel: 'program', reserve, bankProgram },
      ],
      856,
      1076,
    );
  assert.deepEqual([...plan(420, 400).starts], [0]);
  assert.deepEqual([...plan(490, 510).starts], [0, 1]);
  assert.deepEqual(plan(490, 510).continuations, [0, 0]);
  assert.deepEqual([...plan(610, 930).starts], [0]);
  assert.deepEqual(plan(610, 930).continuations, [1]);
  assert.deepEqual([...plan(490, 510, false).starts], [0]);
  assert.deepEqual([...plan(610, 930, false).starts], [0, 1]);
});
