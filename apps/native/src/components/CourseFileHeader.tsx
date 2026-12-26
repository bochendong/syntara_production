import {
  Fragment,
  useLayoutEffect,
  type KeyboardEvent,
  useRef,
  type DragEventHandler,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { ChevronLeft, ChevronRight, Ellipsis, LayoutGrid, List, Search } from 'lucide-react';
import folderIcon from '../assets/course-files/folder.png?url';
import type { WorkspaceFolder } from '../lib/course-files';

export type FileNavigation = {
  back?: () => void;
  forward?: () => void;
  fileView: 'grid' | 'list';
  setFileView: (view: 'grid' | 'list') => void;
};

export function CourseFileHeader({
  navigation: { back, forward, fileView, setFileView },
  title,
  badge,
  showView = true,
  search,
  children,
}: {
  navigation: FileNavigation;
  title: string;
  badge?: ReactNode;
  showView?: boolean;
  search?: { label: string; value: string; onChange: (value: string) => void };
  children?: ReactNode;
}) {
  return (
    <div className="cf-bar">
      <div className="cf-pill cf-navigation">
        <button type="button" aria-label="后退" disabled={!back} onClick={back}>
          <ChevronLeft />
        </button>
        <button type="button" aria-label="前进" disabled={!forward} onClick={forward}>
          <ChevronRight />
        </button>
      </div>
      <strong title={title}>{title}</strong>
      {badge}
      {showView && (
        <div className="cf-pill" role="group" aria-label="显示方式">
          <button
            type="button"
            title="图标视图"
            aria-label="图标视图"
            aria-pressed={fileView === 'grid'}
            onClick={() => setFileView('grid')}
          >
            <LayoutGrid />
          </button>
          <button
            type="button"
            title="列表视图"
            aria-label="列表视图"
            aria-pressed={fileView === 'list'}
            onClick={() => setFileView('list')}
          >
            <List />
          </button>
        </div>
      )}
      {children}
      {search && (
        <div className="cp-search">
          <Search size={16} />
          <input
            type="search"
            aria-label={search.label}
            placeholder="搜索"
            value={search.value}
            onChange={(event) => search.onChange(event.target.value)}
          />
        </div>
      )}
    </div>
  );
}

export function CourseFilePath({
  courseName,
  trail,
  navigate,
  searching = false,
  summary,
}: {
  courseName: string;
  trail: { id: WorkspaceFolder; name: string }[];
  navigate: (folder: WorkspaceFolder | null) => void;
  searching?: boolean;
  summary: string;
}) {
  return (
    <nav className="cf-path" aria-label="工作空间路径">
      <button
        type="button"
        disabled={!trail.length && !searching}
        onClick={() => navigate(null)}
        aria-label="返回课程根目录"
      >
        <img src={folderIcon} alt="" />
        <span>{courseName}</span>
      </button>
      {trail.map((part) => (
        <Fragment key={part.id}>
          <ChevronRight />
          <button
            type="button"
            title={part.name}
            disabled={part === trail.at(-1) && !searching}
            onClick={() => navigate(part.id)}
          >
            <img src={folderIcon} alt="" />
            <span>{part.name}</span>
          </button>
        </Fragment>
      ))}
      {searching && (
        <>
          <ChevronRight />
          <span>搜索结果</span>
        </>
      )}
      <small>{summary}</small>
    </nav>
  );
}

// Use native double-click timing. Keyboard and assistive activation send a
// zero-detail click, and touch/pen users can tap directly.
export function useFileActivation(onOpen: () => void) {
  const direct = useRef(false);
  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      direct.current = event.pointerType === 'touch' || event.pointerType === 'pen';
    },
    onClick(event: MouseEvent<HTMLElement>) {
      event.preventDefault();
      if (event.detail === 0 || direct.current) {
        onOpen();
        return;
      }
      // Safari doesn't focus buttons on mouse click. Focus is our single selection.
      event.currentTarget.focus({ preventScroll: true });
    },
    onDoubleClick() {
      if (!direct.current) onOpen();
    },
  };
}

type Rename = { suffix: string; finish: (value?: string) => void };
function RenameField({ name, rename }: { name: string; rename: Rename }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const stem = name.slice(0, name.length - rename.suffix.length);
  useLayoutEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  function finish(cancel = false) {
    if (done.current) return;
    done.current = true;
    const text = ref.current?.value.trim();
    rename.finish(
      cancel || !text
        ? undefined
        : text.toLowerCase().endsWith(rename.suffix.toLowerCase())
          ? text
          : text + rename.suffix,
    );
  }
  return (
    <input
      ref={ref}
      className="cf-rename"
      aria-label="重命名"
      defaultValue={stem}
      onContextMenu={(e) => e.stopPropagation()}
      onBlur={() => finish()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape' || e.key === 'Enter') {
          e.preventDefault();
          finish(e.key === 'Escape');
        }
      }}
    />
  );
}

export function FileItem({
  name,
  icon,
  hint,
  rename,
  onFileKey,
  folderId,
  detail,
  accessory,
  syncLabel,
  dirty,
  singleClick,
  onOpen,
  onContextMenu,
  onDragStart,
  current,
  onSelect,
}: {
  onSelect?: () => void;
  onDragStart?: DragEventHandler<HTMLElement>;
  current?: boolean;
  onContextMenu?: (e: MouseEvent<HTMLElement>) => void;
  name: string;
  icon: ReactNode;
  hint?: string;
  rename?: Rename;
  onFileKey?: (event: KeyboardEvent<HTMLButtonElement>) => void;
  folderId?: WorkspaceFolder;
  detail?: string;
  accessory?: ReactNode;
  syncLabel?: string;
  dirty?: boolean;
  singleClick?: boolean;
  onOpen: () => void;
}) {
  const activation = useFileActivation(onOpen);
  if (rename)
    return (
      <div className="cf-item cf-renaming">
        {typeof icon === 'string' ? <img src={icon} alt="" /> : icon}
        <RenameField name={name} rename={rename} />
      </div>
    );
  const extension = !folderId && name.match(/\.[a-z0-9]{1,8}$/i)?.index;
  const item = (
    <button
      type="button"
      className="cf-item"
      data-folder-id={folderId}
      onKeyDown={onFileKey}
      onFocus={onSelect}
      data-selected={onSelect && current ? true : undefined}
      aria-current={current}
      draggable={!!onDragStart}
      onDragStart={onDragStart}
      title={hint ? undefined : syncLabel ? name + ' · ' + syncLabel : name}
      aria-label={hint ? [name, detail, hint].filter(Boolean).join('，') : undefined}
      onContextMenu={onContextMenu}
      {...(singleClick ? { onClick: onOpen } : activation)}
    >
      {typeof icon === 'string' ? <img src={icon} alt="" draggable={false} /> : icon}
      <span className="cf-label">
        <span>
          {extension ? (
            <>
              {name.slice(0, extension)}
              <wbr />
              {name.slice(extension)}
            </>
          ) : (
            name
          )}
        </span>
        {detail && (
          <small data-hint={hint}>
            {syncLabel && syncLabel + ' · '}
            {detail}
          </small>
        )}
        {syncLabel && syncLabel !== '已同步' && (
          <small className="cf-sync-pending">{syncLabel}</small>
        )}
      </span>
      {accessory}
      {dirty && <i className="cp-unsaved" aria-label="未保存" />}
    </button>
  );
  if (!onDragStart || !onContextMenu) return item;
  return (
    <div className="cp-saved">
      {item}
      <button
        type="button"
        className="cf-item-more"
        aria-label={'更多操作 ' + name}
        aria-haspopup="menu"
        onContextMenu={onContextMenu}
        onClick={onContextMenu}
      >
        <Ellipsis />
      </button>
    </div>
  );
}
