import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import katex from 'katex';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const handout = (name) => load('../../apps/native/src/components/handout/' + name + '.ts');
const { phlInstruction } = handout('phl-instructions');
const { phlNotation } = handout('phl-notation');
const { formatHandoutNotation } = handout('handout-notation');
const { handoutProblems, lessonExercises } = load('../../apps/native/src/data/handout-exam.ts');
const { styledPromptRuns, wordPromptBlocks } = load(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);

const id = '1ACBBE96';
const instruction = '在三元素论域上分别给出反例，令各论证的前提真而结论假。';
const first = '∀x∃y F(xy)，~∃x F(xx) ∴ ∀x∀y(F(xy)→F(yx))';
const second = '∀x∃y∀z(R(zy)↔Gz∧R(zx)) ∴ ∃x∀y(R(yx)↔Gy)';
const original = instruction + '\n1. ' + first + '\n2. ' + second;

function formulas(source) {
  const result = [];
  for (const run of styledPromptRuns(source)) {
    if (run.type !== 'math') {
      assert.doesNotMatch(run.value, /[∀∃∧∨→↔∴~∼$]/);
      continue;
    }
    katex.renderToString(run.value, { throwOnError: true, strict: 'ignore' });
    result.push(run.value);
  }
  return result;
}

test('PHL245 lecture 11 keeps both arguments and their separate answers in print and practice', () => {
  const source = [{ id, text: original, pictures: [] }];
  const parts = [first, second].map((stem, i) => ({
    label: String(i + 1),
    type: 'short_answer',
    stem,
    referenceAnswer: i ? '$D=G=\\{0,1,2\\}$' : '$D=\\{0,1,2\\}$',
  }));
  const exercises = [
    {
      start: 0,
      end: 1,
      label: '反例题',
      mapped: true,
      multipart: { stem: instruction, parts },
    },
  ];
  const before = handoutProblems(source, exercises, 'PHL245').problems[0];
  const printed = [];
  const row = {
    querySelector: () => null,
    style: {},
    replaceChildren: (body) => printed.push(...body.nodes),
  };
  const previous = globalThis.document;
  globalThis.document = {
    createDocumentFragment: () => ({
      nodes: [],
      append(...nodes) {
        for (const node of nodes) this.nodes.push(...(node.nodes ?? [node]));
      },
    }),
    createElement: () => ({
      setAttribute(name, value) {
        this[name] = value;
      },
    }),
  };
  try {
    formatHandoutNotation('PHL245', source, exercises, [row]);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
  const problem = handoutProblems(source, exercises, 'PHL245').problems[0];
  assert.equal(problem.id, 'word-handout:' + id);
  assert.deepEqual(problem.grading, before.grading);
  const { stem, parts: displayed } = problem.publicContent;
  assert.match(stem, /exactly three elements/);
  assert.doesNotMatch(stem, /[\u3400-\u9fff]/);
  assert.ok(printed[0].textContent.startsWith(stem + '\n1. '));
  const entries = displayed.flatMap((part) => formulas(part.content.stem));
  assert.deepEqual(entries, [
    '∀x\\,∃y\\,F(xy),',
    '{\\sim}∃x\\,F(xx)',
    '\\therefore\\;∀x\\,∀y\\,(F(xy)→F(yx))',
    '∀x\\,∃y\\,∀z\\,(R(zy)↔Gz∧R(zx))',
    '\\therefore\\;∃x\\,∀y\\,(R(yx)↔Gy)',
  ]);
  assert.deepEqual(
    printed.flatMap((n) => n['aria-label'] || []),
    entries,
  );
  assert.ok(printed.some((n) => n.innerHTML?.includes('∼')));
});

test('only the original direction is translated, even with a revised argument', () => {
  const edited = original.replace('三元素', '四元素');
  assert.equal(phlInstruction(id, edited), edited);
  assert.equal(phlInstruction('OTHER', original), original);
  const revision = instruction + '\r\n1. ∀x Gx';
  assert.ok(phlInstruction(id, revision).endsWith('\r\n1. ∀x Gx'));
  for (const value of [
    '`P→Q`',
    '$∀x\\,Fx$',
    '~~~python\nreturn "P→Q"\n~~~',
    'Word {{1}}',
    'Use EI and EG.',
  ])
    assert.equal(phlNotation(value), value);
  for (const course of ['PHL245', 'CSC108']) {
    const rows = [{ id, text: original }];
    formatHandoutNotation(course, rows, [{ start: 0, end: 1, q: {} }], []);
    assert.equal(rows[0].text, original);
  }
});

test('PHL245 tables and invalid examples preserve every field, tilde and parenthesis', () => {
  const table = '| P | ~(P→Q) | Q↔P |\n| --- | --- | --- |\n| T | {{1}} | {{2}} |';
  const [block] = wordPromptBlocks(phlNotation(table));
  assert.deepEqual(block.rows[0], ['P', '${\\sim}(P→Q)$', '$Q↔P$']);
  assert.deepEqual(block.rows[1], ['T', '{{1}}', '{{2}}']);
  const invalid = '((P→~(Q→Z))→R))';
  assert.deepEqual(formulas(phlNotation(invalid)), ['((P→{\\sim}(Q→Z))→R))']);
  assert.deepEqual(formulas(phlNotation('~~(P→Q)，P ∴ Q')), [
    '{\\sim}{\\sim}(P→Q),',
    'P',
    '\\therefore\\;Q',
  ]);
  assert.deepEqual(formulas(phlNotation('取 D={0,1}，F=G={0}。')), ['D=\\{0,1\\}', 'F=G=\\{0\\}']);
  assert.equal(phlNotation(phlNotation(first)), phlNotation(first));
});

test('quantifier choices are recognized before typesetting and keep their grading IDs', () => {
  const rows = [
    { id: '4A0451D7', text: 'Is this sentence ambiguous?', pictures: [] },
    {
      id: '36A58CF3',
      text: 'Gx的x，它到底是属于里面的universal 还是外面的existential',
      pictures: [],
    },
  ];
  const [exercise] = lessonExercises(rows, [], 'PHL245', [
    {
      start: 0,
      end: 2,
      label: '辨析题',
      answerText: 'Gx 中的 x 由最近的 ∀x 约束。',
    },
  ]);
  const originalKey = exercise.answerText;
  formatHandoutNotation(
    'PHL245',
    rows,
    [exercise],
    rows.map(() => ({ querySelector: () => true })),
  );
  const [problem] = handoutProblems(rows, [exercise], 'PHL245').problems;
  assert.equal(exercise.answerText, originalKey);
  assert.deepEqual(problem.grading.correctOptionIds, ['A']);
  assert.deepEqual(
    problem.publicContent.options.flatMap((o) => formulas(o.label)),
    ['∀x', '∃x'],
  );
  assert.ok(formulas(problem.grading.analysis).includes('∀x'));
});
