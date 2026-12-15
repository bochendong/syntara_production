import test from 'node:test';
import assert from 'node:assert/strict';
import { createJiti } from 'jiti';
const j = createJiti(import.meta.url);
const { compileManuscript, checkManuscript, rebuildInstructions } = await j.import(
  '../../lib/paper-rebuild.ts',
);
const { paperRequest } = await j.import('../../lib/paper-plan.ts');
const { parseHandoutModel, requestHandoutModel } = await j.import(
  '../../lib/server/handout-model.ts',
);
const source = {
  task: 'rebuild',
  language: 'zh',
  paragraphs: ['Derivative at a point', 'Definition'],
};
const prose = { kind: 'prose', title: '', lines: ['让时间间隔逐渐缩短。'], answer: [] };
const question = { kind: 'question', title: '距离', lines: ['速度是多少？'], answer: ['教师答案'] };
const draft = {
  title: '从录像到速度',
  focus: '一帧够吗？',
  units: [
    prose,
    { kind: 'definition', title: '速度', lines: ['$s\u0027(t)=v(t)$'], answer: [] },
    question,
    { ...question, title: '第二问', lines: ['能外推多久？'] },
  ],
};
test('rebuild has its own model schema and cannot be mistaken for a faithful edit', async () => {
  const proposal = paperRequest.parse(source);
  let params;
  await requestHandoutModel(
    {
      responses: {
        create: (b) => {
          params = b;
        },
      },
    },
    { proposal },
    new AbortController().signal,
  );
  assert.equal(params.instructions, rebuildInstructions);
  assert.deepEqual(JSON.parse(params.input), source);
  assert.equal(params.text.format.strict, true);
  assert.ok(params.text.format.schema.properties.units);
  assert.deepEqual(parseHandoutModel({ proposal }, JSON.stringify(draft)), draft);
  for (const payload of [
    { paragraphs: [] },
    { paragraphs: Array(7).fill('x'.repeat(8000)) },
    { language: 'any' },
    { publish: true },
  ]) {
    assert.throws(() => paperRequest.parse({ ...source, ...payload }));
  }
});
test('new examples and ordering compile without any private answer text in the public lesson', () => {
  const { rows, plan, answers } = compileManuscript(draft);
  assert.equal(rows[2].displayMath, true);
  assert.equal(plan.blocks[0].kind, 'definition');
  assert.deepEqual(
    answers.map((x) => x.at),
    [4, 5],
  );
  assert.ok(!JSON.stringify({ rows, plan }).includes('教师答案'));
  assert.equal(answers[0].answer, '教师答案');
});
test('incomplete exercises, unexpected keys, invalid math, or dangling headings fail closed', () => {
  for (const extra of [
    { ...question, answer: [] },
    { ...prose, answer: ['leak'] },
    { ...prose, lines: ['$broken'] },
    { ...prose, lines: ['a\nb'] },
    { ...prose, kind: 'section', title: 'missing', lines: [] },
    { ...question, access: 'self' },
  ]) {
    assert.throws(() => checkManuscript({ ...draft, units: [...draft.units, extra] }));
  }
});
