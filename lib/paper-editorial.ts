import { z } from 'zod';

const id = z.number().int().nonnegative();
const row = z.object({ id, role: z.string().max(24), text: z.string().max(600) }).strict();
export const editorialRequest = z
  .object({ task: z.literal('compose'), rows: z.array(row).min(1).max(600) })
  .strict()
  .refine(
    (x) =>
      x.rows.every((r, i) => r.id === i) && x.rows.reduce((n, r) => n + r.text.length, 0) <= 48000,
  );
export type EditorialRequest = z.infer<typeof editorialRequest>;
export function editorialSource(rows: { text: string; role: string }[]): EditorialRequest {
  let hidden = false;
  return editorialRequest.parse({
    task: 'compose',
    rows: rows.map(({ role, text }, id) => {
      if (role === 'answer') hidden = true;
      else if (role !== 'body') hidden = false;
      return hidden ? { id, role: 'private', text: '' } : { id, role, text: text.slice(0, 600) };
    }),
  });
}

const plain = z
  .string()
  .trim()
  .max(96)
  .regex(/^[^$\\<>\n\r]*$/);
const block = z
  .object({
    start: id,
    end: id,
    kind: z.enum([
      'definition',
      'theorem',
      'lemma',
      'corollary',
      'proposition',
      'question',
      'derivation',
      'example',
      'interpretation',
      'solution',
    ]),
    title: plain.min(1),
    lead: z.string().trim().max(240),
    reasons: z
      .array(z.object({ after: id, text: z.string().trim().min(1).max(150) }).strict())
      .max(12),
  })
  .strict();
export const editorialPlan = z
  .object({
    focus: z.string().trim().max(220),
    blocks: z.array(block).max(90),
  })
  .strict();
export type CourseBlock = z.infer<typeof block>;
export type EditorialPlan = z.infer<typeof editorialPlan>;
export function checkEditorial(request: EditorialRequest, raw: unknown) {
  const plan = editorialPlan.parse(raw);
  let last = -1;
  for (const b of plan.blocks) {
    const rows = request.rows.slice(b.start, b.end + 1);
    if (
      b.start <= last ||
      b.end < b.start ||
      b.end - b.start >= 32 ||
      !request.rows[b.end] ||
      rows.some(
        (r) =>
          ['private', 'answer', 'section', 'title', 'boundary', 'code'].includes(r.role) ||
          !r.text.trim(),
      ) ||
      b.reasons.some((r) => r.after < b.start || r.after > b.end) ||
      new Set(b.reasons.map((r) => r.after)).size !== b.reasons.length
    )
      throw Error('讲义分组超出正文范围或相互重叠。');
    last = b.end;
  }
  return plan;
}
