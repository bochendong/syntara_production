import {
  useImperativeHandle,
  type Ref,
  useEffectEvent,
  useState,
  useRef,
  useEffect,
  type ReactNode,
  type RefObject,
} from 'react';
import { Popover } from 'radix-ui';
import { Check, Ban } from 'lucide-react';
import { TableIcon, Down } from './WordTableIcon';
import type { ComponentProps } from 'react';
type IconName = ComponentProps<typeof TableIcon>['name'];
import type { SuperDocInstance } from '@superdoc/react';
import {
  check,
  tableGridStep,
  galleryStep,
  currentTable,
  type TableTarget,
  cellGroup,
  focusCell,
  tableLook,
  applyTableDesign,
  tableGallery,
  type GalleryItem,
  options,
} from './word-table';
import { tableCatalogue, tablePreview, type TableCatalogue } from './word-table-preview';
import { selectCellRange, clearCellRange } from './word-table-selection';
import WordTableDialog from './WordTableDialog';
import WordRibbonTip from './WordRibbonTip';
import './word-table.css';
import { readBorderMarks, readSlants } from './word-border-view';
import WordBorders, { BorderDialog, BorderGlyph } from './WordBorders';
import {
  borderPlan,
  sharedEdges,
  cellWidths,
  resizedGrid,
  splitGridCell,
  tableChange,
  writeBorders,
  type TableResult,
  type BorderChoice,
  type BorderCommand,
  type BorderPen,
} from './word-table';

type Instance = SuperDocInstance;
type Doc = NonNullable<NonNullable<Instance['activeEditor']>['doc']>;
type Style = Awaited<ReturnType<Doc['tables']['getProperties']>>;
type Props = {
  instance: Instance;
  changed: () => void;
  notice: (message: string) => void;
  protectedBlocks?: RefObject<Set<string>>;
};

export function useWordTable(instance: Instance | null, protectedBlocks?: RefObject<Set<string>>) {
  const [target, setTarget] = useState<TableTarget>();
  useEffect(() => {
    if (!instance) return;
    let frame = 0,
      version = 0;
    function read() {
      const v = ++version;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(async () => {
        if (!instance) return;
        try {
          const ctx = await instance.ui.tables.getContextAsync();
          if (v !== version) return;
          const next = currentTable(ctx, protectedBlocks?.current);
          setTarget((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
        } catch {
          if (v === version) setTarget(undefined);
        }
      });
    }
    read();
    const stop = instance.ui.selection.observe(read);
    const off = instance.ui.document.onChange(read);
    return () => {
      off();
      stop();
      version++;
      cancelAnimationFrame(frame);
    };
  }, [instance, protectedBlocks]);
  return instance ? target : undefined;
}

export function TableGrid({
  canConvert,
  convert,
  large,
  disabled,
  insert,
  custom,
}: {
  disabled: boolean;
  insert: (rows: number, columns: number) => void;
  custom: () => void;
  large: boolean;
  canConvert: () => boolean;
  convert: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const rows = Math.floor(index / 10) + 1,
    columns = (index % 10) + 1;
  return (
    <Popover.Root
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) setIndex(0);
      }}
    >
      <Popover.Trigger ref={trigger} disabled={disabled} aria-label="表格" title="插入表格">
        <i className="wt-launch">
          <TableIcon name="table" />
          <Down />
        </i>
        表格
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="wt-popup wt-picker"
          aria-label="插入表格"
          onEscapeKeyDown={() => trigger.current?.focus()}
          align="start"
          sideOffset={large ? -25 : 4}
          alignOffset={large ? 2 : 0}
          collisionPadding={8}
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <strong aria-live="polite">
            {columns}x{rows} 表格
          </strong>
          <div
            className="wt-grid"
            ref={grid}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
                insert(rows, columns);
                return;
              }
              const next = tableGridStep(index, e.key);
              if (next === undefined) return;
              e.preventDefault();
              setIndex(next);
              grid.current?.querySelectorAll('button')[next]?.focus();
            }}
          >
            {Array.from({ length: 80 }, (_, i) => {
              const x = (i % 10) + 1,
                y = Math.floor(i / 10) + 1;
              return (
                <button
                  type="button"
                  key={i}
                  aria-label={x + ' 列 ' + y + ' 行'}
                  data-on={(x <= columns && y <= rows) || undefined}
                  tabIndex={index === i ? 0 : -1}
                  onPointerMove={() => setIndex(i)}
                  onFocus={() => setIndex(i)}
                  onClick={() => {
                    setOpen(false);
                    insert(y, x);
                  }}
                />
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              custom();
            }}
          >
            <TableIcon name="table" />
            插入表格…
          </button>
          <button type="button" disabled title="当前编辑器暂不支持手绘表格">
            <TableIcon name="draw" />
            绘制表格
          </button>
          <button
            type="button"
            disabled={!open || !canConvert()}
            onClick={() => {
              setOpen(false);
              convert();
            }}
          >
            <TableIcon name="convert" />
            将文本转换成表格…
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
function Menu({
  icon,
  label,
  children,
  face,
  color,
  disabled,
  extra = '',
}: {
  icon?: IconName;
  label: string;
  children: ReactNode | (() => ReactNode);
  face?: ReactNode;
  color?: string;
  extra?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const closeMenu = () => {
    setOpen(false);
    anchor.current
      ?.closest('.word-pane')
      ?.querySelector<HTMLElement>('[data-v2-ime-host]')
      ?.focus({ preventScroll: true });
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        disabled={disabled}
        ref={anchor}
        className={'wt-action ' + extra}
        aria-label={label}
        title={label}
      >
        {face ?? (
          <>
            <i>
              <TableIcon name={icon!} color={color} />
              <Down />
            </i>
            <span>{label}</span>
          </>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="wt-popup"
          align="start"
          aria-label={label}
          onOpenAutoFocus={(event) => {
            if (extra !== 'wt-more') return;
            const selected = (event.target as HTMLElement).querySelector<HTMLButtonElement>(
              '.wt-tile[aria-pressed="true"]',
            );
            if (selected) {
              event.preventDefault();
              selected.focus();
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              event.preventDefault();
              closeMenu();
              return;
            }
            if (extra !== 'wt-more' || !(event.target instanceof HTMLButtonElement)) return;
            const buttons = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>('.wt-tile'),
            );
            const index = buttons.indexOf(event.target);
            if (index < 0) return;
            const next = galleryStep(index, event.key);
            if (next === undefined) return;
            event.stopPropagation();
            event.preventDefault();
            buttons[next]?.focus();
          }}
          onEscapeKeyDown={closeMenu}
          onCloseAutoFocus={(e) => e.preventDefault()}
          sideOffset={6}
          collisionPadding={8}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) setOpen(false);
          }}
        >
          {open && (typeof children === 'function' ? children() : children)}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
function Size({
  value,
  label,
  apply,
  icon,
}: {
  value?: number;
  label: string;
  apply: (value: number) => void;
  icon: IconName;
}) {
  const cm = value ? String(Math.round(((value * 2.54) / 72) * 100) / 100) : '';
  return (
    <label className="wt-size">
      <TableIcon name={icon} />
      <input
        key={cm}
        aria-label={label + '（厘米）'}
        type="number"
        step="0.01"
        min="0.1"
        max="55"
        placeholder="0"
        defaultValue={cm}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.stopPropagation();
            e.preventDefault();
          }
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            e.currentTarget.value = cm;
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => {
          const n = e.target.valueAsNumber;
          if (n >= 0.1 && n <= 55 && e.target.value !== cm) apply((n * 72) / 2.54);
          e.target.value = cm;
        }}
      />
      <span>厘米</span>
    </label>
  );
}

export type TableActions = {
  insert: (where: 'above' | 'below' | 'left' | 'right') => void;
  align: (vertical: 'top' | 'center' | 'bottom', horizontal: 'left' | 'center' | 'right') => void;
  merge: () => void;
  split: () => void;
  borders: () => void;
};
export function TableTools({
  ref,
  canvas,
  instance,
  target,
  layout,
  protectedBlocks,
  notice,
  changed,
}: {
  canvas: RefObject<HTMLDivElement | null>;
  target: TableTarget;
  ref?: Ref<TableActions>;
  layout: boolean | null;
} & Props) {
  const [position, setPosition] = useState('');
  const [style, setStyle] = useState<Style>();
  const [catalogue, setCatalogue] = useState<TableCatalogue>();
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => instance.ui.document.onChange(() => refresh((n) => n + 1)), [instance]);
  const { id: nodeId, rowIndex, columnIndex, cells, start, end } = target;
  const doc = instance.activeEditor?.doc;
  useEffect(() => {
    if (!doc || layout !== false) return;
    let live = true;
    void tableCatalogue(doc)
      .then((c) => {
        if (live) setCatalogue(c);
      })
      .catch(() => {
        if (live) notice('无法加载表格样式预览。');
      });
    return () => {
      live = false;
    };
  }, [doc, layout, notice]);
  useEffect(() => {
    if (!doc) return;
    let live = true;
    void (async () => {
      try {
        const props = await doc.tables.getProperties({ nodeId });
        if (live) setStyle(props);
      } catch {
        if (live) setStyle(undefined);
      }
    })();
    return () => {
      live = false;
    };
  }, [doc, target, nodeId, revision]);
  useEffect(() => {
    if (!doc || !layout) return;
    let live = true;
    let frame = 0;
    void (async () => {
      const { cells: all } = await doc.tables.getCells({ nodeId });
      if (!live) return;
      const selected = new Set(cells.map((c) => c.nodeId));
      const blocks = all.filter((c) => selected.has(c.nodeId)).map((c) => c.firstParagraphNodeId);
      frame = requestAnimationFrame(() => {
        const positions = blocks.map((id) => {
          if (!id) return '';
          const paragraph = canvas.current?.querySelector<HTMLElement>(
            '[data-block-id="' + CSS.escape(id) + '"]',
          );
          const cell = paragraph?.closest<HTMLElement>('.ts-cellorigin');
          if (!cell || !paragraph) return '';
          const v = cell.style.justifyContent;
          return (
            (v === 'center' ? 'center' : v === 'flex-end' ? 'bottom' : 'top') +
            '-' +
            (paragraph.style.textAlign || 'left')
          );
        });
        setPosition(positions.every((p) => p === positions[0]) ? (positions[0] ?? '') : '');
      });
    })().catch(() => {
      if (live) setPosition('');
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
    };
  }, [doc, layout, nodeId, cells, canvas, revision]);
  const direct = { changeMode: 'direct' } as const;
  async function act(
    fn: (d: Doc) => Promise<TableResult>,
    focus?: [number, number],
    mutates = true,
  ) {
    if (!doc || busy) return;
    setBusy(true);
    try {
      const current = currentTable(
        await instance.ui.tables.getContextAsync(),
        protectedBlocks?.current,
      );
      if (JSON.stringify(current) !== JSON.stringify(target))
        return notice('表格选区已变化，请重新选择。');
      const updated = await tableChange(doc, () => fn(doc));
      if (mutates) {
        if (canvas.current) clearCellRange(instance, canvas.current);
        changed();
      }
      refresh((n) => n + 1);
      if (focus) await focusCell(instance, updated || nodeId, ...focus).catch(() => undefined);
    } catch {
      notice('当前选区不支持此操作，请检查单元格是否已合并。');
    } finally {
      setBusy(false);
      instance.focus();
    }
  }
  const table = { nodeId };
  const [gridLines, setGridLines] = useState(false);
  useEffect(() => {
    const root = canvas.current;
    if (!root || !gridLines) return;
    root.classList.add('wt-show-grid');
    return () => root.classList.remove('wt-show-grid');
  }, [gridLines, canvas]);

  const slide = (where: 'above' | 'below' | 'left' | 'right') => {
    const row = where === 'above' ? start.rowIndex : end.rowIndex;
    const col = where === 'left' ? start.columnIndex : end.columnIndex;
    const horizontal = where === 'left' || where === 'right';
    void act(
      async (d) =>
        check(
          horizontal
            ? await d.tables.insertColumn({ nodeId, columnIndex: col, position: where }, direct)
            : await d.tables.insertRow({ nodeId, rowIndex: row, position: where }, direct),
        ),
      horizontal
        ? [rowIndex, col + Number(where === 'right')]
        : [row + Number(where === 'below'), columnIndex],
    );
  };
  const remove = (what: 'row' | 'column' | 'table') =>
    void act(
      async (d) => {
        if (what === 'table') return check(await d.tables.delete(table, direct));
        const row = what === 'row';
        const first = row ? start.rowIndex : start.columnIndex;
        const last = row ? end.rowIndex : end.columnIndex;
        await cellGroup(d, async () => {
          for (let i = last; i >= first; i--)
            check(
              row
                ? await d.tables.deleteRow({ nodeId, rowIndex: i }, direct)
                : await d.tables.deleteColumn({ nodeId, columnIndex: i }, direct),
            );
        });
      },
      what === 'table'
        ? undefined
        : [
            Math.max(0, start.rowIndex - Number(what === 'row')),
            Math.max(0, start.columnIndex - Number(what === 'column')),
          ],
    );
  const action = (
    icon: IconName,
    text: string,
    click: (() => void) | undefined,
    disabled = false,
    tip = text,
  ) => (
    <WordRibbonTip label={tip}>
      <button
        type="button"
        aria-label={tip}
        className="wt-action"
        disabled={disabled}
        onClick={click}
      >
        <i>
          <TableIcon name={icon} />
        </i>
        <span>{text}</span>
      </button>
    </WordRibbonTip>
  );
  const [lineStyle, setLineStyle] = useState('single');
  const [weight, setWeight] = useState(0.5);
  const [ink, setInk] = useState('000000');
  const [fill, setFill] = useState<string | null>(null);
  const props = style?.nodeId === nodeId ? style : undefined;
  const span = cells.length === 1 ? cells[0].colspan : 1;
  const firstColumn = span > 1 ? cells[0].columnIndex : columnIndex;
  const measured = cellWidths(props?.columns, firstColumn, span);
  const colors = [
    '000000',
    'FFFFFF',
    'E53935',
    'FFC000',
    '70AD47',
    '0070C0',
    'E5EEFF',
    'B6D4FF',
    '2861AF',
    '233B61',
    'E3F4EF',
    'BCE5DB',
    'FDECC8',
    'FBD9CE',
    'E5DDF9',
    'F1F3F6',
    'D0D5DD',
    '9CA8B9',
    '687384',
    '242B35',
  ];
  const shade = (color: string | null) =>
    void act(async (d) =>
      cellGroup(d, async () => {
        for (const cell of cells)
          check(await d.tables.setShading({ nodeId: cell.nodeId, color }, direct));
      }),
    );
  const [marks, setMarks] = useState<Set<BorderChoice>>(new Set());
  const [drawing, setDrawing] = useState(false);
  const [painting, setPainting] = useState(false);
  const border = { lineStyle, lineWeightPt: weight, color: ink };
  const [inspection, inspectAgain] = useState(0);
  const slantsCache = useRef<{
    doc: Doc;
    nodeId: string;
    revision: number;
    value: ReturnType<typeof readSlants>;
  } | null>(null);
  useEffect(() => {
    if (!doc || layout !== false) return;
    let live = true;
    let frame = 0;
    void (async () => {
      const all = (await doc.tables.getCells({ nodeId })).cells;
      if (!live) return;
      let cached = slantsCache.current;
      if (
        !cached ||
        cached.doc !== doc ||
        cached.nodeId !== nodeId ||
        cached.revision !== revision
      ) {
        cached = { doc, nodeId, revision, value: readSlants(doc, nodeId, all) };
        slantsCache.current = cached;
      }
      const slants = await cached.value.catch(() => new Map());
      if (!live) return;
      frame = requestAnimationFrame(() => {
        const root = canvas.current;
        if (!root) return;
        for (const c of all) {
          if (!c.firstParagraphNodeId) continue;
          const el = root
            .querySelector('[data-block-id="' + CSS.escape(c.firstParagraphNodeId) + '"]')
            ?.closest<HTMLElement>('[data-sd-cell-id]');
          if (!el) continue;
          const strokes = slants.get(c.nodeId);
          if (strokes) el.style.setProperty('--wt-slants', Object.values(strokes).join(','));
          else el.style.removeProperty('--wt-slants');
        }
        setMarks(readBorderMarks(root, all, cells, slants));
      });
    })().catch(() => {
      if (live) setMarks(new Set());
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
    };
  }, [doc, layout, canvas, revision, nodeId, cells, inspection]);
  function changeBorder(choice: BorderChoice, pen: BorderPen, shadeColor?: string, toggle = true) {
    if (choice === 'diagonalUp' || choice === 'diagonalDown') return;
    void act(async (d) => {
      const all = (await d.tables.getCells(table)).cells;
      const ids = new Set(cells.map((c) => c.nodeId));
      const selected = all.filter((c) => ids.has(c.nodeId));
      if (!selected.length || selected.length !== ids.size) throw new Error();
      const plan = borderPlan(selected);
      if (!plan[choice].length) {
        notice('请先选中包含内部框线的多个单元格。');
        return;
      }
      const clear = choice === 'none' || (toggle && marks.has(choice));
      await cellGroup(d, async () => {
        await writeBorders(d, sharedEdges(all, plan[choice]), clear ? null : pen);
        if (shadeColor)
          for (const cell of selected)
            check(await d.tables.setShading({ nodeId: cell.nodeId, color: shadeColor }, direct));
      });
    });
  }
  function borderAction(command: BorderCommand) {
    if (command === 'grid') return setGridLines(!gridLines);
    if (command === 'settings') return;
    if (command === 'draw') {
      setPainting(false);
      setDrawing(!drawing);
      return;
    }
    if (command === 'rule') {
      void act(async (d) => {
        const id = (await d.tables.getCells({ nodeId, rowIndex, columnIndex })).cells[0]
          ?.firstParagraphNodeId;
        if (!id) throw new Error();
        check(
          await d.format.paragraph.setBorder(
            {
              target: { kind: 'block', nodeType: 'paragraph', nodeId: id },
              side: 'bottom',
              style: lineStyle,
              size: Math.round(weight * 8),
              color: ink,
            },
            direct,
          ),
        );
      });
      return;
    }
    changeBorder(command, border);
  }
  const paintAction = useEffectEvent(act);
  useEffect(() => {
    const root = canvas.current;
    if (!root || (!painting && !drawing) || !doc) return;
    const stop = () => {
      setDrawing(false);
      setPainting(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop();
    };
    const draw = (e: PointerEvent) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      const owner = Array.from(root.querySelectorAll<HTMLElement>('[data-sd-cell-id]')).find(
        (el) => {
          const b = el.getBoundingClientRect();
          return (
            b.width &&
            e.clientX >= b.left &&
            e.clientX <= b.right &&
            e.clientY >= b.top &&
            e.clientY <= b.bottom
          );
        },
      );
      if (!owner) {
        stop();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const b = owner.getBoundingClientRect();
      const x = e.clientX - b.left,
        y = e.clientY - b.top;
      const dist = [y, b.height - y, x, b.width - x];
      const horizontal = Math.min(x, b.width - x) < Math.min(y, b.height - y);
      const edge = (['top', 'bottom', 'left', 'right'] as const)[dist.indexOf(Math.min(...dist))];
      const block = owner.querySelector<HTMLElement>('[data-block-id]')?.dataset.blockId;
      void paintAction(async (d) => {
        const cell = (await d.tables.getCells({ nodeId })).cells.find(
          (c) => c.firstParagraphNodeId && c.firstParagraphNodeId === block,
        );
        if (!cell || protectedBlocks?.current.has(cell.nodeId)) throw new Error();
        if (drawing)
          check(
            await d.tables.splitCell(
              { nodeId: cell.nodeId, rows: horizontal ? 2 : 1, columns: horizontal ? 1 : 2 },
              { changeMode: 'direct' },
            ),
          );
        else
          await writeBorders(d, [{ nodeId: cell.nodeId, edge }], {
            lineStyle,
            lineWeightPt: weight,
            color: ink,
          });
      });
      stop();
    };
    root.classList.add('wb-drawing');
    root.addEventListener('pointerdown', draw, true);
    window.addEventListener('keydown', escape);
    return () => {
      root.classList.remove('wb-drawing');
      root.removeEventListener('pointerdown', draw, true);
      window.removeEventListener('keydown', escape);
    };
  }, [canvas, doc, painting, drawing, nodeId, protectedBlocks, lineStyle, weight, ink]);
  const weights = [0.25, 0.5, 0.75, 1, 1.5, 2.25, 3, 4.5, 6];
  const lines = [
    ['single', '实线'],
    ['dotted', '点线'],
    ['dashed', '虚线'],
    ['double', '双线'],
  ] as const;
  const sample = (kind: string, w: number, c = '000000') => (
    <span
      className="wt-line"
      data-line={kind}
      style={{
        borderTopStyle:
          kind === 'single'
            ? 'solid'
            : kind === 'double'
              ? 'double'
              : kind === 'dotted'
                ? 'dotted'
                : 'dashed',
        borderTopWidth: Math.max(kind === 'double' ? 5 : 1, (w * 4) / 3),
        borderTopColor: '#' + c,
      }}
    />
  );
  const look = tableLook(props?.styleOptions);
  const tile = (item: GalleryItem) => {
    const preset = catalogue?.items.get(item.id);
    const preview = preset && tablePreview(preset, look);
    return (
      <WordRibbonTip label={item.name} key={item.id}>
        <button
          type="button"
          className="wt-tile"
          aria-label={item.name}
          aria-pressed={props?.styleId === item.styleId}
          disabled={busy || !preview || !props}
          onClick={() =>
            void act((d) => applyTableDesign(d, nodeId, item, look), [rowIndex, columnIndex])
          }
        >
          {preview && (
            <svg className="wt-preview" aria-hidden="true" viewBox="-0.5 -0.5 56 41">
              {preview.cells.map(({ r, c, fill, fg }) => (
                <g key={r * 5 + c}>
                  <rect x={c * 11} y={r * 8} width="11" height="8" fill={'#' + fill} />
                  <rect x={c * 11 + 2.5} y={r * 8 + 4.5} width="6" height="1" fill={'#' + fg} />
                </g>
              ))}
              {preview.lines.map(({ d, color, width }, i) => (
                <path key={i} d={d} stroke={'#' + color} strokeWidth={width} fill="none" />
              ))}
            </svg>
          )}
        </button>
      </WordRibbonTip>
    );
  };
  const align = (
    verticalAlign: 'top' | 'center' | 'bottom',
    alignment: 'left' | 'center' | 'right',
  ) =>
    void act(async (d) => {
      const all = (await d.tables.getCells(table)).cells;
      // getCells returns only the first paragraph. Merging preserves each
      // original paragraph, so include the other paragraphs of that same cell.
      const paragraphs = new Map<string, Set<string>>();
      for (const cell of cells) {
        const ids = new Set<string>();
        const first = all.find((c) => c.nodeId === cell.nodeId)?.firstParagraphNodeId;
        if (!first) throw new Error();
        ids.add(first);
        const owner = canvas.current
          ?.querySelector('[data-block-id="' + CSS.escape(first) + '"]')
          ?.closest<HTMLElement>('[data-sd-cell-id]');
        if (owner) {
          for (const p of owner.querySelectorAll<HTMLElement>('.ts-para[data-block-id]')) {
            if (p.dataset.blockId && p.closest('[data-sd-cell-id]') === owner)
              ids.add(p.dataset.blockId);
          }
        }
        paragraphs.set(cell.nodeId, ids);
      }
      await cellGroup(d, async () => {
        for (const cell of cells) {
          check(await d.tables.setCellProperties({ nodeId: cell.nodeId, verticalAlign }, direct));
          for (const paragraph of paragraphs.get(cell.nodeId) ?? [])
            check(
              await d.format.paragraph.setAlignment(
                { target: { kind: 'block', nodeType: 'paragraph', nodeId: paragraph }, alignment },
                direct,
              ),
            );
        }
      });
    });
  const [splitting, setSplitting] = useState(false);
  const [borders, setBorders] = useState(false);
  const mergeCells = () =>
    void act(
      async (d) =>
        cellGroup(d, async () => {
          check(await d.tables.mergeCells({ nodeId, start, end, keepAllContent: true }, direct));
          for (const row of props?.rows ?? []) {
            if (
              row.rowIndex >= start.rowIndex &&
              row.rowIndex <= end.rowIndex &&
              row.heightRule === 'exact' &&
              row.heightPt
            ) {
              check(
                await d.tables.setRowHeight(
                  {
                    nodeId,
                    rowIndex: row.rowIndex,
                    heightPt: row.heightPt,
                    rule: 'atLeast',
                  },
                  direct,
                ),
              );
            }
          }
        }),
      [start.rowIndex, start.columnIndex],
    );
  useImperativeHandle(ref, () => ({
    insert: slide,
    align,
    merge: mergeCells,
    split: () => setSplitting(true),
    borders: () => setBorders(true),
  }));
  const dialogs = (
    <>
      {' '}
      {splitting && (
        <WordTableDialog
          kind="split"
          target={target}
          cancel={() => {
            setSplitting(false);
            requestAnimationFrame(() =>
              instance.focus({ restoreSelection: true, preventScroll: true }),
            );
          }}
          submit={(rows, columns, merge) => {
            setSplitting(false);
            void act(
              async (d) =>
                cellGroup(d, async () => {
                  if (target.merge && merge)
                    check(
                      await d.tables.mergeCells(
                        { nodeId, start, end, keepAllContent: true },
                        direct,
                      ),
                    );
                  const selected =
                    target.merge && merge
                      ? (await d.tables.getCells({ nodeId, ...start })).cells
                      : cells;
                  for (const c of [...selected].reverse()) {
                    const same = c.rowspan === rows && c.colspan === columns;
                    if (same && rows === 1 && columns === 1) continue;
                    if (c.rowspan > 1 && c.rowspan % rows !== 0) throw new Error();
                    if (
                      c.rowspan > 1 ||
                      c.colspan > 1 ||
                      (nodeId.includes('/') && selected.length === 1)
                    ) {
                      if (selected.length !== 1) throw new Error();
                      return splitGridCell(d, nodeId, c, rows, columns);
                    }
                    check(await d.tables.splitCell({ nodeId: c.nodeId, rows, columns }, direct));
                  }
                }),
              [start.rowIndex, start.columnIndex],
            );
          }}
        />
      )}
      {borders && (
        <BorderDialog
          pen={border}
          close={() => {
            setBorders(false);
            instance.focus({ restoreSelection: true, preventScroll: true });
          }}
          apply={(choice, pen, fill) => changeBorder(choice, pen, fill, false)}
        />
      )}
    </>
  );
  if (layout === null) return dialogs;
  return (
    <fieldset
      disabled={busy}
      className="wt-tools"
      aria-label={layout ? '表格布局命令' : '表格设计命令'}
    >
      {dialogs}
      {!layout ? (
        <>
          <div className="wt-options">
            {options.map(([flag, label]) => (
              <label key={flag}>
                <input
                  type="checkbox"
                  checked={look[flag]}
                  disabled={!props}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    void act(async (d) => {
                      // A partial tblLook write otherwise seeds the host's
                      // new-table defaults, changing unrelated checkboxes.
                      const { styleOptions } = await d.tables.getProperties({ nodeId });
                      const look = tableLook(styleOptions);
                      check(
                        await d.tables.applyStyle(
                          { nodeId, styleOptions: { ...look, [flag]: enabled } },
                          direct,
                        ),
                      );
                    });
                  }}
                />
                {label}
              </label>
            ))}
          </div>
          <div className="wt-gallery">
            {tableGallery[0].items.map(tile)}
            <Menu label="表格样式" extra="wt-more" face={<Down />}>
              {() =>
                tableGallery.map(({ label, items }) => (
                  <div key={label}>
                    <strong>{label}</strong>
                    <div className="wt-tiles">{items.map(tile)}</div>
                  </div>
                ))
              }
            </Menu>
          </div>
          <div className="wt-set wt-shade">
            <Menu
              label="底纹"
              face={
                <>
                  <i style={{ '--wb-fill': fill ? '#' + fill : undefined } as React.CSSProperties}>
                    <BorderGlyph name="bucket" />
                    <Down />
                  </i>
                  <span>底纹</span>
                </>
              }
            >
              <div className="wt-swatches">
                {colors.map((color) => (
                  <button
                    type="button"
                    title={'#' + color}
                    aria-label={'底纹 #' + color}
                    key={color}
                    onClick={() => {
                      setFill(color);
                      shade(color);
                    }}
                    style={{ backgroundColor: '#' + color }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setFill(null);
                  shade(null);
                }}
              >
                <Ban size={16} />
                无颜色
              </button>
            </Menu>
          </div>
          <div className="wt-set wt-pens">
            <Menu
              label="边框样式"
              face={
                <>
                  <i>
                    {sample(lineStyle, weight, ink)}
                    <Down />
                  </i>
                  <span>边框样式</span>
                </>
              }
            >
              {lines.map(([key, title]) => (
                <button type="button" key={key} onClick={() => setLineStyle(key)}>
                  {sample(key, weight, ink)}
                  {title}
                </button>
              ))}
            </Menu>
            <div className="wt-stack wt-pen">
              <Menu
                label="笔样式"
                face={
                  <>
                    {sample(lineStyle, 1)}
                    <Down />
                  </>
                }
              >
                {lines.map(([key, title]) => (
                  <button type="button" key={key} onClick={() => setLineStyle(key)}>
                    {sample(key, weight)}
                    {title}
                  </button>
                ))}
              </Menu>
              <Menu
                label="笔粗细"
                face={
                  <>
                    {weight} 磅
                    <Down />
                  </>
                }
              >
                {weights.map((w) => (
                  <button type="button" key={w} onClick={() => setWeight(w)}>
                    {w} 磅 {sample('single', w)}
                  </button>
                ))}
              </Menu>
            </div>
            <Menu
              label="笔颜色"
              face={
                <>
                  <i style={{ '--wb-ink': '#' + ink } as React.CSSProperties}>
                    <BorderGlyph name="pen" />
                    <Down />
                  </i>
                  <span>笔颜色</span>
                </>
              }
            >
              <div className="wt-swatches">
                {colors.map((c) => (
                  <button
                    type="button"
                    title={'#' + c}
                    key={c}
                    onClick={() => setInk(c)}
                    style={{ backgroundColor: '#' + c }}
                  />
                ))}
              </div>
            </Menu>
            <WordBorders
              resume={() => instance.focus({ restoreSelection: true, preventScroll: true })}
              checked={marks}
              refresh={() => inspectAgain((n) => n + 1)}
              grid={gridLines}
              draw={drawing}
              pen={border}
              run={borderAction}
              configure={(choice, pen, shadeColor) => {
                setInk(pen.color);
                setLineStyle(pen.lineStyle);
                setWeight(pen.lineWeightPt);
                changeBorder(choice, pen, shadeColor, false);
              }}
            />
            <WordRibbonTip label="边框刷">
              <button
                type="button"
                aria-label="边框刷"
                aria-pressed={painting}
                onClick={() => {
                  setDrawing(false);
                  setPainting(!painting);
                }}
              >
                <i>
                  <BorderGlyph name="brush" />
                </i>
                <span>边框刷</span>
              </button>
            </WordRibbonTip>
          </div>
        </>
      ) : (
        <>
          <div className="wt-stack wt-main">
            <Menu label="选择" icon="select">
              {(['cell', 'column', 'row', 'table'] as const).map((part, i) => (
                <button
                  key={part}
                  type="button"
                  onClick={() =>
                    void act(
                      async (d) => {
                        const list = (await d.tables.getCells(table)).cells.filter(
                          (c) =>
                            part === 'table' ||
                            (part === 'row'
                              ? c.rowIndex === rowIndex
                              : part === 'column'
                                ? c.columnIndex === columnIndex
                                : c.nodeId === cells[0].nodeId),
                        );
                        const first = list[0]?.firstParagraphNodeId;
                        const last = list.at(-1)?.firstParagraphNodeId;
                        if (
                          !first ||
                          !last ||
                          !canvas.current ||
                          !selectCellRange(instance, first, last, canvas.current)
                        )
                          throw new Error();
                      },
                      undefined,
                      false,
                    )
                  }
                >
                  {['选择单元格', '选择列', '选择行', '选择表格'][i]}
                </button>
              ))}
            </Menu>
            <button
              type="button"
              className="wt-action"
              aria-pressed={gridLines}
              title="查看网格线"
              onClick={() => setGridLines(!gridLines)}
            >
              <i>
                <TableIcon name="grid" />
              </i>
              <span>查看网格线</span>
            </button>
            <Menu label="属性" icon="properties">
              <strong>表格对齐方式</strong>
              {(['left', 'center', 'right'] as const).map((alignment, i) => (
                <button
                  type="button"
                  key={alignment}
                  onClick={() =>
                    void act(async (d) =>
                      check(await d.tables.setLayout({ nodeId, alignment }, direct)),
                    )
                  }
                >
                  {['左对齐', '居中', '右对齐'][i]}
                  {(props?.alignment ?? 'left') === alignment && <Check size={14} />}
                </button>
              ))}
            </Menu>
          </div>
          <div className="wt-set wt-draw">
            {action('draw', '绘制表格', undefined, true, '绘制表格（暂不支持手绘）')}
            {action('erase', '橡皮擦', undefined, true, '橡皮擦（暂不支持擦除单条边框）')}
          </div>
          <div className="wt-set wt-remove">
            <Menu label="删除" icon="delete">
              {(['shiftLeft', 'shiftUp'] as const).map((mode, i) => (
                <button
                  key={mode}
                  type="button"
                  disabled={cells.length !== 1}
                  onClick={() =>
                    void act(async (d) =>
                      check(await d.tables.deleteCell({ nodeId: cells[0].nodeId, mode }, direct)),
                    )
                  }
                >
                  {i ? '删除单元格，上移下方单元格' : '删除单元格，左移右侧单元格'}
                </button>
              ))}
              <button type="button" onClick={() => remove('row')}>
                删除行
              </button>
              <button type="button" onClick={() => remove('column')}>
                删除列
              </button>
              <button type="button" className="wt-danger" onClick={() => remove('table')}>
                删除表格
              </button>
            </Menu>
          </div>
          <div className="wt-set wt-insert">
            {action('above', '上方插入', () => slide('above'), false, '在上方插入行')}
            {action('below', '下方插入', () => slide('below'), false, '在下方插入行')}
            {action('left', '左侧插入', () => slide('left'), false, '在左侧插入列')}
            {action('right', '右侧插入', () => slide('right'), false, '在右侧插入列')}
          </div>
          <div className="wt-stack wt-merge">
            {action('merge', '合并单元格', mergeCells, !target.merge)}
            {action(
              'split',
              '拆分单元格',
              () => setSplitting(true),
              cells.length > 1 && !target.merge,
            )}
            {action(
              'break',
              '拆分表格',
              () =>
                void act(async (d) =>
                  check(await d.tables.split({ nodeId, rowIndex: start.rowIndex }, direct)),
                ),
              start.rowIndex === 0,
            )}
          </div>
          <div className="wt-set wt-fit">
            <Menu icon="fit" label="自动调整">
              {(
                [
                  ['fitContents', '根据内容调整'],
                  ['fitWindow', '根据窗口调整'],
                  ['fixedWidth', '固定列宽'],
                ] as const
              ).map(([autoFitMode, text]) => (
                <button
                  type="button"
                  key={autoFitMode}
                  onClick={() =>
                    void act(async (d) =>
                      check(await d.tables.setLayout({ nodeId, autoFitMode }, direct)),
                    )
                  }
                >
                  {text}
                  {props?.autoFitMode === autoFitMode && <Check size={14} />}
                </button>
              ))}
            </Menu>
          </div>
          <div className="wt-stack wt-dimensions">
            <Size
              icon="height"
              label="行高"
              value={props?.rows?.find((r) => r.rowIndex === rowIndex)?.heightPt}
              apply={(heightPt) =>
                void act(async (d) =>
                  check(
                    await d.tables.setRowHeight(
                      { nodeId, rowIndex, heightPt, rule: 'atLeast' },
                      direct,
                    ),
                  ),
                )
              }
            />
            <Size
              icon="width"
              label="列宽"
              value={measured?.total}
              apply={(widthPt) =>
                void act(async (d) => {
                  const grid = props?.columns?.length
                    ? cellWidths(props.columns, 0, props.columns.length)
                    : undefined;
                  if (!grid || grid.widths.length === 1) {
                    if (span !== 1) throw new Error('missing grid');
                    return check(
                      await d.tables.setColumnWidth({ nodeId, columnIndex, widthPt }, direct),
                    );
                  }
                  const widths = resizedGrid(grid.widths, firstColumn, span, widthPt);
                  await cellGroup(d, async () => {
                    for (const [i, width] of widths.entries()) {
                      if (Math.abs(width - grid.widths[i]) < 0.001) continue;
                      check(
                        await d.tables.setColumnWidth(
                          { nodeId, columnIndex: i, widthPt: width },
                          direct,
                        ),
                      );
                    }
                  });
                })
              }
            />
          </div>
          <div className="wt-stack wt-distribute">
            {action(
              'rows',
              '平均分布行',
              () =>
                void act(async (d) =>
                  cellGroup(d, async () => {
                    check(await d.tables.distributeRows(table, direct));
                    // Fixed heights clip wrapped content after distribution. Keep the same
                    // minimum height and let longer cells expand with their paragraphs.
                    const { rows } = await d.tables.getProperties(table);
                    for (const row of rows ?? []) {
                      if (row.heightRule === 'exact' && row.heightPt)
                        check(
                          await d.tables.setRowHeight(
                            {
                              nodeId,
                              rowIndex: row.rowIndex,
                              heightPt: row.heightPt,
                              rule: 'atLeast',
                            },
                            direct,
                          ),
                        );
                    }
                  }),
                ),
            )}
            {action(
              'columns',
              '平均分布列',
              () => void act(async (d) => check(await d.tables.distributeColumns(table, direct))),
            )}
          </div>
          <div className="wt-align">
            {(['top', 'center', 'bottom'] as const).map((y, i) =>
              (['left', 'center', 'right'] as const).map((x, j) => {
                const title = ['顶端', '中部', '底端'][i] + ['左对齐', '居中', '右对齐'][j];
                return (
                  <WordRibbonTip label={title} key={title}>
                    <button
                      type="button"
                      aria-label={title}
                      aria-pressed={position === y + '-' + x}
                      onClick={() => align(y, x)}
                    >
                      <i className="wt-lines" data-v={y} data-h={x}>
                        <b />
                        <b />
                        <b />
                      </i>
                    </button>
                  </WordRibbonTip>
                );
              }),
            )}
          </div>
          <div className="wt-set wt-space">
            {action('direction', '文字方向', undefined, true, '文字方向（暂不支持竖排）')}
            <Menu label="单元格边距" icon="margin">
              <strong>单元格边距</strong>
              {[0, 0.1, 0.19, 0.25, 0.5].map((n) => (
                <button
                  type="button"
                  key={n}
                  onClick={() =>
                    void act(async (d) => {
                      const pt = (n * 72) / 2.54;
                      check(
                        await d.tables.setTableOptions(
                          {
                            nodeId,
                            defaultCellMargins: {
                              leftPt: pt,
                              rightPt: pt,
                              topPt: pt,
                              bottomPt: pt,
                            },
                          },
                          direct,
                        ),
                      );
                    })
                  }
                >
                  四周 {n} 厘米
                </button>
              ))}
            </Menu>
          </div>
          <div className="wt-set wt-data">
            <Menu label="排序" icon="sort">
              <strong>按第 {columnIndex + 1} 列排序</strong>
              {(['text', 'number'] as const).map((type) =>
                (['ascending', 'descending'] as const).map((direction, i) => (
                  <button
                    type="button"
                    key={type + direction}
                    onClick={() =>
                      void act(async (d) =>
                        check(
                          await d.tables.sort(
                            { nodeId, keys: [{ columnIndex, direction, type }], skipHeaderRows: 1 },
                            direct,
                          ),
                        ),
                      )
                    }
                  >
                    {type === 'number' ? '数字' : '文本'}
                    {i ? '降序' : '升序'}（保留首行）
                  </button>
                )),
              )}
            </Menu>
            <div className="wt-stack">
              <Menu label="重复标题行" icon="repeat">
                {[true, false].map((repeatHeader) => (
                  <button
                    type="button"
                    key={String(repeatHeader)}
                    onClick={() =>
                      void act(async (d) =>
                        cellGroup(d, async () => {
                          for (let i = 0; i <= end.rowIndex; i++)
                            check(
                              await d.tables.setRowOptions(
                                { nodeId, rowIndex: i, repeatHeader },
                                direct,
                              ),
                            );
                        }),
                      )
                    }
                  >
                    {repeatHeader ? '重复' : '取消重复'}前 {end.rowIndex + 1} 行
                  </button>
                ))}
              </Menu>
              <Menu label="转换为文本" icon="text">
                <strong>文字分隔符</strong>
                {(['tab', 'comma', 'paragraph'] as const).map((delimiter, i) => (
                  <button
                    type="button"
                    key={delimiter}
                    onClick={() =>
                      void act(async (d) =>
                        check(await d.tables.convertToText({ nodeId, delimiter }, direct)),
                      )
                    }
                  >
                    {['制表符', '逗号', '段落标记'][i]}
                  </button>
                ))}
              </Menu>
              {action('formula', '公式', undefined, true, '公式（暂不支持表格计算域）')}
            </div>
          </div>
        </>
      )}
    </fieldset>
  );
}
