import {
  activeCourseTeachingAssistant,
  activeTeachingAssistantCoursesSql,
} from '@/lib/server/repositories/course-teaching-assistant-repository';
import { Prisma } from '@/lib/server/generated-prisma';
import { prisma } from '@/lib/server/prisma';
import {
  findCourseInstructionRole,
  resolveCourseNotebookAccess,
  type CourseAccessRole,
} from '@/lib/server/repositories/course-enrollment-repository';

type OwnedNotebook = {
  id: string;
  name: string;
  courseId: string | null;
};

type OwnedCourse = {
  ownerId: string;
  id: string;
  name: string;
};

type ReadableNotebook = OwnedNotebook & {
  accessRole: CourseAccessRole;
  assistant?: boolean;
};

export async function requireNotebookOwnership(
  userId: string,
  notebookId: string,
): Promise<OwnedNotebook> {
  const notebook = await prisma.notebook.findFirst({
    where: { id: notebookId, ownerId: userId },
    select: { id: true, name: true, courseId: true },
  });
  if (!notebook) {
    throw new Error('Notebook not found');
  }
  return notebook;
}

export async function requireNotebookReadAccess(
  userId: string,
  notebookId: string,
): Promise<ReadableNotebook> {
  const notebook = await prisma.notebook.findFirst({
    where: { id: notebookId, removedAt: null },
    select: { id: true, name: true, courseId: true, ownerId: true },
  });
  if (!notebook) {
    throw new Error('Notebook not found');
  }
  if (notebook.ownerId === userId) {
    return {
      id: notebook.id,
      name: notebook.name,
      courseId: notebook.courseId,
      accessRole: 'owner',
    };
  }
  if (!notebook.courseId) {
    throw new Error('Notebook not found');
  }
  const notebookAccess = await resolveCourseNotebookAccess(prisma, userId, notebook.courseId);
  if (!notebookAccess?.allowedNotebookIds.includes(notebookId)) {
    throw new Error('Notebook not found');
  }
  return {
    id: notebook.id,
    name: notebook.name,
    courseId: notebook.courseId,
    accessRole: notebookAccess.role,
    assistant: notebookAccess.assistant,
  };
}

export async function requireCourseOwnership(
  userId: string,
  courseId: string,
): Promise<OwnedCourse> {
  const course = await prisma.course.findFirst({
    where: {
      id: courseId,
      OR: [
        { ownerId: userId },
        { teachingAssistants: { some: activeCourseTeachingAssistant(userId) } },
      ],
    },
    select: { id: true, name: true, ownerId: true },
  });
  if (!course) {
    throw new Error('Course not found');
  }
  return course;
}

export async function requireCourseReadAccess(
  userId: string,
  courseId: string,
): Promise<CourseAccessRole> {
  const accessRole = await findCourseInstructionRole(prisma, userId, courseId);
  if (!accessRole) {
    throw new Error('Course not found');
  }
  return accessRole;
}

export async function listOwnedCourseNotebooks(
  userId: string,
  courseId: string,
): Promise<OwnedNotebook[]> {
  return prisma.notebook.findMany({
    where: { ownerId: userId, courseId },
    orderBy: [{ updatedAt: 'desc' }],
    select: { id: true, name: true, courseId: true },
  });
}

export function activeTeachingAssistantCourseIdsSql(userId: string) {
  return Prisma.sql`SELECT "courseId" FROM (${activeTeachingAssistantCoursesSql(Prisma.sql`${userId}`)}) assigned`;
}
