import type { PrismaClient } from '@/lib/server/generated-prisma';
import { CourseAdmissionError } from './course-admissions';
import { STORE_SOURCES } from './store-enrollment-term';
import { readNativeMemories } from './native-memory-store';

// These records belong to a different account. Never reuse the viewer's memory sync,
// grant access to a teaching assistant, or return a conversation transcript.
export async function studentWorkspaceFiles(
  db: PrismaClient,
  viewerId: string,
  courseId: string,
  studentId: string,
  folder: 'problems' | 'memories',
) {
  const course = await db.course.findFirst({
    where: { id: courseId, ownerId: viewerId, owner: { role: 'TEACHER', isActive: true } },
    select: { organizationId: true },
  });
  if (!course) throw new CourseAdmissionError(403, '仅限课程所属老师查看。');
  if (!course.organizationId) throw new CourseAdmissionError(403, '私有课程不显示学生学情。');
  if (
    viewerId === studentId ||
    !(await db.courseEnrollment.findFirst({
      where: { courseId, userId: studentId, source: { in: STORE_SOURCES } },
      select: { id: true },
    }))
  )
    throw new CourseAdmissionError(404, '学生不在本课程。');
  if (folder === 'problems') {
    const where = { userId: studentId };
    const rows = await db.notebookProblem.findMany({
      where: { courseId, ownerId: null, attempts: { some: where } },
      select: {
        id: true,
        title: true,
        chapter: { select: { name: true } },
        _count: { select: { attempts: { where } } },
        attempts: {
          where,
          select: { createdAt: true, status: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
        },
      },
    });
    return {
      problems: rows
        .flatMap((p) =>
          p.attempts[0]
            ? [
                {
                  id: p.id,
                  title: p.title,
                  chapterName: p.chapter?.name ?? null,
                  attemptCount: p._count.attempts,
                  status: p.attempts[0].status,
                  lastAttemptAt: p.attempts[0].createdAt,
                },
              ]
            : [],
        )
        .sort((a, b) => b.lastAttemptAt.getTime() - a.lastAttemptAt.getTime()),
    };
  }
  const [app, web] = await Promise.all([
    readNativeMemories(db, studentId, courseId),
    db.studyMemory.findMany({
      where: {
        courseId,
        ownerId: studentId,
        status: 'active',
        targetType: 'course',
        kind: { not: 'learning_preference' },
        OR: [{ scope: 'public' }, { source: 'course_chat_memory_diagnosis' }],
      },
      select: {
        id: true,
        title: true,
        text: true,
        kind: true,
        updatedAt: true,
        sourceReferences: true,
      },
    }),
  ]);
  const memories = new Map<
    string,
    {
      id: string;
      title: string;
      text: string;
      kind: string;
      updatedAt: number;
      sourceReferences: string[];
    }
  >();
  for (const row of [
    ...web,
    ...(app?.memories ?? []).filter(
      (m) =>
        m.courseId === courseId &&
        m.scope === 'course' &&
        m.kind !== 'learning_preference' &&
        m.targetType === 'course' &&
        m.status === 'active',
    ),
  ]) {
    const source = row.sourceReferences;
    // A diagnosis carries supporting message excerpts. Only use its topic in the graph.
    const refs = Array.isArray(source)
      ? source
      : source &&
          typeof source === 'object' &&
          source.schema === 'course_chat_learner_memory_v1' &&
          typeof source.knowledgePointKey === 'string'
        ? ['concept:' + source.knowledgePointKey]
        : [];
    memories.set(row.id, {
      id: row.id,
      title: row.title,
      // A help event may embed an unsubmitted draft after its progress summary.
      text: row.kind === 'solution_help' ? row.text.split('\n题目：')[0] : row.text,
      kind: row.kind,
      updatedAt: Number(row.updatedAt),
      sourceReferences: refs.filter(
        (r): r is string => typeof r === 'string' && /^(concept|section|problem|memory):/.test(r),
      ),
    });
  }
  return { memories: [...memories.values()].sort((a, b) => b.updatedAt - a.updatedAt) };
}
