import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { box, memoryGraph, pageWidth, placementOf, snapped, split, textOf, vacantSpot } = load(
  '../../apps/native/src/components/memory-graph.ts',
);
const diagram = {
  variables: [
    { name: 'a', reference: 'id1' },
    { name: 'b', reference: { blankId: 'ref' } },
  ],
  objects: [
    { id: 'id1', pythonType: 'list', value: ['id2', 'id3', 'id4'] },
    ...[2, 5, 7].map((n, i) => ({ id: 'id' + (i + 2), pythonType: 'int', value: String(n) })),
  ],
};
const stack = {
  ...diagram,
  frames: ['__main__', 'append_item', 'append_item'],
  variables: [
    ...diagram.variables,
    { name: 'a', frame: 2, reference: 'id1' },
    { name: 'a', frame: 1, reference: 'id4' },
  ],
};

function withinFrame(node, frame) {
  assert.ok(node.x >= 11 && node.x + node.w <= 11 + 168);
  assert.ok(node.y >= frame.y + 32 && node.y + node.h <= frame.y + frame.h);
}

test('the default page separates module variables, lists and values without relying on answers', () => {
  const graph = memoryGraph(diagram, {});
  assert.equal(pageWidth, 600);
  assert.equal(split, 190);
  assert.equal(graph.width, pageWidth);
  assert.equal(graph.height, 358);
  assert.deepEqual(
    graph.frames.map((f) => f.name),
    ['__main__'],
  );
  const [a, b, list, scalar] = graph.nodes;
  assert.deepEqual([a.x, a.w, a.h], [26, 138, 46]);
  withinFrame(a, graph.frames[0]);
  withinFrame(b, graph.frames[0]);
  assert.ok(a.y + a.h < b.y);
  assert.deepEqual([list.x, list.w, list.h], [207, 182, 134]);
  assert.deepEqual([scalar.x, scalar.w, scalar.h], [421, 156, 90]);
  assert.equal(list.y + list.h / 2, graph.nodes[4].y + scalar.h / 2);
  const values = { ref: ' ID1 ' };
  assert.equal(textOf(diagram.variables[1].reference, values), values.ref);
  assert.deepEqual(memoryGraph(diagram, values), graph);
});

test('a short stack stays compact at the bottom with room for a subsequent call', () => {
  const single = { ...diagram, variables: diagram.variables.slice(0, 1) };
  const initial = memoryGraph(single, {});
  assert.equal(initial.frames[0].h, 128);
  const nested = memoryGraph({ ...single, frames: ['__main__', 'append_item'] }, {});
  assert.deepEqual(nested.frames[0], initial.frames[0]);
  assert.equal(nested.frames[1].h, 128);
  assert.ok(nested.frames[1].y > 60);
  assert.equal(nested.frames[0].y + nested.frames[0].h, nested.height - 12);
});

test('nested calls grow upward and variables stay below the header of their owning frame', () => {
  const { frames, nodes, width, height } = memoryGraph(stack, {});
  assert.deepEqual(
    frames.map((f) => f.name),
    stack.frames,
  );
  assert.ok(height > 352);
  for (const frame of frames) {
    assert.ok(frame.y >= 36);
    if (frame.index) assert.ok(frame.y + frame.h < frames[frame.index - 1].y);
  }
  for (const node of nodes.filter((n) => n.kind === 'variable')) {
    const frame = frames[stack.variables[node.index].frame ?? 0];
    assert.equal(node.parent, frame);
    withinFrame(node, frame);
    for (const p of [
      { x: -20, y: -100 },
      { x: 9999, y: 9999 },
    ]) {
      withinFrame({ ...node, ...snapped(p, node, width, height) }, frame);
    }
  }
});

test('boundary drags never grow the canvas, shift neighbors or move objects into the stack', () => {
  const source = structuredClone(diagram);
  source.objects[0].position = { x: 0, y: 0 };
  const original = memoryGraph(source, {});
  const layout = placementOf(original.nodes);
  let graph = original;
  for (let i = 0; i < 20; i++) {
    const node = graph.nodes[2];
    const point = snapped({ x: -100, y: 10_000 }, node, graph.width, graph.height);
    graph = memoryGraph(source, {}, { o0: point });
    assert.equal(graph.height, original.height);
    assert.equal(graph.width, original.width);
    assert.deepEqual(graph.frames, original.frames);
    assert.deepEqual(placementOf(graph.nodes), { ...layout, o0: point });
    assert.ok(point.x >= split && point.y + node.h <= graph.height);
  }
  const replay = memoryGraph(source, {}, placementOf(graph.nodes));
  assert.deepEqual(placementOf(replay.nodes), placementOf(graph.nodes));
  assert.deepEqual(source.objects[0].position, { x: 0, y: 0 });
});

test('new nodes occupy their own side, including a first variable in an empty stack frame', () => {
  const { nodes, frames } = memoryGraph({ ...diagram, frames: ['__main__', 'helper'] }, {});
  const variable = vacantSpot(nodes, 'variable', frames[1]);
  withinFrame({ ...box('variable'), ...variable }, frames[1]);
  for (const kind of ['list', 'scalar']) {
    const { x, y } = vacantSpot(nodes, kind);
    const { w, h } = box(kind);
    assert.ok(x >= split && x + w <= pageWidth && y >= 36);
    assert.ok(nodes.every((n) => x >= n.x + n.w || x + w <= n.x || y >= n.y + n.h || y + h <= n.y));
  }
});

test('list cells span at most four columns, with additional rows and no overlap with scalars', () => {
  for (const [count, w, h] of [
    [0, 156, 76],
    [1, 156, 134],
    [2, 156, 134],
    [3, 182, 134],
    [4, 228, 134],
    [5, 228, 208],
    [8, 228, 208],
    [9, 228, 282],
    [24, 228, 504],
  ]) {
    assert.deepEqual(box('list', count), { w, h });
    const pair = {
      variables: [],
      objects: [{ ...diagram.objects[0], value: Array(count).fill('id2') }, diagram.objects[1]],
    };
    const {
      nodes: [list, scalar],
      width,
      height,
    } = memoryGraph(pair, {});
    assert.equal(list.y + h / 2, scalar.y + scalar.h / 2);
    assert.ok(list.x > split && list.x + w < scalar.x && scalar.x + scalar.w <= width);
    assert.ok(list.y >= 36 && list.y + h <= height);
  }
});

test('adding a variable beside automatic rows does not obscure existing names as its frame grows', () => {
  const d = structuredClone(diagram);
  for (let i = 0; i < 10; i++) {
    const { nodes, frames } = memoryGraph(d, {});
    const position = vacantSpot(nodes, 'variable', frames[0]);
    d.variables.push({ name: 'extra' + i, reference: 'id1', position });
    const next = memoryGraph(d, {});
    const locals = next.nodes.filter((n) => n.kind === 'variable').sort((a, b) => a.y - b.y);
    for (const [index, node] of locals.entries()) {
      withinFrame(node, next.frames[0]);
      if (index) assert.ok(locals[index - 1].y + node.h <= node.y);
    }
  }
});

test('a palette drop fits above the list and preserves the rest of the diagram', () => {
  const { objectDrop } = load('../../apps/native/src/components/memory-graph.ts');
  const initial = memoryGraph(diagram, {});
  const size = box('scalar');
  const at = objectDrop(initial.nodes, size, { x: 244, y: 60 });
  assert.ok(at.x >= split && at.y >= 36);
  for (const n of initial.nodes)
    assert.ok(
      n.x >= at.x + size.w || n.y >= at.y + size.h || at.x >= n.x + n.w || at.y >= n.y + n.h,
    );
  const next = structuredClone(diagram);
  const layout = placementOf(initial.nodes);
  next.objects.forEach((o, i) => {
    o.position = layout['o' + i];
  });
  next.objects.push({ id: 'id5', pythonType: 'int', value: '8', position: at });
  const graph = memoryGraph(next, {});
  assert.equal(graph.height, initial.height);
  assert.deepEqual(placementOf(graph.nodes), { ...layout, o4: at });
});

test('paper view fits the main frame, a second local and an empty call above it without cropping', () => {
  const { practicePages } = load('../../apps/native/src/data/handout-layout.ts');
  const plan = practicePages(
    [
      { choice: '3', height: 32, keep: true, lift: 0 },
      { choice: '3', panel: 'memory', height: 430, lift: 0 },
    ],
    856,
    1076,
  );
  assert.deepEqual(plan.continuations, [0]);
  assert.equal(plan.heights[1], 823);
  for (const room of [280, 470, 616]) {
    const sheet = Math.floor((room * 765) / 622);
    const graph = memoryGraph(
      {
        ...stack,
        frames: ['__main__', 'add_item', 'f1'],
        variables: [
          { name: 'a', reference: 'id1' },
          { name: 'items', frame: 1, reference: 'id1' },
          { name: 'a', frame: 1, reference: { blankId: 'new' } },
        ],
      },
      {},
      {},
      true,
      sheet,
    );
    const factor = Math.min(622 / graph.width, room / graph.height);
    assert.ok(graph.height * factor <= room + 0.001);
    assert.equal(graph.frames[2].h, 72);
    assert.equal(graph.frames[0].h, 123);
    assert.equal(graph.frames[0].y + 123, graph.height - 12);
    for (const n of graph.nodes) {
      if (n.parent) withinFrame(n, n.parent);
      assert.ok(n.x + n.w <= graph.width && (n.y + n.h) * factor <= room);
    }
    assert.ok(graph.frames[2].y >= 36);
  }
});

test('dense scalar values use the available columns before shrinking logical cells', () => {
  const objects = [
    diagram.objects[0],
    ...Array.from({ length: 10 }, (_, i) => ({
      id: 'id' + (i + 2),
      pythonType: 'int',
      value: String(i),
    })),
  ];
  const g = memoryGraph({ ...diagram, objects }, {}, {}, true, 620);
  assert.equal(g.height, 620);
  const boxes = g.nodes.filter((n) => n.kind !== 'variable');
  for (const [i, n] of boxes.entries()) {
    assert.ok(n.x >= split && n.x + n.w <= g.width && n.y + n.h <= g.height);
    for (const m of boxes.slice(i + 1))
      assert.ok(n.x + n.w <= m.x || m.x + m.w <= n.x || n.y + n.h <= m.y || m.y + m.h <= n.y);
  }
});

test('wide paper keeps a five-cell list and three integer columns legible with six stack frames', () => {
  const frames = ['__main__', ...Array(5).fill('walk')];
  const variables = frames.flatMap((_, frame) => [
    { frame, name: 'rows', reference: 'id1' },
    { frame, name: 'i', reference: 'id' + (frame + 7) },
  ]);
  const objects = [
    { id: 'id1', pythonType: 'list', value: ['id2', 'id3', 'id4', 'id5', 'id6'] },
    ...Array.from({ length: 5 }, (_, i) => ({
      id: 'id' + (i + 2),
      pythonType: 'list',
      value: [12, 13, 14].map((n) => 'id' + (n + 3 * i)),
    })),
    ...Array.from({ length: 20 }, (_, i) => ({
      id: 'id' + (i + 7),
      pythonType: 'int',
      value: String(i),
    })),
  ];
  for (const sheet of [Math.floor((575 * 980) / 758), 0]) {
    const g = memoryGraph({ frames, variables, objects }, {}, {}, true, sheet);
    const fit = Math.min(758 / g.width, 575 / g.height);
    assert.ok(g.width * fit >= 740);
    assert.ok(fit >= 0.75);
    assert.equal(g.nodes.find((n) => n.kind === 'list').h, box('list', 3, true).h);
    assert.ok(g.nodes.filter((n) => n.kind === 'variable').every((n) => n.h * fit >= 22));
    assert.equal(g.frames.length, 6);
    assert.equal(new Set(g.nodes.filter((n) => n.kind === 'scalar').map((n) => n.x)).size, 3);
    for (const [i, n] of g.nodes.entries()) {
      if (n.parent) withinFrame(n, n.parent);
      else assert.ok(n.x >= split);
      assert.ok(n.y >= 36 && n.x + n.w <= g.width && n.y + n.h <= g.height);
      for (const m of g.nodes.slice(i + 1))
        assert.ok(n.x + n.w <= m.x || m.x + m.w <= n.x || n.y + n.h <= m.y || m.y + m.h <= n.y);
    }
  }
});

test('ordinary paper keeps its original grid and dense sheets preserve dragged coordinates', () => {
  const { needsWidePaper, paperWidth, widePaperWidth } = load(
    '../../apps/native/src/components/memory-graph.ts',
  );
  assert.equal(needsWidePaper(stack), false);
  assert.equal(memoryGraph(stack, {}, {}, true, 690).width, paperWidth);
  const dense = { ...stack, frames: [...stack.frames, 'f', 'f'] };
  const page = memoryGraph(dense, {}, {}, true, 740);
  assert.equal(page.width, widePaperWidth);
  const point = snapped({ x: 960, y: 130 }, page.nodes.at(-1), page.width, page.height);
  const moved = { o3: point };
  for (const height of [740, 0]) {
    const g = memoryGraph(dense, {}, moved, true, height);
    assert.equal(g.width, page.width);
    assert.deepEqual(placementOf(g.nodes).o3, point);
  }
});

test('repeated imprecise drops in either order fit the recursive exercise without rearranging existing nodes', () => {
  const {
    paletteDrop,
    widePaperWidth: width,
    objectDrop,
  } = load('../../apps/native/src/components/memory-graph.ts');
  for (const height of [744, 748])
    for (const listsFirst of [true, false]) {
      const nodes = [];
      const lists = Array(6).fill('list'),
        ints = Array(20).fill('scalar');
      for (const kind of listsFirst ? [...lists, ...ints] : [...ints, ...lists]) {
        const size = box(kind, 2, true);
        const at = paletteDrop(nodes, kind, size, { x: 520, y: 225 }, width, height);
        nodes.push({ kind, ...size, ...at });
      }
      const scalars = nodes.filter((n) => n.kind === 'scalar');
      assert.equal(new Set(scalars.map((n) => n.x)).size, 3);
      assert.equal(new Set(scalars.map((n) => n.y)).size, 7);
      const rows = nodes.filter((n) => n.kind === 'list');
      assert.equal(new Set(rows.map((n) => n.x)).size, 1);
      for (const [i, n] of rows.entries()) {
        const size = box('list', i ? 3 : 5, true);
        const desired = { x: n.x + (n.w - size.w) / 2, y: n.y };
        const at = objectDrop(
          nodes.filter((m) => m !== n),
          size,
          desired,
          width,
          height,
          false,
        );
        assert.deepEqual(at, desired);
        Object.assign(n, at, size);
      }
      for (const [i, n] of nodes.entries()) {
        assert.ok(
          n.y >= 36 && n.y + n.h <= height - 10 && n.x >= split + 10 && n.x + n.w <= width - 10,
        );
        for (const m of nodes.slice(i + 1))
          assert.ok(
            n.x + n.w + 6 <= m.x ||
              m.x + m.w + 6 <= n.x ||
              n.y + n.h + 6 <= m.y ||
              m.y + m.h + 6 <= n.y,
          );
      }
      const last = nodes.pop();
      assert.deepEqual(paletteDrop(nodes, last.kind, last, last, width, height), {
        x: last.x,
        y: last.y,
      });
    }
});
test('moving an object aligns nearby edges and dropping between calls uses the nearest frame', () => {
  const { objectDrop, dropFrame } = load('../../apps/native/src/components/memory-graph.ts');
  const { frames } = memoryGraph(stack, {});
  assert.equal(dropFrame(frames, frames[0].y - 2).index, 0);
  assert.equal(dropFrame(frames, frames[1].y - 3).index, 1);
  const node = { ...box('scalar'), kind: 'scalar', x: 240, y: 80 };
  assert.deepEqual(objectDrop([node], node, { x: 251, y: 190 }, 600, 400), { x: 240, y: 190 });
  assert.deepEqual(objectDrop([node], node, { x: 410, y: 76 }, 600, 400), { x: 410, y: 80 });
  assert.deepEqual(objectDrop([node], node, { x: 415, y: 102 }, 600, 400), { x: 415, y: 102 });
});

test('an occupied palette target fills the first free slot in reading order', () => {
  const { paletteDrop, widePaperWidth } = load('../../apps/native/src/components/memory-graph.ts');
  const nodes = [];
  const size = box('scalar');
  const drop = (p) => {
    const at = paletteDrop(nodes, 'scalar', size, p, widePaperWidth, 744);
    nodes.push({ ...at, ...size, kind: 'scalar' });
    return at;
  };
  const point = { x: 496, y: 46 };
  const first = drop(point),
    second = drop(point),
    third = drop(point),
    fourth = drop(point);
  assert.ok(first.x < second.x && second.x < third.x);
  assert.equal(first.y, third.y);
  assert.equal(first.x, fourth.x);
  assert.ok(fourth.y > first.y);
  const chosen = drop({ x: third.x, y: 600 });
  assert.ok(chosen.y > 500 && chosen.x === third.x);
});
