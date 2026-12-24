import { ChevronLeft, Pipette, Plus } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import {
  inkHex,
  inkSpectrum,
  readShortcuts,
  wordPalettes,
  type WordPen,
} from '../lib/word-ink-colors';
import './word-ink-colors.css';

const spectrum = inkSpectrum();
type EyeDropperConstructor = new () => { open(): Promise<{ sRGBHex: string }> };

function ColorPicker({
  current,
  onSave,
  onBack,
  onRemove,
}: {
  current: string;
  onSave: (color: string) => void;
  onBack: () => void;
  onRemove?: () => void;
}) {
  const [input, setInput] = useState(current.slice(1).toUpperCase());
  const selected = inkHex(input);
  const tabStop = Math.max(0, spectrum.indexOf(selected ?? ''));
  const pick = (hex: string) => setInput(hex.slice(1).toUpperCase());
  const Dropper = (window as Window & { EyeDropper?: EyeDropperConstructor }).EyeDropper;
  const native = useRef<HTMLInputElement>(null);
  return (
    <>
      <header>
        <button type="button" aria-label="返回预设" onClick={onBack}>
          <ChevronLeft />
        </button>
        {Dropper && (
          <button
            type="button"
            aria-label="屏幕取色"
            title="屏幕取色"
            onClick={async () => {
              try {
                pick((await new Dropper().open()).sRGBHex);
              } catch (error) {
                if (!(error instanceof DOMException && error.name === 'AbortError'))
                  native.current?.click();
              }
            }}
          >
            <Pipette size={22} />
          </button>
        )}
      </header>
      <div className="word-spectrum" role="group" aria-label="色格">
        {spectrum.map((hex, i) => (
          <button
            key={hex}
            type="button"
            style={{ background: hex }}
            title={hex}
            aria-label={hex}
            aria-pressed={selected === hex}
            tabIndex={i === tabStop ? 0 : -1}
            onKeyDown={(e) => {
              const delta = { ArrowUp: -13, ArrowDown: 13, ArrowLeft: -1, ArrowRight: 1 }[e.key];
              if (!delta) return;
              e.preventDefault();
              if (!spectrum[i + delta]) return;
              pick(spectrum[i + delta]);
              const target = e.currentTarget.parentElement?.children[i + delta];
              if (target instanceof HTMLElement) target.focus();
            }}
            onClick={() => pick(hex)}
          />
        ))}
      </div>
      <div className="word-hex">
        <button type="button" disabled={!selected} onClick={() => selected && onSave(selected)}>
          <i style={{ background: selected ?? current }}>
            <Plus size={13} />
          </i>
          添加到预设
        </button>
        <label>
          HEX
          <input
            aria-label="HEX 颜色"
            spellCheck={false}
            value={input}
            aria-invalid={!selected}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setInput(e.target.value.trim().replace(/^#/, '').toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && selected) onSave(selected);
            }}
          />
        </label>
        <label title="系统调色板">
          <input
            ref={native}
            type="color"
            aria-label="系统调色板"
            value={selected ?? current}
            onChange={(e) => pick(e.target.value)}
          />
        </label>
      </div>
      {onRemove && selected === current && (
        <button type="button" className="word-remove-color" onClick={onRemove}>
          去除颜色
        </button>
      )}
    </>
  );
}

export function WordInkColors({
  tool,
  value,
  onColor,
}: {
  tool: WordPen;
  value: { color: string; custom?: string };
  onColor: (color: string, custom?: string) => void;
}) {
  const { name, colors } = wordPalettes[tool];
  const current = value.color.toLowerCase();
  const key = 'syntara.word.colors.v1.' + tool;
  const [saved, setSaved] = useState(() => {
    let raw = null;
    try {
      raw = localStorage.getItem(key);
    } catch {
      /* Private browsing. */
    }
    return readShortcuts(tool, raw, value.custom);
  });
  const strip = saved.includes(current) ? saved : [...saved, current];
  const presets = [...new Set([...Object.keys(colors), ...strip])];
  const [view, setView] = useState<'presets' | 'picker'>();
  const anchor = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef<HTMLButtonElement>(null);
  const title = name + '颜色';
  useLayoutEffect(() => {
    const button = active.current;
    const rail = button?.parentElement;
    if (!button || !rail) return;
    const bounds = button.getBoundingClientRect();
    const visible = rail.getBoundingClientRect();
    if (bounds.right > visible.right) rail.scrollLeft += bounds.right - visible.right;
    if (bounds.left < visible.left) rail.scrollLeft -= visible.left - bounds.left;
  }, [current]);

  useLayoutEffect(() => {
    const menu = dialog.current;
    const trigger = anchor.current;
    const pane = trigger?.closest('.word-pane');
    if (!menu || !trigger || !pane || !view) return;
    function place() {
      if (!menu || !trigger || !pane) return;
      const box = trigger.getBoundingClientRect();
      const bounds = pane.getBoundingClientRect();
      const width = Math.min(
        view === 'picker' || tool === 'highlighter' ? 382 : 432,
        bounds.width - 20,
        window.innerWidth - 20,
      );
      const center = box.left + box.width / 2;
      const left = Math.max(
        10,
        bounds.left + 10,
        Math.min(center - width / 2, bounds.right - width - 10, window.innerWidth - width - 10),
      );
      menu.style.width = width + 'px';
      menu.style.left = left + 'px';
      menu.style.top = Math.min(box.bottom + 14, window.innerHeight / 2) + 'px';
      menu.style.setProperty('--tip', center - left + 'px');
      menu.style.setProperty('--menu-top', menu.style.top);
    }
    place();
    if (!menu.open) menu.showModal();
    const observer = new ResizeObserver(place);
    observer.observe(pane);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [view, tool]);

  function apply(color: string, next = strip) {
    const list = next.includes(color) ? next : [...next, color];
    setSaved(list);
    try {
      localStorage.setItem(key, JSON.stringify(list));
    } catch {
      /* Optional preference. */
    }
    dialog.current?.close();
    onColor(color, colors[color] ? value.custom : color);
  }
  return (
    <>
      <div className="ink-tool-group ink-color-palette" role="group" aria-label={title}>
        {strip.map((hex) => (
          <button
            key={hex}
            ref={hex === current ? active : undefined}
            type="button"
            className="ink-color-button"
            style={{ '--swatch': hex } as CSSProperties}
            aria-label={(colors[hex] ?? hex) + name}
            title={(colors[hex] ?? hex) + name}
            aria-pressed={hex === current}
            onClick={(e) => {
              if (hex !== current) return onColor(hex, colors[hex] ? value.custom : hex);
              anchor.current = e.currentTarget;
              setView('picker');
            }}
          />
        ))}
      </div>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={!!view}
        aria-label={title + '预设'}
        title={title}
        className="word-color-plus"
        onClick={(e) => {
          anchor.current = e.currentTarget;
          setView('presets');
        }}
      >
        <Plus size={24} />
      </button>
      {view &&
        createPortal(
          <dialog
            ref={dialog}
            className="word-color-menu"
            aria-label={title}
            onClose={() => setView(undefined)}
            onClick={(e) => {
              if (e.target === e.currentTarget) e.currentTarget.close();
            }}
          >
            <div>
              {view === 'picker' ? (
                <ColorPicker
                  current={current}
                  onBack={() => setView('presets')}
                  onSave={(color) => apply(color)}
                  onRemove={
                    strip.length > 1
                      ? () => {
                          const rest = strip.filter((hex) => hex !== current);
                          apply(rest[0], rest);
                        }
                      : undefined
                  }
                />
              ) : (
                <>
                  <h2>{title}</h2>
                  <div className="word-presets">
                    {presets.map((hex) => (
                      <button
                        type="button"
                        key={hex}
                        aria-label={colors[hex] ?? hex}
                        title={colors[hex] ?? hex}
                        aria-pressed={hex === current}
                        onClick={() => apply(hex)}
                      >
                        <i style={{ background: hex }} />
                      </button>
                    ))}
                    <button
                      type="button"
                      aria-label="自定义颜色"
                      title="自定义颜色"
                      className="word-color-plus"
                      onClick={() => setView('picker')}
                    >
                      <Plus size={24} />
                    </button>
                  </div>
                </>
              )}
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
