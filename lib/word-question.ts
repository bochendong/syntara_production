import { z } from 'zod';
import { wordAnswerSizes } from './word-answer-size';
import {
  gradeMemory,
  memorySubmission,
  memorySubmissionSchema,
  type MemorySubmission,
} from './problem-bank/memory-grading';
import {
  type MemoryDiagramCell,
  problemMemoryDiagramSchema,
  readProblemMemoryDiagram,
} from './problem-bank/memory-diagram';
import type { ChoiceGrade, WordChoice } from './word-choice';

const anchor = z.string().min(1).max(128);
const field = z
  .object({
    id: z.string().regex(/^[1-9]\d{0,2}$/),
    points: z.number().int().min(1).max(1000),
    statement: z.string().max(1024).optional(),
    answer: z.string().max(16000).optional(),
    aliases: z.array(z.string().max(1024)).max(12).optional(),
    tolerance: z.number().finite().nonnegative().optional(),
  })
  .strict();
export const fillSchema = z
  .object({
    kind: z.enum(['fill', 'table', 'short_answer', 'code', 'true_false', 'memory']),
    starterCode: z.string().max(16000).optional(),
    memoryDiagram: problemMemoryDiagramSchema.optional(),
    stem: anchor,
    answerSize: z.enum(wordAnswerSizes).optional(),
    after: anchor,
    fields: z.array(field).max(100),
    points: z.number().int().nonnegative(),
  })
  .strict()
  .refine(
    (q) =>
      q.stem !== q.after &&
      new Set(q.fields.map((f) => f.id)).size === q.fields.length &&
      q.points === q.fields.reduce((sum, f) => sum + f.points, 0),
  )
  .refine((q) => {
    if (q.kind === 'memory') {
      // Word has no fallback blank controls, so only editable diagrams can be saved.
      if (
        !readProblemMemoryDiagram({
          type: 'fill_blank',
          memoryDiagram: q.memoryDiagram,
          blanks: q.fields,
        })?.editable
      )
        return false;
    } else if (q.memoryDiagram !== undefined || (q.kind !== 'code' && q.starterCode !== undefined))
      return false;
    if (q.kind === 'fill' || q.kind === 'table' || q.kind === 'memory')
      return q.fields.every((f) => f.statement === undefined && (f.answer?.length ?? 0) <= 1024);
    if (q.fields.some((f) => f.aliases !== undefined || f.tolerance !== undefined)) return false;
    if (q.kind === 'true_false')
      return (
        q.fields.length > 0 &&
        q.fields.every(
          (f) =>
            f.statement !== undefined &&
            (f.answer === undefined || f.answer === 'True' || f.answer === 'False'),
        )
      );
    return q.fields.length === 1 && q.fields[0].id === '1' && q.fields[0].statement === undefined;
  });
export type WordField = z.infer<typeof field>;
export type WordFill = z.infer<typeof fillSchema>;
export type WordQuestion = WordChoice | WordFill;
export function isFill(q: WordQuestion): q is WordFill {
  return 'fields' in q;
}
// These controls follow their Word prompt and have no inline blank markers.
export function isAuthored(q: WordFill): boolean {
  return (
    q.kind === 'short_answer' || q.kind === 'code' || q.kind === 'true_false' || q.kind === 'memory'
  );
}
const fieldLabels = {
  fill: '填空题',
  table: '表格题',
  short_answer: '简答题',
  code: '代码题',
  true_false: '判断题',
  memory: '内存模型题',
};
export function questionType(q: WordQuestion) {
  return isFill(q) ? fieldLabels[q.kind] : '选择题';
}
export function optionsOf(q: WordQuestion) {
  return isFill(q) ? [] : q.options;
}
export function fieldMark(id: string) {
  return '〔空' + id + '〕';
}
export const fieldPattern = /〔空([1-9]\d{0,2})〕/g;
export function withFields(q: WordFill, fields: WordField[]): WordFill {
  return { ...q, fields, points: fields.reduce((sum, f) => sum + f.points, 0) };
}
export const blankStatementMessage = '请先补全空白判断项。';
export function hasBlankStatement(q: WordFill) {
  return q.kind === 'true_false' && q.fields.some((f) => !f.statement?.trim());
}

// Check the combined diagram and answer key at publication, so partially edited drafts can save.
export function memoryReferenceError(q: WordFill): string | undefined {
  if (q.kind !== 'memory') return;
  if (!q.memoryDiagram) return '请补全内存图。';
  const { objects, variables } = q.memoryDiagram;
  const answers = new Map(q.fields.map(({ id, answer }) => [id, answer]));
  const text = (cell: MemoryDiagramCell) =>
    (typeof cell === 'string' ? cell : (answers.get(cell.blankId) ?? '')).trim();
  const ids = new Set<string>();
  for (const { id } of objects) {
    const key = text(id).toLowerCase();
    if (!key) return '请填写每个对象的 ID。';
    if (ids.has(key)) return '对象 ID 不能重复。';
    ids.add(key);
  }
  const references = variables.map(({ reference }) => reference);
  for (const { value } of objects) {
    if (Array.isArray(value)) references.push(...value);
  }
  for (const reference of references) {
    const target = text(reference);
    if (!target) return '请补全对象引用。';
    if (!ids.has(target.toLowerCase())) return '找不到对象 ' + target + '，请检查引用。';
  }
}

export function incomplete(q: WordQuestion) {
  if (!isFill(q)) return !q.answers?.length;
  // Written and code solutions are optional references, never exact-match keys.
  if (q.kind === 'short_answer' || q.kind === 'code') return false;
  return (
    !q.fields.length ||
    hasBlankStatement(q) ||
    !!memoryReferenceError(q) ||
    q.fields.some(
      (f) => !f.answer?.trim() || (f.tolerance != null && numeric(f.answer) === undefined),
    )
  );
}
function numeric(s: string) {
  const value = s.trim().normalize('NFKC').replace(/^−/, '-');
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(Number(value)))
    return Number(value);
}
export type WordGrade = ChoiceGrade & { feedback?: string };
function matchesField(f: WordField, value: string) {
  const actual = value.trim();
  if (!actual) return false;
  return [f.answer!, ...(f.aliases ?? [])].some((raw) => {
    if (raw.trim() === actual) return true;
    if (f.tolerance === undefined) return false;
    const x = numeric(actual),
      y = numeric(raw);
    return (
      x != null &&
      y != null &&
      Math.abs(x - y) <= f.tolerance + Number.EPSILON * Math.max(Math.abs(x), Math.abs(y))
    );
  });
}

// The response contains only IDs for matches, never the private solutions.
export function gradeFill(
  q: WordFill,
  values: string[],
  drawing?: MemorySubmission,
): WordGrade | undefined {
  if (q.kind === 'short_answer' || q.kind === 'code' || incomplete(q)) return;
  if (drawing !== undefined) {
    if (q.kind !== 'memory' || values.length) return;
    const parsed = memorySubmissionSchema.safeParse(drawing);
    if (!parsed.success) return;
    const fields = new Map(q.fields.map((f) => [f.id, f]));
    return gradeMemory(q, parsed.data, (id, value) => matchesField(fields.get(id)!, value));
  }
  if (
    values.length !== q.fields.length ||
    values.some((v) => v.length > 1024) ||
    !values.some((v) => v.trim())
  )
    return;
  // An editable object ID can be renamed consistently in the template too.
  // Retain ordinary weighted blank grading for incomplete diagrams.
  if (q.kind === 'memory' && q.memoryDiagram?.objects.some((o) => typeof o.id !== 'string')) {
    const fields = new Map(q.fields.map((f) => [f.id, f]));
    const submitted = memorySubmission(
      q.memoryDiagram,
      Object.fromEntries(q.fields.map((f, i) => [f.id, values[i]])),
    );
    const graph = gradeMemory(q, submitted, (id, value) => matchesField(fields.get(id)!, value));
    if (graph.score === q.points) return { score: graph.score, answers: graph.answers };
  }
  const answers: string[] = [];
  let score = 0;
  q.fields.forEach((f, i) => {
    if (matchesField(f, values[i])) {
      score += f.points;
      answers.push(f.id);
    }
  });
  return { score, answers };
}
