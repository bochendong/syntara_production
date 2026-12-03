import { NextResponse } from 'next/server';
import { prisma } from '@/lib/server/prisma';
import { teacherCourseAccessWhere } from '@/lib/server/external-course-access';
import { activeCourseTeachingAssistant } from '@/lib/server/repositories/course-teaching-assistant-repository';
import { requireServerSession } from '@/lib/server/auth';
import { reconcileSpeedupCourseMembershipsIfVerificationStale } from '@/lib/server/speedup-course-provisioning';

const SPEEDUP_TEACHER_ACCESS_MAX_AGE_MS = 20_000;

type TeacherSessionOptions = { refreshSpeedupAccess?: boolean };

async function teacherSession(options: TeacherSessionOptions, allowCourseAssistant: boolean) {
  const session = await requireServerSession();
  const user = session?.user;
  if (!user?.id) {
    return { response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) } as const;
  }
  if (
    user.isActive === false ||
    (user.role !== 'TEACHER' &&
      user.role !== 'ADMIN' &&
      !(allowCourseAssistant && user.role === 'TEACHING_ASSISTANT'))
  ) {
    return {
      response: NextResponse.json({ error: 'Teacher access required' }, { status: 403 }),
    } as const;
  }
  if (
    options.refreshSpeedupAccess !== false &&
    user.role === 'TEACHER' &&
    user.id.startsWith('speedup:')
  ) {
    await reconcileSpeedupCourseMembershipsIfVerificationStale(
      user.id,
      'TEACHER',
      SPEEDUP_TEACHER_ACCESS_MAX_AGE_MS,
    );
  }
  return {
    userId: user.id,
    email: user.email?.trim().toLowerCase() || null,
    role: user.role,
  } as const;
}

export function requireTeacher(options: TeacherSessionOptions = {}) {
  return teacherSession(options, false);
}

export async function requireCourseTeacher(courseId: string, options: TeacherSessionOptions = {}) {
  const actor = await teacherSession(options, true);
  if (actor.response) return { response: actor.response };
  const assistant = actor.role === 'TEACHING_ASSISTANT';
  const scope = assistant
    ? { teachingAssistants: { some: activeCourseTeachingAssistant(actor.userId) } }
    : teacherCourseAccessWhere(actor.userId);
  const course = await prisma.course.findFirst({
    where: { id: courseId, ...scope },
    select: { ownerId: true },
  });
  if (!course) {
    return { response: NextResponse.json({ error: 'Course not found' }, { status: 404 }) } as const;
  }
  // Teaching materials have an owner namespace. Keep the authenticated actor for audit and billing.
  return { ...actor, contentOwnerId: assistant ? course.ownerId : actor.userId } as const;
}
