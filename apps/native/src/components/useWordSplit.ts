import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Source } from './WorkspaceFrame';
import {
  startGroup,
  reconcileGroup,
  sideOf,
  otherSide,
  placeTab,
  swapGroup,
  type WordGroups,
  type Side,
} from './word-groups';

export function useWordSplit(
  tabs: Source[],
  active: string | null,
  expanded: boolean,
  setExpanded: (v: boolean) => void,
  resetFolder: () => void,
  select: (id: string) => void,
  request: { id: string } | null,
) {
  const [pair, setPair] = useState<WordGroups | null>(null);
  const [last, setLast] = useState(request);
  const [known, setKnown] = useState(() => tabs.map((t) => t.id));
  const [ratio, setRatio] = useState(50);
  const [linked, link] = useState(false);
  const ids = tabs.filter((t) => t.kind === 'doc').map((t) => t.id);
  const chosen = active && ids.includes(active) ? active : null;
  let current = expanded && pair ? reconcileGroup(pair, ids) : null;
  if (request !== last) {
    setLast(request);
    setKnown(ids);
    if (current && chosen && chosen === request?.id) {
      const target =
        current.picker ??
        (current.left === chosen || current.right === chosen
          ? sideOf(current, chosen)
          : !known.includes(chosen)
            ? (current.focus ?? 'left')
            : sideOf(current, chosen));
      current = placeTab(current, chosen, target);
    }
  }
  if (current && !chosen && (active || !current.right)) current = null;
  if (current && chosen && current.left !== chosen && current.right !== chosen)
    current = placeTab(current, chosen, sideOf(current, chosen));
  if (current && chosen && current.focus !== sideOf(current, chosen))
    current = { ...current, focus: sideOf(current, chosen) };
  if (current !== pair) setPair(current);
  const visible = chosen ? current : null;
  function exit() {
    if (pair) setExpanded(pair.restore);
    setPair(null);
  }
  function open(right?: string, side: Side = 'right') {
    if (!chosen) return;
    if (visible && right) {
      if (visible[otherSide(side)] === right && visible.right) swap();
      else setPair(placeTab(visible, right, side));
      select(right);
      return;
    }
    if (right === chosen) return;
    setExpanded(true);
    setPair(startGroup(chosen, expanded, right, side));
    if (right) select(right);
    else resetFolder();
  }
  function replace(id: string, next: string) {
    setPair((p) =>
      p
        ? {
            ...p,
            left: p.left === id ? next : p.left,
            right: p.right === id ? next : p.right,
            rights: p.rights.map((t) => (t === id ? next : t)),
          }
        : null,
    );
  }
  function resize(value: number) {
    setRatio(Math.max(25, Math.min(75, value)));
  }
  function swap() {
    if (visible?.right) {
      setPair(swapGroup(visible, ids));
      resize(100 - ratio);
    }
  }
  function nextOnClose(id: string) {
    if (!visible || id !== active) return;
    const side = sideOf(visible, id);
    return (
      ids.find((t) => t !== id && sideOf(visible, t) === side) ??
      (visible[otherSide(side)] || undefined)
    );
  }
  return {
    visible,
    // Selecting a tab in its own strip is not a workspace file request.
    activateTab: (id: string) => {
      if (!visible) return;
      setPair(placeTab(visible, id, sideOf(visible, id)));
      select(id);
    },
    open,
    exit,
    replace,
    ratio,
    resize,
    linked,
    link,
    swap,
    nextOnClose,
    picker: visible?.picker,
    pick: (picker?: Side) => {
      if (!picker && !visible?.right) return exit();
      if (picker) resetFolder();
      setPair((p) => (p ? { ...p, picker } : p));
    },
    side: (id: string) => (visible ? sideOf(visible, id) : 'left'),
  };
}
// Map the page crossing the top of the viewport, including the fractional offset.
// Identical scrollTop values diverge as soon as either pane is resized.

const scrollers = '.superdoc__sub-document, .wl-scroll';
function anchor(host: HTMLElement) {
  const top = host.getBoundingClientRect().top;
  const progress = host.scrollTop / Math.max(1, host.scrollHeight - host.clientHeight);
  for (const page of host.querySelectorAll<HTMLElement>('.superdoc-page')) {
    const box = page.getBoundingClientRect();
    if (!box.height || box.bottom <= top) continue;
    return { progress, index: page.dataset.pageIndex, offset: (top - box.top) / box.height };
  }
  return { progress, index: undefined, offset: 0 };
}
function moveTo(host: HTMLElement, position: ReturnType<typeof anchor>) {
  const { index, progress, offset } = position;
  const page =
    index === undefined
      ? null
      : host.querySelector<HTMLElement>(
          '.superdoc-page[data-page-index="' + CSS.escape(index) + '"]',
        );
  const box = page?.getBoundingClientRect();
  host.scrollTop =
    progress <= 0
      ? 0
      : box?.height
        ? host.scrollTop + box.top - host.getBoundingClientRect().top + offset * box.height
        : progress * (host.scrollHeight - host.clientHeight);
}
export function useSplitLayout(enabled: boolean, linked: boolean, active: string | null) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const grid = root.current;
    if (!grid || !enabled) return;
    let ribbon: HTMLElement | null = null;
    const measure = () => {
      grid.style.setProperty('--split-width', grid.clientWidth + 'px');
      // Retain the previous height while a handout snapshot has no toolbar yet.
      if (ribbon) grid.style.setProperty('--split-height', ribbon.offsetHeight + 'px');
    };
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    const update = () => {
      if (ribbon?.isConnected && ribbon.closest('.cp-document[data-current=true]')) return;
      const next = grid.querySelector<HTMLElement>(
        '.cp-document[data-current=true] :is(.word-ribbon,.wl-toolbar)',
      );
      if (next === ribbon) return;
      if (ribbon) observer.unobserve(ribbon);
      ribbon = next;
      if (next) observer.observe(next);
      measure();
    };
    const changes = new MutationObserver(update);
    changes.observe(grid, { childList: true, subtree: true });
    update();
    measure();
    return () => {
      changes.disconnect();
      observer.disconnect();
    };
  }, [enabled, active]);
  useEffect(() => {
    const grid = root.current;
    if (!enabled || !grid) return;
    const hosts = new Map<HTMLElement, () => void>();
    function watch(host: HTMLElement, page: HTMLElement) {
      let pos = anchor(host);
      let width = page.getBoundingClientRect().width;
      const remember = () => {
        if (width === page.getBoundingClientRect().width) pos = anchor(host);
      };
      const observer = new ResizeObserver(() => {
        const next = page.getBoundingClientRect().width;
        if (!next || width === next) return;
        width = next;
        moveTo(host, pos);
      });
      // SuperDoc scales its fixed-size pages via a transform. The surrounding
      // zoom box is the element whose layout dimensions actually change.
      observer.observe(page.closest('.ts-zoom-box') ?? page);
      host.addEventListener('scroll', remember);
      return () => {
        observer.disconnect();
        host.removeEventListener('scroll', remember);
      };
    }
    function refresh() {
      for (const [page, stop] of hosts)
        if (!page.isConnected || !page.closest('.cp-document[data-side]')) {
          stop();
          hosts.delete(page);
        }
      for (const host of grid!.querySelectorAll<HTMLElement>(
        '.cp-document[data-side] .superdoc__sub-document',
      )) {
        const page = host.querySelector<HTMLElement>('.superdoc-page');
        if (page && !hosts.has(page)) hosts.set(page, watch(host, page));
      }
    }
    const changes = new MutationObserver((entries) => {
      if (
        entries.some(
          (entry) => !(entry.target instanceof Element && entry.target.closest('.superdoc-page')),
        )
      )
        refresh();
    });
    changes.observe(grid, { childList: true, subtree: true, attributeFilter: ['data-side'] });
    refresh();
    return () => {
      changes.disconnect();
      for (const stop of hosts.values()) stop();
    };
  }, [enabled]);
  useEffect(() => {
    const grid = root.current;
    if (!enabled || !linked || !grid) return;
    const writes = new WeakMap<HTMLElement, number>();
    let frame = 0;

    function sync(from: HTMLElement) {
      if (
        !from.matches(scrollers) ||
        from.scrollHeight <= from.clientHeight ||
        writes.get(from) === from.scrollTop
      )
        return;
      writes.delete(from);
      const side = from.closest<HTMLElement>('.cp-document[data-side]')?.dataset.side;
      if (!side) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const to = grid
          ?.querySelector(
            side === 'left' ? '.cp-document[data-side=right]' : '.cp-document[data-side=left]',
          )
          ?.querySelector<HTMLElement>(scrollers);
        if (!to || !from.isConnected || !to.clientHeight) return;
        moveTo(to, anchor(from));
        writes.set(to, to.scrollTop);
      });
    }
    function scroll(e: Event) {
      if (e.target instanceof HTMLElement) sync(e.target);
    }
    // A newly shown tab can retain the old fit-width transform until the
    // layout engine finishes measuring both panes. Align once both are ready.
    const boxes = new Set<Element>();
    const align = () => {
      const source = grid
        .querySelector('.cp-document[data-side][data-current=true]')
        ?.querySelector<HTMLElement>(scrollers);
      if (source) {
        writes.delete(source);
        sync(source);
      }
    };
    const sizes = new ResizeObserver(align);
    const observePages = () => {
      for (const box of boxes) {
        if (!box.isConnected || !box.closest('.cp-document[data-side]')) {
          sizes.unobserve(box);
          boxes.delete(box);
        }
      }
      for (const box of grid.querySelectorAll(
        '.cp-document[data-side] :is(.ts-zoom-box,.wl-pages)',
      )) {
        if (boxes.has(box)) continue;
        boxes.add(box);
        sizes.observe(box);
      }
    };
    const mounts = new MutationObserver((entries) => {
      if (
        entries.some(
          (entry) => !(entry.target instanceof Element && entry.target.closest('.superdoc-page')),
        )
      )
        observePages();
    });
    mounts.observe(grid, { childList: true, subtree: true });
    observePages();
    align();
    grid.addEventListener('scroll', scroll, true);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      mounts.disconnect();
      grid.removeEventListener('scroll', scroll, true);
    };
  }, [enabled, linked]);
  return root;
}
