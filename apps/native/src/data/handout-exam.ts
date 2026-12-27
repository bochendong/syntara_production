import type { WordCell } from '../../../../lib/teaching-activity';
import type { ChoiceGrade } from '../../../../lib/word-choice';
import { fieldPattern, isFill, type WordQuestion } from '../../../../lib/word-question';
import type { LocalProblem } from '../domain/models';
import type { LocalGradeResult, LocalProblemAnswer } from './local-problem-grading';
import type { HandoutStore } from './handout-practice-store';
import { mat102Exercises, type HandoutRow } from './mat102-handout';
import type { choiceRanges } from './choice-rows';

export type LessonGrade = (q: WordQuestion, selected: string[]) => Promise<ChoiceGrade>;
export type LessonExercise = {
  start: number;
  end: number;
  options?: number[];
  label: string;
  q?: WordQuestion;
  answer?: [number, number];
};

export type LessonRow = HandoutRow & {
  id: string;
  code?: WordCell;
  pictures: string[];
};

export function isMat102Handout(course: string) {
  return /MAT[\s_-]*102(?!\d)/i.test(course);
}

export function lessonExercises(
  rows: LessonRow[],
  ranges: ReturnType<typeof choiceRanges>,
  course: string,
) {
  const anchored: LessonExercise[] = ranges.map(({ start, end, optionStarts, q }) => ({
    start,
    end,
    options: optionStarts,
    q,
    label: isFill(q)
      ? q.kind === 'table'
        ? '表格题'
        : '填空题'
      : q.multiple
        ? '多选题'
        : '单选题',
  }));
  if (!isMat102Handout(course)) return anchored;
  // Explicit Word anchors always win, even if the author used an exercise
  // heading inside a question. Plain examples have no server-side grade key.
  const exercises: LessonExercise[] = [];
  let from = 0;
  function includePlain(until: number) {
    for (const exercise of mat102Exercises(rows.slice(from, until))) {
      const { start, end, options, answer, label } = exercise;
      exercises.push({
        start: start + from,
        end: end + from,
        label,
        ...(options && { options: options.map((i) => i + from) }),
        ...(answer && { answer: [answer[0] + from, answer[1] + from] as [number, number] }),
      });
    }
  }
  for (const exercise of anchored) {
    includePlain(exercise.start);
    exercises.push(exercise);
    from = exercise.end;
  }
  includePlain(rows.length);
  return exercises;
}

export function handoutProblems(rows: LessonRow[], exercises: LessonExercise[], course: string) {
  const questions = new Map<string, WordQuestion>();
  const seen = new Set<string>();
  const problems = exercises.map(
    ({ start, end, options, q, label, answer }, index): LocalProblem => {
      const anchor = q?.stem || rows[start].id || String(start);
      const id = 'word-handout:' + (seen.has(anchor) ? anchor + ':' + start : anchor);
      seen.add(anchor);
      if (q) questions.set(id, q);
      const fill = q && isFill(q) ? q : undefined;
      const assets: {
        id: string;
        src: string;
        role: 'question' | 'explanation' | 'option';
        caption?: string;
      }[] = [];
      function part(
        first: number,
        last: number,
        role: 'question' | 'option' | 'explanation',
        letter?: string,
      ) {
        return rows
          .slice(first, last)
          .map((row) => {
            for (const src of row.pictures)
              assets.push({
                id: 'figure-' + assets.length,
                src,
                role,
                caption: letter && '选项 ' + letter,
              });
            if (row.code) return ['~~~python', row.code.code, '~~~'].join('\n');
            return fill ? row.text.replace(fieldPattern, '{{$1}}') : row.text;
          })
          .filter(Boolean)
          .join('\n')
          .trim();
      }
      const choices = options?.map((at, j) => {
        const letter = String.fromCharCode(65 + j);
        const value = part(at, options[j + 1] ?? end, 'option', letter);
        const optionId = q && !isFill(q) ? q.options[j] : letter;
        return {
          id: optionId,
          label: value.replace(new RegExp('^' + letter + '[.、．)]\\s*'), '') || '见图 ' + letter,
        };
      });
      const heading =
        /^(?:example|exercise|question|take home exercise|考试真题|真题|例题|练习题?|问题|易错考点)\s*[\d.]*\s*[:：]?$/i;
      const skip = !q && heading.test(rows[start].text) && !rows[start].picture;
      const stem = part(skip ? start + 1 : start, options?.[0] ?? end, 'question') || label;
      const source = answer ? part(answer[0], answer[1], 'explanation') : '';
      const type = fill
        ? 'fill_blank'
        : choices?.length
          ? 'choice'
          : /show that|prove\b|证明/i.test(stem)
            ? 'proof'
            : 'short_answer';
      const publicContent: Record<string, unknown> = { type, stem, assets: { images: assets } };
      const grading: Record<string, unknown> = { type };
      if (q) grading.points = q.points;
      if (choices?.length) {
        publicContent.options = choices;
        publicContent.selectionMode = q && !isFill(q) && q.multiple ? 'multiple' : 'single';
        if (q && !isFill(q) && q.answers?.length) grading.correctOptionIds = q.answers;
        else if (source) {
          // A printed letter is a quotation from the handout, not a grading key.
          const [first, ...rest] = source.split('\n');
          const printed = choices.find(
            ({ id }) =>
              id ===
              first
                .trim()
                .replace(/[.。]$/, '')
                .toUpperCase(),
          );
          if (printed) grading.handoutChoice = printed.id;
          const explanation = printed ? rest.join('\n').trim() : '原稿答案：' + source;
          if (explanation) grading.analysis = explanation;
        }
      } else if (fill) {
        publicContent.stemTemplate = stem;
        publicContent.blanks = fill.fields.map(({ id }) => ({ id, answerKind: 'math_expression' }));
        if (fill.fields.some((field) => field.answer))
          grading.blanks = fill.fields.map(({ id, answer }) => ({
            id,
            acceptedAnswers: answer ? [answer] : [],
          }));
      } else if (source) grading.referenceAnswer = source;
      return {
        id,
        courseId: course,
        notebookId: null,
        order: index + 1,
        title: label,
        type,
        status: 'published',
        difficulty: 'medium',
        tags: [],
        publicContent,
        grading,
        createdAt: 0,
        updatedAt: 0,
      };
    },
  );
  return { problems, questions };
}

type Result = LocalGradeResult & {
  cells?: { key: string; correct: boolean }[];
  correctOptionIds?: string[];
};
export type HandoutPractice = {
  store: HandoutStore;
  grade: (id: string, answer: LocalProblemAnswer) => Promise<Result>;
};

export async function submitHandout(
  handout: HandoutPractice,
  problemId: string,
  answer: LocalProblemAnswer,
) {
  const grade = await handout.grade(problemId, answer);
  const { status, score, feedback, autoGraded, cells, correctOptionIds } = grade;
  const saved = await handout.store.saveProblemAttempt({
    problemId,
    answer,
    status,
    score,
    feedback,
    result: {
      feedback,
      autoGraded,
      gradingProvider: 'handout',
      ...(cells && { cells }),
      ...(correctOptionIds && { correctOptionIds }),
    },
  });
  return { ...saved, grade };
}

export async function gradeHandout(
  q: WordQuestion | undefined,
  answer: LocalProblemAnswer,
  grade: LessonGrade,
): Promise<Result> {
  if (!q) return { status: 'pending', score: null, feedback: '作答已保存', autoGraded: false };
  const selected =
    isFill(q) && answer.kind === 'blanks'
      ? q.fields.map(({ id }) => answer.blanks[id] ?? '')
      : !isFill(q) && answer.kind === 'choice'
        ? answer.selectedOptionIds
        : [];
  if (!selected.some((s) => s.trim())) throw Error('请先作答。');
  if (isFill(q) && selected.some((s) => s.length > 1024)) throw Error('每空最多 1024 个字符。');
  const result = await grade(q, selected);
  const score = result.score / q.points;
  return {
    score,
    status: score === 1 ? 'passed' : score > 0 ? 'partial' : 'failed',
    autoGraded: true,
    feedback: result.score + ' / ' + q.points + ' 分',
    ...(isFill(q)
      ? { cells: q.fields.map(({ id }) => ({ key: id, correct: result.answers.includes(id) })) }
      : { correctOptionIds: result.answers }),
  };
}
