import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { createHandoutStore } = load('../../apps/native/src/data/handout-practice-store.ts');
const { createTeacherPracticeStore } = load('../../apps/native/src/data/teacher-practice-store.ts');
const { saveProblemLearningSnapshot } = load(
  '../../apps/native/src/data/problem-learning-snapshot.ts',
);
const { wordAttemptData } = load(
  '../../apps/native/src/components/problem-bank/word-attempt-data.ts',
);

const problem = {
  id: 'choice',
  courseId: 'mat102',
  title: 'Sets',
  type: 'choice',
  publicContent: {},
  grading: {},
  tags: [],
  updatedAt: 500,
};
const fill = { ...problem, id: 'fill', type: 'fill_blank' };
const proof = { ...problem, id: 'auto', type: 'proof' };
const problems = [problem, fill, proof];
const questions = new Map([
  [problem.id, { stem: 'p1', points: 3, multiple: false, options: ['a', 'b'] }],
  [fill.id, { stem: 'p3', kind: 'table', fields: [{ id: '7' }, { id: '2' }], points: 4 }],
]);
const open = (scope = 's') => createHandoutStore(scope, problems, questions);
const choice = (id) => ({ kind: 'choice', selectedOptionIds: id ? [id] : [] });
const submit = (store, id) =>
  store.saveProblemAttempt({
    problemId: problem.id,
    answer: choice(id),
    status: id === 'a' ? 'passed' : 'failed',
    score: id === 'a' ? 1 : 0,
    feedback: id === 'a' ? '回答正确' : '请重试',
  });

test.beforeEach(() => {
  const rows = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => rows.get(key) ?? null,
      setItem: (key, value) => rows.set(key, value),
      rows,
    },
  });
});

test('drafts survive switching, editing, and reopening without creating attempts or crossing scopes', async () => {
  const store = open();
  const answer = choice('b');
  store.writeDraft(problem.id, answer);
  answer.selectedOptionIds[0] = 'a';
  store.writeDraft(proof.id, { kind: 'text', text: 'Proof\n' + '推导'.repeat(2000) });
  assert.deepEqual(store.readDraft(problem.id), choice('b'));
  assert.equal(open().readDraft(proof.id).text, 'Proof\n' + '推导'.repeat(2000));
  assert.deepEqual((await open().loadProblemDocument(problem.id)).attempts, []);
  assert.deepEqual(store.listProblemProgress(), []);
  assert.equal(store.readDraft(fill.id), undefined);
  assert.equal(open('other-version').readDraft(problem.id), undefined);
  assert.equal(await store.loadProblemDocument('not-a-question'), null);
  assert.throws(() => store.writeDraft('not-a-question', choice()), /不存在/);
});

test('converted questions preserve the previous written draft without counting a submission', async () => {
  const previous = { ...problem, type: 'short_answer' };
  const converted = { ...problem, publicContent: { handoutConverted: true } };
  const before = () => createHandoutStore('h', [previous], new Map());
  const after = () => createHandoutStore('h', [converted], new Map());
  const written = { kind: 'text', text: 'my work' };
  before().writeDraft(problem.id, written);
  assert.equal(after().readDraft(problem.id), undefined);
  assert.deepEqual(after().listProblemProgress(), []);
  assert.deepEqual(after().attempts(problem.id)[0].answer, written);
  after().writeDraft(problem.id, choice('b'));
  assert.deepEqual(before().readDraft(problem.id), written);
  assert.deepEqual(after().readDraft(problem.id), choice('b'));
  const { progress } = await submit(after(), 'a');
  assert.equal(progress.attemptedCount, 1);
  assert.deepEqual(
    after()
      .attempts(problem.id)
      .map((a) => a.answer),
    [choice('a'), written],
  );
  assert.deepEqual(after().readDraft(problem.id), choice('a'));
});

test('submissions append across opens and reset persists a blank draft, keeping only submitted records', async () => {
  const store = open();
  store.writeDraft(problem.id, choice('a'));
  const first = await submit(store, 'b');
  assert.deepEqual(open().readDraft(problem.id), choice('b'));
  const second = await submit(open(), 'a');
  assert.equal(second.progress.attemptedCount, 2);
  assert.equal(second.progress.passedCount, 1);
  assert.deepEqual(store.listProblemProgress(), [second.progress]);
  for (const [event, answer] of [
    ['solution_viewed', choice('b')],
    ['answer_reset', choice()],
  ]) {
    const saved = await saveProblemLearningSnapshot(store, {
      problem,
      answer,
      event,
      at: 900,
      id: event,
      progress: second.progress,
    });
    assert.equal(saved.document.attempts.length, 2);
    assert.deepEqual(open().readDraft(problem.id), answer);
  }
  second.document.attempts.length = 0;
  const restored = await open().loadProblemDocument(problem.id);
  assert.deepEqual(restored.attempts, [second.attempt, first.attempt]);
  assert.deepEqual(restored.progress, second.progress);
  assert.equal((await open('other-account').loadProblemDocument(problem.id)).progress, null);
  const teacher = createTeacherPracticeStore(problems);
  assert.deepEqual((await teacher.loadProblemDocument(problem.id)).attempts, []);
});

test('legacy submissions are migrated once, keeping the original keys and field order intact', async () => {
  const selected = ['yes', 'no'];
  const legacy = JSON.stringify({ selected, result: { score: 1, answers: ['2'] } });
  localStorage.setItem('word-choice:s:p3', legacy);
  localStorage.setItem('word-choice:s:p1', JSON.stringify({ selected: ['b'] }));
  const store = open();
  assert.deepEqual(store.readDraft(problem.id), choice('b'));
  assert.deepEqual((await store.loadProblemDocument(problem.id)).attempts, []);
  assert.deepEqual(store.readDraft(fill.id), { kind: 'blanks', blanks: { 7: 'yes', 2: 'no' } });
  const document = await store.loadProblemDocument(fill.id);
  assert.equal(localStorage.rows.size, 2);
  assert.equal(document.attempts[0].status, 'partial');
  assert.equal(document.progress.score, 0.25);
  assert.deepEqual(wordAttemptData(document.attempts[0], fill).marks, { 7: false, 2: true });
  const draft = { kind: 'blanks', blanks: {} };
  store.writeDraft(fill.id, draft);
  assert.deepEqual(open().readDraft(fill.id), draft);
  await open().saveProblemAttempt({
    problemId: fill.id,
    answer: { kind: 'blanks', blanks: { 7: 'a', 2: 'b' } },
    score: 1,
    status: 'passed',
  });
  const restored = await open().loadProblemDocument(fill.id);
  assert.equal(restored.attempts.length, 2);
  assert.equal(restored.progress.attemptedCount, 2);
  assert.equal(localStorage.getItem('word-choice:s:p3'), legacy);
});

test('old choice IDs do not change and a new draft wins over the old graded result', async () => {
  const legacy = JSON.stringify({ selected: ['a'], result: { score: 3, answers: ['a'] } });
  localStorage.setItem('word-choice:s:p1', legacy);
  assert.deepEqual(open().readDraft(problem.id), choice('a'));
  const migrated = await open().loadProblemDocument(problem.id);
  assert.equal(migrated.progress.passedCount, 1);
  assert.deepEqual(migrated.attempts[0].result.correctOptionIds, ['a']);
  open().writeDraft(problem.id, choice());
  assert.deepEqual(open().readDraft(problem.id), choice());
  assert.equal(localStorage.getItem('word-choice:s:p1'), legacy);
});

test('a full device never reports an unsaved attempt or discards the last good draft', async () => {
  const store = open();
  await submit(store, 'a');
  store.writeDraft(problem.id, choice('b'));
  const before = await store.loadProblemDocument(problem.id);
  const { setItem } = localStorage;
  localStorage.setItem = () => {
    throw new DOMException('full', 'QuotaExceededError');
  };
  assert.throws(() => store.writeDraft(problem.id, choice()), /未保存/);
  await assert.rejects(submit(store, 'b'), /未保存/);
  assert.deepEqual(await store.loadProblemDocument(problem.id), before);
  assert.equal(store.hasUnsavedDraft(problem.id), true);
  assert.deepEqual(store.readDraft(problem.id), choice());
  assert.deepEqual(open().readDraft(problem.id), choice('b'));
  localStorage.setItem = setItem;
  await submit(store, 'a');
  assert.equal(store.hasUnsavedDraft(problem.id), false);
  assert.deepEqual(store.readDraft(problem.id), choice('a'));
});

test('failed draft writes keep the latest answer in this session until a retry succeeds', () => {
  const store = open();
  const { setItem } = localStorage;
  localStorage.setItem = () => {
    throw new DOMException('full', 'QuotaExceededError');
  };
  const latest = choice('b');
  assert.throws(() => store.writeDraft(problem.id, choice('a')), /未保存/);
  assert.throws(() => store.writeDraft(problem.id, latest), /未保存/);
  latest.selectedOptionIds.length = 0;
  assert.equal(store.hasUnsavedDraft(problem.id), true);
  assert.equal(store.hasUnsavedDraft(proof.id), false);
  assert.equal(open().readDraft(problem.id), undefined);
  store.readDraft(problem.id).selectedOptionIds.length = 0;
  assert.deepEqual(store.readDraft(problem.id), choice('b'));
  localStorage.setItem = setItem;
  store.writeDraft(problem.id, choice('a'));
  assert.equal(store.hasUnsavedDraft(problem.id), false);
  assert.deepEqual(store.readDraft(problem.id), choice('a'));
  assert.deepEqual(open().readDraft(problem.id), choice('a'));
});
