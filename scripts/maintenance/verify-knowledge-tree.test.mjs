import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createTreeHover,
  treeRotation,
  TREE_X,
  TREE_Y,
} from '../../components/home/landing/tree-hover.ts';
import { growTree } from '../../components/home/landing/knowledge-tree.ts';

test('all branches join the root, grow outwards and survive context restoration', () => {
  const points = new Float32Array(44000 * 6).fill(NaN);
  const { traits, edges } = growTree(points);
  assert.ok(points.every(Number.isFinite));
  assert.ok(traits.every(Number.isFinite));
  const connected = new Set([0]);
  for (let k = 0; k < edges.length; k += 2) {
    const parent = edges[k],
      child = edges[k + 1];
    assert.ok(connected.has(parent));
    assert.ok(!connected.has(child));
    assert.ok(traits[child * 2] > traits[parent * 2]);
    connected.add(child);
  }
  assert.ok(connected.size > 1000);
  const restored = new Float32Array(points.length);
  assert.deepEqual(growTree(restored), { traits, edges });
  assert.deepEqual(restored, points);
});

test('tree rejects a budget too small for all forks or too large for 16-bit indices', () => {
  for (const count of [100, 65537])
    assert.throws(() => growTree(new Float32Array(count * 6)), RangeError);
});

test('hover traces only the selected ancestry, then fades or resets', () => {
  const points = new Float32Array(44000 * 6);
  const { traits, edges } = growTree(points);
  const hover = createTreeHover(points, traits, edges);
  const matrix = treeRotation(0, 0, 0);
  const child = edges[1];
  // Aim halfway along the first limb, away from the endpoint.
  const depth = 6 / (6 - points[6 * child + 2]);
  const pointer = [
    TREE_X + (points[6 * child] * depth) / 2,
    TREE_Y + (points[6 * child + 1] * depth) / 2,
  ];
  hover.update(matrix, pointer, 300, 0.1);
  assert.equal(hover.trace[0], child);
  const parents = new Map();
  for (let k = 0; k < edges.length; k += 2) parents.set(edges[k + 1], edges[k]);
  const tip = edges.at(-1);
  const ancestors = new Set([0]);
  for (let id = tip; id; id = parents.get(id)) ancestors.add(id);
  for (const id of parents.keys()) {
    const a = hover.spans[2 * id],
      b = hover.spans[2 * id + 1];
    assert.equal(a <= tip && tip <= b, ancestors.has(id));
  }
  hover.update(matrix, [TREE_X, TREE_Y], 300, 0.05);
  assert.equal(hover.trace[0], 0);
  assert.equal(hover.trace[2], 43999);
  assert.equal(hover.previous[0], child);
  const initial = hover.trace[3];
  hover.update(matrix, [2, 2], 300, 0.05);
  assert.ok(hover.trace[3] > 0 && hover.trace[3] < initial);
  hover.update(matrix, null, 300, 1.5);
  assert.equal(hover.trace[3], 0);
  hover.update(matrix, pointer, 300, 0.1);
  hover.clear();
  assert.equal(hover.trace[3], 0);
  assert.equal(hover.previous[3], 0);
});

test('picking follows perspective, rotation, zoom and a stable crossing', () => {
  const points = new Float32Array([0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 1, 0, 1, 1, 1]);
  const hover = createTreeHover(
    points,
    new Float32Array([0, 1, 1, 1, 1, 1]),
    new Uint16Array([0, 1, 0, 2]),
  );
  const basis = treeRotation(0, 0, Math.PI / 3);
  hover.update(basis, [TREE_X + 0.5, TREE_Y], 300, 0.05);
  assert.equal(hover.trace[0], 1);
  assert.ok(Math.abs(hover.beacon[2] - (1 - Math.sqrt(3) / 12)) < 1e-6);
  hover.update(basis, [TREE_X + 0.45, TREE_Y + 0.09], 500, 2);
  assert.equal(hover.trace[3], 0);
  hover.update(basis, [TREE_X + 0.45, TREE_Y + 0.09], 300, 0.1);
  assert.equal(hover.trace[0], 1);
  hover.update(basis, [TREE_X + 0.04, TREE_Y + 0.04], 300, 0.1);
  assert.equal(hover.trace[0], 1);
  hover.update(basis, [TREE_X, TREE_Y + 0.4], 300, 0.1);
  assert.equal(hover.trace[0], 2);
});
