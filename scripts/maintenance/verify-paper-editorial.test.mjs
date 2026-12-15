import test from 'node:test';
import assert from 'node:assert/strict';
import { createJiti } from 'jiti';

const j = createJiti(import.meta.url);
const { editorialSource, checkEditorial } = await j.import('../../lib/paper-editorial.ts');
const { paperRequest } = await j.import('../../lib/paper-plan.ts');
const { arrangeSlots, framed, includeSourceLabels } = await j.import(
  '../../apps/native/src/data/paper-blocks.ts',
);
const { requestHandoutModel, parseHandoutModel } = await j.import(
  '../../lib/server/handout-model.ts',
);
const block = (kind, start, end) => ({
  kind,
  start,
  end,
  title: 'A named topic',
  lead: '',
  reasons: [],
});
const plan = (...blocks) => ({ focus: 'A guiding question?', blocks });
const row = (text, role = 'body') => ({ role, text });

test('the editor receives the full public context with answer paragraphs redacted', async () => {
  const source = editorialSource([
    row('Q:', 'question'),
    row('Which value?'),
    row('Answer', 'answer'),
    row('private key'),
    row('New', 'section'),
  ]);
  assert.equal(source.rows[3].text, '');
  const batch = { proposal: paperRequest.parse(source) };
  let sent;
  await requestHandoutModel(
    { responses: { create: (b) => (sent = b) } },
    batch,
    new AbortController().signal,
  );
  assert.equal(JSON.stringify(sent).includes('private key'), false);
  const ok = plan(block('question', 0, 1));
  assert.deepEqual(parseHandoutModel(batch, JSON.stringify(ok)), ok);
  for (const bad of [
    plan(block('question', 1, 3)),
    plan(block('definition', 0, 1), block('question', 1, 2)),
    plan(block('lemma', 4, 4)),
    plan(block('definition', 12, 12)),
  ])
    assert.throws(() => checkEditorial(source, bad));
});

test('formal statements share a frame even when the model misses their original type', () => {
  for (const [name, kind] of [
    ['Theorem', 'theorem'],
    ['推论', 'corollary'],
    ['引理', 'lemma'],
    ['Definition', 'definition'],
    ['Proposition', 'proposition'],
  ]) {
    const rows = [row(name + ' 2.1', 'definition'), row('A claim'), row('$x=1$')];
    for (const input of [plan(), plan(block('definition', 0, 2))]) {
      const [b] = includeSourceLabels(rows, input).blocks;
      assert.equal(b.kind, kind);
      assert.equal(b.end, 2);
      assert.equal(framed(kind), true);
    }
  }
  assert.equal(framed('question'), false);
});
test('public question text stays editable and an unmarked solution is isolated', () => {
  const slots = [
    {
      at: 1,
      count: 3,
      activity: { kind: 'answer', prompt: 'Find y', answer: 'private', lines: 2 },
    },
  ];
  const rows = [
    row('Q:', 'question'),
    row('Find y'),
    row('Answer', 'answer'),
    row('private'),
    row('Find z'),
    row('$z=4$'),
  ];
  arrangeSlots(
    rows,
    plan(block('question', 0, 1), block('question', 4, 4), block('solution', 5, 5)),
    slots,
    rows.map(() => true),
  );
  assert.equal(slots[0].at, 2);
  assert.equal(slots[0].count, 2);
  assert.equal(slots[0].activity.prompt, '');
  assert.equal(slots[1].activity.access, 'teacher');
  assert.equal(slots[1].activity.answer, '$z=4$');
});
test('a change of left-hand side does not split one derivation into two controls', () => {
  const rows = ['Derivation', '$a=b$', '$=c$', '$d=b$', '$=c$'].map((s) => row(s));
  const slots = [1, 3].map((at) => ({ at, count: 2, activity: { kind: 'steps' } }));
  const unit = block('derivation', 0, 4);
  unit.reasons.push({ after: 2, text: 'Substitute the previous result.' });
  arrangeSlots(
    rows,
    plan(unit),
    slots,
    rows.map(() => true),
  );
  assert.equal(slots.length, 1);
  assert.equal(slots[0].activity.initial, 4);
  assert.deepEqual(slots[0].activity.steps, [
    '$a=b$',
    '$=c$ Substitute the previous result.',
    '$d=b$',
    '$=c$',
  ]);
});
