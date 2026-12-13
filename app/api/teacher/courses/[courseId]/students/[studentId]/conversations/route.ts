import { NextResponse } from 'next/server';
import { safeRoute } from '@/lib/server/json-error-response';
import { prisma } from '@/lib/server/prisma';
import { requireCourseTeacher } from '@/lib/server/teacher-auth';
import { CourseAdmissionError } from '@/lib/server/course-admissions';
import { studentChatPage } from '@/lib/server/student-chat-files';

export async function GET(
  request: Request,
  context: { params: Promise<{ courseId: string; studentId: string }> },
) {
  return safeRoute(async () => {
    const { courseId, studentId } = await context.params;
    const actor = await requireCourseTeacher(courseId);
    if ('response' in actor) return actor.response;
    const headers = { 'Cache-Control': 'private, no-store' };
    try {
      const result = await studentChatPage(
        prisma,
        actor.userId,
        courseId,
        studentId,
        new URL(request.url).searchParams,
      );
      return NextResponse.json(result, { headers });
    } catch (error) {
      if (error instanceof CourseAdmissionError)
        return NextResponse.json({ error: error.message }, { status: error.status, headers });
      throw error;
    }
  });
}
