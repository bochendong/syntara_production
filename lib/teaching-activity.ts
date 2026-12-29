import { fillSchema } from './word-question';
import { figure, storedOutput } from './paper-build';
import { choiceSchema } from './word-choice';
import { z } from 'zod';

const text = z.string().max(4000);
const number = z.number().min(-10000).max(10000);
const coefficient = z.number().min(-5).max(5);
const plot = z
  .object({
    kind: z.literal('plot'),
    motion: z
      .object({
        template: z.literal('train.v1'),
        pace: z.enum(['slow', 'normal', 'fast']),
        hold: z.number().int().min(1).max(10),
      })
      .strict()
      .optional(),
    section: z.string().trim().max(16).optional(),
    proof: z
      .string()
      .regex(/^[a-f0-9]{16}$/)
      .optional(),
    prompt: text,
    fn: z.enum(['quadratic', 'linear', 'normal', 'sine']),
    a: coefficient,
    b: coefficient,
    c: coefficient,
    min: number,
    max: number,
    bottom: number,
    top: number,
    point: number,
    h: number,
    step: number.min(0.001),
  })
  .strict();
export const activitySchema = z
  .discriminatedUnion('kind', [
    z
      .object({
        kind: z.literal('steps'),
        prompt: text,
        steps: z.array(text.min(1)).min(1).max(50),
        initial: z.number().int().positive(),
      })
      .strict(),
    z
      .object({
        kind: z.literal('answer'),
        prompt: text,
        answer: z.string().max(16000),
        lines: z.number().int().min(0).max(10),
        access: z.enum(['teacher', 'self']),
      })
      .strict(),
    plot,
    storedOutput
      .extend({
        kind: z.literal('scene'),
        teacherOnly: z.literal(true).optional(),
        title: z.string().min(1).max(48),
        figure: figure.optional(),
      })
      .strict(),
  ])
  .refine((v) => {
    if (v.kind === 'scene') return true;
    if (v.kind === 'steps') return v.initial <= v.steps.length;
    if (v.kind === 'answer')
      return v.answer.trim().length > 0 && (!!v.prompt.trim() || v.lines > 0);
    return (
      (!v.motion ||
        (v.fn === 'quadratic' &&
          v.a === 2 &&
          v.b === 0 &&
          v.c === 0 &&
          v.min === 0 &&
          v.max === 3 &&
          v.bottom === 0 &&
          v.top === 20 &&
          v.point === 2 &&
          v.h === 0 &&
          v.step === 0.01 &&
          !v.proof)) &&
      v.max - v.min >= v.step &&
      v.top - v.bottom >= 0.001 &&
      v.point >= v.min &&
      v.point <= v.max &&
      Math.abs(v.h) <= v.max - v.min &&
      (v.fn !== 'normal' || v.b >= 0.2)
    );
  }, '请检查初始值、步数及坐标范围');
export type TeachingActivity = z.infer<typeof activitySchema>;
export type Graph = z.infer<typeof plot>;
const cellSchema = z
  .object({
    id: z.string().min(1).max(128),
    code: z.string().max(32000),
    output: z.string().max(17000).optional(),
    error: z.boolean().optional(),
    count: z.number().int().positive().optional(),
    size: z.union([z.literal(14), z.literal(16), z.literal(18)]).optional(),
    wrap: z.boolean().optional(),
    lines: z.boolean().optional(),
    collapsed: z.boolean().optional(),
  })
  .strict();
export type WordCell = z.infer<typeof cellSchema>;
export const bookSchema = z
  .object({
    version: z.literal(1),
    cells: z.array(cellSchema).max(100).optional(),
    fills: z.array(fillSchema).max(100).optional(),
    choices: z.array(choiceSchema).max(100).optional(),
    // Private production notes. publicBook deliberately reconstructs only the learner's items.
    report: z
      .object({
        outline: z.array(z.string().max(160)).max(24),
        checks: z.array(z.string().max(160)).max(12),
      })
      .strict()
      .optional(),
    items: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-f0-9]{16}$/),
            count: z.number().int().min(1).max(128),
            activity: activitySchema,
            review: z.string().min(1).max(120).optional(),
          })
          .strict(),
      )
      .max(100),
  })
  .strict()
  .refine((book) => {
    const ids =
      book.choices?.flatMap((q) => [q.stem, ...q.options, ...(q.after ? [q.after] : [])]) ?? [];
    ids.push(
      ...(book.cells ?? []).map((c) => c.id),
      ...(book.fills ?? []).flatMap((q) => [q.stem, q.after]),
    );
    return (
      new Set(ids).size === ids.length &&
      new Set(book.items.map((i) => i.id)).size === book.items.length
    );
  });
export type ActivityBook = z.infer<typeof bookSchema>;
export function readBook(raw?: string): ActivityBook {
  return raw ? bookSchema.parse(JSON.parse(raw)) : { version: 1, items: [] };
}
// The file itself only contains public paragraphs. Keys for teacher-only
// answers never cross the student boundary, even on the directory endpoint.
export function publicBook(book: ActivityBook): ActivityBook {
  return {
    version: 1,
    ...(book.cells?.length ? { cells: book.cells } : {}),
    ...(book.fills?.length
      ? {
          fills: book.fills.map(
            ({ kind, stem, after, answerSize, points, fields, starterCode, memoryDiagram }) => ({
              kind,
              stem,
              after,
              ...(answerSize ? { answerSize } : {}),
              points,
              ...((kind === 'code' || kind === 'memory') && starterCode !== undefined
                ? { starterCode }
                : {}),
              ...(kind === 'memory' && memoryDiagram ? { memoryDiagram } : {}),
              fields: fields.map(({ id, points, statement }) => ({
                id,
                points,
                ...(kind === 'true_false' ? { statement } : {}),
              })),
            }),
          ),
        }
      : {}),
    ...(book.choices?.length
      ? {
          choices: book.choices.map(({ stem, options, after, answerSize, multiple, points }) => ({
            stem,
            options,
            ...(after ? { after } : {}),
            ...(answerSize ? { answerSize } : {}),
            multiple,
            points,
          })),
        }
      : {}),
    items: book.items.filter(
      ({ activity: a, review }) =>
        !review &&
        (a.kind !== 'answer' || a.access === 'self') &&
        !(a.kind === 'scene' && a.teacherOnly),
    ),
  };
}
export function stepIndex(next: number, length: number) {
  return Math.max(0, Math.min(length - 1, next));
}
