import {
  examPaper,
  examMarksPosition,
  examBodyWidth,
  answerBoxInset,
} from '../problem-bank/ut/paper-size';
import type { NotebookProblemImageAsset } from '../../../../../lib/problem-bank/schema';
import { wordFont } from '../../data/word-defaults';
import { wordDocument, paragraphDocument } from '../../ai/workspace-word';
import { marksText } from '../problem-bank/ut/edition';
import { formatEquationRuns } from '../word-equation-edit';
import { minimumLine } from '../word-cell-math';
import { measureCellSource } from '../word-cell-render';
import { equation } from '../word-insert';
import type { PracticeDraft } from './use-practice-draft';
import { insertAnswerTable, type WordAnswerTable } from './word-table-answer';
import { styledPromptRuns } from './word-prompt-blocks';
import { printedPart, printedPromptBlocks } from './word-printed-prompt';
import { appendWordCode } from './word-prompt-code';
import { promptPictures } from './word-prompt-image';
import { examHeader } from './word-exam-header';
import { isWrittenGrid, writtenNotes } from '../problem-bank/written-grid';

export type WordQuestion = {
  course: string;
  title: string;
  question: string;
  number: number;
  points?: number;
  totalMarks?: number;
  compactChoiceCount?: number;
  images?: NotebookProblemImageAsset[];
  part?: { label: string; prompt: string; images?: NotebookProblemImageAsset[] };
  continuation?: boolean;
  table?: WordAnswerTable;
  answerHint?: string;
  pageHeader?: boolean;
  answerBox?: boolean;
  reserveResponse?: boolean;
  language?: 'zh-CN' | 'en-US';
};

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const tag = 'syntara.practice.question';

// Leave long descriptions the rest of the line. Wrapped text in the final
// column uses a hanging indent, so it stays under its own heading.
function promptTabStops(rows: string[][]) {
  let used = 0;
  return rows[0].slice(1).map((_, column) => {
    const longest = Math.max(
      ...rows.map((row) => {
        const value = row[column].replace(/\*\*|`/g, '');
        return [...value].reduce((width, c) => width + (c.charCodeAt(0) > 255 ? 240 : 144), 0);
      }),
    );
    const available = (examBodyWidth - used) / (rows[0].length - column);
    used += Math.round(Math.min(available, Math.max(1440, longest + 480)));
    return used;
  });
}

export function isWordQuestion(node: Element) {
  if (node.localName !== 'sdt') return false;
  const marker = node.getElementsByTagNameNS(word, 'tag')[0];
  // A nested control must not cause its enclosing answer to be discarded.
  return (
    marker?.getAttributeNS(word, 'val') === tag &&
    (!marker.parentElement || marker.parentElement.parentElement === node)
  );
}

function examPage(
  { body, element: w }: Awaited<ReturnType<typeof wordDocument>>,
  inset: number,
  pageHeader: boolean,
) {
  const { width, height, side, vertical, header } = examPaper;
  const section = Array.from(body.children).find((n) => n.localName === 'sectPr') ?? w('sectPr');
  if (!section.parentNode) body.append(section);
  for (const node of Array.from(section.children)) {
    if (node.localName === 'pgSz' || node.localName === 'pgMar') node.remove();
  }
  const next = Array.from(section.children).find(
    (n) =>
      !['headerReference', 'footerReference', 'footnotePr', 'endnotePr', 'type'].includes(
        n.localName,
      ),
  );
  section.insertBefore(w('pgSz', { w: String(width), h: String(height) }), next ?? null);
  section.insertBefore(
    w('pgMar', {
      top: String(pageHeader ? examPaper.topWithHeader : vertical),
      right: String(side + inset),
      bottom: String(vertical),
      left: String(side + inset),
      header: String(header),
      footer: String(header),
      gutter: '0',
    }),
    next ?? null,
  );
  // A draft with the entire answer deleted still needs an editable paragraph.
  if (body.children.length === 1) body.insertBefore(w('p'), section);
  return section;
}

// The locked body starts with the question. Only the exam title, marks and
// rule repeat on every page, outside the answer editor's block count.
export async function practiceDocument(
  draft: Pick<PracticeDraft, 'word' | 'text'>,
  prompt: WordQuestion,
) {
  const document = draft.word
    ? await wordDocument(draft.word)
    : await paragraphDocument(
        prompt.table
          ? isWrittenGrid(prompt.table.content)
            ? prompt.table.cells[writtenNotes] || '\n\n\n'
            : ''
          : draft.text,
        undefined,
        'answer',
      );
  const { doc, body, zip, element: w } = document;
  for (const child of Array.from(body.children)) if (isWordQuestion(child)) child.remove();
  // Keep the locked answer label and editable lines at the same inset.
  // Only the question itself hangs back out to the paper margins.
  const inset = prompt.answerBox ? answerBoxInset : 0;
  const section = examPage(document, inset, !!prompt.pageHeader);

  const control = w('sdt');
  const properties = w('sdtPr');
  const content = w('sdtContent');
  properties.append(
    w('lock', { val: 'sdtContentLocked' }),
    w('id', { val: '73129418' }),
    w('tag', { val: tag }),
  );
  control.append(properties, content);
  body.prepend(control);

  function paragraph(
    kind: 'heading' | 'question' | 'display' | 'answer' | 'row' = 'question',
    tabStops: number[] = [],
  ) {
    const p = w('p');
    const props = w('pPr');
    const boxedLabel = kind === 'answer' && !!(inset || prompt.reserveResponse || prompt.table);
    const labelInset = boxedLabel ? answerBoxInset : 0;
    if (kind === 'heading' || kind === 'answer') {
      const heading = kind === 'heading';
      props.append(w('keepNext'));
      if (!boxedLabel) {
        const border = w('pBdr');
        border.append(
          w(heading ? 'bottom' : 'top', {
            val: 'single',
            sz: heading ? '7' : '4',
            space: '6',
            color: heading ? '38404C' : 'BAC2CC',
          }),
        );
        props.append(border);
      }
      if (heading || prompt.answerHint) {
        const tabs = w('tabs');
        tabs.append(
          w('tab', { val: 'right', pos: String(examMarksPosition - (labelInset || inset)) }),
        );
        props.append(tabs);
      }
    }
    if (tabStops.length) {
      const tabs = w('tabs');
      for (const pos of tabStops) tabs.append(w('tab', { val: 'left', pos: String(pos) }));
      props.append(tabs);
      const last = String(tabStops.at(-1));
      props.append(w('ind', { left: last, hanging: last }));
    }
    const spaceAfter =
      kind === 'heading' ? (prompt.pageHeader ? 0 : 340) : kind === 'row' ? 40 : 140;
    props.append(
      w('spacing', {
        before: kind === 'answer' ? String(300 + labelInset) : '0',
        after: String(spaceAfter),
        line: '300',
        lineRule: 'auto',
      }),
    );
    const indent = labelInset - inset;
    if (indent && !tabStops.length)
      props.append(w('ind', { left: String(indent), right: String(indent) }));
    if (kind === 'display') props.append(w('jc', { val: 'center' }));
    p.append(props);
    content.append(p);
    return p;
  }

  function text(
    p: Element,
    value: string,
    bold = false,
    size = '24',
    variant: 'body' | 'code' | 'hint' | 'emphasis' = 'body',
  ) {
    const run = w('r');
    const style = w('rPr');
    const font = variant === 'code' ? 'Courier New' : 'Times New Roman';
    style.append(w('rFonts', { ascii: font, hAnsi: font, eastAsia: wordFont }));
    if (bold) style.append(w('b'));
    if (variant === 'hint' || variant === 'emphasis') style.append(w('i'));
    style.append(
      w('color', { val: variant === 'hint' ? '48596B' : '161D28' }),
      w('sz', { val: size }),
    );
    const t = w('t');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = value;
    run.append(style, t);
    p.append(run);
  }

  function appendTab(p: Element) {
    const run = w('r');
    run.append(w('tab'));
    p.append(run);
  }

  function inline(source: string, current?: Element, row?: number) {
    const runs = [...styledPromptRuns(source)];
    // A sequence of formulas can fill the entire line, leaving the full
    // stop by itself. Give separate sentences their own lines on the paper.
    const hasInlineObject = runs.some(
      (r) => r.type === 'code' || (r.type === 'math' && !r.displayMode),
    );
    const separateSentences =
      row === undefined && runs.filter((r) => r.type === 'math' && !r.displayMode).length >= 3;
    for (const part of runs) {
      const bold = row === 0 || part.style === '**';
      if (part.type === 'code') {
        current ??= paragraph();
        text(current, part.value, bold, '21', 'code');
        continue;
      }
      if (part.type === 'text') {
        const value = separateSentences
          ? part.value.replace(/([。！？])(?=\p{Script=Han})/gu, '$1\n')
          : part.value;
        for (const [index, line] of value.split(/\r?\n/).entries()) {
          if (index) current = undefined;
          if (!line) continue;
          current ??= paragraph();
          // SuperDoc groups unspaced Chinese prose into a single word.
          // Keep punctuation attached to the preceding inline object and
          // give the remaining clauses normal break opportunities.
          const prose =
            /^[，。；：！？]/.test(line) || (hasInlineObject && /\p{Script=Han}{12}/u.test(line))
              ? line.replace(/([，。；：！？])(?=\p{Script=Han})/gu, '$1 ')
              : line;
          text(current, prose, bold, '24', part.style === '*' ? 'emphasis' : 'body');
        }
        continue;
      }
      const display = part.displayMode && row === undefined;
      if (display) current = paragraph('display');
      current ??= paragraph();
      const xml = equation(part.value, 'prompt')?.omml;
      const math = xml && new DOMParser().parseFromString(xml, 'application/xml').documentElement;
      if (math && math.localName === 'oMath') {
        const size = part.displayMode ? 14 : 12;
        formatEquationRuns(math, { size });
        // Reserve the painted height before pagination. Otherwise the lower
        // limit of a tall integral can touch the top of the answer frame.
        if (display && globalThis.document?.body) {
          const line = minimumLine(measureCellSource(part.value, 0, size), size, 'auto', 300);
          if (line) {
            const spacing = current.getElementsByTagNameNS(word, 'spacing')[0];
            spacing.setAttributeNS(word, 'w:line', String(line));
            spacing.setAttributeNS(word, 'w:lineRule', 'atLeast');
          }
        }
        current.append(doc.importNode(math, true));
      } else text(current, part.value);
      if (display) current = undefined;
    }
  }

  // Keep numeric observations in the same column as their heading. A tab
  // inside a long label would otherwise shift the entire rest of that row.
  function readOnlyGrid(rows: string[][]) {
    // Repeat the row labels on each strip of a wide data series. Balance
    // the strips to avoid leaving one observation by itself on the last line.
    const count = rows[0].length - 1;
    if (count > 7) {
      const perStrip = Math.ceil(count / Math.ceil(count / 7));
      for (let start = 1; start <= count; start += perStrip)
        readOnlyGrid(rows.map((row) => [row[0], ...row.slice(start, start + perStrip)]));
      return;
    }
    const bodyWidth = examBodyWidth - 2 * inset;
    const grid = w('tblGrid');
    const table = w('tbl');
    const props = w('tblPr');
    const borders = w('tblBorders');
    for (const edge of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'])
      borders.append(w(edge, { val: 'single', sz: '4', color: 'BAC2CC' }));
    props.append(
      w('tblW', { type: 'dxa', w: String(bodyWidth) }),
      borders,
      w('tblLayout', { type: 'fixed' }),
    );
    table.append(props, grid);
    content.append(table);
    // Budget narrow numeric columns separately from headings with long
    // unbreakable words. CJK text can break between characters.
    const weights = rows[0].map((_, column) =>
      Math.max(
        8,
        ...rows.map((row) => {
          const value = row[column].replace(/[$`*]/g, '');
          const longest = Math.max(
            0,
            ...(value.match(/[A-Za-z0-9_-]+/g) ?? []).map((s) => s.length),
          );
          const labelWidth = Array.from(value).reduce(
            (width, c) => width + (c.charCodeAt(0) > 255 ? 2 : 1),
            0,
          );
          return Math.max(longest, column ? 0 : Math.min(20, labelWidth));
        }),
      ),
    );
    const total = weights.reduce((sum, value) => sum + value, 0);
    const positions = [0];
    let used = 0;
    for (const weight of weights) {
      used += weight;
      positions.push(Math.round((bodyWidth * used) / total));
    }
    const widths = rows[0].map((_, i) => String(positions[i + 1] - positions[i]));
    for (const width of widths) grid.append(w('gridCol', { w: width }));
    for (const [index, cells] of rows.entries()) {
      const row = w('tr');
      const tr = w('trPr');
      if (index === 0) tr.append(w('tblHeader'));
      row.append(tr);
      table.append(row);
      for (const [column, value] of cells.entries()) {
        const cell = w('tc');
        const tc = w('tcPr');
        tc.append(w('tcW', { type: 'dxa', w: widths[column] }));
        if (index === 0) tc.append(w('shd', { val: 'clear', fill: 'EFF1F4' }));
        const margins = w('tcMar');
        for (const edge of ['left', 'right']) margins.append(w(edge, { type: 'dxa', w: '72' }));
        tc.append(margins, w('vAlign', { val: 'center' }));
        const p = paragraph('row');
        if (inset) {
          // The table itself already fits between the page's inset margins.
          p.getElementsByTagNameNS(word, 'ind')[0]?.remove();
        }
        inline(value, p, index);
        if (cells.length >= 5) {
          for (const size of Array.from(p.getElementsByTagNameNS(word, 'sz')))
            size.setAttributeNS(word, 'w:val', '21');
        }
        cell.append(tc, p);
        row.append(cell);
      }
    }
  }

  const picture = promptPictures(document);
  const part = printedPart(prompt);
  const grid = prompt.table?.content;
  const setup = grid?.setupCode?.trim().replaceAll('\r\n', '\n');
  // Some multipart imports repeat the whole example in the only row.
  // Keep the locked cell next to its answer. Never infer this from a
  // partial example, an editable column or one of several different rows.
  const printedExample =
    prompt.part && grid?.rows.length === 1
      ? grid.columns.find((column) => column.role === 'given' && column.cellKind === 'code')
      : undefined;
  const inCell =
    printedExample && grid?.rows[0].cells[printedExample.id]?.trimEnd().replaceAll('\r\n', '\n');
  let sharedSetupPrinted = false;
  async function question(label: string, source: string, images?: NotebookProblemImageAsset[]) {
    // Only a label needs its own run. Otherwise let the first block start
    // the body, even for a question beginning with a table or code.
    const first = label ? paragraph() : undefined;
    if (first) text(first, label + (prompt.pageHeader ? '\u00a0\u00a0' : '  '), true);
    const blocks = printedPromptBlocks(source, prompt);
    const tablePrinted = blocks.some((block) => block.kind === 'table');
    for (const [index, block] of blocks.entries()) {
      if (block.kind === 'prose') inline(block.value, index ? undefined : first);
      else if (block.kind === 'code') {
        const example = block.lines.join('\n');
        if (inCell && source === prompt.question && example.trimEnd() === inCell) continue;
        // Only suppress a table's identical setup when the shared stem
        // already printed it on this sheet. A continuation still needs it.
        if (setup && part && example.trim() === setup) {
          if (sharedSetupPrinted && source === part.prompt) continue;
          if (source === prompt.question) sharedSetupPrinted = true;
        }
        appendWordCode(w, content, block.lines, block.language);
      } else if (
        !prompt.table &&
        (prompt.reserveResponse || (prompt.pageHeader && prompt.answerBox))
      ) {
        readOnlyGrid(block.rows);
      } else {
        // Tab stops preserve the answer table's position and the one-block-per-paragraph guard.
        const stops = promptTabStops(block.rows);
        for (const [row, cells] of block.rows.entries()) {
          const p = paragraph('row', stops);
          for (const [column, cell] of cells.entries()) {
            if (column) appendTab(p);
            inline(cell, p, row);
          }
        }
      }
    }
    const figures = images?.filter((image) => image.role !== 'explanation') ?? [];
    for (const image of figures) {
      // A question extracted from a longer exam may keep its original
      // figure number while the extractor restarts the counter at one.
      const generic = /^(?:Figure|图)\s*(\d+)$/i.exec(image.caption ?? '');
      const refs = new Set(
        Array.from(source.matchAll(/(?:\bFigure\s+|图\s*)(\d+)\b/gi), (m) => m[1]),
      );
      const conflict = figures.length === 1 && generic && refs.size === 1 && !refs.has(generic[1]);
      const shown = conflict
        ? { ...image, caption: undefined, alt: image.alt === image.caption ? undefined : image.alt }
        : image;
      paragraph('display').append(await picture(shown, tablePrinted));
      if (shown.caption) inline(shown.caption, paragraph('display'));
    }
  }

  const zh = prompt.language !== 'en-US';
  const heading = paragraph('heading');
  text(heading, prompt.course, true);
  const title = prompt.title && prompt.title !== prompt.course ? prompt.title : '';
  if (title) text(heading, '     ' + title);
  const marks = prompt.totalMarks ?? prompt.points;
  if (marks) {
    appendTab(heading);
    const label = prompt.totalMarks
      ? zh
        ? `[全题 ${marks} 分]`
        : `[Total: ${marks} ${marks === 1 ? 'mark' : 'marks'}]`
      : marksText(marks, zh);
    text(heading, label, true);
  }
  if (prompt.pageHeader) await examHeader(document, section, heading);
  // The exam ribbon already shows the current question. Retain only the
  // subpart labels on the page and keep inline chat practice numbered.
  const number = prompt.pageHeader ? '' : prompt.number + '.';
  if (!prompt.continuation || !part) {
    // Some exam imports also include the page's score in the stem. Preserve
    // part-specific marks and remove only an exact repeat of the header.
    const score =
      prompt.pageHeader && !part && marks
        ? /^[(（](\d+(?:\.\d+)?)\s*(?:points?|marks?|分)[)）]\s*(?=\S)/i.exec(prompt.question)
        : null;
    const source =
      score && Number(score[1]) === marks
        ? prompt.question.slice(score[0].length)
        : prompt.question;
    await question(number, source, prompt.images);
  }
  if (part) {
    const prefix = prompt.continuation && number ? number + ' ' : '';
    await question(prefix + '(' + part.label + ')', part.prompt, part.images);
  }
  const answer = paragraph('answer');
  text(answer, zh ? '作答' : 'Answer', true, '22');
  if (prompt.answerHint) {
    appendTab(answer);
    text(answer, prompt.answerHint, false, '22', 'hint');
  }
  if (prompt.reserveResponse) {
    // Word keeps the answer heading with the space for interactive controls,
    // moving them to the next A4 page together on longer questions.
    const space = paragraph();
    const spacing = space.getElementsByTagNameNS(word, 'spacing')[0];
    // Short, single-line options can still fit below a graph. Keep the
    // larger reservation for rich or wrapping options and other controls.
    const lines = prompt.compactChoiceCount;
    const height = lines ? Math.min(6000, 600 + 840 * lines) : 6000;
    spacing.setAttributeNS(word, 'w:line', String(height));
    spacing.setAttributeNS(word, 'w:lineRule', 'exact');
    for (const node of Array.from(body.children))
      if (node !== control && node.localName === 'p') node.remove();
  }
  if (prompt.table)
    await insertAnswerTable(document, prompt.table, examBodyWidth, !!draft.word, picture);

  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return {
    source: await zip.generateAsync({ type: 'blob' }),
    // The editor extracts one text block per cell paragraph, including
    // those nested in a locked prompt grid before the first answer line.
    promptParagraphs: content.getElementsByTagNameNS(word, 'p').length,
  };
}
