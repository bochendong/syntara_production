import type { AnswerTableBlocks } from './word-editor/answer-selection';
import type { SelectionTarget } from 'superdoc/ui';

type Cells = { start: { blockId: string }; end: { blockId: string } };

// A blank page has one continuous answer after the prompt. In a table,
// two writable endpoints can span a read-only cell. Reject the entire
// operation unless it stays within one known answer cell.
export function selectionLocked(
  target: SelectionTarget | null | undefined,
  protectedBlocks?: ReadonlySet<string> & Partial<Pick<AnswerTableBlocks, 'sameCell'>>,
  cells?: Cells,
) {
  if (!protectedBlocks) return false;
  if (!protectedBlocks.size) return true;
  if (
    protectedBlocks.sameCell &&
    (!!cells ||
      target?.start.kind !== 'text' ||
      target.end.kind !== 'text' ||
      !protectedBlocks.sameCell(target.start.blockId, target.end.blockId))
  )
    return true;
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
