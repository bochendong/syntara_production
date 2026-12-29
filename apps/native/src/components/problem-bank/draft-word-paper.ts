import { printedQuestionLabel } from '../../../../../lib/problem-bank/paper-marks';
import type { ProblemDraftItem } from '../../data/platform-api-client';
import type { LocalProblem } from '../../domain/models';
import type { NotebookProblemPublicContent } from '../../../../../lib/problem-bank/schema';

// Python-backed table matchers need a runtime download. Only grade cells
// whose matcher can check the answer entirely in this window.
export function canGradeDraftTable(grading: Record<string, unknown>) {
  return (
    Array.isArray(grading.cells) &&
    grading.cells.length > 0 &&
    grading.cells.every((cell) => cell && !['python_value', 'run_check'].includes(cell.matcher))
  );
}

export function draftGroupKey(row: ProblemDraftItem) {
  return row.pdfDigest ? 'pdf:' + row.pdfDigest : 'file:' + (row.sourceFileName ?? '');
}

export function groupDraftPapers(items: ProblemDraftItem[]) {
  const groups = new Map<string, ProblemDraftItem[]>();
  for (const item of items) {
    const key = draftGroupKey(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  for (const rows of groups.values()) {
    rows.sort((a, b) => (a.pdfIndex ?? Infinity) - (b.pdfIndex ?? Infinity));
  }
  return groups;
}

/** Only the printed number, public question and marks belong in the student
 * copy. Filenames, internal IDs and arbitrary model output stay with the teacher. */
export function draftPaperQuestions(rows: ProblemDraftItem[], zh: boolean) {
  return rows.map((row, index) => {
    const label =
      printedQuestionLabel(row.sourceQuestion ?? row.sourceLabel) ??
      String(row.pdfIndex ?? index + 1);
    return {
      content: row.publicContent as NotebookProblemPublicContent,
      partMarks: row.sourcePartMarks,
      edition: {
        course: zh ? '试卷' : 'Practice',
        source: zh ? '第 ' + label + ' 题' : 'Q' + label,
        marks: row.sourceMarks ?? null,
      },
    };
  });
}

// A draft may already be marked "published" for the next release. Give the
// practice window its own identities and never hand it that release state.
export function draftWordPaper(rows: ProblemDraftItem[], start = rows[0]) {
  const problems: LocalProblem[] = rows.map((row, index) => ({
    ...row,
    sourceQuestion: printedQuestionLabel(row.sourceQuestion ?? row.sourceLabel),
    id: 'draft-question-' + (index + 1),
    courseId: 'draft-paper',
    chapterId: null,
    notebookId: null,
    status: 'draft',
  }));
  const title = rows[0].sourceFileName?.replace(/\.pdf$/i, '') || '题库草稿';
  return {
    problems,
    launch: {
      title,
      problemIds: problems.map((problem) => problem.id),
      initialProblemId:
        problems[rows.findIndex((row) => row.id === start.id)]?.id ?? problems[0].id,
      teacherPreview: true,
    },
  };
}
