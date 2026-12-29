import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const chats = 'syntara.phone.pinned-chats.v1';
const courses = 'syntara.phone.pinned-courses.v1';
const source = readFileSync(
  new URL('../../apps/native/src/lib/phone-pinned-chats.ts', import.meta.url),
  'utf8',
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

// Exercise the client snapshots and subscriptions with isolated browser storage.
function fixture(browserApp = true) {
  const data = new Map();
  const window = new EventTarget();
  const account = { id: 'alice' };
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
  let subscribe;
  const modules = {
    react: {
      useMemo: (read) => read(),
      useSyncExternalStore(listen, read) {
        subscribe = listen;
        return read();
      },
    },
    '../data/browser-runtime': {
      browserApp,
      browserAccountId() {
        if (!account.id) throw new Error('Signed out');
        return account.id;
      },
    },
  };
  const exports = {};
  new Function('require', 'exports', 'window', 'localStorage', outputText)(
    (id) => modules[id],
    exports,
    window,
    storage,
  );
  return { ...exports, data, window, storage, account, listen: (fn) => subscribe(fn) };
}

test('old chat pins survive, and chat and course toggles preserve independent newest-first order', () => {
  const { data, useDrawerPins, readPinnedChatIds, writePinnedChatIds } = fixture();
  data.set(chats + ':alice', '["a",null,"a"," ",2,"b"]');
  data.set(courses + ':alice', 'broken');
  const drawer = useDrawerPins();
  assert.deepEqual(drawer.pinnedChatIds, ['a', 'b']);
  assert.deepEqual(drawer.pinnedCourseIds, []);
  drawer.toggleCoursePin('a');
  drawer.toggleCoursePin('c');
  drawer.toggleChatPin('a');
  drawer.toggleChatPin('d');
  assert.deepEqual(readPinnedChatIds(), ['d', 'b']);
  assert.deepEqual(useDrawerPins().pinnedCourseIds, ['c', 'a']);
  drawer.toggleCoursePin('c');
  assert.equal(data.get(courses + ':alice'), '["a"]');
  writePinnedChatIds(['x', 'x', '']);
  assert.deepEqual(useDrawerPins().pinnedChatIds, ['x']);
});

test('sign-ins have separate pins, even with stale handlers or unavailable storage', () => {
  const { useDrawerPins, storage, account } = fixture();
  storage.setItem = () => {
    throw new Error('Quota exceeded');
  };
  const alice = useDrawerPins();
  alice.toggleChatPin('chat');
  alice.toggleCoursePin('course');
  account.id = 'bob';
  alice.toggleChatPin('stale');
  assert.deepEqual(useDrawerPins().pinnedChatIds, []);
  assert.deepEqual(useDrawerPins().pinnedCourseIds, []);
  useDrawerPins().toggleChatPin('other');
  account.id = 'alice';
  assert.deepEqual(useDrawerPins().pinnedChatIds, ['chat']);
  assert.deepEqual(useDrawerPins().pinnedCourseIds, ['course']);
  account.id = null;
  assert.deepEqual(useDrawerPins().pinnedChatIds, []);
});

test('other drawers are notified of same-page writes and cross-tab storage changes', () => {
  const { data, window, useDrawerPins, listen } = fixture();
  const drawer = useDrawerPins();
  const snapshots = [];
  const stop = listen(() => snapshots.push(useDrawerPins().pinnedCourseIds));
  drawer.toggleCoursePin('course');
  data.set(courses + ':alice', '["remote"]');
  window.dispatchEvent(new Event('storage'));
  stop();
  drawer.toggleCoursePin('next');
  assert.deepEqual(snapshots, [['course'], ['remote']]);
  assert.deepEqual(useDrawerPins().pinnedCourseIds, ['next', 'remote']);
});

test('legacy native chat pins are available before saving account-specific changes', () => {
  const { data, useDrawerPins, account } = fixture(false);
  data.set(chats, '["legacy"]');
  assert.deepEqual(useDrawerPins().pinnedChatIds, ['legacy']);
  useDrawerPins().toggleChatPin('legacy');
  useDrawerPins().toggleCoursePin('new');
  assert.deepEqual(useDrawerPins().pinnedChatIds, []);
  account.id = 'bob';
  assert.deepEqual(useDrawerPins().pinnedCourseIds, []);
});

test('sidebar uses creation date before manual ordering, without promoting an updated course', () => {
  const { drawerCourseOrder, orderDrawerItems } = fixture();
  const rows = [
    { id: 'older', createdAt: 100, updatedAt: 500 },
    { id: 'legacy-a', createdAt: 0, updatedAt: 999 },
    { id: 'newer', createdAt: 200, updatedAt: 200 },
    { id: 'legacy-b', createdAt: 0, updatedAt: 300 },
  ];
  const key = (row) => 'course:' + row.id;
  const ids = (order) =>
    orderDrawerItems([...rows].sort(drawerCourseOrder), order, key).map((row) => row.id);
  assert.deepEqual(ids([]), ['newer', 'older', 'legacy-b', 'legacy-a']);
  const manual = ['course:older', 'course:newer'];
  rows.push({ id: 'newest', createdAt: 300, updatedAt: 300 });
  assert.deepEqual(ids(manual), ['newest', 'older', 'newer', 'legacy-b', 'legacy-a']);
});

test('manual order replaces only known slots, preserving newly created and older loaded rows', () => {
  const { orderDrawerItems } = fixture();
  const rows = ['new', 'a', 'b', 'middle', 'c', 'older'].map((id) => ({ id }));
  const sorted = orderDrawerItems(
    Object.freeze(rows),
    ['c', 'missing', 'b', 'c', 'a'],
    (row) => row.id,
  );
  assert.deepEqual(
    sorted.map(({ id }) => id),
    ['new', 'c', 'b', 'middle', 'a', 'older'],
  );
  assert.equal(sorted[1], rows[4]);
  assert.deepEqual(
    orderDrawerItems(rows, [], (row) => row.id),
    rows,
  );
});

test('mixed pin order is independent of course and recent order, even with matching raw IDs', () => {
  const { useDrawerPins, orderDrawerItems } = fixture();
  const drawer = useDrawerPins();
  drawer.toggleChatPin('a');
  drawer.toggleCoursePin('a');
  drawer.toggleCoursePin('b');
  drawer.saveOrder('pinned', ['course:a', 'chat:a', 'course:b']);
  drawer.saveOrder('courses', ['course:c', 'course:a', 'course:b']);
  drawer.saveOrder('recent', ['chat:b', 'chat:a']);
  const { orders } = useDrawerPins();
  assert.deepEqual(orders, {
    pinned: ['course:a', 'chat:a', 'course:b'],
    courses: ['course:c', 'course:a', 'course:b'],
    recent: ['chat:b', 'chat:a'],
  });
  drawer.toggleCoursePin('a');
  assert.deepEqual(useDrawerPins().orders, { ...orders, pinned: ['chat:a', 'course:b'] });
  drawer.toggleCoursePin('a');
  const restored = useDrawerPins();
  const defaults = [
    ...restored.pinnedChatIds.map((id) => 'chat:' + id),
    ...restored.pinnedCourseIds.map((id) => 'course:' + id),
  ];
  assert.deepEqual(
    orderDrawerItems(defaults, restored.orders.pinned, (id) => id),
    ['chat:a', 'course:a', 'course:b'],
  );
  drawer.toggleChatPin('a');
  assert.deepEqual(useDrawerPins().orders, { ...orders, pinned: ['course:b'] });
});

test('reordering a subset preserves hidden IDs and uses the latest saved order', () => {
  const { useDrawerPins } = fixture();
  const first = useDrawerPins();
  const second = useDrawerPins();
  first.saveOrder('courses', ['course:c', 'course:b', 'course:a']);
  first.toggleCoursePin('b');
  second.saveOrder('courses', ['course:a', 'course:c']);
  first.toggleCoursePin('b');
  assert.deepEqual(useDrawerPins().orders.courses, ['course:a', 'course:b', 'course:c']);
  second.saveOrder('recent', ['chat:1', 'chat:2', 'chat:3', 'chat:4']);
  first.saveOrder('recent', ['chat:3', 'chat:2', 'chat:2', 'chat:5']);
  assert.deepEqual(useDrawerPins().orders.recent, [
    'chat:1',
    'chat:3',
    'chat:2',
    'chat:4',
    'chat:5',
  ]);
  first.saveOrder('recent', []);
  assert.deepEqual(useDrawerPins().orders.recent, [
    'chat:1',
    'chat:3',
    'chat:2',
    'chat:4',
    'chat:5',
  ]);
});

test('drawer order changes notify subscribers, survive storage failure and reject stale accounts', () => {
  const { data, storage, window, useDrawerPins, listen, account } = fixture();
  const alice = useDrawerPins();
  const seen = [];
  const stop = listen(() => seen.push(useDrawerPins().orders.recent));
  alice.saveOrder('recent', ['chat:b', 'chat:a']);
  const key = 'syntara.phone.drawer-order.recent.v1:alice';
  assert.equal(data.get(key), '["chat:b","chat:a"]');
  data.set(key, '["chat:a","chat:b"]');
  window.dispatchEvent(new Event('storage'));
  stop();
  assert.deepEqual(seen, [
    ['chat:b', 'chat:a'],
    ['chat:a', 'chat:b'],
  ]);
  account.id = 'bob';
  alice.saveOrder('recent', ['chat:other']);
  assert.deepEqual(useDrawerPins().orders.recent, []);
  storage.setItem = () => {
    throw new Error('Unavailable');
  };
  useDrawerPins().saveOrder('recent', ['chat:y', 'chat:x']);
  assert.deepEqual(useDrawerPins().orders.recent, ['chat:y', 'chat:x']);
  account.id = 'alice';
  assert.deepEqual(useDrawerPins().orders.recent, ['chat:a', 'chat:b']);
});
