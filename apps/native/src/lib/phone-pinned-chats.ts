import { useMemo, useSyncExternalStore } from 'react';
import { browserAccountId, browserApp } from '../data/browser-runtime';

const CHATS = 'syntara.phone.pinned-chats.v1';
const COURSES = 'syntara.phone.pinned-courses.v1';
const ORDER_KEYS = {
  pinned: 'syntara.phone.drawer-order.pinned.v1',
  courses: 'syntara.phone.drawer-order.courses.v1',
  recent: 'syntara.phone.drawer-order.recent.v1',
};
export type DrawerSection = keyof typeof ORDER_KEYS;
const CHANGED = 'syntara-drawer-pins-changed';
const sessionPins = new Map<string, string>();

/** The sidebar may reorder the list, but must never change launch or sync priority. */
export function drawerCourseOrder(
  a: { id: string; createdAt: number },
  b: { id: string; createdAt: number },
) {
  return b.createdAt - a.createdAt || b.id.localeCompare(a.id);
}

/** Only replace slots belonging to saved items. New rows keep their default positions. */
export function orderDrawerItems<T>(
  items: readonly T[],
  order: readonly string[],
  keyOf: (item: T) => string,
): T[] {
  const result = [...items];
  if (!order.length) return result;
  const keys = new Set(order);
  const slots: number[] = [];
  const visible = new Map<string, T>();
  items.forEach((item, index) => {
    const key = keyOf(item);
    if (keys.has(key) && !visible.has(key)) {
      slots.push(index);
      visible.set(key, item);
    }
  });
  let index = 0;
  for (const key of keys) {
    if (visible.has(key)) result[slots[index++]] = visible.get(key)!;
  }
  return result;
}

function storageKey(base: string) {
  try {
    // Match the existing web keys and keep native sign-ins separate, too.
    return `${base}:${browserAccountId()}`;
  } catch {
    return browserApp ? null : base;
  }
}

function read(key: string | null) {
  if (!key) return null;
  try {
    const value = sessionPins.get(key) ?? localStorage.getItem(key);
    // Before courses could be pinned, native chat pins were stored per device.
    if (!browserApp && key.startsWith(CHATS + ':') && value === null) {
      return localStorage.getItem(CHATS);
    }
    return value;
  } catch {
    return null;
  }
}

function uniqueIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && !!id.trim()))];
}

function parse(raw: string | null) {
  try {
    return raw ? uniqueIds(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function write(key: string | null, ids: string[]) {
  if (!key) return;
  const value = JSON.stringify(uniqueIds(ids));
  try {
    localStorage.setItem(key, value);
    sessionPins.delete(key);
  } catch {
    // The drawer can unmount between visits, even if storage is unavailable.
    sessionPins.set(key, value);
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGED));
}

export function readPinnedChatIds() {
  return parse(read(storageKey(CHATS)));
}

function writePins(base: typeof CHATS | typeof COURSES, ids: string[]) {
  // Unpinning must not erase an item's place in Courses or Recent.
  const key = storageKey(ORDER_KEYS.pinned);
  const order = parse(read(key));
  const prefix = base === CHATS ? 'chat:' : 'course:';
  const retained = new Set(ids.map((id) => prefix + id));
  const next = order.filter((id) => !id.startsWith(prefix) || retained.has(id));
  if (next.length !== order.length) write(key, next);
  write(storageKey(base), ids);
}

export function writePinnedChatIds(ids: string[]) {
  writePins(CHATS, ids);
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGED, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(CHANGED, listener);
    window.removeEventListener('storage', listener);
  };
}

function useStoredIds(base: string) {
  const key = storageKey(base);
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const ids = useMemo(() => parse(raw), [raw]);
  return { ids, key };
}

function usePinnedIds(base: typeof CHATS | typeof COURSES) {
  const { ids, key } = useStoredIds(base);
  function toggle(id: string) {
    if (!id.trim() || key !== storageKey(base)) return;
    const current = parse(read(key));
    writePins(
      base,
      current.includes(id) ? current.filter((item) => item !== id) : [id, ...current],
    );
  }
  return [ids, toggle] as const;
}

export function useDrawerPins() {
  const [pinnedChatIds, toggleChatPin] = usePinnedIds(CHATS);
  const [pinnedCourseIds, toggleCoursePin] = usePinnedIds(COURSES);
  const pinned = useStoredIds(ORDER_KEYS.pinned);
  const courses = useStoredIds(ORDER_KEYS.courses);
  const recent = useStoredIds(ORDER_KEYS.recent);
  const orders: Record<DrawerSection, string[]> = useMemo(
    () => ({ pinned: pinned.ids, courses: courses.ids, recent: recent.ids }),
    [pinned.ids, courses.ids, recent.ids],
  );
  function saveOrder(section: DrawerSection, ids: string[]) {
    const { key } = { pinned, courses, recent }[section];
    if (!key || key !== storageKey(ORDER_KEYS[section])) return;
    // Keep previously sorted rows that are hidden by pinning, search or pagination.
    const next = uniqueIds(ids);
    const all = [...new Set([...parse(read(key)), ...next])];
    write(
      key,
      orderDrawerItems(all, next, (id) => id),
    );
  }
  return { pinnedChatIds, pinnedCourseIds, toggleChatPin, toggleCoursePin, orders, saveOrder };
}
