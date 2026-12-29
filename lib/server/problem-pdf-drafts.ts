import { paperMarks } from '@/lib/problem-bank/paper-marks';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { courseProblemDedupeKey } from '@/features/problems/domain/problem-dedupe';
import { withExamAnswerSizes } from '@/lib/problem-bank/exam-answer-size';
import {
  notebookProblemImportDraftSchema,
  type NotebookProblemImportDraft,
} from '@/lib/problem-bank/schema';
import { attachExamFigures } from './notebook-problems/exam-figures';
import { lockAdmissionCourse, requireCourseMaterialWriter } from './course-admissions';
import { contentDrafts, examFigureReviewWarning } from './course-content-drafts';
import { assertUserHasCredits } from './credits';
import { WorkspaceApiError } from './native-workspace-files';
import { pdfFileClient, uploadTemporaryPdf } from './native-handout';
import {
  draftHasCompleteAnswer,
  llmExtractProblemDraftsFromOpenAIFile,
} from './notebook-problems/import.core.llm';
import { normalizeDraftForPersistence } from './notebook-problems/service';
import { toPrismaJson } from './prisma-json';
import type { DbClient, RootDbClient } from './repositories/types';
import { withRequestContext } from './request-context';
import { resolveModel } from './resolve-model';
import { releaseCourseVersion } from './store-course-layers';
import { getSystemLLMRuntimeConfig } from './system-llm-config';

const limit = 10 * 1024 * 1024;
const scope = z.object({ courseId: z.string().trim().min(1).max(200) });
const command = z.discriminatedUnion('action', [
  scope.extend({ action: z.literal('listProblemDrafts') }).strict(),
  scope
    .extend({
      action: z.literal('importProblemPdf'),
      fileName: z
        .string()
        .trim()
        .max(240)
        .regex(/\.pdf$/i),
      dataBase64: z
        .string()
        .min(8)
        .max(Math.ceil(limit / 3) * 4),
    })
    .strict(),
  scope
    .extend({
      action: z.literal('publishProblemDrafts'),
      selection: z
        .array(
          z
            .object({ id: z.string().min(1).max(200), updatedAt: z.number().int().positive() })
            .strict(),
        )
        .min(1)
        .max(100),
    })
    .strict(),
]);

async function requireTeacher(db: DbClient, userId: string, courseId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (user?.role !== 'TEACHER' && user?.role !== 'ADMIN')
    throw new WorkspaceApiError(403, '只有课程老师和管理员可以管理题目草稿。');
  await requireCourseMaterialWriter(db, userId, courseId);
}

async function alreadyImported(db: DbClient, courseId: string, digest: string) {
  const staged = await db.courseContentDraft.findFirst({
    where: {
      courseId,
      kind: 'problems',
      payload: { path: ['sourceMeta', 'pdfDigest'], equals: digest },
    },
    select: { targetId: true },
  });
  return (
    !!staged ||
    !!(await db.notebookProblem.findFirst({
      where: { courseId, ownerId: null, sourceMeta: { path: ['pdfDigest'], equals: digest } },
      select: { id: true },
    }))
  );
}

async function extract(bytes: Buffer, userId: string, courseId: string, signal: AbortSignal) {
  const config = await getSystemLLMRuntimeConfig();
  if (!config.apiKey) throw new WorkspaceApiError(400, '平台还没有配置 AI 服务。');
  try {
    await assertUserHasCredits(userId);
  } catch {
    throw new WorkspaceApiError(403, '暂时无法使用 AI，请检查账号额度。');
  }
  const { model } = await resolveModel({}, { useOpenAIResponses: true });
  const client = pdfFileClient(config);
  const fileName = 'questions.pdf';
  const fileId = await uploadTemporaryPdf(client, bytes, signal, fileName);
  try {
    const result = await withRequestContext(
      {
        route: '/api/native/v1/workspace-files',
        userId,
        courseId,
        operationCode: 'problem_bank_import_pdf',
        serviceLabel: 'PDF 题目识别',
      },
      () =>
        llmExtractProblemDraftsFromOpenAIFile({
          model,
          fileId,
          fileName,
          mimeType: 'application/pdf',
          source: 'pdf',
          language: 'zh-CN',
        }),
    );
    // Only attach pixels from this upload. A generated URL, including a
    // guessed URL for a missing figure, is not evidence from the paper.
    for (const draft of result.drafts) {
      const content = draft.publicContent;
      if (content.type === 'multipart') {
        for (const part of content.parts) delete part.content.assets;
      }
      delete content.assets;
    }
    return result.drafts;
  } finally {
    await client.files
      .del(fileId, { timeout: 10000 })
      .catch(() => console.warn('Question PDF cleanup deferred to expiry'));
  }
}

const replay = { inserted: 0, skipped: 0, replayed: true };

export async function problemDraftCommand(
  db: RootDbClient,
  userId: string,
  body: unknown,
  signal: AbortSignal,
  readPdf: typeof extract = extract,
) {
  const parsed = command.safeParse(body);
  if (!parsed.success)
    throw new WorkspaceApiError(400, '请检查课程、选题或 PDF 文件（最多 10 MB）。');
  const input = parsed.data;
  const { courseId } = input;
  await requireTeacher(db, userId, courseId);
  if (input.action === 'listProblemDrafts') {
    const drafts = (await contentDrafts(db, courseId)).filter(
      (row) => row.kind === 'problems' && row.operation === 'save' && !row.baseUpdatedAt,
    );
    return {
      items: drafts
        .map(({ targetId, updatedAt, payload: p }) => {
          const meta = p.sourceMeta as
            | {
                sourceFileName?: string;
                pdfIndex?: number;
                pageStart?: number;
                pageEnd?: number;
                pdfDigest?: string;
                topLevelLabel?: string;
                marks?: number;
              }
            | undefined;
          return {
            id: targetId,
            courseId,
            title: p.title,
            type: p.type,
            status: p.status,
            difficulty: p.difficulty,
            tags: p.tags,
            chapterId: p.chapterId ?? null,
            notebookId: p.notebookId ?? null,
            publicContent: p.publicContentJson,
            grading: p.gradingJson,
            createdAt: updatedAt.getTime(),
            updatedAt: updatedAt.getTime(),
            order: p.order,
            sourceFileName: meta?.sourceFileName,
            pdfIndex: meta?.pdfIndex,
            pdfDigest: meta?.pdfDigest,
            pageStart: typeof meta?.pageStart === 'number' ? meta.pageStart : undefined,
            pageEnd: typeof meta?.pageEnd === 'number' ? meta.pageEnd : undefined,
            sourceLabel: typeof meta?.topLevelLabel === 'string' ? meta.topLevelLabel : undefined,
            ...paperMarks(p.source, p.sourceMeta, p.publicContentJson),
            reviewFigures: p.importWarnings?.includes(examFigureReviewWarning) ?? false,
            warnings: p.importWarnings ?? [],
          };
        })
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    };
  }
  if (input.action === 'publishProblemDrafts') {
    return releaseCourseVersion(db, courseId, userId, undefined, input.selection);
  }
  const bytes = Buffer.from(input.dataBase64, 'base64');
  if (
    bytes.length > limit ||
    bytes.toString('base64') !== input.dataBase64 ||
    !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))
  )
    throw new WorkspaceApiError(400, '文件不是有效的 PDF，请重新选择。');
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (await alreadyImported(db, courseId, digest)) return replay;
  let pages: number;
  try {
    const { getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    pages = pdf.numPages;
    await pdf.destroy();
    if (!pages || pages > 60)
      throw new WorkspaceApiError(400, '请按章节拆分，每份 PDF 最多 60 页。');
  } catch (error) {
    if (error instanceof WorkspaceApiError) throw error;
    throw new WorkspaceApiError(400, '无法读取 PDF，请检查文件是否损坏或加密。');
  }
  const extracted = await readPdf(bytes, userId, courseId, signal);
  if (!extracted.length)
    throw new WorkspaceApiError(400, '没有识别出题目，请检查 PDF 的清晰度和内容。');
  if (extracted.length > 100) throw new WorkspaceApiError(400, '每份最多导入 100 题，请拆分 PDF。');
  const drafts = await attachExamFigures(
    bytes,
    extracted.map((draft) => notebookProblemImportDraftSchema.parse(draft)),
    pages,
    signal,
  );
  const normalized = drafts.map((draft, index) => {
    const { pageStart, pageEnd } = draft.sourceMeta;
    const validPage = (v: unknown): v is number =>
      typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= pages;
    const start = validPage(pageStart) ? pageStart : undefined;
    const end = validPage(pageEnd) && (!start || pageEnd >= start) ? pageEnd : undefined;
    const sourceMeta = { ...draft.sourceMeta, pageStart: start, pageEnd: end };
    const content = withExamAnswerSizes(draft.publicContent);
    const controls = [
      content,
      ...(content.type === 'multipart' ? content.parts.map((p) => p.content) : []),
    ];
    const cropped = controls.some((control) =>
      control.assets?.images.some((image) => image.sourceImageId?.startsWith('exam-crop-')),
    );
    // Missing-context diagnostics run before visual attachment. Recompute
    // them now without discarding other extraction or execution findings.
    const validationErrors = cropped
      ? draft.validationErrors.filter(
          (issue) => issue !== '缺少图表上下文' && issue !== '缺少被引用的表格上下文',
        )
      : [...draft.validationErrors];
    if (cropped) validationErrors.push(examFigureReviewWarning);
    if ((pageStart != null && !start) || (pageEnd != null && !end))
      validationErrors.push('识别的页码与原卷不符，请核对题目范围。');
    if (
      Array.isArray(draft.sourceMeta.visualRefs) &&
      draft.sourceMeta.visualRefs.length &&
      !controls.some(
        (control) =>
          control.assets?.images.some((image) => image.role !== 'explanation') ||
          control.memoryDiagram,
      )
    ) {
      validationErrors.push('原题引用了图形，请对照原卷补充必要的题图。');
    }
    return normalizeDraftForPersistence(
      {
        ...draft,
        publicContent: content,
        sourceMeta,
        validationErrors,
        source: 'pdf',
        notebookId: null,
        status: 'draft',
      },
      index,
    );
  });
  return db.$transaction(async (tx) => {
    await lockAdmissionCourse(tx, courseId);
    await requireTeacher(tx, userId, courseId);
    if (await alreadyImported(tx, courseId, digest)) return replay;
    const pending = (await contentDrafts(tx, courseId)).filter((row) => row.kind === 'problems');
    const existing = await tx.notebookProblem.findMany({
      where: { courseId, dedupeKey: { in: normalized.map(courseProblemDedupeKey) } },
      select: { dedupeKey: true },
    });
    const keys = new Set([
      ...pending.map((row) => row.payload.dedupeKey),
      ...existing.map((row) => row.dedupeKey),
    ]);
    const last = await tx.notebookProblem.aggregate({
      where: { courseId, ownerId: null },
      _max: { order: true },
    });
    let order = Math.max(last._max.order ?? -1, ...pending.map((row) => row.payload.order ?? -1));
    const rows = normalized.flatMap((draft: NotebookProblemImportDraft, index) => {
      const dedupeKey = courseProblemDedupeKey(draft);
      if (keys.has(dedupeKey)) return [];
      keys.add(dedupeKey);
      const importWarnings = [...draft.validationErrors];
      if (!draftHasCompleteAnswer(draft)) importWarnings.push('请核对并补全参考答案。');
      const payload = {
        title: draft.title,
        type: draft.type,
        status: 'draft',
        source: 'pdf',
        difficulty: draft.difficulty,
        tags: draft.tags,
        points: draft.points,
        order: ++order,
        publicContentJson: draft.publicContent,
        gradingJson: draft.grading,
        secretJudge: draft.secretJudge,
        dedupeKey,
        importWarnings,
        sourceMeta: {
          ...draft.sourceMeta,
          sourceFileName: input.fileName,
          pdfDigest: digest,
          pdfIndex: index + 1,
        },
      };
      return [
        {
          courseId,
          kind: 'problems',
          targetId: randomUUID(),
          operation: 'save',
          payload: toPrismaJson(payload),
        },
      ];
    });
    if (rows.length) await tx.courseContentDraft.createMany({ data: rows });
    return { inserted: rows.length, skipped: drafts.length - rows.length, replayed: false };
  });
}
