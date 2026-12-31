import { ownsCourseMaterials } from './course-material-access';
import type { PrismaClient } from '@/lib/server/generated-prisma';
import { pickStableCourseAvatarUrl } from '@/lib/constants/course-avatars';
import { normalizeCourseDisplay } from '@/lib/course-space/course-display-name';
import {
  findCourseAccessRole,
  markCourseEnrollmentSeen,
} from '@/lib/server/repositories/course-enrollment-repository';
import {
  listCoursePurchasesForSources,
  listPublicStoreCoursesForUser,
} from '@/lib/server/repositories/store-repository';
import { recordTutorialStep } from '@/lib/server/onboarding';
import { ensurePlatformTutorial } from '@/lib/server/platform-tutorial';
import {
  formatCourseUpdateSummary,
  type CourseUpdateSummary,
} from '@/lib/course-space/course-update-summary';
import { courseUpdateSummariesForUser } from '@/lib/server/store-course-layers';
import { PLATFORM_TUTORIAL_COURSE_ID } from '@/lib/onboarding/spotlight';
import { courseAdmissionConfig, requestCourseEntry } from './course-admissions';

/** App 商城的一门机构课程（和网页 /store/courses 同一份数据）。 */
export type NativeStoreCourse = {
  id: string;
  name: string;
  courseCode: string | null;
  description: string | null;
  avatarUrl: string;
  organization: { id: string; name: string; logoUrl: string | null; verified: boolean } | null;
  notebookCount: number;
  sceneCount: number;
  problemCount: number;
  /** 已加入的人数（含自己），用来排「热门」。 */
  learnerCount: number;
  averageRating: number;
  reviewCount: number;
  purpose: string;
  university: string | null;
  tags: string[];
  joined: boolean;
  campus: string | null;
  admission: ReturnType<typeof courseAdmissionConfig>;
  applicationStatus: string | null;
  updatedAt: string;
};

/** 商城详情页：公开的学生讲义和几条评价。 */
export type NativeStoreCourseDetail = NativeStoreCourse & {
  notebooks: Array<{
    id: string;
    name: string;
    description: string | null;
    sceneCount: number;
    problemCount: number;
  }>;
  reviews: Array<{ id: string; rating: number; comment: string | null; reviewerName: string }>;
};

async function loadStoreStats(prisma: PrismaClient, courseIds: string[]) {
  if (!courseIds.length) {
    return {
      learners: new Map<string, number>(),
      ratings: new Map<string, { sum: number; count: number }>(),
    };
  }
  const [learnerRows, reviewRows] = await Promise.all([
    prisma.courseEnrollment
      .groupBy({ by: ['courseId'], where: { courseId: { in: courseIds } }, _count: { _all: true } })
      .catch(() => [] as Array<{ courseId: string; _count: { _all: number } }>),
    prisma.courseReview.groupBy({
      by: ['courseId'],
      where: { courseId: { in: courseIds } },
      _sum: { rating: true },
      _count: { _all: true },
    }),
  ]);
  return {
    learners: new Map(learnerRows.map((row) => [row.courseId, row._count._all])),
    ratings: new Map(
      reviewRows.map((row) => [
        row.courseId,
        { sum: row._sum.rating ?? 0, count: row._count._all },
      ]),
    ),
  };
}

export async function listNativeStoreCourses(
  prisma: PrismaClient,
  userId: string,
): Promise<NativeStoreCourse[]> {
  await ensurePlatformTutorial(prisma);
  return decorateStoreCourses(prisma, userId, await listPublicStoreCoursesForUser(prisma, userId));
}

async function decorateStoreCourses(
  prisma: PrismaClient,
  userId: string,
  rows: Awaited<ReturnType<typeof listPublicStoreCoursesForUser>>,
): Promise<NativeStoreCourse[]> {
  const ids = rows.map((row) => row.id);
  const [purchases, stats, applications] = await Promise.all([
    listCoursePurchasesForSources(prisma, userId, ids),
    loadStoreStats(prisma, ids),
    prisma.courseJoinApplication.findMany({
      where: { userId, courseId: { in: ids } },
      select: { courseId: true, status: true },
    }),
  ]);
  const joined = new Set(purchases.map((row) => row.sourceCourseId));
  const applicationStatuses = new Map(applications.map((item) => [item.courseId, item.status]));
  // 「使用教程」排在最前面，新手引导好找。
  const ordered = [...rows].sort(
    (a, b) =>
      Number(b.id === PLATFORM_TUTORIAL_COURSE_ID) - Number(a.id === PLATFORM_TUTORIAL_COURSE_ID),
  );
  return ordered.map((row) => {
    const display = normalizeCourseDisplay(row);
    const rating = stats.ratings.get(row.id);
    return {
      id: row.id,
      name: display.name,
      courseCode: display.courseCode ?? null,
      description: row.description ?? null,
      avatarUrl: row.avatarUrl?.trim() || pickStableCourseAvatarUrl(row.id),
      organization: row.organization
        ? {
            id: row.organization.id,
            name: row.organization.name,
            logoUrl: row.organization.logoUrl,
            verified: row.organization.verified,
          }
        : null,
      notebookCount: row.notebookCount,
      sceneCount: row.sceneCount,
      problemCount: row.publishedProblemCount,
      learnerCount: stats.learners.get(row.id) ?? 0,
      averageRating: rating?.count ? Math.round((rating.sum / rating.count) * 10) / 10 : 0,
      reviewCount: rating?.count ?? 0,
      purpose: row.purpose,
      university: row.university ?? null,
      tags: row.tags,
      joined: row.ownerId === userId || Boolean(row.managers?.length) || joined.has(row.id),
      campus: row.campus,
      admission: courseAdmissionConfig(row.admissionConfig),
      applicationStatus: applicationStatuses.get(row.id) ?? null,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

/** 从商城加入一门课：只写一条 CourseEnrollment（引用，不复制内容）。 */
export async function joinNativeStoreCourse(
  prisma: PrismaClient,
  userId: string,
  courseId: string,
  answers: Record<string, string> = {},
) {
  const result = await prisma.$transaction((tx) =>
    requestCourseEntry(tx, userId, courseId, answers),
  );
  if (result.status === 'joined') await recordTutorialStep(prisma, userId, courseId, 'store');
  return result;
}

/** 只更新当前用户的报名记录。已报名的老师也可以确认看过新版。 */
export async function markNativeCourseSeen(
  prisma: PrismaClient,
  userId: string,
  courseId: string,
  contentVersion?: number,
) {
  if (!(await findCourseAccessRole(prisma, userId, courseId))) return false;
  await markCourseEnrollmentSeen(prisma, userId, courseId, contentVersion);
  return true;
}

export type NativeCourseStoreMeta = {
  isOwner: boolean;
  canEditMaterials: boolean;
  organizationName: string | null;
  visibility: 'public' | 'private';
  contentVersion: number;
  hasUpdate: boolean;
  /** 「+3 题，改了 1 篇笔记」；发布新版但说不出具体变化时为空串 */
  updateSummary: string;
};

/** 课程列表上的机构名和「有更新」标记，按课程 id 返回。 */
export async function loadNativeCourseStoreMeta(
  prisma: PrismaClient,
  userId: string,
  courseIds: string[],
) {
  if (!courseIds.length) return new Map<string, NativeCourseStoreMeta>();
  const [courses, enrollments] = await Promise.all([
    prisma.course.findMany({
      where: { id: { in: courseIds } },
      select: {
        id: true,
        ownerId: true,
        claimedTeacherId: true,
        externalBinding: { select: { id: true } },
        contentVersion: true,
        organizationId: true,
        listedInCourseStore: true,
        organization: { select: { name: true } },
      },
    }),
    prisma.courseEnrollment
      .findMany({
        where: { userId, courseId: { in: courseIds } },
        select: { courseId: true, seenContentVersion: true },
      })
      // 老库还没跑这次迁移时，列表照常返回，只是没有更新标记。
      .catch(() => []),
  ]);
  const seen = new Map(enrollments.map((row) => [row.courseId, row.seenContentVersion]));
  const summaries = await courseUpdateSummariesForUser(prisma, userId, courseIds).catch(
    () => new Map<string, CourseUpdateSummary>(),
  );
  return new Map<string, NativeCourseStoreMeta>(
    courses.map((course) => {
      const seenVersion = seen.get(course.id);
      return [
        course.id,
        {
          isOwner: course.ownerId === userId,
          canEditMaterials: ownsCourseMaterials(userId, course),
          organizationName: course.organization?.name ?? null,
          visibility: course.organizationId || course.listedInCourseStore ? 'public' : 'private',
          contentVersion: course.contentVersion,
          hasUpdate: seenVersion !== undefined && seenVersion < course.contentVersion,
          updateSummary: formatCourseUpdateSummary(summaries.get(course.id)),
        },
      ];
    }),
  );
}

/** 商城详情：列表里的字段 + 章节 + 最近的评价。下架或不存在时返回 null。 */
export async function getNativeStoreCourseDetail(
  prisma: PrismaClient,
  userId: string,
  courseId: string,
): Promise<NativeStoreCourseDetail | null> {
  await ensurePlatformTutorial(prisma);
  const [row] = await listPublicStoreCoursesForUser(prisma, userId, courseId);
  if (!row) return null;
  const [[course], reviews] = await Promise.all([
    decorateStoreCourses(prisma, userId, [row]),
    prisma.courseReview.findMany({
      where: { courseId },
      orderBy: { updatedAt: 'desc' },
      take: 6,
      select: {
        id: true,
        rating: true,
        comment: true,
        reviewer: { select: { name: true, email: true } },
      },
    }),
  ]);
  return {
    ...course,
    notebooks: row.notebooks.map((notebook) => ({
      id: notebook.id,
      name: notebook.name,
      description: notebook.description,
      sceneCount: notebook.sceneCount,
      problemCount: notebook.publishedProblemCount,
    })),
    reviews: reviews.map((review) => ({
      id: review.id,
      rating: review.rating,
      comment: review.comment,
      reviewerName: review.reviewer.name?.trim() || review.reviewer.email?.split('@')[0] || '同学',
    })),
  };
}
