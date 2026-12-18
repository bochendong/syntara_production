import assert from 'node:assert/strict';

// One page with real PDF offsets. The test injects the extractor result without contacting a model.
function exam() {
  const text = 'BT /F1 12 Tf 36 760 Td (1. 2+2? A.3 B.4) Tj 0 -24 Td (2. Compute 3+2.) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + text.length + ' >>\nstream\n' + text + '\nendstream',
  ];
  let content = '%PDF-1.4\n';
  let table = 'xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((value, i) => {
    table += String(content.length).padStart(10, '0') + ' 00000 n \n';
    content += i + 1 + ' 0 obj\n' + value + '\nendobj\n';
  });
  return Buffer.from(
    content +
      table +
      'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' +
      content.length +
      '\n%%EOF\n',
  );
}

export async function verifyProblemPdfDrafts({ db, teacher, student, jiti, root }) {
  const { problemDraftCommand } = await jiti.import(root + 'lib/server/problem-pdf-drafts.ts');
  const { stageContent, contentDrafts, undoContentDraft } = await jiti.import(
    root + 'lib/server/course-content-drafts.ts',
  );
  const { readNativeProblems } = await jiti.import(root + 'lib/server/native-problem-sync.ts');
  const { gradeLocalProblem } = await jiti.import(
    root + 'apps/native/src/data/local-problem-grading.ts',
  );
  const { id: courseId } = await db.course.create({
    data: { ownerId: teacher, name: 'PDF QA', tags: [] },
  });
  await db.courseEnrollment.create({ data: { userId: student, courseId } });
  const file = exam();
  const upload = {
    action: 'importProblemPdf',
    fileName: 'test.pdf',
    dataBase64: file.toString('base64'),
  };
  const choice = {
    draftId: 'one',
    title: 'Addition',
    type: 'choice',
    status: 'published',
    publicContent: {
      type: 'choice',
      stem: 'What is 2 + 2?',
      options: [
        { id: 'A', label: '3' },
        { id: 'B', label: '4' },
      ],
    },
    grading: { type: 'choice', correctOptionIds: ['B'] },
  };
  const second = {
    draftId: 'two',
    title: 'Compute',
    type: 'calculation',
    publicContent: { type: 'calculation', stem: 'Compute 3+2.' },
    grading: { type: 'calculation', referenceAnswer: '5', acceptedForms: ['5'] },
  };
  let calls = 0;
  const run = (payload, user = teacher) =>
    problemDraftCommand(
      db,
      user,
      { courseId, ...payload },
      new AbortController().signal,
      async (bytes) => {
        assert.deepEqual(bytes, file);
        calls++;
        return [choice, second, choice];
      },
    );
  const list = async () => (await run({ action: 'listProblemDrafts' })).items;
  const publish = (rows) =>
    run({
      action: 'publishProblemDrafts',
      selection: rows.map(({ id, updatedAt }) => ({ id, updatedAt })),
    });
  const visible = async () => (await readNativeProblems(db, student, courseId, null)).problems;
  await assert.rejects(run(upload, student), (e) => e.status === 403);
  await assert.rejects(run({ action: 'listProblemDrafts' }, student), (e) => e.status === 403);
  await assert.rejects(
    run({ ...upload, dataBase64: Buffer.from('fake data').toString('base64') }),
    (e) => e.status === 400,
  );
  assert.equal(calls, 0);
  assert.deepEqual(await run(upload), { inserted: 2, skipped: 1, replayed: false });
  assert.equal((await run({ ...upload, fileName: 'renamed.pdf' })).replayed, true);
  assert.equal(calls, 1);
  const [first, other] = await list();
  assert.equal(first.status, 'draft');
  assert.equal(first.sourceFileName, 'test.pdf');
  assert.equal(other.type, 'calculation');
  assert.deepEqual(await visible(), []);
  await stageContent(db, teacher, courseId, 'notes', null, {
    title: 'Pending',
    text: 'Keep this private.',
  });
  await assert.rejects(
    publish([{ ...first, updatedAt: first.updatedAt - 1 }]),
    (e) => e.status === 409,
  );
  await stageContent(db, teacher, courseId, 'problems', first.id, {
    draftRevision: first.updatedAt,
    title: 'Reviewed',
  });
  const reviewed = (await list()).find((row) => row.id === first.id);
  assert.equal((await publish([reviewed])).addedProblems, 1);
  const questions = await visible();
  assert.equal(questions.length, 1);
  assert.equal(questions[0].title, 'Reviewed');
  for (const option of ['A', 'B'])
    assert.equal(
      gradeLocalProblem(questions[0], { kind: 'choice', selectedOptionIds: [option] }).status,
      option === 'B' ? 'passed' : 'failed',
    );
  assert.equal((await list()).length, 1);
  assert.equal((await contentDrafts(db, courseId)).length, 2);
  assert.equal(await db.notebook.count({ where: { courseId } }), 0);
  await assert.rejects(publish([reviewed]), (e) => e.status === 409);
  await stageContent(db, teacher, courseId, 'problems', other.id, {
    grading: { type: 'calculation', acceptedForms: [] },
  });
  await assert.rejects(publish(await list()), (e) => e.status === 409);
  assert.equal((await visible()).length, 1);
  const [remaining] = await list();
  await assert.rejects(
    undoContentDraft(db, teacher, courseId, 'problems', remaining.id, remaining.updatedAt - 1),
    (e) => e.status === 409,
  );
  await undoContentDraft(db, teacher, courseId, 'problems', remaining.id, remaining.updatedAt);
  assert.deepEqual(await list(), []);
  assert.equal((await run(upload)).replayed, true);
  assert.equal(calls, 1);
  console.log(
    'PASS: PDF validation, course permissions, duplicate uploads, isolated drafts, selective publication and native grading.',
  );
}
