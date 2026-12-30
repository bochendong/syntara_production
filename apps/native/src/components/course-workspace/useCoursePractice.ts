import { useCallback, useState } from 'react';
import { practiceTab } from '../../data/problem-practice-scope';
import type { LocalProblem } from '../../domain/models';
import type { NativeReviewPlan } from '../../domain/teaching';
import type { CourseLearningPreferences } from '../../lib/course-preferences';
import type { Preview } from '../CoursePreview';
import type { ProblemBankLaunch } from '../ProblemBankPage';

// Bank and search results open a document tab. Review plans launch a scoped practice
// and refresh completion when the student returns.
export function useCoursePractice({
  problems,
  preview,
  preferredLanguage,
  closePanel,
  onOpenPractice,
}: {
  problems: LocalProblem[];
  preview: Pick<Preview, 'show' | 'tabs'>;
  preferredLanguage: CourseLearningPreferences['language'];
  closePanel: () => void;
  onOpenPractice: (launch: ProblemBankLaunch, onReturn?: () => void) => void;
}) {
  const [reviewPlanStatusRevision, setReviewPlanStatusRevision] = useState(0);
  const { show: showDocument, tabs: openDocuments } = preview;
  const openPracticeFromBank = useCallback(
    (launch: ProblemBankLaunch) => {
      const problem = problems.find((item) => item.id === launch.initialProblemId);
      if (!problem) return;
      showDocument(
        practiceTab(openDocuments, problem, {
          ...launch,
          preferredLanguage,
        }),
      );
    },
    [showDocument, openDocuments, preferredLanguage, problems],
  );

  const openProblem = useCallback(
    (problem: LocalProblem) => {
      const published = problems.filter((item) => item.status === 'published');
      const pool = published.some((item) => item.id === problem.id)
        ? published
        : problems.filter((item) => item.status !== 'archived');
      const ids = (pool.length ? pool : [problem]).map((item) => item.id);
      openPracticeFromBank({
        problemIds: ids,
        initialProblemId: problem.id,
      });
      closePanel();
    },
    [closePanel, openPracticeFromBank, problems],
  );

  const refreshReviewPracticeStatus = useCallback(() => {
    setReviewPlanStatusRevision((current) => current + 1);
  }, []);

  const openReviewPlanProblem = useCallback(
    (problemId: string, plan: NativeReviewPlan) => {
      const requestedIds = [...new Set(plan.tasks.flatMap((task) => task.problemIds ?? []))];
      const availableIds = requestedIds.filter((id) =>
        problems.some((problem) => problem.id === id),
      );
      if (!availableIds.includes(problemId)) return;
      onOpenPractice(
        { problemIds: availableIds, initialProblemId: problemId },
        refreshReviewPracticeStatus,
      );
    },
    [onOpenPractice, refreshReviewPracticeStatus, problems],
  );

  return {
    openPracticeFromBank,
    openProblem,
    openReviewPlanProblem,
    reviewPlanStatusRevision,
    refreshReviewPracticeStatus,
  };
}
