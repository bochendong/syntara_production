import type { SelectionTarget } from 'superdoc/ui';

// Applying the clicked caret can precede the editor's next selection snapshot.
// Never offer destructive actions based on the previous selection in that gap.
export function contextSelection(
  clicked: SelectionTarget | undefined,
  current: SelectionTarget | null | undefined,
  selected: boolean,
  protectedBlocks?: ReadonlySet<string>,
) {
  const target = clicked ?? current;
  const locked =
    !!protectedBlocks &&
    (!target ||
      [target.start, target.end].some((p) => p.kind !== 'text' || protectedBlocks.has(p.blockId)));
  return { selected: !clicked && selected, locked };
}
