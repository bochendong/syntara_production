import {
  memorySubmission,
  type MemorySubmission,
} from '../../../../lib/problem-bank/memory-grading';
import { combineSketch, drawingBase, hasDrawing } from '../components/memory-sketch';
import { mappedAnswerSize } from './response-size';
import type { PracticeEntry } from './handout-practice-map';
import type { PrintedParts } from './handout-printed-parts';
import { multipartHandoutProblem } from './handout-multipart';
import { handoutCodeKey } from './handout-code-key';
import { handoutPythonContext } from './handout-python-context';
import { repairCalculus } from './handout-calculus-repairs';
import { repairCsc } from './handout-csc-repairs';
import { repairLogic } from './handout-logic-repairs';
import { repairFunctionDecision } from './handout-function-decisions';
import { repairPhlDecision } from './handout-phl-decisions';
import { repairMathDecision, handoutFieldOptions } from './handout-decisions';
import { functionSolution, handoutFunction, type HandoutFunction } from './handout-python';
import type { WordCell } from '../../../../lib/teaching-activity';

import {
  fieldPattern,
  hasBlankStatement,
  incomplete,
  isAuthored,
  isFill,
  questionType,
  type WordGrade,
  type WordQuestion,
} from '../../../../lib/word-question';
import type { LocalProblem } from '../domain/models';
import {
  gradeLocalProblem,
  type LocalGradeResult,
  type LocalProblemAnswer,
} from './local-problem-grading';
import type { HandoutStore } from './handout-practice-store';
import { mat102Exercises, type HandoutRow } from './mat102-handout';
import type { choiceRanges } from './choice-rows';

export type LessonGrade = (
  q: WordQuestion,
  selected: string[],
  drawing?: MemorySubmission,
) => Promise<WordGrade>;
export type LessonExercise = PracticeEntry & {
  q?: WordQuestion;
  mapped?: boolean;
  multipart?: PrintedParts;
  program?: HandoutFunction;
  // Local view corrections for an identified original. These are not fields
  // accepted from an imported practice map.
  inlineChoices?: {
    stem: string;
    labels: string[];
    answers: string[];
    multiple?: boolean;
    promptSuffix?: string;
  };
  omitRows?: number[];
  choiceStatements?: string[];
  statementOptions?: string[];
  reasonOption?: string;
  requireReason?: boolean;
  // Some Word maps anchor a question on its table after a separate prompt.
  gridRow?: number;
  // Preserve the original exercise ID when an earlier instruction is included.
  anchorRow?: number;
  keepPrompt?: boolean;
  converted?: boolean;
  contextRow?: number;
  contextInline?: boolean;
  contextImage?: string;
  crop?: {
    row: number;
    x: number;
    y: number;
    width: number;
    height: number;
    fullWidth: number;
    fullHeight: number;
  };
};

export type LessonRow = HandoutRow & {
  id: string;
  // Word stores a table's anchor on its first cell. Keep the row ID intact
  // because it is also used to locate existing answers.
  tableAnchor?: string;
  code?: WordCell;
  python?: string;
  transcribed?: boolean;
  pictures: string[];
};

export function speedUpCourse(course: string) {
  return course
    .match(/(?:MAT[\s_-]*(?:102|135|136)|CSC[\s_-]*108|PHL[\s_-]*245)(?!\d)/i)?.[0]
    .replace(/[\s_-]/g, '')
    .toUpperCase();
}

export function isMat102Handout(course: string) {
  return /MAT[\s_-]*102(?!\d)/i.test(course);
}

export function handoutTitle(file: string, course: string) {
  const name = file.replace(/\.docx$/i, '');
  if (
    !speedUpCourse(course) ||
    (!isMat102Handout(course) && !/^(?:\d+_|(?:MAT|CSC|PHL)[\s_-]*\d+)/i.test(name))
  )
    return name;
  return (
    name
      .replace(/^(?:MAT[\s_-]*(?:102|135|136)|CSC[\s_-]*108|PHL[\s_-]*245)[\s_·-]*/i, '')
      .replace(/^\d+_/, '')
      .replaceAll('_', ' ')
      .trim() || name
  );
}

export function lessonExercises(
  rows: LessonRow[],
  ranges: ReturnType<typeof choiceRanges>,
  course: string,
  mapped?: PracticeEntry[],
): LessonExercise[] {
  const anchored: LessonExercise[] = ranges.map(({ start, end, optionStarts, q }) => ({
    start,
    end,
    q,
    ...(isFill(q)
      ? { label: questionType(q), keepPrompt: isAuthored(q) }
      : { options: optionStarts, label: q.multiple ? '多选题' : '单选题' }),
  }));
  if (mapped) {
    // An authored activity in the course book takes precedence over a local exercise.
    const local = mapped.filter(
      ({ start, end, answer }) =>
        !anchored.some((q) => q.start < (answer?.[1] ?? end) && q.end > start),
    );
    const ordered: LessonExercise[] = [
      ...anchored,
      ...local.map((ex) => ({ ...ex, mapped: true })),
    ].sort((a, b) => a.start - b.start);
    // Older Python handouts count the printed Answer heading as part of
    // the range but leave the stub and a final explanation outside it.
    for (const [i, exercise] of ordered.entries()) {
      if (exercise.mapped) {
        const written = !exercise.grid && !exercise.options && exercise.code === undefined;
        const subject = speedUpCourse(course);
        if (subject === 'CSC108') repairCsc(rows, exercise, subject);
        if (subject === 'MAT102' || subject === 'PHL245') repairLogic(rows, exercise, subject);
        if (subject === 'MAT102') repairFunctionDecision(rows, exercise);
        if (subject === 'PHL245') repairPhlDecision(rows, exercise);
        if (subject === 'MAT135' || subject === 'MAT136') repairCalculus(rows, exercise, subject);
        if (subject === 'MAT102' || subject === 'MAT135')
          repairMathDecision(rows, exercise, subject);
        if (written && (exercise.grid || exercise.inlineChoices)) exercise.converted = true;
      }
      const { end, code, answer, mapped } = exercise;
      if (mapped && code !== undefined && speedUpCourse(course) === 'CSC108') {
        const program = handoutFunction(rows, exercise);
        if (program) exercise.program = program;
      }
      if (!mapped || code === undefined || !answer || answer[0] !== end + 1) continue;
      const stub = rows[end];
      const [from, to] = answer;
      if (
        stub.text.trim() !== 'pass' ||
        stub.picture ||
        stub.table ||
        stub.code ||
        rows[from].style !== '1' ||
        !/^Answer[:：]?$/i.test(rows[from].text.trim()) ||
        to <= from + 1
      )
        continue;
      const note = rows[to];
      const next = ordered[i + 1]?.start ?? rows.length;
      const closing =
        next === to + 1 &&
        !exercise.analysis &&
        !exercise.answerText &&
        !note.style &&
        !note.list &&
        !note.table &&
        !note.picture &&
        !note.code &&
        /。$/.test(note.text.trim());
      exercise.answerText ??= rows
        .slice(from + 1, to)
        .map((row) => row.python ?? row.text)
        .join('\n');
      if (closing) exercise.analysis = note.text;
      exercise.answer = [end, closing ? to + 1 : to];
    }
    return ordered;
  }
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

// The mapped subject survives renames. Keep the workspace course ID for history.
export function handoutProblems(
  rows: LessonRow[],
  exercises: LessonExercise[],
  course: string,
  subject = speedUpCourse(course),
) {
  const questions = new Map<string, WordQuestion>();
  const seen = new Set<string>();
  const problems = exercises.map(
    (
      {
        start,
        end,
        options,
        q,
        label,
        mapped,
        answerSize,
        answer,
        answerText,
        analysis,
        code,
        grid,
        choiceStatements,
        statementOptions,
        reasonOption,
        requireReason,
        program,
        inlineChoices,
        omitRows,
        contextRow,
        contextImage,
        gridRow,
        anchorRow,
        keepPrompt,
        converted,
        multipart,
      },
      index,
    ): LocalProblem => {
      const originalStart = anchorRow ?? gridRow ?? start;
      const anchor = q?.stem || rows[originalStart].id || String(originalStart);
      const id = 'word-handout:' + (seen.has(anchor) ? anchor + ':' + originalStart : anchor);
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
          .map((row, i) => {
            if (role === 'question' && omitRows?.includes(first + i)) return '';
            for (const src of row.pictures)
              if (!(role === 'question' && grid && converted && !keepPrompt))
                assets.push({
                  id: 'figure-' + assets.length,
                  src,
                  role,
                  caption: letter && '选项 ' + letter,
                });
            if (row.code) return ['~~~python', row.code.code, '~~~'].join('\n');
            if (role === 'question' && code !== undefined && omitRows && row.python !== undefined) {
              const inListing = (at: number) =>
                at >= first && at < last && !omitRows.includes(at) && rows[at].python !== undefined;
              return [
                ...(inListing(first + i - 1) ? [] : ['~~~python']),
                row.python,
                ...(inListing(first + i + 1) ? [] : ['~~~']),
              ].join('\n');
            }
            return fill && !keepPrompt ? row.text.replace(fieldPattern, '{{$1}}') : row.text;
          })
          .filter(Boolean)
          .join('\n')
          .trim();
      }
      const choices =
        inlineChoices?.labels.map((label, j) => ({ id: String.fromCharCode(65 + j), label })) ??
        options?.map((at, j) => {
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
      const printedStem = part(
        skip ? start + 1 : start,
        program?.first ?? options?.[0] ?? end,
        'question',
      );
      let stem = inlineChoices?.stem || printedStem || program?.name || label;
      if (contextRow !== undefined) {
        const context = rows[contextRow];
        if (context?.transcribed && context.text) stem = context.text + '\n\n' + stem;
        for (const src of contextImage ? [contextImage] : (context?.pictures ?? [])) {
          if (src && !assets.some((asset) => asset.src === src))
            assets.push({ id: 'figure-' + assets.length, src, role: 'question' });
        }
      }
      const printedSource = answer ? part(answer[0], answer[1], 'explanation') : '';
      const source = answerText || printedSource;
      const keys =
        inlineChoices?.answers ??
        (choices && answerText && /^[A-Z](?:[ ,，、]*[A-Z])*$/.test(answerText.trim())
          ? answerText.replace(/[^A-Z]/g, '').split('')
          : []);
      const known = keys.length > 0 && keys.every((key) => choices?.some((c) => c.id === key));
      // Authored prompts stay in Word. Only their controls and private keys
      // belong in the reader, including code in courses other than CSC108.
      const manual = fill?.kind === 'short_answer' || fill?.kind === 'code';
      const type = manual
        ? fill.kind
        : code !== undefined
          ? 'code'
          : fill || grid
            ? 'fill_blank'
            : choices?.length
              ? 'choice'
              : /show that|prove\b|证明/i.test(stem)
                ? 'proof'
                : 'short_answer';
      const publicContent: Record<string, unknown> = { type, stem, assets: { images: assets } };
      if (q) publicContent.handoutAnswerSize = q.answerSize ?? 'auto';
      if (converted) publicContent.handoutConverted = true;
      if (keepPrompt && (grid || fill?.kind === 'true_false' || fill?.kind === 'memory'))
        publicContent.handoutPrintedPrompt = true;
      const grading: Record<string, unknown> = { type };
      if (q) grading.points = q.points;
      if (manual) {
        const key = fill.fields[0].answer;
        if (key?.trim()) grading.referenceAnswer = key;
        if (fill.kind === 'code') {
          publicContent.language = 'python';
          publicContent.starterCode = fill.starterCode ?? '';
          if (key?.trim()) grading.solutionCode = key;
        }
      } else if (code !== undefined) {
        publicContent.language = 'python';
        publicContent.starterCode = code;
        if (program) Object.assign(publicContent, program.content);
        if (source && (program || subject === 'CSC108')) {
          const key =
            answerText ||
            (answer &&
              rows
                .slice(...answer)
                .map((row) => row.python ?? row.text)
                .join('\n')) ||
            source;
          const completed = program
            ? { code: functionSolution(program, key) }
            : handoutCodeKey(code, key);
          grading.referenceAnswer = completed.code;
          grading.solutionCode = completed.code;
          if (completed.explanation) grading.analysis = completed.explanation;
        } else if (source) grading.referenceAnswer = source;
      } else if (grid) {
        // A figure and its instructions stay above the interactive table.
        // The Word renderer must never print the {{id}} placeholders.
        publicContent.stem = keepPrompt ? printedStem : grid.template;
        publicContent.stemTemplate = grid.template;
        if (subject === 'CSC108') publicContent.handoutInlinePython = true;
        if (subject === 'PHL245') publicContent.handoutInlineLogic = true;
        if (choiceStatements) publicContent.handoutChoiceStatements = choiceStatements;
        if (statementOptions) publicContent.handoutStatementOptions = statementOptions;
        if (requireReason) publicContent.handoutRequireReason = true;
        else if (reasonOption) publicContent.handoutReasonOption = reasonOption;
        const fieldOptions =
          !choiceStatements && !q
            ? handoutFieldOptions(subject, rows[originalStart].tableAnchor || anchor, grid.values)
            : undefined;
        if (fieldOptions) publicContent.handoutFieldOptions = fieldOptions;
        publicContent.blanks = grid.values.map((_, i) => ({
          id: String(i + 1),
          answerKind:
            choiceStatements || fieldOptions?.[i]
              ? 'text'
              : converted && subject !== 'CSC108'
                ? 'math_expression'
                : 'code_token',
        }));
        if (grid.values.some(Boolean))
          grading.blanks = grid.values.map((value, i) => ({
            id: String(i + 1),
            acceptedAnswers:
              choiceStatements && !statementOptions
                ? /^(True|真)$/.test(value)
                  ? ['True', '真', 'T']
                  : ['False', '假', 'F']
                : fieldOptions?.[i] && value === 'T 或 F'
                  ? [value, 'T', 'F']
                  : value
                    ? [value]
                    : [],
          }));
      } else if (choices?.length) {
        publicContent.options = choices;
        publicContent.selectionMode =
          inlineChoices?.multiple ||
          (q && !isFill(q) && q.multiple) ||
          (known && keys.length > 1) ||
          label === '多选题'
            ? 'multiple'
            : 'single';
        if (q && !isFill(q) && q.answers?.length) grading.correctOptionIds = q.answers;
        else if (known) grading.correctOptionIds = keys;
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
        const truth = fill.kind === 'true_false';
        const memory = fill.kind === 'memory';
        if (truth) {
          publicContent.handoutChoiceStatements = fill.fields.map(({ statement }, i) =>
            statement?.trim() ? statement : '判断项 ' + (i + 1),
          );
          publicContent.stemTemplate = fill.fields.map(({ id }) => '{{' + id + '}}').join(' ');
        } else if (memory) {
          publicContent.memoryDiagram = fill.memoryDiagram;
          publicContent.handoutMemoryGraph = true;
          // The inline reader keeps Word's own prompt. The standalone practice
          // sheet needs both the prompt and the Python listing in its stem.
          if (fill.starterCode?.trim()) {
            publicContent.starterCode = fill.starterCode;
            publicContent.stem = [stem, '', '~~~python', fill.starterCode, '~~~'].join('\n');
          }
          publicContent.stemTemplate = publicContent.stem;
        } else publicContent.stemTemplate = stem;
        publicContent.blanks = fill.fields.map(({ id }) => ({
          id,
          answerKind: truth || memory ? 'text' : 'math_expression',
        }));
        if (truth || memory ? !incomplete(fill) : fill.fields.some((field) => field.answer))
          grading.blanks = fill.fields.map(({ id, answer }) => ({
            id,
            acceptedAnswers: answer ? [answer] : [],
          }));
      } else if (source) grading.referenceAnswer = source;
      if (analysis)
        grading.analysis =
          type === 'code' && grading.analysis
            ? [analysis, grading.analysis].join('\n\n')
            : analysis;
      const problem: LocalProblem = {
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
      if (mapped && !q) {
        if (answerSize) publicContent.handoutAnswerSize = answerSize;
        else if (!multipart) publicContent.handoutAnswerSize = mappedAnswerSize(problem, subject);
      }
      return multipart
        ? multipartHandoutProblem(
            problem,
            multipart,
            assets.filter((image) => image.role === 'question'),
          )
        : problem;
    },
  );
  if (subject === 'CSC108') handoutPythonContext(problems, rows);
  return { problems, questions };
}

type Result = LocalGradeResult & {
  cells?: { key: string; correct: boolean }[];
  correctOptionIds?: string[];
};
export type HandoutInkGrade = Awaited<
  ReturnType<typeof import('./word-ink-grading').assessWordInk>
>;
export type HandoutPractice = {
  gradeInk?: typeof import('./platform-api-client').gradeNativeAnswer;
  store: HandoutStore;
  grade: (id: string, answer: LocalProblemAnswer) => Promise<Result>;
};

export async function submitHandout(
  handout: HandoutPractice,
  problemId: string,
  answer: LocalProblemAnswer,
  ink?: HandoutInkGrade,
) {
  const grade: Result = ink ?? (await handout.grade(problemId, answer));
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
      ...(ink && { wordInk: true, annotations: ink.annotations }),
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
  problem?: LocalProblem,
): Promise<Result> {
  if (
    !q &&
    problem?.type === 'fill_blank' &&
    answer.kind === 'blanks' &&
    (Array.isArray(problem.publicContent.handoutChoiceStatements) ||
      (Array.isArray(problem.publicContent.handoutFieldOptions) &&
        problem.publicContent.handoutFieldOptions.every(Boolean)))
  ) {
    const result = gradeLocalProblem(problem, answer);
    const count = Array.isArray(problem.publicContent.blanks)
      ? problem.publicContent.blanks.length
      : 0;
    if (result.score === null) return result;
    return {
      ...result,
      feedback:
        (problem.publicContent.handoutRequireReason || problem.publicContent.handoutReasonOption
          ? '判断正确 '
          : '答对 ') +
        Math.round(count * result.score) +
        ' / ' +
        count +
        ' 项',
    };
  }
  // A mapped choice can have an explicit local key without a server
  // question. A letter copied from the printed solution alone is not a key.
  const keys = problem?.grading?.correctOptionIds;
  if (
    !q &&
    problem?.type === 'choice' &&
    answer.kind === 'choice' &&
    Array.isArray(keys) &&
    ((problem.publicContent.selectionMode === 'single' && keys.length === 1) ||
      (problem.publicContent.handoutConverted && keys.length > 0))
  ) {
    if (!answer.selectedOptionIds.length) throw Error('请先作答。');
    return { ...gradeLocalProblem(problem, answer), correctOptionIds: keys };
  }
  // Published student copies omit keys, so check only the public statements here.
  if (!q || (isFill(q) && (q.kind === 'short_answer' || q.kind === 'code' || hasBlankStatement(q))))
    return { status: 'pending', score: null, feedback: '作答已保存', autoGraded: false };
  let drawing: MemorySubmission | undefined;
  if (
    isFill(q) &&
    q.kind === 'memory' &&
    q.memoryDiagram &&
    answer.kind === 'blanks' &&
    answer.drawing
  ) {
    const { free, sketch } = answer.drawing;
    if (free || hasDrawing(sketch)) {
      if (!hasDrawing(sketch) && !Object.values(answer.blanks).some((v) => v.trim()))
        throw Error('请先作答。');
      const diagram = combineSketch(drawingBase(q.memoryDiagram, free), sketch);
      drawing = memorySubmission(diagram, { ...answer.blanks, ...sketch.values });
    }
  }
  const selected =
    isFill(q) && answer.kind === 'blanks'
      ? q.fields.map(({ id }) => answer.blanks[id] ?? '')
      : !isFill(q) && answer.kind === 'choice'
        ? answer.selectedOptionIds
        : [];
  if (!drawing && !selected.some((s) => s.trim())) throw Error('请先作答。');
  if (isFill(q) && selected.some((s) => s.length > 1024)) throw Error('每空最多 1024 个字符。');
  const result = drawing ? await grade(q, [], drawing) : await grade(q, selected);
  const score = result.score / q.points;
  return {
    score,
    status: score === 1 ? 'passed' : score > 0 ? 'partial' : 'failed',
    autoGraded: true,
    feedback:
      result.score + ' / ' + q.points + ' 分' + (result.feedback ? ' · ' + result.feedback : ''),
    ...(isFill(q)
      ? { cells: q.fields.map(({ id }) => ({ key: id, correct: result.answers.includes(id) })) }
      : { correctOptionIds: result.answers }),
  };
}
