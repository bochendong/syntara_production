import { z } from 'zod';
import { idea, type InventRequest, type Invention } from './paper-invent';

export const figure = z
  .string()
  .max(60000)
  .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/);
export const sceneOutput = z
  .object({
    prompt: z.string().trim().min(1).max(120),
    height: z.number().int().min(160).max(620),
    program: z.string().min(1).max(14000),
    print: z.string().trim().min(1).max(120),
  })
  .strict();
const playback = z
  .object({ seconds: z.number().min(6).max(28), poster: z.number().min(0).max(1) })
  .strict();
export const animationOutput = sceneOutput.extend({ playback });
export const storedOutput = sceneOutput.extend({ playback: playback.optional() });
export type Program = z.infer<typeof storedOutput>;
export const makeRequest = z
  .object({
    task: z.literal('make'),
    illustrate: z.literal(true).optional(),
    printOnly: z.literal(true).optional(),
    idea,
    rows: z
      .array(z.object({ id: z.number().int().nonnegative(), text: z.string().max(600) }).strict())
      .min(1)
      .max(600),
    figure: figure.optional(),
    repair: z
      .object({ previous: storedOutput, issue: z.string().max(500) })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (r) =>
      r.rows.some((row) => row.id === r.idea.at) &&
      r.rows.reduce((n, x) => n + x.text.length, 0) <= 48000,
  );
export type MakeRequest = z.infer<typeof makeRequest>;
export type Scene = Program & { kind: 'scene'; title: string; figure?: string; teacherOnly?: true };
export async function buildScenes(
  input: InventRequest,
  plan: Invention,
  request: (r: MakeRequest) => Promise<unknown>,
  progress: (s: string) => void,
  figures = new Map<number, string>(),
  signal?: AbortSignal,
) {
  const result: Array<{ idea: MakeRequest['idea']; scene?: Scene; error?: string }> = [];
  const rows = input.rows.map(({ id, text }) => ({ id, text }));
  for (const proposal of plan.ideas) {
    const { at, title, why, design } = proposal;
    const idea = { at, title, why, design };
    const animate = input.printOnly
      ? false
      : 'presentation' in proposal
        ? proposal.presentation === 'animation'
        : input.illustrate;
    signal?.throwIfAborted();
    const source = figures.get(idea.at);
    const base: MakeRequest = {
      task: 'make',
      printOnly: input.printOnly,
      illustrate: animate || undefined,
      idea,
      rows,
      figure: source,
    };
    const schema = animate ? animationOutput : sceneOutput;
    try {
      progress('AI 正在制作「' + idea.title + '」…');
      let spec = schema.parse(await request(base));
      signal?.throwIfAborted();
      const { verifyScene, verifyPrint } = await import('./paper-runtime');
      try {
        (input.printOnly ? verifyPrint : verifyScene)(spec, !!source);
      } catch (e) {
        const issue = String(e).slice(0, 500);
        progress('AI 正在修正「' + idea.title + '」 · ' + issue);
        spec = schema.parse(await request({ ...base, repair: { previous: spec, issue } }));
        signal?.throwIfAborted();
        (input.printOnly ? verifyPrint : verifyScene)(spec, !!source);
      }
      result.push({ idea, scene: { ...spec, kind: 'scene', title: idea.title, figure: source } });
    } catch (e) {
      signal?.throwIfAborted();
      result.push({ idea, error: String(e).slice(0, 90) });
      progress('未通过预检 · ' + idea.title + ' ' + String(e).slice(0, 150));
    }
  }
  return result;
}
