import type { SelectionTarget } from 'superdoc/ui';

export function answerRange(
  blocks: readonly { nodeId: string; text: string }[],
  count: number,
  protectedBlocks: Set<string>,
  all: boolean,
): SelectionTarget {
  const first = blocks[count];
  const last = blocks.at(-1);
  if (!first || !last) throw new Error('缺少作答段落');
  // Listeners (including the script and equation tools) retain this Set.
  protectedBlocks.clear();
  for (const block of blocks.slice(0, count)) protectedBlocks.add(block.nodeId);
  const start = { kind: 'text', blockId: first.nodeId, offset: 0 } as const;
  return {
    kind: 'selection',
    start,
    end: all ? { kind: 'text', blockId: last.nodeId, offset: last.text.length } : start,
  };
}

// Native IME input may never produce a printable keydown. Conversely the
// document engine handles some keyboard shortcuts before beforeinput.
type Stroke = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>;
export function mutatingKey(event: Stroke) {
  const { key, ctrlKey, metaKey, altKey, shiftKey } = event;
  if (key === 'Backspace' || key === 'Delete' || key === 'Enter' || key === 'Tab') return true;
  if (key.length !== 1) return false;
  if (!ctrlKey && !metaKey) return true;
  // Select all, copy, search, save, view controls and history are safe.
  if (!altKey && !shiftKey && /^[acfgsyz0+-]$/i.test(key)) return false;
  return !(!altKey && shiftKey && /^[gz+]$/i.test(key));
}

// At the very start of the first answer paragraph, a backwards deletion
// would select or merge the locked question instead of deleting an answer.
export function atAnswerStart(target: SelectionTarget | null, firstId?: string) {
  return (
    !!target &&
    [target.start, target.end].every(
      (p) => p.kind === 'text' && p.blockId === firstId && p.offset === 0,
    )
  );
}
