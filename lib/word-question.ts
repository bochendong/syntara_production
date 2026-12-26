import { z } from 'zod';
import type { ChoiceGrade, WordChoice } from './word-choice';

const anchor = z.string().min(1).max(128);
const field = z
  .object({
    id: z.string().regex(/^[1-9]\d{0,2}$/),
    points: z.number().int().min(1).max(1000),
    answer: z.string().max(1024).optional(),
    aliases: z.array(z.string().max(1024)).max(12).optional(),
    tolerance: z.number().finite().nonnegative().optional(),
  })
  .strict();
export const fillSchema = z
  .object({
    kind: z.enum(['fill', 'table']),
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
  );
export type WordField = z.infer<typeof field>;
export type WordFill = z.infer<typeof fillSchema>;
export type WordQuestion = WordChoice | WordFill;
export function isFill(q: WordQuestion): q is WordFill {
  return 'fields' in q;
}
export function questionType(q: WordQuestion) {
  return isFill(q) ? (q.kind === 'table' ? '表格题' : '填空题') : '选择题';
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
export function incomplete(q: WordQuestion) {
  return isFill(q)
    ? !q.fields.length ||
        q.fields.some(
          (f) => !f.answer?.trim() || (f.tolerance != null && numeric(f.answer) === undefined),
        )
    : !q.answers?.length;
}
function numeric(s: string) {
  const value = s.trim().normalize('NFKC').replace(/^−/, '-');
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(Number(value)))
    return Number(value);
}
// The response contains only IDs for matches, never the private solutions.
export function gradeFill(q: WordFill, values: string[]): ChoiceGrade | undefined {
  if (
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
