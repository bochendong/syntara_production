import { cellPayloads } from './word-paste-data';
import type { SuperDocInstance } from '@superdoc/react';
import type { parseWordPaste } from './word-clipboard';
import { cellGroup, currentTable, focusCell } from './word-table';
import { clearCellRange } from './word-table-selection';

type Fragment = Awaited<ReturnType<typeof parseWordPaste>>;

export async function pasteCells(
  instance: SuperDocInstance,
  root: HTMLElement,
  fragment: Fragment,
  merge: boolean,
  guard: ReadonlySet<string> | undefined,
  unchanged: () => boolean,
) {
  const doc = instance.activeEditor?.doc;
  const table = currentTable(await instance.ui.tables.getContextAsync(), guard);
  if (!doc || !table || (!table.merge && table.cells.length > 1)) throw Error();
  const { start, end, id } = table;
  const grid = cellPayloads(
    fragment,
    end.rowIndex - start.rowIndex + 1,
    end.columnIndex - start.columnIndex + 1,
  );
  if (
    !grid ||
    (fragment.blocks[0]?.kind === 'table' &&
      table.cells.some((c) => c.colspan > 1 || c.rowspan > 1))
  )
    throw Error('请选中与来源行列数一致的普通单元格，或将表格粘贴到正文。');
  if (!unchanged()) throw Error();
  await cellGroup(doc, async () => {
    for (const cell of table.cells) {
      const { rowIndex, columnIndex } = cell;
      const blocks =
        grid[(rowIndex - start.rowIndex) % grid.length][
          (columnIndex - start.columnIndex) % grid[0].length
        ];
      const cleared = await doc.tables.setCellText(
        { nodeId: cell.nodeId, text: '' },
        { changeMode: 'direct' },
      );
      if (!cleared.success && cleared.failure.code !== 'NO_OP') throw Error();
      if (!blocks.length) continue;
      const blockId = (await doc.tables.getCells({ nodeId: id, rowIndex, columnIndex })).cells[0]
        ?.firstParagraphNodeId;
      if (!blockId) throw Error();
      const point = { kind: 'text', blockId, offset: 0 } as const;
      const result = await doc.clipboard.insert(
        {
          target: { kind: 'selection', start: point, end: point },
          fragment: { ...fragment, blocks },
          formattingMode: merge ? 'match-destination' : 'preserve-source',
        },
        { changeMode: 'direct' },
      );
      if (!result.success) throw Error();
    }
  });
  clearCellRange(instance, root);
  await focusCell(instance, id, start.rowIndex, start.columnIndex);
}
