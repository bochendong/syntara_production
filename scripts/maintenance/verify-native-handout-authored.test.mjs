import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { publicBook, readBook } = load('../../lib/teaching-activity.ts');
const { gradeFill } = load('../../lib/word-question.ts');
const { choiceRanges } = load('../../apps/native/src/data/choice-rows.ts');
const { createHandoutStore } = load('../../apps/native/src/data/handout-practice-store.ts');
const { gradeHandout, handoutProblems, lessonExercises, submitHandout } = load(
  '../../apps/native/src/data/handout-exam.ts',
);
const { emptyAnswerForProblem } = load('../../apps/native/src/data/local-problem-grading.ts');
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { wordSolutionContent, wordSolutionTable } = load(
  '../../apps/native/src/components/problem-bank/word-solution-data.ts',
);

const starterCode = 'def square(x):\n    ';
const solution = starterCode + 'return x*x';
const book = readBook(
  JSON.stringify({
    version: 1,
    items: [],
    fills: [
      {
        stem: 'write',
        after: 'end-write',
        kind: 'short_answer',
        fields: [{ id: '1', points: 3, answer: 'Even numbers are divisible by two.' }],
        points: 3,
      },
      {
        stem: 'judge',
        after: 'end-judge',
        kind: 'true_false',
        fields: [
          { id: '5', statement: '$1 \\in A$', points: 1, answer: 'True' },
          { id: '2', statement: '$4 \\in A$', points: 2, answer: 'False' },
        ],
        points: 3,
      },
      {
        stem: 'script',
        after: 'end-script',
        kind: 'code',
        starterCode,
        fields: [{ id: '1', points: 5, answer: solution }],
        points: 5,
      },
    ],
  }),
);

function read(activity, course = 'MAT102') {
  const rows = [
    ['write', 'Define even numbers.'],
    ['extra', 'Give an example.'],
    ['end-write'],
    ['judge', 'Let A = {1, 2}.'],
    ['end-judge'],
    ['script', 'Complete the function.'],
    ['end-script'],
  ].map(([id, text = '']) => ({
    id,
    text,
    style: '',
    list: false,
    table: false,
    picture: false,
    pictures: [],
  }));
  const nodes = rows.map(({ id }) => ({ localName: 'p', getAttributeNS: () => id }));
  const exercises = lessonExercises(rows, choiceRanges(nodes, activity.fills), course);
  assert.deepEqual(
    exercises.map((e) => e.keepPrompt),
    [true, true, true],
  );
  return handoutProblems(rows, exercises, course);
}

test('authored exercises reuse written, truth and code answers after Word range validation', () => {
  const { problems } = read(book);
  const [write, judge, script] = problems;
  assert.deepEqual(
    problems.map((p) => [p.title, emptyAnswerForProblem(p).kind]),
    [
      ['简答题', 'text'],
      ['判断题', 'blanks'],
      ['代码题', 'code'],
    ],
  );
  assert.equal(write.publicContent.stem, 'Define even numbers.\nGive an example.');
  assert.equal(wordSolutionContent(write, 'zh-CN').answer, book.fills[0].fields[0].answer);
  assert.equal(judge.publicContent.stem, 'Let A = {1, 2}.');
  assert.equal(judge.publicContent.handoutPrintedPrompt, true);
  const fields = wordFieldsFor(judge.publicContent);
  assert.equal(fields.inline.question, '');
  assert.deepEqual(
    fields.inline.choiceStatements,
    book.fills[1].fields.map((f) => f.statement),
  );
  assert.deepEqual(
    fields.inline.blanks.map((b) => b.id),
    ['5', '2'],
  );
  assert.deepEqual(Object.values(wordSolutionTable(judge, fields).cells), ['True', 'False']);
  assert.equal(script.publicContent.stem, 'Complete the function.');
  assert.equal(script.publicContent.starterCode, starterCode);
  assert.deepEqual(wordSolutionContent(script, 'zh-CN'), {
    code: solution,
    answer: '',
    explanation: '',
  });
});

test('blank truth drafts keep their row controls without local or remote grading', async () => {
  for (const statement of ['', ' \t ']) {
    const draft = structuredClone(book);
    draft.fills[1].fields[1].statement = statement;
    const { problems, questions } = read(draft);
    const judge = problems[1];
    assert.deepEqual(wordFieldsFor(judge.publicContent).inline.choiceStatements, [
      draft.fills[1].fields[0].statement,
      '判断项 2',
    ]);
    assert.equal(judge.grading.blanks, undefined);
    const q = questions.get(judge.id);
    assert.equal(q.fields[1].statement, statement);
    const result = await gradeHandout(
      q,
      { kind: 'blanks', blanks: { 2: 'False', 5: 'True' } },
      () => assert.fail('draft placeholders must never be graded'),
      judge,
    );
    assert.equal(result.score, null);
    assert.equal(result.status, 'pending');
    assert.equal(result.autoGraded, false);
    assert.equal(result.cells, undefined);
  }
});

test('a student sees the statements and starter, but no key, in any course', async () => {
  const { problems, questions } = read(readBook(JSON.stringify(publicBook(book))), 'CSC108');
  const [write, judge, script] = problems;
  assert.equal(script.publicContent.starterCode, starterCode);
  assert.deepEqual(
    wordFieldsFor(judge.publicContent).inline.choiceStatements,
    book.fills[1].fields.map((f) => f.statement),
  );
  assert.doesNotMatch(
    JSON.stringify(problems),
    /return x|divisible by two|acceptedAnswers|solutionCode/,
  );
  for (const [problem, answer] of [
    [write, { kind: 'text', text: 'My attempt' }],
    [script, { kind: 'code', code: solution }],
  ]) {
    const grade = await gradeHandout(
      questions.get(problem.id),
      answer,
      () => assert.fail('manual answers should not be compared as blanks'),
      problem,
    );
    assert.equal(grade.status, 'pending');
    assert.equal(grade.autoGraded, false);
    assert.equal(grade.score, null);
  }
  const result = await gradeHandout(
    questions.get(judge.id),
    { kind: 'blanks', blanks: { 2: 'True', 5: 'True' } },
    async (_, selected) => gradeFill(book.fills[1], selected),
    judge,
  );
  assert.equal(result.score, 1 / 3);
  assert.deepEqual(result.cells, [
    { key: '5', correct: true },
    { key: '2', correct: false },
  ]);
});

test('typed drafts and pending submissions persist without importing old choice values', async (t) => {
  const { problems, questions } = read(book);
  const values = new Map([['word-choice:lesson:write', JSON.stringify({ selected: ['A'] })]]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  });
  const open = () => createHandoutStore('lesson', problems, questions);
  const store = open();
  assert.equal(store.readDraft(problems[0].id), undefined);
  for (const [problem, answer] of [
    [problems[0], { kind: 'text', text: 'A long response.\n'.repeat(180) }],
    [problems[2], { kind: 'code', code: starterCode + 'return x**2' }],
  ]) {
    const { id } = problem;
    store.writeDraft(id, answer);
    assert.deepEqual(open().readDraft(id), answer);
    const grade = (id, answer) => gradeHandout(questions.get(id), answer, assert.fail, problem);
    const { attempt } = await submitHandout({ store, grade }, id, answer);
    assert.equal(attempt.status, 'pending');
    assert.deepEqual(open().readDraft(id), answer);
    assert.equal(open().attempts(id).length, 1);
  }
});

test('an inferred Python body placeholder is not a submission', () => {
  const { untouchedHandoutCode } = load('../../apps/native/src/data/code-slot-submission.ts');
  const { codeSlotTemplateFor, defaultCodeAnswerFor } = load(
    '../../lib/problem-bank/code-slots.ts',
  );
  const c = {
    starterCode:
      'def count_distinct(values: list[int]) -> int:\n    """Count distinct elements."""\n    ',
  };
  const t = codeSlotTemplateFor(c);
  assert.equal(t.derived, true);
  assert.equal(untouchedHandoutCode(t, defaultCodeAnswerFor(c), c.starterCode), true);
  assert.equal(
    untouchedHandoutCode(t, c.starterCode + 'return len(set(values))', c.starterCode),
    false,
  );
});

test('per-question sizes survive save and student projection without exposing answer keys', () => {
  const sizes = ['small', 'medium', 'large'];
  const copy = readBook(
    JSON.stringify({
      ...book,
      fills: book.fills.map((q, i) => ({ ...q, answerSize: sizes[i] })),
      choices: [
        {
          stem: 'choice',
          options: ['a', 'b'],
          answers: ['a'],
          points: 1,
          multiple: false,
          answerSize: 'auto',
        },
      ],
    }),
  );
  const student = readBook(JSON.stringify(publicBook(copy)));
  assert.equal(student.choices[0].answerSize, 'auto');
  assert.equal(student.choices[0].answers, undefined);
  for (const view of [copy, student]) {
    assert.deepEqual(
      read(view).problems.map((q) => q.publicContent.handoutAnswerSize),
      sizes,
    );
  }
  assert.equal(student.fills[0].fields[0].answer, undefined);
  assert.equal(read(book).problems[0].publicContent.handoutAnswerSize, 'auto');
  copy.fills[0].answerSize = 'full';
  assert.throws(() => readBook(JSON.stringify(copy)));
});
