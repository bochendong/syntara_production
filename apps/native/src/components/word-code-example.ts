import { isRacketLanguage, racketLineTokens } from '../../../../lib/problem-bank/racket-editor';
import { pythonLineTokens, type PythonTokenKind } from './problem-bank/python-tokens';

// Word's read-only question examples are shared by the lesson reader and DOCX
// exam sheets. Keep their runs independent of React and the execution notebook.
export const examplePaper = { font: 'Menlo', fill: 'F5F6F8', border: 'E1E5EB' };
const pythonColors: Record<PythonTokenKind, string> = {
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

type ExampleRun = { text: string; color: string; italic?: boolean };

export function wordExampleLines(lines: string[], language = 'python'): ExampleRun[][] {
  const python = /^(?:py|python3?|pycon)$/i.test(language);
  const racket = isRacketLanguage(language) || language === 'rkt';
  let triple: string | null = null;
  let state = { blockComment: false, string: false };
  return lines.map((line) => {
    const runs: ExampleRun[] = [];
    function add(text: string, color: string, italic = false) {
      // Adjacent tokens with the same formatting need just one DOCX run.
      const prev = runs.at(-1);
      if (prev && prev.color === color && prev.italic === italic) prev.text += text;
      else runs.push({ text, color, italic });
    }
    if (python) {
      const result = pythonLineTokens(line, triple);
      triple = result.tripleStringMarker;
      for (const { text, kind } of result.tokens) add(text, pythonColors[kind], kind === 'comment');
    } else if (racket) {
      const result = racketLineTokens(line, state);
      state = result.state;
      for (const { text, kind } of result.tokens) {
        const color =
          kind === 'operator'
            ? 'A0522D'
            : kind === 'comment'
              ? 'D07000'
              : kind === 'number' || kind === 'string'
                ? '228B22'
                : '0000AF';
        add(text, color);
      }
    } else add(line, pythonColors.text);
    return runs;
  });
}
