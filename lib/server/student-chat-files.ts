import type { DbClient } from './repositories/types';
import { CourseAdmissionError } from './course-admissions';
import { teacherCourseAccessWhere } from './external-course-access';
import { questionLimit, type StudentChatPage, type StudentQuestions } from '../student-chat-files';

// A course management permission alone does not authorize reading private conversations.
export async function studentChatScope(db: DbClient, viewerId: string, courseId: string) {
  const viewer = await db.user.findUnique({
    where: { id: viewerId },
    select: { isActive: true, role: true },
  });
  if (!viewer?.isActive || viewer.role !== 'TEACHER') return null;
  const course = await db.course.findFirst({
    where: { id: courseId, ...teacherCourseAccessWhere(viewerId) },
    select: { organizationId: true, externalBinding: { select: { id: true } } },
  });
  if (!course || (!course.organizationId && !course.externalBinding)) return null;
  const binding = course.externalBinding;
  return {
    courseId,
    user: {
      isActive: true,
      role: { in: ['USER' as const, 'STUDENT' as const] },
      ...(binding
        ? {
            externalCourseMemberships: {
              some: { bindingId: binding.id, role: 'STUDENT' as const, active: true },
            },
          }
        : {}),
    },
  };
}

// Both the web class overview and the workspace use this bounded question sample.
export function recentCourseQuestions(
  db: DbClient,
  courseId: string,
  userIds: string[],
  since: Date | null,
) {
  return db.courseConversationMessage.findMany({
    where: {
      courseId,
      ownerId: { in: userIds },
      role: 'user',
      deletedAt: null,
      plainText: { not: null },
      ...(since ? { createdAt: { gte: since } } : {}),
      conversation: { deletedAt: null },
    },
    select: { id: true, ownerId: true, plainText: true, createdAt: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: questionLimit,
  });
}

export async function studentQuestions(
  db: DbClient,
  viewerId: string,
  courseId: string,
): Promise<StudentQuestions> {
  const where = await studentChatScope(db, viewerId, courseId);
  if (!where) throw new CourseAdmissionError(403, '没有查看本课程提问的权限。');
  const students = await db.courseEnrollment.findMany({ where, select: { userId: true } });
  const since = new Date(Date.now() - 7 * 86400000);
  const sample = await recentCourseQuestions(
    db,
    courseId,
    students.map((s) => s.userId),
    since,
  );
  return {
    sampled: sample.length === questionLimit,
    questions: sample.flatMap((row) => {
      const text = row.plainText?.trim();
      return text
        ? [
            {
              id: row.id,
              date: row.createdAt.toISOString(),
              text: text.length > 700 ? text.slice(0, 699) + '…' : text,
            },
          ]
        : [];
    }),
  };
}

export async function studentQuestionReply(
  db: DbClient,
  viewerId: string,
  courseId: string,
  id: string,
) {
  if (!id || id.length > 256) throw new CourseAdmissionError(400, '无效的提问。');
  const scope = await studentChatScope(db, viewerId, courseId);
  if (!scope) throw new CourseAdmissionError(403, '没有查看本课程提问的权限。');
  const source = await db.courseConversationMessage.findFirst({
    where: {
      id,
      courseId,
      role: 'user',
      deletedAt: null,
      createdAt: { gte: new Date(Date.now() - 7 * 86400000) },
      conversation: { deletedAt: null, owner: { courseEnrollments: { some: scope } } },
    },
    select: { conversationId: true, ownerId: true, sequence: true, plainText: true },
  });
  if (!source) throw new CourseAdmissionError(404, '提问已不可用。');
  // Read only the adjacent turn. A deleted reply or another question ends this pair.
  const reply = await db.courseConversationMessage.findFirst({
    where: {
      courseId,
      ownerId: source.ownerId,
      conversationId: source.conversationId,
      sequence: { gt: source.sequence },
      conversation: { deletedAt: null },
    },
    orderBy: { sequence: 'asc' },
    select: { role: true, deletedAt: true, plainText: true },
  });
  return {
    question: source.plainText,
    answer: reply?.role === 'assistant' && !reply.deletedAt ? reply.plainText : null,
  };
}

export async function studentChatPage(
  db: DbClient,
  viewerId: string,
  courseId: string,
  studentId: string,
  params: URLSearchParams,
): Promise<StudentChatPage> {
  const page = Number(params.get('page') ?? 1);
  const id = params.get('thread')?.trim();
  if (
    !courseId ||
    !studentId ||
    courseId.length > 200 ||
    studentId.length > 200 ||
    (id && id.length > 256) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 10000
  )
    throw new CourseAdmissionError(400, '无效的对话请求。');
  const scope = await studentChatScope(db, viewerId, courseId);
  if (!scope) throw new CourseAdmissionError(403, '没有查看本课程学生对话的权限。');
  if (
    viewerId === studentId ||
    !(await db.courseEnrollment.findFirst({
      where: { ...scope, userId: studentId },
      select: { id: true },
    }))
  )
    throw new CourseAdmissionError(404, '学生不在本课程。');
  const where = { ownerId: studentId, courseId, deletedAt: null };
  const visible = { ...where, role: { in: ['user' as const, 'assistant' as const] } };
  const size = 30;
  const pagination = { skip: (page - 1) * size, take: size + 1 };
  if (!id) {
    const rows = await db.courseConversation.findMany({
      where: { ...where, messages: { some: visible } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { id: true, title: true, updatedAt: true },
      ...pagination,
    });
    return {
      threads: rows
        .slice(0, size)
        .map((row) => ({ id: row.id, title: row.title, date: row.updatedAt.toISOString() })),
      more: rows.length > size,
    };
  }
  const thread = await db.courseConversation.findFirst({
    where: { ...where, id },
    select: {
      title: true,
      messages: {
        where: visible,
        orderBy: { sequence: 'desc' },
        ...pagination,
        select: { role: true, plainText: true, createdAt: true },
      },
    },
  });
  if (!thread) throw new CourseAdmissionError(404, '对话已不可用。');
  return {
    title: thread.title,
    more: thread.messages.length > size,
    messages: thread.messages
      .slice(0, size)
      .reverse()
      .flatMap((row) =>
        row.role
          ? [
              {
                role: row.role,
                text: row.plainText?.trim() || '（非文本消息）',
                date: row.createdAt.toISOString(),
              },
            ]
          : [],
      ),
  };
}
