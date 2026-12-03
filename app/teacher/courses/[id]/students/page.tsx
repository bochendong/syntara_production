import type { Metadata } from 'next';
import { CourseAccessClosedCard } from '@/components/course-access-closed-card';
import { TeacherCourseStudentsClient } from '@/components/teacher/teacher-course-students-client';
import { requireCourseTeacher } from '@/lib/server/teacher-auth';

export const metadata: Metadata = {
  title: '成员管理 · Syntara',
  description: '管理课程学生与助教名单。',
};

export default async function TeacherCourseStudentsPage({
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
  return <TeacherCourseStudentsClient courseId={id} mockMode={mockMode} />;
}
