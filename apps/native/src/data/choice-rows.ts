import {
  fieldPattern,
  isAuthored,
  isFill,
  optionsOf,
  type WordQuestion,
} from '../../../../lib/word-question';
import { openWord } from './handout-template';

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export function paragraphKey(p: Element) {
  return p.getAttributeNS('http://schemas.microsoft.com/office/word/2010/wordml', 'paraId') ?? '';
}

// Each graded part starts at its original paragraph ID and extends to the
// next anchor, including any intervening tables and unnumbered paragraphs.
function questionSpans(ids: readonly string[], choices: WordQuestion[], allowRemoved: boolean) {
  if (!choices.length) return [];
  const positions = new Map<string, number>();
  ids.forEach((id, index) => {
    if (id) positions.set(id, positions.has(id) ? -1 : index);
  });
  const invalid = '题干或选项的位置已变化，请撤销修改或在「题目」中转为正文。';
  const ranges = choices
    .flatMap((q) => {
      const start = positions.get(q.stem);
      const options = optionsOf(q);
      const optionStarts = options.map((id) => positions.get(id) ?? -1);
      const last = optionStarts.at(-1) ?? start ?? -1;
      // Never infer the end from the next question or the end of the document.
      const end = q.after ? positions.get(q.after) : last + 1;
      // Undoing the entire insertion is allowed on save. A partial deletion
      // must never silently move an answer to a neighboring paragraph.
      if (
        allowRemoved &&
        start === undefined &&
        (isFill(q) ? !positions.has(q.after) : options.every((id) => !positions.has(id)))
      )
        return [];
      if (
        start === undefined ||
        start < 0 ||
        end === undefined ||
        end <= last ||
        optionStarts.some((at, i) => at <= (i ? optionStarts[i - 1] : start))
      )
        throw Error(invalid);
      return [{ q, start, optionStarts, end }];
    })
    .sort((a, b) => a.start - b.start);
  if (ranges.some((range, i) => i > 0 && range.start < ranges[i - 1].end)) throw Error(invalid);
  return ranges;
}

// Use the same exclusive question boundaries for the execution queue, DOCX
// and the reader, including older questions with no explicit end paragraph.
export function questionBlocks(ids: readonly string[], questions: WordQuestion[]) {
  const blocks = new Set<string>();
  for (const { start, end } of questionSpans(ids, questions, true)) {
    for (let i = start; i < end; i++) if (ids[i]) blocks.add(ids[i]);
  }
  return blocks;
}

export function choiceRanges(
  nodes: Element[],
  choices: WordQuestion[],
  allowRemoved = false,
  codes: ReadonlySet<string> = new Set(),
) {
  if (!choices.length) return [];
  const ranges = questionSpans(
    nodes.map((node) => (node.localName === 'p' ? paragraphKey(node) : '')),
    choices,
    allowRemoved,
  );
  for (const { q, start, end } of ranges) {
    if (nodes.slice(start + 1, end).some((n) => n.localName !== 'p' && n.localName !== 'tbl'))
      throw Error('题目中包含无法定位的内容，请撤销修改或在「题目」中转为正文。');
    if (isFill(q) && !isAuthored(q)) {
      const part = nodes.slice(start, end);
      const marks = part.flatMap((node) => {
        if (node.localName === 'p' && codes.has(paragraphKey(node))) return [];
        const paras = node.localName === 'p' ? [node] : [...node.getElementsByTagNameNS(word, 'p')];
        return paras.flatMap((p) =>
          [
            ...[...p.getElementsByTagNameNS(word, 't')]
              .map((t) => t.textContent)
              .join('')
              .matchAll(fieldPattern),
          ].map((m) => m[1]),
        );
      });
      if (
        (q.kind === 'table' && !part.some((n) => n.localName === 'tbl')) ||
        marks.length !== q.fields.length ||
        new Set(marks).size !== marks.length ||
        q.fields.some((f) => !marks.includes(f.id))
      )
        throw Error('答题位置已变化，请撤销修改，或在「题目」中重新设置空位。');
    }
  }
  return ranges;
}

export async function checkChoiceRows(
  file: File,
  choices: WordQuestion[],
  codes?: ReadonlySet<string>,
) {
  const { body } = await openWord(file);
  return choiceRanges(Array.from(body.children), choices, true, codes).map(({ q }) => q);
}
