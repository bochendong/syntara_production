import { Prisma } from '@/lib/server/generated-prisma';
import { problemLayerSql } from '@/lib/server/store-course-layers';
import {
  notebookProblemPublicContentSchema,
  type NotebookProblemSummary,
} from '@/lib/problem-bank';
import { withCourseEnrollmentSchemaFallback } from '@/lib/server/repositories/course-enrollment-repository';
import {
  requireNotebookReadAccess,
  requireCourseReadAccess,
  activeTeachingAssistantCourseIdsSql,
} from './problem-access';
import { prisma as prismaDb } from '@/lib/server/prisma';

export const REVIEW_PROBLEM_CANDIDATE_LIMIT = 24;

export const REVIEW_PROBLEM_DETAIL_LIMIT = 20;

export type ReviewProblemCandidate = {
  id: string;
  courseId: string | null;
  notebookId: string | null;
  notebookName?: string;
  title: string;
  type: NotebookProblemSummary['type'];
  status: NotebookProblemSummary['status'];
  tags: string[];
  difficulty: NotebookProblemSummary['difficulty'];
  searchText: string;
  latestAttempt: NonNullable<NotebookProblemSummary['latestAttempt']> | null;
};

export type ReviewProblemDetail = {
  id: string;
  publicContent: NotebookProblemSummary['publicContent'];
};

type ReviewProblemCandidateRow = {
  id: string;
  courseId: string | null;
  notebookId: string | null;
  notebookName: string | null;
  title: string;
  type: string;
  status: string;
  tags: string[];
  difficulty: string;
  searchText: string | null;
  latestAttemptId: string | null;
  latestAttemptStatus: string | null;
  latestAttemptScore: number | null;
  latestAttemptCreatedAt: Date | null;
};

type ReviewProblemDetailRow = {
  id: string;
  publicContentJson: unknown;
};

function reviewProblemTargetAccessSql(args: {
  userId: string;
  targetType: 'course' | 'notebook';
  targetId: string;
}): Prisma.Sql {
  return Prisma.sql`
    (
      (
        CAST(${args.targetType} AS TEXT) = 'course'
        AND c."id" = ${args.targetId}
      )
      OR (
        CAST(${args.targetType} AS TEXT) = 'notebook'
        AND p."notebookId" = ${args.targetId}
      )
    )
    AND (
      (
        NOT EXISTS (SELECT 1 FROM "ExternalCourseBinding" b WHERE b."courseId" = c."id")
        AND (n."ownerId" = ${args.userId} OR c."ownerId" = ${args.userId})
      )
      OR c."id" IN (${activeTeachingAssistantCourseIdsSql(args.userId)})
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
        FROM "CourseEnrollment" AS enrollment
        WHERE enrollment."courseId" = c."id"
          AND enrollment."userId" = ${args.userId}
          AND (
            NOT EXISTS (SELECT 1 FROM "ExternalCourseBinding" b WHERE b."courseId" = c."id")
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
        FROM "CoursePurchase" AS purchase
        WHERE purchase."sourceCourseId" = c."id"
          AND purchase."buyerId" = ${args.userId}
      )
    )
    AND ${problemLayerSql(args.userId)}
  `;
}

async function requireReviewProblemTargetAccess(args: {
  userId: string;
  targetType: 'course' | 'notebook';
  targetId: string;
}): Promise<void> {
  if (args.targetType === 'course') {
    await requireCourseReadAccess(args.userId, args.targetId);
    return;
  }
  await requireNotebookReadAccess(args.userId, args.targetId);
}

function mapReviewProblemCandidate(row: ReviewProblemCandidateRow): ReviewProblemCandidate {
  return {
    id: row.id,
    courseId: row.courseId,
    notebookId: row.notebookId,
    notebookName: row.notebookName ?? undefined,
    title: row.title,
    type: row.type as ReviewProblemCandidate['type'],
    status: row.status as ReviewProblemCandidate['status'],
    tags: row.tags ?? [],
    difficulty: row.difficulty as ReviewProblemCandidate['difficulty'],
    searchText: row.searchText ?? '',
    latestAttempt:
      row.latestAttemptId && row.latestAttemptStatus && row.latestAttemptCreatedAt
        ? {
            id: row.latestAttemptId,
            status: row.latestAttemptStatus as NonNullable<
              ReviewProblemCandidate['latestAttempt']
            >['status'],
            score: row.latestAttemptScore,
            createdAt: row.latestAttemptCreatedAt.getTime(),
          }
        : null,
  };
}

function mapReviewProblemDetail(row: ReviewProblemDetailRow): ReviewProblemDetail {
  return {
    id: row.id,
    publicContent: notebookProblemPublicContentSchema.parse(row.publicContentJson),
  };
}

/**
 * Bounded lean projection for evidence-led review planning.
 *
 * This query intentionally excludes every full JSON document and
 * NotebookProblemSecret. It extracts at most 900 public stem characters solely
 * for candidate ranking. The fixed cap covers the maximum 20-question plan plus
 * four fallback candidates without making course size part of request cost.
 */
export async function listReviewProblemCandidatesForUser(args: {
  userId: string;
  targetType: 'course' | 'notebook';
  targetId: string;
  priorityProblemIds?: string[];
  priorityConcepts?: string[];
  priorityContextText?: string;
  limit?: number;
}): Promise<ReviewProblemCandidate[]> {
  const requestedLimit = Number.isFinite(args.limit) ? Math.trunc(args.limit ?? 0) : 0;
  const limit = Math.max(
    1,
    Math.min(requestedLimit || REVIEW_PROBLEM_CANDIDATE_LIMIT, REVIEW_PROBLEM_CANDIDATE_LIMIT),
  );
  const priorityProblemIds = Array.from(
    new Set((args.priorityProblemIds ?? []).map((problemId) => problemId.trim()).filter(Boolean)),
  ).slice(0, REVIEW_PROBLEM_CANDIDATE_LIMIT);
  const priorityConcepts = Array.from(
    new Set(
      (args.priorityConcepts ?? [])
        .map((concept) => concept.normalize('NFKC').trim().toLowerCase())
        .filter(Boolean),
    ),
  ).slice(0, 12);
  const priorityContextText = (args.priorityContextText ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .slice(0, 6000);
  const rows = await withCourseEnrollmentSchemaFallback(prismaDb, () =>
    prismaDb.$queryRaw<ReviewProblemCandidateRow[]>(Prisma.sql`
        WITH preferred AS (
          SELECT item."value" AS "id", item."ordinality"
          FROM jsonb_array_elements_text(
            CAST(${JSON.stringify(priorityProblemIds)} AS JSONB)
          ) WITH ORDINALITY AS item("value", "ordinality")
        ),
        focus AS (
          SELECT item."value" AS "concept"
          FROM jsonb_array_elements_text(
            CAST(${JSON.stringify(priorityConcepts)} AS JSONB)
          ) AS item("value")
        )
        SELECT
          p."id",
          c."id" AS "courseId",
          p."notebookId",
          n."name" AS "notebookName",
          p."title",
          p."type"::text AS "type",
          p."status"::text AS "status",
          p."tags",
          p."difficulty"::text AS "difficulty",
          public_search."searchText",
          attempt."id" AS "latestAttemptId",
          progress."status"::text AS "latestAttemptStatus",
          progress."score" AS "latestAttemptScore",
          COALESCE(progress."lastAttemptAt", attempt."createdAt") AS "latestAttemptCreatedAt"
        FROM "NotebookProblem" AS p
        LEFT JOIN "Notebook" AS n ON n."id" = p."notebookId"
        LEFT JOIN "Course" AS c ON c."id" = COALESCE(p."courseId", n."courseId")
        LEFT JOIN preferred ON preferred."id" = p."id"
        LEFT JOIN LATERAL (
          SELECT LEFT(
            CONCAT_WS(
              E'\n',
              p."publicContentJson"->>'stem',
              p."publicContentJson"#>>'{translations,zh-CN,stem}',
              p."publicContentJson"#>>'{translations,en-US,stem}'
            ),
            900
          ) AS "searchText"
        ) AS public_search ON TRUE
        LEFT JOIN LATERAL (
          SELECT COUNT(DISTINCT hit."signal")::integer AS "matchedConcepts"
          FROM (
            SELECT focus."concept" AS "signal"
            FROM focus
            WHERE
              lower(p."title") LIKE '%' || focus."concept" || '%'
              OR lower(COALESCE(n."name", '')) LIKE '%' || focus."concept" || '%'
              OR lower(public_search."searchText") LIKE '%' || focus."concept" || '%'
              OR EXISTS (
                SELECT 1
                FROM unnest(p."tags") AS problem_tag("value")
                WHERE
                  lower(problem_tag."value") = focus."concept"
                  OR lower(problem_tag."value") LIKE '%' || focus."concept" || '%'
                  OR focus."concept" LIKE '%' || lower(problem_tag."value") || '%'
              )

            UNION ALL

            SELECT lower(problem_tag."value") AS "signal"
            FROM unnest(p."tags") AS problem_tag("value")
            WHERE char_length(problem_tag."value") >= 2
              AND position(
                lower(problem_tag."value")
                IN ${priorityContextText}
              ) > 0

            UNION ALL

            SELECT lower(p."title") AS "signal"
            WHERE char_length(p."title") >= 4
              AND position(lower(p."title") IN ${priorityContextText}) > 0

            UNION ALL

            SELECT lower(n."name") AS "signal"
            WHERE n."name" IS NOT NULL
              AND char_length(n."name") >= 4
              AND position(lower(n."name") IN ${priorityContextText}) > 0
          ) AS hit
        ) AS relevance ON TRUE
        LEFT JOIN "NotebookProblemProgress" AS progress
          ON progress."problemId" = p."id"
          AND progress."userId" = ${args.userId}
        LEFT JOIN "NotebookProblemAttempt" AS attempt
          ON attempt."id" = progress."latestAttemptId"
        WHERE ${reviewProblemTargetAccessSql(args)}
          AND p."status"::text <> 'archived'
        ORDER BY
          (preferred."id" IS NULL) ASC,
          preferred."ordinality" ASC NULLS LAST,
          relevance."matchedConcepts" DESC,
          CASE progress."status"::text
            WHEN 'failed' THEN 0
            WHEN 'partial' THEN 1
            WHEN 'pending' THEN 2
            WHEN 'passed' THEN 4
            ELSE 3
          END ASC,
          CASE p."status"::text WHEN 'published' THEN 0 ELSE 1 END ASC,
          p."order" ASC,
          p."createdAt" ASC,
          p."id" ASC
        LIMIT ${limit}
      `),
  );
  if (rows.length === 0) {
    await requireReviewProblemTargetAccess(args);
  }
  return rows.map(mapReviewProblemCandidate);
}

/**
 * Fetches public question detail only for IDs selected from the lean review
 * candidate set. Grading and secret-judge rows are never joined or returned.
 */
export async function listReviewProblemDetailsByIdsForUser(args: {
  userId: string;
  targetType: 'course' | 'notebook';
  targetId: string;
  problemIds: string[];
}): Promise<ReviewProblemDetail[]> {
  const problemIds = Array.from(
    new Set(args.problemIds.map((problemId) => problemId.trim()).filter(Boolean)),
  ).slice(0, REVIEW_PROBLEM_DETAIL_LIMIT);
  if (problemIds.length === 0) return [];

  const rows = await withCourseEnrollmentSchemaFallback(prismaDb, () =>
    prismaDb.$queryRaw<ReviewProblemDetailRow[]>(Prisma.sql`
        SELECT
          p."id",
          p."publicContentJson"
        FROM "NotebookProblem" AS p
        LEFT JOIN "Notebook" AS n ON n."id" = p."notebookId"
        LEFT JOIN "Course" AS c ON c."id" = COALESCE(p."courseId", n."courseId")
        WHERE p."id" IN (${Prisma.join(problemIds)})
          AND ${reviewProblemTargetAccessSql(args)}
        ORDER BY array_position(ARRAY[${Prisma.join(problemIds)}]::text[], p."id")
      `),
  );
  if (rows.length === 0) {
    await requireReviewProblemTargetAccess(args);
  }
  return rows.map(mapReviewProblemDetail);
}
