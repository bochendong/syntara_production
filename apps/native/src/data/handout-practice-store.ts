import { isFill, type WordQuestion } from '../../../../lib/word-question';
import type { LocalProblem, LocalProblemAttempt, LocalProblemDocument } from '../domain/models';
import type { LocalProblemAnswer } from './local-problem-grading';
import { createTeacherPracticeStore } from './teacher-practice-store';

type History = Pick<LocalProblemDocument, 'attempts' | 'progress'>;
type Draft = { after: string | null; answer: LocalProblemAnswer };

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new Error('讲义作答未保存，请检查本机存储空间后重试。');
  }
}

// Old reader entries have no timestamps. Keep their original key untouched,
// and only include graded entries in the submission history.
function legacy(storage: string, problem: LocalProblem, q?: WordQuestion) {
  if (!q) return;
  const raw = localStorage.getItem('word-choice:' + storage + ':' + q.stem);
  if (!raw) return;
  let old;
  try {
    old = JSON.parse(raw);
  } catch {
    return;
  }
  const selected: unknown = old?.selected;
  if (!Array.isArray(selected) || !selected.every((value) => typeof value === 'string')) return;
  const answer: LocalProblemAnswer = isFill(q)
    ? {
        kind: 'blanks',
        blanks: Object.fromEntries(q.fields.map(({ id }, i) => [id, selected[i] ?? ''])),
      }
    : { kind: 'choice', selectedOptionIds: selected.filter((id) => q.options.includes(id)) };
  const result = old.result;
  if (!Number.isFinite(result?.score) || !q.points || !Array.isArray(result?.answers))
    return { answer };
  const score = result.score / q.points;
  const status = score === 1 ? 'passed' : score > 0 ? 'partial' : 'failed';
  const at = problem.updatedAt;
  const attempt: LocalProblemAttempt = {
    id: 'legacy:' + problem.id,
    problemId: problem.id,
    kind: 'submit',
    answer,
    result: {
      feedback: '旧版讲义未记录提交时间，显示的是讲义版本时间。',
      ...(isFill(q)
        ? {
            cells: q.fields.map(({ id }) => ({ key: id, correct: result.answers.includes(id) })),
          }
        : { correctOptionIds: q.options.filter((id) => result.answers.includes(id)) }),
    },
    score,
    status,
    createdAt: at,
    updatedAt: at,
  };
  return {
    answer,
    attempts: [attempt],
    progress: {
      id: 'preview:' + problem.id,
      problemId: problem.id,
      latestAttemptId: attempt.id,
      score,
      status,
      attemptedCount: 1,
      passedCount: Number(status === 'passed'),
      lastAttemptAt: at,
      createdAt: at,
      updatedAt: at,
    },
  };
}

export function createHandoutStore(
  storage: string,
  problems: LocalProblem[],
  questions: ReadonlyMap<string, WordQuestion>,
) {
  const byId = new Map(problems.map((problem) => [problem.id, problem]));
  const key = (id: string) => 'syntara.handout-practice.v1:' + JSON.stringify([storage, id]);
  const last = new Map<string, string | null>();

  function read(problem: LocalProblem): History {
    const { id } = problem;
    const raw = localStorage.getItem(key(id));
    const state = raw ? JSON.parse(raw) : legacy(storage, problem, questions.get(id));
    const attempts = state?.attempts ?? [];
    const progress = state?.progress ?? null;
    last.set(id, progress?.latestAttemptId ?? null);
    return { attempts, progress };
  }

  // Autosaving a keystroke should not rewrite earlier submissions. Tie the
  // draft to its preceding submission so a single history write supersedes it.
  function writeDraft(id: string, answer: LocalProblemAnswer) {
    const problem = byId.get(id);
    if (!problem) throw new Error('讲义题目不存在。');
    if (!last.has(id)) read(problem);
    save(key(id) + ':draft', { after: last.get(id), answer });
  }

  const store = createTeacherPracticeStore(problems, undefined, {
    read,
    write({ problem: { id }, attempts, progress }) {
      const latest = attempts[0];
      // The shared practice page sends reset and help actions via importArchive.
      if (latest.kind !== 'submit') {
        writeDraft(id, latest.answer as LocalProblemAnswer);
        return;
      }
      save(key(id), { attempts, progress });
      last.set(id, latest.id);
    },
  });

  return {
    ...store,
    attempts(id: string) {
      const problem = byId.get(id);
      return problem ? read(problem).attempts : [];
    },
    addProblems(rows: LocalProblem[]) {
      for (const row of rows) byId.set(row.id, row);
      store.addProblems(rows);
    },
    writeDraft,
    readDraft(id: string): LocalProblemAnswer | undefined {
      const problem = byId.get(id);
      if (!problem) return;
      const { attempts, progress } = read(problem);
      const raw = localStorage.getItem(key(id) + ':draft');
      const draft: Draft | null = raw && JSON.parse(raw);
      if (draft && draft.after === (progress?.latestAttemptId ?? null)) return draft.answer;
      if (attempts.length) return attempts[0].answer as LocalProblemAnswer;
      return legacy(storage, problem, questions.get(id))?.answer;
    },
  };
}

export type HandoutStore = ReturnType<typeof createHandoutStore>;
