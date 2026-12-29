import {
  memoryPositionSchema,
  type MemoryPosition,
} from '../../../../lib/problem-bank/memory-diagram';
import { isAuthored, isFill, type WordQuestion } from '../../../../lib/word-question';
import type { LocalProblem, LocalProblemAttempt, LocalProblemDocument } from '../domain/models';
import type { LocalProblemAnswer } from './local-problem-grading';
import { createTeacherPracticeStore } from './teacher-practice-store';
import { restoreHandoutCode } from './handout-python';

type History = Pick<LocalProblemDocument, 'attempts' | 'progress'>;
type Draft = { after: string | null; answer: LocalProblemAnswer };
type MemoryLayout = Record<string, MemoryPosition>;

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
  if (!q || (isFill(q) && isAuthored(q))) return;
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
  // A former free-response draft is still available under its original key.
  // New answers use their own slot so editing never overwrites that draft.
  const draftKey = (problem: LocalProblem) =>
    key(problem.id) + (problem.publicContent?.handoutConverted ? ':fields' : ':draft');
  // The inline and expanded editors share this store for one open handout.
  const unsaved = new Map<string, LocalProblemAnswer>();

  // Keep only positions of existing diagram nodes (at most 24 variables and 32 objects).
  // Neither student answers nor the teacher's question data belong in this preference.
  function memoryLayout(id: string, value: unknown): MemoryLayout | undefined {
    const q = questions.get(id);
    if (!q || !isFill(q) || q.kind !== 'memory' || !q.memoryDiagram) return;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    const positions: MemoryLayout = {};
    const copy = (node: string) => {
      if (!Object.hasOwn(value, node)) return;
      const position = memoryPositionSchema.safeParse((value as Record<string, unknown>)[node]);
      if (position.success) positions[node] = position.data;
    };
    q.memoryDiagram.variables.forEach((_, i) => copy('v' + i));
    q.memoryDiagram.objects.forEach((_, i) => copy('o' + i));
    if (Object.keys(positions).length) return positions;
  }

  function read(problem: LocalProblem): History {
    const { id } = problem;
    const raw = localStorage.getItem(key(id));
    const state = raw ? JSON.parse(raw) : legacy(storage, problem, questions.get(id));
    const attempts: LocalProblemAttempt[] = state?.attempts ?? [];
    const progress = state?.progress ?? null;
    last.set(id, progress?.latestAttemptId ?? null);
    if (
      problem.publicContent?.handoutConverted &&
      !attempts.some((item) => item.kind === 'written_draft')
    ) {
      const previous = localStorage.getItem(key(id) + ':draft');
      const draft: Draft | null = previous && JSON.parse(previous);
      const answer = draft?.answer;
      if (
        draft &&
        draft.after === last.get(id) &&
        answer?.kind === 'text' &&
        (answer.text.trim() || answer.handwriting || answer.images?.length)
      ) {
        attempts.unshift({
          id: 'written:' + id,
          problemId: id,
          kind: 'written_draft',
          answer,
          status: 'pending',
          score: null,
          result: { feedback: '题型更新前的作答，未提交。' },
          createdAt: problem.updatedAt,
          updatedAt: problem.updatedAt,
        });
      }
    }
    return { attempts, progress };
  }

  // Autosaving a keystroke should not rewrite earlier submissions. Tie the
  // draft to its preceding submission so a single history write supersedes it.
  function writeDraft(id: string, answer: LocalProblemAnswer) {
    const problem = byId.get(id);
    if (!problem) throw new Error('讲义题目不存在。');
    try {
      if (!last.has(id)) read(problem);
      save(draftKey(problem), { after: last.get(id), answer });
      unsaved.delete(id);
    } catch (error) {
      unsaved.set(id, structuredClone(answer));
      throw error;
    }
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
      unsaved.delete(id);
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
    // Only the active drawing is submitted. Preserve the other mode across
    // reloads without putting it in the attempt or the layout preference.
    swapMemoryDraft(id: string, answer: LocalProblemAnswer): LocalProblemAnswer | undefined {
      if (!byId.get(id)?.publicContent.handoutMemoryGraph || answer.kind !== 'blanks') return;
      const slot = key(id) + ':other-drawing';
      const raw = localStorage.getItem(slot);
      const other: LocalProblemAnswer | undefined = raw ? JSON.parse(raw) : undefined;
      save(slot, answer);
      if (other?.kind === 'blanks' && !!other.drawing?.free !== !!answer.drawing?.free)
        return other;
    },
    clearMemoryDrafts(id: string) {
      localStorage.removeItem(key(id) + ':other-drawing');
    },
    readMemoryLayout(id: string): MemoryLayout | undefined {
      try {
        const raw = localStorage.getItem(key(id) + ':memory-layout');
        if (raw && raw.length <= 8192) return memoryLayout(id, JSON.parse(raw));
      } catch {
        // A missing or damaged preference falls back to the teacher's layout.
      }
    },
    writeMemoryLayout(id: string, layout: MemoryLayout): void {
      try {
        const slot = key(id) + ':memory-layout';
        if (!Object.keys(layout).length) return localStorage.removeItem(slot);
        const positions = memoryLayout(id, layout);
        if (positions) localStorage.setItem(slot, JSON.stringify(positions));
      } catch {
        // A browser may block storage. Moving a node must never block answering.
      }
    },
    hasUnsavedDraft(id: string): boolean {
      return unsaved.has(id);
    },
    readDraft(id: string): LocalProblemAnswer | undefined {
      const pending = unsaved.get(id);
      if (pending) return structuredClone(pending);
      const problem = byId.get(id);
      if (!problem) return;
      const { attempts, progress } = read(problem);
      const raw = localStorage.getItem(draftKey(problem));
      const draft: Draft | null = raw && JSON.parse(raw);
      const answer =
        draft && draft.after === (progress?.latestAttemptId ?? null)
          ? draft.answer
          : (attempts[0]?.answer as LocalProblemAnswer | undefined);
      if (answer?.kind === 'code')
        return { ...answer, code: restoreHandoutCode(problem.publicContent, answer.code) };
      if (answer?.kind === 'text' && problem.publicContent?.handoutConverted) return;
      if (answer) return answer;
      return legacy(storage, problem, questions.get(id))?.answer;
    },
  };
}

export type HandoutStore = ReturnType<typeof createHandoutStore>;
