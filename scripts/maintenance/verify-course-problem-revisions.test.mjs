import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
const { courseProblemRevision } = await jiti.import(
  '../../lib/server/admin-course-problem-upload.ts',
);
const { reviseCourseProblems, CourseProblemRevisionConflict } = await jiti.import(
  '../../lib/server/course-problem-revisions.ts',
);

const { memoryDiagramQuestionView } = await jiti.import('../../lib/problem-bank/memory-diagram.ts');
const row = (id, type = 'short_answer') => ({
  id,
  courseId: 'course',
  ownerId: null,
  title: id,
  status: 'published',
  type,
  difficulty: 'medium',
  updatedAt: new Date('2026-11-20T00:00:00.000Z'),
  publicContentJson: { type, stem: 'Original prompt' },
  gradingJson: { type, referenceAnswer: 'Original answer' },
  sourceMeta: { paper: 'original' },
});
const target = (problem) => ({
  id: problem.id,
  expectedRevision: courseProblemRevision(problem),
});
const options = [
  { id: 'a', label: 'First' },
  { id: 'b', label: 'Second' },
];
const convert = (problem) => ({
  ...target(problem),
  action: 'convert-to-choice',
  publicContent: {
    type: 'choice',
    stem: 'Choose one',
    selectionMode: 'single',
    options,
    translations: {
      'en-US': { stem: 'Choose one', options },
      'zh-CN': { stem: '请选择一项', options },
    },
  },
  grading: { type: 'choice', graderKind: 'exact_choice', correctOptionIds: ['b'] },
});

function fixture(...rows) {
  let version = 1;
  const pending = new Set();
  const state = new Map(rows.map((item) => [item.id, structuredClone(item)]));
  return {
    state,
    pending,
    version: () => version,
    db: {
      async $transaction(work) {
        const next = structuredClone(state);
        let revision = version;
        const result = await work({
          $queryRaw: async (query, courseId) => {
            assert.match(query.join('?'), /"Course".*FOR UPDATE/);
            assert.equal(courseId, 'course');
            return [];
          },
          $executeRaw: async (query, version, _fingerprint, courseId, ids) => {
            assert.match(query.join('?'), /"releaseUpdatedIn"/);
            assert.equal(courseId, 'course');
            for (const id of ids) {
              const row = next.get(id);
              if (row.status === 'published')
                Object.assign(row, {
                  releaseUpdatedIn: version,
                  releaseAddedIn: row.releaseAddedIn ?? 0,
                });
            }
          },
          courseContentDraft: {
            findFirst: async ({ where }) => {
              assert.equal(where.courseId, 'course');
              assert.equal(where.kind, 'problems');
              const targetId = where.targetId.in.find((id) => pending.has(id));
              return targetId ? { targetId } : null;
            },
          },
          notebookProblem: {
            findMany: async ({ where }) =>
              [...next.values()].filter(
                (p) =>
                  p.ownerId === where.ownerId &&
                  p.courseId === where.courseId &&
                  where.id.in.includes(p.id),
              ),
            updateMany: async ({ where, data }) => {
              const p = next.get(where.id);
              assert.equal(p.courseId, where.courseId);
              assert.equal(p.status, where.status);
              assert.deepEqual(p.updatedAt, where.updatedAt);
              next.set(p.id, { ...p, ...data, updatedAt: new Date('2026-11-22T00:00:00.000Z') });
              return { count: 1 };
            },
          },
          course: {
            update: async ({ data }) => {
              revision += data.contentVersion.increment;
              assert(data.lastReleasedAt instanceof Date);
              return { contentVersion: revision };
            },
          },
        });
        for (const [id, item] of next) state.set(id, item);
        version = revision;
        return result;
      },
    },
  };
}

test('a reviewed staging revision changes choice to separate answer fields without replacing the question', async (context) => {
  const original = { ...row('convert-fields', 'choice'), chapterId: 'chapter', order: 11 };
  const { db, state, version } = fixture(original);
  const change = {
    ...target(original),
    action: 'replace-reviewed',
    chapterId: 'chapter',
    draft: {
      draftId: original.id,
      title: original.title,
      type: 'fill_blank',
      status: 'published',
      publicContent: {
        type: 'fill_blank',
        taskKind: 'code_reading',
        blankLayout: 'fields',
        stemTemplate: 'Write the corrected Python expression.',
        blanks: [{ id: 'code', answerKind: 'code_token' }],
      },
      grading: { type: 'fill_blank', blanks: [{ id: 'code', acceptedAnswers: ['total + 1'] }] },
    },
  };
  const actor = { userId: 'admin', keyId: 'device' };
  const prior = process.env.SYNTARA_APP_ENV;
  context.after(() => {
    if (prior === undefined) delete process.env.SYNTARA_APP_ENV;
    else process.env.SYNTARA_APP_ENV = prior;
  });
  process.env.SYNTARA_APP_ENV = 'production';
  await assert.rejects(
    reviseCourseProblems(db, 'course', { changes: [change], apply: true }, actor),
    /staging access/,
  );
  process.env.SYNTARA_APP_ENV = 'staging';
  const read = await reviseCourseProblems(db, 'course', { changes: [change] }, actor);
  assert.equal(read.updated, 0);
  await assert.rejects(
    reviseCourseProblems(
      db,
      'course',
      { changes: [{ ...change, chapterId: 'wrong' }], apply: true },
      actor,
    ),
    /current chapter/,
  );
  const write = await reviseCourseProblems(db, 'course', { changes: [change], apply: true }, actor);
  assert.equal(write.updated, 1);
  assert.equal(version(), 2);
  const saved = state.get(original.id);
  assert.equal(saved.type, 'fill_blank');
  assert.equal(saved.chapterId, original.chapterId);
  assert.equal(saved.order, original.order);
  assert.deepEqual(saved.sourceMeta, original.sourceMeta);
});

test('reviewed table and short-answer conversions keep their IDs and pending unrelated edits', async (context) => {
  const original = { ...row('source-table', 'table'), chapterId: 'chapter', order: 6 };
  const shortAnswer = { ...row('source-short'), chapterId: 'chapter', order: 7 };
  const { db, state, pending, version } = fixture(original, shortAnswer);
  const chooser = convert(original);
  const parts = ['1', '2'];
  const changes = [
    {
      ...target(original),
      action: 'replace-reviewed',
      chapterId: 'chapter',
      draft: {
        draftId: original.id,
        title: original.title,
        type: 'multipart',
        status: 'published',
        publicContent: {
          type: 'multipart',
          stem: 'Judge the statements.',
          parts: parts.map((label) => ({ label, points: 1, content: chooser.publicContent })),
        },
        grading: {
          type: 'multipart',
          parts: parts.map((label) => ({ label, grading: chooser.grading })),
        },
      },
    },
    {
      ...target(shortAnswer),
      action: 'replace-reviewed',
      chapterId: 'chapter',
      draft: {
        draftId: shortAnswer.id,
        title: shortAnswer.title,
        type: 'fill_blank',
        status: 'published',
        publicContent: {
          type: 'fill_blank',
          blankLayout: 'fields',
          stemTemplate: 'Give the output.',
          blanks: [{ id: 'value', answerKind: 'text' }],
        },
        grading: { type: 'fill_blank', blanks: [{ id: 'value', acceptedAnswers: ['answer'] }] },
      },
    },
  ];
  const actor = { userId: 'admin', keyId: 'device' };
  const prior = process.env.SYNTARA_APP_ENV;
  context.after(() => {
    if (prior === undefined) delete process.env.SYNTARA_APP_ENV;
    else process.env.SYNTARA_APP_ENV = prior;
  });
  process.env.SYNTARA_APP_ENV = 'staging';
  const revise = (edits, apply = true) =>
    reviseCourseProblems(db, 'course', { changes: edits, apply }, actor);
  const unsupported = structuredClone(changes[0]);
  unsupported.draft.publicContent.parts[0].content = { type: 'short_answer', stem: 'Explain.' };
  unsupported.draft.grading.parts[0].grading = {
    type: 'short_answer',
    referenceAnswer: 'A reason',
  };
  await assert.rejects(revise([unsupported]), /choice-part/);
  const badKey = structuredClone(changes[0]);
  badKey.draft.grading.parts[0].grading.correctOptionIds = ['missing'];
  await assert.rejects(revise([badKey]), /correct option/);
  const stale = { ...changes[1], expectedRevision: '0'.repeat(64) };
  await assert.rejects(revise([changes[0], stale]), /changed after review/);
  pending.add(shortAnswer.id);
  await assert.rejects(revise(changes), /unpublished change/);
  assert.equal(version(), 1);
  assert.deepEqual(state.get(original.id), original);
  pending.clear();
  pending.add('unrelated-deletion');
  assert.equal((await revise(changes, false)).updated, 0);
  assert.equal((await revise(changes)).updated, 2);
  assert.equal((await revise(changes)).unchanged, 2);
  assert.deepEqual([...pending], ['unrelated-deletion']);
  assert.equal(version(), 2);
  for (const previous of [original, shortAnswer]) {
    const updated = state.get(previous.id);
    assert.equal(updated.order, previous.order);
    assert.equal(updated.chapterId, previous.chapterId);
    assert.deepEqual(updated.sourceMeta, previous.sourceMeta);
    assert(updated.contentUpdatedAt instanceof Date);
    assert.equal(updated.releaseUpdatedIn, 2);
    assert.equal(updated.releaseAddedIn, 0);
  }
  const newMultipart = state.get(original.id);
  const overwrite = structuredClone(changes[0]);
  overwrite.expectedRevision = courseProblemRevision(newMultipart);
  overwrite.draft.grading.parts[0].grading.correctOptionIds = ['a'];
  await assert.rejects(revise([overwrite]), /only replay/);
});

test('previews then converts, archives and updates presentation on the same question IDs', async () => {
  const original = row('convert');
  const proof = row('proof', 'proof');
  const code = row('display', 'code');
  code.publicContentJson.statementSections = [
    { id: 'requirements', code: 'for i in range(n):', codeLanguage: 'text' },
  ];
  const untouched = row('unrelated');
  const { state, db, version } = fixture(original, proof, code, untouched);
  const input = {
    changes: [
      convert(original),
      { ...target(proof), action: 'archive' },
      {
        ...target(code),
        action: 'display',
        sections: [{ id: 'requirements', codeLanguage: 'python' }],
      },
    ],
  };
  assert.equal((await reviseCourseProblems(db, 'course', input)).updated, 0);
  assert.equal(version(), 1);
  assert.deepEqual(state.get('convert'), original);

  assert.equal((await reviseCourseProblems(db, 'course', { ...input, apply: true })).updated, 3);
  assert.equal(version(), 2);
  assert.equal(state.get('convert').type, 'choice');
  assert.deepEqual(state.get('convert').sourceMeta, original.sourceMeta);
  assert.equal(state.get('proof').status, 'archived');
  assert.deepEqual(state.get('proof').gradingJson, proof.gradingJson);
  assert.equal(state.get('display').publicContentJson.statementSections[0].codeLanguage, 'python');
  assert.deepEqual(state.get('display').gradingJson, code.gradingJson);
  assert.deepEqual(state.get('unrelated'), untouched);
  assert.equal((await reviseCourseProblems(db, 'course', { ...input, apply: true })).unchanged, 3);
  assert.equal(version(), 2);
});

test('rejects stale, foreign and private questions as well as invalid option IDs', async () => {
  const question = row('question');
  const foreign = { ...row('foreign'), courseId: 'other' };
  const privateQuestion = { ...row('private'), ownerId: 'student' };
  const { db, version } = fixture(question, foreign, privateQuestion);
  const stale = { ...convert(question), expectedRevision: '0'.repeat(64) };
  const invalid = { ...convert(question), grading: { type: 'choice', correctOptionIds: ['x'] } };
  for (const proposal of [stale, invalid, convert(foreign), convert(privateQuestion)]) {
    await assert.rejects(
      reviseCourseProblems(db, 'course', { changes: [proposal], apply: true }),
      CourseProblemRevisionConflict,
    );
  }
  assert.equal(version(), 1);
});

test('patches bilingual multipart presentation without rewriting code, IDs or grading', async () => {
  const question = row('part', 'multipart');
  const code = {
    ...row('code', 'code').publicContentJson,
    starterCode: 'def f():\n    pass',
    statementSections: [
      { id: 'requirements', body: 'Pick a block.', code: 'A. return x', codeLanguage: 'python' },
    ],
    translations: { 'zh-CN': { stem: '原题题面' }, 'en-US': { stem: 'Original prompt' } },
  };
  question.publicContentJson.parts = [{ label: 'a', points: 2, content: code }];
  const path = ['parts', 0, 'content'];
  const change = {
    ...target(question),
    action: 'presentation',
    edits: [
      { path: [...path, 'translations', 'zh-CN', 'stem'], before: '原题题面', after: '中文题面' },
      {
        path: [...path, 'translations', 'en-US', 'stem'],
        before: 'Original prompt',
        after: 'English prompt',
      },
      {
        path: [...path, 'statementSections', 0, 'body'],
        before: 'Pick a block.',
        after: 'Pick a block.\n\nA. `return x`',
      },
      { path: [...path, 'statementSections', 0, 'code'], before: 'A. return x', after: null },
      { path: [...path, 'statementSections', 0, 'codeLanguage'], before: 'python', after: null },
    ],
  };
  const { state, db, version } = fixture(question);
  const input = { changes: [change] };
  assert.equal((await reviseCourseProblems(db, 'course', input)).updated, 0);
  assert.deepEqual(state.get(question.id), question);
  assert.equal((await reviseCourseProblems(db, 'course', { ...input, apply: true })).updated, 1);
  assert.equal(version(), 2);
  const after = state.get(question.id);
  assert.deepEqual(after.gradingJson, question.gradingJson);
  assert.deepEqual(after.publicContentJson.parts[0], {
    label: 'a',
    points: 2,
    content: {
      ...code,
      translations: { 'zh-CN': { stem: '中文题面' }, 'en-US': { stem: 'English prompt' } },
      statementSections: [{ id: 'requirements', body: 'Pick a block.\n\nA. `return x`' }],
    },
  });
  assert.equal((await reviseCourseProblems(db, 'course', { ...input, apply: true })).unchanged, 1);
});

test('rejects stale text and writes to executable, identity, or grading fields', async () => {
  const question = row('restricted', 'code');
  const { db, version } = fixture(question);
  for (const edit of [
    { path: ['stem'], before: 'Stale prompt', after: 'New prompt' },
    { path: ['starterCode'], before: 'pass', after: 'return x' },
    { path: ['options', 0, 'id'], before: 'a', after: 'b' },
    { path: ['grading', 'referenceAnswer'], before: 'Old answer', after: 'New answer' },
    { path: ['__proto__', 'stem'], before: 'Original prompt', after: 'New prompt' },
    { path: ['statementSections', 0, 'code'], before: 'return x', after: null },
  ]) {
    await assert.rejects(
      reviseCourseProblems(db, 'course', {
        apply: true,
        changes: [{ ...target(question), action: 'presentation', edits: [edit] }],
      }),
      CourseProblemRevisionConflict,
    );
  }
  assert.equal(version(), 1);
});

test('memory diagrams revise localized multipart presentation without touching grading', async () => {
  const question = row('memory', 'multipart');
  const stemTemplate = 'Fill the numbered image.';
  const translations = { 'en-US': { stemTemplate }, 'zh-CN': { stemTemplate: '按编号填图。' } };
  question.publicContentJson = {
    type: 'multipart',
    stem: 'Trace the code.',
    parts: [
      {
        label: 'a',
        points: 2,
        content: {
          type: 'fill_blank',
          stemTemplate,
          translations,
          blankLayout: 'figure',
          blanks: [{ id: 'variable', answerKind: 'text' }],
          assets: {
            images: [
              { id: 'figure', src: '/figure.png' },
              { id: 'other', src: '/other.png' },
            ],
          },
        },
      },
      { label: 'b', points: 3, content: { type: 'short_answer', stem: 'Explain.' } },
    ],
  };
  question.gradingJson = {
    type: 'multipart',
    parts: [
      {
        label: 'a',
        grading: { type: 'fill_blank', blanks: [{ id: 'variable', acceptedAnswers: ['id1'] }] },
      },
      { label: 'b', grading: { type: 'short_answer', referenceAnswer: 'Alias.' } },
    ],
  };
  const change = {
    ...target(question),
    action: 'memory-diagram',
    parts: [
      {
        label: 'a',
        content: {
          memoryDiagram: {
            variables: [{ name: 'a', reference: { blankId: 'variable' } }],
            objects: [{ id: 'id1', pythonType: 'list', value: [] }],
          },
          stemTemplate: 'Fill the diagram.',
          translations: {
            'en-US': { stemTemplate: 'Fill the diagram.' },
            'zh-CN': { stemTemplate: '补全内存图。' },
          },
          removeImages: ['figure'],
        },
      },
    ],
  };
  const { state, db, version } = fixture(question);
  const invalid = structuredClone(change);
  invalid.parts[0].content.memoryDiagram.variables[0].reference.blankId = 'unknown';
  await assert.rejects(
    reviseCourseProblems(db, 'course', { changes: [invalid], apply: true }),
    CourseProblemRevisionConflict,
  );
  assert.equal((await reviseCourseProblems(db, 'course', { changes: [change] })).updated, 0);
  assert.deepEqual(state.get(question.id), question);
  assert.equal(
    (await reviseCourseProblems(db, 'course', { changes: [change], apply: true })).updated,
    1,
  );
  const saved = state.get(question.id);
  assert.deepEqual(saved.gradingJson, question.gradingJson);
  assert.deepEqual(saved.publicContentJson.parts[1], question.publicContentJson.parts[1]);
  const updatedPart = saved.publicContentJson.parts[0];
  assert.equal(updatedPart.points, 2);
  assert.equal(updatedPart.content.blankLayout, 'figure');
  assert.deepEqual(updatedPart.content.assets, question.publicContentJson.parts[0].content.assets);
  assert.deepEqual(updatedPart.content.translations, translations);
  const shown = memoryDiagramQuestionView(updatedPart.content, 'zh-CN');
  assert.deepEqual(
    shown.content.assets.images.map((image) => image.id),
    ['other'],
  );
  assert.equal(shown.prompt, '补全内存图。');
  assert.equal(
    (await reviseCourseProblems(db, 'course', { changes: [change], apply: true })).unchanged,
    1,
  );
  assert.equal(version(), 2);
});
