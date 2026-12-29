import { fillBlankPrompt } from '../../../../../lib/problem-bank/fill-blank-presentation';
import { codeStatementPresentation } from '../../../../../lib/problem-bank/code-statement-presentation';
import { isRacketLanguage } from '../../../../../lib/problem-bank/racket-editor';
import type {
  NotebookProblemPublicContent,
  NotebookProblemPublicTable,
} from '../../../../../lib/problem-bank/schema';

// Let the page break between complete listings, so a long group cannot
// strand the answer on its own sheet. Never break up a listing or detach
// the introductory sentence from its first example.
export function bankPromptSections(source: string) {
  const sections: string[] = [];
  let start = 0,
    open = '',
    end = 0;
  for (const marker of source.matchAll(/^(\x60{3,}|~{3,})([^\n]*)$/gm)) {
    if (open) {
      if (marker[1] !== open || marker[2].trim()) return [source];
      open = '';
      end = marker.index + marker[0].length;
    } else {
      if (!/^[\w+-]*$/.test(marker[2].trim())) return [source];
      if (end && !source.slice(end, marker.index).trim()) {
        sections.push(source.slice(start, marker.index).trimEnd());
        start = marker.index;
      }
      open = marker[1];
    }
  }
  return open ? [source] : [...sections, source.slice(start)];
}

export function wordChoiceInstruction(
  content: Record<string, unknown>,
  language: 'zh-CN' | 'en-US',
) {
  if (content.type !== 'choice') return undefined;
  if (content.selectionMode === 'multiple')
    return language === 'zh-CN' ? '选择所有符合条件的选项' : 'Select all that apply.';
  return language === 'zh-CN' ? '选择一项' : 'Select one answer.';
}

export function compactChoiceCount(content: Record<string, unknown>) {
  const options = content.options;
  if (content.type !== 'choice' || !Array.isArray(options) || !options.length || options.length > 5)
    return;
  if (options.every((o) => typeof o?.label === 'string' && /^[^$\n\r`\\]{1,24}$/.test(o.label)))
    return options.length;
}

// Only change the split-pane editor instructions. "Right-hand side" in
// assignments and strings inside examples are part of the exercise.
function sheetInstructions(value?: string) {
  return value
    ?.replace(/^实现右侧给定接口/, '实现给定接口')
    .replace(/^右侧(?=(?:代码)?编辑器)/, '作答区的')
    .replace(/^([^\n`]*并保持)右侧起始代码中的公开 API/, '$1起始代码中的公开 API')
    .replace(/^根据右侧函数头和 docstring/, '根据作答区的函数头和 docstring')
    .replace(/^Implement the interface as given on the right\b/, 'Implement the given interface')
    .replace(
      /^Complete the function body using the header and docstring on the right\./,
      'Complete the function body using the supplied header and docstring.',
    );
}

export function wordCodePrompt(
  code: Parameters<typeof codeStatementPresentation>[0],
  template: unknown,
  language: 'zh-CN' | 'en-US',
) {
  const source = typeof template === 'string' ? template : undefined;
  // Some exam imports also carry a printed version of the editable template.
  // Omit it only if every character outside the blank markers matches.
  const printed = source?.replace(/\{\{[\w-]+\}\}/g, '____').trim();
  const statementSections = code.statementSections?.map((section) =>
    printed &&
    printed !== source?.trim() &&
    section.kind === 'interface' &&
    section.code?.replace(/_{4,}/g, '____').trim() === printed
      ? { ...section, code: undefined }
      : section,
  );
  const task = codeStatementPresentation(
    { ...code, template: source, statementSections },
    language,
  );
  const fence = (value: string, lang = code.language) =>
    ['```' + (lang?.trim().split(/\s/)[0] || 'python'), value, '```'].join('\n');
  const lang = code.language?.trim().toLowerCase() || 'python';
  const prompt = isRacketLanguage(lang) || lang === 'rkt' ? '> ' : '>>> ';
  const suppliedBody = task.sections.some((section) =>
    section.items.some((item) => item.startsWith('The body below is given.')),
  );
  const bullet = (value: string) =>
    '• ' +
    (suppliedBody
      ? value.replace(
          /^Complete the requested docstring examples as well as the function body\./,
          'Complete the requested docstring examples.',
        )
      : value);
  const listed = new Set(
    task.sections.flatMap((section) => section.items.map((item) => item.trim())),
  );
  const inEditor =
    !task.samples.length &&
    (typeof template === 'string' ? template : code.starterCode)?.includes('>>>');
  const sampleBlocks = task.samples.flatMap((sample) => [
    fence((sample.input.startsWith(prompt) ? '' : prompt) + sample.input + '\n' + sample.output),
    sample.explanation,
  ]);
  const examples = task.sections.filter((section) => section.kind === 'examples').at(-1);
  return [
    !task.sections.length && sheetInstructions(task.stem),
    ...task.sections.flatMap((section) => [
      section.title && '**' + section.title + '**',
      inEditor &&
      section.kind === 'examples' &&
      /^(?:Use the calls shown under Examples|Verified function calls appear below|See the (?:two examples below|examples below|sample cases|sample calls and expected results))\.$/.test(
        section.body,
      )
        ? 'See the examples in the starter code.'
        : sheetInstructions(section.body),
      section.code && fence(section.code, section.codeLanguage || section.language),
      ...section.items.map(bullet),
      ...(section === examples ? sampleBlocks : []),
    ]),
    ...(!examples ? sampleBlocks : []),
    sheetInstructions(task.starterDescription),
    ...task.constraints.filter((item) => !listed.has(item.trim())).map(bullet),
  ]
    .filter(Boolean)
    .join('\n\n');
}

// Keep rewritten memory-model prompts and the display image list in sync.
// For ordinary questions the caller already has the localized presentation text.
export function wordDisplayText(
  original: Record<string, unknown>,
  displayed: Record<string, unknown>,
  fallback: string,
) {
  if (original === displayed) return fallback;
  if (displayed.type === 'fill_blank' && typeof displayed.stemTemplate === 'string') {
    const ids = Array.isArray(displayed.blanks)
      ? displayed.blanks.map((blank) => String(blank.id))
      : [];
    return fillBlankPrompt(displayed.stemTemplate, ids);
  }
  return typeof displayed.stem === 'string' ? displayed.stem : fallback;
}

export function questionImages(content: Record<string, unknown>) {
  return (content as NotebookProblemPublicContent).assets?.images;
}

export function constantStatements(table: NotebookProblemPublicTable) {
  return table.rows
    .flatMap((row) =>
      table.columns
        .filter((column) => column.role === 'given' && column.cellKind === 'text')
        .map((column) => row.cells[column.id]),
    )
    .filter(Boolean);
}
