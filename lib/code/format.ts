import { highlightCodeLines, type CodeTokenKind } from './syntax';
import type { PythonTokenKind } from './python-tokens';
import { isRacketLanguage } from '../problem-bank/racket-editor';

// Question examples and editable code use the same font, lexer and palette.
export const examplePaper = { font: 'Menlo', fill: 'F5F6F8', border: 'E1E5EB' };
export const pythonColors: Record<PythonTokenKind, string> = {
  text: '111111',
  operator: '111111',
  function: '111111',
  keyword: '0000DC',
  builtin: '0369A1',
  decorator: '0E7490',
  number: 'C2410C',
  string: 'A31515',
  comment: '38743C',
};

const colors: Record<CodeTokenKind, string> = {
  ...pythonColors,
  plain: pythonColors.text,
  punct: pythonColors.operator,
  control: pythonColors.keyword,
  type: '0E7490',
  constant: '7C3AED',
  variable: '19375B',
  property: '045294',
  tag: '800000',
  attr: '9A3412',
  inserted: '117638',
  deleted: 'B42318',
  meta: '475569',
  error: 'B42318',
};
export function tokenColor(kind: CodeTokenKind, racket = false) {
  if (!racket) return colors[kind];
  if (kind === 'operator') return 'A0522D';
  if (kind === 'comment') return 'D07000';
  if (kind === 'number' || kind === 'string') return '228B22';
  return '0000AF';
}

export function codeRows(code: string, language = 'python') {
  const racket = isRacketLanguage(language) || language.trim().toLowerCase() === 'rkt';
  return highlightCodeLines(code, language).map((row) =>
    row.map(({ kind, text }) => ({
      kind,
      text,
      color: tokenColor(kind, racket),
      italic: !racket && kind === 'comment',
    })),
  );
}

export type CodeRun = ReturnType<typeof codeRows>[number][number];

// Word packages can coalesce adjacent runs, but cannot hold React nodes.
export function wordExampleLines(lines: string[], language = 'python') {
  if (!lines.length) return [];
  return codeRows(lines.join('\n'), language).map((row) => {
    const runs: Pick<CodeRun, 'text' | 'color' | 'italic'>[] = [];
    for (const { text, color, italic } of row) {
      const prev = runs.at(-1);
      if (prev && prev.color === color && prev.italic === italic) prev.text += text;
      else runs.push({ text, color, italic });
    }
    return runs;
  });
}
