import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const data = (name) => load('../../apps/native/src/data/' + name + '.ts');
const { handoutPrompts } = data('handout-prompts');
const { printedParts } = data('handout-printed-parts');
const { numberedParts } = data('handout-numbered-parts');
const { rowParts } = data('handout-row-parts');
const { handoutProblems } = data('handout-exam');
const { createHandoutStore } = data('handout-practice-store');
const { multipartParts } = data('multipart-problem');
const { handoutPartDraft, handoutPartRecords, submitHandoutParts, writeHandoutPart } =
  data('handout-multipart');
const { wordAttemptData } = load(
  '../../apps/native/src/components/problem-bank/word-attempt-data.ts',
);
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const row = (id, text) => ({
  id,
  text,
  pictures: [],
  picture: false,
  style: '',
  list: false,
  table: false,
});
const key = {
  start: 0,
  end: 2,
  label: '综合题',
  answerText: '(a) 两个分配律都成立。(b) ii、iii、iv。(c) i、iv。(d) P ∨ Q。',
  analysis: '(a) 分配律。(b) i 有反例。(c) i 和 iv 矛盾。(d) 合并前两项。',
};
const scan = handoutPrompts['03E46C1F'];
const multipart = printedParts('03E46C1F', scan, key);
const rows = [row('7438CFA9', '考试真题'), row('03E46C1F', scan.text)];
const problem = handoutProblems(rows, [{ ...key, multipart }], 'MAT102').problems[0];
const parts = multipartParts(problem);
const open = (item = problem) => createHandoutStore('test', [item], new Map());
const write = (store, label, text) =>
  writeHandoutPart(store, problem.id, label, { kind: 'text', text });

test.beforeEach(() => {
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  });
});

test('MAT102 keeps the shared instruction and the roman-numbered formulas inside their own subquestions', () => {
  assert.equal(problem.id, 'word-handout:7438CFA9');
  assert.equal(problem.type, 'multipart');
  assert.equal(problem.grading.points, 10);
  assert.match(problem.publicContent.stem, /words explaining your setup/);
  assert.doesNotMatch(problem.publicContent.stem, /distributive/);
  assert.deepEqual(
    parts.map((p) => [p.label, p.points]),
    [
      ['a', 2],
      ['b', 2],
      ['c', 2],
      ['d', 4],
    ],
  );
  assert.deepEqual(
    parts.map((p) => p.grading.referenceAnswer),
    ['两个分配律都成立。', 'ii、iii、iv。', 'i、iv。', 'P ∨ Q。'],
  );
  for (const p of parts.slice(1, 3)) assert.equal(p.prompt.match(/^i{1,3}\.|^iv\./gm).length, 4);
  assert.doesNotMatch(parts[1].prompt, /contradiction/);
  assert.equal(parts[2].grading.analysis, 'i 和 iv 矛盾。');
  assert.equal(printedParts('03E46C1F', { text: scan.text.replace('(c)', '(b)') }, key), undefined);
  assert.equal(printedParts('03E46C1F', scan, { ...key, analysis: '' }), undefined);
});

test('inline and full-sheet submissions share an anchor and only include the submitted drafts', async () => {
  const store = open();
  write(store, 'a', 'proof');
  write(store, 'b', 'beta');
  const first = await submitHandoutParts(store, problem, { b: { text: 'beta' } });
  assert.deepEqual(first.attempt.answer.parts, { b: { text: 'beta' } });
  assert.equal(first.attempt.score, null);
  assert.equal(handoutPartDraft(open().readDraft(problem.id), parts[0]).text, 'proof');
  write(store, 'b', 'new draft');
  const next = await submitHandoutParts(store, problem, {
    a: { text: 'proof' },
    c: { text: 'gamma' },
  });
  assert.equal(next.attempt.answer.parts.b.text, 'beta');
  assert.equal(open().readDraft(problem.id).parts.b.text, 'new draft');
  const records = open().attempts(problem.id);
  const prior = handoutPartRecords(records, 'b', false);
  assert.equal(prior.length, 1);
  assert.equal(wordAttemptData(prior[0], problem, 'b').answer.text, 'beta');
  assert.equal(handoutPartRecords(records, 'd', false).length, 0);
  assert.equal(next.attempt.result.parts[2].share, 0.2);
  write(store, 'a', '');
  await submitHandoutParts(store, problem, { b: { text: 'new draft' } });
  assert.equal(open().readDraft(problem.id).parts.a.text, '');
});

test('a former combined answer remains readable without becoming the answer to (a)', async () => {
  const [old] = handoutProblems(rows, [key], 'MAT102').problems;
  open(old).writeDraft(old.id, { kind: 'text', text: 'original' });
  const store = open();
  assert.equal(store.readDraft(problem.id), undefined);
  write(store, 'c', 'new');
  await submitHandoutParts(store, problem, { c: { text: 'new' } });
  const records = open().attempts(problem.id);
  assert.equal(handoutPartRecords(records, 'a', true)[0].answer.text, 'original');
  assert.equal(handoutPartRecords(records, 'c', false).length, 1);
  assert.equal(open().readDraft(problem.id).parts.c.text, 'new');
});

test('numbered rows require the original anchors and a matching key in order', () => {
  const span = [
    row('653BCCDE', '题目'),
    row('37C098C4', '共享材料'),
    row('03959362', '表格'),
    row('55AEC7E3', '1. 提问一'),
    row('2FFDB1A1', '2. 提问二'),
  ];
  const exercise = { start: 0, end: 5, answerText: '第一问甲。第二问乙。' };
  const result = numberedParts(exercise, span);
  assert.equal(result.firstPartRow, 3);
  assert.deepEqual(
    result.parts.map((p) => p.referenceAnswer),
    ['甲。', '乙。'],
  );
  assert.equal(numberedParts(exercise, span.toReversed()), undefined);
  assert.equal(numberedParts({ ...exercise, answerText: '甲乙' }, span), undefined);
});

test('an explanation and a four-row classification keep their own response types', async () => {
  const source = [
    row('013DAC76', 'Example：'),
    row('360DE47D', 'Definition 1'),
    row('28204336', 'Explain, in one plain English sentence, what it means.'),
    row(
      '32D7769B',
      'For each of the following pairs of sets, indicate whether they are separated,',
    ),
    row('0EEDE0EB', 'divorced, both, or neither.'),
    ...['56DA4B38', '0F8497DC', '6CC297B4', '0042CADB'].map((id, i) => row(id, 'item ' + i)),
  ];
  const exercise = {
    start: 0,
    end: source.length,
    label: '例题',
    answerText:
      'A positive gap. (i) Both. (ii) Separated only. (iii) Neither. (iv) Separated only.',
  };
  const split = await rowParts(exercise, source);
  const [question] = handoutProblems(
    source,
    [{ ...exercise, multipart: split }],
    'MAT102',
  ).problems;
  const [a, b] = multipartParts(question);
  assert.equal(a.type, 'short_answer');
  assert.equal(b.type, 'fill_blank');
  const { inline } = wordFieldsFor(b.content);
  assert.equal(inline.choiceStatements.length, 4);
  assert.doesNotMatch(inline.question, /item|\{\{/);
  const store = open(question);
  const blanks = { 1: 'Both', 2: 'Separated only', 3: 'Neither', 4: 'Separated only' };
  writeHandoutPart(store, question.id, b.label, { kind: 'blanks', blanks });
  const saved = await submitHandoutParts(store, question, { b: { blanks } });
  assert.deepEqual(handoutPartDraft(open(question).readDraft(question.id), b).blanks, blanks);
  assert.equal(saved.attempt.result.parts[1].status, 'passed');
});
