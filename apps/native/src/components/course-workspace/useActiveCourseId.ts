import { useLayoutEffect, useRef } from 'react';

/** Ignore late UI updates after switching or leaving a course. Pending local saves still finish. */
export function useActiveCourseId(courseId: string) {
  const active = useRef<string | null>(courseId);
  useLayoutEffect(() => {
    active.current = courseId;
    return () => {
      active.current = null;
    };
  }, [courseId]);
  return active;
}
