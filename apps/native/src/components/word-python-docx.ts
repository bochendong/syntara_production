import type { WordQuestion } from '../../../../lib/word-question';
import { exampleSource, splitWordCode } from '../data/word-code';
import type { ActivityBook, WordCell } from '../../../../lib/teaching-activity';
import { paragraphKey } from '../data/choice-rows';
import { property, props, openWord } from '../data/handout-template';
import { finishPaper } from '../data/teaching-paper';
import { codeFontSize, height } from './useWordPython';
const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

// Keep real text in the DOCX for external readers. Only the live editor
// replaces it with a single line reserving space for the interactive view.
function write(p: Element, cell: WordCell, editing: boolean) {
  const doc = p.ownerDocument;
  for (const node of Array.from(p.children)) if (node.localName === 'r') node.remove();
  property(
    props(p),
    'spacing',
    editing
      ? { line: height(cell) * 15, lineRule: 'atLeast', before: 0, after: 0 }
      : { line: 300, lineRule: 'auto', before: 100, after: 100 },
  );
  function run(text: string, color: string) {
    const r = doc.createElementNS(w, 'w:r');
    p.append(r);
    if (!editing) {
      property(props(r), 'rFonts', { ascii: 'Consolas', hAnsi: 'Consolas' });
      property(props(r), 'color', { val: color });
      property(props(r), 'sz', { val: Math.round(codeFontSize(cell) * 1.5) });
    }
    text.split('\n').forEach((line, i) => {
      if (i) r.append(doc.createElementNS(w, 'w:br'));
      const t = doc.createElementNS(w, 'w:t');
      t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
      t.textContent = Array.from(line, (ch) =>
        ch === '\t' || ch.charCodeAt(0) >= 32 ? ch : '',
      ).join('');
      r.append(t);
    });
  }
  run(editing ? 'Python' : cell.code || '# Python', '172C48');
  if (!editing && cell.output && !cell.collapsed)
    run('\n' + cell.output, cell.error ? 'B42318' : '466580');
}
export function preparePython(xml: string, cells?: WordCell[]) {
  if (!cells?.length) return xml;
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const body = doc.getElementsByTagNameNS(w, 'body')[0];
  if (!body) return xml;
  for (const p of body.children) {
    const cell = cells.find((c) => c.id === paragraphKey(p));
    if (cell) write(p, cell, true);
  }
  return new XMLSerializer().serializeToString(doc);
}
// Normalize legacy files in memory before preview, print or download. Never
// rewrite the stored original merely by opening it.
export async function withoutQuestionOutputs(file: File, book: ActivityBook) {
  const questions = [...(book.choices ?? []), ...(book.fills ?? [])];
  const cells = book.cells;
  if (!questions.length || !cells?.some((c) => c.output || c.count || c.error || c.collapsed))
    return { file, book };
  const paper = await openWord(file);
  const nodes = [...paper.body.children];
  const ids = nodes.map(paragraphKey);
  const { examples } = splitWordCode(ids, questions, cells);
  if (!examples.size) return { file, book };
  let changed = false;
  const clean = cells.map((cell) => {
    if (!examples.has(cell.id)) return cell;
    const source = exampleSource(cell);
    if (cell.output && !cell.collapsed) {
      write(nodes[ids.indexOf(cell.id)], source, false);
      changed = true;
    }
    return source;
  });
  return { file: changed ? await finishPaper(paper, file) : file, book: { ...book, cells: clean } };
}

export async function savePython(file: File, cells: WordCell[], questions: WordQuestion[]) {
  const paper = await openWord(file);
  const { examples } = splitWordCode([...paper.body.children].map(paragraphKey), questions, cells);
  const kept: WordCell[] = [];
  const seen = new Set<string>();
  for (const p of paper.body.children) {
    const cell = cells.find((c) => c.id === paragraphKey(p));
    if (!cell) continue;
    if (seen.has(cell.id) || p.textContent?.trim() !== 'Python')
      throw Error('代码块所在段落已变化，请撤销正文修改后再保存。');
    seen.add(cell.id);
    const saved = examples.has(cell.id) ? exampleSource(cell) : cell;
    kept.push(saved);
    write(p, saved, false);
  }
  return { file: await finishPaper(paper, file), cells: kept.length ? kept : undefined };
}
