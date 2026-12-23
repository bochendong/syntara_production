import WordRibbonTip from './WordRibbonTip';
import { useEffect, useId, useRef, useState } from 'react';
import { Baseline, Check, ChevronDown, Highlighter, PaintBucket, Ban } from 'lucide-react';

export type WordColorCommand = 'text-color' | 'highlight-color';
type Swatch = readonly [name: string, value: string, preview?: string];

// Text uses RGB. Word stores highlights as named w:highlight values.
const colors: Record<WordColorCommand, Swatch[]> = {
  'text-color': [
    ['黑色', '#000000'],
    ['红色', '#DC3030'],
    ['橙色', '#EB761A'],
    ['金色', '#E8A200'],
    ['绿色', '#198653'],
    ['蓝色', '#245DC2'],
    ['紫色', '#8043B4'],
    ['灰色', '#606A79'],
    ['深红', '#941D36'],
    ['棕色', '#904019'],
    ['橄榄色', '#82701B'],
    ['墨绿', '#115441'],
    ['藏蓝', '#173760'],
    ['深紫', '#502765'],
  ],
  'highlight-color': [
    ['黄色', 'yellow', '#FFFF00'],
    ['亮绿', 'green', '#00FF00'],
    ['青色', 'cyan', '#00FFFF'],
    ['粉色', 'magenta', '#FF00FF'],
    ['浅灰', 'lightGray', '#C0C0C0'],
    ['红色', 'red', '#FF0000'],
    ['深绿', 'darkGreen', '#008000'],
    ['深青', 'darkCyan', '#008080'],
    ['紫色', 'darkMagenta', '#800080'],
    ['蓝色', 'blue', '#0000FF'],
  ],
};

export default function WordColorButton({
  command,
  value,
  disabled,
  apply,
}: {
  command: WordColorCommand;
  value: string;
  disabled: boolean;
  apply: (value: string, name: string) => void;
}) {
  const text = command === 'text-color';
  const title = text ? '字体颜色' : '文本高亮';
  const Icon = text ? Baseline : Highlighter;
  const Reset = text ? PaintBucket : Ban;
  const reset: Swatch = text ? ['自动', 'auto', '#20242b'] : ['无高亮', 'none', 'transparent'];
  const swatches = colors[command];
  const selected = swatches.find(([, v]) => v === value) ?? reset;
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (root.current?.contains(document.activeElement)) trigger.current?.focus();
      setOpen(false);
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  function choose([name, v]: Swatch) {
    setOpen(false);
    apply(v, name);
  }
  return (
    <div className="wr-color" ref={root}>
      <WordRibbonTip label={title + ' · ' + selected[0]}>
        <button
          type="button"
          className="wr-paint"
          disabled={disabled}
          aria-label={title + '，' + selected[0]}
          onClick={() => choose(selected)}
        >
          <Icon />
          <span
            aria-hidden="true"
            style={{ backgroundColor: selected[2] ?? selected[1] }}
            data-clear={value === 'none'}
          />
        </button>
      </WordRibbonTip>
      <WordRibbonTip label={'选择' + title}>
        <button
          type="button"
          ref={trigger}
          className="wr-palette-toggle"
          disabled={disabled}
          aria-label={'选择' + title}
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={(event) => {
            if (!open && event.detail === 0)
              requestAnimationFrame(() =>
                root.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus(),
              );
            setOpen(!open);
          }}
        >
          <ChevronDown size={13} />
        </button>
      </WordRibbonTip>
      {open && (
        <div className="wr-palette" role="group" id={menuId} aria-label={title}>
          <div className="wr-palette-title">{title}</div>
          <div className="wr-swatches" data-command={command}>
            {swatches.map((s) => (
              <button
                key={s[1]}
                type="button"
                title={s[0]}
                aria-label={s[0]}
                aria-pressed={value === s[1]}
                style={{ backgroundColor: s[2] ?? s[1] }}
                onClick={() => choose(s)}
              />
            ))}
          </div>
          <button
            type="button"
            className="wr-reset"
            aria-pressed={value === reset[1]}
            onClick={() => choose(reset)}
          >
            <Reset />
            {reset[0]}
            {value === reset[1] && <Check size={14} />}
          </button>
        </div>
      )}
    </div>
  );
}
