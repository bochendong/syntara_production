import { createContext } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import type { SelectionTarget } from 'superdoc/ui';
import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import { selectionLocked } from '../word-context';
import { cellGroup } from '../word-table';
import { cellEndpoints } from '../word-table-selection';
import { answerColumnOffset } from '../problem-bank/written-grid';
import { AnswerTableBlocks } from './answer-selection';

export type AnswerTableSession = {
  instance: SuperDocInstance;
  root: HTMLElement;
  guard: AnswerTableBlocks;
  table: NotebookProblemPublicTable;
};

export const AnswerTableContext = createContext<{
  session: AnswerTableSession | null;
  attach: (session: AnswerTableSession | null) => void;
} | null>(null);

export function answerCell({ instance, guard, root }: AnswerTableSession) {
  if (!root.isConnected) return;
  const { status, selectionTarget: target } = instance.ui.selection.getSnapshot();
  if (
    status !== 'ready' ||
    target?.start.kind !== 'text' ||
    selectionLocked(target, guard, cellEndpoints(instance))
  )
    return;
  return guard.coordinate(target.start.blockId);
}

function empty(range: SelectionTarget) {
  return (
    range.start.kind === 'text' &&
    range.end.kind === 'text' &&
    range.start.blockId === range.end.blockId &&
    range.end.offset === 0
  );
}

// Work on the current editor, never a potentially stale saved answer. A copied
// row is one undo group and uses Word's in-memory rich fragments, not the OS clipboard.
export async function editAnswerCell(
  session: AnswerTableSession,
  { rowIndex, columnIndex }: { rowIndex: number; columnIndex: number },
  value?: string,
) {
  const { instance, root, table } = session;
  const doc = instance.activeEditor?.doc;
  const offset = answerColumnOffset(table);
  const column = table.columns[columnIndex - offset];
  const ready = () => {
    const current = answerCell(session);
    return (
      current?.rowIndex === rowIndex &&
      current.columnIndex === columnIndex &&
      root.isConnected &&
      !root.closest('[inert]') &&
      !root.closest('.word-pane')?.querySelector('.we-mode')
    );
  };
  if (!doc || !ready() || column?.role !== 'answer') throw Error();
  const copy = value === undefined;
  if (
    copy
      ? rowIndex < 2
      : column.cellKind !== 'output' ||
        !(table.quickAnswers ?? ['ERROR', 'NOTHING']).includes(value)
  )
    throw Error();

  // Refresh offsets before editing, even if the last keystroke hasn't autosaved yet.
  const guard = new AnswerTableBlocks();
  guard.update((await doc.extract({})).blocks, table);
  type Plan = Awaited<ReturnType<typeof doc.clipboard.serializeSelection>>['plan'];
  const edits: Array<{ target: SelectionTarget; plan?: Plan }> = [];
  for (const [index, col] of table.columns.entries()) {
    if (col.role !== 'answer' || (!copy && index + offset !== columnIndex)) continue;
    const target = guard.cellRange(rowIndex, index + offset);
    if (!target) throw Error();
    const source = copy && guard.cellRange(rowIndex - 1, index + offset);
    if (copy && !source) throw Error();
    const plan =
      source && !empty(source)
        ? (await doc.clipboard.serializeSelection({ target: source, includeHtml: false })).plan
        : undefined;
    if (
      plan &&
      (!plan.fragment.blocks.length || plan.fragment.blocks.some((block) => block.kind === 'table'))
    )
      throw Error();
    edits.push({ target, plan });
  }
  const direct = { changeMode: 'direct' } as const;
  await cellGroup(doc, async () => {
    if (!ready()) throw Error();
    for (const { target, plan } of edits) {
      if (!root.isConnected || root.closest('[inert]')) throw Error();
      if (copy && !plan && empty(target)) continue;
      const result =
        value !== undefined
          ? await doc.clipboard.insert(
              {
                target,
                payload: { items: [{ kind: 'string', type: 'text/plain', data: value }] },
                formattingMode: 'match-destination',
              },
              direct,
            )
          : plan
            ? await doc.clipboard.insert(
                { target, plan, formattingMode: 'preserve-source' },
                direct,
              )
            : await doc.delete({ target, behavior: 'exact' }, direct);
      if (!result.success && result.failure.code !== 'NO_OP') throw Error();
    }
  });
  const updated = await doc.extract({});
  if (!root.isConnected) return;
  session.guard.update(updated.blocks, table);
  const end = session.guard.cellRange(rowIndex, columnIndex)?.end;
  if (end) instance.ui.selection.apply({ kind: 'selection', start: end, end });
  instance.focus({ restoreSelection: true, preventScroll: true });
}
