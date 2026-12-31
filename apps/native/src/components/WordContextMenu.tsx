import { pasteModes, readPasteData, type PasteMode } from './word-clipboard';
import { useEffect, useRef, useState, type RefObject, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { DropdownMenu as Menu } from 'radix-ui';
import { ChevronRight } from 'lucide-react';
import type { SuperDocInstance } from '@superdoc/react';
import { contextSelection } from './word-context';
import type { BuiltInCommandId, SelectionTarget } from 'superdoc/ui';
import type { TableActions } from './WordTable';
import { cellEndpoints, clearCellRange } from './word-table-selection';
import { currentTable, replaceCells, singleCellText, type TableTarget } from './word-table';
import { continuationOwner, nestedParagraphAt, nestedTextOffset } from './word-equation-layout';
import { wordDocumentTarget } from './word-shortcuts';
import './word-context-menu.css';

type Canvas = RefObject<HTMLDivElement | null>;
type Location = {
  id: number;
  boundary: HTMLElement;
  x: number;
  y: number;
  selected: boolean;
  locked: boolean;
  target?: TableTarget;
};
export function useWordContext(
  canvas: Canvas,
  instance: SuperDocInstance | null,
  protectedBlocks?: RefObject<Set<string>>,
) {
  const [menu, setMenu] = useState<Location>();
  const request = useRef(0);
  useEffect(() => {
    const root = canvas.current;
    if (!root || !instance) return;
    const editor = instance;
    function dismiss() {
      request.current++;
      setMenu(undefined);
    }
    async function show(event: MouseEvent | KeyboardEvent) {
      if (
        !root ||
        event.defaultPrevented ||
        !(event.target instanceof Element) ||
        !root.contains(event.target) ||
        !wordDocumentTarget(event.target)
      )
        return;
      const keyboard = event instanceof KeyboardEvent;
      if (keyboard && !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')))
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const id = ++request.current;
      const marks = [...root.querySelectorAll<HTMLElement>('.ts-sel,[data-wt-selected]')];
      const r = (
        marks[0] ??
        root.querySelector('[data-v2-local-selection-caret]') ??
        root
      ).getBoundingClientRect();
      const x = keyboard ? r.left + 3 : event.clientX,
        y = keyboard ? r.bottom : event.clientY;
      try {
        let clicked: SelectionTarget | undefined;
        if (!keyboard) {
          const hit = editor.ui.contextMenu.contextAt({ x, y });
          const inside = marks.some((el) => {
            const b = el.getBoundingClientRect();
            return b.left <= x && b.right >= x && b.top <= y && b.bottom >= y;
          });
          if (!inside && !hit.insideSelection) {
            const cell = [...root.querySelectorAll<HTMLElement>('.ts-tchrome-cell')].find((c) => {
              const b = c.getBoundingClientRect();
              return b.left <= x && x < b.right && b.top <= y && y < b.bottom;
            });
            const lines = cell?.querySelectorAll<HTMLElement>('.ts-para[data-block-id]');
            const para =
              nestedParagraphAt(root, x, y) ??
              continuationOwner(root, x, y) ??
              event.target.closest<HTMLElement>('.ts-para[data-block-id]') ??
              (lines &&
                ([...lines].find((p) => p.getBoundingClientRect().bottom >= y) ??
                  lines[lines.length - 1]));
            const blockId = para?.dataset.blockId;
            const point =
              para && blockId
                ? { kind: 'text' as const, blockId, offset: nestedTextOffset(para, x, y) }
                : undefined;
            const target = point
              ? { kind: 'selection' as const, start: point, end: point }
              : hit.position?.target;
            if (!target) return;
            clearCellRange(editor, root);
            if (!editor.ui.selection.apply(target).ok) return;
            clicked = target;
          }
        }
        const table = await editor.ui.tables.getContextAsync();
        if (request.current !== id) return;
        const target = currentTable(table, protectedBlocks?.current);
        const selection = editor.ui.selection.getSnapshot();
        const { locked, selected } = contextSelection(
          clicked,
          selection.selectionTarget,
          !!cellEndpoints(editor) || !selection.empty,
          protectedBlocks?.current,
        );
        setMenu({
          boundary: root,
          id,
          x,
          y,
          selected,
          locked: locked || (table.inTable && !target),
          target,
        });
      } catch {
        dismiss();
      }
    }
    const abort = new AbortController();
    const capture = { capture: true, signal: abort.signal };
    root.addEventListener('contextmenu', show, capture);
    window.addEventListener('keydown', show, capture);
    root.addEventListener('wheel', dismiss, capture);

    return () => {
      abort.abort();
      dismiss();
    };
  }, [canvas, instance, protectedBlocks]);
  return { menu, close: () => setMenu(undefined) };
}

function item(label: string, action: () => void, disabled = false) {
  return (
    <Menu.Item key={label} className="wc-item" disabled={disabled} onSelect={action}>
      {label}
    </Menu.Item>
  );
}
function submenu(boundary: HTMLElement, label: string, children: ReactNode) {
  return (
    <Menu.Sub>
      <Menu.SubTrigger className="wc-item">
        {label}
        <ChevronRight size={14} strokeWidth={2.4} />
      </Menu.SubTrigger>
      <Menu.Portal container={boundary.closest('dialog') ?? undefined}>
        <Menu.SubContent
          className="wb-menu wc-menu"
          collisionPadding={6}
          collisionBoundary={boundary}
          sideOffset={-2}
          alignOffset={-5}
        >
          {children}
        </Menu.SubContent>
      </Menu.Portal>
    </Menu.Sub>
  );
}

export default function WordContextMenu({
  menu,
  chooseDocx,
  close,
  instance,
  canvas,
  notice,
  table,
  actions,
  remove,
  format,
  link,
}: {
  menu: Location;
  chooseDocx?: () => void;
  close: () => void;
  instance: SuperDocInstance;
  canvas: Canvas;
  notice: (s: string) => void;
  table?: TableTarget;
  actions: RefObject<TableActions | null>;
  remove: (target: TableTarget) => void;
  format: (id: BuiltInCommandId, value?: string) => void;
  link: () => void;
}) {
  const resume = () => instance.focus({ preventScroll: true, restoreSelection: true });
  const external = useRef(false);
  const target = menu.target;
  const active = !!target && JSON.stringify(table) === JSON.stringify(target);
  function act(run: (tools: TableActions) => void) {
    if (!active || !actions.current) return notice('表格选区已变化，请重新选择。');
    run(actions.current);
  }
  async function clipboard(cmd: 'cut' | 'copy' | 'paste', mode: PasteMode = 'source') {
    resume();
    try {
      const root = canvas.current;
      const host = root?.querySelector('[data-v2-ime-host]');
      const doc = instance.activeEditor?.doc;
      if (!host || !root || !doc) return;
      const range = cellEndpoints(instance);
      const before = instance.ui.selection.getSnapshot().selectionTarget;
      const data = new DataTransfer();
      const unchanged = () =>
        root.isConnected &&
        JSON.stringify(before) ===
          JSON.stringify(instance.ui.selection.getSnapshot().selectionTarget) &&
        JSON.stringify(range) === JSON.stringify(cellEndpoints(instance));
      if (cmd !== 'paste') {
        if (range && target?.cells.length === 1) {
          data.setData('text/plain', await singleCellText(doc, target, cmd === 'cut'));
        } else
          host.dispatchEvent(
            new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }),
          );
        if (!data.getData('text/plain') && before && !range) {
          const { payload } = await doc.clipboard.serializeSelection({
            target: before,
            includeHtml: true,
          });
          for (const { type, data: value } of payload.items)
            if (typeof value === 'string') data.setData(type, value);
        }
        const plain = data.getData('text/plain');
        if (!plain) throw new Error();
        const html = data.getData('text/html');
        if (html && typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
          await navigator.clipboard.write([
            new ClipboardItem({
              'text/plain': new Blob([plain], { type: 'text/plain' }),
              'text/html': new Blob([html], { type: 'text/html' }),
            }),
          ]);
        } else await navigator.clipboard.writeText(plain);
        if (cmd === 'copy' || !unchanged()) return;
        if (range && target && active) {
          clearCellRange(instance, root);
          await replaceCells(instance, target, '');
        } else if (!range && before) {
          const result = await doc.delete(
            { target: before, behavior: 'exact' },
            { changeMode: 'direct' },
          );
          if (!result.success) throw new Error();
        }
        return;
      }
      const contents = await readPasteData(mode);
      if (!unchanged()) return notice('选区已变化，请重新粘贴。');
      if (!contents.types.length) return notice('没有可粘贴的内容。');
      const event = new ClipboardEvent('paste', {
        clipboardData: contents,
        bubbles: true,
        cancelable: true,
      });
      pasteModes.set(event, mode);
      host.dispatchEvent(event);
    } catch {
      notice('无法直接访问剪贴板，请使用键盘快捷键。');
    }
  }
  const sub = (label: string, children: ReactNode) => submenu(menu.boundary, label, children);
  const sep = <Menu.Separator className="wb-divider" />;
  return createPortal(
    <Menu.Root
      modal={false}
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Menu.Trigger
        className="wc-anchor"
        style={{ left: menu.x, top: menu.y }}
        aria-hidden
        tabIndex={-1}
      />
      <Menu.Portal container={menu.boundary.closest('dialog') ?? undefined}>
        <Menu.Content
          className="wb-menu wc-menu"
          aria-label={target ? '表格快捷菜单' : '正文快捷菜单'}
          align="start"
          side="bottom"
          collisionBoundary={menu.boundary}
          collisionPadding={6}
          onFocusOutside={(e) => {
            if (e.target instanceof Element && e.target.matches('[data-v2-ime-host]'))
              e.preventDefault();
          }}
          onPointerDownOutside={() => {
            external.current = true;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (
              !external.current &&
              !document.querySelector('.word-pane dialog[open],.wt-dialog[open]')
            )
              resume();
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {item('剪切', () => void clipboard('cut'), menu.locked || !menu.selected)}
          {item('复制', () => void clipboard('copy'), !menu.selected)}
          {item('粘贴', () => void clipboard('paste'), menu.locked)}
          {!menu.locked &&
            sub(
              '选择性粘贴',
              <>
                {item('保留源格式', () => void clipboard('paste'))}
                {item('合并格式', () => void clipboard('paste', 'merge'))}
                {item('仅保留文本', () => void clipboard('paste', 'plain'))}
                {item('粘贴为图片', () => void clipboard('paste', 'picture'))}
                {chooseDocx && (
                  <>
                    {sep}
                    {item('在新标签页打开 Word 文件…', chooseDocx)}
                  </>
                )}
              </>,
            )}
          {!menu.locked && (
            <>
              {sep}
              {target ? (
                <>
                  {sub(
                    '插入',
                    <>
                      {item('列(在左侧)', () => act((a) => a.insert('left')))}
                      {item('列(在右侧)', () => act((a) => a.insert('right')))}
                      {item('行(在上方)', () => act((a) => a.insert('above')))}
                      {item('行(在下方)', () => act((a) => a.insert('below')))}
                    </>,
                  )}
                  {item('删除单元格…', () => act(() => remove(target)))}
                  {target.merge
                    ? item('合并单元格', () => act((a) => a.merge()))
                    : item('拆分单元格…', () => act((a) => a.split()), target.cells.length > 1)}
                  {item('边框和底纹…', () => act((a) => a.borders()))}
                  {sub(
                    '单元格对齐方式',
                    (['top', 'center', 'bottom'] as const).map((v, i) => (
                      <div key={v}>
                        {i > 0 && sep}
                        {(['left', 'center', 'right'] as const).map((h, j) =>
                          item(
                            [
                              ['靠上左对齐', '靠上居中', '靠上右对齐'],
                              ['中部左对齐', '居中', '中部右对齐'],
                              ['靠下左对齐', '靠下居中', '靠下右对齐'],
                            ][i][j],
                            () => act((a) => a.align(v, h)),
                          ),
                        )}
                      </div>
                    )),
                  )}
                </>
              ) : (
                <>
                  {sub(
                    '字体',
                    <>
                      {item('加粗', () => format('bold'))}
                      {item('斜体', () => format('italic'))}
                      {item('下划线', () => format('underline'))}
                      {sep}
                      {item('清除格式', () => format('clear-formatting'))}
                    </>,
                  )}
                  {sub(
                    '段落',
                    <>
                      {['左对齐', '居中', '右对齐', '两端对齐'].map((n, i) =>
                        item(n, () =>
                          format('text-align', ['left', 'center', 'right', 'justify'][i]),
                        ),
                      )}
                    </>,
                  )}
                </>
              )}
              {!target?.merge && (
                <>
                  {sep}
                  {item('超链接…', link)}
                </>
              )}
            </>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>,
    menu.boundary.closest('dialog') ?? document.body,
  );
}
