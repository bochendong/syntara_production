import type { Prisma } from '@/lib/server/generated-prisma';
import type { DbClient } from '@/lib/server/repositories/types';

import { activeCourseTeachingAssistant } from '@/lib/server/repositories/course-teaching-assistant-repository';

export function courseTeachingAccessWhere(userId: string): Prisma.CourseWhereInput {
  return {
    OR: [
      teacherCourseAccessWhere(userId),
      { teachingAssistants: { some: activeCourseTeachingAssistant(userId) } },
    ],
  };
}

export async function hasCourseTeachingAccess(db: DbClient, userId: string, courseId: string) {
  return Boolean(
    await db.course.findFirst({
      where: { id: courseId, ...courseTeachingAccessWhere(userId) },
      select: { id: true },
    }),
  );
}

export function teacherCourseAccessWhere(userId: string): Prisma.CourseWhereInput {
  return {
    OR: [
      { ownerId: userId, externalBinding: null },
      { claimedTeacherId: userId, claimedTeacher: { isActive: true }, externalBinding: null },
      {
        managers: {
          some: { userId, user: { isActive: true, role: { in: ['TEACHER', 'ADMIN'] } } },
        },
      },
      {
        externalBinding: {
          memberships: {
            some: { userId, role: 'TEACHER', active: true },
          },
        },
      },
    ],
  };
}

export async function hasTeacherCourseAccess(
  db: DbClient,
  userId: string,
  courseId: string,
): Promise<boolean> {
  const course = await db.course.findFirst({
    where: { id: courseId, ...teacherCourseAccessWhere(userId) },
    select: { id: true },
  });
  return Boolean(course);
}
