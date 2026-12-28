import { skipsPersonalNotes, skipsSavedMemory, skipsWorkspace } from '@/lib/chat/context-opt-out';
import type { Prisma, PrismaClient } from '@/lib/server/generated-prisma';
import { prisma } from '@/lib/server/prisma';
import { findCourseConversationAccessRole } from '@/features/learn-conversations/server/course-conversation-repository';
import { resolveCourseNotebookAccess } from '@/lib/server/repositories/course-enrollment-repository';

export function skipsCourseNotes(question: string) {
  return skipsSavedMemory(question) || skipsPersonalNotes(question) || skipsWorkspace(question);
}

const fillers = new Set(
  'about and are can course did does error errors explain for from have how last learning made memory memories mistake mistakes please previous problem question remember show tell that the this using was were what when where why with you your'.split(
    ' ',
  ),
);

function noteTerms(question: string) {
  const text = question
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b(?:ubc|cpsc|csc|math|stat|econ|mat)(?:[ -]*\d{2,3}[a-z]?)?\b/g, ' ')
    .replace(
      /我在|我的|之前|以前|最近|上次|记得|记忆|学习|笔记|问题|这次|这道|这门课|怎么|什么|哪里|哪一步|讲解|解释|一下|犯过|错误|出错|犯错|错在|请问|帮我|能否|关于|请用|请讲|可以|有没有|谢谢|你好/g,
      ' ',
    );
  const terms = (text.match(/[a-z][a-z0-9_-]{2,}|[\p{Script=Han}]{2,}/gu) ?? [])
    .map((word) => word.replace(/^[我请对在]|[吗的呢有上]$/g, ''))
    .filter((word) => word.length >= 2 && word.length <= 64 && !fillers.has(word));
  return [...new Set(terms)].slice(0, 8);
}

/** Scope and match before limiting. Never put raw student evidence in the model prompt. */
export async function readCourseNotes(
  db: PrismaClient,
  userId: string,
  courseId: string,
  question: string,
  notebookIds: string[],
  topic?: string,
) {
  if (!userId || !courseId || skipsCourseNotes(question)) return [];
  const recent =
    /^(?:(?:请|帮我|我)?(?:看看|有哪些|列出|显示)?(?:我的?)?(?:最近的?)?(?:有哪些)?(?:学习)?记忆|(?:show (?:me )?(?:my )?)?recent (?:learning )?memories|what do you remember about me)[呢吗。！？?!. ]*$/i.test(
      question.trim(),
    );
  const preferences =
    /我(?:的|之前的|以前的)?(?:学习|讲解|教学)?偏好|我喜欢.{0,8}(?:讲|学|方式)|\b(?:i prefer|my (?:learning |teaching )?prefer(?:red|ences?))\b/i.test(
      question,
    );
  const refersToTopic =
    /(?:这个?|当前的?|该)(?:知识点|主题|概念)|\b(?:this|current) (?:topic|concept)\b/i.test(
      question,
    );
  const terms = noteTerms(topic && refersToTopic ? [topic, question].join(' ') : question);
  const preference = { kind: { in: ['learning_preference', 'preference'] } };
  const matches: Prisma.StudyMemoryWhereInput[] = preferences ? [preference] : [];
  for (const term of terms) {
    const contains = { contains: term.replaceAll('_', '\\_'), mode: 'insensitive' as const };
    matches.push({ title: contains }, { text: contains });
  }
  if (!recent && !matches.length) return [];
  const notes = await db.studyMemory.findMany({
    where: {
      ownerId: userId,
      scope: 'private',
      status: 'active',
      OR: [
        { courseId, targetType: 'course', notebookId: null },
        { courseId, notebookId: { in: notebookIds } },
        // Only an explicit preference request can use account-wide preferences.
        ...(preferences
          ? [{ courseId: null, notebookId: null, targetType: 'platform', ...preference }]
          : []),
      ],
      ...(!recent ? { AND: [{ OR: matches }] } : {}),
    },
    select: { id: true, title: true, text: true, kind: true, updatedAt: true },
    orderBy: { updatedAt: 'desc' },
    take: recent ? 5 : 32,
  });
  const needles = terms.map(
    (term) => new RegExp(/^[a-z]/.test(term) ? '\\b' + term + '\\b' : term, 'i'),
  );
  return notes
    .map(({ id, title, text, kind, updatedAt }) => {
      let score = recent || (preferences && preference.kind.in.includes(kind)) ? 1 : 0;
      let offset = -1;
      if (!recent)
        for (const term of needles) {
          if (term.test(title)) score += 2;
          const at = text.search(term);
          if (at >= 0) {
            score++;
            if (offset < 0) offset = at;
          }
        }
      const start = Math.max(0, Math.min(offset - 300, text.length - 999));
      const excerpt = start ? '…' + text.slice(start, start + 999) : text.slice(0, 1000);
      return { score, note: { id, title: title.slice(0, 200), text: excerpt, updatedAt } };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ note }) => note);
}

export async function readNotebookReplyContext(args: {
  userId?: string;
  notebookId: string;
  question: string;
}) {
  if (!args.userId || !process.env.DATABASE_URL)
    return { available: false, notes: [], sections: [] };
  const notebook = await prisma.notebook.findFirst({
    where: { id: args.notebookId, removedAt: null },
    select: { id: true, courseId: true },
  });
  if (!notebook?.courseId) return { available: false, notes: [], sections: [] };
  const role = await findCourseConversationAccessRole(prisma, args.userId, notebook.courseId);
  if (!role) return { available: false, notes: [], sections: [] };
  if (role === 'enrolled') {
    const access = await resolveCourseNotebookAccess(prisma, args.userId, notebook.courseId);
    if (!access?.allowedNotebookIds.includes(notebook.id))
      return { available: false, notes: [], sections: [] };
  }
  const terms = [
    ...new Set(args.question.match(/[A-Za-z_][A-Za-z_0-9]{2,}|[\u4e00-\u9fa5]{2,8}/g) || []),
  ].slice(0, 6);
  const [notes, sections, shared] = await Promise.all([
    readCourseNotes(prisma, args.userId, notebook.courseId, args.question, [notebook.id]),
    prisma.markdownNotebookSection.findMany({
      where: {
        notebookId: notebook.id,
        ...(terms.length
          ? {
              OR: terms.flatMap((term) => [
                { title: { contains: term, mode: 'insensitive' as const } },
                { markdown: { contains: term, mode: 'insensitive' as const } },
              ]),
            }
          : {}),
      },
      select: { id: true, title: true, markdown: true, order: true },
      orderBy: { order: 'asc' },
      take: 4,
    }),
    skipsCourseNotes(args.question)
      ? []
      : prisma.studyMemory.findMany({
          where: {
            courseId: notebook.courseId,
            scope: 'public',
            status: 'active',
            OR: [{ notebookId: notebook.id }, { notebookId: null }],
          },
          select: { id: true, title: true, text: true },
          orderBy: { updatedAt: 'desc' },
          take: 4,
        }),
  ]);
  return {
    available: true,
    courseId: notebook.courseId,
    notes,
    shared: shared.map((n) => ({ ...n, text: n.text.slice(0, 1500) })),
    sections: sections.map((s) => ({
      ...s,
      markdown: s.markdown.slice(0, 4000),
      excerpt: s.markdown.length > 4000,
    })),
    gaps: !sections.length ? ['未检索到明确的讲义原文；不要声称核对过该来源。'] : [],
  };
}

export async function readConversationRecall(
  db: PrismaClient,
  args: {
    ownerId: string;
    courseId: string;
    conversationId?: string;
    query?: string;
    beforeSequence?: string;
  },
) {
  if (args.conversationId) {
    const conversation = await db.courseConversation.findFirst({
      where: {
        id: args.conversationId,
        ownerId: args.ownerId,
        courseId: args.courseId,
        deletedAt: null,
      },
      select: { id: true, title: true, summaryText: true },
    });
    if (!conversation) return { found: false };
    const messages = await db.courseConversationMessage.findMany({
      where: {
        conversationId: conversation.id,
        deletedAt: null,
        ...(args.beforeSequence ? { sequence: { lt: BigInt(args.beforeSequence) } } : {}),
      },
      orderBy: { sequence: 'desc' },
      take: 9,
      select: { id: true, plainText: true, role: true, createdAt: true, sequence: true },
    });
    return {
      found: true,
      conversation,
      messages: messages
        .slice(0, 8)
        .reverse()
        .map((m) => ({
          ...m,
          sequence: m.sequence.toString(),
          plainText: m.plainText?.slice(0, 3000),
        })),
      nextCursor: messages.length > 8 ? messages[7].sequence.toString() : null,
      excerpt: true,
    };
  }
  return db.courseConversation
    .findMany({
      where: {
        ownerId: args.ownerId,
        courseId: args.courseId,
        deletedAt: null,
        ...(args.query
          ? {
              OR: [
                { title: { contains: args.query, mode: 'insensitive' } },
                { summaryText: { contains: args.query, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 8,
      select: { id: true, title: true, summaryText: true, summaryUpdatedAt: true },
    })
    .then((rows) => rows.map((r) => ({ ...r, summaryText: r.summaryText?.slice(0, 1200) })));
}
