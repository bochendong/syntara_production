import type { WordCell } from '../../../../lib/teaching-activity';
import type { WordQuestion } from '../../../../lib/word-question';
import { questionBlocks } from './choice-rows';

// A question example has source and presentation only. Drop even collapsed
// results so an older document cannot reveal them after saving again.
export function exampleSource(cell: WordCell): WordCell {
  const { id, code, size, wrap, lines } = cell;
  return { id, code, size, wrap, lines };
}

export function splitWordCode(ids: string[], questions: WordQuestion[], cells: WordCell[]) {
  const inside = questionBlocks(ids, questions);
  const byId = new Map(cells.map((c) => [c.id, c]));
  const examples = new Set<string>();
  const body: WordCell[] = [];
  for (const id of ids) {
    const cell = byId.get(id);
    if (!cell) continue;
    if (inside.has(id)) examples.add(id);
    else body.push(cell);
  }
  return { examples, body };
}

export function executionQueue(body: WordCell[], id?: string, direction?: 'before' | 'after') {
  if (!id) return body;
  const index = body.findIndex((c) => c.id === id);
  if (index < 0) return [];
  if (direction === 'before') return body.slice(0, index + 1);
  if (direction === 'after') return body.slice(index);
  return [body[index]];
}
