import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { codeSlotTemplateFor, initialCodeForSlots, assembleCodeFromSlots } = load(
  '../../lib/problem-bank/code-slots.ts',
);
const { emptyCodeSlotAnswer, emptyCodeSlotParts } = load(
  '../../apps/native/src/data/code-slot-submission.ts',
);
const { codeReadyToSubmit } = load('../../apps/native/src/data/public-test-gate.ts');
const { problemPreviewFixtures } = load('../../apps/native/src/qa/problem-preview-fixtures.ts');
const content = problemPreviewFixtures.find((f) => f.id === 'code-slots').publicContent;
const template = codeSlotTemplateFor(content);
const code = (values) => assembleCodeFromSlots(template.template, template.slots, values);

test('initial, cleared and spaces-only code blanks do not count as student answers', () => {
  assert.equal(emptyCodeSlotAnswer(template, initialCodeForSlots(template)), true);
  assert.equal(emptyCodeSlotAnswer(template, code({ condition: '', increment: '' })), true);
  assert.equal(emptyCodeSlotAnswer(template, code({ condition: '  ', increment: '\t' })), true);
  for (const source of [code({ condition: 'False' }), code({ increment: 'count += 1' })]) {
    assert.equal(emptyCodeSlotAnswer(template, source), false);
    assert.equal(codeReadyToSubmit(content, undefined, source), false);
    assert.equal(codeReadyToSubmit(content, { passed: true, code: source }, source), true);
  }
});

test('empty block stubs do not count, but ordinary and inferred starter code are unaffected', () => {
  const block = codeSlotTemplateFor({
    template: 'def f():\n    {{body}}',
    slots: [{ id: 'body', kind: 'block' }],
  });
  assert.equal(emptyCodeSlotAnswer(block, 'def f():\n    pass'), true);
  assert.equal(emptyCodeSlotAnswer(block, 'def f():\n    return 0'), false);
  const inferred = codeSlotTemplateFor({
    starterCode: 'def f():\n    """Starter."""\n    return 0',
  });
  assert.equal(inferred.derived, true);
  assert.equal(emptyCodeSlotAnswer(inferred, initialCodeForSlots(inferred)), false);
  assert.equal(emptyCodeSlotAnswer(null, 'print(42)'), false);
});

test('clearing the code part skips only that part, without altering drafts or other parts', () => {
  const parts = [
    { label: 'a', type: 'choice', content: {} },
    { label: 'f', type: 'code', content },
    { label: 'g', type: 'code', content: { starterCode: 'print(42)' } },
  ];
  const drafts = {
    a: { selectedOptionIds: ['C'] },
    f: { code: code({ condition: '   ' }) },
    g: { code: 'print(42)' },
  };
  const snapshot = structuredClone(drafts);
  assert.deepEqual([...emptyCodeSlotParts(parts, drafts)], ['f']);
  assert.deepEqual(drafts, snapshot);
  drafts.f.code = code({ condition: 'True' });
  assert.equal(emptyCodeSlotParts(parts, drafts).size, 0);
});
