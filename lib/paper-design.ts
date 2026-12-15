import { z } from 'zod';

// The model chooses teaching moments, never markup, code, answers or access rules.
const action = z.enum(['steps', 'answer', 'secant', 'motion']);
const row = z
  .object({
    id: z.number().int().nonnegative(),
    page: z.number().int().positive().optional(),
    role: z.string().max(30),
    text: z.string().max(600),
    options: z.array(action).max(4),
  })
  .strict();
export const designRequest = z
  .object({
    task: z.literal('design'),
    rows: z.array(row).min(1).max(600),
  })
  .strict()
  .refine(
    ({ rows }) =>
      rows.every((r, i) => r.id === i) && rows.reduce((s, r) => s + r.text.length, 0) <= 48000,
  );
export type DesignRequest = z.infer<typeof designRequest>;
const note = z
  .object({ at: z.number().int().nonnegative(), text: z.string().trim().min(1).max(120) })
  .strict();
export const designPlan = z
  .object({
    outline: z.array(note).min(1).max(24),
    decisions: z
      .array(
        z
          .object({
            at: z.number().int().nonnegative(),
            kind: action,
            why: z.string().trim().min(1).max(68),
            lines: z.number().int().min(0).max(10),
            pace: z.enum(['normal', 'slow', 'fast']),
            hold: z.number().int().min(0).max(10),
          })
          .strict(),
      )
      .max(60),
    checks: z.array(note).max(12),
  })
  .strict();
export type DesignPlan = z.infer<typeof designPlan>;
export function checkDesign(input: DesignRequest, raw: unknown) {
  const plan = designPlan.parse(raw);
  const seen = new Set<number>();
  let motion = 0,
    plots = 0;
  if (
    plan.outline.some(({ at }, i) => !input.rows[at] || (i > 0 && at <= plan.outline[i - 1].at)) ||
    plan.checks.some(({ at }) => !input.rows[at])
  )
    throw Error('讲义大纲引用了无效段落。');
  for (const d of plan.decisions) {
    if (
      !input.rows[d.at]?.options.includes(d.kind) ||
      seen.has(d.at) ||
      (d.kind === 'motion' && ++motion > 1) ||
      (d.kind === 'secant' && ++plots > 3)
    )
      throw Error('互动建议超出原稿可用范围。');
    seen.add(d.at);
  }
  return plan;
}

// Match a complete, isolated function, never the prefix of a different
// expression such as 2x^2 + 1/x. Only the source determines the coefficients.
export function squareCoefficient(text: string) {
  const matches = [...text.replace(/\s/g, '').matchAll(/\$f\(x\)=(-?\d*)x\^(?:2|\{2\})\$/g)];
  if (matches.length !== 1) return;
  const n = matches[0][1];
  const k = n === '-' ? -1 : n === '' ? 1 : Number(n);
  return k && Math.abs(k) <= 5 ? k : undefined;
}
export function illustrationOptions(text: string): Array<'motion' | 'secant'> {
  if (squareCoefficient(text)) return ['secant'];
  if (
    /velocity|瞬时速度|瞬时速率/i.test(text) &&
    /position|displacement|derivative|运动|位移|位置|导数/i.test(text)
  )
    return ['motion'];
  return [];
}
