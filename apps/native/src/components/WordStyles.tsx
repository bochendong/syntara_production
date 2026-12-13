import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Eraser, Paintbrush, PanelRightOpen, X } from 'lucide-react';
import type { SuperDocInstance } from '@superdoc/react';
import type { StyleCatalogItem, StylesSlice } from 'superdoc/ui';
import { applyWordStyle, styleGallery, type GalleryItem } from './word-styles';
import './word-styles.css';

function preview(item: GalleryItem): CSSProperties {
  const css = item.style?.preview?.css;
  const run = item.preset?.run;
  const size = parseFloat(String(css?.fontSize)) || (run ? run.fontSize / 2 : 12);
  return {
    fontSize: Math.max(12, Math.min(18, size + 1)),
    backgroundColor: !item.preset && css?.color === '#FFFFFF' ? '#33465f' : undefined,
    fontFamily: String(
      css?.fontFamily || (run && 'bold' in run ? 'Arial, sans-serif' : '"Times New Roman", serif'),
    ),
    fontWeight: css?.fontWeight === 'bold' || (!css && run && 'bold' in run) ? 700 : 400,
    fontStyle: css?.fontStyle === 'italic' ? 'italic' : undefined,
    color: String(css?.color ?? (run && 'color' in run ? '#' + run.color.val : '#18191c')),
    textDecoration: String(
      css?.textDecoration ?? (run && 'underline' in run ? 'underline' : 'none'),
    ),
  };
}

export default function WordStyles({
  instance,
  canvas,
  disabled,
  notice,
  changed,
}: {
  instance: SuperDocInstance | null;
  canvas: HTMLElement | null;
  disabled: boolean;
  notice: (message: string) => void;
  changed: () => void;
}) {
  const [snapshot, setSnapshot] = useState<StylesSlice>();
  const [catalog, setCatalog] = useState<StyleCatalogItem[]>([]);
  const [menu, setMenu] = useState(false);
  const [pane, setPane] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const menuId = useId();
  const paneId = useId();

  useEffect(() => {
    if (!instance) return;
    return instance.ui.styles?.observe(setSnapshot);
  }, [instance]);
  useEffect(() => {
    const doc = instance?.activeEditor?.doc;
    if (!doc?.styles) return;
    let cancelled = false;
    async function load() {
      try {
        if (!doc) return;
        const result = await doc.styles.getCatalog({
          view: 'currentDocument',
          includePreview: true,
          includeHidden: true,
        });
        if (!cancelled) setCatalog(result.styles);
      } catch {
        if (!cancelled) setCatalog([]);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [instance, snapshot?.catalogRevision, revision]);
  useEffect(() => {
    if (!instance || (!menu && !pane)) return;
    function outside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setMenu(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || (!menu && !panel.current?.contains(event.target as Node)))
        return;
      event.preventDefault();
      event.stopPropagation();
      if (menu) {
        setMenu(false);
        toggle.current?.focus();
      } else {
        setPane(false);
        instance?.focus();
      }
    }
    if (menu) {
      document.addEventListener('pointerdown', outside, true);
      document.addEventListener('focusin', outside, true);
    }
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [instance, menu, pane]);
  const { quick, rest } = useMemo(
    () => styleGallery(catalog.length ? catalog : (snapshot?.quickGallery ?? [])),
    [catalog, snapshot?.quickGallery],
  );
  const additional = rest.filter((item) => item.style?.custom && item.style.qFormat);
  const activeId = snapshot?.mixedSelection ? null : snapshot?.activeParagraphStyleId;
  const current = snapshot?.mixedSelection
    ? '多种样式'
    : snapshot?.activeParagraphStyleName ||
      [...quick, ...rest].find((s) => s.id === activeId)?.name;
  const normal = [...quick, ...rest].find((s) => s.style?.default);
  async function choose(item: GalleryItem) {
    if (!instance || busy || disabled) return;
    setMenu(false);
    setBusy(true);
    try {
      await applyWordStyle(instance, item);
      if (!item.style) refresh((n) => n + 1);
      changed();
    } catch {
      notice('未能应用样式，请将光标放在可编辑的正文段落里再试。');
    } finally {
      setBusy(false);
    }
  }
  function tile(item: GalleryItem, row = false) {
    return (
      <button
        type="button"
        key={item.id}
        className={row ? 'ws-row' : 'ws-tile'}
        title={item.name}
        aria-label={item.name}
        aria-pressed={activeId === item.id}
        disabled={busy || disabled || item.style?.locked}
        onClick={() => void choose(item)}
      >
        <span
          className="ws-sample"
          style={preview(item)}
          data-style={item.preset?.id}
          aria-hidden="true"
        >
          {row ? item.name : 'AaBbCcDd'}
        </span>
        {!row && <small>{item.name}</small>}
      </button>
    );
  }
  const clear = (
    <button
      type="button"
      disabled={busy || disabled || !normal}
      onClick={() => normal && void choose(normal)}
    >
      <Eraser size={16} />
      清除格式
    </button>
  );
  return (
    <div className="ws-group" ref={root}>
      <div className="ws-quick">{quick.slice(0, 4).map((item) => tile(item))}</div>
      <button
        type="button"
        className="ws-toggle"
        title={current ? '当前样式 · ' + current : '快速样式'}
        aria-label="快速样式"
        disabled={!instance}
        ref={toggle}
        aria-expanded={menu}
        aria-controls={menu ? menuId : undefined}
        onClick={() => setMenu(!menu)}
      >
        <Paintbrush size={16} />
        <span>样式</span>
        <ChevronDown size={13} />
      </button>
      <button
        type="button"
        className="ws-open"
        aria-label="样式窗格"
        title="样式窗格"
        aria-pressed={pane}
        aria-controls={pane ? paneId : undefined}
        disabled={!instance}
        onClick={() => {
          setMenu(false);
          setPane(!pane);
        }}
      >
        <PanelRightOpen size={18} />
        <span>样式窗格</span>
      </button>
      {menu && instance && (
        <div className="ws-popup" role="group" aria-label="快速样式库" id={menuId}>
          <div className="ws-grid">{[...quick, ...additional].map((item) => tile(item))}</div>
          <div className="ws-footer">
            {clear}
            <button
              type="button"
              onClick={() => {
                setMenu(false);
                setPane(true);
              }}
            >
              <PanelRightOpen size={16} />
              样式窗格
            </button>
          </div>
        </div>
      )}
      {pane &&
        canvas &&
        createPortal(
          <aside ref={panel} id={paneId} className="ws-pane" aria-label="样式窗格">
            <header>
              <strong>样式</strong>
              <button type="button" aria-label="关闭样式窗格" onClick={() => setPane(false)}>
                <X size={16} />
              </button>
            </header>
            <div className="ws-current">
              当前样式 <b>{current || '—'}</b>
            </div>
            <div className="ws-scroll">
              <h4>速成教学</h4>
              {quick.map((item) => tile(item, true))}
              {rest.length > 0 && (
                <>
                  <h4>文档样式</h4>
                  {rest.map((item) => tile(item, true))}
                </>
              )}
            </div>
            <div className="ws-footer">{clear}</div>
          </aside>,
          canvas,
        )}
    </div>
  );
}
