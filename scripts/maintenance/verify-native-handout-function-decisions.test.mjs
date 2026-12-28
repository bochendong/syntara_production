import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { repairFunctionDecision } = load('../../apps/native/src/data/handout-function-decisions.ts');
const { handoutProblems, gradeHandout } = load('../../apps/native/src/data/handout-exam.ts');
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');

function exercise(id, lines, answerLines = [], extra = {}) {
  const rows = ['before', ...lines, ...answerLines].map((line, index) => ({
    id: index === 1 ? id : typeof line === 'string' ? String(index) : line.id,
    picture: typeof line !== 'string',
    pictures: typeof line === 'string' ? [] : ['figure-' + index],
    text: typeof line === 'string' ? line : '',
  }));
  const end = lines.length + 1;
  const entry = { start: 1, end, mapped: true, label: '简答题', ...extra };
  if (answerLines.length) entry.answer = [end, rows.length];
  repairFunctionDecision(rows, entry);
  const [problem] = handoutProblems(rows, [entry], 'MAT102').problems;
  return { entry, problem, inline: wordFieldsFor(problem.publicContent)?.inline };
}

test('MAT102 functions keep six independent decisions alongside the original statements', async () => {
  const title = 'Indicate whether each of the following defines a function:';
  const items = [
    '(a) If S is the set of students in MAT102, define f₁ : S → N which maps each person to their student number.',
    '(b) Define f₂ : Q → Z by f₂(a/b) = a.',
    '(c) Define f₃ : N → N by taking n ∈ N to the nearest prime to n.',
    '(d) Let B be the set of all books, and define f₄ : B → R by taking b ∈ B to its word count.',
    '(e) Define f₅ : R → N by f₅(n) = n!.',
    '(f) Define f₆ : N → R by f₆(n) = n!.',
  ];
  const original = [title, ...items];
  const { problem, inline, entry } = exercise('7812B076', original, [{ id: '04FCDDBE' }]);
  assert.deepEqual(inline.choiceStatements, items);
  assert.deepEqual(inline.statementOptions, ['Yes', 'No']);
  assert.equal(inline.question, '');
  assert.equal(problem.publicContent.stem, title);
  assert.deepEqual(entry.omitRows, [2, 3, 4, 5, 6, 7]);
  assert.match(problem.grading.analysis, /素数/);
  const blanks = { 1: 'Yes', 2: 'No', 3: 'No', 4: 'Yes', 5: 'No', 6: 'Yes' };
  const result = await gradeHandout(undefined, { kind: 'blanks', blanks }, undefined, problem);
  assert.equal(result.score, 1);
  assert.equal(exercise('7812B076', original.slice(0, -1), [{ id: '04FCDDBE' }]).inline, undefined);
});

test('diagram exercises keep graph and explanation separate, with independent property choices', () => {
  const { inline, problem } = exercise(
    '1EB403DE',
    [
      'Question:',
      'Is this function injective? Is this function surjective?',
      { id: '40573A5B' },
      'A B',
    ],
    [],
    { answerText: '既非单射，也非满射。', analysis: 'δ 和 ε 都没有原像。' },
  );
  assert.deepEqual(inline.choiceStatements, ['Injective', 'Surjective']);
  assert.equal(problem.publicContent.assets.images[0].role, 'question');
  assert.equal(problem.grading.analysis, 'δ 和 ε 都没有原像。');
  assert.deepEqual(
    problem.grading.blanks.map((b) => b.acceptedAnswers[0]),
    ['No', 'No'],
  );
  const inverse = exercise(
    '74149551',
    ['Consider a function', '', { id: '2D9794B4' }, '', 'Does this function have inverse?'],
    [{ id: '52752E3B' }, 'Functions cannot assign two images to an element in the domain.'],
  );
  assert.deepEqual(
    inverse.problem.publicContent.assets.images.map(({ role }) => role),
    ['question', 'explanation'],
  );
  assert.deepEqual(inverse.problem.grading.correctOptionIds, ['B']);
  assert.match(inverse.problem.grading.analysis, /cannot assign/);
});

test('preserve explanations, counterexamples and existing activities as authored', () => {
  const lines = [
    'Example',
    '',
    'If the composition $g o f$ is injective, must also $g$ be injective?',
  ];
  const answers = ['不一定，下图就是一个例子'];
  assert.deepEqual(exercise('6A19F115', lines, answers).entry.inlineChoices.answers, ['B']);
  for (const extra of [
    { mapped: false },
    { options: [2, 3] },
    { grid: { template: '{{1}}', values: ['x'] } },
    { code: '' },
  ])
    assert.equal(exercise('6A19F115', lines, answers, extra).entry.inlineChoices, undefined);
  assert.equal(
    exercise('2DB182F6', ['Is this function injective? Explain'], answers).problem.type,
    'short_answer',
  );
});

test('classification and composition preserve the order and identity of each item', () => {
  const graph = exercise(
    '59C32BA0',
    [
      'Examples: $g$, $h$ and $r$',
      '他们分别是injective，surjective 还是 bijective？',
      '',
      { id: '16309BBD' },
    ],
    [
      'The function g is injective',
      'g is not surjective',
      'The function h is surjective,',
      'but it is not one-to-one',
      'The function r is both an injection and a surjection.',
    ],
  );
  assert.deepEqual(graph.inline.choiceStatements, ['$g$', '$h$', '$r$']);
  assert.deepEqual(graph.entry.grid.values, ['仅单射', '仅满射', '双射']);
  assert.match(graph.problem.grading.analysis, /both an injection/);
  const title = '假设$f : A → B$ and $g : B → C$ be two functions.';
  const items = ['我能写$g o f$吗？', '我能写$f o g$吗？'];
  const key = { answerText: 'g∘f 有定义，方向为 A → C。仅凭题设不能保证 f∘g 有定义。' };
  const composition = exercise('709F6C59', [title, '', items[0], '', items[1]], [], key);
  assert.deepEqual(composition.inline.choiceStatements, items);
  assert.equal(composition.problem.publicContent.stem, title);
  assert.deepEqual(composition.entry.grid.values, ['能', '不一定']);
  assert.equal(exercise('709F6C59', [title, items[1], items[0]], [], key).inline, undefined);
});
