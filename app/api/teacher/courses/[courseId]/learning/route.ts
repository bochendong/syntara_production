import { NextResponse } from 'next/server';
import { safeRoute } from '@/lib/server/json-error-response';
import { prisma } from '@/lib/server/prisma';
import { requireCourseTeacher } from '@/lib/server/teacher-auth';
import {
  loadCourseLearningOverview,
  parseLearningRange,
} from '@/features/teacher-analytics/server/course-learning-analytics';

export async function GET(request: Request, context: { params: Promise<{ courseId: string }> }) {
  return safeRoute(async () => {
    const { courseId } = await context.params;
    const teacher = await requireCourseTeacher(courseId);
    if ('response' in teacher) return teacher.response;
    const range = parseLearningRange(new URL(request.url).searchParams.get('range'));
    return NextResponse.json(await loadCourseLearningOverview({ prisma, courseId, range }));
  });
}
