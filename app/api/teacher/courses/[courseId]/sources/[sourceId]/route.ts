import { NextResponse } from 'next/server';
import { z } from 'zod';

import { prisma } from '@/lib/server/prisma';
import { safeRoute } from '@/lib/server/json-error-response';
import { requireCourseTeacher } from '@/lib/server/teacher-auth';

const updateSchema = z.object({ action: z.enum(['remove', 'restore']) });

async function ownedSource(userId: string, courseId: string, sourceId: string) {
  return prisma.courseSource.findFirst({
    where: { id: sourceId, courseId, ownerId: userId },
    select: { id: true, ingestStatus: true },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ courseId: string; sourceId: string }> },
) {
  return safeRoute(async () => {
    const { courseId, sourceId } = await context.params;
    const teacher = await requireCourseTeacher(courseId);
    if ('response' in teacher) return teacher.response;
    if (!(await ownedSource(teacher.contentOwnerId, courseId, sourceId))) {
      return NextResponse.json({ error: 'Source not found' }, { status: 404 });
    }
    const payload = updateSchema.safeParse(await request.json().catch(() => null));
    if (!payload.success) return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    await prisma.courseSource.update({
      where: { id: sourceId },
      data: { removedAt: payload.data.action === 'remove' ? new Date() : null },
    });
    return NextResponse.json({ ok: true });
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ courseId: string; sourceId: string }> },
) {
  return safeRoute(async () => {
    const { courseId, sourceId } = await context.params;
    const teacher = await requireCourseTeacher(courseId);
    if ('response' in teacher) return teacher.response;
    const source = await ownedSource(teacher.contentOwnerId, courseId, sourceId);
    if (!source) {
      return NextResponse.json({ error: 'Source not found' }, { status: 404 });
    }
    if (
      new URL(request.url).searchParams.get('uploadCleanup') === '1' &&
      source.ingestStatus !== 'uploading'
    ) {
      return NextResponse.json(
        { error: '文件已完成上传或已进入处理，不再执行上传清理。' },
        { status: 409 },
      );
    }
    await prisma.$transaction([
      prisma.asset.deleteMany({ where: { path: `/course-source-previews/${sourceId}.pdf` } }),
      prisma.courseSource.delete({ where: { id: sourceId } }),
    ]);
    return NextResponse.json({ ok: true });
  });
}
