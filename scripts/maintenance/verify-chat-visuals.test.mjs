import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const { visualModel, evaluatePlot, sequenceFrame, runTrial, canAttach } = await createJiti(
  import.meta.url,
).import('../../apps/native/src/components/chat-rich/visual-models.ts');
test('plot functions use fixed evaluators and positive standard deviations', () => {
  const plot = (fn, b = 2) => visualModel('plot', { fn, a: 1, b, c: -1 });
  assert.equal(evaluatePlot(plot('linear'), 3), 5);
  assert.equal(evaluatePlot(plot('quadratic'), 3), 14);
  assert.equal(evaluatePlot(plot('sine'), Math.PI / 4), 0);
  assert.ok(Math.abs(evaluatePlot(plot('normal'), 1) - 0.199471) < 1e-6);
  assert.equal(plot('normal', 0), null);
  assert.equal(plot('sin(x)'), null);
  assert.equal(plot('linear', Infinity), null);
});
test('queue and stack preserve item identity under reversals and duplicate values', () => {
  const stack = visualModel('structure', {
    mode: 'stack',
    values: [2],
    ops: ['push 2', 'peek', 'pop', 'pop', 'pop'],
  });
  assert.deepEqual(sequenceFrame(stack, 3).items, [{ id: 0, value: 2 }]);
  assert.deepEqual(sequenceFrame(stack, 5).items, []);
  assert.match(sequenceFrame(stack, 5).result, /失败/);
  assert.equal(sequenceFrame(stack, 2).items.length, 2);
  const queue = visualModel('structure', {
    mode: 'queue',
    values: [2],
    ops: ['enqueue 2', 'dequeue', 'peek'],
  });
  assert.deepEqual(sequenceFrame(queue, 3).items, [{ id: 1, value: 2 }]);
  assert.equal(visualModel('structure', { ...queue, ops: ['pop'] }), null);
  assert.equal(visualModel('structure', { ...queue, ops: ['enqueue 1000'] }), null);
  assert.equal(visualModel('structure', { ...queue, values: Array(9).fill(1) }), null);
});
test('coin and dice trials accumulate results without changing previous samples', () => {
  const coin = visualModel('experiment', { mode: 'coin', p: 0.25 });
  const counts = [0, 0];
  const observed = runTrial(coin, counts, 10, () => 0.1);
  assert.deepEqual(counts, [0, 0]);
  assert.deepEqual(
    runTrial(coin, observed, 10, () => 0.25),
    [10, 10],
  );
  const die = visualModel('experiment', { mode: 'dice' });
  let n = 0;
  assert.deepEqual(
    runTrial(die, Array(6).fill(0), 6, () => n++ / 6),
    [1, 1, 1, 1, 1, 1],
  );
  assert.equal(visualModel('experiment', { mode: 'coin', p: 1.01 }), null);
});
test('map edits cannot introduce cycles even after reparenting', () => {
  const concept = (parent) => ({ label: 'A', detail: 'B', parent });
  const { nodes } = visualModel('map', {
    nodes: [concept(null), concept(0), concept(1), concept(0)],
  });
  assert.equal(canAttach(nodes, 1, 3), true);
  nodes[1].parent = 3;
  assert.equal(canAttach(nodes, 3, 2), false);
  assert.equal(canAttach(nodes, 2, 2), false);
  assert.equal(canAttach(nodes, 0, 2), false);
  assert.equal(visualModel('map', { nodes: [concept(null), concept(1)] }), null);
  assert.equal(visualModel('map', { nodes: [concept(null), null] }), null);
});
