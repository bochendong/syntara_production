// The root is the rotation pivot. Each fork owns an angular sector, but its
// children lean out of that sector so neighbouring crowns can overlap.
type Bud = { x: number; y: number; z: number; age: number; index: number };
type Branch = { start: Bud; end: Bud; blue: boolean; length: number; light: number };

export function growTree(points: Float32Array) {
  let seed = 893;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const noise = () => rand() + rand() - 1;
  const branches: Branch[] = [];
  const root = { x: 0, y: 0, z: 0, age: 0, index: 0 };
  const levels = [0.22, 0.41, 0.57, 0.7, 0.81, 0.89, 0.955, 1];
  function grow(
    start: Bud,
    angle: number,
    width: number,
    reach: number,
    depth: number,
    blue: boolean,
  ) {
    const age = levels[depth] + noise() * 0.023;
    const dir = angle + noise() * (0.13 + width);
    const distance = reach * (age - start.age);
    const end = {
      x: start.x + distance * Math.cos(dir),
      y: start.y + distance * Math.sin(dir),
      z: start.z + distance * noise() * 0.86,
      age,
      index: 0,
    };
    branches.push({ start, end, blue, length: distance, light: 0.62 + rand() * 0.38 });
    if (depth === levels.length - 1) return;
    const split = width * (0.21 + rand() * 0.23) + 0.074 * (depth + 1);
    for (const sign of [-1, 1]) {
      if (depth > 3 && rand() < 0.06) continue;
      grow(
        end,
        angle + sign * split + noise() * 0.14,
        width * 0.65,
        reach * (1 + 0.21 * noise()),
        depth + 1,
        blue,
      );
    }
  }
  // Asymmetric fans of long amber limbs and shorter icy blue limbs.
  for (const [degrees, radius] of [
    [-31, 1.05],
    [-14, 1.38],
    [-2, 1.46],
    [13, 1.4],
    [24, 1.42],
    [39, 1.4],
    [52, 1.39],
    [68, 1.37],
    [83, 1.14],
    [98, 1.11],
    [119, 0.87],
    [138, 0.78],
    [159, 0.69],
    [179, 0.65],
    [201, 0.68],
  ])
    grow(root, (degrees * Math.PI) / 180, 0.23, radius, 0, degrees > 110);

  const count = points.length / 6;
  if (count <= branches.length || count > 65536)
    throw new RangeError('Invalid knowledge tree particle budget');
  // Each point also gets its distance along the growth path and node size.
  const traits = new Float32Array(count * 2);
  const edges = new Uint16Array(branches.length * 2);
  let edge = 0;
  let index = 0;
  function emit(branch: Branch, f: number, node: number, spread: number) {
    const { start, end, blue, light } = branch;
    const age = start.age + (end.age - start.age) * f;
    const k = index * 6;
    const intensity = node ? 1 : light * (spread > 0.005 ? 0.45 : 1);
    points[k] = start.x + (end.x - start.x) * f + noise() * spread;
    points[k + 1] = start.y + (end.y - start.y) * f + noise() * spread;
    points[k + 2] = start.z + (end.z - start.z) * f + noise() * spread;
    points[k + 3] = (blue ? 0.36 : 1) * intensity;
    points[k + 4] = (blue ? 0.82 : 0.69 + 0.11 * age) * intensity;
    points[k + 5] = (blue ? 1 : 0.32 + 0.16 * age) * intensity;
    traits[index * 2] = age;
    traits[index * 2 + 1] = node;
    index++;
  }
  // Allocate the existing point budget by branch length. Long stems stay
  // continuous even when there are thousands of very short terminal forks.
  const total = branches.reduce((sum, b) => sum + b.length, 0);
  emit(branches[0], 0, 2.4, 0);
  const samples = (count - branches.length - 1) / total;
  let cumulative = 0,
    allocated = 0;
  for (const branch of branches) {
    branch.end.index = index;
    edges[edge++] = branch.start.index;
    edges[edge++] = branch.end.index;
    const tip = branch.end.age > 0.97;
    emit(branch, 1, rand() < 0.008 ? 2.05 : tip ? 0.86 + rand() * 0.42 : 0.36 + rand() * 0.35, 0);
    cumulative += branch.length;
    const n = Math.round(cumulative * samples) - allocated;
    allocated += n;
    for (let j = 0; j < n; j++) {
      const scatter = rand() < 0.27;
      emit(
        branch,
        (j + 0.5) / n,
        0,
        scatter ? 0.02 + 0.17 * rand() ** 3 : 0.0009 + 0.002 * (1 - branch.start.age) ** 3,
      );
    }
  }
  return { traits, edges };
}
