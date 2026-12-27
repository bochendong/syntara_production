import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { INK_PAPERS, type InkPaper } from '../../data/handwriting-draft';
import type { InkPagePlace } from '../../lib/ink-notebook';
import './ink-paper.css';

const PLACES = [
  { id: 'before', label: '在此之前' },
  { id: 'after', label: '在此之后' },
  { id: 'end', label: '最后' },
  { id: 'current', label: '换当前页' },
] as const;

export function InkPageMenu({
  className,
  disabled,
  full = false,
  fullNote,
  paper = 'lined',
  children,
  onAdd,
  onPaper,
}: {
  className?: string;
  disabled: boolean;
  /** No room for more pages; the current page's paper can still change. */
  full?: boolean;
  fullNote?: string;
  paper?: InkPaper;
  children: ReactNode;
  onAdd: (place: InkPagePlace, paper: InkPaper) => void;
  onPaper: (paper: InkPaper) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<(typeof PLACES)[number]['id']>('after');
  const place = full ? 'current' : chosen;

  useLayoutEffect(() => {
    const panel = menu.current;
    const anchor = button.current?.getBoundingClientRect();
    if (!open || !panel || !anchor) return;
    const { width, height } = panel.getBoundingClientRect();
    const below = anchor.bottom + 8;
    panel.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, anchor.left + anchor.width / 2 - width / 2))}px`;
    panel.style.top = `${below + height + 8 <= window.innerHeight ? below : Math.max(8, anchor.top - height - 8)}px`;
    panel.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return;
      if (event.target instanceof Node && button.current?.contains(event.target)) return;
      setOpen(false);
    };
    const close = () => setOpen(false);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className={className}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        {children}
      </button>
      {open && !disabled
        ? createPortal(
            <div
              ref={menu}
              className="ink-page-menu"
              role="dialog"
              aria-label={place === 'current' ? '更换纸张' : '添加页面'}
              tabIndex={-1}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key !== 'Escape') return;
                setOpen(false);
                button.current?.focus({ preventScroll: true });
              }}
            >
              <strong>{place === 'current' ? '更换纸张' : '添加页面'}</strong>
              <div className="ink-page-places" role="group" aria-label="页面位置">
                {PLACES.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={place === id}
                    disabled={full && id !== 'current'}
                    onClick={() => setChosen(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {full && fullNote ? <small>{fullNote}</small> : null}
              <div className="ink-page-papers" role="group" aria-label="纸张">
                {INK_PAPERS.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    aria-label={place === 'current' ? `换成${label}纸` : `添加${label}纸`}
                    aria-current={paper === id || undefined}
                    onClick={() => {
                      setOpen(false);
                      button.current?.focus({ preventScroll: true });
                      if (place === 'current') onPaper(id);
                      else onAdd(place, id);
                    }}
                  >
                    <i className="ink-paper-sheet" data-paper={id} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
