import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { wordAnswerBody } = load('../../apps/native/src/components/chat-rich/word-answer.ts');
const { createHandoutStore } = load('../../apps/native/src/data/handout-practice-store.ts');
const { partValue, handoutPartDraft } = load('../../apps/native/src/data/handout-multipart.ts');
const node = (localName, ...children) => ({ localName, children });
const text = (textContent) => ({ localName: 't', textContent });

test('handout Word text keeps math and tables with an embedded picture without changing bank restrictions', () => {
  const body = node(
    'body',
    node('p', text('a='), node('oMath', node('f', node('num', text('1')), node('den', text('2'))))),
    node('tbl', node('tr', node('tc', text('A')), node('tc', text('B')))),
    { localName: 'drawing', getElementsByTagNameNS: () => [{ getAttributeNS: () => 'rId3' }] },
  );
  assert.deepEqual(wordAnswerBody(body, 'handout'), {
    text: 'a=$\\frac{1}{2}$\nA | B\n【图1】',
    ids: ['rId3'],
  });
  assert.throws(() => wordAnswerBody(body, 'bank'), /图片/);
  const long = node('body', text('字'.repeat(3800)));
  assert.equal(wordAnswerBody(long, 'handout').text.length, 3800);
  assert.throws(() => wordAnswerBody(long, 'chat'), /3600/);
});

test('a new Word draft cannot replace the DOCX in submitted handout history', async () => {
  const rows = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => rows.get(key) ?? null,
      setItem: (key, value) => rows.set(key, value),
    },
  });
  const problem = {
    id: 'proof',
    courseId: 'mat',
    type: 'short_answer',
    title: 'Short answer',
    publicContent: {},
    grading: {},
    updatedAt: 1,
  };
  const open = () => createHandoutStore('local', [problem], new Map());
  const doc = { kind: 'text', text: 'Answer', wordDocx: 'first' };
  const store = open();
  store.writeDraft(problem.id, doc);
  assert.deepEqual(open().readDraft(problem.id), doc);
  await store.saveProblemAttempt({
    problemId: problem.id,
    answer: doc,
    status: 'pending',
    score: null,
    feedback: '已保存',
  });
  store.writeDraft(problem.id, { ...doc, wordDocx: 'second' });
  assert.equal(open().readDraft(problem.id).wordDocx, 'second');
  assert.equal(open().attempts(problem.id)[0].answer.wordDocx, 'first');
  const parts = { kind: 'parts', parts: { a: partValue(doc) } };
  assert.deepEqual(handoutPartDraft(parts, { type: 'short_answer', label: 'a' }), doc);
});
