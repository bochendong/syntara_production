import { createContext, useImperativeHandle, useState, type RefObject } from 'react';
import { tableEquationValue } from '../problem-bank/table-equation';

// The page is a read-only Word document. Its ribbon can edit only the
// answer field that registered with this particular page, never the stem.
export type BlankField = RefObject<{
  element: HTMLElement;
  canUseMath: boolean;
  source: string;
  write: (source: string) => void;
} | null>;

export type BlankEquationStart = 'math' | 'latex' | 'text' | { template: string };

export type BlankCommands = {
  select: (field: BlankField) => void;
  open: (field: BlankField) => void;
};

export const BlankEquationContext = createContext<RefObject<BlankCommands | null> | null>(null);

// The answer layer is zoomed with the paper, while Word's equation surface
// uses screen pixels. Center the editor on the actual field, even on a
// diagram or when Word repaginates as the equation toolbar opens.
export function positionBlankEquation(canvas: HTMLElement, entry: HTMLElement, field: BlankField) {
  const surface = entry.parentElement!;
  let hidden: HTMLElement | undefined;
  function align() {
    const element = field.current?.element;
    if (!element || !element.isConnected) return;
    if (element !== hidden) {
      hidden?.removeAttribute('data-editing-equation');
      hidden = element;
      hidden.setAttribute('data-editing-equation', '');
    }
    const outer = surface.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const x = box.left - outer.left + box.width / 2;
    const y = box.top - outer.top + box.height / 2;
    entry.style.minWidth = Math.max(32, box.width - 18) + 'px';
    entry.style.maxWidth = Math.max(32, outer.width - 32) + 'px';
    const width = entry.offsetWidth;
    const height = entry.offsetHeight;
    entry.style.left = Math.max(12, Math.min(outer.width - width - 16, x - width / 2)) + 'px';
    entry.style.top = Math.max(0, Math.min(outer.height - height, y - height / 2)) + 'px';
  }
  align();
  const observer = new ResizeObserver(align);
  observer.observe(entry);
  observer.observe(surface);
  const response = field.current?.element.closest('.word-response-layer');
  if (response) observer.observe(response);
  canvas.addEventListener('scroll', align, true);
  return () => {
    observer.disconnect();
    canvas.removeEventListener('scroll', align, true);
    hidden?.removeAttribute('data-editing-equation');
  };
}

function visibleField(canvas: HTMLElement | null, field: BlankField | null) {
  const target = field?.current;
  if (!target || !canvas?.contains(target.element) || !target.element.getClientRects().length)
    return;
  if (!target.element.closest('[hidden],[inert]')) return target;
}

function blanks(root: HTMLElement | null) {
  return Array.from(
    root?.querySelectorAll<HTMLElement>(
      '.word-blank:not(.is-answer), .word-truth-reason[data-blank-id]',
    ) ?? [],
  ).filter((element) => !element.closest('[hidden],[inert]') && element.getClientRects().length);
}

export function useBlankEquation(
  commands: RefObject<BlankCommands | null> | undefined,
  canvas: RefObject<HTMLElement | null>,
  home: () => void,
) {
  const [selection, select] = useState<{
    field: BlankField;
    math: boolean;
    index: number;
    count: number;
  } | null>(null);
  const selected = selection?.field ?? null;
  const [draft, setDraft] = useState<{
    source: string;
    start?: BlankEquationStart;
    anchor: { x: number; y: number; blank: BlankField };
  } | null>(null);

  function activate(field: BlankField) {
    const target = visibleField(canvas.current, field);
    if (!target || !commands) return;
    const inputs = blanks(canvas.current);
    select({
      field,
      math: target.canUseMath,
      index: inputs.indexOf(target.element),
      count: inputs.length,
    });
    home();
  }

  function focus(step = 0) {
    const inputs = blanks(canvas.current);
    const target = visibleField(canvas.current, selected);
    const index = target ? inputs.indexOf(target.element) : -1;
    inputs[index < 0 ? 0 : index + step]?.focus();
  }

  function clear() {
    const target = visibleField(canvas.current, selected);
    if (!target || draft || !commands) return;
    target.write('');
    requestAnimationFrame(() =>
      visibleField(canvas.current, selected)?.element.focus({ preventScroll: true }),
    );
  }

  function open(field = selected, start?: BlankEquationStart) {
    const root = canvas.current;
    const target = visibleField(root, field);
    if (!field || !target?.canUseMath || !root || !commands || draft) return;
    const outer = root.getBoundingClientRect();
    const rect = target.element.getBoundingClientRect();
    activate(field);
    setDraft({
      source: target.source,
      start,
      anchor: { x: rect.left - outer.left, y: rect.top - outer.top, blank: field },
    });
  }
  useImperativeHandle(commands ?? null, () => ({ select: activate, open }));

  function writeSource(value: string) {
    if (!draft) return;
    const target = visibleField(canvas.current, draft.anchor.blank);
    if (target && target.source === draft.source) target.write(tableEquationValue(value));
  }

  function close(point?: { x: number; y: number }, moving = false, step = 0) {
    setDraft(null);
    if (moving || !draft) return;
    requestAnimationFrame(() => {
      const root = canvas.current;
      if (!root) return;
      if (!point) {
        const element = visibleField(root, draft.anchor.blank)?.element;
        if (!element) return;
        if (step) {
          const inputs = blanks(root);
          const next = inputs[inputs.indexOf(element) + step];
          if (next) return next.focus();
        }
        element.focus({ preventScroll: true });
        return;
      }
      const next = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('.word-blank');
      if (next && root.contains(next)) {
        next.focus({ preventScroll: true });
        next.click();
      }
    });
  }
  return {
    available: !!commands && !!selection?.math,
    selection,
    focus,
    clear,
    draft,
    open,
    close,
    writeSource,
  };
}
