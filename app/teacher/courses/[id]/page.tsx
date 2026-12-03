import { TeacherCourseStudioClient } from '@/components/teacher/teacher-course-studio-client';
import { CourseAccessClosedCard } from '@/components/course-access-closed-card';
import { requireCourseTeacher } from '@/lib/server/teacher-auth';

export default async function TeacherCourseStudioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mock?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const mockMode = query.mock === '1';
  if (!mockMode && 'response' in (await requireCourseTeacher(id))) {
    return <CourseAccessClosedCard returnHref="/learn" returnLabel="返回全部课程" />;
  }
  return <TeacherCourseStudioClient courseId={id} mockMode={mockMode} />;
}
