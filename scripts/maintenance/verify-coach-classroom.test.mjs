import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
const { coachAllowsClassroom } = await jiti.import('../../lib/problem-bank/problem-coach.ts');
const { buildNativeChatSystemPrompt, nativeChatMaterials } = await jiti.import(
  '../../features/native-ai/server/prompt.ts',
);

const { shouldSuggestClassroom } = await jiti.import(
  '../../features/native-ai/server/classroom.ts',
);
const { createNativeChatTools } = await jiti.import('../../features/native-ai/server/tools.ts');

test('classroom suggestions respect hint levels and ordinary chat boundaries', () => {
  for (const move of ['hint', 'next', 'check', 'solution', 'ask']) {
    const allowed = move === 'solution' || move === 'ask';
    assert.equal(coachAllowsClassroom(move), allowed);
    const input = {
      scope: 'course',
      messages: [{ role: 'user', text: '请解释循环。' }],
      surface: 'desktop',
      course: { name: 'CSC108', code: 'CSC108', language: 'zh-CN' },
      context: {
        notes: [],
        memories: [],
        calendar: [],
        attempts: [],
        problems: [],
        problemCoach: { move, problem: 'Explain the loop step by step.' },
      },
    };
    assert.equal(buildNativeChatSystemPrompt(input).includes('suggest_classroom'), false);
    assert.equal('suggest_classroom' in createNativeChatTools(input, { actions: [] }), false);
    assert.equal(shouldSuggestClassroom(input, '做成一节小课堂', '从第一步开始'), allowed);
    assert.equal(shouldSuggestClassroom(input, '逐步讲解', '先分析循环条件。'.repeat(15)), allowed);
    assert.equal(shouldSuggestClassroom({ ...input, scope: 'general' }, '小课堂', '正文'), false);
    assert.equal(
      buildNativeChatSystemPrompt({ ...input, scope: 'general' }).includes('suggest_classroom'),
      false,
    );
  }
});

const course = {
  scope: 'course',
  surface: 'desktop',
  course: { name: 'CSC108', language: 'zh-CN' },
  context: {
    notes: Array.from({ length: 6 }, (_, i) => ({
      id: 'n' + i,
      notebook: 'Book',
      title: 'Note' + i,
      content: 'source-' + i,
    })),
    memories: [{ id: 'm', title: 'preference', text: 'short examples', concepts: [] }],
    calendar: [],
    attempts: Array.from({ length: 6 }, (_, i) => ({
      problemId: 'p' + i,
      title: 'Lab ' + i,
      status: 'passed',
      feedback: 'feedback-' + i,
    })),
    problems: Array.from({ length: 40 }, (_, i) => ({
      id: 'p' + i,
      title: 'Lab ' + i,
      tags: [],
      status: 'passed',
      excerpt: JSON.stringify({ stem: 'detail-' + i + '-' }),
    })),
  },
  messages: [{ role: 'user', text: '逐步解释二分查找的原理' }],
};

test('a finished answer can offer a classroom without a model tool', () => {
  const text =
    'Step 1. Compare the midpoint and the target. Step 2. Eliminate the half that cannot contain the target.';
  const tools = createNativeChatTools(course, { actions: [] });
  assert.ok(tools.select_practice && tools.remember);
  assert.equal('suggest_classroom' in tools, false);
  assert.equal(shouldSuggestClassroom(course, 'Walk me through binary search', text), true);
  assert.equal(shouldSuggestClassroom(course, '做成小课堂', '先找中点'), true);
  assert.equal(shouldSuggestClassroom(course, '做成小课堂', ''), false);
  for (const question of [
    '不要小课堂，逐步讲解',
    '只给我提示，怎么做',
    'No slides please',
    '只解释这一步',
    '明天的安排',
  ]) {
    assert.equal(shouldSuggestClassroom(course, question, text), false, question);
  }
  assert.equal(shouldSuggestClassroom(course, '逐步解释', '```quiz\n' + text), false);
});

test('compact catalog preserves references, teacher rules, focus and recent work', () => {
  const prompt = buildNativeChatSystemPrompt(
    {
      ...course,
      context: { ...course.context, focusProblem: { id: 'p4', text: 'exact original' } },
    },
    [{ content: 'course-rule' }],
  );
  for (const expected of [
    'course-rule',
    'exact original',
    'id=p39 Lab 39 状态:passed',
    'feedback-1',
    'detail-2-',
    'detail-4-',
    'feedback-4',
  ]) {
    assert.ok(prompt.includes(expected), expected);
  }
  assert.doesNotMatch(prompt, /suggest_classroom|detail-39-|feedback-5|source-5|short examples/);
  const materials = JSON.parse(nativeChatMaterials(course));
  assert.equal(materials.notes[5].citation, '[^6]');
  assert.equal(materials.notes[5].title, 'Book · Note5');
  assert.match(materials.notes[5].content, /source-5/);
  assert.equal(materials.memories[0].citation, '[^m1]');
  assert.match(materials.memories[0].text, /short examples/);
});

test('practice requests, earlier turns, named labs and attachments retain full details', () => {
  for (const patch of [
    { messages: [{ role: 'user', text: '从题库选几道练习' }] },
    {
      messages: [
        { role: 'user', text: 'Review my mistakes' },
        { role: 'assistant', text: 'OK' },
        { role: 'user', text: 'Why?' },
      ],
    },
    { messages: [{ role: 'user', text: 'Explain lab 39' }] },
    { messages: [{ role: 'user', text: 'Explain p39' }] },
    { images: [{}] },
    { files: [{}] },
  ]) {
    const prompt = buildNativeChatSystemPrompt({ ...course, ...patch });
    assert.match(prompt, /detail-39-/);
    assert.match(prompt, /feedback-5/);
  }
});
