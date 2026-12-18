import {
  checkHandoutEdits,
  handoutBatches,
  preservesHandoutFacts,
  type HandoutBatch,
  type HandoutEdit,
  type SourceBlock,
} from '../../../../lib/handout-plan';
import { equation } from '../components/word-insert';
import type { ImportedParagraph } from './handout-pdf';
import { predicateRows, proofLayout, truthGrid } from './handout-math';
import { joinShortPages, planHandout, type Block } from './handout-layout';
import { child, format, property, props } from './handout-template';

const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const m = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
export type OrganizeOptions = {
  request: (batch: HandoutBatch) => Promise<unknown>;
  progress: (message: string) => void;
  signal: AbortSignal;
  preserved: number;
  slides?: boolean;
  slidePlan?: unknown;
  separateTopics?: boolean;
  pages?: string[];
  figures?: Map<number, string>;
  origins?: Array<{ text: string; role: string; page?: number }>;
};

function sourceBlock(node: Element, block: Block, id: number): SourceBlock | null {
  if (node.namespaceURI !== w || !['p', 'tbl'].includes(node.localName)) return null;
  const table = node.localName === 'tbl';
  const complex =
    table ||
    Array.from(node.children).some(
      (el) =>
        el.namespaceURI !== w ||
        (el.localName !== 'pPr' &&
          (el.localName !== 'r' ||
            Array.from(el.children).some(
              (c) => c.namespaceURI !== w || !['rPr', 't'].includes(c.localName),
            ))),
    );
  const hasMath = !!node.getElementsByTagNameNS(m, 'oMath').length;
  const visual = !!node.getElementsByTagNameNS(w, 'drawing').length || 'picture' in block;
  const text =
    (table ? '[原生表格] ' : visual ? '[原图] ' : hasMath ? '[原生公式] ' : '') +
    (complex
      ? Array.from(node.getElementsByTagNameNS('*', 't'), (n) => n.textContent).join(
          table ? ' ' : '',
        )
      : block.text);
  if (!text.trim()) return null;
  const locked =
    complex ||
    visual ||
    block.role === 'code' ||
    block.role === 'boundary' ||
    !!block.explicitBreak ||
    !!node.getElementsByTagNameNS(w, 'vertAlign').length ||
    !!node.getElementsByTagNameNS(w, 'numPr').length ||
    !!node.getElementsByTagNameNS(w, 'vanish').length ||
    text.length > 8000;
  if (
    node.getElementsByTagNameNS(w, 'vanish').length ||
    node.getElementsByTagNameNS(w, 'del').length
  )
    return null;
  return { id, kind: block.role, locked, text: text.slice(0, 8000) };
}

function element(parent: Element, name: string, attrs: Record<string, string | number> = {}) {
  const el = parent.ownerDocument.createElementNS(w, 'w:' + name);
  for (const [k, v] of Object.entries(attrs)) el.setAttributeNS(w, 'w:' + k, String(v));
  parent.append(el);
  return el;
}

function insertMath(p: Element, tex: string) {
  // The MathML bridge flattens double-struck letters to plain Latin.
  // Keep their Unicode values in the editable Word equation.
  const symbols: string[] = [];
  const result = equation(
    tex.replace(/\\mathbb\s*\{([NZQRC])\}/g, (_, letter: string) => {
      symbols.push('ℕℤℚℝℂ'['NZQRC'.indexOf(letter)]);
      return '\\text{SYNTARADOUBLESTRUCK}';
    }),
  );
  if (!result) return false;
  const xml = new DOMParser().parseFromString(
    '<root xmlns:m="' + m + '" xmlns:w="' + w + '">' + result.omml + '</root>',
    'application/xml',
  );
  const math = xml.getElementsByTagNameNS(m, 'oMath')[0];
  if (!math || xml.querySelector('parsererror')) return false;
  // The MathML bridge sometimes wraps an overset (and even its base)
  // inside m:t. Word text leaves cannot contain other math elements.
  for (const leaf of Array.from(math.getElementsByTagNameNS(m, 't')).reverse()) {
    if (!leaf.children.length) continue;
    const run = leaf.parentElement;
    if (
      !run ||
      run.localName !== 'r' ||
      leaf.childElementCount !== 1 ||
      leaf.childNodes.length !== 1
    )
      return false;
    run.replaceWith(leaf.firstElementChild!);
  }
  if (symbols.length) {
    for (const run of math.getElementsByTagNameNS(m, 't')) {
      run.textContent = (run.textContent ?? '').replaceAll(
        'SYNTARADOUBLESTRUCK',
        () => symbols.shift() ?? '',
      );
    }
    if (symbols.length) return false;
  }
  // MathML may trim the edge spaces of a text node between identifiers.
  for (const t of math.getElementsByTagNameNS(m, 't')) {
    if (/^(?:and|or|but|for\s+some|(?:is|has|satisfies)\s+.+)$/i.test(t.textContent ?? ''))
      t.textContent = '\u2005' + t.textContent + '\u2005';
  }
  p.append(p.ownerDocument.importNode(math, true));
  return true;
}
export function rich(p: Element, text: string) {
  const pieces = text.split('$');
  if (pieces.length % 2 === 0) return false;
  for (const [i, piece] of pieces.entries()) {
    if (i % 2) {
      if (!insertMath(p, piece)) return false;
    } else if (piece) {
      const t = element(element(p, 'r'), 't');
      t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
      t.textContent = piece;
    }
  }
  return true;
}

// Build detached paragraphs first. A malformed expression must never leave a
// partially rewritten question or delete the source paragraph.
function rewrite(node: Element, block: Block, edit: HandoutEdit) {
  let text = edit.text.trim();
  if (edit.kind === 'formula' && text && !text.includes('$')) text = '$' + text + '$';
  if (!text) return node;
  if (!preservesHandoutFacts(block.text, text)) return null;
  // A short, self-contained topic often arrives as one paragraph:
  // introduction, definition, notation. Split only at sentence boundaries
  // outside math, leaving the words and order untouched.
  const standalone =
    edit.heading &&
    block.role === 'body' &&
    text.length >= 240 &&
    !text.includes('\n') &&
    !block.displayMath;
  if (standalone) {
    const parts = text.split('$');
    const separated = parts
      .map((s, i) => (i % 2 ? s : s.replace(/(?<=[a-z]{3}\.)\s+(?=[A-Z][a-z]+\s)/g, '\n')))
      .join('$');
    if (separated.split('\n').length <= 4) text = separated;
  }
  const lines = text
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (lines.length > 12) return null;
  const output: Element[] = [];
  for (const [i, line] of lines.entries()) {
    const p = node.ownerDocument.createElementNS(w, 'w:p');
    const display = /^\$[^$]+\$[.,。]?$/u.test(line);
    if (!rich(p, line)) return null;
    const part: Block = { role: i ? 'body' : block.role, text: line, displayMath: display };
    const [layout] = planHandout([part]);
    if (!i) {
      const pr = child(node, 'pPr');
      if (pr) p.prepend(pr.cloneNode(true));
      const space = child(pr, 'spacing');
      layout.before = Number(space?.getAttributeNS(w, 'before') || 0);
      layout.after = Number(space?.getAttributeNS(w, 'after') || 0);
    } else layout.before = standalone ? 300 : 140;
    if (display) {
      layout.before = Math.max(180, layout.before);
      layout.after = 180;
    }
    if (i + 1 < lines.length) layout.keepNext = lines.length <= 5 || /[:：]$/.test(line);
    format(p, part, layout);
    output.push(p);
  }
  if (!output.length) return null;
  node.replaceWith(...output);
  return output.at(-1)!;
}

function grid(anchor: Element, rows: string[][], inline = false) {
  const table = anchor.ownerDocument.createElementNS(w, 'w:tbl');
  const pr = element(table, 'tblPr');
  element(pr, 'tblW', { w: 9360, type: 'dxa' });
  const borders = element(pr, 'tblBorders');
  for (const name of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'])
    element(borders, name, { val: 'single', sz: 5, color: 'BED1DF' });
  const columns = element(table, 'tblGrid');
  const worksheet = rows.length === 9 && rows.slice(1).every((r) => r.at(-1) === '');
  const weights = rows[0].map((_, j) =>
    Math.min(17, Math.max(5, ...rows.map((row) => row[j].replace(/\\[a-z]+/gi, 'x').length))),
  );
  if (inline) weights.splice(0, 2, 2, 1);
  const total = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((n) => Math.floor((n / total) * 9360));
  for (const width of widths) element(columns, 'gridCol', { w: width });
  for (const [i, row] of rows.entries()) {
    const tr = element(table, 'tr');
    const trPr = element(tr, 'trPr');
    element(trPr, 'cantSplit');
    element(trPr, 'trHeight', { val: i ? (worksheet ? 900 : 700) : 580, hRule: 'atLeast' });
    if (!i) element(trPr, 'tblHeader');
    for (const [j, value] of row.entries()) {
      const tc = element(tr, 'tc'),
        tcPr = element(tc, 'tcPr');
      element(tcPr, 'tcW', { w: widths[j], type: 'dxa' });
      if (!i) element(tcPr, 'shd', { fill: 'E7F0F8', val: 'clear' });
      element(tcPr, 'vAlign', { val: 'center' });
      const p = element(tc, 'p');
      if (!rich(p, inline && !i && !j ? 'Statement' : value)) return null;
      const block: Block = { text: value, role: 'body' };
      format(p, block, planHandout([block])[0], true);
      property(props(p), 'jc', { val: 'center' });
      if (i === 0 || (rows.length <= 9 && i < rows.length - 1)) property(props(p), 'keepNext');
    }
  }
  anchor.after(table);
  return table;
}

function writingSpace(anchor: Element, count: number) {
  let previous = anchor;
  for (let i = 0; i < count; i++) {
    const p = anchor.ownerDocument.createElementNS(w, 'w:p');
    const pr = props(p);
    if (i + 1 < count && count <= 8) property(pr, 'keepNext');
    const border = property(pr, 'pBdr');
    for (const side of ['bottom', 'between'])
      property(border, side, { val: 'single', sz: 4, space: 0, color: 'C5D6E3' });
    property(pr, 'spacing', { before: 0, after: 0, line: 570, lineRule: 'exact' });
    element(element(p, 'r'), 't').textContent = '\u00a0';
    previous.after(p);
    previous = p;
  }
  return previous;
}

// Commit an entire image region or leave the original for embedPictures.
// No new model input is needed, and a failed conversion cannot lose a row.
function restoreEquations(node: Element, block: ImportedParagraph, lines: number) {
  const rows = block.artLines;
  if (!block.picture || !rows?.length) return;
  const source = rows.map((r) => r.text);
  const truth = !lines && truthGrid(source);
  if (truth) {
    const table = grid(node, truth);
    if (table) {
      node.remove();
      return table;
    }
  }
  const predicates = predicateRows(source);
  if (predicates && predicates.length === lines) {
    const table = grid(
      node,
      [['Statement', 'Truth value'], ...predicates.map((s) => [s, ''])],
      true,
    );
    if (table) {
      node.remove();
      return table;
    }
  }
  const output: Element[] = [];
  for (const [j, row] of rows.entries()) {
    const text = row.equation;
    if (!text) return;
    const p = node.ownerDocument.createElementNS(w, 'w:p');
    if (!rich(p, text)) return;
    const part: Block = { role: 'body', text, displayMath: text.startsWith('$') };
    const [layout] = planHandout([part]);
    layout.before = j ? 100 : 140;
    layout.after = 100;
    layout.keepNext = j < rows.length - 1 || !!child(child(node, 'pPr'), 'keepNext');
    layout.page = !j && !!child(child(node, 'pPr'), 'pageBreakBefore');
    format(p, part, layout);
    output.push(p);
  }
  node.replaceWith(...output);
  return output.at(-1);
}

// Use the final Word runs, including answer lines, tables and pictures.
// Never coalesce an author-specified break, a section boundary or a chapter.
function balancePages(
  body: Element,
  pinned: Set<Element>,
  writingEnds: Set<Element>,
  splitBefore?: Map<Element, number>,
) {
  const groups: {
    start: Element;
    height: number;
    after: number;
    pinned: boolean;
    cuts: { node: Element; at: number; priority: number }[];
  }[] = [];
  for (const p of body.children) {
    if (p.localName === 'sectPr') continue;
    const pr = child(p, 'pPr');
    if (!groups.length || child(pr, 'pageBreakBefore')) {
      groups.push({
        start: p,
        cuts: [],
        height: 0,
        after: 0,
        pinned: pinned.has(p) || child(pr, 'shd')?.getAttributeNS(w, 'fill') === '0872B8',
      });
    }
    const group = groups.at(-1)!;
    const priority = splitBefore?.get(p);
    if (priority) group.cuts.push({ node: p, at: group.height, priority });
    if (pinned.has(p) || child(pr, 'sectPr') || p.getElementsByTagNameNS(w, 'br').length)
      group.height = Infinity;
    if (p.localName === 'tbl') {
      const prev = p.previousElementSibling;
      if (prev?.localName === 'p' && !pinned.has(prev) && !pinned.has(p)) {
        const gap = child(child(prev, 'pPr'), 'spacing');
        if (gap)
          gap.setAttributeNS(
            w,
            'w:after',
            String(Math.max(240, Number(gap.getAttributeNS(w, 'after')))),
          );
        group.height += 12;
      }
      const heights = Array.from(p.getElementsByTagNameNS(w, 'trHeight'));
      group.height += heights.length
        ? heights.reduce((n, tr) => n + Number(tr.getAttributeNS(w, 'val')) / 20, 0)
        : Infinity;
      continue;
    }
    const space = child(pr, 'spacing');
    const pt = (key: string) => Number(space?.getAttributeNS(w, key) || 0) / 20;
    const extent = p.getElementsByTagNameNS(
      'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
      'extent',
    )[0];
    let width = 0;
    for (const run of p.getElementsByTagNameNS('*', 't')) {
      for (const c of run.textContent || '') width += c.charCodeAt(0) > 255 ? 12 : 6.35;
    }
    const lines = Math.max(1, Math.ceil(width / 460));
    const height = extent
      ? Number(extent.getAttribute('cy')) / 12700 + 5
      : lines * (pt('line') || 26);
    group.height += height + Math.max(group.after, pt('before'));
    group.after = pt('after');
  }
  // Split overlong slide topics at a new question, a definition boundary
  // or a change of variables. Reconsider the remainder with the next topic.
  if (splitBefore) {
    let changed = false;
    for (const group of groups) {
      if (group.height < 600 || !Number.isFinite(group.height)) continue;
      const cuts = group.cuts.filter((c) => c.at > 230 && c.at < 565 && group.height - c.at > 175);
      const score = (c: (typeof cuts)[number]) =>
        Math.abs(group.height / 2 - c.at) - c.priority * 80;
      const cut = cuts.sort((a, b) => score(a) - score(b))[0];
      if (!cut) continue;
      property(props(cut.node), 'pageBreakBefore');
      const previous = cut.node.previousElementSibling;
      if (previous?.localName === 'p') child(child(previous, 'pPr'), 'keepNext')?.remove();
      changed = true;
    }
    if (changed) {
      balancePages(body, pinned, writingEnds);
      return;
    }
  }
  const joined = new Set(joinShortPages(groups));
  for (const i of joined) {
    const pr = props(groups[i].start);
    child(pr, 'pageBreakBefore')?.remove();
    child(pr, 'spacing')?.setAttributeNS(w, 'w:before', '480');
  }
  // Turn spare space on a standalone short exercise into writing space.
  // Do not extend a question into the next topic or grow a merged page.
  for (const [i, group] of groups.entries()) {
    if (joined.has(i) || joined.has(i + 1) || group.height >= 360) continue;
    const last =
      groups[i + 1]?.start.previousElementSibling ?? child(body, 'sectPr')?.previousElementSibling;
    if (!last || !writingEnds.has(last)) continue;
    const extra = Math.min(7, Math.floor((455 - group.height) / 28.5));
    if (extra > 0) writingSpace(last, extra);
  }
}

export async function planWithAI(nodes: Element[], blocks: Block[], options: OrganizeOptions) {
  if (options.slides) return () => renderSlides(nodes, blocks, options.separateTopics);
  // In Word, a non-monospace set identity can look like an assignment.
  // Keep actual source code locked, including paragraphs with a code style.
  for (const [i, block] of blocks.entries()) {
    if (
      block.role === 'code' &&
      /^[A-Z]\s*=/.test(block.text) &&
      /[∈∩∪⊆ℤℕℝ]/.test(block.text) &&
      !nodes[i].getElementsByTagNameNS(w, 'pStyle').length &&
      !Array.from(nodes[i].getElementsByTagNameNS(w, 'rFonts')).some((f) =>
        /menlo|mono|consolas|courier/i.test(f.getAttributeNS(w, 'ascii') ?? ''),
      )
    )
      block.role = 'body';
  }
  const rows = nodes.flatMap((node, i) => sourceBlock(node, blocks[i], i) ?? []);
  if (!rows.some((row) => !row.locked || row.kind !== 'boundary'))
    throw Error('没有可整理的正文，请提供可读文字。');
  const batches = handoutBatches(rows);
  const edits = new Map<number, HandoutEdit>();
  const editable = new Set(rows.filter((row) => !row.locked).map((row) => row.id));
  for (const [i, batch] of batches.entries()) {
    options.signal.throwIfAborted();
    options.progress('AI 正在整理知识点和练习 ' + (i + 1) + ' / ' + batches.length);
    const result = await options.request(batch);
    options.signal.throwIfAborted();
    for (const edit of checkHandoutEdits(batch, result)) {
      const block = blocks[edit.id];
      if (
        editable.has(edit.id) &&
        !edit.text &&
        !block.displayMath &&
        block.role === 'body' &&
        !block.text.includes('$')
      ) {
        const inline = block.text.replace(
          /\b[A-Za-z](?:\s*[∈∩∪⊆⊇∉∨∧]\s*[A-Za-z]\b)+/g,
          (s) => '$' + s + '$',
        );
        if (inline !== block.text) edit.text = inline;
      }
      if (
        edit.kind !== 'keep' &&
        edit.kind !== 'formula' &&
        block.role !== 'title' &&
        block.role !== 'section' &&
        // A complete answer or subquestion needs body typography. The
        // short marker alone gets the coloured, underlined label style.
        !(
          block.role === 'body' &&
          (edit.kind === 'answer' || edit.kind === 'question') &&
          (block.text.length > 35 || /^\([a-z]\)/i.test(block.text))
        )
      )
        block.role = edit.kind;
      edits.set(edit.id, edit);
    }
  }
  // Models sometimes label both the exercise number and the next line as
  // questions. Page breaks and topic headings belong before the number.
  for (const [id, edit] of edits) {
    const prev = blocks[id - 1];
    if (
      prev?.role !== 'question' ||
      !/^(?:exercise|example|question|例题?|练习题?|问题)\s*\d+(?:\.\d+)*[.:：]?$/i.test(prev.text)
    )
      continue;
    if (blocks[id].role === 'question') blocks[id].role = 'body';
    const marker = edits.get(id - 1) ?? {
      id: id - 1,
      kind: 'keep',
      text: '',
      heading: '',
      lines: 0,
      grid: [],
      newPage: false,
    };
    if (!marker.heading) marker.heading = edit.heading;
    if (edit.newPage) marker.newPage = true;
    edit.newPage = false;
    edit.heading = '';
    edits.set(id - 1, marker);
  }
  // Include answer space when deciding whether a new topic can start
  // on this page. Honour explicit starts for theorems and their proofs.
  let used = 0;
  for (const [i, block] of blocks.entries()) {
    const edit = edits.get(i);
    if (edit?.heading && used >= 13 && block.role === 'body') edit.newPage = true;
    if (edit?.newPage || block.explicitBreak || ['title', 'section'].includes(block.role)) used = 0;
    used +=
      Math.max(1, Math.ceil(block.text.length / 65)) +
      (edit?.heading ? 2 : 0) +
      (edit?.lines ?? 0) +
      (edit?.grid.length ?? 0) * 1.5;
  }
  options.progress('正在生成公式、练习表格和书写区…');
  return () => {
    const body = nodes[0].parentElement!;
    const pinned = new Set(
      nodes.filter(
        (node, i) =>
          blocks[i].explicitBreak || node.localName === 'tbl' || blocks[i].role === 'title',
      ),
    );
    const writingEnds = new Set<Element>();
    const rendered = nodes.slice();
    for (const [i, node] of nodes.entries()) {
      const edit = edits.get(i);
      if (node.localName !== 'p') continue;
      const restored =
        edit?.grid.length || edit?.newPage
          ? undefined
          : restoreEquations(node, blocks[i], edit?.lines ?? 0);
      if (restored) {
        rendered[i] = restored;
        if (restored.localName === 'tbl' || !edit) continue;
      }
      if (!edit) continue;
      const block = blocks[i],
        prev = blocks[i - 1];
      const leading =
        prev &&
        (['title', 'section', 'definition', 'answer'].includes(prev.role) ||
          (prev.role === 'question' && block.role !== 'question'));
      const pr = props(restored ?? node);
      const heading = edit.heading.trim();
      const addHeading =
        heading &&
        !['title', 'section', 'boundary'].includes(block.role) &&
        (!leading || (prev?.role === 'title' && block.role === 'question')) &&
        !block.explicitBreak;
      if (edit.newPage && i > 0 && !leading && !block.explicitBreak) {
        property(pr, 'pageBreakBefore');
        const prior = node.previousElementSibling;
        if (prior?.localName === 'p' && !pinned.has(prior))
          child(child(prior, 'pPr'), 'keepNext')?.remove();
      }
      if (addHeading) {
        const title = node.ownerDocument.createElementNS(w, 'w:p');
        element(element(title, 'r'), 't').textContent = heading;
        const topic: Block = { role: 'section', text: heading };
        const [layout] = planHandout([topic]);
        layout.page = !!child(pr, 'pageBreakBefore');
        layout.before = layout.page ? 0 : 360;
        child(pr, 'pageBreakBefore')?.remove();
        format(title, topic, layout);
        node.before(title);
      }
      let anchor = restored ?? rewrite(node, block, edit);
      if (!anchor) {
        options.preserved++;
        // Only typeset original, self-contained math spans when the proposed
        // wording failed the consistency check. Keep the proof verbatim.
        const text = proofLayout(block.text);
        anchor =
          editable.has(i) && !block.text.includes('$') && text !== block.text
            ? (rewrite(node, block, { ...edit, kind: 'keep', text }) ?? node)
            : node;
      }
      rendered[i] = anchor;
      if (!edit.grid.length && !edit.lines) continue;
      const spacing = child(props(anchor), 'spacing');
      spacing?.setAttributeNS(w, 'w:after', '140');
      property(props(anchor), 'keepNext');
      if (edit.grid.length) {
        // For an answer column indexed 1..n, place the original numbered
        // statements in those cells instead of printing a second index.
        const count = edit.grid.length - 1;
        const first = i - count + 1;
        const inline =
          first >= 0 &&
          edit.grid[0].length === 2 &&
          /^(?:no\.?|题号|#)$/i.test(edit.grid[0][0]) &&
          edit.grid
            .slice(1)
            .every(
              ([n, answer], j) =>
                n === String(j + 1) &&
                !answer &&
                editable.has(first + j) &&
                blocks[first + j].text.startsWith(n + '.') &&
                !edits.get(first + j)?.heading &&
                !edits.get(first + j)?.text.includes('\n') &&
                !edits.get(first + j)?.newPage,
            );
        const table = grid(anchor, edit.grid, inline);
        if (table && inline) {
          const cells = Array.from(table.getElementsByTagNameNS(w, 'tc'));
          for (let j = 0; j < count; j++) {
            const statement = rendered[first + j];
            const pr = props(statement);
            property(pr, 'spacing', { before: 60, after: 60, line: 420, lineRule: 'atLeast' });
            if (j < count - 1) property(pr, 'keepNext');
            else child(pr, 'keepNext')?.remove();
            child(cells[2 + j * 2], 'p')!.replaceWith(statement);
          }
        }
        if (table) anchor = table;
        else {
          options.preserved++;
          writingSpace(anchor, Math.max(3, edit.lines));
          continue;
        }
      }
      if (edit.lines) writingEnds.add(writingSpace(anchor, edit.lines));
    }
    return () => balancePages(body, pinned, writingEnds);
  };
}
// Visual batches have already been transcribed by the model. Render the
// structured result once; passing it through the text editor would allow
// a second rewrite of handwritten mathematics.
function renderSlides(nodes: Element[], blocks: Block[], separateTopics = false) {
  const body = nodes[0].parentElement!;
  const splitBefore = new Map<Element, number>();
  // Keep short derivations with their lead-in and concluding formula in Word.
  const joined = new Set<number>();
  for (let i = 0; i < blocks.length; i++) {
    if (!blocks[i].displayMath) continue;
    const first = i;
    while (blocks[i + 1]?.displayMath) i++;
    if (i - first > 0 && i - first < 5) {
      for (let j = first; j < i; j++) joined.add(j);
      if (
        blocks[i + 1]?.role === 'body' &&
        blocks[i + 2]?.displayMath &&
        !blocks[i + 3]?.displayMath
      )
        joined.add(i);
    }
  }
  for (const [i, b] of blocks.entries()) {
    if (b.role === 'boundary') continue;
    const node = nodes[i];
    node.replaceChildren();
    if (b.role === 'code') {
      const t = element(element(node, 'r'), 't');
      t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
      t.textContent = b.text;
    } else if (!rich(node, b.text)) throw Error('幻灯片中有公式无法排版，原件已保留。请重试。');
    const layout = planHandout([b])[0];
    const heading = b.role === 'section' || b.role === 'title';
    const marker = ['label', 'answer', 'question'].includes(b.role);
    const next = blocks[i + 1];
    const prev = blocks[i - 1];
    if (b.role === 'question') splitBefore.set(node, 4);
    else if (
      b.role === 'body' &&
      !b.displayMath &&
      (prev?.role === 'definition' ||
        (prev?.displayMath && /^(?:Let\b|Suppose\b|令|设)/i.test(b.text)))
    )
      splitBefore.set(node, 3);
    else if (b.role === 'label') splitBefore.set(node, 1);
    layout.page = i > 0 && heading;
    layout.before =
      b.role === 'code' && prev?.role === 'code'
        ? 0
        : heading
          ? 0
          : marker
            ? 280
            : b.displayMath
              ? 180
              : 140;
    layout.after = heading ? 320 : b.displayMath ? 160 : 0;
    layout.keepLines = true;
    layout.keepNext =
      !!next &&
      next.role !== 'section' &&
      (heading ||
        marker ||
        (b.role === 'code' && next.role === 'code' && blocks[i + 8]?.role !== 'code') ||
        joined.has(i) ||
        next.role === 'boundary' ||
        (next.displayMath && !b.displayMath) ||
        /[:：]$/.test(b.text));
    if (prev?.role === 'question' || prev?.role === 'answer') layout.before = 60;
    format(node, b, layout);
  }
  // A short topic reserves space for its own figures and notes.
  return () => {
    if (!separateTopics) balancePages(body, new Set(), new Set(), splitBefore);
  };
}
