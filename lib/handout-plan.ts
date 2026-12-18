import { z } from 'zod';

const content = z
  .string()
  .max(8000)
  .refine((s) => Array.from(s).every((c) => c.charCodeAt(0) >= 32 || '\t\n\r'.includes(c)));
const source = z
  .object({
    id: z.number().int().nonnegative(),
    text: content,
    kind: z.enum([
      'title',
      'section',
      'definition',
      'label',
      'question',
      'answer',
      'code',
      'body',
      'boundary',
    ]),
    locked: z.boolean(),
  })
  .strict();

export const handoutBatch = z
  .object({
    context: z.string().max(900),
    pages: z
      .array(
        z
          .string()
          .max(500000)
          .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/),
      )
      .min(1)
      .max(10)
      .optional(),
    blocks: z.array(source).min(1).max(26),
  })
  .strict()
  .refine(
    ({ blocks, pages }) =>
      (!pages ||
        (pages.length === blocks.length &&
          pages.reduce((n, s) => n + s.length, 0) <= 3200000 &&
          blocks.every((b, i) => b.id === blocks[0].id + i && b.id <= 200 && b.id >= 1))) &&
      blocks.reduce((sum, b) => sum + b.text.length, 0) <= 9000 &&
      blocks.every((b, i) => !i || b.id > blocks[i - 1].id),
  );
export type SourceBlock = z.infer<typeof source>;
export type HandoutBatch = z.infer<typeof handoutBatch>;

// The model can annotate a source paragraph, never issue a delete or a move.
// Blank fields preserve the source. An answer grid is always additive.
export const handoutResponse = z
  .object({
    edits: z.array(
      z
        .object({
          id: z.number().int(),
          kind: z.enum([
            'keep',
            'title',
            'section',
            'definition',
            'label',
            'question',
            'answer',
            'body',
            'formula',
            'code',
          ]),
          heading: z.string(),
          text: z.string(),
          newPage: z.boolean(),
          lines: z.number().int(),
          grid: z.array(z.array(z.string())),
        })
        .strict(),
    ),
  })
  .strict();
export type HandoutEdit = z.infer<typeof handoutResponse>['edits'][number];

export function checkHandoutEdits(batch: HandoutBatch, value: unknown) {
  const { edits } = handoutResponse.parse(value);
  const seen = new Set<number>();
  for (const edit of edits) {
    const original = batch.blocks.find((b) => b.id === edit.id);
    // Discard an unsuitable optional heading without losing a whole chapter.
    if (edit.heading.length > 55 || /[\n\r$]/.test(edit.heading)) edit.heading = '';
    const cols = edit.grid[0]?.length ?? 0;
    if (
      !original ||
      seen.has(edit.id) ||
      edit.lines < 0 ||
      edit.lines > 12 ||
      !content.safeParse(edit.heading + edit.text).success ||
      edit.text.length > original.text.length * 3 + 200 ||
      edit.grid.length > 10 ||
      (edit.grid.length && (cols < 2 || cols > 8 || edit.grid.length < 2)) ||
      edit.grid.some(
        (row) =>
          row.length !== cols ||
          row.some((cell) => cell.length > 70 || !content.safeParse(cell).success),
      )
    ) {
      throw new Error('AI 返回的讲义结构不完整，请重试。');
    }
    seen.add(edit.id);
    if (original.locked) {
      edit.text = '';
      edit.kind = 'keep';
    }
  }
  return edits;
}

// Reject common changes to the mathematical claim even when KaTeX can
// typeset the new expression. A failed check keeps the whole original block.
const operators: Record<string, string> = {
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  lt: '<',
  gt: '>',
  ne: '≠',
  neq: '≠',
  in: '∈',
  notin: '∉',
  subseteq: '⊆',
  supseteq: '⊇',
  subset: '⊂',
  supset: '⊃',
  cup: '∪',
  cap: '∩',
  neg: '¬',
  lnot: '¬',
  land: '∧',
  wedge: '∧',
  lor: '∨',
  vee: '∨',
  setminus: '∖',
  times: '×',
};
function facts(text: string) {
  const normalized = text
    .normalize('NFKC')
    .replace(/\bzero\b/gi, '0')
    .replace(/(\s)\\(?=\s)/g, '$1∖')
    .replace(/\\([a-z]+)\b/g, (match, name: string) =>
      Object.hasOwn(operators, name) ? operators[name] : match,
    )
    .replace(/<=/g, '≤')
    .replace(/>=/g, '≥')
    .replace(/!=/g, '≠')
    .replace(/−/g, '-');
  return normalized.match(/\d+|[≤≥<>≠=∈∉⊆⊇⊂⊃∪∩¬∧∨∖×]|[+-](?=\s*\d)/g)?.join(' ') ?? '';
}

export function preservesHandoutFacts(original: string, replacement: string) {
  return replacement.length >= original.length * 0.42 && facts(original) === facts(replacement);
}

// Prefer a topic or exercise boundary near the end. Supply neighbouring
// context for continued examples without letting a batch edit its neighbours.
export function handoutBatches(rows: SourceBlock[]) {
  const batches: HandoutBatch[] = [];
  let start = 0;
  while (start < rows.length) {
    let end = start,
      chars = 0,
      split = start;
    while (end < rows.length && end - start < 26 && chars + rows[end].text.length <= 9000) {
      if (
        end - start >= 13 &&
        ['title', 'section', 'question', 'definition'].includes(rows[end].kind)
      )
        split = end;
      chars += rows[end].text.length;
      end++;
    }
    if (end === start) throw new Error('单段内容过长，请拆分后再整理。');
    if (
      end < rows.length &&
      split > start &&
      !['title', 'section', 'question', 'definition'].includes(rows[end].kind)
    )
      end = split;
    const context = JSON.stringify({
      previous: rows.slice(Math.max(0, start - 2), start).map((r) => r.text.slice(-165)),
      next: rows[end]?.text.slice(0, 180),
    }).slice(0, 900);
    batches.push(handoutBatch.parse({ context, blocks: rows.slice(start, end) }));
    start = end;
  }
  return batches;
}

// A visual batch is a contiguous run of PDF slides. All source pages must
// be accounted for exactly once, including incremental reveals.
export const slidePlan = z
  .object({
    sections: z.array(
      z
        .object({
          start: z.number().int(),
          end: z.number().int(),
          title: z.string(),
          items: z.array(
            z
              .object({
                kind: z.enum([
                  'body',
                  'definition',
                  'label',
                  'question',
                  'answer',
                  'formula',
                  'code',
                  'figure',
                ]),
                text: z.string(),
                page: z.number().int(),
                box: z.array(z.number().int()),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
  })
  .strict();

export type SlideSection = z.infer<typeof slidePlan>['sections'][number];
export function checkSlidePlan(batch: HandoutBatch, value: unknown) {
  if (!batch.pages) throw Error('缺少幻灯片图像。');
  return checkSlideRange(batch.blocks[0].id, batch.blocks.at(-1)!.id, value);
}

export function checkSlideRange(first: number, last: number, value: unknown) {
  const parsed = slidePlan.parse(value);
  let next = first;
  const invalid = () => {
    throw Error('幻灯片内容不完整，未生成副本。请重试。');
  };
  if (!parsed.sections.length) invalid();
  for (const { start, end, title, items } of parsed.sections) {
    if (
      start !== next ||
      end < start ||
      !title.trim() ||
      title.length > 120 ||
      /[\r\n$]/.test(title) ||
      !content.safeParse(title).success ||
      items.length > 60
    )
      invalid();
    for (const item of items) {
      const { text, page, box, kind } = item;
      if (page < start || page > end || !content.safeParse(text).success || text.length > 2500)
        invalid();
      if (kind === 'figure') {
        if (
          box.length !== 4 ||
          box.some((n) => n < 0 || n > 1000) ||
          box[2] <= box[0] ||
          box[3] <= box[1]
        )
          invalid();
      } else if (
        !text.trim() ||
        box.length ||
        (kind !== 'code' && text.split('$').length % 2 !== 1)
      )
        invalid();
    }
    next = end + 1;
  }
  if (next !== last + 1) invalid();
  return parsed;
}

// A cumulative reveal may include a solved second plot beside the actual
// exercise. Re-extract the earlier question frame by itself in that case.
export function questionFrame(section: SlideSection) {
  const figures = section.items.filter((item) => item.kind === 'figure');
  if (figures.length !== 1) return;
  const figure = figures[0];
  const answer = section.items.find((item) => item.kind === 'answer');
  if (!answer || figure.page < answer.page) return;
  const prompt = section.items.find(
    (item) => ['body', 'question'].includes(item.kind) && item.page < answer.page,
  );
  if (!prompt) return;
  return { page: prompt.page, figure };
}
export function questionFigure(sections: SlideSection[]) {
  const items = sections.flatMap((section) => section.items);
  const figures = items.filter((item) => item.kind === 'figure');
  if (figures.length !== 1 || items.some((item) => item.kind === 'answer'))
    throw Error('题图和解答无法自动分开，请核对原始课件。');
  return figures[0];
}
