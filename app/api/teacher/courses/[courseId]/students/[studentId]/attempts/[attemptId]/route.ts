import { readCourseAttempt } from '@/features/chat/server/turn-context';
import { NextResponse } from 'next/server';
import { safeRoute } from '@/lib/server/json-error-response';
import { prisma } from '@/lib/server/prisma';
import { requireCourseTeacher } from '@/lib/server/teacher-auth';

export async function GET(
  _request: Request,
  context: { params: Promise<{ courseId: string; studentId: string; attemptId: string }> },
) {
  return safeRoute(async () => {
    const { courseId, studentId, attemptId } = await context.params;
    const teacher = await requireCourseTeacher(courseId);
    if ('response' in teacher) return teacher.response;
    const enrollment = await prisma.courseEnrollment.findUnique({
      where: { userId_courseId: { userId: studentId, courseId } },
      select: { id: true },
    });
    if (!enrollment) return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    const attempt = await readCourseAttempt(prisma, { courseId, studentId, attemptId });
    if (!attempt) return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });
    return NextResponse.json({
      attempt: {
        id: attempt.id,
        kind: attempt.kind,
        status: attempt.status,
        score: attempt.score,
        answer: attempt.answerJson,
        result: attempt.resultJson,
        activeDurationMs: attempt.activeDurationMs,
        timingSource: attempt.timingSource,
        createdAt: attempt.createdAt.getTime(),
        problem: {
          id: attempt.problem.id,
          title: attempt.problem.title,
          type: attempt.problem.type,
          difficulty: attempt.problem.difficulty,
          points: attempt.problem.points,
          publicContent: attempt.problem.publicContentJson,
          chapterName: attempt.problem.chapter?.name ?? null,
        },
      },
    });
  });
}
