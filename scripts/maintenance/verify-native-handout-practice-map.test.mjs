import test from 'node:test';
import assert from 'node:assert/strict';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { parsePracticeMap } = load('../../apps/native/src/data/handout-practice-map.ts');
const { speedUpCourse, lessonExercises, handoutProblems, gradeHandout } = load(
  '../../apps/native/src/data/handout-exam.ts',
);
const anchors = Array.from({ length: 10 }, (_, i) => i.toString().padStart(8, '0'));
const rows = anchors.map((id, index) => ({
  id,
  text: 'row ' + index,
  style: '',
  list: false,
  table: false,
  picture: false,
  pictures: [],
}));
const choice = {
  start: 0,
  end: 3,
  label: '多选题',
  options: [1, 2],
  answer: [4, 5],
  answerText: 'A、B',
  analysis: 'Both.',
};
const code = {
  start: 5,
  end: 6,
  label: '代码题',
  code: 'def f(x):\n    ',
  answerText: 'def f(x):\n    return x',
};
const grid = {
  start: 6,
  end: 7,
  label: '表格题',
  grid: { template: '| Code | Result |\n| --- | --- |\n| x | {{1}} |', values: ['3'] },
};
function map(exercises = [choice, code, grid]) {
  return { version: 1, course: 'CSC108', anchors, exercises };
}

test('Recognize the five course names and preserve unmarked imports', () => {
  for (const [s, c] of [
    ['MAT 102', 'MAT102'],
    ['UTSG-MAT135', 'MAT135'],
    ['UTM MAT 136', 'MAT136'],
    ['CSC_108', 'CSC108'],
    ['PHL-245', 'PHL245'],
  ]) {
    assert.equal(speedUpCourse(s), c);
  }
  assert.equal(speedUpCourse('MAT1020'), undefined);
  assert.equal(speedUpCourse('CSC110'), undefined);
  assert.equal(
    lessonExercises([{ ...rows[0], text: 'Example:' }, rows[1]], [], 'MAT135').length,
    0,
  );
});

test('Reject stale IDs, overlap, invalid options and out-of-bounds answer spans', () => {
  assert.deepEqual(parsePracticeMap(map(), anchors), map());
  assert.equal(parsePracticeMap(map(), anchors.slice().reverse()), undefined);
  for (const ranges of [
    [choice, { ...code, start: 4 }],
    [{ ...choice, answer: [3, 11] }],
    [{ ...choice, answer: [2, 3] }],
    [{ ...choice, options: [1, 1] }],
    [{ ...choice, code: 'bad' }],
    [{ ...grid, grid: { ...grid.grid, values: ['3', '4'] } }],
  ])
    assert.equal(parsePracticeMap(map(ranges), anchors), undefined);
});

test('Mapped rows share bank formats without leaking keys into prompts or submitting to the remote grader', () => {
  const range = lessonExercises(rows, [], 'CSC108', map().exercises);
  const { problems, questions } = handoutProblems(rows, range, 'CSC108');
  assert.equal(questions.size, 0);
  const [c, program, table] = problems;
  assert.equal(c.publicContent.selectionMode, 'multiple');
  assert.deepEqual(c.grading.correctOptionIds, ['A', 'B']);
  assert.equal(c.grading.analysis, 'Both.');
  assert.doesNotMatch(JSON.stringify(c.publicContent), /Both|row 4/);
  assert.equal(program.type, 'code');
  assert.equal(program.publicContent.starterCode, code.code);
  assert.equal(program.grading.referenceAnswer, code.answerText);
  assert.equal(table.type, 'fill_blank');
  assert.equal(table.publicContent.stemTemplate, grid.grid.template);
  assert.deepEqual(table.grading.blanks, [{ id: '1', acceptedAnswers: ['3'] }]);
});

test('mapped single choices with explicit keys check locally without calling the remote grader', async () => {
  const single = { ...choice, label: '选择题', answerText: 'A' };
  const range = lessonExercises(rows, [], 'CSC108', [single]);
  const { problems, questions } = handoutProblems(rows, range, 'CSC108');
  const problem = problems[0];
  const check = (id) =>
    gradeHandout(
      questions.get(problem.id),
      { kind: 'choice', selectedOptionIds: [id] },
      () => assert.fail('unexpected remote grade'),
      problem,
    );
  assert.equal((await check('A')).status, 'passed');
  assert.equal((await check('B')).status, 'failed');
  problem.grading = { handoutChoice: 'A' };
  assert.equal((await check('A')).status, 'pending');
});

test('School-authored anchors take priority over local question maps', () => {
  const q = { stem: anchors[0], options: anchors.slice(1, 3), points: 1, multiple: false };
  const items = lessonExercises(
    rows,
    [{ start: 0, end: 3, optionStarts: [1, 2], q }],
    'CSC108',
    map().exercises,
  );
  assert.equal(items.length, 3);
  assert.equal(items[0].q, q);
  assert.equal(items[0].answerText, undefined);
});
