import { z } from 'zod';

// A public index into the exact exported document. Grading, submissions and
// teacher-only WordQuestion fields must never travel in this index.
const offset = z.number().int().nonnegative().max(100000);
export const wordSourceSchema = z.string().uuid();
export const wordIndexSchema = z
  .object({
    version: z.literal(1),
    parts: z
      .array(
        z
          .object({
            type: z.string().min(1).max(50),
            optionIds: z.array(z.string().min(1).max(200)).max(100),
            label: z.string().max(200),
            start: offset,
            stop: offset,
            stem: offset,
            after: offset.optional(),
            options: z.array(offset).max(100),
            figures: z.array(z.string().max(200)).max(100),
          })
          .strict(),
      )
      .min(1)
      .max(501),
  })
  .strict();
export const problemWordSchema = z
  .object({
    index: wordIndexSchema,
    docx: z
      .string()
      .min(4)
      .max(16 * 1024 * 1024)
      .regex(/^UEsD[A-Za-z0-9+/]*={0,2}$/),
  })
  .strict();
export type ProblemWord = z.infer<typeof problemWordSchema>;
export type WordIndex = ProblemWord['index'];
