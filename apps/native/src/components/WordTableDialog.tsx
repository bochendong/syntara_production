import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { TableTarget } from './word-table';

export type DeleteMode = 'shiftLeft' | 'shiftUp' | 'row' | 'column';
const choices = [
  ['shiftLeft', '右侧单元格左移'],
  ['shiftUp', '下方单元格上移'],
  ['row', '删除整行'],
  ['column', '删除整列'],
] as const;
type Props = { cancel: () => void; target: TableTarget } & (
  | { kind: 'delete'; submit: (value: DeleteMode) => void }
  | { kind: 'split'; submit: (rows: number, columns: number, merge: boolean) => void }
);
export default function WordTableDialog(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<DeleteMode>('shiftLeft');
  const { cells } = props.target;
  const [columns, setColumns] = useState(2);
  const [rows, setRows] = useState(1);
  const [merge, setMerge] = useState(cells.length > 1);
  const span = merge
    ? props.target.end.rowIndex - props.target.start.rowIndex + 1
    : cells[0].rowspan;
  const maxRows = span > 1 ? span : 32767;
  const title = props.kind === 'delete' ? '删除单元格' : '拆分单元格';
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>('input[type=number]')?.select();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog
      aria-label={title}
      ref={ref}
      className="wt-dialog"
      onCancel={(e) => {
        e.preventDefault();
        props.cancel();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (props.kind === 'delete') props.submit(mode);
          else props.submit(rows, columns, merge);
        }}
      >
        <strong>{title}</strong>
        {props.kind === 'delete' ? (
          choices.map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="mode"
                checked={mode === value}
                onChange={() => setMode(value)}
              />
              {label}
            </label>
          ))
        ) : (
          <>
            <label>
              列数
              <input
                type="number"
                min={1}
                max={63}
                required
                value={columns || ''}
                onChange={(e) => setColumns(Number(e.target.value))}
              />
            </label>
            <label>
              行数
              <input
                type="number"
                min={1}
                max={maxRows}
                required
                value={rows || ''}
                onChange={(e) => setRows(Number(e.target.value))}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={merge}
                disabled={cells.length === 1}
                onChange={(e) => setMerge(e.target.checked)}
              />
              拆分前合并单元格
            </label>
          </>
        )}
        <footer>
          <button type="button" onClick={props.cancel}>
            取消
          </button>
          <button type="submit">确定</button>
        </footer>
      </form>
    </dialog>,
    document.body,
  );
}
