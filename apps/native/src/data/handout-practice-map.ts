import { wordAnswerSizes } from '../../../../lib/word-answer-size';
import { z } from 'zod';
import { paragraphKey } from './choice-rows';
import type { openWord } from './handout-template';

const index = z.number().int().nonnegative();
const text = z.string().max(64000);
const entry = z.object({
  start: index,
  end: index,
  label: z.string().min(1).max(100),
  answerSize: z.enum(wordAnswerSizes).optional().catch(undefined),
  options: z.array(index).min(2).max(26).optional(),
  answer: z.tuple([index, index]).optional(),
  code: text.optional(),
  answerText: text.optional(),
  analysis: text.optional(),
  grid: z.object({ template: text, values: z.array(text).min(1).max(150) }).optional(),
});
const practiceMap = z.object({
  version: z.literal(1),
  course: z.enum(['MAT102', 'CSC108', 'MAT135', 'MAT136', 'PHL245']),
  anchors: z.array(z.string().regex(/^[a-f0-9]{8}$/i)).max(25000),
  exercises: z.array(entry).min(1).max(1000),
});
export type PracticeEntry = z.infer<typeof entry>;

// A stale range can hide ordinary lesson text or show an answer under the
// wrong question. Only use a map while its ordered paragraph IDs still match.
export function parsePracticeMap(value: unknown, ids: string[]) {
  const parsed = practiceMap.safeParse(value);
  if (!parsed.success) return;
  const { anchors, exercises } = parsed.data;
  if (
    anchors.length !== ids.length ||
    anchors.some((id, i) => id !== ids[i]) ||
    new Set(anchors).size !== ids.length
  )
    return;
  let after = 0;
  for (const { start, end, options, answer, code, grid } of exercises) {
    if (start < after || end <= start || end > ids.length) return;
    if (answer && (answer[0] < end || answer[1] <= answer[0] || answer[1] > ids.length)) return;
    if (options?.some((n, i) => n <= (options[i - 1] ?? start) || n >= end)) return;
    if ([!!grid, !!options, code !== undefined].filter(Boolean).length > 1) return;
    if (grid && grid.values.some((_, i) => !grid.template.includes('{{' + (i + 1) + '}}'))) return;
    after = answer?.[1] ?? end;
  }
  return parsed.data;
}

export async function readPracticeMap(
  paper: Awaited<ReturnType<typeof openWord>>,
  nodes: Element[],
) {
  // This part contains only non-executable metadata. Do not use its contents
  // to load resources, run code, or send grading requests.
  const part = 'customXml/speedup.xml';
  if (!paper.zip.file(part)) return;
  const xml = await paper.read(part);
  const root = xml.documentElement;
  if (root.namespaceURI !== 'urn:syntara:speedup:practice:v1' || root.localName !== 'practice')
    return;
  const ids = nodes.map((node) => {
    const p =
      node.localName === 'tbl'
        ? node.getElementsByTagNameNS(
            'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
            'p',
          )[0]
        : node;
    return p ? paragraphKey(p) : '';
  });
  try {
    return parsePracticeMap(JSON.parse(root.textContent ?? ''), ids);
  } catch {
    return;
  }
}
