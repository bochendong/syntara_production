import { NextResponse } from 'next/server';
import { z } from 'zod';

import { COURSE_HARD_RULE_MAX_CHARS } from '@/lib/server/course-hard-rules';
import { safeRoute } from '@/lib/server/json-error-response';
import { prisma } from '@/lib/server/prisma';
import { requireCourseTeacher } from '@/lib/server/teacher-auth';

export const runtime = 'nodejs';

const updateRuleSchema = z.object({
  content: z.string().trim().min(1).max(COURSE_HARD_RULE_MAX_CHARS),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ courseId: string; ruleId: string }> },
) {
  return safeRoute(async () => {
    const { courseId, ruleId } = await context.params;
    const teacher = await requireCourseTeacher(courseId);
    if ('response' in teacher) return teacher.response;
    const payload = updateRuleSchema.parse(await request.json());
    const existing = await prisma.courseHardRule.findFirst({
      where: {
        id: ruleId,
        courseId,
        ownerId: teacher.contentOwnerId,
        course: { ownerId: teacher.contentOwnerId },
      },
      select: { id: true },
    });
    if (!existing) return NextResponse.json({ error: 'Hard Rule not found' }, { status: 404 });
    const rule = await prisma.courseHardRule.update({
      where: { id: existing.id },
      data: { content: payload.content },
    });
    return NextResponse.json({ storage: 'postgresql', rule });
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ courseId: string; ruleId: string }> },
) {
  return safeRoute(async () => {
    const { courseId, ruleId } = await context.params;
    const teacher = await requireCourseTeacher(courseId);
    if ('response' in teacher) return teacher.response;
    const deleted = await prisma.courseHardRule.deleteMany({
      where: {
        id: ruleId,
        courseId,
        ownerId: teacher.contentOwnerId,
        course: { ownerId: teacher.contentOwnerId },
      },
    });
    if (!deleted.count) return NextResponse.json({ error: 'Hard Rule not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  });
}
