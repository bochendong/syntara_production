import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const data = (name) => load('../../apps/native/src/data/' + name + '.ts');
const { handoutPrompts } = data('handout-prompts');
const { printedParts } = data('handout-printed-parts');
const { numberedParts } = data('handout-numbered-parts');
const { rowParts } = data('handout-row-parts');
const { handoutProblems } = data('handout-exam');
const { createHandoutStore } = data('handout-practice-store');
const { multipartParts } = data('multipart-problem');
const {
  handoutPartDraft,
  handoutPartRecords,
  submitHandoutParts,
  writeHandoutPart,
  multipartHandoutProblem,
} = data('handout-multipart');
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
  assert.deepEqual(
    parts.map((p) => p.content.handoutAnswerSize),
    ['auto', 'large', 'large', 'medium'],
  );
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

test('a teacher preset including auto overrides the source sizes without changing any key', () => {
  for (const size of ['small', 'medium', 'large', 'auto']) {
    const source = {
      ...problem,
      publicContent: { ...problem.publicContent, handoutAnswerSize: size },
    };
    const override = multipartHandoutProblem(source, multipart, []);
    assert.equal(override.id, problem.id);
    assert.deepEqual(override.grading, problem.grading);
    assert.ok(multipartParts(override).every((p) => p.content.handoutAnswerSize === size));
  }
  assert.equal(multipart.parts[3].answerSize, 'medium');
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
    result.parts.map((p) => p.answerSize),
    ['medium', 'medium'],
  );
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
  assert.equal(a.content.handoutAnswerSize, 'small');
  assert.equal(b.content.handoutAnswerSize, 'medium');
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

test('the four interval-notation questions flow together unless a Word paragraph has a break', () => {
  const span = [
    row('4B403EEF', '例题：把不等式写成区间记号'),
    row('96E53AE0', '1. 2 < x < 5'),
    row('9F59948C', '2. 3 ≤ x ≤ 7'),
    row('20C72B57', '3. −4 ≤ x < 2'),
    row('8CA0BBE2', '4. −10 ≤ x ≤ 0'),
  ];
  const exercise = { start: 0, end: 5, answerText: '1. (2,5)\n2. [3,7]\n3. [−4,2)\n4. [−10,0]' };
  const printed = numberedParts(exercise, span);
  const [item] = handoutProblems(
    span,
    [{ ...exercise, label: '例题', multipart: printed }],
    'MAT135',
  ).problems;
  const { extensions } = createRequire(import.meta.url);
  const saved = { ...extensions };
  const originalDocument = globalThis.document;
  try {
    for (const ext of ['.css', '.webp']) extensions[ext] = () => {};
    const { HandoutParts } = load('../../apps/native/src/components/handout/HandoutParts.tsx');
    // PrintedPrompt creates its text nodes before mounting them through a ref.
    const node = () => ({ append() {} });
    globalThis.document = { createElement: node, createDocumentFragment: node };
    const render = (breakRow) =>
      renderToStaticMarkup(
        createElement(HandoutParts, {
          index: 0,
          row: 1,
          problem: item,
          printed,
          handout: { store: open(item) },
          blocks: span.map((_, i) => ({ page: i === breakRow })),
          pageBreak: breakRow === 1,
        }),
      );
    const paper = render();
    assert.equal(paper.match(/data-answer-size="small"/g)?.length, 4);
    assert.doesNotMatch(paper, /data-page=/);
    assert.match(render(1), /data-part="1" data-page="true"/);
    assert.match(render(3), /data-part="3" data-page="true"/);
    assert.equal(render(3).match(/data-page=/g)?.length, 1);
  } finally {
    if (originalDocument) globalThis.document = originalDocument;
    else delete globalThis.document;
    for (const ext of ['.css', '.webp']) {
      if (saved[ext]) extensions[ext] = saved[ext];
      else delete extensions[ext];
    }
  }
});

test('Handout ink grade and captured box survive reopening and a sibling submission', async () => {
  const store = open();
  const images = [{ id: 'box', dataUrl: 'data:image/png;base64,AAAA' }];
  const annotations = [{ page: 1, x: 0.5, y: 0.3, correct: false, note: 'Check step' }];
  const grade = {
    score: 0.5,
    status: 'partial',
    feedback: 'Check step',
    annotations,
    autoGraded: true,
  };
  await submitHandoutParts(store, problem, { b: { images } }, new Map([['b', grade]]));
  await submitHandoutParts(store, problem, { a: { text: 'new answer' } });
  const records = open().attempts(problem.id);
  const b = wordAttemptData(records[0], problem, 'b');
  assert.equal(b.score, 0.5);
  assert.deepEqual(b.answer.images, images);
  assert.equal(b.result.wordInk, true);
  assert.deepEqual(b.result.annotations, annotations);
  assert.equal(handoutPartRecords(records, 'b', false).length, 1);
  assert.equal(wordAttemptData(records[0], problem, 'a').result.wordInk, undefined);
  assert.equal(records[0].score, null);
});
