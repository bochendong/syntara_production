import { NextResponse } from 'next/server';
import { z } from 'zod';

import { prisma } from '@/lib/server/prisma';
import { safeRoute } from '@/lib/server/json-error-response';
import { requireCourseTeacher } from '@/lib/server/teacher-auth';

const updateSchema = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['remove', 'restore']) }),
  z.object({ action: z.literal('rename'), name: z.string().trim().min(1).max(120) }),
]);

async function ownedNotebook(userId: string, courseId: string, notebookId: string) {
  return prisma.notebook.findFirst({
    where: { id: notebookId, courseId, ownerId: userId },
    select: { id: true },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ courseId: string; notebookId: string }> },
) {
  return safeRoute(async () => {
    const { courseId, notebookId } = await context.params;
    const teacher = await requireCourseTeacher(courseId);
    if ('response' in teacher) return teacher.response;
    if (teacher.role === 'TEACHING_ASSISTANT')
      return NextResponse.json(
        { error: '只有本课程老师和管理员可以修改讲义或题面。' },
        { status: 403 },
      );
    if (!(await ownedNotebook(teacher.contentOwnerId, courseId, notebookId))) {
      return NextResponse.json({ error: 'Notebook not found' }, { status: 404 });
    }
    const payload = updateSchema.safeParse(await request.json().catch(() => null));
    if (!payload.success) return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    const notebook = await prisma.notebook.update({
      where: { id: notebookId },
      data:
        payload.data.action === 'rename'
          ? { name: payload.data.name }
          : { removedAt: payload.data.action === 'remove' ? new Date() : null },
      select: { id: true, name: true },
    });
    return NextResponse.json({ ok: true, notebook });
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ courseId: string; notebookId: string }> },
) {
  return safeRoute(async () => {
    const { courseId, notebookId } = await context.params;
    const teacher = await requireCourseTeacher(courseId);
    if ('response' in teacher) return teacher.response;
    if (teacher.role === 'TEACHING_ASSISTANT')
      return NextResponse.json(
        { error: '只有本课程老师和管理员可以修改讲义或题面。' },
        { status: 403 },
      );
    if (!(await ownedNotebook(teacher.contentOwnerId, courseId, notebookId))) {
      return NextResponse.json({ error: 'Notebook not found' }, { status: 404 });
    }
    await prisma.notebook.delete({ where: { id: notebookId } });
    const notebookCount = await prisma.notebook.count({
      where: { courseId, removedAt: null },
    });
    await prisma.course.update({ where: { id: courseId }, data: { notebookCount } });
    return NextResponse.json({ ok: true });
  });
}
