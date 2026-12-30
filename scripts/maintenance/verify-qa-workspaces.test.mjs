import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test from 'node:test';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, {
  alias: { '@': resolve(import.meta.dirname, '../..') },
  jsx: { runtime: 'automatic' },
});
const center = '../../features/qa/test-center';
const plan = '../../app/api/platform-tests/memory-local-review-plan';
const render = (Component, props) => renderToStaticMarkup(createElement(Component, props));

test('QA workspaces render the selected memory scenario and the platform hydration shell offline', () => {
  const { extensions } = createRequire(import.meta.url);
  const css = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    const { MemoryLifecycleTestWorkspace } = load(
      `${center}/memory/memory-lifecycle-test-workspace.tsx`,
    );
    const { PlatformFlowTestWorkspace } = load(
      `${center}/workspace/platform-flow-test-workspace.tsx`,
    );
    const { MEMORY_SYSTEM_TEST_SCENARIOS } = load(`${center}/registry.ts`);
    for (const scenario of MEMORY_SYSTEM_TEST_SCENARIOS) {
      const html = render(MemoryLifecycleTestWorkspace, { activeScenarioId: scenario.id });
      assert(html.includes(scenario.title), scenario.id);
    }
    const scenario = { id: 'concept-text-explanation', order: 1, title: 'QA explanation' };
    assert(render(PlatformFlowTestWorkspace, { scenario }).includes(scenario.title));
  } finally {
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
});

test('question and problem writeback panels display CLI-only evidence without a browser mutation', () => {
  const { LOCAL_PROBLEM_WRITEBACK_CASES, LOCAL_MEMORY_TEST_USER_FIXTURES } = load(
    `${center}/memory/local-memory-test-store.ts`,
  );
  const { CSC148_QUESTION_WRITEBACK_CASES } = load(
    `${center}/memory/csc148-question-writeback-cases.ts`,
  );
  const { ProblemWritebackPanel } = load(`${center}/memory/problem-writeback-panel.tsx`);
  const { QuestionWritebackPanel } = load(`${center}/memory/question-writeback-panel.tsx`);
  for (const [Panel, key, sample] of [
    [ProblemWritebackPanel, 'selectedProblemCase', LOCAL_PROBLEM_WRITEBACK_CASES[0]],
    [QuestionWritebackPanel, 'selectedQuestionCase', CSC148_QUESTION_WRITEBACK_CASES[0]],
  ]) {
    const html = render(Panel, {
      [key]: sample,
      selectedFixture: LOCAL_MEMORY_TEST_USER_FIXTURES.find(
        (row) => row.userId === sample.fixtureUserId,
      ),
      latestResult: { cliRun: { evidence: 'cli-only-evidence' }, mutation: null, updatedAt: 1 },
      lastMutation: null,
      snapshot: null,
      busy: null,
      manualChecks: {},
      activeScenario: { id: 'qa' },
    });
    assert(html.includes(sample.title));
    assert(html.includes('cli-only-evidence'));
  }
});

test('explanation scenarios send only the displayed notebook evidence', () => {
  const { EXPLANATION_TEST_CASES, buildExplanationTestContext } = load(
    `${center}/workspace/platform-flow-fixtures.ts`,
  );
  for (const testCase of EXPLANATION_TEST_CASES) {
    const { courseContext, contextPages, sourceNotebook } = buildExplanationTestContext({
      testCase,
      query: testCase.topic,
    });
    if (testCase.noteMode === 'without_notes') {
      assert.equal(sourceNotebook, null);
      assert.deepEqual(contextPages, []);
      assert.deepEqual(courseContext.notebooks, []);
    } else {
      assert.equal(sourceNotebook.runId, testCase.notebook.id);
      assert(contextPages.length > 0);
      assert.deepEqual(
        courseContext.notebooks[0].pages.map((page) => page.title),
        contextPages.map((page) => page.title),
      );
    }
  }
});

test('review planning respects the requested question count and a no-bank request', () => {
  const { requestSchema, minimumQuestionCount, ensureProblemBankRead } = load(
    `${plan}/review-plan-input.ts`,
  );
  const { normalizePlanSessions } = load(`${plan}/review-plan-sessions.ts`);
  const input = requestSchema.parse({
    action: 'generate_review_plan',
    user: {
      id: 'memory-test-qa',
      name: 'QA',
      courseCode: 'CSC148',
      learnerProfile: {},
      studyHabit: {},
    },
    query: '今晚复习递归，不要出题，不要检索题库',
    today: '2026-12-29',
    constraints: { totalMinutes: 30, maxSessions: 2, maxQuestionsPerSession: 2 },
    sources: { calendar: [], memories: [], attempts: [], notebooks: [] },
  });
  const practice = { ...input, query: '从题库选三道练习题' };
  const readPlan = ensureProblemBankRead(practice, { reasoning: [], calls: [] });
  assert.equal(minimumQuestionCount(practice), 3);
  assert.equal(readPlan.calls[0].toolId, 'search_problem_bank');
  assert.equal(minimumQuestionCount(input), 0);
  assert.deepEqual(ensureProblemBankRead(input, readPlan).calls, []);
  const [session] = normalizePlanSessions({
    input,
    sessions: [
      {
        id: 'session-1',
        date: input.today,
        dayLabel: '今天',
        startTime: '20:00',
        minutes: 20,
        focus: '递归',
        method: '分解递归',
        reason: '掌握递归',
        completionSignal: '能解释递归',
        evidenceIds: ['e1'],
        problemIds: [],
        questionCount: 0,
      },
    ],
    problems: [],
    weakEvidence: [],
    priorityEvidenceIds: [],
    hasGroundedClock: false,
  });
  assert.equal(session.minutes, input.constraints.totalMinutes);
  assert.equal(session.questionCount, 0);
  assert.deepEqual(session.questions, []);
  assert.equal(session.startTime, '开始后 0 分钟');
});
