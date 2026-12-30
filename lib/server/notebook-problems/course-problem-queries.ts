import { Prisma } from '@/lib/server/generated-prisma';
import { problemLayerSql } from '@/lib/server/store-course-layers';
import { withCourseEnrollmentSchemaFallback } from '@/lib/server/repositories/course-enrollment-repository';
import {
  type ProblemInlineProgressRow,
  type NotebookProblemSummaryForUser,
  mapProblemRow,
} from './problem-rows';
import { activeTeachingAssistantCourseIdsSql } from './problem-access';
import { prisma as prismaDb } from '@/lib/server/prisma';

export type ProblemCourseSummaryRow = {
  id: string;
  courseId: string | null;
  notebookId: string | null;
  chapterId: string | null;
  title: string;
  type: string;
  status: string;
  tags: string[];
  difficulty: string;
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
  progress?: ProblemInlineProgressRow[];
};

type FlatCourseProblemRow = {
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
  notebookName: string | null;
  notebookCourseId: string | null;
  chapterName: string | null;
  secretJudgeJson: unknown | null;
  latestAttemptId: string | null;
  latestAttemptStatus: string | null;
  latestAttemptScore: number | null;
  latestAttemptCreatedAt: Date | null;
  attemptedCount: number | null;
  passedCount: number | null;
  classStudentCount: number;
  classAttemptedStudentCount: number;
  classPassedStudentCount: number;
  filteredCount: number;
  ownerId: string | null;
  isNewForUser: boolean;
  contentUpdatedAt: Date | null;
};

export type CourseProblemPageFilters = {
  searchQuery?: string;
  practiceFilter?: 'all' | 'review' | 'wrong' | 'unattempted' | 'mastered';
  typeFilter?: string;
  difficultyFilter?: string;
  chapterFilter?: string;
  statusFilter?: string;
  notebookId?: string;
};

export type CourseProblemPageResult = {
  problems: NotebookProblemSummaryForUser[];
  page: number;
  pageSize: number;
  totalCount: number;
  bankStats: CourseProblemBankAggregateStats;
};

export type CourseProblemBankAggregateStats = {
  allProblemCount: number;
  total: number;
  attempted: number;
  mastered: number;
  review: number;
  wrong: number;
  unattempted: number;
  masteryPercent: number;
  unfiledCount: number;
  hasTranslations: boolean;
  difficultyCounts: { easy: number; medium: number; hard: number };
  chapterProgress: Array<{
    chapter: string;
    attemptedCount: number;
    totalCount: number;
    percent: number;
  }>;
};

type CourseProblemBankStatsRow = Omit<
  CourseProblemBankAggregateStats,
  'difficultyCounts' | 'chapterProgress'
> & {
  easyCount: number;
  mediumCount: number;
  hardCount: number;
  chapterProgress: unknown;
};

function buildCourseProblemPageFilterSql(filters?: CourseProblemPageFilters): Prisma.Sql {
  const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];
  const searchQuery = filters?.searchQuery?.trim();
  if (searchQuery) {
    const pattern = `%${searchQuery}%`;
    conditions.push(Prisma.sql`(
      p."title" ILIKE ${pattern}
      OR p."publicContentJson"::text ILIKE ${pattern}
      OR COALESCE(n."name", '') ILIKE ${pattern}
      OR COALESCE(chapter."name", '') ILIKE ${pattern}
      OR COALESCE(p."problemNumber"::text, (p."order" + 1)::text) ILIKE ${pattern}
    )`);
  }
  if (filters?.typeFilter && filters.typeFilter !== 'all') {
    conditions.push(Prisma.sql`p."type"::text = ${filters.typeFilter}`);
  }
  if (filters?.difficultyFilter && filters.difficultyFilter !== 'all') {
    conditions.push(Prisma.sql`p."difficulty"::text = ${filters.difficultyFilter}`);
  }
  if (filters?.statusFilter && filters.statusFilter !== 'all') {
    conditions.push(Prisma.sql`p."status"::text = ${filters.statusFilter}`);
  }
  if (filters?.notebookId) {
    conditions.push(Prisma.sql`p."notebookId" = ${filters.notebookId}`);
  }
  if (filters?.chapterFilter === '__unfiled__') {
    conditions.push(Prisma.sql`p."chapterId" IS NULL`);
  } else if (filters?.chapterFilter && filters.chapterFilter !== 'all') {
    conditions.push(Prisma.sql`p."chapterId" = ${filters.chapterFilter}`);
  }
  if (filters?.practiceFilter === 'unattempted') {
    conditions.push(Prisma.sql`COALESCE(g."attemptedCount", 0) = 0`);
  } else if (filters?.practiceFilter === 'mastered') {
    conditions.push(Prisma.sql`COALESCE(g."passedCount", 0) > 0`);
  } else if (filters?.practiceFilter === 'review') {
    conditions.push(
      Prisma.sql`COALESCE(g."attemptedCount", 0) > 0 AND COALESCE(g."passedCount", 0) = 0`,
    );
  } else if (filters?.practiceFilter === 'wrong') {
    conditions.push(Prisma.sql`g."status"::text IN ('failed', 'partial', 'error')`);
  }
  return Prisma.join(conditions, ' AND ');
}

export async function loadCourseProblemsForUserFast(args: {
  userId: string;
  courseId: string;
  filters?: CourseProblemPageFilters;
  page?: number;
  pageSize?: number;
}): Promise<{ problems: NotebookProblemSummaryForUser[]; totalCount: number }> {
  const assignedCourse = Prisma.sql`c."id" IN (${activeTeachingAssistantCourseIdsSql(args.userId)})`;
  const filterSql = buildCourseProblemPageFilterSql(args.filters);
  const hasPagination = typeof args.page === 'number' && typeof args.pageSize === 'number';
  const page = Math.max(1, Math.floor(args.page ?? 1));
  const pageSize = Math.min(50, Math.max(1, Math.floor(args.pageSize ?? 10)));
  const offset = (page - 1) * pageSize;
  const paginationSql = hasPagination
    ? Prisma.sql`LIMIT ${pageSize} OFFSET ${offset}`
    : Prisma.empty;
  const rows = await withCourseEnrollmentSchemaFallback(
    prismaDb,
    () =>
      prismaDb.$queryRaw<FlatCourseProblemRow[]>`
      WITH "courseStudentCandidates" AS (
        SELECT e."userId"
        FROM "CourseEnrollment" e
        WHERE e."courseId" = ${args.courseId}
          AND (
            NOT EXISTS (
              SELECT 1 FROM "ExternalCourseBinding" b WHERE b."courseId" = e."courseId"
            )
            OR EXISTS (
              SELECT 1
              FROM "ExternalCourseBinding" b
              JOIN "ExternalCourseMembership" m ON m."bindingId" = b."id"
              WHERE b."courseId" = e."courseId"
                AND m."userId" = e."userId"
                AND m."role" = 'STUDENT'::"ExternalCourseMemberRole"
                AND m."active" = true
            )
          )
        UNION
        SELECT m."userId"
        FROM "ExternalCourseBinding" b
        JOIN "ExternalCourseMembership" m ON m."bindingId" = b."id"
        WHERE b."courseId" = ${args.courseId}
          AND m."role" = 'STUDENT'::"ExternalCourseMemberRole"
          AND m."active" = true
        UNION
        SELECT cp."buyerId" AS "userId"
        FROM "CoursePurchase" cp
        WHERE cp."sourceCourseId" = ${args.courseId}
          AND NOT EXISTS (
            SELECT 1 FROM "ExternalCourseBinding" b WHERE b."courseId" = cp."sourceCourseId"
          )
      ),
      "courseStudents" AS (
        SELECT DISTINCT candidate."userId"
        FROM "courseStudentCandidates" candidate
        WHERE NOT EXISTS (
          SELECT 1
          FROM "Course" enrolledCourse
          WHERE enrolledCourse."id" = ${args.courseId}
            AND enrolledCourse."ownerId" = candidate."userId"
        )
          AND NOT EXISTS (
            SELECT 1
            FROM "ExternalCourseBinding" b
            JOIN "ExternalCourseMembership" m ON m."bindingId" = b."id"
            WHERE b."courseId" = ${args.courseId}
              AND m."userId" = candidate."userId"
              AND m."role" = 'TEACHER'::"ExternalCourseMemberRole"
              AND m."active" = true
          )
      ),
      "classTotals" AS (
        SELECT COUNT(*)::int AS "studentCount" FROM "courseStudents"
      ),
      "classProblemProgress" AS (
        SELECT
          progress."problemId",
          COUNT(*) FILTER (WHERE progress."attemptedCount" > 0)::int AS "attemptedStudentCount",
          COUNT(*) FILTER (WHERE progress."passedCount" > 0)::int AS "passedStudentCount"
        FROM "NotebookProblemProgress" progress
        JOIN "courseStudents" student ON student."userId" = progress."userId"
        GROUP BY progress."problemId"
      )
      SELECT
        p."id",
        p."courseId",
        p."notebookId",
        p."chapterId",
        p."title",
        p."type"::text AS "type",
        p."status"::text AS "status",
        p."source"::text AS "source",
        p."order",
        p."problemNumber",
        p."points",
        p."tags",
        p."difficulty"::text AS "difficulty",
        p."publicContentJson",
        p."gradingJson",
        p."sourceMeta",
        p."createdAt",
        p."updatedAt",
        n."name" AS "notebookName",
        n."courseId" AS "notebookCourseId",
        chapter."name" AS "chapterName",
        CASE
          WHEN (
            (
              NOT EXISTS (SELECT 1 FROM "ExternalCourseBinding" b WHERE b."courseId" = c."id")
              AND c."ownerId" = ${args.userId}
            )
            OR EXISTS (
              SELECT 1
              FROM "ExternalCourseBinding" b
              JOIN "ExternalCourseMembership" m ON m."bindingId" = b."id"
              WHERE b."courseId" = c."id"
                AND m."userId" = ${args.userId}
                AND m."role" = 'TEACHER'::"ExternalCourseMemberRole"
                AND m."active" = true
            )
            OR ${assignedCourse}
          ) THEN s."secretJudgeJson"
          ELSE NULL
        END AS "secretJudgeJson",
        a."id" AS "latestAttemptId",
        g."status"::text AS "latestAttemptStatus",
        g."score" AS "latestAttemptScore",
        COALESCE(g."lastAttemptAt", a."createdAt") AS "latestAttemptCreatedAt",
        g."attemptedCount" AS "attemptedCount",
        g."passedCount" AS "passedCount",
        "classTotals"."studentCount" AS "classStudentCount",
        COALESCE("classProblemProgress"."attemptedStudentCount", 0)::int
          AS "classAttemptedStudentCount",
        COALESCE("classProblemProgress"."passedStudentCount", 0)::int
          AS "classPassedStudentCount",
        COUNT(*) OVER()::int AS "filteredCount",
        p."ownerId",
        p."contentUpdatedAt",
        (
          p."ownerId" IS NULL
          AND p."releaseAddedIn" > COALESCE(
            (
              SELECT e."newSinceVersion" FROM "CourseEnrollment" e
              WHERE e."courseId" = p."courseId" AND e."userId" = ${args.userId}
            ),
            2147483647
          )
        ) AS "isNewForUser"
      FROM "NotebookProblem" p
      JOIN "Course" c ON c."id" = p."courseId"
      LEFT JOIN "Notebook" n ON n."id" = p."notebookId"
      LEFT JOIN "CourseProblemChapter" chapter ON chapter."id" = p."chapterId"
      LEFT JOIN "NotebookProblemSecret" s ON s."problemId" = p."id"
      LEFT JOIN "NotebookProblemProgress" g
        ON g."problemId" = p."id" AND g."userId" = ${args.userId}
      LEFT JOIN "NotebookProblemAttempt" a ON a."id" = g."latestAttemptId"
      CROSS JOIN "classTotals"
      LEFT JOIN "classProblemProgress" ON "classProblemProgress"."problemId" = p."id"
      WHERE p."courseId" = ${args.courseId}
        AND ${filterSql}
        AND ${problemLayerSql(args.userId)}
        AND (
          ${assignedCourse} OR (
            NOT EXISTS (SELECT 1 FROM "ExternalCourseBinding" b WHERE b."courseId" = c."id")
            AND c."ownerId" = ${args.userId}
          )
          OR EXISTS (
            SELECT 1
            FROM "ExternalCourseBinding" b
            JOIN "ExternalCourseMembership" m ON m."bindingId" = b."id"
            WHERE b."courseId" = c."id"
              AND m."userId" = ${args.userId}
              AND m."role" = 'TEACHER'::"ExternalCourseMemberRole"
              AND m."active" = true
          )
          OR EXISTS (
            SELECT 1
            FROM "CourseEnrollment" e
            WHERE e."courseId" = c."id" AND e."userId" = ${args.userId}
              AND (
                NOT EXISTS (
                  SELECT 1 FROM "ExternalCourseBinding" b WHERE b."courseId" = c."id"
                )
                OR EXISTS (
                  SELECT 1
                  FROM "ExternalCourseBinding" b
                  JOIN "ExternalCourseMembership" m ON m."bindingId" = b."id"
                  WHERE b."courseId" = c."id"
                    AND m."userId" = ${args.userId}
                    AND m."role" = 'STUDENT'::"ExternalCourseMemberRole"
                    AND m."active" = true
                )
              )
          )
          OR EXISTS (
            SELECT 1
            FROM "CoursePurchase" cp
            WHERE cp."sourceCourseId" = c."id" AND cp."buyerId" = ${args.userId}
          )
        )
      ORDER BY p."order" ASC, p."createdAt" ASC
      ${paginationSql}
    `,
  );

  const problems = rows.map((row) => ({
    ...mapProblemRow(
      {
        id: row.id,
        courseId: row.courseId,
        notebookId: row.notebookId,
        chapterId: row.chapterId,
        title: row.title,
        type: row.type,
        status: row.status,
        source: row.source,
        order: row.order,
        problemNumber: row.problemNumber,
        points: row.points,
        tags: row.tags,
        difficulty: row.difficulty,
        publicContentJson: row.publicContentJson,
        gradingJson: row.gradingJson,
        sourceMeta: row.sourceMeta,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        notebook:
          row.notebookId && row.notebookName
            ? {
                id: row.notebookId,
                name: row.notebookName,
                courseId: row.notebookCourseId,
              }
            : null,
        chapter:
          row.chapterId && row.chapterName
            ? {
                id: row.chapterId,
                name: row.chapterName,
              }
            : null,
        secret: row.secretJudgeJson ? { secretJudgeJson: row.secretJudgeJson } : null,
      },
      row.latestAttemptId && row.latestAttemptStatus && row.latestAttemptCreatedAt
        ? {
            id: row.latestAttemptId,
            status: row.latestAttemptStatus,
            score: row.latestAttemptScore,
            createdAt: row.latestAttemptCreatedAt,
          }
        : null,
      row.attemptedCount !== null && row.passedCount !== null
        ? { attemptedCount: row.attemptedCount, passedCount: row.passedCount }
        : null,
      {
        studentCount: row.classStudentCount,
        attemptedStudentCount: row.classAttemptedStudentCount,
        passedStudentCount: row.classPassedStudentCount,
      },
    ),
    layer: row.ownerId ? ('mine' as const) : ('public' as const),
    isNew: Boolean(row.isNewForUser),
    contentUpdated: Boolean(
      row.contentUpdatedAt &&
      row.latestAttemptCreatedAt &&
      row.latestAttemptCreatedAt < row.contentUpdatedAt,
    ),
  }));
  return {
    problems,
    totalCount: rows[0]?.filteredCount ?? 0,
  };
}

export async function loadCourseProblemBankStatsForUser(
  userId: string,
  courseId: string,
): Promise<CourseProblemBankAggregateStats> {
  const rows = await prismaDb.$queryRaw<CourseProblemBankStatsRow[]>`
    WITH "problemStates" AS (
      SELECT
        p."id",
        p."chapterId",
        chapter."name" AS "chapterName",
        p."difficulty"::text AS "difficulty",
        CASE
          WHEN COALESCE(progress."attemptedCount", 0) = 0 THEN 'unattempted'
          WHEN progress."status"::text = 'passed' THEN 'mastered'
          WHEN progress."status"::text IN ('failed', 'partial', 'error') THEN 'wrong'
          ELSE 'review'
        END AS "practiceState",
        (p."publicContentJson" -> 'translations') IS NOT NULL AS "hasTranslations"
      FROM "NotebookProblem" p
      LEFT JOIN "CourseProblemChapter" chapter ON chapter."id" = p."chapterId"
      LEFT JOIN "NotebookProblemProgress" progress
        ON progress."problemId" = p."id" AND progress."userId" = ${userId}
      WHERE p."courseId" = ${courseId}
        AND p."status"::text <> 'archived'
        AND ${problemLayerSql(userId)}
    ),
    "chapterRows" AS (
      SELECT
        "chapterId",
        "chapterName",
        COUNT(*)::int AS "totalCount",
        COUNT(*) FILTER (WHERE "practiceState" <> 'unattempted')::int AS "attemptedCount"
      FROM "problemStates"
      WHERE "chapterId" IS NOT NULL AND "chapterName" IS NOT NULL
      GROUP BY "chapterId", "chapterName"
    ),
    "topChapters" AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'chapter', ranked."chapterName",
            'attemptedCount', ranked."attemptedCount",
            'totalCount', ranked."totalCount",
            'percent', ROUND(
              ranked."attemptedCount"::numeric * 100 / GREATEST(1, ranked."totalCount")
            )::int
          )
          ORDER BY ranked."totalCount" DESC,
            ranked."attemptedCount"::numeric / GREATEST(1, ranked."totalCount") ASC,
            ranked."chapterName" ASC
        ),
        '[]'::jsonb
      ) AS "chapterProgress"
      FROM (
        SELECT * FROM "chapterRows"
        ORDER BY "totalCount" DESC,
          "attemptedCount"::numeric / GREATEST(1, "totalCount") ASC,
          "chapterName" ASC
        LIMIT 5
      ) ranked
    )
    SELECT
      (SELECT COUNT(*)::int FROM "NotebookProblem" "allProblems"
        WHERE "allProblems"."courseId" = ${courseId}
          AND ${problemLayerSql(userId, 'allProblems')}) AS "allProblemCount",
      COUNT(*)::int AS "total",
      COUNT(*) FILTER (WHERE "practiceState" <> 'unattempted')::int AS "attempted",
      COUNT(*) FILTER (WHERE "practiceState" = 'mastered')::int AS "mastered",
      COUNT(*) FILTER (WHERE "practiceState" = 'review')::int AS "review",
      COUNT(*) FILTER (WHERE "practiceState" = 'wrong')::int AS "wrong",
      COUNT(*) FILTER (WHERE "practiceState" = 'unattempted')::int AS "unattempted",
      CASE
        WHEN COUNT(*) = 0 THEN 0
        ELSE ROUND(
          COUNT(*) FILTER (WHERE "practiceState" = 'mastered')::numeric * 100 / COUNT(*)
        )::int
      END AS "masteryPercent",
      COUNT(*) FILTER (WHERE "chapterId" IS NULL)::int AS "unfiledCount",
      COALESCE(BOOL_OR("hasTranslations"), false) AS "hasTranslations",
      COUNT(*) FILTER (WHERE "difficulty" = 'easy')::int AS "easyCount",
      COUNT(*) FILTER (WHERE "difficulty" = 'medium')::int AS "mediumCount",
      COUNT(*) FILTER (WHERE "difficulty" = 'hard')::int AS "hardCount",
      (SELECT "chapterProgress" FROM "topChapters") AS "chapterProgress"
    FROM "problemStates"
  `;
  const row = rows[0];
  const chapterProgress = Array.isArray(row?.chapterProgress)
    ? row.chapterProgress
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === 'object' && !Array.isArray(item),
        )
        .map((item) => ({
          chapter: typeof item.chapter === 'string' ? item.chapter : '',
          attemptedCount: Number(item.attemptedCount) || 0,
          totalCount: Number(item.totalCount) || 0,
          percent: Number(item.percent) || 0,
        }))
        .filter((item) => item.chapter)
    : [];
  return {
    allProblemCount: row?.allProblemCount ?? 0,
    total: row?.total ?? 0,
    attempted: row?.attempted ?? 0,
    mastered: row?.mastered ?? 0,
    review: row?.review ?? 0,
    wrong: row?.wrong ?? 0,
    unattempted: row?.unattempted ?? 0,
    masteryPercent: row?.masteryPercent ?? 0,
    unfiledCount: row?.unfiledCount ?? 0,
    hasTranslations: row?.hasTranslations ?? false,
    difficultyCounts: {
      easy: row?.easyCount ?? 0,
      medium: row?.mediumCount ?? 0,
      hard: row?.hardCount ?? 0,
    },
    chapterProgress,
  };
}
