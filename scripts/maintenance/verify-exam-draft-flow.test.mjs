// SYNTARA_TEST_EXAM_POSTGRES=1 node --test scripts/maintenance/verify-exam-draft-flow.test.mjs
// Requires a generated Prisma client, PostgreSQL tools and pgvector.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from '@napi-rs/canvas';
import { createJiti } from 'jiti';
import sharp from 'sharp';
import { temporaryWorkspacePostgres } from './temporary-workspace-postgres.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const fileName = 'teacher-copy.pdf';
const courseId = 'exam-course';
const privateNote = 'EXAM_INTERNAL_NOTE';
const hiddenTest = 'EXAM_HIDDEN_CASE';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

function exam() {
  const pdf = new PDFDocument();
  const first = pdf.beginPage(400, 400);
  first.fillText('1. Which shape is shown in Diagram I? (4 marks)', 20, 24);
  first.fillText('A. Square     B. Triangle', 20, 44);
  first.fillStyle = '#0000ff';
  first.fillRect(60, 100, 80, 80);
  pdf.endPage();
  const second = pdf.beginPage(400, 400);
  second.fillText('2. Write double(n) to return twice the integer n. (9 marks)', 20, 24);
  pdf.endPage();
  return pdf.close();
}

// Only PDF transcription is substituted. The crop comes from the page, and
// the private Python tests must be executable at publication.
function extractedQuestions() {
  const figure = {
    type: 'choice',
    title: 'Shape identification',
    publicContent: {
      stem: 'Which shape is shown in Diagram I?',
      options: [
        { id: 'A', label: 'Square' },
        { id: 'B', label: 'Triangle' },
      ],
    },
    grading: { correctOptionIds: ['A'] },
    sourceMeta: {
      scaffoldIndex: 1,
      topLevelLabel: '1',
      marks: 4,
      pageStart: 1,
      pageEnd: 1,
      teacherNote: privateNote,
      visualRefs: ['Diagram I'],
      figureCrops: [{ page: 1, box: [100, 200, 400, 500] }],
    },
  };
  const code = {
    type: 'code',
    title: 'Doubling an integer',
    publicContent: {
      stem: 'Write double(n) to return twice the integer n.',
      starterCode: 'def double(n):\n    pass',
      publicTests: [
        { id: 'zero', expression: 'double(0)', expected: '0' },
        { id: 'positive', expression: 'double(3)', expected: '6' },
      ],
      sampleIO: [
        { input: 'double(0)', output: '0' },
        { input: 'double(3)', output: '6' },
      ],
    },
    grading: { solutionCode: 'def double(n):\n    return 2 * n' },
    secretJudge: {
      secretTestCode: [
        'import unittest',
        'from submission import double',
        'class ' + hiddenTest + '(unittest.TestCase):',
        '    def test_negative(self): self.assertEqual(double(-4), -8)',
        '    def test_one(self): self.assertEqual(double(1), 2)',
        '    def test_large(self): self.assertEqual(double(3000), 6000)',
      ].join('\n'),
    },
    sourceMeta: { scaffoldIndex: 2, topLevelLabel: '2', marks: 9, pageStart: 2, pageEnd: 2 },
  };
  // Return the wrong order to exercise the importer before testing persisted order.
  return [code, figure];
}

async function isolatedDatabase(t) {
  const previous = process.env;
  const secret = randomBytes(32).toString('hex');
  process.env = {
    PATH: previous.PATH,
    HOME: '/tmp',
    LC_ALL: 'C',
    TMPDIR: previous.TMPDIR || '/tmp',
    NODE_ENV: 'test',
    AUTH_SECRET: secret,
    NEXTAUTH_SECRET: secret,
    CHECKPOINT_DISABLE: '1',
  };
  t.after(() => {
    process.env = previous;
  });
  let db;
  const { sql, datasourceUrl } = temporaryWorkspacePostgres(t, () => db?.$disconnect());
  const socket = new URL(datasourceUrl).searchParams.get('host');
  assert.match(socket, /^\/tmp\/syn-workspace-/);
  process.env.HOME = socket;
  process.env.DATABASE_URL = datasourceUrl;
  sql('-c', 'CREATE EXTENSION vector');
  execFileSync(
    root + 'node_modules/.bin/prisma',
    ['db', 'push', '--skip-generate', '--schema', root + 'prisma/schema.prisma'],
    {
      cwd: root,
      env: process.env,
      stdio: 'pipe',
    },
  );
  const jiti = createJiti(import.meta.url, { alias: { '@': root } });
  const load = (name) => jiti.import(root + 'lib/server/' + name + '.ts');
  db = (await load('prisma-safe')).getOptionalPrisma();
  const [connection] = await db.$queryRaw`SELECT inet_server_addr() IS NULL AS local`;
  assert.equal(connection.local, true);
  await db.user.createMany({
    data: [
      { id: 'teacher', role: 'TEACHER', isActive: true },
      { id: 'student', role: 'USER', isActive: true },
    ],
  });
  await db.course.create({
    data: { id: courseId, ownerId: 'teacher', name: 'Shapes and numbers', tags: [] },
  });
  await db.courseEnrollment.create({ data: { userId: 'student', courseId } });
  return { db, load };
}

test(
  'PDF figure review gates the batch and preserves paper order, marks and hidden-test isolation',
  {
    skip: process.env.SYNTARA_TEST_EXAM_POSTGRES !== '1',
  },
  async (t) => {
    const noHttp = t.mock.fn(() => assert.fail('HTTP disabled in exam import tests'));
    t.mock.method(globalThis, 'fetch', noHttp);
    for (const transport of [http, https]) {
      t.mock.method(transport, 'request', noHttp);
      t.mock.method(transport, 'get', noHttp);
    }
    const { db, load } = await isolatedDatabase(t);
    const { problemDraftCommand } = await load('problem-pdf-drafts');
    const { contentDrafts, stageContent } = await load('course-content-drafts');
    const { readNativeProblems } = await load('native-problem-sync');
    const { normalizeCandidateDraft } = await load('notebook-problems/import.core.drafts');
    const { alignExamBatch, ensureImportedDraftAnswers, ensureImportedCodeDraftsJudgeReady } =
      await load('notebook-problems/import.core.llm');
    const bytes = exam();
    const digest = sha(bytes);
    const readPdf = t.mock.fn(async (input) => {
      assert.equal(sha(input), digest);
      const plan = [1, 2].map((index) => ({ index, subparts: [] }));
      const drafts = alignExamBatch(extractedQuestions(), plan).map((raw) =>
        normalizeCandidateDraft(raw, 'pdf'),
      );
      const answered = await ensureImportedDraftAnswers({ drafts, language: 'en-US' });
      const checked = await ensureImportedCodeDraftsJudgeReady({
        drafts: answered.drafts,
        language: 'en-US',
      });
      assert.equal(checked.drafts[1].sourceMeta.codeVerification.passed, true);
      // A layout edit must not replace verification metadata by running Python again.
      checked.drafts[1].sourceMeta.codeVerification.runId = 'original-check';
      return checked.drafts;
    });
    const run = (body, actor = 'teacher', client = db) =>
      problemDraftCommand(
        client,
        actor,
        { courseId, ...body },
        new AbortController().signal,
        readPdf,
      );
    const upload = { action: 'importProblemPdf', fileName, dataBase64: bytes.toString('base64') };
    const list = async () => (await run({ action: 'listProblemDrafts' })).items;
    const publish = (rows, actor, client) =>
      run(
        {
          action: 'publishProblemDrafts',
          selection: rows.map(({ id, updatedAt }) => ({ id, updatedAt })),
        },
        actor,
        client,
      );
    const student = () => readNativeProblems(db, 'student', courseId, null);
    const rejected = (promise, status) =>
      assert.rejects(promise, (error) => error.status === status);

    await rejected(run(upload, 'student'), 403);
    assert.equal(readPdf.mock.callCount(), 0);
    assert.deepEqual(await run(upload), { inserted: 2, skipped: 0, replayed: false });
    assert.equal((await run({ ...upload, fileName: 'renamed.pdf' })).replayed, true);
    await rejected(run({ action: 'listProblemDrafts' }, 'student'), 403);
    const pending = await list();
    assert.deepEqual(
      pending.map((row) => [
        row.pdfIndex,
        row.sourceLabel,
        row.pageStart,
        row.pageEnd,
        row.sourceMarks,
        row.reviewFigures,
      ]),
      [
        [1, '1', 1, 1, 4, true],
        [2, '2', 2, 2, 9, false],
      ],
    );
    const [figure, code] = pending;
    assert.equal(figure.publicContent.handoutAnswerSize, 'small');
    assert.equal(code.publicContent.handoutAnswerSize, 'large');
    assert.equal(figure.pdfDigest, digest);
    assert.equal(figure.warnings.length, 1);
    assert.deepEqual(code.warnings, []);
    const [image] = figure.publicContent.assets.images;
    assert.equal(image.pageNumber, 1);
    assert.equal(image.role, 'question');
    const center = await sharp(Buffer.from(image.src.split(',')[1], 'base64'))
      .extract({
        left: Math.floor(image.width / 2),
        top: Math.floor(image.height / 2),
        width: 1,
        height: 1,
      })
      .removeAlpha()
      .raw()
      .toBuffer();
    assert.deepEqual([...center], [0, 0, 255]);
    assert.deepEqual((await student()).problems, []);
    await rejected(publish(pending, 'student'), 403);
    await rejected(publish(pending), 409);
    assert.equal(await db.notebookProblem.count({ where: { courseId } }), 0);
    assert.deepEqual((await student()).problemIds, []);

    const save = (actor, row, change) =>
      db.$transaction((tx) =>
        stageContent(tx, actor, courseId, 'problems', row.id, {
          draftRevision: row.updatedAt,
          ...change,
        }),
      );
    const confirmation = { confirmFigures: true };
    const rawPayload = async (id) =>
      (await contentDrafts(db, courseId)).find((row) => row.targetId === id).payload;
    const beforeFigure = await rawPayload(figure.id);
    const beforeCode = await rawPayload(code.id);
    assert.equal(beforeCode.sourceMeta.codeVerification.runId, 'original-check');
    const medium = { ...figure.publicContent, handoutAnswerSize: 'medium' };
    const resize = { publicContent: medium };
    await rejected(save('student', figure, resize), 403);
    await rejected(save('teacher', figure, { ...resize, draftRevision: undefined }), 400);
    await rejected(save('teacher', figure, { ...resize, ...confirmation }), 400);
    await rejected(save('teacher', figure, { ...resize, title: 'Unexpected edit' }), 400);
    for (const forged of [
      { stem: 'Changed question' },
      { assets: {} },
      { handoutAnswerSize: 'oversized' },
    ]) {
      await rejected(save('teacher', figure, { publicContent: { ...medium, ...forged } }), 400);
    }
    assert.deepEqual(await list(), pending);
    await save('teacher', figure, resize);
    const auto = { ...code.publicContent, handoutAnswerSize: 'auto' };
    await save('teacher', code, { publicContent: auto });
    const [resized, resizedCode] = await list();
    assert.deepEqual(await rawPayload(figure.id), { ...beforeFigure, publicContentJson: medium });
    assert.deepEqual(await rawPayload(code.id), { ...beforeCode, publicContentJson: auto });
    assert.equal(resized.reviewFigures, true);
    assert.deepEqual(resized.warnings, figure.warnings);
    assert.deepEqual(resized.grading, figure.grading);
    assert.deepEqual(resizedCode.grading, code.grading);
    await rejected(save('teacher', figure, confirmation), 409);
    await rejected(save('teacher', code, { publicContent: code.publicContent }), 409);
    await rejected(publish([resized]), 409);
    assert.equal((await run(upload)).replayed, true);
    const editor = { publicContent: resized.publicContent, grading: resized.grading };
    await rejected(save('teacher', resized, { ...editor, ...confirmation }), 400);
    await rejected(save('teacher', resized, { ...confirmation, draftRevision: undefined }), 400);
    await rejected(save('student', resized, confirmation), 403);
    // A metadata edit cannot substitute for reviewing the figure and answer.
    const title = 'Identify the blue shape';
    await save('teacher', resized, { title, ...editor });
    const edited = await list();
    assert.equal(edited[0].reviewFigures, true);
    await rejected(publish([edited[0]]), 409);
    await rejected(save('teacher', resized, confirmation), 409);
    await save('teacher', edited[0], confirmation);
    await rejected(save('teacher', edited[0], confirmation), 409);
    await rejected(publish(edited), 409);
    const reviewed = await list();
    assert.equal(reviewed[0].reviewFigures, false);
    assert.deepEqual(reviewed[0].warnings, []);
    assert.deepEqual((await student()).problems, []);
    // "Ready for release" is still a private draft. The teacher can change
    // its layout without publishing it or losing the earlier figure review.
    await save('teacher', reviewed[0], { status: 'published', ...editor });
    const [ready] = await list();
    assert.equal(ready.status, 'published');
    await save('teacher', ready, { publicContent: { ...medium, handoutAnswerSize: 'large' } });
    const [adjusted] = await list();
    assert.equal(adjusted.status, 'published');
    assert.equal(adjusted.publicContent.handoutAnswerSize, 'large');
    assert.equal(adjusted.reviewFigures, false);
    await save('teacher', adjusted, resize);
    assert.deepEqual((await student()).problems, []);
    // Interleave a second writer after verification but before the course
    // lock. Keep the timestamp unchanged to exercise the full snapshot check.
    const beforeTransaction = (hook) =>
      new Proxy(db, {
        get(target, key, receiver) {
          if (key !== '$transaction') return Reflect.get(target, key, receiver);
          return async (...args) => {
            await hook();
            return target.$transaction(...args);
          };
        },
      });
    const replacePayload = async (targetId, payload) => {
      const { count } = await db.courseContentDraft.updateMany({
        where: { courseId, kind: 'problems', targetId },
        data: { payload },
      });
      assert.equal(count, 1);
    };
    const selection = await list();
    const layout = await rawPayload(figure.id);
    const executable = await rawPayload(code.id);
    const invalid = {
      ...executable,
      secretJudge: {
        ...executable.secretJudge,
        secretTestCode: executable.secretJudge.secretTestCode.replace(
          'double(-4), -8',
          'double(-4), 7',
        ),
      },
    };
    assert.notDeepEqual(invalid, executable);
    await t.test(
      'losing the teacher role before the lock prevents a release by the owner',
      async () => {
        const setRole = (role) => db.user.update({ where: { id: 'teacher' }, data: { role } });
        const race = beforeTransaction(() => setRole('USER'));
        await rejected(publish([selection[0]], 'teacher', race), 403);
        assert.deepEqual((await student()).problems, []);
        await setRole('TEACHER');
      },
    );
    await t.test('a same-revision edit to the answer area cancels publication', async () => {
      const changed = {
        ...layout,
        publicContentJson: { ...layout.publicContentJson, handoutAnswerSize: 'small' },
      };
      const race = beforeTransaction(() => replacePayload(figure.id, changed));
      await rejected(publish([selection[0]], 'teacher', race), 409);
      assert.equal((await list())[0].updatedAt, selection[0].updatedAt);
      assert.deepEqual(await rawPayload(figure.id), changed);
      assert.deepEqual((await student()).problems, []);
      await replacePayload(figure.id, layout);
    });
    await t.test(
      'private tests cannot change after verification or reuse a stale pass',
      async () => {
        const race = beforeTransaction(() => replacePayload(code.id, invalid));
        await assert.rejects(
          publish(selection, 'teacher', race),
          (error) => error.status === 409 && error.message.includes('选中的草稿已变化'),
        );
        assert.equal((await list())[1].updatedAt, selection[1].updatedAt);
        assert.deepEqual(await rawPayload(code.id), invalid);
        const noLock = beforeTransaction(() =>
          assert.fail('Failed reference tests must not lock the course'),
        );
        await rejected(publish(selection, 'teacher', noLock), 409);
        assert.equal(await db.notebookProblem.count({ where: { courseId } }), 0);
        assert.deepEqual((await student()).problems, []);
        await replacePayload(code.id, executable);
      },
    );
    const release = await publish((await list()).reverse());
    assert.equal(release.addedProblems, 2);
    assert.deepEqual(await list(), []);
    const synced = await student();
    assert.deepEqual(
      synced.problems.map((p) => [p.id, p.order, p.sourceQuestion, p.sourceMarks, p.status]),
      [
        [figure.id, 0, '1', 4, 'published'],
        [code.id, 1, '2', 9, 'published'],
      ],
    );
    assert.equal(synced.problems[0].title, title);
    assert.equal(synced.problems[0].publicContent.handoutAnswerSize, 'medium');
    assert.equal(synced.problems[1].publicContent.handoutAnswerSize, 'auto');
    assert.deepEqual(synced.problems[0].publicContent.assets.images, [image]);
    assert.equal(synced.problems[1].publicContent.secretConfigPresent, true);

    // Verify both sentinels really persisted before checking student transport.
    const record = await db.notebookProblem.findUniqueOrThrow({ where: { id: figure.id } });
    assert.equal(record.sourceMeta.teacherNote, privateNote);
    const secretRow = await db.notebookProblemSecret.findUniqueOrThrow({
      where: { problemId: code.id },
    });
    assert.ok(secretRow.secretJudgeJson.secretTestCode.includes(hiddenTest));
    const payload = JSON.stringify(synced);
    for (const value of [
      privateNote,
      hiddenTest,
      fileName,
      digest,
      'sourceMeta',
      'sourceFileName',
      'codeVerification',
      'visualRefs',
      'secretJudge',
      'secretTestCode',
      'figureCrops',
    ]) {
      assert.ok(!payload.includes(value), 'Student sync exposed ' + value);
    }
    await rejected(publish(reviewed), 409);
    assert.equal((await run(upload)).replayed, true);
    assert.equal(readPdf.mock.callCount(), 1);
    assert.equal(noHttp.mock.callCount(), 0);
  },
);
