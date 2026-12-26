import { z } from 'zod';

const block = z.string().min(1).max(128);
export const choiceSchema = z
  .object({
    stem: block,
    options: z.array(block).min(2).max(12),
    multiple: z.boolean(),
    points: z.number().int().min(1).max(1000),
    answers: z.array(block).max(12).optional(),
  })
  .strict()
  .refine((q) => {
    const keys = q.answers ?? [];
    return (
      new Set([q.stem, ...q.options]).size === q.options.length + 1 &&
      (q.multiple || keys.length <= 1) &&
      new Set(keys).size === keys.length &&
      keys.every((id) => q.options.includes(id))
    );
  });
export type WordChoice = z.infer<typeof choiceSchema>;
export type ChoiceGrade = { score: number; answers: string[] };
export function gradeChoice(q: WordChoice, selected: string[]): ChoiceGrade | undefined {
  if (
    !q.answers?.length ||
    !selected.length ||
    (!q.multiple && selected.length !== 1) ||
    new Set(selected).size !== selected.length ||
    selected.some((id) => !q.options.includes(id))
  )
    return;
  const correct =
    selected.length === q.answers.length && q.answers.every((id) => selected.includes(id));
  return { score: correct ? q.points : 0, answers: q.answers };
}
