import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { repairPhlDecision } = load('../../apps/native/src/data/handout-phl-decisions.ts');
const { lessonExercises, handoutProblems, gradeHandout } = load(
  '../../apps/native/src/data/handout-exam.ts',
);

function fixture(id, lines, answerText) {
  const rows = ['', ...lines].map((text, i) => ({
    id: i === 1 ? id : String(i),
    text,
    pictures: [],
  }));
  return {
    rows,
    exercise: {
      start: 1,
      end: rows.length,
      mapped: true,
      label: '辨析题',
      answerText,
      analysis: '原讲义解析',
    },
  };
}

test('PHL decisions keep the printed question, choice meaning, original key and explanation', async () => {
  const examples = [
    fixture(
      '60817C90',
      ['Example: is this wrong?', '$∃x∈U,P(x)$ premise', '$p(s)$ 1 EI'],
      '不成立。s 已经指代星期日。',
    ),
    fixture(
      '3076DE3C',
      ['Roy is Zoe’s only friend', '这句话能不能表明：', 'Roy是Zoe的friend呢？'],
      '能。F(ab)∧∀x(F(xb)→x=a)。',
    ),
    fixture(
      '4A0451D7',
      ['Is this sentence ambiguous?', 'Gx的x，它到底是属于里面的universal 还是外面的existential'],
      'Gx 中的 x 由最近的 ∀x 约束。',
    ),
  ];
  for (const [i, { rows, exercise }] of examples.entries()) {
    const decisions = lessonExercises(rows, [], 'PHL245', [exercise]);
    const [problem] = handoutProblems(rows, decisions, 'PHL245').problems;
    assert.equal(problem.publicContent.handoutConverted, true);
    assert.equal(lessonExercises(rows, [], 'MAT102', [exercise])[0].inlineChoices, undefined);
    assert.equal(problem.id, 'word-handout:' + rows[1].id);
    assert.equal(
      problem.publicContent.stem,
      rows
        .slice(1)
        .map((row) => row.text)
        .join('\n'),
    );
    assert.equal(problem.publicContent.selectionMode, 'single');
    assert.equal(problem.grading.analysis, exercise.answerText + '\n原讲义解析');
    for (const { id, label } of problem.publicContent.options) {
      const result = await gradeHandout(
        undefined,
        { kind: 'choice', selectedOptionIds: [id] },
        () => assert.fail('local decisions should not call the server'),
        problem,
      );
      assert.equal(result.score, Number(label === ['推导错误', '能', '内层 ∀x'][i]));
    }
  }
});

test('the AV question keeps the matching Word diagram and offers two choices', () => {
  const { rows, exercise } = fixture(
    '74E92A81',
    ['检查下面用 AV 写出的中间式，能否得到图中的最终目标？', ''],
    'AV 只能重命名约束变量。由 ∀x Fx 可以得到 ∀y Fy，但不能据此推出 ∀y Gy。',
  );
  repairPhlDecision(rows, exercise);
  assert.equal(exercise.inlineChoices, undefined);
  Object.assign(rows[2], { id: '2CEEE86E', picture: true, pictures: ['diagram'] });
  repairPhlDecision(rows, exercise);
  const [problem] = handoutProblems(rows, [exercise], 'PHL245').problems;
  assert.equal(problem.publicContent.assets.images[0].src, 'diagram');
  assert.deepEqual(problem.grading.correctOptionIds, ['B']);
  assert.equal(problem.publicContent.options[1].label, '不能');
});

test('revised prompts, proof requests and existing activities keep their authored controls', () => {
  const { rows, exercise } = fixture(
    '7836D2BC',
    ['Cat and dog are Cute', '这对吗'],
    '应写成 ∀x((Dx∨Cx)→Fx)。',
  );
  for (const extra of [
    { mapped: false },
    { answerText: '正确。' },
    { code: '' },
    { grid: {} },
    { q: {} },
    { options: [1, 2] },
    { inlineChoices: {} },
  ]) {
    const original = { ...exercise, ...extra };
    repairPhlDecision(rows, original);
    assert.deepEqual(original, { ...exercise, ...extra });
  }
  rows[1].text += ' 请解释理由。';
  repairPhlDecision(rows, exercise);
  assert.equal(exercise.inlineChoices, undefined);
  rows[1].text = 'Cat and dog are Cute';
  rows[2].text = '写出正确的表达式。';
  repairPhlDecision(rows, exercise);
  assert.equal(exercise.inlineChoices, undefined);
});
