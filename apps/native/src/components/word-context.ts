import type { SelectionTarget } from 'superdoc/ui';

type Cells = { start: { blockId: string }; end: { blockId: string } };

// The protected paragraphs always precede the answer. Check both endpoints
// before collapsing a selection to an insertion point. A missing target is
// unsafe until the editor has mapped the imported question to block IDs.
export function selectionLocked(
  target: SelectionTarget | null | undefined,
  protectedBlocks?: ReadonlySet<string>,
  cells?: Cells,
) {
  if (!protectedBlocks) return false;
  if (!protectedBlocks.size) return true;
  if (cells && (protectedBlocks.has(cells.start.blockId) || protectedBlocks.has(cells.end.blockId)))
    return true;
  if (!target) return !cells;
  return (
    (!!target.story && target.story.storyType !== 'body') ||
    [target.start, target.end].some(
      (point) =>
        point.kind !== 'text' ||
        (!!point.story && point.story.storyType !== 'body') ||
        protectedBlocks.has(point.blockId),
    )
  );
}

// Applying the clicked caret can precede the editor's next selection snapshot.
// Never offer destructive actions based on the previous selection in that gap.
export function contextSelection(
  clicked: SelectionTarget | undefined,
  current: SelectionTarget | null | undefined,
  selected: boolean,
  protectedBlocks?: ReadonlySet<string>,
) {
  const target = clicked ?? current;
  const locked = selectionLocked(target, protectedBlocks);
  return { selected: !clicked && selected, locked };
}
