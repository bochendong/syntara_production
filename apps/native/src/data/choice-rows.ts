import type { WordChoice } from '../../../../lib/word-choice';
import { openWord } from './handout-template';
export function paragraphKey(p: Element) {
  return p.getAttributeNS('http://schemas.microsoft.com/office/word/2010/wordml', 'paraId') ?? '';
}
export async function checkChoiceRows(file: File, choices: WordChoice[]) {
  const { body } = await openWord(file);
  const ids = Array.from(body.children, paragraphKey);
  // Undoing an insertion deletes the whole group. A partial deletion
  // instead requires repair, never bind its answer to a neighboring block.
  return choices.filter((q) => {
    const at = ids.indexOf(q.stem);
    if (at < 0 && !q.options.some((id) => ids.includes(id))) return false;
    if (
      at < 0 ||
      [q.stem, ...q.options].some((id, i) => ids[at + i] !== id || ids.lastIndexOf(id) !== at + i)
    )
      throw Error('题目段落已拆分或被删除，请撤销修改或在「题目」中转为正文。');
    return true;
  });
}
