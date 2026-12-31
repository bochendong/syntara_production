import { useWordPortal } from './word-editor/word-portal';
import { useState, useRef, type ReactNode, type RefObject } from 'react';
import { Popover } from 'radix-ui';
import {
  Bookmark,
  Clipboard,
  FileImage,
  Link2,
  LinkIcon,
  FilePlus2,
  FileText,
  BetweenHorizontalStart,
  FileX2,
  ChevronDown,
  Pi,
  BookOpenText,
  Hash,
  FilePenLine,
} from 'lucide-react';
import type { SuperDocInstance } from '@superdoc/react';
import { insertionPoint, insertWordContent } from './word-insert';
import { selectionLocked } from './word-context';
import { picture } from './WordInsertDialog';
import { commonEquations, Formula } from './WordEquation';
import { wordKeyLabel } from './word-shortcuts';
import { pageFlow, ensure, type Design, type Part } from './word-page-tools';
import WordInsertOptions, { type Option } from './WordInsertOptions';
import './word-insert-bar.css';

type Props = {
  canvas: RefObject<HTMLDivElement | null>;
  instance: SuperDocInstance | null;
  promptBlocks?: RefObject<Set<string>>;
  table: boolean;
  equationsOnly?: boolean;
  openInsert: (kind: 'formula' | 'link', source?: string) => void;
  changed: () => void;
  notice: (s: string) => void;
  children: ReactNode;
};

function Icon({ name }: { name: string }) {
  const page = name === '页面';
  return (
    <svg
      className="wib-icon"
      aria-hidden
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.1"
      strokeLinejoin="round"
    >
      {name === '图片' ? (
        <>
          <rect x="2" y="5" width="28" height="21" />
          <path d="m3 19 8-8 14 14H3Z M18 18l4-4 7 8v3h-4Z" fill="#a5d8ff" stroke="#4984b7" />
          <circle cx="24" cy="10" r="2" fill="#efaa51" stroke="none" />
        </>
      ) : name === '链接' ? (
        <path
          d="M11 20H9a7 7 0 0 1 0-14h5a7 7 0 0 1 7 7 M21 12h2a7 7 0 0 1 0 14h-5a7 7 0 0 1-7-7 M8 16h16"
          transform="translate(0 1) scale(1 .94)"
        />
      ) : name === '公式' ? (
        <path d="M3 6h26M10 6v16q0 4-1 6M21 6v18q0 5 6 3" strokeWidth="1.4" />
      ) : name === '符号' ? (
        <path d="M4 27h8v-2C-2 18 5 3 16 3s18 15 4 22v2h8" strokeWidth="1.4" />
      ) : (
        <>
          <path d="M5 2h13l9 9v19H5zM18 2v9h9" />
          {page ? (
            <path d="M8 11h7M8 15h15M8 19h11M8 23h15" />
          ) : name === '页码' ? (
            <path d="M15 14l-2 12m7-12-2 12m-7-8h11m-12 4h11" stroke="#328ad0" strokeWidth="1.4" />
          ) : (
            <rect
              x="8"
              y={name === '页眉' ? 4 : 23}
              height="4"
              width={name === '页眉' ? 9 : 16}
              fill="#ffe4af"
              stroke="#dd8d35"
            />
          )}
        </>
      )}
    </svg>
  );
}

function Menu({
  name,
  children,
  primary,
  disabled = false,
}: {
  name: string;
  children: ReactNode;
  primary?: () => void;
  disabled?: boolean;
}) {
  const host = useWordPortal();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const arrow = <ChevronDown size={10} strokeWidth={3} aria-hidden />;
  const btn = (
    <Popover.Trigger
      ref={trigger}
      type="button"
      disabled={disabled}
      aria-label={primary ? '公式模板' : name}
      title={primary ? '内置公式' : name}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setOpen(true);
        }
      }}
    >
      {primary ? (
        arrow
      ) : (
        <>
          <i>
            <Icon name={name} />
            {arrow}
          </i>
          {name}
        </>
      )}
    </Popover.Trigger>
  );
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      {primary ? (
        <div className="wib-split">
          <button
            type="button"
            disabled={disabled}
            aria-label={name}
            title={wordKeyLabel('公式', 'formula')}
            onClick={primary}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setOpen(true);
              }
            }}
          >
            <i>
              <Icon name={name} />
            </i>
            {name}
          </button>
          {btn}
        </div>
      ) : (
        btn
      )}
      <Popover.Portal container={host}>
        <Popover.Content
          className="wib-popup"
          aria-label={name + '选项'}
          sideOffset={primary ? 3 : -23}
          align="start"
          alignOffset={primary ? -39 : 0}
          collisionPadding={8}
          onEscapeKeyDown={() => trigger.current?.focus()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onClick={(e) => {
            if ((e.target as Element).closest('button:enabled')) setOpen(false);
          }}
          onKeyDown={(e) => {
            const all = Array.from(
              e.currentTarget.querySelectorAll('button:enabled'),
            ) as HTMLButtonElement[];
            const current = all.indexOf(document.activeElement as HTMLButtonElement);
            const step = (e.target as Element).closest('.wib-symbols') ? 8 : 1;
            const offset = (
              {
                ArrowDown: step,
                ArrowUp: -step,
                ArrowLeft: -1,
                ArrowRight: 1,
                Home: -current,
                End: all.length - 1 - current,
              } as Record<string, number>
            )[e.key];
            if (offset === undefined) return;
            e.preventDefault();
            all[(current + offset + all.length) % all.length]?.focus();
          }}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const initialSymbols = Array.from('±×÷≈≠≤≥∞πθ√∑∫∂→°');
const names = { header: '页眉', footer: '页脚' };
const designs: Record<Design, string> = { blank: '空白', columns: '空白（三栏）', title: '标题' };
export default function WordInsertBar({
  canvas,
  instance,
  promptBlocks,
  table,
  equationsOnly,
  changed,
  notice,
  openInsert,
  children,
}: Props) {
  const [option, setOption] = useState<Option | null>(null);
  const [recent, setRecent] = useState(initialSymbols);
  const file = useRef<HTMLInputElement>(null);
  const target = useRef<ReturnType<typeof insertionPoint>>(null);
  const doc = instance?.activeEditor?.doc;
  const blocked = !doc;
  function at() {
    const snap = instance?.ui.selection.getSnapshot();
    const selection = insertionPoint(snap?.selectionTarget ?? null);
    if (
      snap?.status !== 'ready' ||
      selection?.end.kind !== 'text' ||
      selectionLocked(snap.selectionTarget, promptBlocks?.current)
    ) {
      notice('请先在可编辑的正文中放置光标。');
      return null;
    }
    return selection;
  }
  async function apply(action: () => Promise<void>, message: string) {
    try {
      await action();
      changed();
    } catch {
      notice(message);
    } finally {
      instance?.focus({ restoreSelection: true, preventScroll: true });
    }
  }
  function page(mode: 'blank' | 'break' | 'remove') {
    const p = at()?.end;
    if (!doc || p?.kind !== 'text') return;
    void apply(async () => {
      const point = await pageFlow(doc, p, mode);
      instance?.ui.selection.apply({ kind: 'selection', start: point, end: point });
      // The transaction finishes before the new page is painted. Empty
      // paragraphs have no text range for the SDK viewport to scroll to.
      const root = canvas.current;
      if (!root) return;
      let remaining = 30;
      const reveal = () => {
        if (!root.isConnected || !root.clientHeight) return;
        const paragraph = root.querySelector<HTMLElement>(
          '.ts-para[data-block-id="' + CSS.escape(point.blockId) + '"]',
        );
        if (!paragraph?.offsetHeight) {
          if (--remaining > 0) requestAnimationFrame(reveal);
          return;
        }
        const rect = paragraph.getBoundingClientRect();
        const viewport = root.getBoundingClientRect();
        if (rect.top < viewport.top || rect.bottom > viewport.bottom)
          paragraph.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      };
      requestAnimationFrame(() => requestAnimationFrame(reveal));
    }, '无法在此处分页，请在正文段落中重试。');
  }
  function addImage(clipboard: boolean) {
    const selection = at();
    if (!instance || !selection) return;
    if (!clipboard) {
      target.current = selection;
      file.current?.click();
      return;
    }
    void apply(async () => {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t === 'image/png' || t === 'image/jpeg');
        if (!type) continue;
        const image = await picture(new File([await item.getType(type)], '剪贴板图片', { type }));
        await insertWordContent(instance, selection, image, canvas.current);
        return;
      }
      throw new Error();
    }, '无法读取剪贴板图片。请在正文中直接粘贴 PNG 或 JPEG 图片。');
  }
  function symbol(value: string) {
    const selection = at();
    if (!doc || !selection || selection.end.kind !== 'text') return;
    const point = selection.end;
    void apply(async () => {
      ensure(await doc.insert({ target: selection, value }, { changeMode: 'direct' }));
      const next = { ...point, offset: point.offset + value.length };
      instance?.ui.selection.apply({ kind: 'selection', start: next, end: next });
      setRecent((old) => [value, ...old.filter((v) => v !== value)].slice(0, 16));
    }, '无法在此处插入符号。');
  }
  function part(kind: Part) {
    const name = names[kind];
    return (
      <Menu name={name} disabled={blocked}>
        <h4>内置</h4>
        <div className="wib-designs">
          {(Object.keys(designs) as Design[]).map((d) => (
            <button type="button" key={d} onClick={() => setOption({ type: kind, design: d })}>
              <i aria-hidden data-kind={kind} data-design={d}>
                <b />
                {d === 'columns' && (
                  <>
                    <b />
                    <b />
                  </>
                )}
              </i>
              {designs[d]}
            </button>
          ))}
        </div>
        <hr />
        <button type="button" onClick={() => setOption({ type: kind })}>
          <FilePenLine />
          编辑{name}
        </button>
        <button type="button" onClick={() => setOption({ type: kind, remove: true })}>
          <FileX2 />
          删除{name}
        </button>
      </Menu>
    );
  }
  const equationTools = (
    <>
      <div className="wr-commands">
        <Menu name="公式" disabled={blocked} primary={() => openInsert('formula')}>
          <h4>内置</h4>
          {commonEquations.map(([name, tex]) => (
            <button
              type="button"
              className="wib-formula"
              aria-label={name}
              key={name}
              onClick={() => openInsert('formula', tex)}
            >
              <span>{name}</span>
              <Formula tex={tex} />
            </button>
          ))}
          <hr />
          <button type="button" onClick={() => openInsert('formula')}>
            <Pi />
            插入新公式
          </button>
        </Menu>
        <Menu name="符号" disabled={blocked}>
          <h4>常用符号</h4>
          <div className="wib-symbols">
            {recent.map((v) => (
              <button type="button" key={v} onClick={() => symbol(v)}>
                {v}
              </button>
            ))}
          </div>
          <hr />
          <button type="button" onClick={() => setOption({ type: 'symbols' })}>
            其他符号…
          </button>
        </Menu>
      </div>
      {option && instance && doc && (
        <WordInsertOptions
          option={option}
          instance={instance}
          doc={doc}
          promptBlocks={promptBlocks}
          changed={changed}
          symbol={symbol}
          close={() => {
            setOption(null);
            requestAnimationFrame(() =>
              instance.focus({ restoreSelection: true, preventScroll: true }),
            );
          }}
        />
      )}
    </>
  );
  if (equationsOnly) return equationTools;
  return (
    <>
      <div className="wr-commands">
        <Menu name="页面" disabled={blocked || table}>
          {!promptBlocks && (
            <button type="button" onClick={() => setOption({ type: 'cover' })}>
              <BookOpenText />
              封面…
            </button>
          )}
          <button type="button" onClick={() => page('blank')}>
            <FilePlus2 />
            空白页
          </button>
          <button type="button" onClick={() => page('break')}>
            <BetweenHorizontalStart />
            分页符
          </button>
          <hr />
          <button type="button" onClick={() => page('remove')}>
            <FileText />
            取消段前分页
          </button>
        </Menu>
      </div>
      <div className="wr-commands">{children}</div>
      <div className="wr-commands">
        <Menu name="图片" disabled={blocked}>
          <button type="button" onClick={() => addImage(false)}>
            <FileImage />
            来自文件的图片…
          </button>
          <button type="button" onClick={() => addImage(true)}>
            <Clipboard />
            来自剪贴板
          </button>
        </Menu>
        <input
          hidden
          ref={file}
          type="file"
          accept="image/png,image/jpeg"
          onChange={(e) => {
            const item = e.target.files?.[0],
              selection = target.current;
            e.target.value = '';
            target.current = null;
            if (!item || !selection || !instance) return;
            void apply(async () => {
              await insertWordContent(instance, selection, await picture(item), canvas.current);
            }, '无法插入图片，请选择 10 MB 以内的 PNG 或 JPEG 文件。');
          }}
        />
      </div>
      <div className="wr-commands">
        <Menu name="链接" disabled={blocked}>
          <button
            type="button"
            title={wordKeyLabel('链接', 'link')}
            onClick={() => openInsert('link')}
          >
            <Link2 />
            链接…
          </button>
          <button type="button" onClick={() => setOption({ type: 'mark' })}>
            <Bookmark />
            书签…
          </button>
          <button type="button" onClick={() => setOption({ type: 'ref' })}>
            <LinkIcon />
            交叉引用…
          </button>
        </Menu>
      </div>
      {!promptBlocks && (
        <div className="wr-commands">
          {part('header')}
          {part('footer')}
          <Menu name="页码" disabled={blocked}>
            <button type="button" onClick={() => setOption({ type: 'number' })}>
              <Hash />
              页码…
            </button>
            <button type="button" onClick={() => setOption({ type: 'number', format: true })}>
              <FilePenLine />
              设置页码格式…
            </button>
            <button type="button" onClick={() => setOption({ type: 'number', remove: true })}>
              <FileX2 />
              删除页码
            </button>
          </Menu>
        </div>
      )}
      {equationTools}
    </>
  );
}
