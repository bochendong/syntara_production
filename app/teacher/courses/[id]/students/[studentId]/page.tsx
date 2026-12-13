import { CourseAccessClosedCard } from '@/components/course-access-closed-card';
import { requireCourseTeacher } from '@/lib/server/teacher-auth';
import { studentChatScope } from '@/lib/server/student-chat-files';
import { prisma } from '@/lib/server/prisma';
import { TeacherCourseStudentDetailClient } from '@/components/teacher/teacher-course-student-detail-client';

export default async function TeacherCourseStudentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; studentId: string }>;
  searchParams: Promise<{ mock?: string }>;
}) {
  const { id, studentId } = await params;
  const query = await searchParams;
  const actor = query.mock === '1' ? null : await requireCourseTeacher(id);
  if (actor && 'response' in actor) {
    return <CourseAccessClosedCard returnHref="/learn" returnLabel="返回全部课程" />;
  }
  return (
    <TeacherCourseStudentDetailClient
      courseId={id}
      studentId={studentId}
      mockMode={query.mock === '1'}
      canReadChats={!!actor && !!(await studentChatScope(prisma, actor.userId, id))}
    />
  );
}
