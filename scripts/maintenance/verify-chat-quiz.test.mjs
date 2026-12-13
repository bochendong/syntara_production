import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
const { parseQuiz, quizQuestionText } = await jiti.import(
  '../../apps/native/src/components/chat-rich/chat-quiz.ts',
);
const { splitSegments, citedEvidence } = await jiti.import(
  '../../apps/native/src/components/chat-rich/chat-segments.ts',
);
const { nativeChatRequestSchema } = await jiti.import('../../features/native-ai/server/schema.ts');
const { buildNativeChatSystemPrompt } = await jiti.import(
  '../../features/native-ai/server/prompt.ts',
);
const question = {
  code: 'x = 1\nprint(x + 1)',
  language: 'python',
  question: '输出什么？',
  options: [
    { text: '`1`', why: '这是 x 的值。' },
    { text: '`2`', why: '1 加 1 等于 2。' },
  ],
  answer: 'B',
  hint: '留意加号。',
};
const json = JSON.stringify({ questions: [question] });

test('partial quiz payloads are never printed as code or scanned for citations', () => {
  const block = '```quiz\n' + json;
  for (const text of [block.slice(0, -10), block + '\n```']) {
    assert.equal(splitSegments(text)[0].kind, 'quiz');
  }
  const parts = splitSegments('复习\n' + block + '\n```\n完毕');
  assert.deepEqual(
    parts.map((s) => s.kind),
    ['markdown', 'quiz', 'markdown'],
  );
  assert.deepEqual(parseQuiz(parts[1].body), [question]);
  assert.equal(splitSegments('````text\n' + block + '\n```\n````')[0].kind, 'code');
  assert.deepEqual(
    citedEvidence(block.replace('加号', '[^1]') + '\n```', [{ sourceType: 'notebook' }]),
    [],
  );
});

test('reject invalid or ambiguous answer keys, missing feedback, excessive and partial data', () => {
  for (const changes of [
    { options: [question.options[0]] },
    { answer: 'C' },
    { answer: 1 },
    { answer: '' },
    { hint: 42 },
    { code: {} },
    { options: [question.options[0], { text: '1', why: '重复' }] },
    { options: [question.options[1], { text: '0' }] },
  ])
    assert.equal(parseQuiz(JSON.stringify({ questions: [{ ...question, ...changes }] })), null);
  for (const bad of [
    json.slice(1),
    '{"questions":[]}',
    JSON.stringify({ questions: Array(11).fill(question) }),
    ' '.repeat(48001) + json,
  ])
    assert.equal(parseQuiz(bad), null);
});

test('sharing includes the unmodified code but no hint, solution or reasoning', () => {
  assert.equal(quizQuestionText(question), 'x = 1\nprint(x + 1)\n\n输出什么？\n\nA. `1`\nB. `2`');
});

test('only capable clients asking for a new quiz opt in, separate from real bank practice and coaching', () => {
  function prompt(text, options = {}) {
    return buildNativeChatSystemPrompt(
      nativeChatRequestSchema.parse({
        requestId: 'fixture',
        scope: 'course',
        surface: 'desktop',
        supportsInlineQuiz: true,
        supportsSelectionSort: true,
        course: { name: 'CSC 108' },
        messages: [{ role: 'user', text }],
        context: {},
        ...options,
      }),
    );
  }
  for (const text of [
    '给我开一个小测',
    '帮我出几道可以交互式的csc108测验题',
    'Quiz me on selection sort',
    '出两道选择排序的题',
  ]) {
    const guide = prompt(text);
    assert.match(guide, /```quiz/);
    assert.ok(parseQuiz(guide.split('```quiz\n')[1].split('\n```')[0]));
    assert.doesNotMatch(guide, /```selection-sort/);
  }
  assert.match(prompt('quiz me', { surface: 'phone', scope: 'general' }), /```quiz/);
  assert.match(
    prompt('选题库里的小测题', { context: { problems: [{ id: 'p', title: '练习', tags: [] }] } }),
    /select_practice/,
  );
  for (const text of ['从题库选两道小测题', '出几道填空题', '讲讲选择排序', '为什么第二题选 A'])
    assert.doesNotMatch(prompt(text), /```quiz/);
  for (const options of [
    { supportsInlineQuiz: undefined },
    { context: { problemCoach: { move: 'hint', problem: '题目', problemId: 'p', title: 'Q1' } } },
  ])
    assert.doesNotMatch(prompt('给我出个小测', options), /```quiz/);
});
