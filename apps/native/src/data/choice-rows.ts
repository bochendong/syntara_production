import type { WordChoice } from '../../../../lib/word-choice';
import { openWord } from './handout-template';

export function paragraphKey(p: Element) {
  return p.getAttributeNS('http://schemas.microsoft.com/office/word/2010/wordml', 'paraId') ?? '';
}

// Each graded part starts at its original paragraph ID and extends to the
// next anchor, including any intervening tables and unnumbered paragraphs.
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
      const optionStarts = q.options.map((id) => positions.get(id) ?? -1);
      const last = optionStarts.at(-1)!;
      // Never infer the end from the next question or the end of the document.
      const end = q.after ? positions.get(q.after) : last + 1;
      // Undoing the entire insertion is allowed on save. A partial deletion
      // must never silently move an answer to a neighboring paragraph.
      if (allowRemoved && start === undefined && q.options.every((id) => !positions.has(id)))
        return [];
      if (
        start === undefined ||
        start < 0 ||
        end === undefined ||
        end <= last ||
        optionStarts.some((at, i) => at <= (i ? optionStarts[i - 1] : start)) ||
        nodes.slice(start + 1, end).some((n) => n.localName !== 'p' && n.localName !== 'tbl')
      )
        throw Error(invalid);
      return [{ q, start, optionStarts, end }];
    })
    .sort((a, b) => a.start - b.start);
  if (ranges.some((range, i) => i > 0 && range.start < ranges[i - 1].end)) throw Error(invalid);
  return ranges;
}

export async function checkChoiceRows(file: File, choices: WordChoice[]) {
  const { body } = await openWord(file);
  return choiceRanges(Array.from(body.children), choices, true).map(({ q }) => q);
}
