import { z } from 'zod';
import type { ProblemContentLanguage } from './i18n';

export const memoryPythonTypes: readonly string[] = [
  'int',
  'float',
  'bool',
  'str',
  'list',
  'tuple',
  'dict',
  'set',
  'range',
  'NoneType',
];

const cellSchema = z.union([
  z.string().min(1).max(160),
  z.object({ blankId: z.string().min(1).max(64) }),
]);

// Logical canvas units from the top left, independent of the current Word zoom.
const coordinate = z.number().finite().min(0).max(10_000);
export const memoryPositionSchema = z.object({ x: coordinate, y: coordinate });
export type MemoryPosition = z.infer<typeof memoryPositionSchema>;

// The module is frame zero. Later entries are calls in order, including repeated recursive calls.
export const memoryFramesSchema = z
  .array(z.string().trim().min(1).max(64))
  .min(1)
  .max(20)
  .optional();
export function memoryScopeError({
  frames,
  variables,
}: {
  frames?: string[];
  variables: { name: string; frame?: number }[];
}): string | undefined {
  const names = new Set<string>();
  for (const { name, frame = 0 } of variables) {
    if (!Number.isInteger(frame) || frame < 0 || frame >= (frames?.length ?? 1))
      return '请为每个变量选择有效的栈帧。';
    const key = frame + ':' + name.trim();
    if (!name.trim() || names.has(key)) return '请填写变量名，同一个栈帧中的变量名不能重复。';
    names.add(key);
  }
}

export const problemMemoryDiagramSchema = z
  .object({
    frames: memoryFramesSchema,
    variables: z
      .array(
        z.object({
          name: z.string().min(1).max(64),
          frame: z.number().int().nonnegative().optional(),
          reference: cellSchema,
          position: memoryPositionSchema.optional(),
        }),
      )
      .max(24),
    objects: z
      .array(
        z.object({
          id: cellSchema,
          pythonType: cellSchema,
          value: z.union([cellSchema, z.array(cellSchema).max(24)]),
          position: memoryPositionSchema.optional(),
        }),
      )
      .min(1)
      .max(32),
    listCount: cellSchema.optional(),
  })
  .superRefine((diagram, ctx) => {
    const message = memoryScopeError(diagram);
    if (message) ctx.addIssue({ code: 'custom', path: ['variables'], message });
  });

export type ProblemMemoryDiagram = z.infer<typeof problemMemoryDiagramSchema>;
export type MemoryDiagramCell = z.infer<typeof cellSchema>;

const diagramPrompt = z
  .object({
    stem: z.string().min(1).max(16000).optional(),
    stemTemplate: z.string().min(1).max(12000).optional(),
  })
  .strict();
const presentationId = z.string().trim().min(1).max(200);
export const problemMemoryDiagramViewSchema = diagramPrompt.extend({
  removeImages: z.array(presentationId).max(8).optional(),
  removeSections: z.array(presentationId).max(10).optional(),
  translations: z
    .object({
      'zh-CN': diagramPrompt.optional(),
      'en-US': diagramPrompt.optional(),
    })
    .strict()
    .optional(),
});

export function memoryDiagramBlankIds(diagram: ProblemMemoryDiagram): string[] {
  const cells = [
    ...diagram.variables.map(({ reference }) => reference),
    ...diagram.objects.flatMap(({ id, pythonType, value }) => [
      id,
      pythonType,
      ...(Array.isArray(value) ? value : [value]),
    ]),
    diagram.listCount,
  ];
  return cells.flatMap((cell) => (cell && typeof cell !== 'string' ? [cell.blankId] : []));
}

/** Keep the ordinary answer controls available when older or malformed data has no usable diagram. */
export function readProblemMemoryDiagram(content: Record<string, unknown>) {
  if (!content.memoryDiagram) return null;
  const parsed = problemMemoryDiagramSchema.safeParse(content.memoryDiagram);
  if (!parsed.success) return null;
  const blanks = memoryDiagramBlankIds(parsed.data);
  if (!blanks.length) return { diagram: parsed.data, editable: false };
  if (content.type !== 'fill_blank' || !Array.isArray(content.blanks)) return null;
  const ids = new Set(content.blanks.map((blank) => blank?.id));
  if (
    blanks.length !== content.blanks.length ||
    new Set(blanks).size !== blanks.length ||
    !blanks.every((id) => ids.has(id))
  )
    return null;
  return { diagram: parsed.data, editable: true };
}

/** The old image and prompt stay in the bank for clients without the interactive diagram. */
export function memoryDiagramQuestionView(
  content: Record<string, unknown>,
  locale: ProblemContentLanguage,
) {
  if (!content.memoryDiagramView || !readProblemMemoryDiagram(content)) return { content };
  const parsed = problemMemoryDiagramViewSchema.safeParse(content.memoryDiagramView);
  if (!parsed.success) return { content };
  const { removeImages, removeSections, translations, ...defaultPrompt } = parsed.data;
  const prompt = { ...defaultPrompt, ...translations?.[locale] };
  const shown: Record<string, unknown> = { ...content, ...prompt };
  if (shown.blankLayout === 'figure') delete shown.blankLayout;
  const assets = shown.assets as { images?: Array<{ id: string }> } | undefined;
  if (removeImages?.length && Array.isArray(assets?.images)) {
    shown.assets = {
      ...assets,
      images: assets.images.filter(({ id }) => !removeImages.includes(id)),
    };
  }
  if (removeSections?.length && Array.isArray(shown.statementSections)) {
    shown.statementSections = shown.statementSections.filter(
      ({ id }) => !removeSections.includes(id),
    );
  }
  return {
    content: shown,
    prompt: shown.type === 'fill_blank' ? prompt.stemTemplate : prompt.stem,
  };
}
