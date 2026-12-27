import WordRibbonTip from './WordRibbonTip';
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown, Eraser, Paintbrush } from 'lucide-react';
import type { SuperDocInstance } from '@superdoc/react';
import type { StyleCatalogItem, StylesSlice } from 'superdoc/ui';
import { wordFont } from '../data/word-defaults';
import { applyWordStyle, ribbonStyles, styleGallery, type GalleryItem } from './word-styles';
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
  locked,
  disabled,
  notice,
  changed,
}: {
  instance: SuperDocInstance | null;
  locked?: () => boolean;
  disabled: boolean;
  notice: (message: string) => void;
  changed: () => void;
}) {
  const [snapshot, setSnapshot] = useState<StylesSlice>();
  const [catalog, setCatalog] = useState<StyleCatalogItem[]>([]);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const menuId = useId();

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
    if (!instance || !menu) return;
    function outside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setMenu(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setMenu(false);
      toggle.current?.focus();
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [instance, menu]);
  const { quick, rest } = useMemo(
    () => styleGallery(catalog.length ? catalog : (snapshot?.quickGallery ?? [])),
    [catalog, snapshot?.quickGallery],
  );
  const standard = ribbonStyles(catalog);
  const additional = rest.filter(
    (item) =>
      item.style?.custom && item.style.qFormat && !standard.some((entry) => entry.id === item.id),
  );
  const activeId = snapshot?.mixedSelection ? null : snapshot?.activeParagraphStyleId;
  const current = snapshot?.mixedSelection
    ? '多种样式'
    : snapshot?.activeParagraphStyleName ||
      [...quick, ...rest].find((s) => s.id === activeId)?.name;
  const normal = standard[0];
  async function choose(item: GalleryItem) {
    if (!instance || busy || disabled) return;
    setMenu(false);
    setBusy(true);
    try {
      await applyWordStyle(instance, item, wordFont, locked);
      if (!item.style) refresh((n) => n + 1);
      changed();
    } catch {
      notice('未能应用样式，请将光标放在可编辑的正文段落里再试。');
    } finally {
      setBusy(false);
    }
  }
  function tile(item: GalleryItem) {
    return (
      <button
        type="button"
        key={item.id}
        className="ws-tile"
        title={item.name}
        aria-label={item.name}
        aria-pressed={(activeId || (!snapshot?.mixedSelection && normal.id)) === item.id}
        disabled={busy || disabled || item.style?.locked}
        onClick={() => void choose(item)}
      >
        <span
          className="ws-sample"
          style={preview(item)}
          data-style={item.preset?.id}
          aria-hidden="true"
        >
          AaBbCcDd
        </span>
        <small>{item.name}</small>
      </button>
    );
  }
  const clear = (
    <button
      type="button"
      disabled={busy || disabled || normal.style?.locked}
      onClick={() => void choose(normal)}
    >
      <Eraser size={16} />
      清除格式
    </button>
  );
  return (
    <div className="ws-group" ref={root}>
      <div className="ws-quick">{quick.slice(0, 4).map(tile)}</div>
      <div className="ws-anchor">
        <WordRibbonTip label={current ? '当前样式 · ' + current : '讲义模板'}>
          <button
            type="button"
            className="ws-toggle"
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
        </WordRibbonTip>
        {menu && instance && (
          <div className="ws-popup" role="group" aria-label="快速样式库" id={menuId}>
            <div className="ws-grid" role="group" aria-label="讲义模板">
              {quick.map(tile)}
            </div>
            {additional.length > 0 && <div className="ws-grid">{additional.map(tile)}</div>}
            <div className="ws-footer">{clear}</div>
          </div>
        )}
      </div>
    </div>
  );
}
