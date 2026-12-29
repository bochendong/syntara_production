import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import type { SelectionTarget } from 'superdoc/ui';
import {
  answerColumnOffset,
  editableAnswerCell,
  isWrittenGrid,
} from '../problem-bank/written-grid';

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

type AnswerBlock = {
  type?: string;
  nodeId: string;
  text: string;
  tableContext?: {
    tableOrdinal: number;
    parentTableOrdinal?: number;
    rowIndex: number;
    columnIndex: number;
    rowspan: number;
    colspan: number;
  };
};
type AnswerCell = { first: AnswerBlock; last: AnswerBlock };

// The editor's formatting, script, formula and table controls all consult the
// same set. In an exam grid, unknown IDs (including table and cell structure
// IDs) stay locked. Each answer cell is a separate editable range. Written
// matrices also have one continuous range for the explanation below the grid.
export class AnswerTableBlocks extends Set<string> {
  private cells: AnswerCell[] = [];
  private byBlock = new Map<string, AnswerCell>();

  override has(id: string) {
    return !this.byBlock.has(id);
  }

  update(blocks: readonly AnswerBlock[], table: NotebookProblemPublicTable) {
    this.clear();
    this.cells = [];
    this.byBlock.clear();
    const offset = answerColumnOffset(table);
    const width = table.columns.length + offset;
    const byCoordinate = new Map<number, AnswerCell>();
    for (const extracted of blocks) {
      // SuperDoc gives an image-only paragraph an img:<paragraph>:0 address
      // on extract. Its caret and image commands still use the paragraph ID.
      const block =
        extracted.type === 'image'
          ? { ...extracted, nodeId: extracted.nodeId.replace(/^img:(.+):\d+$/, '$1') }
          : extracted;
      const cell = block.tableContext;
      if (
        !cell ||
        cell.tableOrdinal !== 0 ||
        cell.parentTableOrdinal !== undefined ||
        cell.rowIndex < 1 ||
        cell.rowIndex > table.rows.length ||
        !editableAnswerCell(table, cell.rowIndex - 1, cell.columnIndex - offset) ||
        cell.rowspan !== 1 ||
        cell.colspan !== 1
      ) {
        this.add(block.nodeId);
        continue;
      }
      const coordinate = cell.rowIndex * width + cell.columnIndex;
      let item = byCoordinate.get(coordinate);
      if (!item) {
        item = { first: block, last: block };
        byCoordinate.set(coordinate, item);
        this.cells.push(item);
      }
      item.last = block;
      this.byBlock.set(block.nodeId, item);
    }

    if (!this.cells.length || !isWrittenGrid(table)) return;
    // Only unwrap the trailing body after the bottom-right cell. A missing
    // or truncated table must never turn a question paragraph into an answer.
    let start = blocks.length;
    while (start && !blocks[start - 1].tableContext) start--;
    const end = blocks[start - 1]?.tableContext;
    if (
      start === blocks.length ||
      end?.tableOrdinal !== 0 ||
      end.parentTableOrdinal !== undefined ||
      end.rowIndex !== table.rows.length ||
      end.columnIndex !== width - 1 ||
      end.rowspan !== 1 ||
      end.colspan !== 1
    )
      return;
    const explanation = { first: blocks[start], last: blocks[blocks.length - 1] };
    this.cells.push(explanation);
    for (const block of blocks.slice(start)) {
      this.delete(block.nodeId);
      this.byBlock.set(block.nodeId, explanation);
    }
  }

  sameCell(start: string, end: string) {
    return this.byBlock.has(start) && this.byBlock.get(start) === this.byBlock.get(end);
  }

  firstBlock(id: string) {
    return this.byBlock.get(id)?.first.nodeId;
  }

  coordinate(id: string) {
    return this.byBlock.get(id)?.first.tableContext;
  }

  position(id?: string) {
    const cell = id && this.byBlock.get(id);
    return { index: cell ? this.cells.indexOf(cell) : -1, count: this.cells.length };
  }

  cellRange(rowIndex: number, columnIndex: number) {
    const cell = this.cells.find(
      ({ first: { tableContext } }) =>
        tableContext?.rowIndex === rowIndex && tableContext.columnIndex === columnIndex,
    );
    return cell && this.range(cell.first.nodeId, 'all');
  }

  range(
    id?: string,
    action: 'all' | 'first' | 'next' | 'previous' = 'first',
  ): SelectionTarget | undefined {
    const current = id && this.byBlock.get(id);
    if (action === 'all' && !current) return;
    let cell = current || this.cells[0];
    if (!cell) return;
    if (action === 'next' || action === 'previous') {
      const step = action === 'next' ? 1 : -1;
      const n = this.cells.length;
      const index = current ? this.cells.indexOf(current) + step : step > 0 ? 0 : n - 1;
      cell = this.cells[(index + n) % n];
    }
    const start = { kind: 'text', blockId: cell.first.nodeId, offset: 0 } as const;
    const end =
      action === 'all'
        ? ({ kind: 'text', blockId: cell.last.nodeId, offset: cell.last.text.length } as const)
        : start;
    return { kind: 'selection', start, end };
  }
}
