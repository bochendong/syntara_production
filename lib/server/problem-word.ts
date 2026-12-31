import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import type { Prisma, PrismaClient } from './generated-prisma';
import { CourseAdmissionError } from './course-admissions';
import { requireWorkspaceAccess } from './workspace-files/access';
import { visibleProblemWhere } from './native-problem-sync';
import { WorkspaceApiError } from './workspace-files/errors';
import { wordIndexSchema, type ProblemWord } from '../problem-bank/word-source';

const bucket = 'problemWord';
function documentKey(courseId: string, id: string, source: string) {
  return createHash('sha256')
    .update(JSON.stringify([bucket, courseId, id, source]))
    .digest('hex');
}

// Called after stageContent authorizes the writer, in the same transaction.
// A new draft never overwrites the document of the published question.
export async function storeProblemWord(
  tx: Prisma.TransactionClient,
  courseId: string,
  id: string,
  source: string,
  file: ProblemWord,
) {
  const bytes = Buffer.from(file.docx, 'base64');
  const zip = await JSZip.loadAsync(bytes).catch(() => null);
  if (
    bytes.length > 10 * 1024 * 1024 ||
    !zip?.file('word/document.xml') ||
    Object.keys(zip.files).some((name) => /vbaProject|^word\/(activeX|embeddings)\//i.test(name))
  )
    throw new CourseAdmissionError(400, '题目 Word 文件无效或包含不支持的嵌入对象。');
  await tx.nativeWorkspaceFile.create({
    data: {
      key: documentKey(courseId, id, source),
      courseId,
      id,
      bucket,
      ownerId: null,
      metadata: file.index,
      data: Uint8Array.from(bytes),
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    },
  });
}

export async function readStoredProblemWord(
  db: PrismaClient,
  userId: string,
  courseId: string,
  id: string,
  source: string,
): Promise<ProblemWord> {
  const writer = await requireWorkspaceAccess(db, userId, { courseId, accountId: userId }).catch(
    (error) => {
      if (error instanceof WorkspaceApiError)
        throw new CourseAdmissionError(403, '没有课程访问权限。');
      throw error;
    },
  );
  const missing = new CourseAdmissionError(404, '题目原稿不可用，请刷新题库。');
  if (!writer) {
    const visible = await visibleProblemWhere(db, userId, courseId);
    if (
      !visible ||
      !(await db.notebookProblem.findFirst({
        where: {
          ...visible,
          id,
          courseId,
          status: 'published',
          publicContentJson: { path: ['wordSource'], equals: source },
        },
        select: { id: true },
      }))
    )
      throw missing;
  }
  const file = await db.nativeWorkspaceFile.findUnique({
    where: { key: documentKey(courseId, id, source), bucket, courseId, id, deleted: false },
    select: { metadata: true, data: true },
  });
  if (!file?.data) throw missing;
  return {
    index: wordIndexSchema.parse(file.metadata),
    docx: Buffer.from(file.data).toString('base64'),
  };
}

// A copied course has its own storage and access boundary.
export async function copyProblemWord(
  tx: Prisma.TransactionClient,
  from: string,
  id: string,
  to: string,
  copyId: string,
  source: string,
) {
  const file = await tx.nativeWorkspaceFile.findUniqueOrThrow({
    where: { key: documentKey(from, id, source), bucket, courseId: from, id, deleted: false },
    select: { metadata: true, data: true, sha256: true, size: true },
  });
  await tx.nativeWorkspaceFile.create({
    data: {
      ...file,
      metadata: wordIndexSchema.parse(file.metadata),
      key: documentKey(to, copyId, source),
      courseId: to,
      id: copyId,
      bucket,
      ownerId: null,
    },
  });
}
