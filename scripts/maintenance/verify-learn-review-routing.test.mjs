import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { decideTeachingTurn } = await jiti.import(
  '../../features/learn-core/server/decision-chain.ts',
);
const { learnTurnRequestSchema } = await jiti.import('../../features/learn-core/server/schemas.ts');
const { learnSemanticRouterOutputSchema } = await jiti.import(
  '../../features/learn-core/server/semantic-router.ts',
);

const choice = {
  kind: 'review_mode.request_choice',
  status: 'proposed',
  courseId: 'course',
  payload: { targetText: '我想复习递归的终止条件' },
};
const memory = {
  kind: 'memory.propose_write',
  label: '核对薄弱点',
  confirmation: 'none',
  payload: { weakness: '忘记终止条件' },
};

async function decide(question, recentActions = [], output = { answerMode: 'none' }) {
  const calls = [];
  const routedActions = [];
  const input = learnTurnRequestSchema.parse({ question, courseId: 'course', recentActions });
  const result = await decideTeachingTurn(input, {
    semanticRouter: async (ctx) => {
      calls.push(ctx.input.question);
      routedActions.push(...ctx.input.recentActions);
      return learnSemanticRouterOutputSchema.parse(output);
    },
    searchProblemBank: async () =>
      assert.fail('These turns must not launch a separate exercise search'),
  });
  return { result, calls, routedActions };
}

test('combined review uses one planning decision with the chosen target', async () => {
  const full = '我想讲解和练题都有：' + choice.payload.targetText;
  for (const prompt of [full, '讲解 + 练习：递归']) {
    assert.deepEqual((await decide(prompt)).calls, [prompt]);
  }
  for (const reply of ['都有', '讲解和练题都要。', '讲解和练习都有', 'both!']) {
    assert.deepEqual((await decide(reply, [choice])).calls, [full], reply);
  }
});

test('a bare reply must not revive stale or unrelated review choices', async () => {
  for (const recent of [
    [],
    [{ ...choice, status: 'declined' }],
    [{ ...choice, status: 'completed' }, choice],
    [{ ...choice, status: 'cancelled' }],
    [{ ...choice, confirmation: 'none' }],
    [{ ...choice, result: { status: 'completed' } }],
    [{ ...choice, courseId: 'other' }],
    [{ ...choice, payload: { ...choice.payload, courseId: 'other' } }],
    [{ ...choice, payload: {} }],
    [{ ...choice, kind: 'calendar.propose_add' }, choice],
  ]) {
    const { calls, result, routedActions } = await decide('都有', recent);
    assert.deepEqual(calls, ['都有'], JSON.stringify(recent));
    assert.deepEqual(
      routedActions,
      recent.filter((action) => action.kind !== choice.kind),
    );
    assert.deepEqual(result.proposals, []);
    assert.deepEqual(result.artifacts, []);
  }
});

test('a practice choice about comparison sorting still goes to the exercise bank', async () => {
  const { result, calls } = await decide('练题', [
    { ...choice, payload: { targetText: '我需要复习比较排序' } },
  ]);
  assert.deepEqual(calls, []);
  assert.equal(result.planningDecision?.intent, 'practice_plan');
  assert.equal(result.planningDecision?.resolvedPrompt, '我想练题目：我需要复习比较排序');
});

test('ordinary questions and explanation-only choices bypass planning even after a review prompt', async () => {
  for (const question of [
    '请解释一下链表。',
    '我想听讲解：我想复习递归的终止条件',
    '“讲解和练题都有”是什么意思？',
    '请解释讲解和练题有什么区别。',
    '请总结这个算法的薄弱点。',
    '请总结这个算法的薄弱点，不要让我确认。',
    '请总结这个算法的弱点，让我确认复杂度。',
    '为什么要总结成可确认的薄弱点？',
    'What is the difference between explanation and practice?',
  ]) {
    const { calls, result } = await decide(question, [choice]);
    assert.deepEqual(calls, [], question);
    assert.equal(result.answerMode, 'course_answer', question);
    assert.deepEqual(result.proposals, []);
    assert.deepEqual(result.directCalls, []);
  }
});

test('asking to confirm a weakness produces only a proposal, even if the router returns a direct call', async () => {
  for (const question of [
    '链表的 next 什么时候改我经常弄混。请先总结成可确认的薄弱点。',
    '练习里常搞错递归的终止条件，请先总结成可确认的薄弱点。',
    '复习时常搞错递归的终止条件，请先总结成可确认的薄弱点。',
    '链表和递归写不对，特别是多步更新前后的指针该指向哪里还不清楚。\n请先总结成可确认的薄弱点。',
    '我经常忘记终止条件。请整理成薄弱点，让我先确认。',
    '请解释原因，再总结成可确认的薄弱点。',
    'Summarize this as a weakness for me to confirm.',
  ]) {
    for (const bucket of ['proposals', 'directCalls']) {
      const { calls, result } = await decide(question, [], {
        answerMode: 'action_only',
        [bucket]: [memory],
        selectedToolIds: ['propose_memory_write'],
      });
      assert.deepEqual(calls, [question], question);
      assert.deepEqual(result.directCalls, [], question);
      assert.equal(result.proposals.length, 1);
      assert.equal(result.proposals[0].kind, 'memory.propose_write');
      assert.equal(result.proposals[0].confirmation, 'required');
      assert.equal(result.proposals[0].payload.requiresConfirmation, true);
    }
  }
  const { result } = await decide('请先总结成可确认的薄弱点。', [], {
    answerMode: 'action_only',
    directCalls: [memory],
    proposals: [memory],
  });
  assert.deepEqual(result.directCalls, []);
  assert.equal(result.proposals.length, 1);
});

test('a direct explanation keeps the topic selected on the review card without requesting a plan', async () => {
  for (const [question, topic] of [
    ['听讲解', '递归的终止条件'],
    ['explain', '递归的终止条件'],
    ['我想听讲解：我需要复习 linked list', 'linked list'],
  ]) {
    const { calls, result } = await decide(question, [choice]);
    assert.deepEqual(calls, []);
    assert.deepEqual(result.planningDecision?.focusTopics, [topic]);
    assert.ok(result.planningDecision?.resolvedPrompt.endsWith(topic));
    assert.equal(result.planningDecision?.intent, 'none');
    assert.equal(result.planningDecision?.shouldAskProgressFirst, false);
    assert.deepEqual(result.artifacts, []);
    assert.match(result.trace.handoffs.at(-1).requiredBehavior.join(' '), /example before code/);
  }
  const stale = await decide('听讲解', [{ ...choice, courseId: 'elsewhere' }]);
  assert.doesNotMatch(JSON.stringify(stale.result.planningDecision), /递归/);
  assert.equal((await decide('请讲解链表。', [choice])).result.planningDecision, null);
});
