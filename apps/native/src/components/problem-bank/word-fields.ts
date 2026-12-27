import type {
  NotebookProblemImageAsset,
  NotebookProblemPublicFillBlank,
  NotebookProblemPublicTable,
} from '../../../../../lib/problem-bank/schema';
import {
  tableAnswerKeys,
  tableSetupNeedsDisplay,
} from '../../../../../lib/problem-bank/table-problem';

type Answers = Record<string, string>;

export type WordFields = {
  kind: 'blanks' | 'table';
  prompt: string;
  table: NotebookProblemPublicTable;
  inline?: {
    question: string;
    template: string;
    blanks: NotebookProblemPublicFillBlank['blanks'];
    figure: boolean;
    figures: ReturnType<typeof blankFigures>;
    promptImages: NotebookProblemImageAsset[];
  };
  toCells(values?: Answers): Answers;
  fromCells(cells: Answers): Answers;
};

// Project both directions onto declared answer keys only. Blank IDs are arbitrary strings,
// including IDs which would collide with an inherited property or a table cell key.
function project(values: Answers, source: string[], target: string[]) {
  return Object.fromEntries(
    source.flatMap((key, index) =>
      Object.hasOwn(values, key) && typeof values[key] === 'string'
        ? [[target[index], values[key]]]
        : [],
    ),
  );
}

function fields(
  table: NotebookProblemPublicTable,
  prompt: string,
  blankIds?: string[],
): WordFields {
  const keys = tableAnswerKeys(table);
  const answerIds = blankIds ?? keys;
  return {
    kind: blankIds ? 'blanks' : 'table',
    prompt,
    table,
    toCells: (values = {}) => project(values, answerIds, keys),
    fromCells: (cells) => project(cells, keys, answerIds),
  };
}

function uniqueIds(items: { id: string }[]) {
  return (
    Array.isArray(items) &&
    items.length > 0 &&
    items.every((item) => typeof item?.id === 'string' && item.id.trim()) &&
    new Set(items.map(({ id }) => id)).size === items.length
  );
}

// An imported question may omit coordinates. Only move a figure out of
// the Word prompt when it has a valid field and an embedded image source.
function blankFigures(content: NotebookProblemPublicFillBlank) {
  if (content.blankLayout !== 'figure') return [];
  return (content.assets?.images ?? []).flatMap((image) => {
    if (
      image.role === 'explanation' ||
      typeof image.src !== 'string' ||
      image.src.length > 8_000_000 ||
      !/^data:image\/(?:png|webp|jpeg|gif|svg\+xml)(?:;charset=[\w-]+)?(?:;base64)?,/i.test(
        image.src,
      )
    )
      return [];
    const positions = content.blanks.flatMap(({ figurePosition }, index) => {
      if (!figurePosition || figurePosition.imageId !== image.id) return [];
      const { centerX, centerY, width } = figurePosition;
      return [centerX, centerY, width].every(Number.isFinite) &&
        width > 0 &&
        centerX >= width / 2 &&
        centerX <= 1 - width / 2 &&
        centerY > 0 &&
        centerY < 1
        ? [{ index, centerX, centerY, width }]
        : [];
    });
    return positions.length ? [{ image, positions }] : [];
  });
}

function blankFields(content: NotebookProblemPublicFillBlank, zh: boolean) {
  const { blanks, stemTemplate } = content;
  if (typeof stemTemplate !== 'string' || !stemTemplate.trim() || !uniqueIds(blanks)) return;
  const ids = blanks.map(({ id }) => id);
  // Use the full template, including code fences. Double braces elsewhere may be
  // literal code or nested LaTeX groups and must survive untouched.
  let first = -1;
  const prompt = stemTemplate.replace(
    /\{\{\s*([^{}]+?)\s*\}\}/g,
    (match, raw: string, offset: number) => {
      const index = ids.indexOf(raw.trim());
      if (index >= 0 && first < 0) first = offset;
      return index < 0 ? match : `[${index + 1}] ____`;
    },
  );
  const code = blanks.every((blank) => blank.answerKind === 'code_token');
  const table: NotebookProblemPublicTable = {
    type: 'table',
    stem: prompt,
    assets: content.assets,
    columns: [
      { id: 'label', header: zh ? '空位' : 'Blank', role: 'given', cellKind: 'text' },
      {
        id: 'answer',
        header: zh ? '作答' : 'Your answer',
        role: 'answer',
        cellKind: code ? 'code' : 'text',
      },
    ],
    rows: blanks.map(({ placeholder }, index) => ({
      id: String(index + 1),
      cells: {
        label:
          typeof placeholder === 'string' && placeholder.trim()
            ? placeholder
            : zh
              ? `第 ${index + 1} 空`
              : `Blank ${index + 1}`,
      },
    })),
  };
  // Keep instructions above the response. Move the sentence with the first
  // blank and all following content together, including complete code fences.
  const before = first < 0 ? stemTemplate : stemTemplate.slice(0, first);
  let boundary =
    first < 0
      ? before.length
      : /^\s*(?:`{3,}|~{3,})|\|.*\|/m.test(before)
        ? 0
        : (Array.from(before.matchAll(/[。！？]|[.!?](?=\s)|\n/g)).at(-1)?.index ?? -1) + 1;
  // A numbered item's period is not a sentence break. Keep the label
  // with its field, but leave any complete introductory sentences locked.
  const lineStart = before.lastIndexOf('\n') + 1;
  if (first >= 0 && /^[ \t]*(?:\d+|[a-z])\.$/i.test(before.slice(lineStart, boundary)))
    boundary = lineStart;
  const figures = blankFigures(content);
  const inline = {
    question: stemTemplate.slice(0, boundary).trim(),
    template: stemTemplate.slice(boundary).trim(),
    blanks,
    figure: content.blankLayout === 'figure',
    figures,
    promptImages: (content.assets?.images ?? []).filter(
      (asset) => !figures.some(({ image }) => image === asset),
    ),
  };
  // Retain the ordered key projection for existing drafts and solution data.
  // Only actual table questions are handed to the DOCX table renderer.
  return { ...fields(table, prompt, ids), inline };
}

export function wordFieldsFor(
  content: Record<string, unknown> | undefined,
  language: 'zh-CN' | 'en-US' = 'zh-CN',
): WordFields | undefined {
  if (!content || content.racketAnswer || content.memoryDiagram) return;
  if (content.type === 'fill_blank')
    return blankFields(content as NotebookProblemPublicFillBlank, language === 'zh-CN');
  if (content.type !== 'table') return;
  const table = content as NotebookProblemPublicTable;
  const { stem, setupCode, columns, rows } = table;
  if (
    table.expressionWorkspace ||
    table.tablePracticeMode ||
    Object.keys(table.answerOptions ?? {}).length ||
    typeof stem !== 'string' ||
    !stem.trim() ||
    (setupCode !== undefined && typeof setupCode !== 'string') ||
    (table.quickAnswers !== undefined &&
      (!Array.isArray(table.quickAnswers) ||
        table.quickAnswers.some((value) => typeof value !== 'string' || !value.trim()))) ||
    !uniqueIds(columns) ||
    !uniqueIds(rows) ||
    !columns.some(({ role }) => role === 'answer') ||
    columns.some(
      ({ id, header, role }) =>
        !/^[\w-]+$/.test(id) ||
        typeof header !== 'string' ||
        (role !== 'given' && role !== 'answer'),
    ) ||
    rows.some(
      ({ id, cells }) =>
        !/^[\w-]+$/.test(id) ||
        !cells ||
        typeof cells !== 'object' ||
        columns.some(
          (column) => column.role === 'given' && typeof (cells[column.id] ?? '') !== 'string',
        ),
    )
  )
    return;

  const prompt =
    setupCode && tableSetupNeedsDisplay(table)
      ? stem + '\n\n```python\n' + setupCode + (setupCode.endsWith('\n') ? '' : '\n') + '```'
      : stem;
  return fields(table, prompt);
}
