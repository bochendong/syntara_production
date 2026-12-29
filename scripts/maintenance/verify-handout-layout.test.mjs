import { readFileSync } from 'node:fs';
import { pageParagraphs, runningText } from '../../apps/native/src/data/handout-flow.ts';
import {
  proofLayout,
  setBuilderLine,
  truthGrid,
  predicateRows,
} from '../../apps/native/src/data/handout-math.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  joinShortPages,
  handoutRole,
  planHandout,
  practicePages,
  readingParagraphs,
  bodyLine,
  codeLine,
  handoutPage,
} from '../../apps/native/src/data/handout-layout.ts';

const block = (role, text = '内容') => ({ role, text });
test('Letter page has room for 24 uninterrupted body lines or 47 code lines', () => {
  const { width, height, left, right, top, bottom } = handoutPage;
  assert.equal(width - left - right, 468 * 20);
  assert.equal(Math.floor((height - top - bottom) / bodyLine), 24);
  assert.equal(Math.floor((height - top - bottom) / codeLine), 47);
});

test('recognize bilingual headings, teaching labels and code without treating body prose as a label', () => {
  for (const [text, style, role] of [
    ['Numbers', 'Heading 1', 'title'],
    ['综合练习', 'Heading 1', 'title'],
    ['Examples', 'Heading 2', 'section'],
    ['小节', '标题 2', 'section'],
    ['函数返回值', 'heading 3', 'definition'],
    ['定义 Definition', '', 'definition'],
    ['推论 1', '', 'definition'],
    ['Corollary 1', '', 'definition'],
    ['Q:', '', 'question'],
    ['Example 2', '', 'question'],
    ['练习题 1', '', 'question'],
    ['Answer：', '', 'answer'],
    ['注意力', '', 'body'],
    ['Note:', '', 'label'],
    ['def total(n):', '', 'code'],
    ['return x', '', 'code'],
    ['print(x)', '', 'code'],
    ['a == 2', '', 'body'],
  ])
    assert.equal(handoutRole(text, style, false), role, text);
});

test('major topics open pages without duplicating an explicit break or stranding a short intro', () => {
  const plan = planHandout([
    block('title'),
    block('body'),
    block('section'),
    block('definition'),
    block('body'),
    block('section'),
    block('body'),
    { ...block('title'), explicitBreak: true },
  ]);
  assert.deepEqual(
    plan.map((p) => p.page),
    [false, false, false, false, false, true, false, false],
  );
  assert.ok(plan[3].keepNext && plan[3].shaded && plan[4].shaded);
});

test('short problems stay with code and answer, long code can flow past page boundaries', () => {
  const short = planHandout(
    ['question', 'body', 'code', 'answer', 'body', 'question', 'body'].map((role) => block(role)),
  );
  assert.deepEqual(
    short.map((p) => p.keepNext),
    [true, true, true, true, false, true, false],
  );
  assert.ok(short.every((p) => !p.page));
  const long = planHandout([
    block('question'),
    block('code', 'x = 1\n'.repeat(75)),
    block('answer'),
    block('body'),
  ]);
  assert.equal(long[1].keepLines, false);
  assert.equal(long[2].keepNext, true);
});

test('exam questions leave writing space and begin separately, without affecting the next lesson', () => {
  const plan = planHandout([
    block('title', '考试原题'),
    block('question'),
    block('code'),
    block('answer'),
    block('body'),
    block('question'),
    block('code'),
    block('title', '字符串'),
    block('question'),
    block('body'),
    block('question'),
  ]);
  assert.ok(plan[3].before >= 2 * bodyLine);
  assert.deepEqual(
    plan.flatMap((p, i) => (p.page ? [i] : [])),
    [5, 7],
  );
});

const row = (text, y, size = 11) => ({ text, y, size, x: 50 });
test('remove alternating running titles and rebuild editable academic paragraphs', () => {
  const result = runningText(
    [
      [row('1 Logic', 45), row('Definition 1', 90), row('A propo-', 105), row('sition.', 118)],
      [row('Logic 2', 45), row('Exercise 2 Try this.', 100)],
    ],
    [792, 792],
  );
  assert.equal(result.title, 'Logic');
  const flow = result.pages.flatMap((lines) => pageParagraphs(lines, 11, 60, 760));
  assert.deepEqual(
    flow.map((p) => p.text),
    ['Definition 1', 'A proposition.', 'Exercise 2', 'Try this.'],
  );
  assert.deepEqual(
    flow.map((p) => p.role),
    ['definition', 'body', 'question', 'body'],
  );
});
test('group diagram labels before their caption, preserve chapter numbering', () => {
  const parts = pageParagraphs(
    [
      row('Introductory paragraph with a diagram.', 100),
      row('S T', 155),
      row('S ∪ T', 205),
      row('Figure 1: Union', 240),
      row('Exercises', 300, 14),
      row('1. List the elements', 333),
      row('2. Compare', 350),
    ],
    11,
    60,
    760,
  );
  assert.ok(parts[1].region && parts[2].caption);
  assert.deepEqual(
    parts.slice(3).map((p) => p.text),
    ['Exercises', '1. List the elements', '2. Compare'],
  );
});

test('math displays stay separate from prompts and prose, but wrapped predicates stay together', () => {
  const items = [
    'Define the sets',
    'A = {x ∈ ℤ⁺: x² ≤ 80}',
    'B = {x: x ∈ A or x ∈ C}.',
    'Check whether P(S) ∧',
    'Q(S) ∧ (¬R(S)).',
    '(a) A ∩ Aᶜ = ∅',
    'x == 2',
    'A = {x ∈ ℤ',
  ];
  const flow = pageParagraphs(
    items.map((s, i) => row(s, 100 + i * 15)),
    11,
    60,
    760,
  );
  assert.deepEqual(
    flow.filter((p) => p.displayMath).map((p) => p.text),
    [items[1], items[2], items[5]],
  );
  assert.ok(flow.some((p) => p.text.includes('P(S) ∧ Q(S) ∧ (¬R(S))')));
  const plan = planHandout(flow);
  assert.ok(plan[0].keepNext && plan[1].keepLines && plan[1].after >= 160);
});
test('practice headings, proof questions and lettered parts leave room for work', () => {
  const plan = planHandout([
    block('question', 'Exercise 22'),
    block('body', 'Prove the conjecture.'),
    block('question', 'Exercise 23'),
    block('body', 'Construct a truth table.'),
    block('section', 'Exercises'),
    block('body', '1. List these sets:'),
    block('body', '(a) A'),
    block('body', '(b) B'),
    block('body', '2. Prove both inclusions.'),
    block('section', 'Appendix'),
    block('body', '1. First'),
    block('body', '2. Second'),
  ]);
  assert.deepEqual(
    plan.flatMap((p, i) => (p.page ? [i] : [])),
    [2, 4, 8, 9],
  );
  assert.ok(plan[6].after >= bodyLine * 3 && plan[7].after >= bodyLine * 3);
  assert.ok(plan[5].keepNext && !plan[7].keepNext);
});

test('reserve a topic gap and respect chapters, page limits and manual breaks', () => {
  const groups = [180, 300, 110, 160, 500, 80].map((height, i) => ({ height, pinned: i === 3 }));
  assert.deepEqual(joinShortPages(groups), [1]);
  assert.deepEqual(
    joinShortPages([
      { height: 200, pinned: false },
      { height: 190, pinned: true },
    ]),
    [],
  );
});
test('proof fallback isolates long equations without changing source content', () => {
  const source = 'Let n ∈ A. Then n = 4k − 3 = 4(k − 1) + 1, showing n ∈ B.';
  const text = proofLayout(source);
  assert.ok(text.includes('\n$n = 4k − 3 = 4(k − 1) + 1,$\n'));
  assert.equal(text.replace(/[$\n]/g, ''), source);
  assert.equal(proofLayout('Let $n$ = 3.'), 'Let $n$ = 3.');
});
test('set-builder fractions require CMEX braces and stacked glyphs', () => {
  const open = { str: '\b', extension: true, x: 10, y: 10, size: 11 };
  const glyph = (str, x, y, size) => ({ str, x, y, size, extension: false });
  const row = [open, glyph('a', 18, 13, 8), glyph('b', 18, 22, 8), glyph(':', 26, 18, 11)];
  const source = 'ℚ = \bab: a, b ∈ ℤ, b ̸= 0,';
  assert.match(setBuilderLine(row, source), /\\frac\{a\}\{b\}.*≠ 0/);
  assert.equal(setBuilderLine(row.slice(1), source), undefined);
  assert.equal(setBuilderLine([open], 'A = \bx: (x'), undefined);
  assert.match(
    setBuilderLine([open], '(a) \bx ∈ ℤ⁺: 3 < x² ≤ 80.'),
    /\\mathbb\{Z\}\^\{\+\}.*x\^\{2\}/,
  );
});
test('numbered predicate lists retain sequence, reject duplicates and unbalanced expressions', () => {
  assert.deepEqual(predicateRows(['1. ¬P(B) 3. Q(B)', '2. P(A) 4. Q(A)']), [
    '1. $¬P(B)$',
    '2. $P(A)$',
    '3. $Q(B)$',
    '4. $Q(A)$',
  ]);
  assert.equal(predicateRows(['1. P(B) 3. Q(B)', '2. P(A) 3. Q(A)']), undefined);
  assert.equal(predicateRows(['1. P(B) 3. Q(B)', '2. P(A) 4. Q(A']), undefined);
});
test('side-by-side truth tables share only matching input columns, including two-row NOT', () => {
  const rows = [
    'AND OR',
    'P Q P ∧ Q P Q P ∨ Q NOT',
    'T T T T T T P ¬P',
    'T F F T F T T F',
    'F T F F T T F T',
    'F F F F F F',
  ];
  assert.deepEqual(truthGrid(rows), [
    ['$P$', '$Q$', '$P∧Q$', '$P∨Q$', '$¬P$'],
    ...'TTTTF TFFTF FTFTT FFFFT'.split(' ').map((s) => [...s]),
  ]);
  assert.equal(truthGrid([...rows.slice(0, -1), 'F F F T F F']), undefined);
  assert.equal(truthGrid(rows.slice(0, -1)), undefined);
  const proof = truthGrid([
    'P Q P∧Q ¬(P∧Q) P Q ¬P ¬Q (¬P)∨(¬Q)',
    'TTTFTTFFF',
    'TFFTTFFTT',
    'FTFTFTTFT',
    'FFFTFFTTT',
  ]);
  assert.deepEqual(proof[0], ['$P$', '$Q$', '$P∧Q$', '$¬(P∧Q)$', '$¬P$', '$¬Q$', '$(¬P)∨(¬Q)$']);
  assert.deepEqual(proof[2], ['T', 'F', 'F', 'T', 'F', 'T', 'T']);
});

test('handout math inherits the same 12 pt base at all breakpoints', () => {
  const css = (name) =>
    readFileSync(new URL('../../apps/native/src/components/' + name, import.meta.url), 'utf8');
  const paper = css('word-lesson.css');
  const math = css('lesson-math.css');
  assert.match(paper, /\.wl-pages,\s*\.wl-preview\s*\{[^}]*font:\s*12pt\//);
  assert.match(math, /\.wl-inline \.katex,\s*\.wl-display \.katex\s*\{\s*font-size:\s*inherit;/);
  for (const rule of (paper + '\n' + math).matchAll(
    /([^{}]*\.wl-(?:display|inline|equation|step|readout)[^{}]*)\{([^{}]*)\}/g,
  )) {
    assert.doesNotMatch(rule[2], /font-size:\s*\d|font:[^;]*\b\d+(?:\.\d+)?(?:px|pt)\b/, rule[1]);
  }
});

test('teaching copy restores the larger Word gap once and skips the cover and exercises', () => {
  const base = {
    style: '',
    text: '正文',
    before: 0,
    after: 120,
    gap: false,
    equation: false,
    keep: false,
  };
  const plan = readingParagraphs([
    { ...base, text: 'Disclaimer' },
    { ...base, style: 'afb', before: 240 },
    { ...base, style: 'aff1', before: 160, keep: true },
    { ...base, before: 60 },
    { ...base, text: '例：' },
    { ...base, equation: true },
    { ...base, style: 'affa', before: 240 },
    { ...base, gap: true },
    { ...base, style: 'aff1' },
    { ...base, style: 'aff1' },
    undefined,
    { ...base, text: 'def f():' },
  ]);
  assert.deepEqual(
    plan.map((p) => p?.inset),
    [undefined, 0, 22, 8, 18, 0, 34.4, 0, 0, 0, undefined, 0],
  );
  assert.equal(plan[1].first, true);
  assert.equal(plan[6].first, false);
  assert.equal(plan[2].role, 'section');
  assert.equal(plan[4].role, 'example');
  assert.ok(plan[4].keep);
  assert.equal(plan[11].keep, false);
});

test('a shaded Word heading without keepNext moves with its examples', () => {
  const line = (text, style = '', bold = false) => ({
    text,
    style,
    bold,
    before: 0,
    after: 0,
    gap: !text,
    equation: false,
    keep: false,
  });
  const plan = readingParagraphs([
    line('Connectives', 'afb'),
    line('Disjunction (or)', 'aff1', true),
    line('Unless', '', true),
    line(''),
    line('Negation (not)', 'aff1', true),
    line('Not'),
    line('Won’t'),
    line('Doesn’t'),
  ]);
  assert.equal(plan[2].role, 'body');
  assert.equal(plan[4].role, 'section');
  const rows = plan.map(({ role, keep, inset }, i) => ({
    height: [60, 60, 250, 18, 40, 38, 38, 38][i],
    keep: keep || role === 'space',
    prose: role,
    page: false,
    lift: inset,
  }));
  // The title and first example would fit at the foot of page one.
  // The whole short section fits on the next sheet.
  assert.deepEqual([...practicePages(rows, 500).starts], [0, 3]);
  assert.deepEqual([...practicePages(rows, 600).starts], [0]);
  assert.deepEqual(
    readingParagraphs([
      line('Topic', 'afb'),
      line('Definition', 'aff1', true),
      line('Continuation', 'aff1', true),
      line('Text'),
      line('Ordinary shading', 'aff1'),
    ]).map((p) => p.role),
    ['topic', 'section', 'body', 'body', 'body'],
  );
});

test('short topics stay whole, long ones break before examples, and manual breaks win', () => {
  const unit = (height, prose, lift = 0) => ({
    height,
    prose,
    keep: prose !== 'body',
    page: false,
    lift,
  });
  const rows = [
    unit(300, 'body'),
    unit(65, 'topic', 30),
    unit(80, 'section'),
    unit(120, 'body'),
    unit(55, 'example', 20),
    unit(160, 'body'),
  ];
  const starts = (units) => [...practicePages(units, 500).starts];
  assert.deepEqual(starts(rows), [0, 1]);
  assert.ok(rows.every((r) => r.keep === (r.prose !== 'body')));
  rows[3].height = 245;
  assert.deepEqual(starts(rows), [0, 1, 4]);
  rows[3].page = true;
  assert.deepEqual(starts(rows), [0, 3]);
});

test('a spacer before an exercise cannot strand the preceding title by itself', () => {
  const rows = [50, 20, 120, 20, 120, 300].map((height, i) => ({
    height,
    lift: 0,
    page: false,
    keep: i === 0 || i === 1 || i === 3,
    prose: ['topic', 'space', 'body', 'space'][i],
    choice: i >= 4 ? 'a' : undefined,
    panel: i === 5 ? 'written' : undefined,
  }));
  const { starts } = practicePages(rows, 600);
  assert.deepEqual([...starts], [0, 3]);
});

test('handout questions have separate sheets and choice controls keep their natural height', () => {
  const unit = (height, choice, panel) => ({
    height,
    choice,
    panel,
    page: false,
    keep: false,
    lift: 0,
  });
  const units = [
    unit(110),
    unit(90, 'a'),
    unit(180, 'a', 'control'),
    unit(80, 'b'),
    unit(150, 'b', 'written'),
    unit(115),
    unit(80, 'c'),
    unit(150, 'c', 'written'),
  ];
  const { starts, heights } = practicePages(units, 856);
  assert.deepEqual([...starts], [0, 3, 5]);
  assert.deepEqual(heights, [110, 90, 180, 80, 775, 115, 80, 660]);
  assert.equal(units[4].height, 150);
  assert.equal(units[5].page, false);
});
test('a heading is part of a long question when deciding whether it fits on one page', () => {
  const rows = [40, 60, 260, 160].map((height, i) => ({
    height,
    lift: 0,
    page: false,
    keep: i < 2,
    prose: i === 0 ? 'topic' : undefined,
    choice: i > 0 ? 'a' : undefined,
    panel: i === 3 ? 'program' : undefined,
  }));
  assert.deepEqual([...practicePages(rows, 500).starts], [0, 3]);
  assert.equal(rows[0].choice, undefined);
});

test('the code editor shares space with its stem and closing line without splitting off a heading', () => {
  const units = [33, 407, 355, 38, 130, 355].map((height, i) => ({
    height,
    keep: i === 0,
    page: false,
    lift: 0,
    choice: ['a', 'a', 'a', undefined, 'b', 'b'][i],
    prose: i === 3 ? 'body' : undefined,
    panel: i === 2 || i === 5 ? 'program' : undefined,
  }));
  const { starts, heights } = practicePages(units, 860);
  assert.deepEqual([...starts], [0, 4]);
  assert.deepEqual(heights, [33, 407, 381, 38, 130, 729]);
  units[5].height = 570;
  assert.equal(practicePages(units, 860).heights[5], 729);
});

test('long reviews continue on their own sheet without pulling in the next exercise', () => {
  const units = [210, 540, 455, 82, 193].map((height, i) => ({
    height,
    choice: i < 3 ? '1' : '2',
    panel: [undefined, 'written', 'review'][i % 3],
    keep: false,
    page: false,
    lift: 0,
  }));
  const { starts, heights } = practicePages(units, 856);
  assert.deepEqual([...starts], [0, 2, 3]);
  assert.deepEqual(heights, [210, 645, 455, 82, 773]);
});

test('only a visible explanation or history occupies space below an answer', () => {
  const units = [537, 172, 124].map((height, i) => ({
    height,
    choice: 'one',
    panel: [undefined, 'written', 'review'][i],
    keep: false,
    page: false,
    lift: 0,
  }));
  const { starts, heights } = practicePages(units, 860);
  assert.deepEqual([...starts], [0]);
  assert.deepEqual(heights, [537, 198, 124]);
  units.pop();
  assert.deepEqual(practicePages(units, 860).heights, [537, 322]);
  units[0].lift = 20;
  assert.deepEqual(practicePages(units, 860).heights, [537, 342]);
});

test('a growing answer keeps its stem, allocates whole continuation sheets and shrinks back', () => {
  for (const [panel, reserve] of [
    ['program', 290],
    ['written', 180],
    ['control', 180],
  ]) {
    const rows = [200, 250, 80, 180].map((height, i) => ({
      height,
      keep: i === 0,
      page: false,
      lift: 0,
      choice: i < 2 ? 'a' : 'b',
      panel: i === 1 ? panel : i === 3 ? 'written' : undefined,
      reserve: i === 1 ? reserve : undefined,
    }));
    const plan = () => practicePages(rows, 856, 1076);
    const original = plan();
    assert.deepEqual(original.continuations, [0, 0]);
    for (const [height, expected] of [
      [656, 0],
      [657, 1],
      [1732, 1],
      [1733, 2],
      [8800, 8],
    ]) {
      rows[1].height = height;
      const { starts, heights, continuations } = plan();
      assert.deepEqual([...starts], [0, 2]);
      assert.deepEqual(continuations, [expected, 0]);
      assert.ok(heights[1] >= height);
      assert.ok(heights[0] + heights[1] <= 856 + expected * 1076);
      if (panel !== 'control') assert.ok(heights[0] + heights[1] >= 855 + expected * 1076);
      assert.equal(heights[3], original.heights[3]);
    }
    rows[1].height = 250;
    assert.deepEqual(plan(), original);
  }
});

test('a review shares available continuation space or moves intact, without pushing the stem', () => {
  const units = [856.1, 220, 1300, 120, 80].map((height, i) => ({
    height,
    keep: i === 1,
    page: i === 1,
    lift: 0,
    panel: i === 2 ? 'control' : i === 3 ? 'review' : undefined,
    choice: i && i < 4 ? 'q' : 'other',
    reserve: i === 2 ? 180 : undefined,
  }));
  const plan = () => practicePages(units, 856, 1076);
  assert.deepEqual(plan().continuations, [0, 1, 0]);
  assert.deepEqual([...plan().starts], [0, 1, 4]);
  units[3].height = 455;
  assert.deepEqual(plan().continuations, [0, 1, 0, 0]);
  assert.deepEqual([...plan().starts], [0, 1, 3, 4]);
  units[3].height = 1933;
  assert.deepEqual(plan().continuations, [0, 1, 2, 0]);
});

test('an oversized locked Python starter begins under its prompt and uses continuation pages', () => {
  const rows = [35, 1500, 38, 300].map((height, i) => ({
    height,
    panel: i % 2 ? 'program' : undefined,
    choice: i < 2 ? 'a' : 'b',
    lift: 0,
    keep: i % 2 === 0,
    page: false,
    reserve: i % 2 ? height : undefined,
  }));
  const { starts, continuations, heights } = practicePages(rows, 856, 1076);
  assert.deepEqual([...starts], [0, 2]);
  assert.deepEqual(continuations, [1, 0]);
  assert.ok(heights[1] >= 1500);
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
