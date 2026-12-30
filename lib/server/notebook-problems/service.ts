import { requireCourseMaterialWriter } from '@/lib/server/course-admissions';
import { problemContentReadinessErrors } from '@/lib/problem-bank/content-readiness';
import { isRacketLanguage } from '@/lib/problem-bank/racket-editor';
import { codePartErrorPrefix } from '@/lib/problem-bank/code-readiness';
import { multipartCodePartDrafts } from '@/lib/problem-bank/multipart';
import { enqueueJob } from '@/features/background-jobs/server/store';
import { Prisma } from '@/lib/server/generated-prisma';
import { courseProblemDedupeKey } from '@/features/problems/domain/problem-dedupe';
import { prisma } from '@/lib/server/prisma';
import { toPrismaJson, toPrismaNullableJson } from '@/lib/server/prisma-json';
import { problemLayerWhere } from '@/lib/server/store-course-layers';
import { recordProblemAttemptMemorySignal } from '@/lib/server/problem-attempt-memory-signals';
import { awardBrawlPracticePoints } from '@/lib/server/brawl-practice-points';
import {
  buildLegacyProblemDraftsFromScene,
  codeDraftReadinessErrors,
  notebookProblemAttemptRecordSchema,
  notebookProblemDifficultySchema,
  notebookProblemGradingSchema,
  notebookProblemImportDraftSchema,
  notebookProblemPublicContentSchema,
  notebookProblemRecordSchema,
  notebookProblemStatusSchema,
  type NotebookProblemAttemptAnswer,
  type NotebookProblemAttemptRecord,
  type NotebookProblemAttemptResult,
  type NotebookProblemImportDraft,
  type NotebookProblemRecord,
  type NotebookProblemSecretJudge,
  type NotebookProblemSummary,
  withoutCodeReadinessErrors,
} from '@/lib/problem-bank';
import type { Scene } from '@/lib/types/stage';
import { findCourseAccess } from '@/lib/server/repositories/course-enrollment-repository';
import { refreshCourseSummaryFields } from '@/lib/server/repositories/notebook-repository';
import { verifyCodeBlankDraft, verifyNotebookCodeDraftReferenceAnswer } from './judge';
import { normalizeDraftMathFields } from './import.core.drafts';
import { STANDARD_PROBLEM_POINTS } from '@/lib/problem-bank/scoring-policy';
import {
  assertStagingProblemImportOperator,
  type StagingProblemImportOperator,
} from '@/lib/server/course-problem-import-operator';
import {
  assertCourseProblemImportAdmin,
  type CourseProblemImportAdmin,
} from '@/lib/server/course-problem-import-admin';
import {
  assertCourseProblemImportGrant,
  type CourseProblemImportGrant,
} from '@/lib/server/course-problem-import-grant';
import {
  type ProblemRow,
  type ProblemAttemptRow,
  type ProblemWithSecretRow,
  type NotebookProblemSummaryForUser,
  type NotebookProblemRecordForOwner,
  mapProblemRow,
  latestAttemptFromProgress,
  listLatestAttemptsForUser,
  loadProblemsWithNotebook,
} from './problem-rows';
import {
  type ProblemCourseSummaryRow,
  type CourseProblemPageFilters,
  type CourseProblemPageResult,
  loadCourseProblemsForUserFast,
  loadCourseProblemBankStatsForUser,
} from './course-problem-queries';
import {
  requireNotebookOwnership,
  requireNotebookReadAccess,
  requireCourseOwnership,
  requireCourseReadAccess,
  listOwnedCourseNotebooks,
} from './problem-access';

export type {
  CourseProblemPageFilters,
  CourseProblemPageResult,
  CourseProblemBankAggregateStats,
} from './course-problem-queries';
export {
  REVIEW_PROBLEM_CANDIDATE_LIMIT,
  REVIEW_PROBLEM_DETAIL_LIMIT,
  type ReviewProblemCandidate,
  type ReviewProblemDetail,
  listReviewProblemCandidatesForUser,
  listReviewProblemDetailsByIdsForUser,
} from './review-problem-queries';
export { requireCourseOwnership } from './problem-access';

const prismaDb = prisma;

export type ProblemDraftWriteSummary = {
  requestedCount: number;
  insertedProblemIds: string[];
  reusedProblemIds: string[];
  skippedDraftIds: string[];
  reusedDrafts: Array<{
    draftId: string;
    existingProblemId: string;
    dedupeKey: string;
  }>;
};

export type CourseProblemDraftWriteResult = {
  problems: NotebookProblemSummaryForUser[];
  writeSummary: ProblemDraftWriteSummary;
};

export type NotebookProblemDraftWriteResult = {
  problems: NotebookProblemSummaryForUser[];
  writeSummary: ProblemDraftWriteSummary;
};

export class DuplicateCourseProblemError extends Error {
  readonly code = 'COURSE_PROBLEM_DUPLICATE';

  constructor(readonly existingProblemId: string) {
    super('This course already contains the same problem.');
    this.name = 'DuplicateCourseProblemError';
  }
}

type PreparedPublishProblemWrite = {
  id: string;
  status: NotebookProblemImportDraft['status'];
  tags: string[];
  publicContentJson: ReturnType<typeof toPrismaJson>;
  gradingJson: ReturnType<typeof toPrismaJson>;
  sourceMeta: ReturnType<typeof toPrismaNullableJson>;
  secretJudgeJson?: ReturnType<typeof toPrismaJson>;
};

export type PublishProblemBankResult = {
  totalCount: number;
  publishedCount: number;
  skippedCount: number;
};

export type CourseProblemListSummary = {
  id: string;
  courseId: string | null;
  notebookId: string | null;
  notebookName?: string;
  chapterId: string | null;
  chapterName?: string;
  title: string;
  type: string;
  status: string;
  tags: string[];
  difficulty: string;
  updatedAt: number;
  latestAttempt: {
    id: string;
    status: string;
    score: number | null;
    createdAt: number;
  } | null;
};

const PUBLISH_PROBLEM_WRITE_BATCH_SIZE = 40;

const problemAttemptWriteSchema = notebookProblemAttemptRecordSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

function mapAttemptRow(row: ProblemAttemptRow): NotebookProblemAttemptRecord {
  return notebookProblemAttemptRecordSchema.parse({
    id: row.id,
    problemId: row.problemId,
    userId: row.userId,
    kind: row.kind,
    status: row.status,
    score: row.score,
    answer: row.answerJson,
    result: row.resultJson ?? undefined,
    activeDurationMs: row.activeDurationMs,
    timingSource: row.timingSource,
    classSessionId: row.classSessionId ?? null,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  });
}

function buildPublishDraftFromRow(row: ProblemWithSecretRow): NotebookProblemImportDraft {
  return notebookProblemImportDraftSchema.parse({
    draftId: row.id,
    notebookId: row.notebookId,
    title: row.title,
    type: row.type,
    status: 'published',
    source: row.source,
    points: row.points,
    tags: row.tags ?? [],
    difficulty: row.difficulty,
    publicContent: row.publicContentJson,
    grading: row.gradingJson,
    secretJudge: row.secret?.secretJudgeJson as NotebookProblemSecretJudge | undefined,
    sourceMeta: row.sourceMeta ?? {},
    validationErrors: [],
  });
}

async function prepareProblemRowsForPublish(rows: ProblemWithSecretRow[]): Promise<{
  result: PublishProblemBankResult;
  writes: PreparedPublishProblemWrite[];
}> {
  const result: PublishProblemBankResult = {
    totalCount: rows.length,
    publishedCount: 0,
    skippedCount: 0,
  };
  const writes: PreparedPublishProblemWrite[] = [];

  for (const row of rows) {
    const verifiedDraft = await withCodeReferenceVerification(buildPublishDraftFromRow(row));
    const normalizedDraft = normalizeDraftForPersistence(verifiedDraft, row.order);
    if (normalizedDraft.status === 'published') {
      if (row.status !== 'published') result.publishedCount += 1;
    } else {
      result.skippedCount += 1;
    }

    writes.push({
      id: row.id,
      status: normalizedDraft.status,
      tags: normalizedDraft.tags,
      publicContentJson: toPrismaJson(normalizedDraft.publicContent),
      gradingJson: toPrismaJson(normalizedDraft.grading),
      sourceMeta: toPrismaNullableJson(normalizedDraft.sourceMeta),
      secretJudgeJson: normalizedDraft.secretJudge
        ? toPrismaJson(normalizedDraft.secretJudge)
        : undefined,
    });
  }

  return { result, writes };
}

async function writePreparedProblemPublishBatch(writes: PreparedPublishProblemWrite[]) {
  const operations: Prisma.PrismaPromise<unknown>[] = [];

  for (const write of writes) {
    operations.push(
      prismaDb.notebookProblem.update({
        where: { id: write.id },
        data: {
          status: write.status,
          tags: write.tags,
          publicContentJson: write.publicContentJson,
          gradingJson: write.gradingJson,
          sourceMeta: write.sourceMeta,
        },
      }),
    );

    if (write.secretJudgeJson) {
      operations.push(
        prismaDb.notebookProblemSecret.upsert({
          where: { problemId: write.id },
          create: {
            problemId: write.id,
            secretJudgeJson: write.secretJudgeJson,
          },
          update: {
            secretJudgeJson: write.secretJudgeJson,
          },
        }),
      );
    }
  }

  if (operations.length > 0) {
    await prismaDb.$transaction(operations);
  }
}

async function publishPreparedProblemWrites(writes: PreparedPublishProblemWrite[]) {
  for (let index = 0; index < writes.length; index += PUBLISH_PROBLEM_WRITE_BATCH_SIZE) {
    await writePreparedProblemPublishBatch(
      writes.slice(index, index + PUBLISH_PROBLEM_WRITE_BATCH_SIZE),
    );
  }
}

function mapSceneRowToScene(row: {
  id: string;
  notebookId: string;
  title: string;
  type: string;
  order: number;
  content: unknown;
  actions: unknown;
  whiteboard: unknown;
  createdAt: Date;
  updatedAt: Date;
}): Scene {
  return {
    id: row.id,
    stageId: row.notebookId,
    title: row.title,
    type: row.type as Scene['type'],
    order: row.order,
    content: row.content as Scene['content'],
    actions: (row.actions ?? undefined) as Scene['actions'],
    whiteboards: (row.whiteboard ?? undefined) as Scene['whiteboards'],
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  };
}

export function normalizeDraftForPersistence(
  draftInput: NotebookProblemImportDraft,
  order: number,
  preservePreparedContent = false,
): NotebookProblemImportDraft {
  const parsed = notebookProblemImportDraftSchema.parse(draftInput);
  const draft = preservePreparedContent ? parsed : normalizeDraftMathFields(parsed);
  const isCode = draft.type === 'code' || multipartCodePartDrafts(draft).length > 0;
  const codeErrors = [...codeDraftReadinessErrors(draft), ...problemContentReadinessErrors(draft)];
  const codeVerification =
    draft.sourceMeta.codeVerification && typeof draft.sourceMeta.codeVerification === 'object'
      ? (draft.sourceMeta.codeVerification as { passed?: unknown })
      : undefined;
  const publishRequirementsMet =
    draft.validationErrors.length === 0 &&
    codeErrors.length === 0 &&
    (!isCode || codeVerification?.passed === true);
  const hasSecretTests = Boolean(
    draft.secretJudge?.designRecipe ||
    draft.secretJudge?.secretTestCode?.trim() ||
    (draft.secretJudge?.secretTests?.length ?? 0) > 0,
  );

  return {
    ...draft,
    points: STANDARD_PROBLEM_POINTS,
    status:
      draft.status === 'archived' ? 'archived' : publishRequirementsMet ? draft.status : 'draft',
    publicContent:
      isCode && draft.publicContent.type === 'code'
        ? {
            ...draft.publicContent,
            secretConfigPresent: hasSecretTests,
          }
        : draft.publicContent.type === 'multipart'
          ? {
              ...draft.publicContent,
              parts: draft.publicContent.parts.map((part) => {
                if (part.content.type !== 'code') return part;
                const secrets = draft.secretJudge?.parts?.[part.label];
                return {
                  ...part,
                  content: {
                    ...part.content,
                    secretConfigPresent: Boolean(
                      secrets?.secretTestCode?.trim() || (secrets?.secretTests?.length ?? 0) > 0,
                    ),
                  },
                };
              }),
            }
          : draft.publicContent,
    grading:
      isCode && draft.grading.type === 'code'
        ? {
            ...draft.grading,
            publishRequirementsMet,
          }
        : draft.grading.type === 'multipart'
          ? {
              ...draft.grading,
              parts: draft.grading.parts.map((item) =>
                item.grading.type === 'code'
                  ? { ...item, grading: { ...item.grading, publishRequirementsMet } }
                  : item,
              ),
            }
          : draft.grading,
    sourceMeta: {
      ...draft.sourceMeta,
      normalizedOrder: order,
    },
    validationErrors: [...withoutCodeReadinessErrors(draft.validationErrors), ...codeErrors],
  };
}

export async function withCodeReferenceVerification(
  draft: NotebookProblemImportDraft,
): Promise<NotebookProblemImportDraft> {
  if (draft.type === 'multipart') return withCodePartVerification(draft);
  if (draft.type !== 'code') return verifyCodeBlankDraft(draft);
  const verification = await verifyNotebookCodeDraftReferenceAnswer(draft);
  return {
    ...draft,
    status: verification.passed ? draft.status : 'draft',
    grading:
      draft.grading.type === 'code'
        ? { ...draft.grading, publishRequirementsMet: verification.passed }
        : draft.grading,
    sourceMeta: {
      ...draft.sourceMeta,
      codeVerification: {
        passed: verification.passed,
        publicTestCount: verification.publicTestCount,
        secretTestCount: verification.secretTestCount,
        checkedBy:
          draft.publicContent.type === 'code' && isRacketLanguage(draft.publicContent.language)
            ? 'racket-runner'
            : 'python-runner',
        exampleCount: draft.publicContent.type === 'code' ? draft.publicContent.sampleIO.length : 0,
      },
    },
    validationErrors: Array.from(
      new Set([...withoutCodeReadinessErrors(draft.validationErrors), ...verification.errors]),
    ),
  };
}

/** 大题里的代码小问逐个跑参考答案；结果汇总到 sourceMeta.codeVerification。 */
async function withCodePartVerification(
  draft: NotebookProblemImportDraft,
): Promise<NotebookProblemImportDraft> {
  const codeParts = multipartCodePartDrafts(draft);
  if (codeParts.length === 0) return draft;
  const verifications = await Promise.all(
    codeParts.map(async ({ label, draft: partDraft }) => ({
      label,
      verification: await verifyNotebookCodeDraftReferenceAnswer(partDraft),
    })),
  );
  const passed = verifications.every(({ verification }) => verification.passed);
  const errors = verifications.flatMap(({ label, verification }) =>
    verification.errors.map(
      (error) => `${codePartErrorPrefix(label)}${error.replace(/^代码题/, '')}`,
    ),
  );
  return {
    ...draft,
    status: passed ? draft.status : 'draft',
    sourceMeta: {
      ...draft.sourceMeta,
      codeVerification: {
        passed,
        checkedBy: 'python-runner',
        parts: Object.fromEntries(
          verifications.map(({ label, verification }) => [
            label,
            {
              passed: verification.passed,
              publicTestCount: verification.publicTestCount,
              secretTestCount: verification.secretTestCount,
            },
          ]),
        ),
      },
    },
    validationErrors: Array.from(
      new Set([...withoutCodeReadinessErrors(draft.validationErrors), ...errors]),
    ),
  };
}

async function createProblemFromDraftTx(args: {
  tx: Prisma.TransactionClient;
  courseId?: string | null;
  /** 学员私有题：所有者 id；不填就是课程公有层 */
  ownerId?: string | null;
  notebookId?: string | null;
  chapterId?: string | null;
  draft: NotebookProblemImportDraft;
  order: number;
  problemNumber?: number | null;
  preservePreparedContent?: boolean;
}) {
  const normalized = normalizeDraftForPersistence(
    args.draft,
    args.order,
    args.preservePreparedContent,
  );
  const created = await args.tx.notebookProblem.create({
    data: {
      title: normalized.title,
      type: normalized.type,
      status: normalized.status,
      source: normalized.source,
      order: args.order,
      problemNumber: args.problemNumber ?? null,
      points: normalized.points,
      tags: normalized.tags,
      difficulty: normalized.difficulty,
      publicContentJson: toPrismaJson(normalized.publicContent),
      gradingJson: toPrismaJson(normalized.grading),
      sourceMeta: toPrismaNullableJson(normalized.sourceMeta),
      dedupeKey: args.courseId && !args.ownerId ? courseProblemDedupeKey(normalized) : null,
      ownerId: args.ownerId ?? null,
      courseId: args.courseId ?? null,
      notebookId: args.notebookId ?? null,
      chapterId: args.chapterId ?? null,
    },
  });

  if (normalized.secretJudge) {
    await args.tx.notebookProblemSecret.create({
      data: {
        problemId: created.id,
        secretJudgeJson: toPrismaJson(normalized.secretJudge),
      },
    });
  }

  return created;
}

async function ensureCourseProblemDedupeStateTx(
  tx: Prisma.TransactionClient,
  courseId: string,
): Promise<Map<string, string>> {
  await tx.$queryRawUnsafe(
    'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))::text AS "locked"',
    `course-problem-dedupe:${courseId}`,
  );

  // Normalize legacy notebook-scoped rows into their effective course before
  // claiming keys. This preserves every problem while making the database
  // uniqueness constraint cover old and new imports through the same path.
  await tx.$executeRaw`
    UPDATE "NotebookProblem" AS problem
    SET "courseId" = notebook."courseId"
    FROM "Notebook" AS notebook
    WHERE problem."courseId" IS NULL
      AND problem."notebookId" = notebook."id"
      AND notebook."courseId" = ${courseId}
  `;

  // 去重只管公有层；学员的私有题不占课程的去重键（见 createCourseProblemsFromDraftsInternal）。
  const rows = await tx.notebookProblem.findMany({
    where: { courseId, ownerId: null },
    select: {
      id: true,
      title: true,
      type: true,
      publicContentJson: true,
      dedupeKey: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  const desiredKeyByProblemId = new Map<string, string>();
  for (const row of rows) {
    const parsedContent = notebookProblemPublicContentSchema.safeParse(row.publicContentJson);
    if (!parsedContent.success) continue;
    desiredKeyByProblemId.set(
      row.id,
      courseProblemDedupeKey({
        title: row.title,
        type: row.type,
        publicContent: parsedContent.data,
      }),
    );
  }

  // A fingerprint contract upgrade must not strand old-version keys. Clear
  // the course in one locked transaction, then let the oldest canonical row
  // claim each new key. Counts and problem IDs are never changed.
  const requiresKeyRebuild = rows.some(
    (row) =>
      Boolean(row.dedupeKey) && row.dedupeKey !== (desiredKeyByProblemId.get(row.id) ?? null),
  );
  if (requiresKeyRebuild) {
    await tx.notebookProblem.updateMany({
      where: { courseId, ownerId: null },
      data: { dedupeKey: null },
    });
  }

  const problemIdByKey = new Map<string, string>();
  if (!requiresKeyRebuild) {
    for (const row of rows) {
      if (row.dedupeKey && !problemIdByKey.has(row.dedupeKey)) {
        problemIdByKey.set(row.dedupeKey, row.id);
      }
    }
  }

  for (const row of rows) {
    const dedupeKey = desiredKeyByProblemId.get(row.id);
    if (!dedupeKey || problemIdByKey.has(dedupeKey)) continue;
    if (!requiresKeyRebuild && row.dedupeKey) {
      problemIdByKey.set(row.dedupeKey, row.id);
      continue;
    }
    const claimed = await tx.notebookProblem.updateMany({
      where: {
        id: row.id,
        courseId,
        ...(requiresKeyRebuild ? {} : { dedupeKey: null }),
      },
      data: { dedupeKey },
    });
    if (claimed.count === 1) problemIdByKey.set(dedupeKey, row.id);
  }

  return problemIdByKey;
}

async function refreshNotebookProblemSummaryFieldsTx(
  tx: Prisma.TransactionClient,
  notebookIds: string[],
  now: Date,
) {
  for (const notebookId of notebookIds) {
    const [problemCount, publishedProblemCount] = await Promise.all([
      tx.notebookProblem.count({ where: { notebookId } }),
      tx.notebookProblem.count({ where: { notebookId, status: 'published' } }),
    ]);
    await tx.notebook.updateMany({
      where: { id: notebookId },
      data: {
        problemCount,
        publishedProblemCount,
        updatedAt: now,
      },
    });
  }
}

async function refreshNotebookProblemSummaryFields(notebookIds: string[], now: Date) {
  for (const notebookId of notebookIds) {
    const [problemCount, publishedProblemCount] = await Promise.all([
      prismaDb.notebookProblem.count({ where: { notebookId } }),
      prismaDb.notebookProblem.count({ where: { notebookId, status: 'published' } }),
    ]);
    await prismaDb.notebook.updateMany({
      where: { id: notebookId },
      data: {
        problemCount,
        publishedProblemCount,
        updatedAt: now,
      },
    });
  }
}

async function touchOwnersAfterProblemWriteTx(args: {
  tx: Prisma.TransactionClient;
  courseId?: string | null;
  notebookIds?: Array<string | null | undefined>;
}) {
  const now = new Date();
  const notebookIds = Array.from(
    new Set((args.notebookIds ?? []).filter((value): value is string => Boolean(value))),
  );
  if (notebookIds.length > 0) {
    await refreshNotebookProblemSummaryFieldsTx(args.tx, notebookIds, now);
  }

  if (args.courseId) {
    await refreshCourseSummaryFields(args.tx, args.courseId);
  }
}

export async function touchOwnersAfterProblemWrite(args: {
  courseId?: string | null;
  notebookIds?: Array<string | null | undefined>;
}) {
  const now = new Date();
  const notebookIds = Array.from(
    new Set((args.notebookIds ?? []).filter((value): value is string => Boolean(value))),
  );
  if (notebookIds.length > 0) {
    await refreshNotebookProblemSummaryFields(notebookIds, now);
  }

  if (args.courseId) {
    await refreshCourseSummaryFields(prismaDb, args.courseId);
  }
}

function normalizeAssignedNotebookId(
  rawNotebookId: string | null | undefined,
  allowedNotebookIds: Set<string>,
): string | null {
  const notebookId = rawNotebookId?.trim();
  if (!notebookId) return null;
  return allowedNotebookIds.has(notebookId) ? notebookId : null;
}

function draftWithImportBatchId(
  draft: NotebookProblemImportDraft,
  importBatchId?: string | null,
): NotebookProblemImportDraft {
  const batchId = importBatchId?.trim();
  if (!batchId) return draft;
  return {
    ...draft,
    sourceMeta: {
      ...draft.sourceMeta,
      importBatchId: batchId,
    },
  };
}

async function assertProblemImportBatchCommitLeaseTx(
  tx: Prisma.TransactionClient,
  args: {
    userId: string;
    importBatchId?: string | null;
    importBatchLeaseToken?: string | null;
  },
): Promise<void> {
  const importBatchId = args.importBatchId?.trim();
  const leaseToken = args.importBatchLeaseToken?.trim();
  if (!importBatchId || !leaseToken) return;

  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "ProblemImportBatch"
    WHERE "id" = ${importBatchId}
      AND "ownerId" = ${args.userId}
      AND "status" = 'committing'
      AND "commitLeaseToken" = ${leaseToken}
      AND "commitLeaseExpiresAt" > CURRENT_TIMESTAMP
    FOR UPDATE
  `;
  if (rows.length !== 1) {
    throw new Error('Problem import batch commit lease was lost before problem persistence');
  }
}

async function recordProblemImportBatchPersistedCountTx(
  tx: Prisma.TransactionClient,
  args: {
    userId: string;
    importBatchId?: string | null;
    importBatchLeaseToken?: string | null;
    persistedCount: number;
    writeSummary: ProblemDraftWriteSummary;
  },
): Promise<void> {
  const importBatchId = args.importBatchId?.trim();
  const leaseToken = args.importBatchLeaseToken?.trim();
  if (!importBatchId || !leaseToken) return;

  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    UPDATE "ProblemImportBatch"
    SET "committedCount" = ${args.persistedCount},
        "commitResultJson" = CAST(${JSON.stringify(args.writeSummary)} AS JSONB),
        "updatedAt" = CURRENT_TIMESTAMP
    WHERE "id" = ${importBatchId}
      AND "ownerId" = ${args.userId}
      AND "status" = 'committing'
      AND "commitLeaseToken" = ${leaseToken}
      AND "commitLeaseExpiresAt" > CURRENT_TIMESTAMP
    RETURNING "id"
  `;
  if (rows.length !== 1) {
    throw new Error('Problem import batch persisted-count fence was lost');
  }
}

function courseProblemNumberScopeWhere(
  courseId: string,
  notebookIds: string[],
): Prisma.NotebookProblemWhereInput {
  return notebookIds.length > 0
    ? {
        OR: [{ courseId }, { notebookId: { in: notebookIds } }],
      }
    : { courseId };
}

function notebookProblemNumberScopeWhere(notebookId: string): Prisma.NotebookProblemWhereInput {
  return { notebookId };
}

async function assignMissingProblemNumbersTx(
  tx: Prisma.TransactionClient,
  where: Prisma.NotebookProblemWhereInput,
): Promise<void> {
  const rows = await tx.notebookProblem.findMany({
    // 题号只排公有层；学员私有题不占号。
    where: { AND: [where, { ownerId: null }] },
    select: {
      id: true,
      order: true,
      problemNumber: true,
      createdAt: true,
    },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  });

  const usedNumbers = new Set<number>();
  const rowsNeedingNumber: typeof rows = [];
  for (const row of rows) {
    if (
      typeof row.problemNumber === 'number' &&
      row.problemNumber > 0 &&
      !usedNumbers.has(row.problemNumber)
    ) {
      usedNumbers.add(row.problemNumber);
      continue;
    }
    rowsNeedingNumber.push(row);
  }

  let nextNumber = 1;
  const assignments: Array<{ id: string; problemNumber: number }> = [];
  for (const row of rowsNeedingNumber) {
    while (usedNumbers.has(nextNumber)) nextNumber += 1;
    assignments.push({ id: row.id, problemNumber: nextNumber });
    usedNumbers.add(nextNumber);
  }
  if (assignments.length === 0) return;

  await tx.$executeRaw`
    UPDATE "NotebookProblem" AS p
    SET "problemNumber" = v."problemNumber"
    FROM (
      VALUES ${Prisma.join(
        assignments.map(
          (assignment) => Prisma.sql`(${assignment.id}, ${assignment.problemNumber})`,
        ),
      )}
    ) AS v("id", "problemNumber")
    WHERE p."id" = v."id"
  `;
}

async function ensureProblemNumbersBackfilled(
  where: Prisma.NotebookProblemWhereInput,
): Promise<void> {
  await prismaDb.$transaction(async (tx: Prisma.TransactionClient) => {
    await assignMissingProblemNumbersTx(tx, where);
  });
}

async function nextProblemNumberForScopeTx(
  tx: Prisma.TransactionClient,
  where: Prisma.NotebookProblemWhereInput,
): Promise<number> {
  await assignMissingProblemNumbersTx(tx, where);
  const aggregate = await tx.notebookProblem.aggregate({
    where: { AND: [where, { ownerId: null }] },
    _max: { problemNumber: true },
  });
  return (aggregate._max.problemNumber ?? 0) + 1;
}

export async function ensureLegacyProblemsBackfilled(
  userId: string,
  notebookId: string,
): Promise<void> {
  const notebook = await requireNotebookOwnership(userId, notebookId);
  const quizScenes = await prismaDb.scene.findMany({
    where: { notebookId, type: 'quiz' },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  });
  const drafts = quizScenes.flatMap((row) =>
    buildLegacyProblemDraftsFromScene(mapSceneRowToScene(row)),
  );
  if (drafts.length === 0) return;

  await prismaDb.$transaction(async (tx: Prisma.TransactionClient) => {
    const existingProblemIdByKey = notebook.courseId
      ? await ensureCourseProblemDedupeStateTx(tx, notebook.courseId)
      : new Map<string, string>();
    await tx.$queryRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))::text AS "locked"',
      `notebook-problem-backfill:${notebookId}`,
    );
    const existingCount = await tx.notebookProblem.count({
      where: { notebookId },
    });
    if (existingCount > 0) return;

    const seenDraftKeys = new Set<string>();
    let insertedCount = 0;
    for (const draft of drafts) {
      const dedupeKey = courseProblemDedupeKey(draft);
      if (seenDraftKeys.has(dedupeKey) || existingProblemIdByKey.has(dedupeKey)) {
        continue;
      }
      seenDraftKeys.add(dedupeKey);
      await createProblemFromDraftTx({
        tx,
        courseId: notebook.courseId,
        notebookId,
        draft,
        order: insertedCount,
      });
      insertedCount += 1;
    }
  });
}

export async function ensureLegacyProblemsBackfilledForCourse(
  userId: string,
  courseId: string,
): Promise<void> {
  const { ownerId } = await requireCourseOwnership(userId, courseId);
  const notebooks = await listOwnedCourseNotebooks(ownerId, courseId);
  for (const notebook of notebooks) {
    await ensureLegacyProblemsBackfilled(ownerId, notebook.id);
  }
}

async function ensureProblemNumbersBackfilledForNotebook(
  userId: string,
  notebookId: string,
): Promise<void> {
  const notebook = await requireNotebookOwnership(userId, notebookId);
  if (notebook.courseId) {
    const notebooks = await listOwnedCourseNotebooks(userId, notebook.courseId);
    await ensureProblemNumbersBackfilled(
      courseProblemNumberScopeWhere(
        notebook.courseId,
        notebooks.map((item) => item.id),
      ),
    );
    return;
  }

  await ensureProblemNumbersBackfilled(notebookProblemNumberScopeWhere(notebookId));
}

async function ensureProblemNumbersBackfilledForCourse(
  userId: string,
  courseId: string,
): Promise<void> {
  const { ownerId } = await requireCourseOwnership(userId, courseId);
  const notebooks = await listOwnedCourseNotebooks(ownerId, courseId);
  await ensureProblemNumbersBackfilled(
    courseProblemNumberScopeWhere(
      courseId,
      notebooks.map((notebook) => notebook.id),
    ),
  );
}

export async function listNotebookProblemsForUser(
  userId: string,
  notebookId: string,
): Promise<NotebookProblemSummaryForUser[]> {
  const notebook = await requireNotebookReadAccess(userId, notebookId);
  if (notebook.accessRole === 'owner') {
    await ensureLegacyProblemsBackfilled(userId, notebookId);
    await ensureProblemNumbersBackfilledForNotebook(userId, notebookId);
  }
  const problems = await loadProblemsWithNotebook({
    where: {
      notebookId,
      ...(notebook.courseId
        ? await problemLayerWhere(prismaDb, userId, notebook.courseId)
        : { OR: [{ ownerId: null }, { ownerId: userId }] }),
    },
    includeSecret: notebook.accessRole === 'owner' || notebook.assistant === true,
  });
  const progressByProblemId = await listLatestAttemptsForUser(
    userId,
    problems.map((problem) => problem.id),
  );
  return problems.map((problem) => {
    const progress = progressByProblemId.get(problem.id);
    return mapProblemRow(problem, progress?.attempt ?? null, progress?.attemptStats ?? null);
  });
}

export async function listCourseProblemsForUser(
  userId: string,
  courseId: string,
  options: { skipMaintenance?: boolean } = {},
): Promise<NotebookProblemSummaryForUser[]> {
  if (options.skipMaintenance) {
    const { problems } = await loadCourseProblemsForUserFast({ userId, courseId });
    if (problems.length === 0) {
      await requireCourseReadAccess(userId, courseId);
    }
    return problems;
  }

  const accessRole = await requireCourseReadAccess(userId, courseId);
  if (accessRole === 'owner') {
    await ensureLegacyProblemsBackfilledForCourse(userId, courseId);
    await ensureProblemNumbersBackfilledForCourse(userId, courseId);
  }

  return (await loadCourseProblemsForUserFast({ userId, courseId })).problems;
}

export async function listCourseProblemPageForUser(
  userId: string,
  courseId: string,
  args: {
    page: number;
    pageSize: number;
    filters?: CourseProblemPageFilters;
    skipMaintenance?: boolean;
  },
): Promise<CourseProblemPageResult> {
  const accessRole = await requireCourseReadAccess(userId, courseId);
  if (!args.skipMaintenance) {
    if (accessRole === 'owner') {
      await ensureLegacyProblemsBackfilledForCourse(userId, courseId);
      await ensureProblemNumbersBackfilledForCourse(userId, courseId);
    }
  }
  const page = Math.max(1, Math.floor(args.page));
  const pageSize = Math.min(50, Math.max(1, Math.floor(args.pageSize)));
  const [result, bankStats] = await Promise.all([
    loadCourseProblemsForUserFast({
      userId,
      courseId,
      filters: args.filters,
      page,
      pageSize,
    }),
    loadCourseProblemBankStatsForUser(userId, courseId),
  ]);
  return {
    ...result,
    bankStats,
    page,
    pageSize,
  };
}

export async function listCourseProblemsByIdsForUser(
  userId: string,
  courseId: string,
  problemIds: string[],
  options: { skipMaintenance?: boolean } = {},
): Promise<NotebookProblemSummaryForUser[]> {
  const uniqueProblemIds = Array.from(new Set(problemIds.filter(Boolean)));
  if (uniqueProblemIds.length === 0) return [];

  const accessRole = await requireCourseReadAccess(userId, courseId);
  if (accessRole === 'owner' && !options.skipMaintenance) {
    await ensureLegacyProblemsBackfilledForCourse(userId, courseId);
    await ensureProblemNumbersBackfilledForCourse(userId, courseId);
  }
  const problems = await loadProblemsWithNotebook({
    where: {
      id: { in: uniqueProblemIds },
      courseId,
      ...(await problemLayerWhere(prismaDb, userId, courseId)),
    },
    includeSecret: accessRole === 'owner',
    latestAttemptUserId: userId,
  });
  const byId = new Map(
    problems.map((problem) => [
      problem.id,
      mapProblemRow(
        problem,
        latestAttemptFromProgress(problem.progress?.[0]),
        problem.progress?.[0]
          ? {
              attemptedCount: problem.progress[0].attemptedCount,
              passedCount: problem.progress[0].passedCount,
            }
          : null,
      ),
    ]),
  );
  return uniqueProblemIds
    .map((problemId) => byId.get(problemId))
    .filter((problem): problem is NotebookProblemSummaryForUser => Boolean(problem));
}

export async function listCourseProblemSummariesForUser(
  userId: string,
  courseId: string,
  options: { skipMaintenance?: boolean } = {},
): Promise<CourseProblemListSummary[]> {
  const accessRole = await requireCourseReadAccess(userId, courseId);
  if (accessRole === 'owner' && !options.skipMaintenance) {
    await ensureProblemNumbersBackfilledForCourse(userId, courseId);
  }

  const problems = (await prismaDb.notebookProblem.findMany({
    where: { courseId, ...(await problemLayerWhere(prismaDb, userId, courseId)) },
    select: {
      id: true,
      courseId: true,
      notebookId: true,
      chapterId: true,
      title: true,
      type: true,
      status: true,
      tags: true,
      difficulty: true,
      updatedAt: true,
      notebook: {
        select: {
          id: true,
          name: true,
          courseId: true,
        },
      },
      chapter: {
        select: {
          id: true,
          name: true,
        },
      },
      progress: {
        where: { userId },
        take: 1,
        select: {
          status: true,
          score: true,
          lastAttemptAt: true,
          latestAttempt: {
            select: {
              id: true,
              createdAt: true,
            },
          },
        },
      },
    },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  })) as unknown as ProblemCourseSummaryRow[];

  return problems.map((problem) => {
    const latestAttempt = latestAttemptFromProgress(problem.progress?.[0]);
    return {
      id: problem.id,
      courseId: problem.courseId ?? problem.notebook?.courseId ?? null,
      notebookId: problem.notebookId,
      notebookName: problem.notebook?.name ?? undefined,
      chapterId: problem.chapterId,
      chapterName: problem.chapter?.name ?? undefined,
      title: problem.title,
      type: problem.type,
      status: problem.status,
      tags: problem.tags ?? [],
      difficulty: problem.difficulty,
      updatedAt: problem.updatedAt.getTime(),
      latestAttempt: latestAttempt
        ? {
            id: latestAttempt.id,
            status: latestAttempt.status,
            score: latestAttempt.score,
            createdAt: latestAttempt.createdAt.getTime(),
          }
        : null,
    };
  });
}

export async function publishNotebookProblemBankForUser(args: {
  userId: string;
  notebookId: string;
}): Promise<PublishProblemBankResult> {
  const notebook = await requireNotebookOwnership(args.userId, args.notebookId);
  await ensureLegacyProblemsBackfilled(args.userId, args.notebookId);
  await ensureProblemNumbersBackfilledForNotebook(args.userId, args.notebookId);

  const rows = (await prismaDb.notebookProblem.findMany({
    where: {
      notebookId: args.notebookId,
      OR: [{ ownerId: null }, { ownerId: args.userId }],
      status: { not: 'archived' },
    },
    include: {
      notebook: {
        select: {
          id: true,
          name: true,
          courseId: true,
        },
      },
      secret: true,
    },
    orderBy: [{ problemNumber: 'asc' }, { order: 'asc' }, { createdAt: 'asc' }],
  })) as unknown as ProblemWithSecretRow[];

  const prepared = await prepareProblemRowsForPublish(rows);
  await publishPreparedProblemWrites(prepared.writes);
  await touchOwnersAfterProblemWrite({
    courseId: notebook.courseId,
    notebookIds: [args.notebookId],
  });
  return prepared.result;
}

export async function publishCourseProblemBankForUser(args: {
  userId: string;
  courseId: string;
}): Promise<PublishProblemBankResult> {
  await requireCourseMaterialWriter(prisma, args.userId, args.courseId);
  const { ownerId } = await requireCourseOwnership(args.userId, args.courseId);
  await ensureLegacyProblemsBackfilledForCourse(args.userId, args.courseId);
  await ensureProblemNumbersBackfilledForCourse(args.userId, args.courseId);
  const notebooks = await listOwnedCourseNotebooks(ownerId, args.courseId);
  const notebookIds = notebooks.map((notebook) => notebook.id);

  const rows = (await prismaDb.notebookProblem.findMany({
    where: {
      ownerId: null,
      status: { not: 'archived' },
      OR:
        notebookIds.length > 0
          ? [{ courseId: args.courseId }, { notebookId: { in: notebookIds } }]
          : [{ courseId: args.courseId }],
    },
    include: {
      notebook: {
        select: {
          id: true,
          name: true,
          courseId: true,
        },
      },
      secret: true,
    },
    orderBy: [{ problemNumber: 'asc' }, { order: 'asc' }, { createdAt: 'asc' }],
  })) as unknown as ProblemWithSecretRow[];

  const prepared = await prepareProblemRowsForPublish(rows);
  await publishPreparedProblemWrites(prepared.writes);
  await touchOwnersAfterProblemWrite({
    courseId: args.courseId,
    notebookIds,
  });
  return prepared.result;
}

export async function getNotebookProblemForUser(
  userId: string,
  notebookId: string,
  problemId: string,
  options: { includeSecretJudgeForEvaluation?: boolean } = {},
): Promise<{
  problem: NotebookProblemRecord;
  secretJudge?: NotebookProblemSecretJudge;
}> {
  const notebookAccess = await requireNotebookReadAccess(userId, notebookId);
  // Server-side submissions need the tests even when the learner cannot view them.
  // Detail routes must leave this option unset to keep their responses private.
  const canReadSecretJudge =
    notebookAccess.accessRole === 'owner' ||
    notebookAccess.assistant === true ||
    options.includeSecretJudgeForEvaluation === true;
  if (notebookAccess.accessRole === 'owner') {
    await ensureLegacyProblemsBackfilled(userId, notebookId);
    await ensureProblemNumbersBackfilledForNotebook(userId, notebookId);
  }
  const row = (await prismaDb.notebookProblem.findFirst({
    where: {
      id: problemId,
      notebookId,
      ...(notebookAccess.courseId
        ? await problemLayerWhere(prismaDb, userId, notebookAccess.courseId)
        : { OR: [{ ownerId: null }, { ownerId: userId }] }),
    },
    include: {
      notebook: {
        select: {
          id: true,
          name: true,
          courseId: true,
        },
      },
      secret: true,
    },
  })) as unknown as ProblemWithSecretRow | null;

  if (!row) {
    throw new Error('Problem not found');
  }

  return {
    problem: notebookProblemRecordSchema.parse({
      id: row.id,
      courseId: row.courseId ?? row.notebook?.courseId ?? null,
      notebookId: row.notebookId,
      notebookName: row.notebook?.name ?? undefined,
      title: row.title,
      type: row.type,
      status: row.status,
      source: row.source,
      order: row.order,
      problemNumber: row.problemNumber,
      points: row.points,
      tags: row.tags ?? [],
      difficulty: row.difficulty,
      publicContent: row.publicContentJson,
      grading: row.gradingJson,
      sourceMeta: row.sourceMeta ?? {},
      createdAt: row.createdAt.getTime(),
      updatedAt: row.updatedAt.getTime(),
    }),
    secretJudge: canReadSecretJudge
      ? (row.secret?.secretJudgeJson as NotebookProblemSecretJudge | undefined)
      : undefined,
  };
}

export async function getCourseProblemForUser(
  userId: string,
  courseId: string,
  problemId: string,
  options: { skipMaintenance?: boolean; includeSecretJudgeForEvaluation?: boolean } = {},
): Promise<{
  isTeacherPreview: boolean;
  problem: NotebookProblemRecord;
  secretJudge?: NotebookProblemSecretJudge;
}> {
  const accessRole = await requireCourseReadAccess(userId, courseId);
  // This opt-in is only for server-side evaluation, never for a detail response.
  const canReadSecretJudge =
    accessRole === 'owner' || options.includeSecretJudgeForEvaluation === true;
  if (accessRole === 'owner' && !options.skipMaintenance) {
    await ensureLegacyProblemsBackfilledForCourse(userId, courseId);
    await ensureProblemNumbersBackfilledForCourse(userId, courseId);
  }
  const row = (await prismaDb.notebookProblem.findFirst({
    where: {
      id: problemId,
      AND: [
        { OR: [{ courseId }, { courseId: null, notebook: { courseId } }] },
        await problemLayerWhere(prismaDb, userId, courseId),
      ],
    },
    include: {
      notebook: {
        select: {
          id: true,
          name: true,
          courseId: true,
        },
      },
      secret: true,
    },
  })) as unknown as ProblemWithSecretRow | null;

  if (!row) {
    throw new Error('Problem not found');
  }

  return {
    isTeacherPreview: accessRole === 'owner',
    problem: notebookProblemRecordSchema.parse({
      id: row.id,
      courseId: row.courseId ?? row.notebook?.courseId ?? courseId,
      notebookId: row.notebookId,
      notebookName: row.notebook?.name ?? undefined,
      chapterId: row.chapterId,
      title: row.title,
      type: row.type,
      status: row.status,
      source: row.source,
      order: row.order,
      problemNumber: row.problemNumber,
      points: row.points,
      tags: row.tags ?? [],
      difficulty: row.difficulty,
      publicContent: row.publicContentJson,
      grading: row.gradingJson,
      sourceMeta: row.sourceMeta ?? {},
      createdAt: row.createdAt.getTime(),
      updatedAt: row.updatedAt.getTime(),
    }),
    secretJudge: canReadSecretJudge
      ? (row.secret?.secretJudgeJson as NotebookProblemSecretJudge | undefined)
      : undefined,
  };
}

type CreateNotebookProblemsFromDraftsArgs = {
  userId: string;
  notebookId: string;
  drafts: NotebookProblemImportDraft[];
  importBatchId?: string | null;
  importBatchLeaseToken?: string | null;
};

async function createNotebookProblemsFromDraftsInternal(
  args: CreateNotebookProblemsFromDraftsArgs,
): Promise<NotebookProblemDraftWriteResult> {
  const notebook = await requireNotebookOwnership(args.userId, args.notebookId);
  // 学员在加入的课程里给自己的笔记加题：进私有层。
  const privateOwnerId =
    notebook.courseId &&
    !(await prismaDb.course.findFirst({
      where: { id: notebook.courseId, ownerId: args.userId },
      select: { id: true },
    }))
      ? args.userId
      : null;
  await ensureLegacyProblemsBackfilled(args.userId, args.notebookId);
  const problemNumberScopeWhere = notebook.courseId
    ? courseProblemNumberScopeWhere(
        notebook.courseId,
        (await listOwnedCourseNotebooks(args.userId, notebook.courseId)).map((item) => item.id),
      )
    : notebookProblemNumberScopeWhere(args.notebookId);
  const insertedProblemIds: string[] = [];
  const reusedProblemIds = new Set<string>();
  const skippedDraftIds: string[] = [];
  const reusedDrafts: ProblemDraftWriteSummary['reusedDrafts'] = [];

  await prismaDb.$transaction(
    async (tx: Prisma.TransactionClient) => {
      await assertProblemImportBatchCommitLeaseTx(tx, args);
      const existingProblemIdByKey = !notebook.courseId
        ? new Map<string, string>()
        : privateOwnerId
          ? await loadPrivateProblemDedupeStateTx(tx, notebook.courseId, privateOwnerId)
          : await ensureCourseProblemDedupeStateTx(tx, notebook.courseId);
      const count = await tx.notebookProblem.count({
        where: { notebookId: args.notebookId },
      });
      const firstProblemNumber = privateOwnerId
        ? null
        : await nextProblemNumberForScopeTx(tx, problemNumberScopeWhere);
      for (let index = 0; index < args.drafts.length; index += 1) {
        const draft = args.drafts[index];
        const dedupeKey = notebook.courseId ? courseProblemDedupeKey(draft) : null;
        const existingProblemId = dedupeKey ? existingProblemIdByKey.get(dedupeKey) : null;
        if (dedupeKey && existingProblemId) {
          reusedProblemIds.add(existingProblemId);
          skippedDraftIds.push(draft.draftId);
          reusedDrafts.push({
            draftId: draft.draftId,
            existingProblemId,
            dedupeKey,
          });
          continue;
        }
        const created = await createProblemFromDraftTx({
          tx,
          courseId: notebook.courseId,
          ownerId: privateOwnerId,
          notebookId: args.notebookId,
          draft: draftWithImportBatchId(draft, args.importBatchId),
          order: count + insertedProblemIds.length,
          problemNumber:
            firstProblemNumber === null ? null : firstProblemNumber + insertedProblemIds.length,
        });
        insertedProblemIds.push(created.id);
        if (dedupeKey) existingProblemIdByKey.set(dedupeKey, created.id);
      }
      const writeSummary: ProblemDraftWriteSummary = {
        requestedCount: args.drafts.length,
        insertedProblemIds: [...insertedProblemIds],
        reusedProblemIds: Array.from(reusedProblemIds).sort(),
        skippedDraftIds: [...skippedDraftIds],
        reusedDrafts: [...reusedDrafts],
      };
      await recordProblemImportBatchPersistedCountTx(tx, {
        ...args,
        persistedCount: insertedProblemIds.length,
        writeSummary,
      });
      if (insertedProblemIds.length > 0) {
        await touchOwnersAfterProblemWriteTx({
          tx,
          courseId: notebook.courseId,
          notebookIds: [args.notebookId],
        });
      }
    },
    {
      maxWait: 20_000,
      timeout: 60_000,
    },
  );

  const problems = await listNotebookProblemsForUser(args.userId, args.notebookId);
  return {
    problems,
    writeSummary: {
      requestedCount: args.drafts.length,
      insertedProblemIds,
      reusedProblemIds: Array.from(reusedProblemIds).sort(),
      skippedDraftIds,
      reusedDrafts,
    },
  };
}

export async function createNotebookProblemsFromDrafts(
  args: CreateNotebookProblemsFromDraftsArgs,
): Promise<NotebookProblemSummary[]> {
  return (await createNotebookProblemsFromDraftsInternal(args)).problems;
}

export async function createNotebookProblemsFromDraftsWithSummary(
  args: CreateNotebookProblemsFromDraftsArgs,
): Promise<NotebookProblemDraftWriteResult> {
  return createNotebookProblemsFromDraftsInternal(args);
}

type CreateCourseProblemsFromDraftsArgs = (
  | {
      userId: string;
      operatorContext?: never;
      adminContext?: never;
      grantContext?: never;
    }
  | {
      userId?: never;
      operatorContext: StagingProblemImportOperator;
      adminContext?: never;
      grantContext?: never;
    }
  | {
      userId?: never;
      operatorContext?: never;
      adminContext: CourseProblemImportAdmin;
      grantContext?: never;
    }
  | {
      userId?: never;
      operatorContext?: never;
      adminContext?: never;
      grantContext: CourseProblemImportGrant;
    }
) & {
  courseId: string;
  drafts: NotebookProblemImportDraft[];
  importBatchId?: string | null;
  importBatchLeaseToken?: string | null;
  /**
   * Source ingestion already has normalized drafts and only needs to compare
   * their persisted dedupe keys. Other callers retain the legacy full-course
   * repair path by default.
   */
  dedupeReadStrategy?: 'full_course_backfill' | 'indexed_input_keys';
  /** Avoid reloading the complete problem bank when the caller only needs the write summary. */
  returnProblems?: boolean;
  /** Explicit, course-validated chapter assignment; never inferred from draft aliases. */
  chapterIdByDraftId?: Record<string, string | null>;
  publishCourseVersion?: boolean;
  /** Prepared imports can require exact immutable reuse before any question writes. */
  validateReusedDraft?: (
    draft: NotebookProblemImportDraft,
    existing: ProblemRow & {
      ownerId: string | null;
      secret: { secretJudgeJson: Prisma.JsonValue } | null;
    },
  ) => void;
  /** Internal structured-import mode; never accepted directly from HTTP. */
  preservePreparedContent?: boolean;
};

const INDEXED_DEDUPE_INPUT_LIMIT = 5_000;

const LEGACY_DEDUPE_FALLBACK_LIMIT = 128;

async function loadIndexedCourseProblemDedupeStateTx(args: {
  tx: Prisma.TransactionClient;
  courseId: string;
  notebookIds: string[];
  drafts: NotebookProblemImportDraft[];
}): Promise<Map<string, string>> {
  await args.tx.$queryRawUnsafe(
    'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))::text AS "locked"',
    `course-problem-dedupe:${args.courseId}`,
  );
  const requestedKeys = Array.from(
    new Set(args.drafts.map((draft) => courseProblemDedupeKey(draft))),
  );
  if (requestedKeys.length > INDEXED_DEDUPE_INPUT_LIMIT) {
    throw new Error(
      `Problem import contains ${requestedKeys.length} distinct dedupe keys; maximum is ${INDEXED_DEDUPE_INPUT_LIMIT}.`,
    );
  }
  if (requestedKeys.length === 0) return new Map();

  const indexedRows = await args.tx.notebookProblem.findMany({
    where: {
      dedupeKey: { in: requestedKeys },
      ownerId: null,
      OR: [
        { courseId: args.courseId },
        ...(args.notebookIds.length > 0
          ? [{ courseId: null, notebookId: { in: args.notebookIds } }]
          : []),
      ],
    },
    select: { id: true, dedupeKey: true },
    take: INDEXED_DEDUPE_INPUT_LIMIT,
  });
  const problemIdByKey = new Map<string, string>();
  for (const row of indexedRows) {
    if (row.dedupeKey && !problemIdByKey.has(row.dedupeKey)) {
      problemIdByKey.set(row.dedupeKey, row.id);
    }
  }
  if (problemIdByKey.size === requestedKeys.length) return problemIdByKey;

  // A bounded compatibility bridge for pre-dedupeKey rows. Never materialize
  // an unbounded course problem bank merely to compare a small upload.
  const legacyRows = await args.tx.notebookProblem.findMany({
    where: {
      dedupeKey: null,
      ownerId: null,
      OR: [
        { courseId: args.courseId },
        ...(args.notebookIds.length > 0
          ? [{ courseId: null, notebookId: { in: args.notebookIds } }]
          : []),
      ],
    },
    select: {
      id: true,
      title: true,
      type: true,
      publicContentJson: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: LEGACY_DEDUPE_FALLBACK_LIMIT + 1,
  });
  if (legacyRows.length > LEGACY_DEDUPE_FALLBACK_LIMIT) {
    throw new Error(
      `Course has more than ${LEGACY_DEDUPE_FALLBACK_LIMIT} legacy problems without dedupe keys; run the problem dedupe maintenance task before importing.`,
    );
  }
  const requestedKeySet = new Set(requestedKeys);
  for (const row of legacyRows) {
    const parsedContent = notebookProblemPublicContentSchema.safeParse(row.publicContentJson);
    if (!parsedContent.success) continue;
    const dedupeKey = courseProblemDedupeKey({
      title: row.title,
      type: row.type,
      publicContent: parsedContent.data,
    });
    if (requestedKeySet.has(dedupeKey) && !problemIdByKey.has(dedupeKey)) {
      problemIdByKey.set(dedupeKey, row.id);
    }
  }
  return problemIdByKey;
}

/**
 * 学员往私有层加题时的去重：和公有层重复就不再加（反正看得到），和自己的私有题重复也跳过。
 * 私有题不写 dedupeKey，课程的唯一键只属于公有层。
 */
async function loadPrivateProblemDedupeStateTx(
  tx: Prisma.TransactionClient,
  courseId: string,
  ownerId: string,
): Promise<Map<string, string>> {
  const rows = await tx.notebookProblem.findMany({
    where: { courseId, OR: [{ ownerId: null }, { ownerId }] },
    select: { id: true, title: true, type: true, publicContentJson: true, dedupeKey: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: LEGACY_DEDUPE_FALLBACK_LIMIT * 4,
  });
  const problemIdByKey = new Map<string, string>();
  for (const row of rows) {
    let key = row.dedupeKey;
    if (!key) {
      const parsedContent = notebookProblemPublicContentSchema.safeParse(row.publicContentJson);
      if (!parsedContent.success) continue;
      key = courseProblemDedupeKey({
        title: row.title,
        type: row.type,
        publicContent: parsedContent.data,
      });
    }
    if (!problemIdByKey.has(key)) problemIdByKey.set(key, row.id);
  }
  return problemIdByKey;
}

async function createCourseProblemsFromDraftsInternal(
  args: CreateCourseProblemsFromDraftsArgs,
): Promise<CourseProblemDraftWriteResult> {
  let dataOwnerId: string;
  let privateOwnerId: string | null;
  if (args.operatorContext || args.adminContext || args.grantContext) {
    const course = await prisma.course.findUnique({
      where: { id: args.courseId },
      select: { ownerId: true },
    });
    if (!course) throw new Error('Course not found');
    if (args.operatorContext)
      assertStagingProblemImportOperator(args.operatorContext, args.courseId, course.ownerId);
    else if (args.adminContext)
      assertCourseProblemImportAdmin(args.adminContext, args.courseId, course.ownerId);
    else {
      assertCourseProblemImportGrant(args.grantContext!, args.courseId, course.ownerId);
      if (
        args.drafts.some((draft) => draft.notebookId) ||
        args.returnProblems !== false ||
        !args.validateReusedDraft
      )
        throw new Error('Scoped grants only allow validated append-only course questions.');
    }
    dataOwnerId = course.ownerId;
    // Authenticated maintenance imports always append to the shared public layer.
    privateOwnerId = null;
  } else {
    const access = await findCourseAccess(prisma, args.userId, args.courseId);
    if (!access) throw new Error('Course not found');
    if (access.assistant) await requireCourseMaterialWriter(prisma, args.userId, args.courseId);
    dataOwnerId = access.assistant ? access.ownerId : args.userId;
    privateOwnerId = access.assistant || access.role === 'owner' ? null : args.userId;
  }
  const dedupeReadStrategy = args.dedupeReadStrategy ?? 'full_course_backfill';
  if (
    args.preservePreparedContent &&
    (dedupeReadStrategy !== 'indexed_input_keys' ||
      args.drafts.some((draft) => draft.notebookId) ||
      !args.importBatchId ||
      !args.importBatchLeaseToken ||
      !args.validateReusedDraft)
  )
    throw new Error(
      'Prepared content preservation requires a validated, leased structured course import.',
    );
  if (args.operatorContext || args.adminContext || args.grantContext) {
    if (dedupeReadStrategy !== 'indexed_input_keys')
      throw new Error('Privileged imports require indexed dedupe reads.');
  }
  if (dedupeReadStrategy === 'full_course_backfill' && !privateOwnerId) {
    await ensureLegacyProblemsBackfilledForCourse(dataOwnerId, args.courseId);
  }

  const notebooks = await listOwnedCourseNotebooks(dataOwnerId, args.courseId);
  const allowedNotebookIds = new Set(notebooks.map((notebook) => notebook.id));
  const allowedNotebookIdList = Array.from(allowedNotebookIds);
  const problemNumberScopeWhere = courseProblemNumberScopeWhere(
    args.courseId,
    allowedNotebookIdList,
  );
  const insertedProblemIds: string[] = [];
  const reusedProblemIds = new Set<string>();
  const skippedDraftIds: string[] = [];
  const reusedDrafts: ProblemDraftWriteSummary['reusedDrafts'] = [];
  // This historical table field is the batch's data owner, not the authenticated
  // operator. Maintenance authorization above is explicit and never impersonates
  // a user request. The operator identity is retained in the import audit receipt.
  const batchScope = { ...args, userId: dataOwnerId };

  await prismaDb.$transaction(
    async (tx: Prisma.TransactionClient) => {
      await assertProblemImportBatchCommitLeaseTx(tx, batchScope);
      if (args.grantContext)
        assertCourseProblemImportGrant(args.grantContext, args.courseId, dataOwnerId);
      const chapterIds = [
        ...new Set(
          Object.values(args.chapterIdByDraftId ?? {}).filter((id): id is string => Boolean(id)),
        ),
      ];
      if (
        chapterIds.length > 0 &&
        (await tx.courseProblemChapter.count({
          where: { courseId: args.courseId, id: { in: chapterIds } },
        })) !== chapterIds.length
      )
        throw new Error('An import chapter does not belong to this course.');
      const existingProblemIdByKey = privateOwnerId
        ? await loadPrivateProblemDedupeStateTx(tx, args.courseId, privateOwnerId)
        : dedupeReadStrategy === 'indexed_input_keys'
          ? await loadIndexedCourseProblemDedupeStateTx({
              tx,
              courseId: args.courseId,
              notebookIds: allowedNotebookIdList,
              drafts: args.drafts,
            })
          : await ensureCourseProblemDedupeStateTx(tx, args.courseId);
      if (args.validateReusedDraft && existingProblemIdByKey.size > 0) {
        const existingRows = await tx.notebookProblem.findMany({
          where: { id: { in: Array.from(existingProblemIdByKey.values()) } },
          include: { secret: true },
        });
        const byId = new Map(existingRows.map((row) => [row.id, row]));
        for (const draft of args.drafts) {
          const existingId = existingProblemIdByKey.get(courseProblemDedupeKey(draft));
          if (!existingId) continue;
          const existing = byId.get(existingId);
          if (!existing) throw new Error('An existing question disappeared during import.');
          args.validateReusedDraft(draft, existing);
        }
      }
      const count = await tx.notebookProblem.count({
        where: problemNumberScopeWhere,
      });
      // 私有题不占课程的题号，公有层的编号保持连续。
      const firstProblemNumber = privateOwnerId
        ? null
        : await nextProblemNumberForScopeTx(tx, problemNumberScopeWhere);
      const touchedNotebookIds = new Set<string>();
      for (let index = 0; index < args.drafts.length; index += 1) {
        const draft = args.drafts[index];
        const notebookId = normalizeAssignedNotebookId(draft.notebookId, allowedNotebookIds);
        const dedupeKey = courseProblemDedupeKey(draft);
        const existingProblemId = existingProblemIdByKey.get(dedupeKey);
        if (existingProblemId) {
          reusedProblemIds.add(existingProblemId);
          skippedDraftIds.push(draft.draftId);
          reusedDrafts.push({
            draftId: draft.draftId,
            existingProblemId,
            dedupeKey,
          });
          continue;
        }
        const created = await createProblemFromDraftTx({
          tx,
          courseId: args.courseId,
          ownerId: privateOwnerId,
          notebookId,
          chapterId: args.chapterIdByDraftId?.[draft.draftId] ?? null,
          preservePreparedContent: args.preservePreparedContent,
          draft: draftWithImportBatchId({ ...draft, notebookId }, args.importBatchId),
          order: count + insertedProblemIds.length,
          problemNumber:
            firstProblemNumber === null ? null : firstProblemNumber + insertedProblemIds.length,
        });
        insertedProblemIds.push(created.id);
        existingProblemIdByKey.set(dedupeKey, created.id);
        if (notebookId) touchedNotebookIds.add(notebookId);
      }
      await recordProblemImportBatchPersistedCountTx(tx, {
        ...batchScope,
        persistedCount: insertedProblemIds.length,
        writeSummary: {
          requestedCount: args.drafts.length,
          insertedProblemIds: [...insertedProblemIds],
          reusedProblemIds: Array.from(reusedProblemIds).sort(),
          skippedDraftIds: [...skippedDraftIds],
          reusedDrafts: [...reusedDrafts],
        },
      });
      if (insertedProblemIds.length > 0) {
        await touchOwnersAfterProblemWriteTx({
          tx,
          courseId: args.courseId,
          notebookIds: Array.from(touchedNotebookIds),
        });
        if (args.publishCourseVersion && !privateOwnerId)
          await tx.course.update({
            where: { id: args.courseId },
            data: { contentVersion: { increment: 1 } },
          });
      }
    },
    {
      maxWait: 20_000,
      timeout: 60_000,
    },
  );

  const problems =
    args.returnProblems === false || args.operatorContext || args.adminContext || args.grantContext
      ? []
      : await listCourseProblemsForUser(dataOwnerId, args.courseId);
  return {
    problems,
    writeSummary: {
      requestedCount: args.drafts.length,
      insertedProblemIds,
      reusedProblemIds: Array.from(reusedProblemIds).sort(),
      skippedDraftIds,
      reusedDrafts,
    },
  };
}

export async function createCourseProblemsFromDrafts(
  args: CreateCourseProblemsFromDraftsArgs,
): Promise<NotebookProblemSummary[]> {
  return (await createCourseProblemsFromDraftsInternal(args)).problems;
}

export async function createCourseProblemsFromDraftsWithSummary(
  args: CreateCourseProblemsFromDraftsArgs,
): Promise<CourseProblemDraftWriteResult> {
  return createCourseProblemsFromDraftsInternal(args);
}

export async function updateNotebookProblem(args: {
  userId: string;
  notebookId: string;
  problemId: string;
  patch: {
    title?: string;
    status?: string;
    points?: number;
    order?: number;
    difficulty?: string;
    publicContent?: unknown;
    grading?: unknown;
    secretJudge?: unknown | null;
  };
}): Promise<NotebookProblemRecordForOwner> {
  const notebook = await requireNotebookOwnership(args.userId, args.notebookId);
  const current = await getNotebookProblemForUser(args.userId, args.notebookId, args.problemId);

  const publicContent = args.patch.publicContent
    ? notebookProblemPublicContentSchema.parse(args.patch.publicContent)
    : current.problem.publicContent;
  const grading = args.patch.grading
    ? notebookProblemGradingSchema.parse(args.patch.grading)
    : current.problem.grading;
  const status = args.patch.status
    ? notebookProblemStatusSchema.parse(args.patch.status)
    : current.problem.status;
  const difficulty = args.patch.difficulty
    ? notebookProblemDifficultySchema.parse(args.patch.difficulty)
    : current.problem.difficulty;

  const effectiveSecretJudge =
    args.patch.secretJudge === null
      ? undefined
      : args.patch.secretJudge
        ? (args.patch.secretJudge as NotebookProblemSecretJudge)
        : current.secretJudge;

  const normalizedDraft = normalizeDraftForPersistence(
    await withCodeReferenceVerification(
      notebookProblemImportDraftSchema.parse({
        draftId: current.problem.id,
        notebookId: current.problem.notebookId ?? null,
        title: args.patch.title ?? current.problem.title,
        type: current.problem.type,
        status,
        source: current.problem.source,
        points: args.patch.points ?? current.problem.points,
        tags: [],
        difficulty,
        publicContent,
        grading,
        secretJudge: effectiveSecretJudge,
        sourceMeta: current.problem.sourceMeta,
        validationErrors: [],
      }),
    ),
    args.patch.order ?? current.problem.order,
  );

  const updated = (await prismaDb.$transaction(async (tx: Prisma.TransactionClient) => {
    const courseId = notebook.courseId ?? current.problem.courseId ?? null;
    const dedupeKey = courseId ? courseProblemDedupeKey(normalizedDraft) : null;
    if (courseId && dedupeKey) {
      const existingProblemId = (await ensureCourseProblemDedupeStateTx(tx, courseId)).get(
        dedupeKey,
      );
      if (existingProblemId && existingProblemId !== args.problemId) {
        throw new DuplicateCourseProblemError(existingProblemId);
      }
    }
    const row = await tx.notebookProblem.update({
      where: { id: args.problemId },
      data: {
        title: normalizedDraft.title,
        status: normalizedDraft.status,
        order: args.patch.order ?? current.problem.order,
        points: normalizedDraft.points,
        difficulty: normalizedDraft.difficulty,
        publicContentJson: toPrismaJson(normalizedDraft.publicContent),
        gradingJson: toPrismaJson(normalizedDraft.grading),
        sourceMeta: toPrismaNullableJson(normalizedDraft.sourceMeta),
        dedupeKey,
        ...(courseId ? { courseId } : {}),
      },
      include: {
        notebook: {
          select: {
            id: true,
            name: true,
            courseId: true,
          },
        },
      },
    });

    if (args.patch.secretJudge === null) {
      await tx.notebookProblemSecret.deleteMany({ where: { problemId: args.problemId } });
    } else if (normalizedDraft.secretJudge) {
      await tx.notebookProblemSecret.upsert({
        where: { problemId: args.problemId },
        create: {
          problemId: args.problemId,
          secretJudgeJson: toPrismaJson(normalizedDraft.secretJudge),
        },
        update: {
          secretJudgeJson: toPrismaJson(normalizedDraft.secretJudge),
        },
      });
    }

    await touchOwnersAfterProblemWriteTx({
      tx,
      courseId: notebook.courseId,
      notebookIds: [args.notebookId],
    });
    return row;
  })) as unknown as ProblemRow;

  const problem = notebookProblemRecordSchema.parse({
    id: updated.id,
    courseId: updated.courseId ?? updated.notebook?.courseId ?? notebook.courseId,
    notebookId: updated.notebookId,
    notebookName: updated.notebook?.name ?? undefined,
    title: updated.title,
    type: updated.type,
    status: updated.status,
    source: updated.source,
    order: updated.order,
    problemNumber: updated.problemNumber,
    points: updated.points,
    tags: updated.tags ?? [],
    difficulty: updated.difficulty,
    publicContent: updated.publicContentJson,
    grading: updated.gradingJson,
    sourceMeta: updated.sourceMeta ?? {},
    createdAt: updated.createdAt.getTime(),
    updatedAt: updated.updatedAt.getTime(),
  });

  return normalizedDraft.secretJudge
    ? {
        ...problem,
        secretJudge: normalizedDraft.secretJudge,
      }
    : problem;
}

export async function updateCourseProblem(args: {
  userId: string;
  courseId: string;
  problemId: string;
  /** Internal reviewed-content callers can retain exact Markdown and private answers. */
  preservePreparedContent?: boolean;
  patch: {
    notebookId?: string | null;
    chapterId?: string | null;
    title?: string;
    status?: string;
    points?: number;
    order?: number;
    difficulty?: string;
    type?: 'multipart';
    sourceMeta?: Record<string, unknown>;
    publicContent?: unknown;
    grading?: unknown;
    secretJudge?: unknown | null;
  };
}): Promise<NotebookProblemRecordForOwner> {
  // 学员可以改自己的私有题；公有层只有课程主人能改（学员要改先「复制到我的」）。
  const ownPrivateProblem = await prismaDb.notebookProblem.findFirst({
    where: { id: args.problemId, courseId: args.courseId, ownerId: args.userId },
    select: { id: true },
  });
  if (!ownPrivateProblem) await requireCourseMaterialWriter(prisma, args.userId, args.courseId);
  const dataOwnerId = ownPrivateProblem
    ? args.userId
    : (await requireCourseOwnership(args.userId, args.courseId)).ownerId;
  const notebooks = await listOwnedCourseNotebooks(dataOwnerId, args.courseId);
  const allowedNotebookIds = new Set(notebooks.map((notebook) => notebook.id));
  const current = await getCourseProblemForUser(args.userId, args.courseId, args.problemId, {
    includeSecretJudgeForEvaluation: Boolean(ownPrivateProblem),
  });

  const publicContent = args.patch.publicContent
    ? notebookProblemPublicContentSchema.parse(args.patch.publicContent)
    : current.problem.publicContent;
  const grading = args.patch.grading
    ? notebookProblemGradingSchema.parse(args.patch.grading)
    : current.problem.grading;
  const status = args.patch.status
    ? notebookProblemStatusSchema.parse(args.patch.status)
    : current.problem.status;
  const difficulty = args.patch.difficulty
    ? notebookProblemDifficultySchema.parse(args.patch.difficulty)
    : current.problem.difficulty;

  const effectiveSecretJudge =
    args.patch.secretJudge === null
      ? undefined
      : args.patch.secretJudge
        ? (args.patch.secretJudge as NotebookProblemSecretJudge)
        : current.secretJudge;

  const nextNotebookId =
    args.patch.notebookId !== undefined
      ? normalizeAssignedNotebookId(args.patch.notebookId, allowedNotebookIds)
      : (current.problem.notebookId ?? null);
  const nextChapterId =
    args.patch.chapterId !== undefined ? args.patch.chapterId : (current.problem.chapterId ?? null);
  if (nextChapterId) {
    const chapter = await prismaDb.courseProblemChapter.findFirst({
      where: { id: nextChapterId, courseId: args.courseId },
      select: { id: true },
    });
    if (!chapter) throw new Error('所选章节不存在或不属于当前课程。');
  }

  const normalizedDraft = normalizeDraftForPersistence(
    await withCodeReferenceVerification(
      notebookProblemImportDraftSchema.parse({
        draftId: current.problem.id,
        notebookId: nextNotebookId,
        title: args.patch.title ?? current.problem.title,
        type: args.patch.type ?? current.problem.type,
        status,
        source: current.problem.source,
        points: args.patch.points ?? current.problem.points,
        tags: [],
        difficulty,
        publicContent,
        grading,
        secretJudge: effectiveSecretJudge,
        sourceMeta: args.patch.sourceMeta ?? current.problem.sourceMeta,
        validationErrors: [],
      }),
    ),
    args.patch.order ?? current.problem.order,
    args.preservePreparedContent === true,
  );

  const updated = (await prismaDb.$transaction(async (tx: Prisma.TransactionClient) => {
    const dedupeKey = courseProblemDedupeKey(normalizedDraft);
    const existingProblemId = (await ensureCourseProblemDedupeStateTx(tx, args.courseId)).get(
      dedupeKey,
    );
    if (existingProblemId && existingProblemId !== args.problemId) {
      throw new DuplicateCourseProblemError(existingProblemId);
    }
    const row = await tx.notebookProblem.update({
      where: { id: args.problemId },
      data: {
        title: normalizedDraft.title,
        type: normalizedDraft.type,
        status: normalizedDraft.status,
        order: args.patch.order ?? current.problem.order,
        points: normalizedDraft.points,
        difficulty: normalizedDraft.difficulty,
        publicContentJson: toPrismaJson(normalizedDraft.publicContent),
        gradingJson: toPrismaJson(normalizedDraft.grading),
        sourceMeta: toPrismaNullableJson(normalizedDraft.sourceMeta),
        dedupeKey,
        courseId: args.courseId,
        notebookId: nextNotebookId,
        chapterId: nextChapterId,
      },
      include: {
        notebook: {
          select: {
            id: true,
            name: true,
            courseId: true,
          },
        },
        chapter: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (args.patch.secretJudge === null) {
      await tx.notebookProblemSecret.deleteMany({ where: { problemId: args.problemId } });
    } else if (normalizedDraft.secretJudge) {
      await tx.notebookProblemSecret.upsert({
        where: { problemId: args.problemId },
        create: {
          problemId: args.problemId,
          secretJudgeJson: toPrismaJson(normalizedDraft.secretJudge),
        },
        update: {
          secretJudgeJson: toPrismaJson(normalizedDraft.secretJudge),
        },
      });
    }

    await touchOwnersAfterProblemWriteTx({
      tx,
      courseId: args.courseId,
      notebookIds: [current.problem.notebookId, nextNotebookId],
    });
    return row;
  })) as unknown as ProblemRow;

  const problem = notebookProblemRecordSchema.parse({
    id: updated.id,
    courseId: updated.courseId ?? updated.notebook?.courseId ?? args.courseId,
    notebookId: updated.notebookId,
    notebookName: updated.notebook?.name ?? undefined,
    chapterId: updated.chapterId,
    chapterName: updated.chapter?.name ?? undefined,
    title: updated.title,
    type: updated.type,
    status: updated.status,
    source: updated.source,
    order: updated.order,
    problemNumber: updated.problemNumber,
    points: updated.points,
    tags: updated.tags ?? [],
    difficulty: updated.difficulty,
    publicContent: updated.publicContentJson,
    grading: updated.gradingJson,
    sourceMeta: updated.sourceMeta ?? {},
    createdAt: updated.createdAt.getTime(),
    updatedAt: updated.updatedAt.getTime(),
  });

  return normalizedDraft.secretJudge
    ? {
        ...problem,
        secretJudge: normalizedDraft.secretJudge,
      }
    : problem;
}

export async function deleteNotebookProblem(args: {
  userId: string;
  notebookId: string;
  problemId: string;
}): Promise<void> {
  const notebook = await requireNotebookOwnership(args.userId, args.notebookId);
  await getNotebookProblemForUser(args.userId, args.notebookId, args.problemId);

  await prismaDb.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.notebookProblem.delete({
      where: { id: args.problemId },
    });
    await touchOwnersAfterProblemWriteTx({
      tx,
      courseId: notebook.courseId,
      notebookIds: [args.notebookId],
    });
  });
}

export async function assignUnassignedCourseProblemsToNotebooks(args: {
  userId: string;
  courseId: string;
  assignments: Array<{ problemId: string; notebookId: string }>;
}): Promise<{
  assignedCount: number;
  assignedProblemIds: string[];
  touchedNotebookIds: string[];
}> {
  const access = await findCourseAccess(prisma, args.userId, args.courseId);
  if (!access || (!access.assistant && access.role !== 'owner'))
    throw new Error('Course not found');

  const notebooks = await prisma.notebook.findMany({
    where: {
      courseId: args.courseId,
      ownerId: access.assistant ? access.ownerId : args.userId,
      removedAt: null,
    },
    select: { id: true },
  });
  const allowedNotebookIds = new Set(notebooks.map((notebook) => notebook.id));
  const problemIdsByNotebook = new Map<string, Set<string>>();
  for (const assignment of args.assignments) {
    const notebookId = assignment.notebookId.trim();
    const problemId = assignment.problemId.trim();
    if (!problemId || !allowedNotebookIds.has(notebookId)) continue;
    const problemIds = problemIdsByNotebook.get(notebookId) ?? new Set<string>();
    problemIds.add(problemId);
    problemIdsByNotebook.set(notebookId, problemIds);
  }
  if (problemIdsByNotebook.size === 0) {
    return { assignedCount: 0, assignedProblemIds: [], touchedNotebookIds: [] };
  }

  return prisma.$transaction(async (tx) => {
    let assignedCount = 0;
    const assignedProblemIds: string[] = [];
    const touchedNotebookIds: string[] = [];
    for (const [notebookId, problemIds] of problemIdsByNotebook) {
      const ids = Array.from(problemIds);
      const existing = await tx.notebookProblem.findMany({
        where: {
          id: { in: ids },
          courseId: args.courseId,
          notebookId: null,
          ownerId: null,
          status: { not: 'archived' },
        },
        select: { id: true },
      });
      if (existing.length === 0) continue;
      const assignableIds = existing.map((problem) => problem.id);
      const result = await tx.notebookProblem.updateMany({
        where: {
          id: { in: assignableIds },
          courseId: args.courseId,
          notebookId: null,
          status: { not: 'archived' },
        },
        data: { notebookId },
      });
      if (result.count <= 0) continue;
      const assigned = await tx.notebookProblem.findMany({
        where: { id: { in: assignableIds }, courseId: args.courseId, notebookId },
        select: { id: true },
      });
      assignedCount += result.count;
      assignedProblemIds.push(...assigned.map((problem) => problem.id));
      touchedNotebookIds.push(notebookId);
    }
    await touchOwnersAfterProblemWriteTx({
      tx,
      courseId: args.courseId,
      notebookIds: touchedNotebookIds,
    });
    return {
      assignedCount,
      assignedProblemIds: Array.from(new Set(assignedProblemIds)),
      touchedNotebookIds: Array.from(new Set(touchedNotebookIds)),
    };
  });
}

export async function deleteCourseProblem(args: {
  userId: string;
  courseId: string;
  problemId: string;
}): Promise<void> {
  await requireCourseMaterialWriter(prisma, args.userId, args.courseId);
  await requireCourseOwnership(args.userId, args.courseId);
  const current = await getCourseProblemForUser(args.userId, args.courseId, args.problemId, {
    skipMaintenance: true,
  });
  await prismaDb.notebookProblem.delete({
    where: { id: args.problemId },
  });

  // Summary columns are derived caches. A slow or interrupted remote
  // aggregation must not roll back (or misreport) the primary deletion.
  try {
    await touchOwnersAfterProblemWrite({
      courseId: args.courseId,
      notebookIds: [current.problem.notebookId],
    });
  } catch (error) {
    console.warn('[course-problem-delete] summary refresh failed after deletion', {
      courseId: args.courseId,
      problemId: args.problemId,
      notebookId: current.problem.notebookId,
      error,
    });
  }
}

export async function createNotebookProblemAttempt(args: {
  id?: string;
  createdAt?: Date;
  userId: string;
  problemId: string;
  kind: 'run' | 'submit' | 'answer';
  status: 'pending' | 'passed' | 'failed' | 'partial' | 'error';
  score?: number | null;
  answer: NotebookProblemAttemptAnswer;
  result?: NotebookProblemAttemptResult;
  activeDurationMs?: number | null;
  timingSource?: string | null;
  /** Ungraded learning snapshots retain the learner's assessed progress and counts. */
  preserveProgress?: boolean;
  /** A server grader verified the whole submission. */
  brawlVerified?: boolean;
  /** Set only for a verified submission from a classroom entry. */
  classSessionId?: string | null;
}): Promise<NotebookProblemAttemptRecord> {
  // mapAttemptRow validates again after commit. Reject invalid payloads before
  // persistence so a response failure cannot leave a saved, counted submission.
  problemAttemptWriteSchema.parse(args);
  const created = (await prismaDb.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${args.userId}, 37501))`;
    const attempt = await tx.notebookProblemAttempt.create({
      data: {
        ...(args.id ? { id: args.id } : {}),
        createdAt: args.createdAt ?? new Date(),
        userId: args.userId,
        problemId: args.problemId,
        kind: args.kind,
        status: args.status,
        score: args.score ?? null,
        answerJson: toPrismaJson(args.answer),
        resultJson: args.result ? toPrismaJson(args.result) : undefined,
        activeDurationMs: args.activeDurationMs ?? null,
        timingSource: args.timingSource ?? null,
        classSessionId: args.classSessionId ?? null,
        brawlVerified: args.brawlVerified === true,
      },
    });

    const priorRound =
      args.createdAt &&
      (await tx.notebookProblemProgress.findFirst({
        where: { userId: args.userId, problemId: args.problemId, resetAt: { gte: args.createdAt } },
        select: { id: true },
      }));
    if (!args.preserveProgress && !priorRound) {
      await tx.notebookProblemProgress.upsert({
        where: {
          problemId_userId: {
            problemId: args.problemId,
            userId: args.userId,
          },
        },
        update: {
          latestAttemptId: attempt.id,
          status: args.status,
          score: args.score ?? null,
          lastAttemptAt: attempt.createdAt,
          attemptedCount: { increment: 1 },
          ...(args.status === 'passed' ? { passedCount: { increment: 1 } } : {}),
        },
        create: {
          problemId: args.problemId,
          userId: args.userId,
          latestAttemptId: attempt.id,
          status: args.status,
          score: args.score ?? null,
          attemptedCount: 1,
          passedCount: args.status === 'passed' ? 1 : 0,
          lastAttemptAt: attempt.createdAt,
        },
      });
    }

    if (args.kind !== 'run' && !args.preserveProgress) {
      if (args.brawlVerified && args.status === 'passed')
        await awardBrawlPracticePoints(tx, args.userId, args.problemId, attempt.id);
      const problem = await tx.notebookProblem.findUnique({
        where: { id: args.problemId },
        select: { courseId: true, notebookId: true, notebook: { select: { courseId: true } } },
      });
      const courseId = problem?.courseId || problem?.notebook?.courseId;
      if (courseId)
        await enqueueJob(tx, {
          ownerId: args.userId,
          courseId,
          kind: 'learner-note',
          key: `attempt:${attempt.id}`,
          payload: {
            attemptId: attempt.id,
            ...(problem?.notebookId ? { notebookId: problem.notebookId } : {}),
          },
        });
    }

    return attempt;
  })) as unknown as ProblemAttemptRow;

  const attempt = mapAttemptRow(created);

  // 提交、运行测试、查看答案/隐藏测试都可能是「卡住」的证据；写记忆在作答事务之后，失败不影响作答。
  try {
    await recordProblemAttemptMemorySignal({ prisma: prismaDb, attempt });
  } catch (error) {
    console.warn('[problem-attempt] learner-memory write failed after commit', {
      attemptId: attempt.id,
      problemId: attempt.problemId,
      error,
    });
  }

  return attempt;
}

/** Call after checking access to the problem. Match the exact submitted source. */
export async function hasPassedPublicCodeRun(args: {
  userId: string;
  problemId: string;
  code: string;
}): Promise<boolean> {
  const run = await prismaDb.notebookProblemAttempt.findFirst({
    where: {
      userId: args.userId,
      problemId: args.problemId,
      kind: 'run',
      AND: [
        { answerJson: { path: ['code'], equals: args.code } },
        { resultJson: { path: ['runTarget'], equals: 'public' } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    select: { status: true },
  });
  return run?.status === 'passed';
}

/** 平时提交的次数。课堂入口的提交（带 classSessionId）不占这个名额。 */
export async function countNotebookProblemSubmissions(args: {
  userId: string;
  problemId: string;
}): Promise<number> {
  const attempts = await prismaDb.notebookProblemAttempt.findMany({
    where: {
      userId: args.userId,
      problemId: args.problemId,
      kind: { in: ['submit', 'answer'] },
      classSessionId: null,
    },
    select: { resultJson: true },
  });
  return attempts.filter((attempt) => {
    const event = (attempt.resultJson as { event?: unknown } | null)?.event;
    return (
      event !== 'solution_viewed' && event !== 'hidden_tests_viewed' && event !== 'answer_reset'
    );
  }).length;
}

/** 大题逐问判分要沿用上一次各小问的结果和作答。 */
export async function getLatestNotebookProblemSubmission(args: {
  userId: string;
  problemId: string;
}): Promise<Pick<NotebookProblemAttemptRecord, 'answer' | 'result'> | null> {
  const rows = (await prismaDb.notebookProblemAttempt.findMany({
    where: {
      userId: args.userId,
      problemId: args.problemId,
      kind: { in: ['submit', 'answer'] },
      classSessionId: null,
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  })) as unknown as ProblemAttemptRow[];
  const row = rows.find((row) => {
    const event = (row.resultJson as { event?: string } | null)?.event;
    return (
      event !== 'solution_viewed' && event !== 'hidden_tests_viewed' && event !== 'answer_reset'
    );
  });
  if (!row) return null;
  const attempt = mapAttemptRow(row);
  return { answer: attempt.answer, result: attempt.result };
}

export async function listNotebookProblemAttempts(args: {
  userId: string;
  notebookId: string;
  problemId: string;
}): Promise<NotebookProblemAttemptRecord[]> {
  await getNotebookProblemForUser(args.userId, args.notebookId, args.problemId);
  const rows = (await prismaDb.notebookProblemAttempt.findMany({
    where: {
      userId: args.userId,
      problemId: args.problemId,
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
  })) as unknown as ProblemAttemptRow[];
  return rows.map(mapAttemptRow);
}

export async function listCourseProblemAttempts(args: {
  userId: string;
  courseId: string;
  problemId: string;
}): Promise<NotebookProblemAttemptRecord[]> {
  await getCourseProblemForUser(args.userId, args.courseId, args.problemId, {
    skipMaintenance: true,
  });
  const rows = (await prismaDb.notebookProblemAttempt.findMany({
    where: {
      userId: args.userId,
      problemId: args.problemId,
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
  })) as unknown as ProblemAttemptRow[];
  return rows.map(mapAttemptRow);
}

/** Manual authoring uses the same delivery and executable-example gates as generated problems. */
export async function createManualCourseProblem(args: {
  userId: string;
  courseId: string;
  chapterId?: string | null;
  draft: NotebookProblemImportDraft;
}) {
  // 学员（商城加入的课）手动加的题放在自己的私有层，别人看不到。
  const accessRole = await requireCourseReadAccess(args.userId, args.courseId);
  if (accessRole === 'owner') await requireCourseMaterialWriter(prisma, args.userId, args.courseId);
  const privateOwnerId = accessRole === 'owner' ? null : args.userId;
  const parsed = notebookProblemImportDraftSchema.parse({
    ...args.draft,
    source: 'manual',
    notebookId: null,
    sourceMeta: {},
    validationErrors: [],
  });
  if (parsed.type !== parsed.publicContent.type || parsed.type !== parsed.grading.type)
    throw new Error('题型、题面和答案类型不一致。');
  const verified = normalizeDraftForPersistence(await withCodeReferenceVerification(parsed), 0);
  if (parsed.status === 'published' && verified.status !== 'published')
    throw new Error(
      `暂时无法发布：${verified.validationErrors.join('；') || '请补全并验证参考答案、示例及测试用例。'}`,
    );
  return prismaDb.$transaction(
    async (tx) => {
      if (
        args.chapterId &&
        !(await tx.courseProblemChapter.findFirst({
          where: { id: args.chapterId, courseId: args.courseId },
        }))
      )
        throw new Error('所选章节不存在或不属于当前课程。');
      const keys = privateOwnerId
        ? await loadPrivateProblemDedupeStateTx(tx, args.courseId, privateOwnerId)
        : await ensureCourseProblemDedupeStateTx(tx, args.courseId);
      if (keys.has(courseProblemDedupeKey(verified)))
        throw new Error('题库中已存在相同题目，请勿重复添加。');
      const last = await tx.notebookProblem.aggregate({
        where: { courseId: args.courseId },
        _max: { order: true },
      });
      const created = await createProblemFromDraftTx({
        tx,
        courseId: args.courseId,
        chapterId: args.chapterId,
        draft: verified,
        order: (last._max.order ?? -1) + 1,
        problemNumber: privateOwnerId
          ? null
          : await nextProblemNumberForScopeTx(tx, { courseId: args.courseId }),
        ownerId: privateOwnerId,
      });
      await touchOwnersAfterProblemWriteTx({ tx, courseId: args.courseId, notebookIds: [] });
      return { id: created.id, status: created.status };
    },
    { maxWait: 15_000, timeout: 60_000 },
  );
}
