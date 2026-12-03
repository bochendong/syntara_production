import { CourseAssignmentsClient } from '@/components/course-space/course-assignments-client';
import { CourseAccessClosedCard } from '@/components/course-access-closed-card';
import { requireCourseTeacher } from '@/lib/server/teacher-auth';

export const metadata = { title: '作业 · Syntara' };

export default async function TeacherCourseAssignmentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mock?: string }>;
}) {
  const { id } = await params;
  const previewMode = (await searchParams).mock === '1';
  if (!previewMode && 'response' in (await requireCourseTeacher(id))) {
    return <CourseAccessClosedCard returnHref="/learn" returnLabel="返回全部课程" />;
  }
  return <CourseAssignmentsClient courseId={id} role="teacher" previewMode={previewMode} />;
}
