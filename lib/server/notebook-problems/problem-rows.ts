import type { Prisma } from '@/lib/server/generated-prisma';
import {
  notebookProblemSummarySchema,
  type NotebookProblemRecord,
  type NotebookProblemSecretJudge,
  type NotebookProblemSummary,
} from '@/lib/problem-bank';
import { prisma as prismaDb } from '@/lib/server/prisma';

export type ProblemRow = {
  id: string;
  courseId: string | null;
  notebookId: string | null;
  chapterId: string | null;
  title: string;
  type: string;
  status: string;
  source: string;
  order: number;
  problemNumber: number | null;
  points: number;
  tags: string[];
  difficulty: string;
  publicContentJson: unknown;
  gradingJson: unknown;
  sourceMeta: unknown;
  createdAt: Date;
  updatedAt: Date;
  notebook?: {
    id: string;
    name: string;
    courseId: string | null;
  } | null;
  chapter?: {
    id: string;
    name: string;
  } | null;
  secret?: {
    secretJudgeJson: unknown;
  } | null;
  progress?: ProblemInlineProgressRow[];
};

export type ProblemInlineProgressRow = {
  status: string;
  score: number | null;
  attemptedCount: number;
  passedCount: number;
  lastAttemptAt: Date | null;
  latestAttempt: {
    id: string;
    createdAt: Date;
  } | null;
};

export type ProblemAttemptRow = {
  id: string;
  problemId: string;
  userId: string;
  kind: string;
  status: string;
  score: number | null;
  answerJson: unknown;
  resultJson: unknown;
  activeDurationMs: number | null;
  timingSource: string | null;
  classSessionId?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ProblemWithSecretRow = ProblemRow & {
  secret: {
    secretJudgeJson: unknown;
  } | null;
};

export type NotebookProblemSummaryForUser = NotebookProblemSummary & {
  secretJudge?: NotebookProblemSecretJudge;
  /** public = 课程公有层；mine = 自己加的私有题 */
  layer?: 'public' | 'mine';
  /** 上次打开课程以来，发布者新加的题 */
  isNew?: boolean;
  /** 发布者改过题面，而自己上次作答在那之前 */
  contentUpdated?: boolean;
};

export type NotebookProblemRecordForOwner = NotebookProblemRecord & {
  secretJudge?: NotebookProblemSecretJudge;
};

export function mapProblemRow(
  row: ProblemRow,
  latestAttempt?: Pick<ProblemAttemptRow, 'id' | 'status' | 'score' | 'createdAt'> | null,
  attemptStats?: { attemptedCount: number; passedCount: number } | null,
  classStats?: {
    studentCount: number;
    attemptedStudentCount: number;
    passedStudentCount: number;
  } | null,
): NotebookProblemSummaryForUser {
  const resolvedCourseId = row.courseId ?? row.notebook?.courseId ?? null;
  const problem = notebookProblemSummarySchema.parse({
    id: row.id,
    courseId: resolvedCourseId,
    notebookId: row.notebookId,
    notebookName: row.notebook?.name ?? undefined,
    chapterId: row.chapterId,
    chapterName: row.chapter?.name ?? undefined,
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
    attemptStats: attemptStats ?? null,
    classStats: classStats ?? null,
    latestAttempt: latestAttempt
      ? {
          id: latestAttempt.id,
          status: latestAttempt.status,
          score: latestAttempt.score,
          createdAt: latestAttempt.createdAt.getTime(),
        }
      : null,
  });

  return row.secret?.secretJudgeJson
    ? {
        ...problem,
        secretJudge: row.secret.secretJudgeJson as NotebookProblemSecretJudge,
      }
    : problem;
}

export function latestAttemptFromProgress(
  progress: ProblemInlineProgressRow | null | undefined,
): Pick<ProblemAttemptRow, 'id' | 'status' | 'score' | 'createdAt'> | null {
  if (!progress?.latestAttempt) return null;
  return {
    id: progress.latestAttempt.id,
    status: progress.status,
    score: progress.score,
    createdAt: progress.lastAttemptAt ?? progress.latestAttempt.createdAt,
  };
}

export async function listLatestAttemptsForUser(
  userId: string,
  problemIds: string[],
): Promise<
  Map<
    string,
    {
      attempt: ProblemAttemptRow;
      attemptStats: { attemptedCount: number; passedCount: number };
    }
  >
> {
  if (problemIds.length === 0) return new Map();

  const progressRows = await prismaDb.notebookProblemProgress.findMany({
    where: {
      userId,
      problemId: { in: problemIds },
    },
    select: {
      problemId: true,
      latestAttemptId: true,
      attemptedCount: true,
      passedCount: true,
    },
  });

  const latestAttemptIds = progressRows
    .map((row) => row.latestAttemptId)
    .filter((id): id is string => Boolean(id));
  const attemptsById =
    latestAttemptIds.length > 0
      ? new Map(
          (
            (await prismaDb.notebookProblemAttempt.findMany({
              where: { id: { in: latestAttemptIds } },
            })) as unknown as ProblemAttemptRow[]
          ).map((attempt) => [attempt.id, attempt] as const),
        )
      : new Map<string, ProblemAttemptRow>();

  const latestByProblemId = new Map<
    string,
    {
      attempt: ProblemAttemptRow;
      attemptStats: { attemptedCount: number; passedCount: number };
    }
  >();
  for (const row of progressRows) {
    const attempt = row.latestAttemptId ? attemptsById.get(row.latestAttemptId) : null;
    if (attempt) {
      latestByProblemId.set(row.problemId, {
        attempt,
        attemptStats: {
          attemptedCount: row.attemptedCount,
          passedCount: row.passedCount,
        },
      });
    }
  }

  const missingProblemIds = problemIds.filter((problemId) => !latestByProblemId.has(problemId));
  if (missingProblemIds.length === 0) return latestByProblemId;

  const attempts = (await prismaDb.notebookProblemAttempt.findMany({
    where: {
      userId,
      problemId: { in: missingProblemIds },
    },
    orderBy: [{ createdAt: 'desc' }],
  })) as unknown as ProblemAttemptRow[];

  const gradedAttempts = attempts.filter((attempt) => {
    const event = (attempt.resultJson as { event?: unknown } | null)?.event;
    return (
      event !== 'solution_viewed' && event !== 'hidden_tests_viewed' && event !== 'answer_reset'
    );
  });
  const fallbackCounts = new Map<string, { attemptedCount: number; passedCount: number }>();
  for (const attempt of gradedAttempts) {
    const counts = fallbackCounts.get(attempt.problemId) ?? { attemptedCount: 0, passedCount: 0 };
    counts.attemptedCount += 1;
    if (attempt.status === 'passed') counts.passedCount += 1;
    fallbackCounts.set(attempt.problemId, counts);
  }
  for (const attempt of gradedAttempts) {
    if (!latestByProblemId.has(attempt.problemId)) {
      latestByProblemId.set(attempt.problemId, {
        attempt,
        attemptStats: fallbackCounts.get(attempt.problemId) ?? {
          attemptedCount: 1,
          passedCount: attempt.status === 'passed' ? 1 : 0,
        },
      });
    }
  }
  return latestByProblemId;
}

export async function loadProblemsWithNotebook(args: {
  where: Prisma.NotebookProblemWhereInput;
  includeSecret?: boolean;
  latestAttemptUserId?: string;
}): Promise<ProblemRow[]> {
  return (await prismaDb.notebookProblem.findMany({
    where: args.where,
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
      ...(args.includeSecret ? { secret: true } : {}),
      ...(args.latestAttemptUserId
        ? {
            progress: {
              where: { userId: args.latestAttemptUserId },
              take: 1,
              select: {
                status: true,
                score: true,
                attemptedCount: true,
                passedCount: true,
                lastAttemptAt: true,
                latestAttempt: {
                  select: {
                    id: true,
                    createdAt: true,
                  },
                },
              },
            },
          }
        : {}),
    },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  })) as unknown as ProblemRow[];
}
