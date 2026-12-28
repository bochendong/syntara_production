import { z } from 'zod';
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
    kind: z.enum(['fill', 'table', 'short_answer', 'code', 'true_false']),
    starterCode: z.string().max(16000).optional(),
    stem: anchor,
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
    if (q.kind !== 'code' && q.starterCode !== undefined) return false;
    if (q.kind === 'fill' || q.kind === 'table')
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
  return q.kind === 'short_answer' || q.kind === 'code' || q.kind === 'true_false';
}
const fieldLabels = {
  fill: '填空题',
  table: '表格题',
  short_answer: '简答题',
  code: '代码题',
  true_false: '判断题',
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
export function incomplete(q: WordQuestion) {
  if (!isFill(q)) return !q.answers?.length;
  // Written and code solutions are optional references, never exact-match keys.
  if (q.kind === 'short_answer' || q.kind === 'code') return false;
  return (
    !q.fields.length ||
    hasBlankStatement(q) ||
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
// The response contains only IDs for matches, never the private solutions.
export function gradeFill(q: WordFill, values: string[]): ChoiceGrade | undefined {
  if (
    q.kind === 'short_answer' ||
    q.kind === 'code' ||
    incomplete(q) ||
    values.length !== q.fields.length ||
    values.some((v) => v.length > 1024) ||
    !values.some((v) => v.trim())
  )
    return;
  const answers: string[] = [];
  let score = 0;
  q.fields.forEach((f, i) => {
    const actual = values[i].trim();
    if (!actual) return;
    if (
      [f.answer!, ...(f.aliases ?? [])].some((raw) => {
        if (raw.trim() === actual) return true;
        if (f.tolerance === undefined) return false;
        const x = numeric(actual),
          y = numeric(raw);
        return (
          x != null &&
          y != null &&
          Math.abs(x - y) <= f.tolerance + Number.EPSILON * Math.max(Math.abs(x), Math.abs(y))
        );
      })
    ) {
      score += f.points;
      answers.push(f.id);
    }
  });
  return { score, answers };
}
