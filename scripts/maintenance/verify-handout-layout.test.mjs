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
