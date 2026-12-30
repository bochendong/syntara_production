import type { wordDocument } from '../../ai/workspace-word';
import { wordFont } from '../../data/word-defaults';
import { examplePaper, wordExampleLines } from '../../../../../lib/code/format';

type WordElement = Awaited<ReturnType<typeof wordDocument>>['element'];

const lineHeight = 330;
const cellInset = 50;

export function codeCellHeight(lines: number) {
  return lines * lineHeight + 2 * cellInset;
}

// Use real paragraphs inside the existing lock. A second table would change
// the answer grid's ordinal, and a runnable notebook cell would expose outputs.
export function appendWordCode(
  w: WordElement,
  parent: Element,
  lines: string[],
  language: string,
  layout: 'block' | 'cell' | 'compact-cell' = 'block',
  cellHalfPoints = 21,
) {
  const block = layout === 'block';
  const compact = layout === 'compact-cell';
  const spacing = block ? '180' : compact ? '0' : String(cellInset);
  // A monospaced data preview needs the same size on every line. Fit a
  // complete row into the A4 text width before wrapping at the 8.5 pt floor.
  const columns =
    block && language === 'text' ? lines.reduce((max, line) => Math.max(max, line.length), 1) : 1;
  const halfPoints = block
    ? Math.max(17, Math.min(21, Math.floor(1360 / columns)))
    : cellHalfPoints;
  for (const [i, runs] of wordExampleLines(lines, language).entries()) {
    const p = w('p');
    const props = w('pPr');
    const first = i === 0;
    const last = i === lines.length - 1;
    if (block) {
      const border = w('pBdr');
      for (const edge of ['top', 'left', 'bottom', 'right']) {
        if ((edge === 'top' && !first) || (edge === 'bottom' && !last)) continue;
        border.append(
          w(edge, {
            val: 'single',
            sz: '6',
            space: edge === 'left' || edge === 'right' ? '12' : '8',
            color: examplePaper.border,
          }),
        );
      }
      props.append(border, w('shd', { val: 'clear', fill: examplePaper.fill }));
    }
    props.append(
      w('spacing', {
        before: first ? spacing : '0',
        after: last ? spacing : '0',
        line: compact ? '255' : String(lineHeight),
        lineRule: 'atLeast',
      }),
    );
    if (block) props.append(w('ind', { left: '240', right: '240' }));
    p.append(props);
    appendWordCodeRuns(w, p, runs, halfPoints);
    parent.append(p);
  }
}

export function appendWordCodeRuns(
  w: WordElement,
  p: Element,
  runs: ReturnType<typeof wordExampleLines>[number],
  halfPoints: number,
) {
  for (const { text, color, italic } of runs) {
    const run = w('r');
    const style = w('rPr');
    style.append(
      w('rFonts', { ascii: examplePaper.font, hAnsi: examplePaper.font, eastAsia: wordFont }),
    );
    if (italic) style.append(w('i'));
    style.append(w('color', { val: color }), w('sz', { val: String(halfPoints) }));
    const t = w('t');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = text;
    run.append(style, t);
    p.append(run);
  }
}
