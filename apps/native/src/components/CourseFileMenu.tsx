import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
} from 'react';
import { ArrowUpRightSquare, Check, Copy, MessageSquarePlus, type LucideIcon } from 'lucide-react';
import type { WorkspaceChat } from '../lib/use-chat-file-drop';
import type { WorkspaceFileReader } from '../data/chat-files';
import { WorkspaceError } from '../data/workspace-files';
import folderIcon from '../assets/course-files/folder.png?url';
import './course-file-menu.css';

export type FileAction = {
  label: string;
  icon: LucideIcon;
  run: () => void | Promise<void>;
  divider?: boolean;
};

type Menu = { x: number; y: number; target: HTMLElement; items: FileAction[] };
type Options = {
  title: string;
  description?: string;
  confirm: string;
  initial?: string;
  suffix?: string;
  locations?: { id: string; name: string }[];
  versions?: boolean;
  destructive?: boolean;
  submit: (value: string) => void | Promise<void>;
};

function failure(error: unknown) {
  return error instanceof WorkspaceError ? error.message : '操作失败，请重试。';
}

export function useFileMenu(chatFiles?: WorkspaceChat) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dialog, prompt] = useState<Options | null>(null);
  const [error, setError] = useState('');
  function open(event: MouseEvent<HTMLElement>, items: FileAction[]) {
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    target.focus({ preventScroll: true });
    const rect = target.getBoundingClientRect();
    const anchor = event.type === 'click' || (!event.clientX && !event.clientY);
    setError('');
    setMenu({
      x: anchor ? rect.left : event.clientX,
      y: anchor ? rect.bottom + 4 : event.clientY,
      target,
      items,
    });
  }
  function item(name: string, onOpen: () => void, extra: FileAction[] = []) {
    return {
      name,
      onOpen,
      onContextMenu: (event: MouseEvent<HTMLElement>) =>
        open(event, [
          { label: '打开', icon: ArrowUpRightSquare, run: onOpen },
          ...extra,
          {
            label: '拷贝名称',
            icon: Copy,
            divider: true,
            run: () => navigator.clipboard.writeText(name),
          },
        ]),
    };
  }
  function fileItem(
    name: string,
    onOpen: () => void,
    read: WorkspaceFileReader,
    extra: FileAction[] = [],
  ) {
    if (!chatFiles) return item(name, onOpen, extra);
    return {
      ...item(name, onOpen, [
        { label: '添加到聊天', icon: MessageSquarePlus, run: () => chatFiles.add(read) },
        ...extra,
      ]),
      onDragStart: (event: DragEvent<HTMLElement>) => chatFiles.startDrag(event.dataTransfer, read),
    };
  }
  return {
    item,
    fileItem,
    open,
    prompt,
    error,
    setError,
    controls: (
      <>
        {menu && <ContextMenu menu={menu} close={() => setMenu(null)} onError={setError} />}
        {dialog && <ActionDialog options={dialog} close={() => prompt(null)} />}
      </>
    ),
  };
}

function ContextMenu({
  menu,
  close,
  onError,
}: {
  menu: Menu;
  close: () => void;
  onError: (error: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    const parent = node.parentElement!.getBoundingClientRect();
    const left = Math.max(parent.left, 0) + 6;
    const top = Math.max(parent.top, 0) + 6;
    const right = Math.min(parent.right, window.innerWidth) - 6;
    const bottom = Math.min(parent.bottom, window.innerHeight) - 6;
    node.style.left =
      Math.max(left, Math.min(menu.x, right - node.offsetWidth)) - parent.left + 'px';
    const y = menu.y + node.offsetHeight > bottom ? menu.y - node.offsetHeight : menu.y;
    node.style.top = Math.max(top, Math.min(y, bottom - node.offsetHeight)) - parent.top + 'px';
    menu.target.setAttribute('data-menu-open', 'true');
    node.focus({ preventScroll: true });
    return () => {
      menu.target.removeAttribute('data-menu-open');
    };
  }, [menu]);
  useEffect(() => {
    const dismiss = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, [close]);

  return (
    <div
      className="cf-context"
      role="menu"
      aria-label="工作空间操作"
      tabIndex={-1}
      ref={ref}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape' || event.key === 'Tab') {
          event.preventDefault();
          close();
          menu.target.focus({ preventScroll: true });
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
        const index = buttons.findIndex((button) => button === document.activeElement);
        const last = buttons.length - 1;
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : event.key === 'ArrowDown'
                ? (index + 1) % buttons.length
                : index <= 0
                  ? last
                  : index - 1;
        buttons[next]?.focus();
      }}
    >
      {menu.items.map(({ icon: Icon, label, run, divider }) => (
        <div role="none" key={label}>
          {divider && <hr />}
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={async () => {
              close();
              menu.target.focus({ preventScroll: true });
              try {
                await run();
              } catch (error) {
                onError(failure(error));
              }
            }}
          >
            <Icon size={16} />
            {label}
          </button>
        </div>
      ))}
    </div>
  );
}

function ActionDialog({ options, close }: { options: Options; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(options.initial ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    node.querySelector<HTMLInputElement>('input[type=text]')?.select();
    return () => node.close();
  }, []);
  return (
    <dialog
      className="cf-dialog"
      aria-label={options.title}
      ref={ref}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          try {
            await options.submit(value.trim());
            close();
          } catch (error) {
            setError(failure(error));
            setBusy(false);
          }
        }}
      >
        <h3>{options.title}</h3>
        {options.description && <p>{options.description}</p>}
        {options.locations ? (
          <div
            className="cf-destinations"
            role="radiogroup"
            aria-label={options.versions ? '历史版本' : '目标文件夹'}
          >
            {options.locations.map(({ id, name }) => (
              <label key={id}>
                <input
                  type="radio"
                  name="destination"
                  checked={value === id}
                  disabled={busy}
                  onChange={() => setValue(id)}
                />
                {!options.versions && <img width="24" src={folderIcon} alt="" />}
                <span>{name}</span>
                {value === id && <Check />}
              </label>
            ))}
          </div>
        ) : (
          options.initial !== undefined && (
            <div className="cf-name">
              <input
                aria-label="名称"
                type="text"
                maxLength={90}
                disabled={busy}
                value={value}
                onChange={(event) => {
                  setError('');
                  setValue(event.target.value);
                }}
              />
              {options.suffix}
            </div>
          )
        )}
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" onClick={close} disabled={busy}>
            取消
          </button>
          <button
            type="submit"
            data-destructive={options.destructive}
            disabled={busy || (options.initial !== undefined && !value.trim())}
          >
            {options.confirm}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
