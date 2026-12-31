/** Editing shared originals is independent of account role and course administration. */
export function ownsCourseMaterials(
  userId: string,
  course: { ownerId: string; claimedTeacherId: string | null; externalBinding: unknown },
) {
  return (
    !!userId &&
    !course.externalBinding &&
    (course.ownerId === userId || course.claimedTeacherId === userId)
  );
}
