import { withStudentHandouts } from './store-handouts';
import type { DbClient } from '@/lib/server/repositories/types';
import {
  findCourseEnrollment,
  withCourseEnrollmentSchemaFallback,
} from '@/lib/server/repositories/course-enrollment-repository';

/** 所有明确发布到商城的课程，包括无组织的个人课程。 */
const STORE_COURSE_WHERE = {
  listedInCourseStore: true,
} as const;

const STORE_ORGANIZATION_SELECT = {
  select: { id: true, slug: true, name: true, logoUrl: true, verified: true },
} as const;

export async function listPublicStoreCoursesForUser(
  db: DbClient,
  userId: string,
  courseId?: string,
) {
  const courses = await db.course.findMany({
    where: {
      ...STORE_COURSE_WHERE,
      id: courseId,
    },
    orderBy: { updatedAt: 'desc' },
    include: {
      owner: { select: { name: true, email: true } },
      managers: {
        where: { userId, user: { isActive: true, role: { in: ['TEACHER', 'ADMIN'] } } },
        select: { userId: true },
      },
      organization: STORE_ORGANIZATION_SELECT,
    },
  });
  return withStudentHandouts(db, courses, courseId !== undefined);
}

export async function findPublicStoreCourseDetail(db: DbClient, userId: string, courseId: string) {
  const course = await db.course.findFirst({
    where: {
      id: courseId,
      ...STORE_COURSE_WHERE,
      ownerId: { not: userId },
    },
    include: {
      owner: { select: { name: true, email: true } },
      organization: STORE_ORGANIZATION_SELECT,
    },
  });
  if (!course) return null;
  const [detail] = await withStudentHandouts(db, [course], true);
  return detail;
}

export function listCourseReviewRatings(db: DbClient, courseIds: string[]) {
  return db.courseReview.findMany({
    where: { courseId: { in: courseIds } },
    select: { courseId: true, rating: true },
  });
}

export async function listCoursePurchasesForSources(
  db: DbClient,
  buyerId: string,
  sourceCourseIds: string[],
) {
  const [legacyPurchases, enrollmentRows] = await Promise.all([
    db.coursePurchase.findMany({
      where: { buyerId, sourceCourseId: { in: sourceCourseIds } },
      select: { sourceCourseId: true },
    }),
    // Same active external student condition as findCourseEnrollment, batched for the catalog.
    withCourseEnrollmentSchemaFallback(db, () =>
      db.courseEnrollment.findMany({
        where: {
          userId: buyerId,
          courseId: { in: sourceCourseIds },
          course: {
            OR: [
              { externalBinding: null },
              {
                externalBinding: {
                  memberships: { some: { userId: buyerId, role: 'STUDENT', active: true } },
                },
              },
            ],
          },
        },
        select: { courseId: true },
      }),
    ),
  ]);
  return [
    ...legacyPurchases,
    ...enrollmentRows.map(({ courseId }) => ({ sourceCourseId: courseId })),
  ];
}

export async function findCoursePurchase(db: DbClient, buyerId: string, sourceCourseId: string) {
  const enrollment = await findCourseEnrollment(db, buyerId, sourceCourseId);
  if (enrollment) {
    return { id: enrollment.id, clonedCourseId: null };
  }
  return db.coursePurchase.findFirst({
    where: { buyerId, sourceCourseId },
    select: { id: true, clonedCourseId: true },
  });
}

export function findCoursePurchaseWithClonedCourse(
  db: DbClient,
  buyerId: string,
  sourceCourseId: string,
) {
  return db.coursePurchase.findFirst({
    where: { buyerId, sourceCourseId },
    include: { clonedCourse: true },
  });
}

export function listCourseReviewsWithReviewer(db: DbClient, courseId: string) {
  return db.courseReview.findMany({
    where: { courseId },
    orderBy: { updatedAt: 'desc' },
    include: {
      reviewer: { select: { name: true, email: true, image: true } },
    },
  });
}

export function upsertCourseReview(
  db: DbClient,
  args: {
    courseId: string;
    reviewerId: string;
    rating: number;
    comment?: string | null;
  },
) {
  return db.courseReview.upsert({
    where: {
      courseId_reviewerId: {
        courseId: args.courseId,
        reviewerId: args.reviewerId,
      },
    },
    update: {
      rating: args.rating,
      comment: args.comment,
    },
    create: {
      courseId: args.courseId,
      reviewerId: args.reviewerId,
      rating: args.rating,
      comment: args.comment,
    },
  });
}

export function listNotebookPurchasesForSources(
  db: DbClient,
  buyerId: string,
  sourceNotebookIds: string[],
) {
  return db.notebookPurchase.findMany({
    where: {
      buyerId,
      sourceNotebookId: { in: sourceNotebookIds },
    },
    select: { sourceNotebookId: true, clonedNotebookId: true },
  });
}

export function findPublicCourseForClone(db: DbClient, userId: string, sourceCourseId: string) {
  return db.course.findFirst({
    where: {
      id: sourceCourseId,
      ...STORE_COURSE_WHERE,
      ownerId: { not: userId },
    },
    include: {
      notebooks: {
        include: {
          scenes: {
            orderBy: { order: 'asc' },
          },
        },
        orderBy: { updatedAt: 'asc' },
      },
    },
  });
}

export function findPublicCourseForEnrollment(
  db: DbClient,
  userId: string,
  sourceCourseId: string,
) {
  return db.course.findFirst({
    where: {
      id: sourceCourseId,
      ...STORE_COURSE_WHERE,
      ownerId: { not: userId },
    },
    select: {
      id: true,
      ownerId: true,
      name: true,
      coursePriceCents: true,
      contentVersion: true,
      admissionConfig: true,
    },
  });
}

export function findPublicNotebookForClone(db: DbClient, userId: string, sourceNotebookId: string) {
  return db.notebook.findFirst({
    where: {
      id: sourceNotebookId,
      listedInNotebookStore: true,
      ownerId: { not: userId },
    },
    include: {
      scenes: { orderBy: { order: 'asc' } },
      markdownSections: { orderBy: { order: 'asc' } },
    },
  });
}

export function findNotebookPurchaseWithClonedNotebook(
  db: DbClient,
  buyerId: string,
  sourceNotebookId: string,
) {
  return db.notebookPurchase.findFirst({
    where: { buyerId, sourceNotebookId },
    include: { clonedNotebook: true },
  });
}

export function listPublishedCourseProblemsForClone(
  db: DbClient,
  sourceCourseId: string,
  sourceNotebookIds: string[],
) {
  return db.notebookProblem.findMany({
    where: {
      status: 'published',
      ownerId: null,
      OR:
        sourceNotebookIds.length > 0
          ? [{ courseId: sourceCourseId }, { notebookId: { in: sourceNotebookIds } }]
          : [{ courseId: sourceCourseId }],
    },
    include: { secret: true },
    orderBy: [{ problemNumber: 'asc' }, { order: 'asc' }, { createdAt: 'asc' }],
  });
}

export function listPublishedNotebookProblemsForClone(db: DbClient, sourceNotebookId: string) {
  return db.notebookProblem.findMany({
    where: {
      status: 'published',
      ownerId: null,
      notebookId: sourceNotebookId,
    },
    include: { secret: true },
    orderBy: [{ problemNumber: 'asc' }, { order: 'asc' }, { createdAt: 'asc' }],
  });
}
