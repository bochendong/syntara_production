import { useState, type ComponentProps } from 'react';
import { StudentClassroomPage } from './StudentClassroomPage';
import { TeachPage, TeachingClassroomCourses } from './TeachPage';

export function ClassroomPage({
  teacherOnly,
  assignedCourseIds,
  ...studentProps
}: Omit<ComponentProps<typeof StudentClassroomPage>, 'teachingSection'> & {
  teacherOnly: boolean;
  assignedCourseIds?: readonly string[];
}) {
  const [teachingClass, setTeachingClass] = useState<{ classId: string; courseId: string } | null>(
    null,
  );
  if (teacherOnly) return <TeachPage mode="classroom" onBack={studentProps.onBack} />;
  if (teachingClass && assignedCourseIds?.includes(teachingClass.courseId)) {
    return (
      <TeachPage
        key={teachingClass.classId}
        mode="classroom"
        assistantCourseId={teachingClass.courseId}
        initialClassId={teachingClass.classId}
        onBack={() => setTeachingClass(null)}
      />
    );
  }
  return (
    <StudentClassroomPage
      {...studentProps}
      teachingSection={
        assignedCourseIds?.length ? (
          <TeachingClassroomCourses
            assignedCourseIds={assignedCourseIds}
            onOpenClass={(classId, courseId) => setTeachingClass({ classId, courseId })}
          />
        ) : undefined
      }
    />
  );
}
