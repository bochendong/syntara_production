// Poses for the painted monsters. Each monster is one painting; this file says which parts
// of it are legs, arms, wings and so on, and turns game state into joint angles. The
// painting is bent on the GPU (monster-art.js), so no extra frames have to be drawn.
// All boxes and pivots are pixels in monster-art.png. Every monster is painted facing left.
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const below =
  (y0, soft = 14) =>
  (x, y) =>
    smooth(y0 - soft, y0 + soft, y);
const above = (y0, span) => (x, y) => clamp01((y0 - y) / span) ** 1.5;
const leftOf =
  (x0, top = 0, bottom = 9999) =>
  (x, y) =>
    (1 - smooth(x0 - 14, x0 + 6, x)) *
    smooth(top - 12, top + 4, y) *
    (1 - smooth(bottom - 4, bottom + 12, y));
const rightOf =
  (x0, top = 0, bottom = 9999) =>
  (x, y) =>
    smooth(x0 - 6, x0 + 14, x) *
    smooth(top - 12, top + 4, y) *
    (1 - smooth(bottom - 4, bottom + 12, y));
const none = () => 0;

// legs: [top of the legs, middle between them]; arm / arm2: weight and shoulder pivot;
// top: parts that lag behind the body (hats, bells, eye stalks); wave: cloth, tails, tentacles.
const PARTS = {
  sleepy: { legs: [234, 207], stride: 9, lift: 12, top: above(135, 100) },
  bat: {
    flap: (x, y) => smooth(34, 145, Math.abs(x - 545)) * smooth(95, 112, y),
    top: (x, y) => 1 - smooth(105, 116, y),
  },
  bomber: { legs: [218, 892], stride: 9, lift: 13, top: above(122, 90) },
  chalk: {
    legs: [218, 1232],
    stride: 10,
    lift: 13,
    arm: leftOf(1192, 146, 204),
    pivot: [1196, 178],
  },
  cross: { legs: [462, 215], stride: 15, lift: 20, top: above(360, 60) },
  mole: { top: above(400, 110) },
  clock: { legs: [456, 880], stride: 15, lift: 18, top: above(350, 56) },
  ink: { top: above(385, 85), wave: none },
  ghost: {
    arm: leftOf(130, 604, 662),
    pivot: [134, 634],
    arm2: rightOf(270, 610, 660),
    pivot2: [266, 638],
    wave: (x, y) => smooth(688, 726, y) * smooth(205, 300, x),
  },
  phone: {
    legs: [710, 532],
    stride: 9,
    lift: 12,
    arm: leftOf(476, 624, 676),
    pivot: [482, 640],
    arm2: rightOf(592, 632, 680),
    pivot2: [588, 648],
  },
  snail: { top: (x, y) => (1 - smooth(848, 868, x)) * clamp01((640 - y) / 70), wave: none },
  hourglass: {
    legs: [718, 1225],
    stride: 9,
    lift: 12,
    arm: leftOf(1158),
    pivot: [1180, 670],
    arm2: rightOf(1298),
    pivot2: [1270, 670],
  },
  boss: {
    legs: [1004, 196],
    stride: 12,
    lift: 13,
    arm: rightOf(274, 0, 898),
    pivot: [284, 902],
    top: above(818, 50),
    wave: (x, y) => smooth(905, 1005, y) * Math.max(1 - smooth(60, 128, x), smooth(268, 340, x)),
  },
  dean: { legs: [992, 537], stride: 11, lift: 12, arm: leftOf(496, 828, 916), pivot: [506, 914] },
  coach: { legs: [990, 850], stride: 12, lift: 12, arm: rightOf(908, 0, 902), pivot: [918, 906] },
  kraken: {
    arm: leftOf(1132),
    pivot: [1140, 962],
    arm2: rightOf(1306, 880),
    pivot2: [1300, 962],
    wave: (x, y) => smooth(900, 985, y) * (0.35 + 0.65 * smooth(60, 170, Math.abs(x - 1220))),
  },
};
export const MONSTER_PARTS = PARTS;

// One vertex of the painting: leg (-1 left, 1 right), arms, wings, top, waving cloth.
export function partWeights(id, x, y) {
  const p = PARTS[id] ?? {};
  let leg = 0;
  if (p.legs) {
    const [top, middle] = p.legs,
      side = x - middle;
    leg = Math.sign(side) * smooth(6, 26, Math.abs(side)) * below(top)(x, y);
  }
  return {
    leg,
    arm: p.arm?.(x, y) ?? 0,
    arm2: p.arm2?.(x, y) ?? 0,
    flap: p.flap?.(x, y) ?? 0,
    top: p.top?.(x, y) ?? 0,
    wave: p.wave?.(x, y) ?? 0,
  };
}

const BOSSES = new Set(['boss', 'dean', 'coach', 'kraken']);
const pulse = (t, length) => (t >= 0 && t < length ? Math.sin((Math.PI * t) / length) : 0);
// Wind up slowly, snap forward, then settle. Returns -1 (drawn back) to 1 (struck).
export function strikeCurve(age, windup = 0.42) {
  if (!(age >= 0)) return 0;
  if (age < windup) return -smooth(0, windup, age);
  if (age < windup + 0.1) return -1 + 2 * smooth(windup, windup + 0.1, age);
  return Math.exp(-(age - windup - 0.1) * 6);
}

const pose = { phase: 0, gait: 0, bend: 0, squash: 0, arm: 0, arm2: 0, top: 0, time: 0 };
// bend < 0 leans forward (towards the left, the painted facing); arm angles are radians.
export function monsterPose(id, e, now, reduced = false) {
  const seed = (e.seed || 0) * 7,
    t = now + seed,
    moving = e.moving ?? 0;
  pose.time = t;
  pose.phase = e.ph || 0;
  pose.gait = e.fly ? 0 : clamp01(moving);
  pose.bend = -0.05 * pose.gait + Math.sin(pose.phase) * 0.03 * pose.gait;
  pose.squash = Math.sin(t * 2.6) * 0.014;
  pose.arm = pose.arm2 = 0;
  pose.top = Math.sin(pose.phase * 2 - 0.9) * 0.05 * pose.gait + Math.sin(t * 2.1) * 0.012;
  if (e.frz > 0) {
    pose.gait = pose.bend = pose.squash = pose.top = 0;
    pose.time = seed;
    return pose;
  }
  // Struck: fold away from the blow, hats and bells follow a moment later.
  const recoil = Math.min(1, e.rcl || 0);
  pose.bend += recoil * (BOSSES.has(id) ? 0.5 : 0.22);
  pose.top += recoil * 0.12;

  if (id === 'sleepy' && e.sleep > 0) {
    pose.squash = Math.sin(t * 3.2) * 0.07 - 0.05;
    pose.gait = 0;
    pose.bend = 0.03;
  } else if (id === 'ink') {
    pose.squash += Math.sin(pose.phase * 2) * 0.09 * moving;
    pose.top += Math.sin(pose.phase * 2 - 1.2) * 0.1 * moving;
  } else if (id === 'snail') {
    pose.squash += Math.sin(pose.phase * 1.4) * 0.05 * moving;
    pose.top += Math.sin(t * 1.7) * 0.06;
  } else if (id === 'ghost') {
    pose.arm = Math.sin(t * 3) * 0.28;
    pose.arm2 = -Math.sin(t * 3 + 0.6) * 0.28;
    pose.bend += Math.sin(t * 1.6) * 0.05;
  } else if (id === 'phone' || id === 'hourglass') {
    pose.arm = Math.sin(pose.phase) * 0.4 * pose.gait;
    pose.arm2 = Math.sin(pose.phase) * 0.4 * pose.gait;
  } else if (id === 'chalk') {
    if (e.aim > 0) {
      pose.bend += 0.1 * (1 - e.aim / 0.75);
      pose.arm = 0.22 * Math.sin(t * 26) * (1 - e.aim / 0.75);
    } else pose.arm = Math.sin(pose.phase) * 0.1 * pose.gait;
  } else if ((id === 'clock' && e.ringing > 0) || (id === 'bomber' && e.fuse > 0))
    pose.top += Math.sin(t * 62) * 0.14;
  else if (id === 'mole' && e.ms === 'dizzy') {
    pose.bend = Math.sin(t * 5) * 0.12;
    pose.top = Math.sin(t * 5 - 1) * 0.12;
  }

  if (BOSSES.has(id)) bossPose(id, e, now, t);
  if (reduced) {
    pose.top *= 0.3;
    pose.squash *= 0.3;
  }
  return pose;
}

function bossPose(id, e, now, t) {
  // A cast is noticed from the synchronised attack counter, so co-op guests see it too.
  if (e.poseAtk == null) e.poseAtk = e.atkN || 0;
  if ((e.atkN || 0) !== e.poseAtk) {
    e.poseAtk = e.atkN;
    e.castAt = now;
  }
  if (e.slam > 0) e.poseSlam = true;
  else if (e.poseSlam) {
    e.poseSlam = false;
    e.landAt = now;
  }
  // Every quarter of its health the boss staggers once.
  const quarter = Math.ceil(clamp01(e.hp / e.maxHp) * 4);
  if (e.poseQuarter == null) e.poseQuarter = quarter;
  if (quarter < e.poseQuarter) {
    e.poseQuarter = quarter;
    e.staggerAt = now;
  }

  const idle = Math.sin(t * 2.2);
  // Raising the arm: clockwise for limbs painted on the left, anticlockwise on the right.
  const raise = id === 'dean' ? -1 : 1;
  let strike = strikeCurve(now - (e.castAt ?? -99));
  if (e.rushW > 0) strike = -1;
  if (e.rushT > 0) strike = 0;
  pose.bend += strike < 0 ? -strike * 0.13 : -strike * 0.2;
  pose.squash += strike < 0 ? strike * 0.09 : strike * 0.07;
  if (id === 'kraken') {
    pose.arm = -0.12 * idle + (strike < 0 ? strike * 0.75 : strike * 0.35);
    pose.arm2 = 0.12 * idle - (strike < 0 ? strike * 0.75 : strike * 0.35);
  } else pose.arm = raise * (0.05 * idle - (strike < 0 ? strike * 0.42 : strike * 0.62));
  if (id !== 'dean' && id !== 'kraken' && strike < 0) pose.arm = strike * 0.45;
  if (id !== 'dean' && id !== 'kraken' && strike > 0) pose.arm = strike * 0.6;
  if (e.rushT > 0) {
    pose.bend -= 0.26;
    pose.gait = 1;
  }
  if (e.slam > 0) {
    const up = 1 - e.slam / 0.9;
    pose.squash += 0.16 * smooth(0, 0.8, up) - 0.1 * (up < 0.2 ? 1 : 0);
    pose.arm = (id === 'dean' ? 0.4 : -0.45) * up;
  }
  const land = now - (e.landAt ?? -99);
  if (land < 0.5) pose.squash -= 0.24 * Math.exp(-land * 9) * Math.cos(land * 22);
  const stagger = now - (e.staggerAt ?? -99);
  if (stagger < 0.75) {
    const k = pulse(stagger, 0.75);
    pose.bend = 0.3 * k + Math.sin(stagger * 34) * 0.03 * (1 - stagger / 0.75);
    pose.squash = -0.08 * k;
    pose.arm = (id === 'dean' ? 0.35 : -0.35) * k;
    pose.gait = 0;
  }
  if (e.ringing) pose.top += Math.sin(t * 50) * 0.05;
}
