import type { ProblemBankLaunch } from '../components/ProblemBankPage';
import type { Source } from '../components/WorkspaceFrame';
import type { LocalProblem } from '../domain/models';
import { problemChatTitle } from '../lib/problem-chat';

type Question = Pick<LocalProblem, 'id' | 'title'>;

export function practiceTabLabel(problem: Question, launch: ProblemBankLaunch) {
  const number = launch.numbers?.[problem.id] ?? launch.problemIds.indexOf(problem.id) + 1;
  const { series, name } = problemChatTitle(problem.title);
  // A chapter can combine papers that each restart at Q1. Keep the original
  // title for lookup, but use the answer sheet's position in the visible tab.
  return {
    problemId: problem.id,
    title: problem.title,
    series,
    name: `Q${number} · ${name.replace(/^Q\d+ · /, '')}`,
  };
}

export function practiceStatusPath(
  course: string | undefined,
  problem: Pick<LocalProblem, 'id' | 'title' | 'chapterName'>,
  launch: ProblemBankLaunch,
) {
  const folder = launch.freshRound ? '错题本' : '题目';
  const group = launch.title?.trim() || problem.chapterName?.trim();
  return [course, '题库', folder, group !== folder && group, practiceTabLabel(problem, launch).name]
    .filter(Boolean)
    .join(' › ');
}

// A second click resumes the live answer. Different filters, ordering and
// mistake rounds must keep their own answer sheet and navigation.
export function findPracticeTab(
  tabs: readonly Source[],
  problemId: string,
  launch: ProblemBankLaunch,
) {
  if (launch.freshRound) return;
  return tabs.find((tab) => {
    if (tab.kind !== 'problem' || tab.problemId !== problemId || !tab.launch) return false;
    const other = tab.launch;
    return (
      !other.freshRound &&
      other.title === launch.title &&
      other.classSessionId === launch.classSessionId &&
      other.teacherPreview === launch.teacherPreview &&
      other.problemIds.length === launch.problemIds.length &&
      other.problemIds.every((id, index) => id === launch.problemIds[index])
    );
  });
}

export function practiceTab(tabs: Source[], problem: Question, launch: ProblemBankLaunch): Source {
  return (
    findPracticeTab(tabs, problem.id, launch) ?? {
      kind: 'problem',
      id: 'practice:' + crypto.randomUUID(),
      ...practiceTabLabel(problem, launch),
      launch,
    }
  );
}

/** A recommendation opens its own captured set, never the rest of the message or course. */
export function recommendedPracticeIds(
  requested: readonly string[],
  selected: readonly string[],
  available: readonly { id: string }[],
) {
  const source = requested.length ? requested : selected;
  const allowed = new Set(available.map((problem) => problem.id));
  return [...new Set(source)].filter((id) => allowed.has(id));
}

/** Capture the complete visible result in its current order, independent of chapters. */
export function practiceLaunchForResults(
  problems: readonly { id: string }[],
  initialId: string | undefined,
  title: string,
): ProblemBankLaunch | null {
  const problemIds = [...new Set(problems.map((problem) => problem.id))];
  if (!problemIds.length) return null;
  return {
    problemIds,
    initialProblemId: initialId && problemIds.includes(initialId) ? initialId : problemIds[0],
    numbers: Object.fromEntries(problemIds.map((id, index) => [id, index + 1])),
    title,
  };
}

/** Previous/next never expands the captured scope or skips completed questions. */
export function adjacentPracticeProblem(
  problemIds: readonly string[],
  currentId: string,
  direction: -1 | 1,
): string | null {
  const index = problemIds.indexOf(currentId);
  return index < 0 ? null : (problemIds[index + direction] ?? null);
}
