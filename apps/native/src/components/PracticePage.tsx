import { lazy, Suspense } from 'react';
import type { ProblemPracticePageProps } from './ProblemPracticePage';

export type { ProblemPracticePageProps };

// The bank, classroom and course tabs can all open practice. Keep the answer
// editors out of the initial bundle and suspend only the page being opened.
const Practice = lazy(async () => ({
  default: (await import('./ProblemPracticePage')).ProblemPracticePage,
}));

export function ProblemPracticePage(props: ProblemPracticePageProps) {
  return (
    <Suspense fallback={<p role="status">正在打开练习…</p>}>
      <Practice {...props} />
    </Suspense>
  );
}
