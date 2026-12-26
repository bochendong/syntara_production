import type { WordChoice } from '../../../../lib/word-choice';
import { openWord } from './handout-template';

export function paragraphKey(p: Element) {
  return p.getAttributeNS('http://schemas.microsoft.com/office/word/2010/wordml', 'paraId') ?? '';
}

// The first paragraph is the stable grading key. Everything up to option A
// belongs to the stem, including tables without a paragraph ID of their own.
export function choiceRanges(nodes: Element[], choices: WordChoice[], allowRemoved = false) {
  if (!choices.length) return [];
  const positions = new Map<string, number>();
  nodes.forEach((node, index) => {
    const id = node.localName === 'p' && paragraphKey(node);
    if (id) positions.set(id, positions.has(id) ? -1 : index);
  });
  const invalid = '题干或选项的位置已变化，请撤销修改或在「题目」中转为正文。';
  const ranges = choices
    .flatMap((q) => {
      const start = positions.get(q.stem);
      const first = positions.get(q.options[0]);
      // Undoing the entire insertion is allowed on save. A partial deletion
      // must never silently move an answer to a neighboring paragraph.
      if (allowRemoved && start === undefined && q.options.every((id) => !positions.has(id)))
        return [];
      if (
        start === undefined ||
        start < 0 ||
        first === undefined ||
        first <= start ||
        q.options.some((id, i) => positions.get(id) !== first + i) ||
        nodes.slice(start + 1, first).some((n) => n.localName !== 'p' && n.localName !== 'tbl')
      )
        throw Error(invalid);
      return [{ q, start, first, end: first + q.options.length }];
    })
    .sort((a, b) => a.start - b.start);
  if (ranges.some((range, i) => i > 0 && range.start < ranges[i - 1].end)) throw Error(invalid);
  return ranges;
}

export async function checkChoiceRows(file: File, choices: WordChoice[]) {
  const { body } = await openWord(file);
  return choiceRanges(Array.from(body.children), choices, true).map(({ q }) => q);
}
