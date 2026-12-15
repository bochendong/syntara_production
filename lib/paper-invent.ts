import { z } from 'zod';

const row = z
  .object({
    id: z.number().int().nonnegative(),
    page: z.number().int().positive().optional(),
    text: z.string().max(600),
  })
  .strict();
const rows = z
  .array(row)
  .min(1)
  .max(600)
  .refine(
    (xs) => xs.every((r, i) => r.id === i) && xs.reduce((n, x) => n + x.text.length, 0) <= 48000,
  );
export const inventRequest = z
  .object({
    task: z.literal('invent'),
    illustrate: z.literal(true).optional(),
    printOnly: z.literal(true).optional(),
    integrated: z.literal(true).optional(),
    rows,
    pages: z
      .array(
        z
          .string()
          .max(500000)
          .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/),
      )
      .min(1)
      .max(60)
      .refine((xs) => xs.reduce((n, s) => n + s.length, 0) <= 8000000)
      .optional(),
  })
  .strict();
export type InventRequest = z.infer<typeof inventRequest>;
export function lessonSource(
  input: InventRequest['rows'],
  pages?: string[],
  illustrate?: true,
): InventRequest {
  return inventRequest.parse({
    task: 'invent',
    illustrate,
    rows: input.map(({ text, page }, id) => ({ id, page, text: text.slice(0, 600) })),
    pages,
  });
}
const at = z.number().int().nonnegative();
const note = z.object({ at, text: z.string().trim().min(1).max(120) }).strict();
export const idea = z
  .object({
    at,
    title: z.string().trim().min(1).max(48),
    why: z.string().trim().min(1).max(78),
    design: z.string().trim().min(1).max(1000),
  })
  .strict();
export const invention = z
  .object({
    outline: z.array(note).min(1).max(24),
    checks: z.array(note).max(8),
    ideas: z.array(idea).max(3),
  })
  .strict();
export const integratedInvention = invention.extend({
  ideas: z.array(idea.extend({ presentation: z.enum(['animation', 'interactive']) })).max(6),
});
export type Invention = z.infer<typeof invention> | z.infer<typeof integratedInvention>;
export function checkInvention(input: InventRequest, value: unknown) {
  const p = (input.integrated ? integratedInvention : invention).parse(value);
  if (
    [...p.outline, ...p.checks, ...p.ideas].some((v) => !input.rows[v.at]) ||
    p.outline.some((v, i) => i > 0 && v.at <= p.outline[i - 1].at) ||
    new Set(p.ideas.map((v) => v.at)).size !== p.ideas.length
  )
    throw Error('教学设计引用了无效或重复的段落。');
  return p;
}
