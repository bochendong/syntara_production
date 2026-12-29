import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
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

// Reasons travel with the draft and replay but are not extra graded choices.
export function statementReasonKey(id: string) {
  return 'reason:' + id;
}

export function editWordBlank(
  inline: WordFields['inline'],
  values: Answers | undefined,
  id: string,
  value: string,
) {
  const next = { ...values, [id]: value };
  if (
    inline?.reasonOption &&
    value !== inline.reasonOption &&
    inline.blanks.some((b) => b.id === id)
  )
    delete next[statementReasonKey(id)];
  return next;
}

export type WordFields = {
  kind: 'blanks' | 'table';
  prompt: string;
  table: NotebookProblemPublicTable;
  inline?: {
    question: string;
    template: string;
    choiceStatements?: string[];
    statementOptions?: string[];
    inlinePython?: boolean;
    inlineLogic?: boolean;
    reasonOption?: string;
    requireReason?: boolean;
    fieldOptions?: (string[] | null)[];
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

// A legacy R import lost both fences and printed function-call parentheses
// as dollar signs. Only repair this paired structure, never a real R dollar
// operator or a math expression. Preserve every original blank ID.
function blankTemplate(content: NotebookProblemPublicFillBlank) {
  const { stemTemplate } = content;
  if (
    content.taskKind !== 'code_reading' ||
    !content.blanks.every((b) => b.answerKind === 'code_token')
  )
    return stemTemplate;
  return stemTemplate.replace(
    /(\n\n)text\n([^\x60]+?)\n\n([^]*?)\n\nr\n(\w+\s*<-\s*\w+\{\{[^{}]+\}\})\s+\$("[^"\n]+",\s*\{\{[^$\n]+)\$\s*$/,
    (_, gap, data, instructions, call, args) =>
      [
        gap + '~~~text',
        data,
        '~~~',
        '',
        instructions,
        '',
        '~~~r',
        call + '(' + args + ')',
        '~~~',
      ].join('\n'),
  );
}

// Move a whole answer block, including any fixed rows or starter lines.
// Complete examples before it are part of the locked question. In particular
// a pipe in a formula or R pipeline is not a Markdown table delimiter.
function blankBlockStart(source: string, first: number) {
  const lines = source.split('\n');
  let fence = '';
  let start = -1;
  let offset = 0;
  let locked = 0;
  for (const [index, line] of lines.entries()) {
    const marker = line.trim().match(/^(`{3,}|~{3,})/)?.[1];
    if (fence) {
      if (marker?.startsWith(fence) && line.trim() === marker) {
        fence = '';
        start = -1;
        locked = offset + line.length + 1;
      }
    } else if (marker) {
      fence = marker;
      start = offset;
    } else if (line.includes('|')) {
      const next = lines[index + 1]?.trim();
      if (
        next?.includes('|') &&
        next
          .replace(/^\||\|$/g, '')
          .split('|')
          .every((v) => /^:?-{3,}:?$/.test(v.trim()))
      )
        start = offset;
    } else if (start >= 0) {
      start = -1;
      locked = offset;
    }
    if (offset + line.length >= first) {
      if (start >= 0) return start;
      if (!locked) return;
      // When a multiline expression follows a reference block, leave the
      // expression intact instead of guessing a split within its delimiters.
      return /[$\\`]/.test(source.slice(locked, offset)) ? locked : offset;
    }
    offset += line.length + 1;
  }
}

function blankFields(content: NotebookProblemPublicFillBlank, zh: boolean) {
  const { blanks } = content;
  if (
    typeof content.stemTemplate !== 'string' ||
    !content.stemTemplate.trim() ||
    !uniqueIds(blanks)
  )
    return;
  const stemTemplate = blankTemplate(content);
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
      : (blankBlockStart(stemTemplate, first) ??
        (/\|.*\|/.test(before)
          ? 0
          : (Array.from(before.matchAll(/[。！？]|[.!?](?=\s)|\n/g)).at(-1)?.index ?? -1) + 1));
  // A numbered item's period is not a sentence break. Keep the label
  // with its field, but leave any complete introductory sentences locked.
  const lineStart = before.lastIndexOf('\n') + 1;
  const label = before.slice(lineStart, boundary);
  if (
    first >= 0 &&
    (/^[ \t]*(?:\d+|[a-z])\.$/i.test(label) ||
      (blanks.length > 1 &&
        boundary > lineStart &&
        !before.slice(boundary).trim() &&
        (/[?？]$/.test(label) || /^\s*(?:[-*•]|\d+[.)])\s+/.test(label))))
  )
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
  if (!content || content.racketAnswer) return;
  // A fixed target diagram is part of the question. Its code blanks are
  // separate controls, unlike editable object IDs in a diagram.
  if (content.memoryDiagram && readProblemMemoryDiagram(content)?.editable !== false) return;
  if (content.type === 'fill_blank') {
    const result: WordFields | undefined = blankFields(
      content as NotebookProblemPublicFillBlank,
      language === 'zh-CN',
    );
    if (result?.inline && content.handoutInlineLogic === true) result.inline.inlineLogic = true;
    if (result?.inline && content.handoutInlinePython === true) result.inline.inlinePython = true;
    const choices = content.handoutFieldOptions;
    if (
      result?.inline &&
      Array.isArray(choices) &&
      choices.length === result.inline.blanks.length &&
      choices.every(
        (pair) =>
          pair === null ||
          (Array.isArray(pair) &&
            pair.length >= 2 &&
            new Set(pair).size === pair.length &&
            pair.every((option) => typeof option === 'string' && option.trim())),
      )
    )
      result.inline.fieldOptions = choices;
    const statements = content.handoutChoiceStatements;
    if (
      result?.inline &&
      Array.isArray(statements) &&
      statements.length === result.inline.blanks.length &&
      statements.every((s) => typeof s === 'string' && s.trim())
    ) {
      result.inline.choiceStatements = statements;
      const options = content.handoutStatementOptions;
      if (
        Array.isArray(options) &&
        options.length >= 2 &&
        options.every((s) => typeof s === 'string' && s.trim())
      )
        result.inline.statementOptions = options;
      const reasonOption = content.handoutReasonOption;
      if (content.handoutRequireReason === true) result.inline.requireReason = true;
      else if (
        typeof reasonOption === 'string' &&
        result.inline.statementOptions?.includes(reasonOption)
      )
        result.inline.reasonOption = reasonOption;
    }
    return result;
  }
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
