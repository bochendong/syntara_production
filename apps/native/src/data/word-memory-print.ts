import {
  memoryPythonTypes,
  type MemoryDiagramCell,
} from '../../../../lib/problem-bank/memory-diagram';
import { publicBook, type ActivityBook } from '../../../../lib/teaching-activity';
import { isFill } from '../../../../lib/word-question';
import { choiceRanges } from './choice-rows';
import { child, embedPictures, type openWord, property, props } from './handout-template';
import { memoryPictures } from './word-memory-graph';
import { wordFont } from './word-defaults';

const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
function add(parent: Element, name: string, attrs: Record<string, string | number> = {}) {
  const el = parent.ownerDocument.createElementNS(w, 'w:' + name);
  for (const [key, value] of Object.entries(attrs)) el.setAttributeNS(w, 'w:' + key, String(value));
  parent.append(el);
  return el;
}

type Blank = { serial: number; label: string; type: boolean };
type Inline = string | Blank;
type Cell = Inline | Inline[];

// Keep each blank independently editable, even for adjacent list elements.
function control(p: Element, { serial, label, type }: Blank) {
  const sdt = add(p, 'sdt');
  const pr = add(sdt, 'sdtPr');
  add(pr, 'alias', { val: label });
  add(pr, 'showingPlcHdr');
  add(pr, 'id', { val: serial });
  add(pr, 'tag', { val: 'memory-' + serial });
  if (type) {
    const list = add(pr, 'dropDownList');
    for (const value of [...memoryPythonTypes, 'class'])
      add(list, 'listItem', { displayText: value, value });
  } else add(pr, 'text');
  return add(sdt, 'sdtContent');
}

// Keep Python, object values and answers literal, including indentation and XML characters.
function paragraph(doc: Document, value: Cell, role: 'code' | 'heading' | 'cell') {
  const p = doc.createElementNS(w, 'w:p');
  const pr = props(p);
  const bold = role === 'heading';
  if (bold) property(pr, 'keepNext');
  if (role === 'code') property(pr, 'shd', { val: 'clear', fill: 'F3F6FB' });
  property(pr, 'spacing', {
    before: role === 'heading' ? 140 : 0,
    after: role === 'heading' ? 60 : 0,
    line: 330,
    lineRule: 'atLeast',
  });
  property(pr, 'ind', { left: role === 'code' ? 140 : 0, firstLine: 0 });
  for (const item of Array.isArray(value) ? value : [value]) {
    const r = add(typeof item === 'string' ? p : control(p, item), 'r');
    const rp = props(r);
    const face = bold ? wordFont : 'Consolas';
    property(rp, 'rFonts', { ascii: face, hAnsi: face, eastAsia: wordFont });
    if (bold) property(rp, 'b');
    property(rp, 'color', { val: bold ? '243959' : '17283E' });
    const text = add(r, 't');
    text.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    text.textContent = typeof item === 'string' ? item : '________';
  }
  return p;
}

export async function printMemoryQuestions(
  nodes: Element[],
  book: ActivityBook,
  mode: 'teacher' | 'practice',
  paper: Awaited<ReturnType<typeof openWord>>,
) {
  // A teacher can download either edition. Strip keys before building any practice cells.
  const { choices, fills, cells } = mode === 'teacher' ? book : publicBook(book);
  const questions = [...(choices ?? []), ...(fills ?? [])];
  const ranges = choiceRanges(nodes, questions, false, new Set(cells?.map(({ id }) => id)));
  if (!ranges.length) return;
  const used = new Set(
    Array.from(nodes[0].ownerDocument.getElementsByTagNameNS(w, 'sdtPr'), (pr) =>
      Number(child(pr, 'id')?.getAttributeNS(w, 'val')),
    ),
  );
  const pictures: Awaited<ReturnType<typeof memoryPictures>> = [];
  const anchors: Element[] = [];
  const section = child(paper.body, 'sectPr');
  const pageWidth = Number(child(section, 'pgSz')?.getAttributeNS(w, 'w')) || 12240;
  const margins = child(section, 'pgMar');
  const available =
    pageWidth -
    Number(margins?.getAttributeNS(w, 'left') ?? 1440) -
    Number(margins?.getAttributeNS(w, 'right') ?? 1440);
  const printWidth = Math.min(455, Math.max(180, available / 20 - 4));
  let serial = 0;
  for (const { q, end } of ranges) {
    if (!isFill(q) || q.kind !== 'memory') continue;
    const diagram = q.memoryDiagram;
    if (!diagram) throw Error('内存模型缺少图表，请检查题目。');
    const boundary = nodes[end];
    const doc = boundary.ownerDocument;
    // Use the original paragraph nodes even after inserting earlier diagrams. Reclaim
    // only the vertical space reserved for the interactive overlay in this copy.
    const insert = (node: Element) => boundary.parentNode!.insertBefore(node, boundary);
    child(child(boundary, 'pPr'), 'spacing')?.setAttributeNS(w, 'w:before', '0');
    const keys = new Map(q.fields.map(({ id, answer }) => [id, answer]));
    function show(cell: MemoryDiagramCell, label: string, type = false): Inline {
      if (typeof cell === 'string') return cell;
      if (mode === 'teacher') return keys.get(cell.blankId)?.trim() || '________';
      serial++;
      while (used.has(serial)) serial++;
      return { serial, label, type };
    }
    if (q.starterCode?.trim()) {
      for (const line of q.starterCode.split(/\r\n?|\n/))
        insert(paragraph(doc, line.replaceAll('\t', '    '), 'code'));
    }
    insert(paragraph(doc, '内存模型（' + q.points + ' 分）', 'heading'));
    // Number only visible blanks. Keep the map and the inline Word controls
    // in the same traversal order, even when authoring has left gaps in field IDs.
    const answers: Inline[][] = [];
    const numbers = new Map<string, string>();
    function ask(cell: MemoryDiagramCell, label: string, type = false) {
      if (typeof cell === 'string' || mode === 'teacher') return;
      const number = '?' + (answers.length + 1);
      numbers.set(cell.blankId, number);
      answers.push([number + ' ' + label + '  ', show(cell, label, type)]);
    }
    for (const { name, reference } of diagram.variables) ask(reference, name + ' 引用');
    for (const [index, { id, pythonType, value }] of diagram.objects.entries()) {
      const name = typeof id === 'string' ? id : '对象 ' + (index + 1);
      ask(id, name + ' ID');
      ask(pythonType, name + ' 类型', true);
      if (Array.isArray(value)) value.forEach((item, i) => ask(item, name + '[' + i + ']'));
      else ask(value, name + ' 值');
    }
    const display = (cell: MemoryDiagramCell) =>
      typeof cell === 'string'
        ? cell
        : (numbers.get(cell.blankId) ?? (keys.get(cell.blankId)?.trim() || '________'));
    for (const picture of await memoryPictures(diagram, display, printWidth)) {
      const anchor = paragraph(doc, ' ', 'cell');
      insert(anchor);
      anchors.push(anchor);
      pictures.push(picture);
    }
    for (let i = 0; i < answers.length; i += 2) {
      insert(
        paragraph(
          doc,
          [...answers[i], ...(answers[i + 1] ? ['     ', ...answers[i + 1]] : [])],
          'cell',
        ),
      );
    }
    if (diagram.listCount !== undefined)
      insert(
        paragraph(doc, ['不同列表的数量    ', show(diagram.listCount, '不同列表的数量')], 'cell'),
      );
  }
  if (!pictures.length) return;
  // Use a single archive update and avoid reusing image parts in imported handouts.
  const wp = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
  let offset = 0;
  for (const el of paper.doc.getElementsByTagNameNS(wp, 'docPr'))
    offset = Math.max(offset, Number(el.getAttribute('id')) || 0);
  for (const path of Object.keys(paper.zip.files))
    offset = Math.max(offset, Number(/^word\/media\/diagram(\d+)\.png$/.exec(path)?.[1]) || 0);
  await embedPictures(
    paper.zip,
    paper.read,
    anchors,
    pictures.map(({ picture }) => ({ text: '', role: 'boundary', picture })),
    offset,
  );
  anchors.forEach((anchor, i) =>
    anchor.getElementsByTagNameNS(wp, 'docPr')[0].setAttribute('descr', pictures[i].description),
  );
}
