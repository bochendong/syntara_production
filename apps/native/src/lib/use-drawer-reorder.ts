import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { DrawerSection } from './phone-pinned-chats';

type SaveOrder = (section: DrawerSection, keys: string[]) => void;

function groupAt(scroller: HTMLElement, target: EventTarget) {
  if (!(target instanceof Element)) return;
  const control = target.closest<HTMLButtonElement>('button[data-drawer-move]');
  const row = control?.closest<HTMLElement>('[data-drawer-sort]');
  const section = row?.dataset.drawerSort as DrawerSection | undefined;
  if (!control || !row || !section) return;
  const rows = Array.from(
    scroller.querySelectorAll<HTMLElement>(`[data-drawer-sort="${section}"]`),
  );
  if (rows.length < 2) return;
  return { control, section, rows, row, from: rows.indexOf(row) };
}

type Group = NonNullable<ReturnType<typeof groupAt>>;

/** Only the rendered rows of one group may move. Nested course conversations are not targets. */
export function useDrawerReorder(saveOrder: SaveOrder) {
  const session = useRef<AbortController | null>(null);
  const suppressClick = useRef(false);
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => () => session.current?.abort(), []);

  function commit({ rows, row, from, section }: Group, to: number) {
    if (to === from || to < 0 || to >= rows.length || rows.some((item) => !item.isConnected))
      return;
    const ids = rows.map((item) => item.dataset.drawerKey!);
    ids.splice(to, 0, ...ids.splice(from, 1));
    saveOrder(section, ids);
    const label = row.querySelector('[data-drawer-move="title"]')?.textContent;
    setAnnouncement(`${label}已移至第 ${to + 1} 位`);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element) || !event.target.matches('[data-drawer-move="grip"]'))
      return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    const group = groupAt(event.currentTarget, event.target);
    if (!group) return;
    event.preventDefault();
    event.stopPropagation();
    commit(group, group.from + (event.key === 'ArrowUp' ? -1 : 1));
    requestAnimationFrame(() => {
      group.control.focus({ preventScroll: true });
      group.control.scrollIntoView({ block: 'nearest' });
    });
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    const scroller = event.currentTarget;
    const group = groupAt(scroller, event.target);
    if (!group) return;
    const { control, row, rows, from, section } = group;
    // On touch screens only the grip captures movement. Titles still scroll and long-press.
    if (event.pointerType !== 'mouse' && control.dataset.drawerMove !== 'grip') return;
    session.current?.abort();
    const controller = new AbortController();
    session.current = controller;
    const { signal } = controller;
    const { clientX: startX, clientY: startY, pointerId } = event;
    let x = startX;
    let y = startY;
    let frame = 0;
    let destination = from;
    let bounds: DOMRect[] = [];
    let initialScroll = 0;

    function update() {
      if (!bounds.length) return;
      if (!row.isConnected) return controller.abort();
      const viewport = scroller.getBoundingClientRect();
      const dy = scroller.scrollTop - initialScroll;
      // The recent list can append another page as a drag reaches the viewport edge.
      let tail = rows[rows.length - 1].nextElementSibling;
      while (tail instanceof HTMLElement && tail.dataset.drawerSort === section) {
        const rect = tail.getBoundingClientRect();
        rect.y += dy;
        bounds.push(rect);
        rows.push(tail);
        tail = tail.nextElementSibling;
      }
      const top = bounds[0].top;
      const bottom = bounds[bounds.length - 1].bottom;
      const inside =
        x >= viewport.left && x <= viewport.right && y + dy >= top - 8 && y + dy <= bottom + 8;
      const offset = Math.max(
        top - bounds[from].top,
        Math.min(bottom - bounds[from].bottom, y + dy - startY),
      );
      row.style.setProperty('--drawer-shift', offset + 'px');
      let next = from;
      if (inside) {
        // Each expanded course travels as one block, including its conversation list.
        for (let i = 0; i < from; i++) {
          if (y + dy < bounds[i].bottom - 5) {
            next = i;
            break;
          }
        }
        for (let i = from + 1; i < rows.length; i++) {
          if (y + dy > bounds[i].top + 5) next = i;
        }
      }
      if (next === destination) return;
      destination = next;
      const gap = bounds[1].top - bounds[0].bottom;
      const step = bounds[from].height + gap;
      rows.forEach((item, index) => {
        if (index === from) return;
        const shift =
          index >= next && index < from ? step : index > from && index <= next ? -step : 0;
        item.style.setProperty('--drawer-shift', shift + 'px');
      });
    }

    function autoScroll() {
      frame = 0;
      const rect = scroller.getBoundingClientRect();
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return;
      // Stop at the edge of this section, even when more sections follow it.
      const dy = scroller.scrollTop - initialScroll;
      const up = Math.min(0, Math.max(-12, y - rect.top - 34, bounds[0].top - dy - rect.top));
      const down = Math.max(
        0,
        Math.min(12, y - rect.bottom + 34, bounds[bounds.length - 1].bottom - dy - rect.bottom),
      );
      const speed = up + down;
      if (!speed) return;
      const before = scroller.scrollTop;
      scroller.scrollTop += speed;
      if (before === scroller.scrollTop) return;
      update();
      frame = requestAnimationFrame(autoScroll);
    }

    function move(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      x = e.clientX;
      y = e.clientY;
      if (!bounds.length) {
        if (Math.hypot(x - startX, y - startY) < 5) return;
        if (!control.isConnected || !e.buttons) return controller.abort();
        suppressClick.current = true;
        control.setPointerCapture(pointerId);
        bounds = rows.map((item) => item.getBoundingClientRect());
        initialScroll = scroller.scrollTop;
        scroller.dataset.reordering = '';
        row.dataset.lifted = '';
      }
      update();
      if (!frame) frame = requestAnimationFrame(autoScroll);
    }

    signal.addEventListener('abort', () => {
      cancelAnimationFrame(frame);
      if (control.hasPointerCapture(pointerId)) control.releasePointerCapture(pointerId);
      if (bounds.length) {
        delete scroller.dataset.reordering;
        delete row.dataset.lifted;
        rows.forEach((item) => item.style.removeProperty('--drawer-shift'));
      }
      session.current = null;
    });
    scroller.addEventListener('scroll', update, { signal });
    window.addEventListener('pointermove', move, { signal });
    window.addEventListener(
      'pointerup',
      (e) => {
        if (e.pointerId !== pointerId) return;
        x = e.clientX;
        y = e.clientY;
        update();
        controller.abort();
        commit(group, destination);
      },
      { signal },
    );
    window.addEventListener('pointercancel', () => controller.abort(), { signal });
    window.addEventListener('blur', () => controller.abort(), { signal });
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || !bounds.length) return;
        e.preventDefault();
        e.stopPropagation();
        controller.abort();
      },
      { signal, capture: true },
    );
  }

  function onClickCapture(event: React.MouseEvent<HTMLDivElement>) {
    if (!suppressClick.current || event.detail === 0) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  return { announcement, events: { onPointerDown, onKeyDown, onClickCapture } };
}
