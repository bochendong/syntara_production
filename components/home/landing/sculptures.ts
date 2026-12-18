// All sculptures share a coordinate system and particle indices. Rebuilding with
// the same seed preserves the paths through a WebGL context restoration.
const tau = Math.PI * 2;
const { sin, cos, sqrt, PI } = Math;
const blue = [0.12, 0.43, 1];
const aqua = [0.04, 0.98, 0.88];
const gold = [1, 0.62, 0.15];
const ice = [0.58, 0.89, 1];

function wordmark() {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '600 314px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Syntara', 600, 282, 1160);
  const pixels = ctx.getImageData(0, 0, 1200, 400).data;
  const ink: number[] = [];
  for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 128) ink.push(i / 4);
  return ink;
}

// A chapter may have two additional poses selected by the feature list.
export const CHAPTERS = 5;
export const VARIANTS = { study: [5, 6], review: [7, 8] } as const;
export const PARTICLES = 44000;
export function sculptures() {
  let seed = 1217;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const noise = () => random() + random() - 1;
  const ink = wordmark();
  // xyz, then RGB radiance. Each chapter uses one static GPU buffer.
  const shapes = Array.from({ length: CHAPTERS + 4 }, () => new Float32Array(PARTICLES * 6));
  for (let i = 0; i < PARTICLES; i++) {
    const angle = random() * tau;
    const t = random();
    const side = i % 2 ? 1 : -1;
    const u = random() * 2 - 1;
    const v = random() * 2 - 1;
    function put(scene: number, x: number, y: number, z: number, color: number[], light = 1) {
      const a = shapes[scene];
      const k = i * 6;
      a[k] = x;
      a[k + 1] = y;
      a[k + 2] = z;
      for (let j = 0; j < 3; j++) a[k + 3 + j] = color[j] * light;
    }
    // A marble with flowing layers and a thin ring of golden satellites.
    if (t < 0.77) {
      const band = Math.floor(random() * 11);
      const b = band / 10;
      const h =
        (b - 0.5) * 2.53 +
        0.16 * sin(angle * 3 + b * 6) +
        0.1 * sin(5 * angle - b * 8) +
        0.25 * sin(angle + b * 7) +
        noise() * (i % 3 ? 0.13 : 0.027);
      const r =
        0.86 + 0.055 * sin(angle * 4 + 3 * b) + 0.04 * cos(angle * 3 - 9 * b) + noise() * 0.033;
      const x = r * cos(h) * cos(angle),
        y = r * sin(h),
        z = r * cos(h) * sin(angle);
      put(
        0,
        x,
        y,
        z,
        band % 3 === 0 ? blue : band % 3 === 1 ? aqua : [0.11, 0.7, 1],
        (0.56 + 0.44 * cos(5 * angle + b * 12)) * 0.86 + 0.2,
      );
    } else {
      const bead = t > 0.94;
      const a = bead ? ((i % 5) * tau) / 5 + 0.16 : angle;
      const r = 1.31 + (bead ? 0 : noise() * (i % 2 ? 0.19 : 0.023));
      const radius = bead ? [0.079, 0.04, 0.063, 0.025, 0.033][i % 5] : 0.018;
      const dx = radius * sqrt(1 - u * u) * cos(v * PI);
      const dz = radius * sqrt(1 - u * u) * sin(v * PI);
      const x = r * cos(a) + dx,
        y = 0.28 * r * sin(a) + radius * u;
      put(
        0,
        x * 0.92 - y * 0.39,
        y * 0.92 + x * 0.39,
        -0.96 * r * sin(a) + dz,
        bead ? gold : i % 4 ? gold : ice,
        bead ? 1.3 : 0.74,
      );
    }

    // Bind curved sheets along one spine. The ruled lines follow the top page.
    const line = t < 0.105;
    const page = line ? 1 : Math.floor(random() * 8) / 7;
    const edge = !line && t < 0.38;
    const width = edge && i % 3 === 0 ? 1 : line ? 0.12 + 0.73 * random() : random();
    const length = line
      ? Math.round(v * 5) * 0.138 + noise() * 0.009
      : edge && i % 3 !== 0
        ? Math.sign(v)
        : v;
    const curl = sin(width * 2.8);
    const height = page * (0.44 * curl + 0.22 * width) + 0.17 * width * width - 0.22;
    put(
      1,
      side * width * (1.14 - 0.15 * page) - 0.17 * length,
      height + 0.44 * length,
      0.36 * height - 0.72 * length,
      line ? gold : page === 1 ? ice : page > 0.5 ? aqua : blue,
      line ? 1 : edge ? 0.57 : 0.29,
    );

    // Only sample the three visible faces so the reverse pips don't shine through.
    const face = i % 3;
    const value = [3, 1, 5][face];
    const pips = t < 0.041 * value;
    const pip = Math.floor(random() * value);
    const center = value % 2 === 1 && pip === value - 1;
    const radius = 0.108 * sqrt(random());
    const a = pips ? (center ? 0 : pip % 2 ? 0.37 : -0.37) + cos(angle) * radius : u * 0.69;
    const b = pips
      ? (center ? 0 : pip === 0 || pip === 3 ? -0.37 : 0.37) + sin(angle) * radius
      : v * 0.69;
    const xyz = [a, b];
    xyz.splice(face, 0, pips ? 0.705 : 0.69);
    const core = xyz.map((x) => Math.min(0.56, Math.max(-0.56, x)));
    const delta = xyz.map((x, j) => x - core[j]);
    const scale = (pips ? 0.145 : 0.13) / Math.hypot(...delta);
    const [x, y, z] = core.map((n, j) => n + delta[j] * scale);
    const fx = x * cos(0.62) - z * sin(0.62);
    const fz = x * sin(0.62) + z * cos(0.62);
    put(
      2,
      fx,
      y * cos(0.55) - fz * sin(0.55),
      y * sin(0.55) + fz * cos(0.55),
      pips ? gold : face === 0 ? blue : face === 1 ? ice : aqua,
      pips ? 0.92 : Math.max(Math.abs(a), Math.abs(b)) > 0.56 ? 0.55 : 0.22,
    );

    // A figure eight woven from narrow strands of differently coloured light.
    const strand = i % 7;
    const twist = angle * 5 + (strand * tau) / 7;
    const rad = 0.115 + 0.04 * cos(3 * angle) + noise() * 0.038;
    const lobe = 1.15 + 0.065 * cos(twist);
    put(
      3,
      lobe * cos(angle),
      0.48 * sin(angle * 2) + rad * sin(twist),
      0.42 * sin(angle) + rad * cos(twist),
      strand === 0 ? gold : strand < 3 ? blue : strand === 3 ? ice : aqua,
      0.42 + 0.31 * cos(angle * 8 + strand) + 0.14 * random(),
    );

    // Lecture playback. Three layers of a luminous sound wave surround a prism.
    if (t < 0.23) {
      const corners = [
        [0.52, 0],
        [-0.32, 0.48],
        [-0.32, -0.48],
      ];
      const [sx, sy] = corners[i % 3];
      const [ex, ey] = corners[(i + 1) % 3];
      const size = t < 0.14 ? sqrt(random()) : 1 + noise() * 0.025;
      const mix = random();
      put(5, (sx + (ex - sx) * mix) * size, (sy + (ey - sy) * mix) * size, 0.095 * u, gold, 0.49);
    } else {
      const ring = i % 3;
      const sweep = sin(angle * 7 + ring) * cos(angle * 3);
      const r = 0.84 + 0.095 * ring + 0.062 * sweep + noise() * 0.024;
      put(
        5,
        r * cos(angle),
        r * sin(angle),
        0.16 * sin(angle * 4 + ring) + noise() * 0.05,
        [aqua, ice, blue][ring],
        0.34 + 0.19 * sweep,
      );
    }
    // A speech bubble with three floating beads.
    if (t < 0.24) {
      const r = 0.1 * sqrt(1 - u * u);
      put(
        6,
        ((i % 3) - 1) * 0.46 + r * cos(angle),
        0.1 + r * sin(angle),
        u * 0.1 + 0.1,
        gold,
        0.72,
      );
    } else {
      const tail = Math.pow(Math.max(0, cos(angle - 4.16)), 90);
      const rim = t > 0.52;
      const r = rim ? 1 + noise() * 0.025 : sqrt(random());
      put(
        6,
        1.03 * r * cos(angle) - 0.26 * tail,
        0.1 + 0.74 * r * sin(angle) - 0.35 * tail,
        rim ? 0.14 * v : 0.17 * side * sqrt(1 - r * r),
        rim ? (u > 0 ? aqua : blue) : ice,
        rim ? 0.42 : 0.17,
      );
    }

    // An hourglass with a tapering sand column between the two bulbs.
    const h = Math.abs(u);
    if (t < 0.29) {
      const r = (t < 0.06 ? 0.026 : 0.49 * h) * sqrt(random());
      put(
        7,
        r * cos(angle),
        t < 0.06 ? 0.72 * u : side * (0.26 + 0.45 * h),
        r * sin(angle),
        gold,
        0.55,
      );
    } else {
      const rim = t > 0.83;
      const r = (rim ? 0.66 : 0.038 + 0.61 * sin(h * 1.52) ** 1.55) + noise() * 0.024;
      put(
        7,
        r * cos(angle),
        rim ? side * 0.86 + 0.055 * v : 0.84 * u,
        r * sin(angle),
        rim ? ice : i % 2 ? aqua : blue,
        rim ? 0.45 : 0.52,
      );
    }

    // A bound calendar with a single highlighted date.
    if (t < 0.4) {
      const day = i % 15;
      const r = 0.075 * sqrt(random());
      put(
        8,
        ((day % 5) - 2) * 0.356 + r * cos(angle),
        0.16 - Math.floor(day / 5) * 0.31 + r * sin(angle),
        0.08 + 0.034 * u,
        day === 8 ? gold : ice,
        day === 8 ? 0.87 : 0.39,
      );
    } else if (t < 0.53) {
      put(8, side * 0.56 + u * 0.031, 0.73 + 0.21 * cos(angle), 0.14 * sin(angle), gold, 0.61);
    } else {
      const horizontal = i % 3 !== 0;
      const x = horizontal ? u : side;
      const y = horizontal ? (i % 3 === 1 ? 0.38 : 0.74 * side) : 0.74 * u;
      put(8, x + 0.018 * noise(), y + 0.02 * noise(), 0.086 * v, horizontal ? aqua : blue, 0.48);
    }

    const pixel = ink[Math.floor(random() * ink.length)] ?? 0;
    const px = ((pixel % 1200) - 600) / 490;
    put(
      4,
      px,
      (193 - Math.floor(pixel / 1200)) / 490,
      0.046 * noise(),
      i % 8 === 0 ? ice : px + noise() * 0.65 < 0 ? aqua : [0.21, 0.57, 1],
      0.73,
    );
  }
  return shapes;
}
