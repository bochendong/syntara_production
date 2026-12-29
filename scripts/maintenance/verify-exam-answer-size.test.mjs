import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
const { wordAnswerSizes, readAnswerSize } = load('../../lib/word-answer-size.ts');
const { inferExamAnswerSize, withExamAnswerSizes } = load(
  '../../lib/problem-bank/exam-answer-size.ts',
);
const { notebookProblemPublicContentSchema: publicContent } = load(
  '../../lib/problem-bank/schema.ts',
);
const { practicePages, answerFrameHeight } = load('../../apps/native/src/data/handout-layout.ts');
const { normalizeCandidateDraft } = load(
  '../../lib/server/notebook-problems/import.core.drafts.ts',
);
const { buildProblemImportSystemPrompt, directLlmProblemImportPrompt } = load(
  '../../lib/server/notebook-problems/import.core.prompts.ts',
);
const short = (stem) => ({ type: 'short_answer', stem });
const base = short('Briefly describe your reasoning.');
const multipart = {
  type: 'multipart',
  stem: 'Use a common data set.',
  parts: [
    { label: 'i', points: 1, content: short('Enter a number.') },
    { label: 'ii', points: 3, content: base },
    { label: 'iii', points: 6, content: short('Draw the corresponding graph.') },
  ],
};
const sizes = (content) => content.parts.map(({ content }) => content.handoutAnswerSize);

test('Word and PDF share exactly four presets and keep unmarked legacy documents unmarked', () => {
  assert.deepEqual(wordAnswerSizes, ['small', 'medium', 'large', 'auto']);
  const legacy = publicContent.parse(base);
  assert.equal(Object.hasOwn(legacy, 'handoutAnswerSize'), false);
  for (const size of wordAnswerSizes) {
    const row = { ...base, handoutAnswerSize: size };
    assert.deepEqual(publicContent.parse(row), { ...legacy, handoutAnswerSize: size });
    assert.equal(readAnswerSize(size), size);
  }
  for (const size of [220, 'smallish', '1/2', '400px', null, {}, '']) {
    assert.equal(readAnswerSize(size), undefined);
    assert.equal(publicContent.safeParse({ ...base, handoutAnswerSize: size }).success, false);
  }
});

test('both PDF prompt paths request a supported preset per subquestion in both languages', () => {
  for (const language of ['en-US', 'zh-CN']) {
    const sourcePackage = {
      fileName: 'sample.pdf',
      fileType: 'pdf',
      sourcePages: [],
      warnings: [],
    };
    for (const prompt of [
      directLlmProblemImportPrompt({ language, sourcePackage }),
      buildProblemImportSystemPrompt(language),
    ]) {
      assert.match(prompt, /parts\[i\]\.content\.handoutAnswerSize/);
      for (const size of wordAnswerSizes) assert.ok(prompt.includes(size));
      assert.match(prompt, /(?:理由做成独立的|include a separate) short_answer/);
    }
  }
});

test('inference uses the student task, skips code fences and leaves structured controls expandable', () => {
  for (const [size, content] of [
    ['small', short('Give a single number. No derivation is required.')],
    ['small', short('只需填写结果，无需证明。')],
    [
      'small',
      short(
        'Write a docstring description for the following function.\n\x60\x60\x60python\ndef draw(): pass\n\x60\x60\x60',
      ),
    ],
    ['small', { type: 'table' }],
    ['small', { type: 'choice' }],
    ['small', { type: 'fill_blank' }],
    ['medium', base],
    ['medium', short('简述结果的含义。')],
    ['medium', { type: 'calculation', stem: 'Evaluate.', showWork: true }],
    ['medium', { type: 'calculation', stem: 'Show all steps.' }],
    ['medium', { type: 'calculation', stem: 'Evaluate ∫ f(t/3) dt.', showWork: true }],
    ['large', { type: 'calculation', stem: 'Evaluate ∫ t e^t dt.', showWork: true }],
    ['large', { type: 'calculation', stem: 'Find $\\int t^2\\cos(t)\\,dt$. Show your work.' }],
    ['large', { type: 'calculation', stem: 'Calculate and sketch the curve.', showWork: true }],
    ['large', { ...short('Establish the result.'), taskKind: 'proof' }],
    ['large', short('Mark your dimensions on the diagram. Explain your reasoning.')],
    ['large', short('画出图形，并说明理由。')],
    ['large', { type: 'proof', stem: 'Show that the statement is false.' }],
    ['large', { type: 'code', stem: 'Complete the method.', template: 'def double(x):\n  pass' }],
    ['auto', { type: 'code', stem: 'Implement the method.', starterCode: 'line\n'.repeat(30) }],
    ['auto', { type: 'proof', stem: 'Write an extended proof of the result.' }],
    ['auto', { type: 'proof', stem: 'Give a derivation of $\\forall x\\,P(x)$.' }],
    ['auto', { type: 'proof', stem: 'Formalize each premise and prove validity.' }],
    ['large', { type: 'proof', stem: 'Prove the formula by a derivation with basic rules.' }],
  ])
    assert.equal(inferExamAnswerSize(content), size, JSON.stringify(content));
});

test('use a part’s own response instructions and distinguish continuation space from page references', () => {
  for (const [size, content] of [
    ['small', { type: 'code', stem: 'Simplify this. Write a single return statement.' }],
    ['small', { type: 'code', stem: '只需写一行代码。' }],
    ['small', short('Verify that 18 is divisible by 6.')],
    ['medium', short('Verify that 18 is divisible by 6 and explain your reasoning.')],
    ['small', short('Give the definition. No justification is necessary.')],
    ['auto', { type: 'proof', stem: 'Establish the inequality by induction.' }],
    ['large', { type: 'proof', stem: 'For this induction, prove only the base case.' }],
    [
      'auto',
      { type: 'calculation', stem: 'Sketch the region. For extra space use the next page.' },
    ],
    [
      'auto',
      {
        type: 'code',
        stem: 'Complete this function.',
        starterCode: '# Write your solution here or on the following page',
      },
    ],
    ['auto', short('画出图形，可在下一页续答。')],
    ['medium', short('Briefly describe the image on the next page.')],
    ['large', { type: 'code', stem: 'Implement this class. See the next page for hints.' }],
  ])
    assert.equal(inferExamAnswerSize(content), size, JSON.stringify(content));
});

test('distinguish compact enumeration, diagrams, compound proofs and dedicated writing pages', () => {
  const proof = (stem) => ({ type: 'proof', stem });
  for (const [size, content] of [
    ['small', short('List the first four terms.')],
    ['medium', short('List the first four terms and explain the pattern.')],
    ['small', short('列出任意三个元素。')],
    ['large', short('Justify each case by drawing a graph or giving a reason.')],
    ['large', proof('Show that P if and only if Q.')],
    ['auto', proof('Show that P if and only if Q. What if Q is replaced by R?')],
    ['auto', { type: 'code', stem: 'You can continue your solution on the next page.' }],
    ['auto', { type: 'code', stem: 'Write it on the following page.' }],
    ['large', { type: 'code', stem: 'Read the sample solution on the next page.' }],
  ])
    assert.equal(inferExamAnswerSize(content), size, JSON.stringify(content));
});

test('a scored explanation needs a written response in addition to the fixed inputs', () => {
  const makeBlank = (sentence) => ({
    type: 'fill_blank',
    stemTemplate: 'Answer: {{x}}. ' + sentence,
    blanks: [{ id: 'x' }],
  });
  const grading = { type: 'fill_blank', blanks: [{ id: 'x', acceptedAnswers: ['test'] }] };
  const make = (sentence) =>
    normalizeCandidateDraft(
      {
        title: 'Task',
        type: 'fill_blank',
        publicContent: makeBlank(sentence),
        grading,
      },
      'pdf',
    );
  for (const sentence of [
    'Marks will also be given for explaining your process.',
    '理由另计分。',
  ]) {
    const draft = make(sentence);
    assert.equal(draft.type, 'fill_blank', JSON.stringify(draft.validationErrors));
    assert.equal(draft.publicContent.handoutAnswerSize, 'medium');
    assert.match(draft.validationErrors.join(' '), /简答作答区/);
    assert.equal(draft.grading.blanks[0].acceptedAnswers[0], 'test');
  }
  for (const sentence of [
    'No marks will be given for explaining your process.',
    'You may explain your answer.',
    '解释过程不计分。',
  ]) {
    const draft = make(sentence);
    assert.equal(draft.publicContent.handoutAnswerSize, 'small');
    assert.doesNotMatch(draft.validationErrors.join(' '), /简答作答区/);
  }
  const grouped = normalizeCandidateDraft(
    {
      title: 'Task',
      type: 'multipart',
      publicContent: {
        type: 'multipart',
        stem: 'Credit is awarded for reasoning.',
        parts: [
          { label: 'a', points: 1, content: makeBlank('') },
          { label: 'b', points: 2, content: short('Explain your reasoning.') },
        ],
      },
      grading: {
        type: 'multipart',
        parts: [
          { label: 'a', grading },
          { label: 'b', grading: { type: 'short_answer', referenceAnswer: 'A written reason.' } },
        ],
      },
    },
    'pdf',
  );
  assert.equal(grouped.type, 'multipart');
  assert.deepEqual(sizes(grouped.publicContent), ['small', 'medium']);
  assert.doesNotMatch(grouped.validationErrors.join(' '), /简答作答区/);
  assert.equal(
    inferExamAnswerSize(short('Complete the following sentence: A cell is ...')),
    'small',
  );
  assert.equal(inferExamAnswerSize(short('Write the statement in predicate logic.')), 'small');
});

test('separate the extent of student work from the size of a locked scaffold', () => {
  const code = { type: 'code', starterCode: '# a locked example\n'.repeat(22) };
  const loop = { ...code, stem: 'Only write code inside the given for loop.' };
  assert.equal(inferExamAnswerSize(loop), 'large');
  assert.equal(inferExamAnswerSize({ ...code, stem: 'Implement each method.' }), 'auto');
  const task = { type: 'calculation', stem: 'Find all the integer solutions.' };
  assert.equal(inferExamAnswerSize({ ...task, showWork: true }), 'large');
  assert.equal(inferExamAnswerSize({ ...task, showWork: false }), 'small');
});

test('one intermediate value takes less room than an entire trace or multi-method proof', () => {
  for (const [size, content] of [
    ['small', short('Write the in-order traversal for this tree.')],
    ['small', short('What are the contents of xs after loop 1? Final answer:')],
    ['small', short('Express the following statement using quantifiers.')],
    ['medium', short('What does this program print? Final answer:')],
    [
      'medium',
      { type: 'calculation', stem: 'Find the least integer k such that the inequality holds.' },
    ],
    ['large', short('Illustrate your answer on the graph.')],
    ['large', { type: 'proof', stem: 'Choose a direct proof or a proof by contradiction.' }],
    ['auto', { type: 'proof', stem: 'Combine a direct proof with a proof by contradiction.' }],
  ])
    assert.equal(inferExamAnswerSize(content), size, JSON.stringify(content));
});

test('a teacher override takes priority, then the parent, then the task for each separate part', () => {
  const original = structuredClone(multipart);
  const sized = withExamAnswerSizes(multipart);
  assert.deepEqual(sizes(sized), ['small', 'medium', 'large']);
  assert.deepEqual(multipart, original);
  assert.deepEqual(withExamAnswerSizes(sized), sized);
  const inherited = structuredClone(multipart);
  inherited.handoutAnswerSize = 'medium';
  inherited.parts[0].content.handoutAnswerSize = 'auto';
  assert.deepEqual(sizes(withExamAnswerSizes(inherited)), ['auto', 'medium', 'medium']);
  const parsed = publicContent.parse(inherited);
  assert.equal(parsed.handoutAnswerSize, 'medium');
  assert.deepEqual(sizes(parsed), ['auto', undefined, undefined]);
  assert.deepEqual(withExamAnswerSizes({ ...base, handoutAnswerSize: 'small' }), {
    ...base,
    handoutAnswerSize: 'small',
  });
});

test('malformed layout suggestions do not discard real PDF tasks or enter the grading contract', () => {
  const content = structuredClone(multipart);
  content.handoutAnswerSize = 'giant';
  content.parts[0].content.handoutAnswerSize = 80;
  content.parts[1].content.answerSize = 'auto';
  content.parts[2].content.handoutAnswerSize = 'large';
  const grading = {
    type: 'multipart',
    parts: content.parts.map(({ label }) => ({
      label,
      grading: { type: 'short_answer', referenceAnswer: 'Documented response.' },
    })),
  };
  const draft = normalizeCandidateDraft(
    { title: 'Task', type: 'multipart', publicContent: content, grading },
    'pdf',
  );
  assert.equal(draft.type, 'multipart', JSON.stringify(draft.validationErrors));
  assert.deepEqual(sizes(draft.publicContent), ['small', 'auto', 'large']);
  assert.equal(draft.publicContent.handoutAnswerSize, undefined);
  assert.equal(draft.publicContent.parts[1].content.answerSize, undefined);
  assert.equal(draft.grading.parts[1].grading.referenceAnswer, 'Documented response.');
  assert(!JSON.stringify(draft.grading).includes('handoutAnswerSize'));
});

test('small, medium and large reserve fractions of the text area and auto uses the balance', () => {
  const unit = { lift: 0, keep: false, page: false };
  const frames = ['small', 'medium', 'large', 'auto'].flatMap((answerSize, i) => [
    { ...unit, choice: String(i), height: 60, keep: true },
    { ...unit, choice: String(i), height: 86, panel: 'written', outside: 16, answerSize },
  ]);
  const { heights, starts, continuations } = practicePages(frames, 856, 1076);
  assert.deepEqual([...starts], [0, 4]);
  assert.deepEqual(heights, [60, 123, 60, 230, 60, 444, 60, 291]);
  assert.deepEqual(continuations, [0, 0]);
  assert.equal(frames[1].height, 86);
  const medium = frames.slice(2, 4);
  assert.deepEqual(practicePages(medium, 1000).heights, [60, 266]);
  assert.deepEqual(practicePages(medium, 800).heights, [60, 216]);
});

test('actual review content can exceed a preset, and an automatic response ends its sheet', () => {
  const stem = { lift: 0, page: false, keep: true, height: 60 };
  const preset = {
    ...stem,
    keep: false,
    height: 295,
    reserve: 80,
    panel: 'written',
    answerSize: 'small',
  };
  const automatic = { ...preset, answerSize: 'auto', panel: 'control', height: 140 };
  const rows = [stem, preset, stem, automatic, stem, preset].map((item, i) => ({
    ...item,
    choice: String(Math.floor(i / 2)),
  }));
  const layout = practicePages(rows, 800);
  assert.deepEqual([...layout.starts], [0, 4]);
  assert.deepEqual(layout.heights, [60, 295, 60, 384, 60, 295]);
  rows[2].page = true;
  assert.deepEqual([...practicePages(rows, 800).starts], [0, 2, 4]);
  rows[1].height = 1010;
  assert.deepEqual(practicePages(rows, 800, 1000).continuations, [1, 0, 0]);
});

test('Letter sizing keeps the actual box separate from the gap and does not clip long text or tables', () => {
  assert.deepEqual(
    wordAnswerSizes.map((size) => answerFrameHeight(size, 880)),
    [110, 220, 440, 0],
  );
  const stem = { height: 100, keep: true, page: false, lift: 0, choice: '1' };
  const response = {
    ...stem,
    panel: 'written',
    keep: false,
    height: 90,
    outside: 10,
    answerSize: 'small',
  };
  assert.deepEqual(practicePages([stem, response], 880, 1076).heights, [100, 120]);
  assert.deepEqual(
    practicePages([stem, { ...response, height: 355, panel: 'control' }], 880, 1076).heights,
    [100, 355],
  );
  const long = practicePages([stem, { ...response, height: 1560, reserve: 110 }], 880, 1076);
  assert.deepEqual(long.heights, [100, 1560]);
  assert.deepEqual(long.continuations, [1]);
  assert.deepEqual([...long.starts], [0]);
  assert.deepEqual(
    [
      ...practicePages(
        [
          { ...stem, height: 610 },
          { ...response, answerSize: 'large' },
        ],
        880,
        1076,
      ).starts,
    ],
    [0, 1],
  );
  assert.deepEqual(
    practicePages([stem, { ...response, answerSize: undefined }], 880, 1076).heights,
    [100, 779],
  );
});

test('writing through a page boundary keeps the shared stem and uses the continuation before another sheet', () => {
  const line = { lift: 0, choice: '1', page: false, keep: true };
  const answer = {
    ...line,
    keep: false,
    answerSize: 'small',
    panel: 'written',
    height: 120,
    reserve: 93,
    outside: 10,
  };
  const units = [
    { ...line, height: 79 },
    { ...line, height: 33 },
    { ...answer, height: 1193 },
    { ...line, height: 46, subquestion: true },
    answer,
  ];
  const long = practicePages(units, 880, 1076);
  assert.deepEqual([...long.starts], [0]);
  assert.deepEqual(long.continuations, [1]);
  assert.equal(long.heights[2], 1193);
  units[2].height = 762;
  const full = practicePages(units, 880, 1076);
  assert.deepEqual([...full.starts], [0, 3]);
  assert.deepEqual(full.continuations, [0, 0]);
  units[2].height = 811;
  const seam = practicePages(units, 880, 1076);
  assert.deepEqual([...seam.starts], [0]);
  assert.equal(
    seam.heights.slice(0, 3).reduce((a, b) => a + b),
    1076,
  );
  assert.equal(units[2].height, 811);
  units[2].height = 120;
  assert.deepEqual([...practicePages(units, 880, 1076).starts], [0]);
});
