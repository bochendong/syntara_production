import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { fillSchema, gradeFill, incomplete, isAuthored, questionType } = load(
  '../../lib/word-question.ts',
);
const { readBook, publicBook } = load('../../lib/teaching-activity.ts');
const { serializeBook } = load('../../apps/native/src/data/teaching-paper.ts');
const { choiceRanges } = load('../../apps/native/src/data/choice-rows.ts');

const field = { id: '1', points: 2 };
const written = {
  kind: 'short_answer',
  stem: 'essay',
  after: 'endEssay',
  points: 2,
  fields: [{ ...field, answer: 'Proof by contradiction.' }],
};
const code = {
  ...written,
  kind: 'code',
  stem: 'program',
  after: 'endProgram',
  starterCode: 'def double(n):\n    ',
  fields: [{ ...field, answer: 'def double(n):\n    return n * 2' }],
};
const truth = {
  ...written,
  kind: 'true_false',
  stem: 'facts',
  after: 'endFacts',
  points: 3,
  fields: [
    { ...field, statement: '1 ∈ {1, 2}', answer: 'True' },
    { id: '2', points: 1, statement: '3 ∈ {1, 2}', answer: 'False' },
  ],
};
const fills = [written, code, truth];
const book = { version: 1, items: [], fills };

test('teacher books round-trip the three response kinds, student books keep only the prompts', () => {
  assert.deepEqual(readBook(serializeBook(book)), book);
  assert.deepEqual(fills.map(questionType), ['简答题', '代码题', '判断题']);
  assert.ok(fills.every(isAuthored));
  const student = readBook(serializeBook(publicBook(book)));
  assert.deepEqual(student.fills, [
    { ...written, fields: [field] },
    { ...code, fields: [field] },
    {
      ...truth,
      fields: truth.fields.map(({ id, points, statement }) => ({ id, points, statement })),
    },
  ]);
  assert.deepEqual(publicBook(student), student);
  assert.throws(() =>
    serializeBook({ ...book, fills: [...fills, { ...code, stem: written.after }] }),
  );
});

test('written and code references are optional and never compared as exact answers', () => {
  for (const q of [written, code]) {
    const noKey = fillSchema.parse({ ...q, fields: [field] });
    assert.equal(incomplete(noKey), false);
    assert.equal(gradeFill(noKey, ['input']), undefined);
    assert.equal(gradeFill(q, [q.fields[0].answer]), undefined);
    const long = 'a'.repeat(16000);
    assert.ok(fillSchema.safeParse({ ...q, fields: [{ ...field, answer: long }] }).success);
    for (const invalid of [
      { ...q, fields: [{ ...field, answer: long + 'a' }] },
      { ...q, fields: [{ ...field, id: '2' }] },
      { ...q, fields: [{ ...field, statement: 'test' }] },
      { ...q, fields: [field, { ...field, id: '2' }], points: 4 },
      { ...q, fields: [], points: 0 },
    ])
      assert.equal(fillSchema.safeParse(invalid).success, false);
  }
  assert.ok(fillSchema.safeParse({ ...code, starterCode: 'x'.repeat(16000) }).success);
  assert.equal(fillSchema.safeParse({ ...code, starterCode: 'x'.repeat(16001) }).success, false);
});

test('blank truth statements round-trip in drafts but cannot be published or graded', () => {
  for (const statement of ['', ' \t\n ']) {
    for (const key of [{}, { answer: 'True' }]) {
      const draft = { ...truth, fields: [{ ...field, statement, ...key }, truth.fields[1]] };
      const [saved] = readBook(serializeBook({ ...book, fills: [draft] })).fills;
      assert.deepEqual(saved, draft);
      assert.ok(incomplete(saved));
      assert.equal(gradeFill(saved, ['True', 'False']), undefined);
      assert.deepEqual(publicBook({ ...book, fills: [saved] }).fills[0].fields[0], {
        ...field,
        statement,
      });
    }
  }
});

test('truth statements have independent points and must have keys before publication', () => {
  const unkeyed = publicBook(book).fills[2];
  assert.ok(incomplete(unkeyed));
  assert.equal(gradeFill(unkeyed, ['True', 'False']), undefined);
  assert.equal(incomplete(truth), false);
  assert.deepEqual(gradeFill(truth, ['True', 'True']), { score: 2, answers: ['1'] });
  assert.deepEqual(gradeFill(truth, ['True', 'False']), { score: 3, answers: ['1', '2'] });
  assert.equal(fillSchema.safeParse({ ...truth, fields: [], points: 0 }).success, false);
  for (const patch of [
    { statement: 'x'.repeat(1025) },
    { statement: undefined },
    { answer: 'maybe' },
  ]) {
    assert.equal(
      fillSchema.safeParse({
        ...truth,
        fields: [{ ...truth.fields[0], ...patch }, truth.fields[1]],
      }).success,
      false,
    );
  }
});

test('question-specific settings cannot leak across kinds or weaken existing blank limits', () => {
  for (const q of fills) {
    for (const patch of [{ aliases: ['alt'] }, { tolerance: 0 }]) {
      const fields = q.fields.map((f) => ({ ...f, ...patch }));
      assert.equal(fillSchema.safeParse({ ...q, fields }).success, false);
    }
  }
  for (const kind of ['fill', 'table']) {
    const legacy = { ...written, kind };
    assert.equal(isAuthored(legacy), false);
    assert.ok(
      fillSchema.safeParse({ ...legacy, fields: [{ ...field, answer: 'x'.repeat(1024) }] }).success,
    );
    assert.equal(
      fillSchema.safeParse({ ...legacy, fields: [{ ...field, answer: 'x'.repeat(1025) }] }).success,
      false,
    );
    assert.equal(fillSchema.safeParse({ ...truth, kind }).success, false);
  }
  for (const kind of ['fill', 'table', 'short_answer', 'true_false']) {
    const q = kind === 'true_false' ? truth : { ...written, kind };
    assert.equal(fillSchema.safeParse({ ...q, starterCode: 'secret' }).success, false);
  }
});

test('authored responses retain exclusive Word boundaries without placeholder blanks', () => {
  const p = (id) => ({
    localName: 'p',
    getAttributeNS: () => id,
    getElementsByTagNameNS: () => [],
  });
  const nodes = fills.flatMap((q) => [p(q.stem), p(q.stem + 'extra'), p(q.after)]);
  const ranges = choiceRanges(nodes, fills);
  assert.deepEqual(
    ranges.map(({ start, end }) => [start, end]),
    [
      [0, 2],
      [3, 5],
      [6, 8],
    ],
  );
  assert.throws(() => choiceRanges(nodes.slice(0, -1), fills, true));
  assert.throws(() => choiceRanges(nodes, [{ ...written, kind: 'fill' }]));
  assert.deepEqual(
    choiceRanges(nodes.slice(3), fills, true).map(({ q }) => q),
    [code, truth],
  );
});
