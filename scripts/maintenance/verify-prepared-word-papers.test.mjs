import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import { prepareWordPapers } from '../learn/prepare-word-papers.mjs';

const load = createJiti(import.meta.url);
const { localizeProblem, hasBilingualProblem } = load(
  '../../apps/native/src/lib/problem-language.ts',
);
const { notebookProblemGradingSchema, notebookProblemPublicContentSchema } = load(
  '../../lib/problem-bank/schema.ts',
);
const { writtenCode } = load('../../apps/native/src/components/problem-bank/written-code.ts');
const { assembleCodeFromSlots, restoreSlotDraft } = load('../../lib/problem-bank/code-slots.ts');
const version = { id: '01', courseId: 'chem', updatedAt: 101 };
const data = {
  ...version,
  type: 'short_answer',
  layer: 'public',
  status: 'published',
  title: 'One',
  publicContent: { type: 'short_answer', stem: 'State the product.' },
  grading: { type: 'short_answer' },
  tags: ['2022'],
};
const rows = [{ courseTitle: 'Chemistry', problem: data }];
const reference = { ...version, paper: 'key.pdf', page: 3, referenceAnswer: 'A' };
const topic = {
  ...version,
  chapterKey: 'topic:chem:intro',
  zh: '01 · 导论',
  en: '01 · Introduction',
};

test('merge verified originals before edits, do not make topic-only translations bilingual', () => {
  const copy = structuredClone(rows);
  const [{ problem: p }] = prepareWordPapers(rows, {
    originals: [reference],
    topics: [topic],
    editions: [{ ...version, type: data.type, solution: { referenceAnswer: 'A in English' } }],
  });
  assert.deepEqual(rows, copy);
  assert.equal(p.grading.referenceAnswer, 'A');
  assert.equal(localizeProblem(p, 'en-US').grading.referenceAnswer, 'A in English');
  assert.equal(localizeProblem(p, 'en-US').chapterName, topic.en);
  assert.equal(localizeProblem(p, 'zh-CN').chapterName, topic.zh);
  assert.equal(hasBilingualProblem(p), false);
  assert.deepEqual(p.tags, data.tags);
  assert.deepEqual(
    notebookProblemGradingSchema.parse(p.grading).presentation,
    p.grading.presentation,
  );
  assert.equal(
    notebookProblemPublicContentSchema.parse({
      ...p.publicContent,
      presentation: p.grading.presentation,
    }).presentation,
    undefined,
  );
  assert.equal(
    notebookProblemGradingSchema.safeParse({
      ...p.grading,
      presentation: { 'en-US': { correctOptionIds: ['B'] } },
    }).success,
    false,
  );
});
test('reject stale, duplicate, private, unmatched, cross-course or unreviewed overlays', () => {
  for (const changes of [
    { topics: [{ ...topic, chapterKey: 'topic:other:intro' }] },
    { topics: [topic, topic] },
    { topics: [{ ...topic, updatedAt: 0 }] },
    { originals: [{ ...reference, courseId: 'other' }] },
    { reviews: [{ ...version, id: 'unknown' }] },
    { reviews: [{ ...version, grading: { analysis: 'Missing evidence' } }] },
    { reviews: [{ ...version, evidence: 'Text', publicContent: { parts: [] } }] },
    { reviews: [{ ...version, evidence: 'Text', grading: { secretTests: [] } }] },
    { reviews: [{ ...version, evidence: 'Text', grading: { correctOptionIds: ['X'] } }] },
  ])
    assert.throws(() => prepareWordPapers(rows, changes));
  assert.throws(() => prepareWordPapers([...rows, ...rows]));
  assert.throws(() => prepareWordPapers([{ ...rows[0], problem: { ...data, layer: 'personal' } }]));
});
const fence = (s) => '\n```python\n' + s + '\n```';
test('only the final python template becomes editable, retaining examples, whitespace and old drafts', () => {
  const prefix = 'Task' + fence('x = 2') + '\nTest:';
  const stem = prefix + fence('actual = foo({{arg}})\nexpected = {{result}}');
  const input = writtenCode(stem, '');
  assert.equal(input.prompt, prefix);
  const { template, slots } = input.spec;
  const next = assembleCodeFromSlots(template, slots, { blank_1: "foo('x')" });
  const text = input.save(next);
  assert.equal(writtenCode(stem, text).code, next);
  assert.equal(restoreSlotDraft(input.spec, next).blank_1, "foo('x')");
  assert.equal(input.save(assembleCodeFromSlots(template, slots, {})), '');
  assert.equal(writtenCode(stem, 'Previous non-template answer'), undefined);
  assert.equal(writtenCode(stem + '\nMore instructions', ''), undefined);
  assert.equal(writtenCode('Task' + fence('x = 3'), ''), undefined);
});
test('repeated method names have independent, multiline editable bodies', () => {
  const stem =
    'Complete both.' + fence('def pop():\n    {{methods}}\n\ndef push():\n    {{methods}}');
  const value = writtenCode(stem, '');
  const { template, slots } = value.spec;
  assert.equal(slots.length, 2);
  const next = assembleCodeFromSlots(template, slots, {
    blank_1: 'return 1',
    blank_2: 'x = 2\nreturn x',
  });
  assert.equal(next, 'def pop():\n    return 1\n\ndef push():\n    x = 2\n    return x');
  assert.equal(writtenCode(stem, value.save(next)).code, next);
});

test('large printed diagrams retain detail within A4 bounds and small images are not enlarged', () => {
  const { printedFigureScale } = load(
    '../../apps/native/src/components/chat-rich/word-prompt-image.ts',
  );
  const scale = printedFigureScale(1170, 1640);
  assert.ok(1640 * scale > 7 * 914400);
  assert.ok(1640 * scale <= 7.65 * 914400);
  assert.ok(1170 * scale <= 5.5 * 914400);
  assert.equal(printedFigureScale(144, 64), 12700);
});

test('a supplied print number starting at two remains the only ordinal in either language', () => {
  const { answerColumnOffset } = load(
    '../../apps/native/src/components/problem-bank/written-grid.ts',
  );
  for (const header of ['输出序号', 'Print number', 'Pass', '趟次', '趟数', 'Blank', '空位']) {
    const rows = [2, 3].map((n) => ({ cells: { line: String(n) } }));
    assert.equal(answerColumnOffset({ columns: [{ header, id: 'line', role: 'given' }], rows }), 0);
    assert.equal(
      answerColumnOffset({ columns: [{ header, id: 'line', role: 'answer' }], rows }),
      1,
    );
  }
});

test('code hints use the selected language without rewriting literals or variable names', () => {
  const { codeSlotLabel } = load(
    '../../apps/native/src/components/problem-bank/code-slot-label.ts',
  );
  assert.equal(
    codeSlotLabel('在这里写代码 / Write your code here', 'en-US'),
    'Write your code here',
  );
  assert.equal(codeSlotLabel('Input / 输入', 'zh-CN'), '输入');
  assert.equal(codeSlotLabel('Implement keep_nonnegative', 'zh-CN'), '实现 keep_nonnegative');
  assert.equal(codeSlotLabel('a / b', 'zh-CN'), 'a / b');
  assert.equal(codeSlotLabel('填写示例输出', 'en-US'), 'Complete this example output');
});

test('transcribed data can replace a duplicate screenshot without shifting the answer slots', () => {
  const row = {
    courseTitle: 'R',
    problem: {
      ...data,
      type: 'fill_blank',
      publicContent: {
        type: 'fill_blank',
        stemTemplate: 'Figure 1: {{a}} + {{b}}',
        blanks: [{ id: 'a' }, { id: 'b' }],
      },
      grading: {
        type: 'fill_blank',
        blanks: [
          { id: 'a', acceptedAnswers: ['1'] },
          { id: 'b', acceptedAnswers: ['2'] },
        ],
      },
    },
  };
  function apply(stemTemplate, grading) {
    return prepareWordPapers([row], {
      reviews: [
        {
          ...version,
          evidence: 'Transcribed table',
          grading,
          publicContent: { stemTemplate, assets: { images: [] } },
        },
      ],
    });
  }
  assert.equal(
    apply('Table: {{a}} + {{b}}')[0].problem.publicContent.stemTemplate,
    'Table: {{a}} + {{b}}',
  );
  const blanks = row.problem.grading.blanks;
  const fixed = [{ ...blanks[0], acceptedAnswers: ['3'] }, blanks[1]];
  assert.equal(
    apply('{{a}} + {{b}}', { blanks: fixed, analysis: 'Verified values' })[0].problem.grading
      .blanks[0].acceptedAnswers[0],
    '3',
  );
  for (const grading of [
    { blanks: fixed },
    { blanks: fixed.slice(1), analysis: 'Lost a slot' },
    { blanks: [...fixed].reverse(), analysis: 'Changed slot order' },
  ]) {
    assert.throws(() => apply('{{a}} + {{b}}', grading), /Incomplete blank key/);
  }
  for (const text of ['{{b}} + {{a}}', '{{b}}', '{{a}} + {{a}}'])
    assert.throws(() => apply(text), /Cannot modify answer controls/);
});

test('the review packet follows the printed language but the catalogue key stays fixed', () => {
  const { printedSource } = load('../../apps/native/src/components/problem-bank/ut/edition.ts');
  assert.equal(printedSource('期中复习题集', 'en-US'), 'Midterm Review');
  assert.equal(printedSource('期中复习题集', 'zh-CN'), '期中复习题集');
  assert.equal(printedSource('期中复习题集'), '期中复习题集');
  assert.equal(printedSource('2023F Test 1', 'en-US'), '2023F Test 1');
});
