import { NextResponse } from 'next/server';
import { safeRoute } from '@/lib/server/json-error-response';
import { prisma } from '@/lib/server/prisma';
import { requireCourseTeacher } from '@/lib/server/teacher-auth';
import {
  loadCourseStudentLearningDetail,
  parseLearningRange,
} from '@/features/teacher-analytics/server/course-learning-analytics';

export async function GET(
  request: Request,
  context: { params: Promise<{ courseId: string; studentId: string }> },
) {
  return safeRoute(async () => {
    const { courseId, studentId } = await context.params;
    const teacher = await requireCourseTeacher(courseId);
    if ('response' in teacher) return teacher.response;
    const range = parseLearningRange(new URL(request.url).searchParams.get('range'));
    const detail = await loadCourseStudentLearningDetail({ prisma, courseId, studentId, range });
    return detail
      ? NextResponse.json(detail)
      : NextResponse.json({ error: 'Student not found' }, { status: 404 });
  });
}
