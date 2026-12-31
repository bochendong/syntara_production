import { bindFields, saveBlankFields, saveGridFields, type BankFields } from './word-fill-bindings';
import { tableCellKey, isTableAnswerCell } from '../../../../../lib/problem-bank/table-problem';
import { originalFile, wordNodes } from './word-bytes';
import type { WordIndex, ProblemWord } from '../../../../../lib/problem-bank/word-source';
import { readAnswerSize } from '../../../../../lib/word-answer-size';
import { answerFrameHeight } from '../../data/handout-layout';
import { isFill, type WordQuestion } from '../../../../../lib/word-question';
import { insertAnswerTable } from '../chat-rich/word-table-answer';
import { answerColumnOffset } from './written-grid';
import { promptPictures } from '../chat-rich/word-prompt-image';
import type {
  NotebookProblemImageAsset,
  NotebookProblemPublicTable,
  NotebookProblemGradingTable,
} from '../../../../../lib/problem-bank/schema';
import { wordDocument } from '../../ai/workspace-word';
import { choiceRanges, paragraphKey } from '../../data/choice-rows';
import { embeddedWordImages, wordAnswerBody } from '../chat-rich/word-answer';
import { styledPromptRuns } from '../chat-rich/word-prompt-blocks';
import { equation } from '../word-insert';

type Json = Record<string, unknown>;
type Piece = Json & {
  type: string;
  stem?: string;
  stemTemplate?: string;
  options?: Array<{ id: string; label: string }>;
  selectionMode?: string;
  assets?: { images: NotebookProblemImageAsset[] };
};
type Part = { label: string; content: Piece; points?: number };
type Key = { label: string; grading: Json };
const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const w14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
const structureError = '小问或选项的位置已变化。请撤销分隔段落的修改，避免答案错位。';
function field(piece: Piece) {
  return piece.type === 'fill_blank' ? 'stemTemplate' : 'stem';
}
function referenceKey(type: string) {
  if (type === 'proof') return 'referenceProof';
  if (type === 'code') return 'solutionCode';
  if (type === 'short_answer' || type === 'calculation') return 'referenceAnswer';
}
function segments(content: Json, grading: Json) {
  const keys = (grading.parts ?? []) as Key[];
  return [
    { piece: content as Piece, grade: grading, label: '', points: 0 },
    ...((content.parts ?? []) as Part[]).map((part) => ({
      piece: part.content,
      grade: keys.find((k) => k.label === part.label)?.grading ?? {},
      label: part.label,
      points: part.points ?? 0,
    })),
  ];
}

// Only the public question is put on the page. Keys live in the same out-of-band
// WordChoice model as handouts. Paragraph ids, never the displayed A/B labels,
// associate the edited answers with the original grading and translation ids.
export async function problemWordFile(content: Json, grading: Json, template?: File) {
  const tableEnds: string[] = [];
  const bindings = new Map<string, BankFields>();
  const sheet = await wordDocument(template);
  const picture = promptPictures(sheet);
  const { body, doc, zip, element: w } = sheet;
  const section = Array.from(body.children).find((n) => n.localName === 'sectPr') ?? w('sectPr');
  for (const node of Array.from(body.children)) node.remove();
  body.append(section);
  let serial = 0x31000000;
  const rows: WordQuestion[] = [];
  const anchor = (p: Element) =>
    p.setAttributeNS(w14, 'w14:paraId', (++serial).toString(16).toUpperCase());
  function paragraph(line: string, kind: 'stem' | 'heading' | 'option' | 'literal' = 'stem') {
    const p = w('p');
    anchor(p);
    const props = w('pPr');
    props.append(
      w('spacing', {
        before: kind === 'heading' ? '200' : '0',
        after: '120',
        line: '360',
        lineRule: 'auto',
      }),
    );
    if (kind === 'option') props.append(w('ind', { left: '930', right: '210' }));
    if (kind === 'heading') props.append(w('keepNext'));
    p.append(props);
    const runs =
      kind === 'heading' || kind === 'literal'
        ? [{ type: 'text' as const, value: line, style: '' }]
        : styledPromptRuns(line);
    for (const run of runs) {
      if (run.type === 'math') {
        const math = equation(run.value, 'prompt')?.omml;
        if (math) {
          const node = new DOMParser().parseFromString(math, 'application/xml').documentElement;
          if (node.localName === 'oMath') {
            p.append(doc.importNode(node, true));
            continue;
          }
        }
      }
      const r = w('r'),
        rp = w('rPr'),
        text = w('t');
      if (run.style === '**') rp.append(w('b'));
      if (run.style === '*') rp.append(w('i'));
      if (kind === 'heading') rp.append(w('b'), w('color', { val: '205BB8' }));
      if (run.type === 'code' || kind === 'literal')
        rp.append(w('rFonts', { ascii: 'Courier New', hAnsi: 'Courier New' }));
      text.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
      text.textContent = run.type === 'math' ? '$' + run.value + '$' : run.value;
      r.append(rp, text);
      p.append(r);
    }
    body.insertBefore(p, section);
    return p;
  }
  function write(source: string, option = false) {
    let fenced = false;
    const blocks = source.split(/\r?\n/).map((line) => {
      const boundary = /^\s*(?:```|~~~)/.test(line);
      const p = paragraph(line, boundary || fenced ? 'literal' : option ? 'option' : 'stem');
      if (boundary) fenced = !fenced;
      return p;
    });
    return { id: paragraphKey(blocks[0]), source, initial: markdown(blocks) };
  }
  const pieces = [];
  for (const { piece, label, grade, points } of segments(content, grading)) {
    const heading = label ? paragraph('小问 (' + label + ')', 'heading') : null;
    const stem = write(piece[field(piece)] ?? '');
    // The same image renderer as practice may resize/re-encode the source.
    // Keep the asset ids and original bytes across repeated editor saves.
    const figures = [];
    for (const asset of piece.assets?.images ?? []) {
      if (asset.role === 'explanation' || !asset.src.startsWith('data:image/')) continue;
      if (
        piece.type === 'table' &&
        (piece as NotebookProblemPublicTable).rows.some((row) =>
          Object.values(row.cells).some((value) => value.includes('](' + asset.id + ')')),
        )
      )
        continue;
      const run = await picture(asset);
      const p = paragraph('');
      p.append(run);
      const [file] = await embeddedWordImages(zip, wordAnswerBody(p, 'handout').ids);
      figures.push({ id: asset.id, rendered: await imageUrl(file) });
    }
    const options = (piece.type === 'choice' ? (piece.options ?? []) : []).map((option) => ({
      ...write(option.label, true),
      option,
    }));
    const answerSize = readAnswerSize(piece.handoutAnswerSize);
    const key = referenceKey(piece.type);
    if (key) {
      const after = paragraph('');
      const space = Math.max(
        piece.type === 'code' || !answerSize || answerSize === 'auto' ? 240 : 0,
        answerFrameHeight(answerSize ?? 'auto', 864) + 24,
      );
      after
        .getElementsByTagNameNS(word, 'spacing')[0]
        .setAttributeNS(word, 'w:before', String(space * 15));
      rows.push(bindQuestion({ piece, grade, points }, stem.id, paragraphKey(after), options));
    } else if (piece.type === 'choice') {
      rows.push(
        bindQuestion({ piece, grade, points }, stem.id, paragraphKey(paragraph('')), options),
      );
    }
    let grid;
    if (piece.type === 'table') {
      const content = piece as NotebookProblemPublicTable;
      const table = await insertAnswerTable(
        sheet,
        { content, cells: {}, authoring: true },
        9360,
        false,
        picture,
      );
      grid = tableCells(table, content).map((row) =>
        row.map((cell) => {
          const p = cell.getElementsByTagNameNS(word, 'p')[0];
          if (!p) throw Error(structureError);
          anchor(p);
          return { id: paragraphKey(p), value: cellText(cell) };
        }),
      );
    }
    if (grid || piece.type === 'fill_blank') {
      const after = paragraphKey(paragraph(''));
      if (grid) tableEnds.push(after);
      rows.push(bindFields(bindings, piece, grade, stem.id, after, grid));
    }
    pieces.push({ label, heading: heading && paragraphKey(heading), stem, options, grid, figures });
  }
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  const file = new File(
    [await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })],
    '题目.docx',
    { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  );
  return { file, pieces, rows, tableEnds, bindings };
}

function tableCells(table: Element, content: NotebookProblemPublicTable) {
  const offset = answerColumnOffset(content);
  const rows = Array.from(table.children).filter((n) => n.localName === 'tr');
  if (
    rows.length !== content.rows.length + 1 ||
    ['tbl', 'vMerge', 'hMerge'].some((tag) => table.getElementsByTagNameNS(word, tag).length)
  )
    throw Error(structureError);
  return rows.map((row) => {
    const cells = Array.from(row.children).filter((n) => n.localName === 'tc');
    if (cells.length !== content.columns.length + offset) throw Error(structureError);
    return cells.slice(offset);
  });
}
function cellText(cell: Element) {
  return wordAnswerBody(cell, 'handout').text;
}

function markdown(blocks: Element[], imageIds: string[] = []) {
  let literal = false;
  const read = (n: Element): string => {
    const children = () => Array.from(n.children, read).join('');
    switch (n.localName) {
      case 'drawing':
        wordAnswerBody(n, 'handout', imageIds);
        return '';
      case 'oMath':
        return wordAnswerBody(n, 'handout').text;
      case 't':
        return n.textContent ?? '';
      case 'tab':
        return '\t';
      case 'cr':
      case 'br':
        return '\n';
      case 'del':
      case 'moveFrom':
      case 'instrText':
        return '';
      case 'r': {
        const value = children();
        if (!value.trim()) return value;
        const on = (key: string) => {
          const tag = n.getElementsByTagNameNS(word, key)[0];
          return tag && !['0', 'false', 'off'].includes(tag.getAttributeNS(word, 'val') ?? '');
        };
        const font = n.getElementsByTagNameNS(word, 'rFonts')[0]?.getAttributeNS(word, 'ascii');
        if (!literal && font === 'Courier New' && !value.includes('`')) return '`' + value + '`';
        const mark = on('b') ? '**' : on('i') ? '*' : on('strike') ? '~~' : '';
        return mark
          ? value.replace(
              /^(\s*)([\s\S]*?)(\s*)$/,
              (_, start, v, end) => start + mark + v + mark + end,
            )
          : value;
      }
      case 'tbl': {
        const rows = Array.from(n.children)
          .filter((c) => c.localName === 'tr')
          .map((row) =>
            Array.from(row.children)
              .filter((c) => c.localName === 'tc')
              .map((c) => read(c).trim().replaceAll('|', '\\|')),
          );
        if (!rows.length) return '';
        rows.splice(
          1,
          0,
          rows[0].map(() => '---'),
        );
        return rows.map((row) => '| ' + row.join(' | ') + ' |').join('\n');
      }
      default:
        return n.localName.endsWith('Pr') ? '' : children();
    }
  };
  return blocks
    .map((node) => {
      const boundary = /^\s*(?:```|~~~)/.test(node.textContent ?? '');
      const open = literal;
      if (boundary) literal = true;
      const text = read(node);
      if (boundary) literal = !open;
      return text;
    })
    .join('\n')
    .trim();
}

function imageUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(Error('无法读取题图。'));
    r.readAsDataURL(file);
  });
}
async function syncImages(
  piece: Piece,
  files: File[],
  figures: { id: string; rendered: string }[],
) {
  if (!files.length && !figures.length) return [];
  const sources = await Promise.all(files.map(imageUrl));
  const images = (piece.assets?.images ?? []).filter((asset) => {
    const shown = figures.find((f) => f.id === asset.id);
    if (!shown || sources.includes(shown.rendered)) return true;
    if (piece.type === 'fill_blank') throw Error('请保留填空题原有题图，避免空位错位。');
    return false;
  });
  for (const [i, src] of sources.entries()) {
    if (figures.some((f) => f.rendered === src) || images.some((image) => image.src === src))
      continue;
    if (images.length >= 8 || src.length > 8000000)
      throw Error('题图过多或过大，请缩小图片后再保存。');
    images.push({ id: crypto.randomUUID(), role: 'question', src, mimeType: files[i].type });
  }
  piece.assets = { ...piece.assets, images };
  return sources.map(
    (src) =>
      figures.find((f) => f.rendered === src)?.id ?? images.find((image) => image.src === src)!.id,
  );
}

export async function readProblemWord(
  source: Awaited<ReturnType<typeof problemWordFile>>,
  file: Blob,
  rows: WordQuestion[],
  content: Json,
  grading: Json,
  index?: WordIndex,
) {
  const { body, zip } = await wordDocument(file);
  const nodes = wordNodes(body);
  // Bank fields use cell addresses and {{id}} rather than handout markers.
  const ranges = choiceRanges(
    nodes,
    rows.filter((q) => !source.bindings.has(q.stem)),
  );
  const ids = nodes.map(paragraphKey);
  const draft = structuredClone({ content, grading });
  if (content.type === 'multipart') {
    const keys = (draft.grading.parts ?? []) as Key[];
    draft.grading.parts = (draft.content.parts as Part[]).map(
      ({ label, content }) =>
        keys.find((k) => k.label === label) ?? { label, grading: { type: content.type } },
    );
  }
  const parts = segments(draft.content, draft.grading);
  if (parts.length !== source.pieces.length || rows.length !== source.rows.length)
    throw Error(structureError);
  const starts = source.pieces.map(({ heading }) => (heading ? ids.indexOf(heading) : 0));
  for (const [i, { piece, grade, label }] of parts.entries()) {
    const original = source.pieces[i],
      start = starts[i],
      end = starts[i + 1] ?? nodes.length;
    if (original.label !== label || start < 0 || end <= start) throw Error(structureError);
    if (
      original.heading &&
      markdown([nodes[start]]) !== '**小问 (' + label + ')**' &&
      nodes[start].textContent?.trim() !== '小问 (' + label + ')'
    )
      throw Error(structureError);
    const first = start + (original.heading ? 1 : 0);
    const range = ranges.find((r) => r.q.stem === original.stem.id);
    const images: string[] = [];
    const key = referenceKey(piece.type);
    if (key || piece.type === 'choice') {
      if (
        !range ||
        range.start < first ||
        range.end >= end ||
        nodes
          .slice(range.end, end)
          .some((n) => n.localName !== 'p' || n.getElementsByTagNameNS(word, 'drawing').length)
      )
        throw Error(structureError);
      if (range.q.answerSize) piece.handoutAnswerSize = range.q.answerSize;
    }
    let stop = range?.optionStarts[0] ?? range?.end ?? end;
    const bound = source.bindings.get(original.stem.id);
    const fill = bound && rows.find((q) => q.stem === original.stem.id);
    const inline = fill && isFill(fill) ? fill : undefined;
    if (
      bound &&
      (!inline ||
        inline.kind !== (original.grid ? 'table' : 'fill') ||
        ids.indexOf(inline.stem) < first ||
        ids.indexOf(inline.stem) >= end)
    )
      throw Error(structureError);
    const after = inline?.after ? ids.indexOf(inline.after) : undefined;
    if (after !== undefined) {
      if (after <= first || after >= end) throw Error(structureError);
      stop = after;
    }
    if (original.grid && inline) {
      const content = piece as NotebookProblemPublicTable;
      const table = nodes
        .slice(first, stop)
        .reverse()
        .find((n) => n.localName === 'tbl');
      const invalid = '表格题的行列或答题格发生变化，请撤销结构修改后再保存。';
      if (!table) throw Error(invalid);
      stop = nodes.indexOf(table);
      const offset = answerColumnOffset(content);
      const fields = new Set(inline.fields.map((f) => f.id));
      for (const [r, row] of tableCells(table, content).entries()) {
        for (const [c, cell] of row.entries()) {
          const previous = original.grid[r][c];
          const column = content.columns[c];
          const value = cellText(cell);
          const p = cell.getElementsByTagNameNS(word, 'p')[0];
          if (!p || paragraphKey(p) !== previous.id) throw Error(invalid);
          if (!r) {
            if (value !== previous.value) column.header = value;
            continue;
          }
          const data = content.rows[r - 1];
          const wasAnswer = isTableAnswerCell(column, data.id);
          if (fields.has(tableCellKey(data.id, column.id))) {
            if (value || cell.getElementsByTagNameNS(word, 'drawing').length)
              throw Error('答题格内含有正文或图片，请撤销该修改，再点击答题格输入标准答案。');
            if (!wasAnswer) delete data.cells[column.id];
          } else if (wasAnswer || value !== previous.value) data.cells[column.id] = value;
        }
      }
      saveGridFields(content, grade as NotebookProblemGradingTable, inline);
      if (answerColumnOffset(content) !== offset) throw Error('请保留题目原有的编号列。');
    }
    if (inline?.answerSize) piece.handoutAnswerSize = inline.answerSize;
    const text = markdown(nodes.slice(first, stop), images);
    if (!text && original.stem.initial) throw Error('题干不能为空。');
    if (text !== original.stem.initial) piece[field(piece)] = text;
    if (piece.type === 'fill_blank' && inline)
      saveBlankFields(piece, grade, inline, text, original.stem.initial);
    if (key) {
      if (
        !range ||
        !isFill(range.q) ||
        range.q.kind !== (piece.type === 'code' ? 'code' : 'short_answer')
      )
        throw Error(structureError);
      const answer = range.q.fields[0].answer;
      if (answer !== undefined) grade[key] = answer;
      else delete grade[key];
      if (
        piece.type === 'code' &&
        (range.q.starterCode !== undefined || piece.starterCode !== undefined)
      )
        piece.starterCode = range.q.starterCode ?? '';
    } else if (piece.type === 'choice') {
      if (!range || isFill(range.q)) throw Error(structureError);
      const { q, optionStarts } = range;
      const assigned = new Set(original.options.map((o) => o.option.id));
      const answers: string[] = [];
      piece.options = q.options.map((id, index) => {
        const prev = original.options.find((o) => o.id === id);
        const value = markdown(
          nodes.slice(optionStarts[index], optionStarts[index + 1] ?? range.end),
          images,
        );
        if (!value) throw Error('请补全选择题选项。');
        let key = prev?.option.id;
        if (!key) {
          const letters = original.options.every((o) => /^[a-l]$/.test(o.option.id))
            ? 'abcdefghijkl'
            : 'ABCDEFGHIJKL';
          const preferred = letters[index];
          key =
            preferred && !assigned.has(preferred)
              ? preferred
              : (Array.from(letters).find((k) => !assigned.has(k)) ?? id);
          assigned.add(key);
        }
        if (q.answers?.includes(id)) answers.push(key);
        return {
          ...prev?.option,
          id: key,
          label: prev && value === prev.initial ? prev.source : value,
        };
      });
      piece.selectionMode = q.multiple ? 'multiple' : 'single';
      if (!answers.length) throw Error('请在「题目」中设置正确选项。');
      grade.correctOptionIds = answers;
    }
    const figures = await syncImages(
      piece,
      await embeddedWordImages(zip, images),
      original.figures,
    );
    index?.parts.push({
      type: piece.type,
      optionIds: piece.options?.map((o) => o.id) ?? [],
      label,
      start,
      stop,
      stem: range?.start ?? (inline ? ids.indexOf(inline.stem) : first),
      after: range?.end ?? after,
      options: range?.optionStarts ?? [],
      figures,
    });
  }
  return draft;
}

function bindQuestion(
  { piece, grade, points }: { piece: Piece; grade: Json; points: number },
  stemId: string,
  after: string,
  options: { id: string; option: { id: string } }[],
): WordQuestion {
  const answerSize = readAnswerSize(piece.handoutAnswerSize);
  const key = referenceKey(piece.type);

  if (key) {
    return {
      kind: piece.type === 'code' ? 'code' : 'short_answer',
      stem: stemId,
      after,
      answerSize,
      points: points || 1,
      fields: [
        {
          id: '1',
          points: points || 1,
          answer: typeof grade[key] === 'string' ? grade[key] : undefined,
        },
      ],
      starterCode: typeof piece.starterCode === 'string' ? piece.starterCode : undefined,
    };
  } else if (piece.type === 'choice') {
    const correct = Array.isArray(grade.correctOptionIds) ? grade.correctOptionIds : [];
    return {
      answerSize,
      stem: stemId,
      options: options.map((o) => o.id),
      multiple: piece.selectionMode === 'multiple',
      answers: options.filter((o) => correct.includes(o.option.id)).map((o) => o.id),
      points: points || 1,
      after,
    };
  }

  throw Error(structureError);
}

export async function saveProblemWord(
  source: Awaited<ReturnType<typeof problemWordFile>>,
  file: Blob,
  rows: WordQuestion[],
  content: Json,
  grading: Json,
) {
  if (file.size > 10 * 1024 * 1024) throw Error('题目 Word 文件超过 10 MB，请压缩图片。');
  const index: WordIndex = { version: 1, parts: [] };
  const next = await readProblemWord(source, file, rows, content, grading, index);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 32768)
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
  return { ...next, wordFile: { index, docx: btoa(chunks.join('')) } };
}

// Only rebuild editor bindings. Never serialize the XML or synthesize a new page.
export async function openProblemWord(
  saved: ProblemWord,
  content: Json,
  grading: Json,
): ReturnType<typeof problemWordFile> {
  const file = originalFile(saved);
  const { body, zip } = await wordDocument(file);
  const nodes = wordNodes(body);
  const idAt = (i: number) => {
    if (!nodes[i]) throw Error(structureError);
    return paragraphKey(nodes[i]);
  };
  const tableEnds: string[] = [];
  const bindings = new Map<string, BankFields>();
  const pieces = [],
    rows: WordQuestion[] = [];
  const all = segments(content, grading);
  if (all.length !== saved.index.parts.length) throw Error(structureError);
  for (const [i, part] of all.entries()) {
    const { label, piece } = part;
    const block = saved.index.parts[i];
    const { start, stop, after } = block;
    if (label !== block.label || piece.type !== block.type || stop > nodes.length || start > stop)
      throw Error(structureError);
    const heading = label ? idAt(start) : null;
    const images: string[] = [];
    const stem = {
      id: idAt(block.stem),
      source: piece[field(piece)] ?? '',
      initial: markdown(nodes.slice(start + (heading ? 1 : 0), stop), images),
    };
    if (block.options.length !== (piece.options?.length ?? 0)) throw Error(structureError);
    const options = block.options.map((at, j) => {
      const option = piece.options!.find((o) => o.id === block.optionIds[j]);
      if (!option) throw Error(structureError);
      return {
        id: idAt(at),
        option,
        source: option.label,
        initial: markdown(nodes.slice(at, block.options[j + 1] ?? after), images),
      };
    });
    if (after !== undefined && !['table', 'fill_blank'].includes(piece.type))
      rows.push(bindQuestion(part, stem.id, idAt(after), options));
    const grid =
      piece.type === 'table'
        ? tableCells(nodes[stop], piece as NotebookProblemPublicTable).map((row) =>
            row.map((cell) => ({
              id: paragraphKey(cell.getElementsByTagNameNS(word, 'p')[0]),
              value: cellText(cell),
            })),
          )
        : undefined;
    // Older table files had an unindexed trailing paragraph. Inline blanks
    // could end at EOF, so never manufacture a paragraph on reopen.
    if (grid || piece.type === 'fill_blank') {
      let boundary = after === undefined ? '' : idAt(after);
      if (
        grid &&
        nodes[stop + 1]?.localName === 'p' &&
        stop + 1 < (saved.index.parts[i + 1]?.start ?? nodes.length)
      ) {
        boundary ||= idAt(stop + 1);
        tableEnds.push(boundary);
      }
      rows.push(bindFields(bindings, piece, part.grade, stem.id, boundary, grid));
    }
    const files = await embeddedWordImages(zip, images);
    if (files.length !== block.figures.length) throw Error(structureError);
    const figures = await Promise.all(
      files.map(async (f, j) => ({ id: block.figures[j], rendered: await imageUrl(f) })),
    );
    pieces.push({ label, heading, stem, options, figures, grid });
  }
  return { file, rows, pieces, tableEnds, bindings };
}
