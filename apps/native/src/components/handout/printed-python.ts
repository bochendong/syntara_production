import { handoutRole } from '../../data/handout-layout';
import { examplePaper, wordExampleLines } from '../word-code-example';

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

// The original handouts store Python as Word runs, sometimes with no syntax
// colors at all. Only read plain monospaced paragraphs, never flatten a field,
// a numbered option, an equation, a drawing or prose containing inline code.
export function pythonParagraph(p: Element): string | undefined {
  if (p.localName !== 'p' || p.namespaceURI !== word) return;
  let line = '';
  let mono = false;
  let indent = '';
  for (const part of Array.from(p.children)) {
    if (part.namespaceURI !== word) return;
    if (part.localName === 'pPr') {
      if (part.getElementsByTagNameNS(word, 'numPr').length) return;
      const firstLine = part
        .getElementsByTagNameNS(word, 'ind')[0]
        ?.getAttributeNS(word, 'firstLine');
      // Some CSC108 examples use one Word tab stop for the outer block and
      // literal spaces for nested blocks. A hanging indent is not Python.
      if (firstLine === '360' || firstLine === '440') indent = '    ';
    } else if (part.localName !== 'r' || part.getElementsByTagNameNS(word, 'vanish').length) return;
    const font = part.getElementsByTagNameNS(word, 'rFonts')[0]?.getAttributeNS(word, 'ascii');
    const fixed = /^(?:Menlo|Consolas|Courier New|Monaco)$/i.test(font || '');
    mono ||= fixed;
    if (part.localName === 'pPr') continue;
    for (const run of Array.from(part.children)) {
      if (run.namespaceURI !== word) return;
      if (run.localName === 'rPr' || run.localName === 'lastRenderedPageBreak') continue;
      if (run.localName === 'tab') line += '\t';
      else if (run.localName === 't') {
        if (!fixed && run.textContent?.trim()) return;
        line += run.textContent || '';
      } else return;
    }
  }
  if (!mono) return;
  // This lesson's Mystery class demonstrates __str__ and __repr__ side by
  // side. Repair only the original misspelled method in the display copy.
  if (
    line.trim() === 'def __reqr__(self):' &&
    p.getAttributeNS('http://schemas.microsoft.com/office/word/2010/wordml', 'paraId') ===
      '7C8C91AD'
  )
    line = line.replace('__reqr__', '__repr__');
  return line.trim() ? indent + line : line;
}

// Keep the Word paragraph indices for ink and exercise ranges. Tokenize a
// complete example together so comments and triple-quoted strings stay intact.
export function* pythonListings(
  lines: (string | undefined)[],
  breakBefore: (index: number) => boolean,
) {
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]?.trim()) continue;
    const start = i;
    while (lines[i + 1] !== undefined && !breakBefore(i + 1)) i++;
    let end = i + 1;
    while (end > start && !lines[end - 1]?.trim()) end--;
    const code = lines.slice(start, end) as string[];
    if (
      code.some((line) => {
        const text = line.trimStart();
        return handoutRole(text, '', false) === 'code' || /^(?:\w+\.)+\w+\(/.test(text);
      })
    )
      yield { start, code };
  }
}

export function renderPythonListing(rows: HTMLElement[], lines: string[]) {
  wordExampleLines(lines).forEach((runs, i) => {
    const row = rows[i];
    const code = document.createElement('code');
    for (const { text, color, italic } of runs) {
      const span = document.createElement('span');
      span.textContent = text;
      span.style.color = '#' + color;
      if (italic) span.style.fontStyle = 'italic';
      code.append(span);
    }
    if (!runs.length) code.append(document.createElement('br'));
    row.replaceChildren(code);
    // Inline styles are also used when printing the handout.
    const first = i === 0;
    const last = i === lines.length - 1;
    Object.assign(row.style, {
      font: '14px/21px ' + examplePaper.font + ', monospace',
      whiteSpace: 'pre-wrap',
      tabSize: '4',
      overflowWrap: 'anywhere',
      textWrap: 'wrap',
      textAlign: 'left',
      textIndent: '0',
      padding: (first ? '8px' : '0') + ' 12px ' + (last ? '8px' : '0'),
      backgroundColor: '#' + examplePaper.fill,
      border: '1px solid #' + examplePaper.border,
      borderTopWidth: first ? '1px' : '0',
      borderBottomWidth: last ? '1px' : '0',
    });
    row.style.setProperty('--wl-code-line', '21px');
    code.style.font = 'inherit';
  });
}
