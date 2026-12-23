import test from 'node:test';
import { PreparedWordFiles } from '../../apps/native/src/components/word-session.ts';
import assert from 'node:assert/strict';
import {
  startGroup,
  placeTab,
  reconcileGroup,
  swapGroup,
  sideOf,
} from '../../apps/native/src/components/word-groups.ts';
const pair = { left: 'a', right: 'b', rights: ['b', 'c'], restore: true };
test('Selecting a new right tab leaves the left editor selected', () => {
  const next = placeTab({ ...pair, picker: 'right' }, 'd', 'right');
  assert.equal(next.left, 'a');
  assert.equal(next.right, 'd');
  assert.equal(next.picker, undefined);
  assert.equal(sideOf(next, 'b'), 'right');
  assert.equal(sideOf(next, 'd'), 'right');
});
test('Switching to a visible opposite tab does not duplicate it', () => {
  const next = placeTab(pair, 'a', 'right');
  assert.equal(next.right, 'b');
  assert.equal(next.left, 'a');
});
test('Closing a visible tab falls back within the same group', () => {
  assert.equal(reconcileGroup(pair, ['a', 'c'])?.right, 'c');
  assert.equal(reconcileGroup(pair, ['a']), null);
  assert.equal(reconcileGroup(pair, ['b', 'c']), null);
});
test('Exchange moves background tabs with their groups', () => {
  const next = swapGroup(pair, ['a', 'b', 'c', 'd']);
  assert.equal(next.left, 'b');
  assert.equal(next.right, 'a');
  assert.deepEqual(next.rights, ['a', 'd']);
});
test('Split starts with the workspace even when more tabs exist', () => {
  for (const ids of [['a'], ['b', 'a', 'c']]) {
    const group = startGroup('a', false);
    assert.equal(group.picker, 'right');
    assert.equal(group.right, '');
    assert.equal(reconcileGroup(group, ids), group);
    assert.equal(placeTab(group, 'a', 'right'), group);
    const next = placeTab(group, 'b', 'right');
    assert.equal(next.left, 'a');
    assert.equal(next.right, 'b');
    assert.equal(next.picker, undefined);
    assert.equal(next.restore, false);
  }
});
test('Left tab changes and closing a left tab keep the workspace available', () => {
  const group = placeTab(startGroup('a', true), 'b', 'left');
  assert.equal(group.picker, 'right');
  assert.equal(reconcileGroup(group, ['a'])?.left, 'a');
  assert.equal(reconcileGroup(group, []), null);
});
test('Explicit document opens skip the workspace on either side', () => {
  assert.equal(startGroup('a', true, 'b').right, 'b');
  assert.equal(startGroup('a', true, 'b', 'left').right, 'a');
  assert.equal(startGroup('a', true, 'b', 'left').picker, undefined);
});

test('Word reopen cache uses immutable file identity, evicts least recently opened and releases on close', () => {
  const cache = new PreparedWordFiles();
  const sources = Array.from(
    { length: 7 },
    () => new File(['same content'], 'same.docx', { lastModified: 1 }),
  );
  const copy = new File(['prepared'], 'same.docx');
  for (const source of sources.slice(0, 6)) cache.remember(source, copy);
  assert.equal(cache.get(sources[6]), undefined);
  assert.equal(cache.get(sources[0]), copy);
  cache.remember(sources[6], copy);
  assert.equal(cache.get(sources[1]), undefined);
  assert.equal(cache.get(sources[0]), copy);
  cache.delete(sources[0]);
  assert.equal(cache.get(sources[0]), undefined);
});
test('Word reopen cache caps total bytes, replaces old entries and skips oversized documents', () => {
  const cache = new PreparedWordFiles();
  const large = { size: 16 * 1024 * 1024 },
    small = { size: 8 * 1024 * 1024 },
    huge = { size: 32 * 1024 * 1024 };
  cache.remember(large, large);
  cache.remember(small, large);
  assert.equal(cache.get(large), undefined);
  cache.remember(small, small);
  cache.remember(large, large);
  cache.remember(huge, huge);
  assert.equal(cache.get(huge), undefined);
  assert.equal(cache.get(small), small);
  assert.equal(cache.get(large), large);
});
