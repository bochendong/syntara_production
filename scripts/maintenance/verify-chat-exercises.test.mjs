import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const { parseExercise, truthTable, accepts, shuffledIndices, moveStep, columnStats } =
  await createJiti(import.meta.url).import(
    '../../apps/native/src/components/chat-rich/exercise-logic.ts',
  );

test('validates each activity shape and fails closed for incomplete streamed content', () => {
  const examples = {
    blanks: { text: 'if x ___ 2:\n    return ___', answers: ['>', 'x'], code: true },
    predict: { code: 'print(2+2)', answer: '4', why: 'sum' },
    flashcards: { cards: [['term', 'meaning']] },
    order: { steps: ['a', 'b'] },
    match: {
      pairs: [
        ['P', '1'],
        ['Q', '2'],
      ],
    },
    debug: { code: 'x=2\nprint(y)', line: 2, why: 'y is undefined' },
    truth: { expression: '(P -> Q) & !P' },
    table: {
      headers: ['X', 'Y'],
      rows: [
        [1, 2],
        [2, 4],
      ],
    },
    derive: {
      problem: '2x+1=5',
      steps: [{ hint: 'subtract 1', answer: '2x=4', why: 'isolate term' }],
    },
  };
  for (const [kind, data] of Object.entries(examples)) {
    assert.equal(parseExercise(kind, data)?.kind, kind);
    assert.equal(parseExercise(kind, {}), null);
  }
  assert.equal(parseExercise('blanks', { ...examples.blanks, answers: ['x'] }), null);
  assert.equal(
    parseExercise('match', {
      pairs: [
        ['P', '1'],
        ['Q', '1'],
      ],
    }),
    null,
  );
  assert.equal(parseExercise('order', { steps: ['first', ' first '] }), null);
  assert.equal(parseExercise('debug', { ...examples.debug, line: 0 }), null);
  assert.equal(parseExercise('table', { ...examples.table, rows: [[1]] }), null);
  assert.equal(parseExercise('derive', { ...examples.derive, steps: [null] }), null);
  assert.equal(parseExercise('flashcards', { cards: Array(21).fill(['x', 'y']) }), null);
  assert.equal(parseExercise('unknown', {}), null);
});

test('builds truth tables with right associative implication, precedence and Unicode operators', () => {
  assert.deepEqual(
    truthTable('p -> q').rows.map((r) => r.result),
    [true, false, true, true],
  );
  for (const row of truthTable('P -> Q -> R').rows) {
    const [p, q, r] = row.values;
    assert.equal(row.result, !p || !q || r);
  }
  assert.ok(truthTable('!(P & Q) <-> (!P | !Q)').rows.every((r) => r.result));
  const full = truthTable('P ∨ Q ∧ ¬R → S');
  assert.equal(full.rows.length, 16);
  for (const {
    values: [p, q, r, s],
    result,
  } of full.rows)
    assert.equal(result, !(p || (q && !r)) || s);
  for (const invalid of [
    '',
    'P()',
    '(Q',
    'P ∧ Q)',
    'P ->',
    'P ||| Q',
    'P = Q',
    'alert(1)',
    'X',
    '!'.repeat(121) + 'P',
  ])
    assert.equal(truthTable(invalid), null, invalid);
});

test('answers preserve code case and line layout, allow alternatives and normalize math typography', () => {
  assert.ok(accepts('4\r\n5', '4\n5'));
  assert.ok(!accepts('false', 'False'));
  assert.ok(!accepts('a b', 'ab'));
  assert.ok(accepts('x − 1 = 2', '2=x-1|x-1=2', true));
  assert.ok(!accepts('x²', 'x2', true));
  assert.ok(!accepts('', 'a|'));
});
test('shuffles produce a stable unsolved permutation, reordering preserves original', () => {
  const steps = ['first', 'second', 'third', 'fourth'];
  const ids = shuffledIndices(steps);
  assert.deepEqual(ids, shuffledIndices(steps));
  assert.notDeepEqual(ids, [0, 1, 2, 3]);
  assert.deepEqual([...ids].sort(), [0, 1, 2, 3]);
  const original = [1, 2, 0];
  assert.deepEqual(moveStep(original, 2, 0), [0, 1, 2]);
  assert.deepEqual(original, [1, 2, 0]);
  assert.equal(moveStep(original, 3, 0), original);
});
test('table statistics handle edits and never silently count blanks as zeros', () => {
  assert.deepEqual(columnStats(['-1', '3', '4']), { sum: 6, mean: 2, min: -1, max: 4 });
  for (const values of [[], ['4', ' '], ['NaN'], ['1e309'], ['1e308', '1e308']])
    assert.equal(columnStats(values), null);
});
