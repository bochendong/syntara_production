// The GPU draws from the same basis used for picking, including the slow drift
// when the pointer is stationary. Columns are stored in WebGL order.
export function treeRotation(time: number, pitch: number, yaw: number) {
  const x = pitch + 0.044 * Math.sin(time * 0.45);
  const y = yaw + 0.095 * Math.sin(time * 0.32);
  const z = 0.012 * Math.sin(time * 0.3);
  const cx = Math.cos(x),
    sx = Math.sin(x);
  const cy = Math.cos(y),
    sy = Math.sin(y);
  const cz = Math.cos(z),
    sz = Math.sin(z);
  return new Float32Array([
    cz * cy + sz * sx * sy,
    sz * cy - cz * sx * sy,
    cx * sy,
    -sz * cx,
    cz * cx,
    sx,
    -cz * sy + sz * sx * cy,
    -sz * sy - cz * sx * cy,
    cx * cy,
  ]);
}

export const TREE_X = -0.29;
export const TREE_Y = -0.22;

export function createTreeHover(points: Float32Array, traits: Float32Array, edges: Uint16Array) {
  const count = points.length / 6;
  // growTree emits each branch's samples, then its descendants, depth first.
  // A single containment test in the vertex shader identifies every ancestor.
  const spans = new Uint16Array(count * 2);
  const stems = new Uint16Array(count);
  const last = new Uint16Array(count);
  last[0] = count - 1;
  for (let k = edges.length - 2; k >= 0; k -= 2) {
    const from = edges[k],
      to = edges[k + 1];
    const next = edges[k + 3] ?? count;
    last[to] = Math.max(last[to], next - 1);
    last[from] = Math.max(last[from], last[to]);
    for (let i = to; i < next; i++) {
      spans[i * 2] = to;
      spans[i * 2 + 1] = last[to];
    }
  }
  spans[1] = count - 1;
  for (let k = 0; k < edges.length; k += 2) {
    const from = edges[k],
      to = edges[k + 1];
    stems[to] = stems[from] || to;
  }

  const projected = new Float32Array(count * 2);
  // (selected branch, first and last particles of its stem, opacity)
  const trace = new Float32Array(4);
  // (contact point relative to the root, growth distance, time on this stem)
  const beacon = new Float32Array(4);
  const previous = new Float32Array(4);
  let selected = -1;
  function update(matrix: Float32Array, pointer: number[] | null, pixels: number, dt: number) {
    let hit = -1,
      hx = 0,
      hy = 0,
      age = 0;
    if (pointer && pixels > 0) {
      const px = pointer[0] - TREE_X,
        py = pointer[1] - TREE_Y;
      let best = (32 / pixels) ** 2;
      for (let k = 0; k < edges.length; k += 2) {
        const a = edges[k],
          b = edges[k + 1];
        const x = points[6 * b],
          y = points[6 * b + 1],
          z = points[6 * b + 2];
        const depth = matrix[2] * x + matrix[5] * y + matrix[8] * z;
        const scale = 6 / (6 - depth);
        const bx = (matrix[0] * x + matrix[3] * y + matrix[6] * z) * scale;
        const by = (matrix[1] * x + matrix[4] * y + matrix[7] * z) * scale;
        projected[b * 2] = bx;
        projected[b * 2 + 1] = by;
        const ax = projected[a * 2],
          ay = projected[a * 2 + 1];
        const dx = bx - ax,
          dy = by - ay;
        const t = Math.max(
          0,
          Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy + 1e-10)),
        );
        const tx = ax + t * dx,
          ty = ay + t * dy;
        // A few pixels of hysteresis keep crossings stable under tiny motion.
        const distance = (tx - px) ** 2 + (ty - py) ** 2 - (b === selected ? (6 / pixels) ** 2 : 0);
        if (distance < best) {
          best = distance;
          hit = b;
          hx = tx;
          hy = ty;
          age = traits[2 * a] + t * (traits[2 * b] - traits[2 * a]);
        }
      }
      if (px * px + py * py < (14 / pixels) ** 2) {
        hit = 0;
        hx = hy = age = 0;
      }
    }
    previous[3] *= Math.exp(-dt * 10);
    const wasActive = selected >= 0;
    const next = hit >= 0 ? 1 : 0;
    trace[3] += (next - trace[3]) * (1 - Math.exp(-dt * (next ? 14 : 6)));
    if (hit >= 0) {
      if (!wasActive || trace[1] !== stems[hit]) {
        if (wasActive && previous[3] < 0.65) {
          previous.set(trace);
          previous[3] = 1;
        }
        beacon[3] = 0;
      }
      trace[0] = hit;
      trace[1] = stems[hit];
      trace[2] = last[stems[hit]];
      const follow = wasActive ? 1 - Math.exp(-dt * 23) : 1;
      beacon[0] += (hx - beacon[0]) * follow;
      beacon[1] += (hy - beacon[1]) * follow;
      beacon[2] += (age - beacon[2]) * follow;
    } else if (trace[3] < 0.002) trace[3] = 0;
    beacon[3] += dt;
    selected = hit;
  }
  function clear() {
    previous[3] = trace[3] = 0;
    selected = -1;
  }
  return { spans, trace, beacon, previous, update, clear };
}
