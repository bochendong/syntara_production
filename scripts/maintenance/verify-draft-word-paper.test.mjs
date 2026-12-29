import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { groupDraftPapers, draftWordPaper, canGradeDraftTable } = load(
  '../../apps/native/src/components/problem-bank/draft-word-paper.ts',
);
const { createTeacherPracticeStore } = load('../../apps/native/src/data/teacher-practice-store.ts');

function row(pdfDigest, pdfIndex) {
  return {
    id: pdfDigest + '-unpublished-' + pdfIndex,
    courseId: 'course',
    notebookId: 'notebook',
    chapterId: 'chapter',
    sourceFileName: 'Paper.PDF',
    sourceMarks: 3,
    pdfDigest,
    pdfIndex,
    title: 'Question ' + pdfIndex,
    status: 'published',
    type: 'choice',
    publicContent: { type: 'choice', stem: 'Select one.' },
    grading: { type: 'choice', correctOptionIds: ['a'] },
    warnings: ['Check the diagram'],
  };
}

test('same-name PDF versions stay separate, sorted by original position without changing the drafts', () => {
  const rows = [row('eleven', 4), row('other', 2), row('eleven', 1)];
  const before = structuredClone(rows);
  const groups = [...groupDraftPapers(rows).values()];
  assert.deepEqual(groups, [[rows[2], rows[0]], [rows[1]]]);
  const { launch, problems } = draftWordPaper(groups[0], { ...rows[0] });
  assert.equal(launch.teacherPreview, true);
  assert.equal(launch.title, 'Paper');
  assert.equal(launch.initialProblemId, problems[1].id);
  assert.deepEqual(
    launch.problemIds,
    problems.map((problem) => problem.id),
  );
  assert.equal(draftWordPaper(groups[0]).launch.initialProblemId, problems[0].id);
  assert.equal(new Set(launch.problemIds).size, 2);
  for (const [index, problem] of problems.entries()) {
    const original = groups[0][index];
    assert.equal(problem.status, 'draft');
    assert.equal(problem.notebookId, null);
    assert.equal(problem.chapterId, null);
    assert.notEqual(problem.courseId, original.courseId);
    assert.ok(!rows.some((item) => item.id === problem.id));
    assert.deepEqual(problem.publicContent, original.publicContent);
    assert.deepEqual(problem.grading, original.grading);
    assert.equal(problem.sourceMarks, original.sourceMarks);
  }
  assert.deepEqual(rows, before);
});

test('trial answers are available for this window only and never under the managed draft ID', async () => {
  const original = row('one', 1);
  const { launch, problems } = draftWordPaper([original]);
  const store = createTeacherPracticeStore(problems);
  await store.saveProblemAttempt({
    problemId: launch.initialProblemId,
    answer: { kind: 'choice', selectedOptionIds: ['a'] },
    status: 'passed',
    score: 1,
    feedback: 'Correct',
  });
  assert.equal((await store.loadProblemDocument(launch.initialProblemId)).attempts.length, 1);
  assert.equal(await store.loadProblemDocument(original.id), null);
  const reopened = createTeacherPracticeStore(problems);
  assert.deepEqual((await reopened.loadProblemDocument(launch.initialProblemId)).attempts, []);
  assert.deepEqual(reopened.listProblemProgress(), []);
});

test('draft table checks avoid runtime downloads and preserve local matchers', () => {
  assert.ok(canGradeDraftTable({ cells: [{ matcher: 'exact' }, { matcher: 'python_tokens' }] }));
  for (const matcher of ['python_value', 'run_check']) {
    assert.equal(canGradeDraftTable({ cells: [{ matcher: 'exact' }, { matcher }] }), false);
  }
  assert.equal(canGradeDraftTable({}), false);
  assert.equal(canGradeDraftTable({ cells: [] }), false);
});
