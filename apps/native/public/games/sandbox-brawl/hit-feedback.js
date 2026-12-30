import * as THREE from './vendor/three.module.js';
import { player } from './player-stats.js';
import { scene, RIPS, camera, SCREEN_RIPS, streak, emit, GLOW, spark } from './game-scene.js';
import { world, match } from './match-state.js';
import { HP_, TAU, clamp, rnd } from './game-math.js';
import { finishInstances } from './render-batches.js';
import { REDUCED, $, bump } from './game-ui.js';
import { skillDemoMode, sfx } from './game-mode.js';

const feedback = {
  shake: 0,
  hurt: 0,
  chroma: 0,
  hitStopT: 0,
  hitStopAt: -9,
  camPunch: 0,
};

const ELC = { fire: 0xff6a2a, ice: 0x7fd4ff, acid: 0x8fd83a, elec: 0x3f9bff }, WHITE_C = new THREE.Color(1, 1, 1), ELT = {};
const elT = (id, k = 0) => { const c = EC(id, k % 2); return c == null ? null : (ELT[c] || (ELT[c] = new THREE.Color(c))); };
const elOf = (id) => player.elem[id] || [];
const EC = (id, k = 0) => { const e = elOf(id); return e.length ? ELC[e[Math.min(k, e.length - 1)]] : null; };
const ecRand = (id) => { const e = elOf(id); return e.length ? ELC[e[(Math.random() * e.length) | 0]] : null; };

/* 地上的法阵（咖啡海 / 电咖啡） */
const POOL_MAX = 10, pools = [];
// 水渍：一摊一摊的水，边缘亮一圈
const wetTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,255,255,.34)'); gr.addColorStop(0.7, 'rgba(255,255,255,.5)'); gr.addColorStop(0.88, 'rgba(255,255,255,.95)'); gr.addColorStop(0.96, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); for (let k = 0; k <= 40; k++) { const a = k / 40 * Math.PI * 2, r = 56 + 6 * Math.sin(a * 5) + 3 * Math.sin(a * 9 + 1); g[k ? 'lineTo' : 'moveTo'](64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.fill();
  g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(44, 40, 13, 5, -0.6, 0, 7); g.fill(); g.beginPath(); g.ellipse(84, 80, 6, 3, -0.6, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const wetMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: wetTex, transparent: true, opacity: 0.62, depthWrite: false, toneMapped: false }), 64);
wetMesh.frustumCulled = false; wetMesh.count = 0; wetMesh.renderOrder = 1; scene.add(wetMesh);
const WET_C = new THREE.Color(0x9fdcff), wetC = new THREE.Color(), wetM = new THREE.Matrix4(), wetQ = new THREE.Quaternion(), wetE = new THREE.Euler(), wetS = new THREE.Vector3(), wetP = new THREE.Vector3();
function drawWet() {
  let n = 0;
  for (const w of world.wet) { if (n >= 64) break; const k = Math.min(1, (w.max - w.life) * 5 + 0.15, w.life * 1.6) * w.r * (1 + 0.04 * Math.sin(match.realTime * 3 + w.rot));
    wetE.set(-HP_, 0, w.rot); wetQ.setFromEuler(wetE); wetP.set(w.x, 0.035 + n * 0.0004, w.z); wetS.set(k, k, 1); wetM.compose(wetP, wetQ, wetS); wetMesh.setMatrixAt(n, wetM); { const ec = elT('mop', n); wetMesh.setColorAt(n, ec ? wetC.copy(ec).lerp(WET_C, 0.3) : WET_C); } n++; }
  finishInstances(wetMesh, match.phase === 'title' ? 0 : n);
}
const coffeeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.translate(128, 128);
  const rg = g.createRadialGradient(0, 0, 4, 0, 0, 126); rg.addColorStop(0, '#1e0f05'); rg.addColorStop(0.5, '#5a3418'); rg.addColorStop(0.86, 'rgba(122,74,36,.9)'); rg.addColorStop(1, 'rgba(122,74,36,0)'); g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 127, 0, TAU); g.fill();
  g.lineCap = 'round'; for (let k = 0; k < 3; k++) { g.rotate(TAU / 3); g.strokeStyle = 'rgba(248,230,196,.85)'; g.lineWidth = 11; g.beginPath(); for (let t = 0; t <= 1; t += 0.03) { const r = 10 + t * 100, a = t * 3.6; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke();
    g.strokeStyle = 'rgba(200,150,90,.6)'; g.lineWidth = 5; g.beginPath(); for (let t = 0; t <= 1; t += 0.03) { const r = 20 + t * 96, a = t * 3.6 + 0.5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const stinkTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.translate(128, 128);
  const rg = g.createRadialGradient(0, 0, 30, 0, 0, 120); rg.addColorStop(0, 'rgba(255,255,255,0)'); rg.addColorStop(0.7, 'rgba(255,255,255,.34)'); rg.addColorStop(1, 'rgba(235,235,235,.62)'); g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 108, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)'; for (let k = 0; k < 14; k++) { const a = k / 14 * TAU; g.beginPath(); g.arc(Math.cos(a) * 104, Math.sin(a) * 104, 20 + (k % 3) * 4, 0, TAU); g.fill(); }
  g.strokeStyle = 'rgba(120,120,120,.8)'; g.lineWidth = 6; g.lineCap = 'round'; for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + 0.2; g.save(); g.rotate(a); g.translate(78, 0); g.beginPath(); g.moveTo(-14, 0); g.bezierCurveTo(-7, -14, 0, 14, 7, 0); g.bezierCurveTo(10, -6, 13, -6, 16, 0); g.stroke(); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const poolMeshes = Array.from({ length: POOL_MAX }, () => { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ map: coffeeTex, transparent: true, opacity: 0.9, depthWrite: false })); m.rotation.x = -HP_; m.position.y = 0.04; m.visible = false; scene.add(m); return m; });

let ripI = 0, sripI = 0;
const sripStart = new Float32Array(6).fill(-99); const v3 = new THREE.Vector3();
function ripple(x, z, s = 1) {
  RIPS[ripI].set(x, z, match.realTime, s); ripI = (ripI + 1) % 8;
  v3.set(x, 0.3, z).project(camera); SCREEN_RIPS[sripI].set(v3.x * 0.5 + 0.5, v3.y * 0.5 + 0.5, 0, s * (REDUCED ? 0.3 : 0.8)); sripStart[sripI] = match.realTime; sripI = (sripI + 1) % 6;
}
const NUMS = []; for (let k = 0; k < 60; k++) { const s = document.createElement('span'); s.style.opacity = 0; $('nums').appendChild(s); NUMS.push({ el: s, life: 0, x: 0, y: 0, z: 0 }); }
let numI = 0;
// 伤害数字：弹出来放大再回弹，往旁边抛一道弧线落下；暴击更大、会抖，伤害越高字越大
const NUM_LIFE = 0.8, heroScreen = new THREE.Vector3();
// owner：同一只怪 0.35 秒内的小伤害合成一个数字；数字多的时候只留大的，不把主角盖住
const NUM_MERGE = 0.35, NUM_CROWD = 16;
function dmgNum(x, z, v, cls = '', y = 1.3, owner = null) {
  const number = typeof v === 'number', flies = number && cls !== 'heal' && cls !== 'hurt';
  if (owner && number) {
    const same = NUMS.find((q) => q.life > 0 && q.owner === owner && q.cls === cls && match.realTime - q.born < NUM_MERGE);
    if (same) {
      same.sum += v; same.el.textContent = numText(same.sum, cls); same.pop = match.realTime;
      same.big = clamp(Math.log10(Math.max(1, same.sum)) / 4, 0, 0.6);
      return;
    }
    if ((cls === '' || cls === 'burn') && Math.random() < 0.75 && NUMS.reduce((n, q) => n + Number(q.life > 0), 0) >= NUM_CROWD) return;
  }
  const n = NUMS[numI]; numI = (numI + 1) % NUMS.length;
  Object.assign(n, {
    x: x + rnd(-0.3, 0.3), z, y, life: NUM_LIFE, owner, cls, sum: number ? v : 0, born: match.realTime, pop: match.realTime,
    vx: flies ? rnd(-2.4, 2.4) : 0, vy: flies ? rnd(5.5, 6.5) : 1.6, g: flies ? 13 : 0,
    big: number ? clamp(Math.log10(Math.max(1, v)) / 4, 0, 0.6) : 0, rot: cls === 'crit' ? rnd(-9, 9) : 0,
  });
  n.el.textContent = number ? numText(v, cls) : v;
  n.el.className = cls;
}
function numText(v, cls) { return (cls === 'hurt' ? '-' : '') + Math.max(1, Math.round(v)); }
/* ---------- 打击感：顿帧、受击停顿、击退、冲击线 ---------- */
// 顿帧只在单人时停整个世界（联机由房主推进，停了会不同步）；同一段时间里只留最长的一次
const camKick = { x: 0, z: 0 };
function hitStop(sec, gap = 0.2) {
  if (match.network?.on || skillDemoMode || match.phase !== 'play') return;
  if (match.realTime - feedback.hitStopAt < gap && sec <= feedback.hitStopT) return;
  feedback.hitStopAt = match.realTime; feedback.hitStopT = Math.max(feedback.hitStopT, sec);
}
function kickCam(dx, dz, amount) { if (REDUCED) return; const L = Math.hypot(dx, dz) || 1; camKick.x += dx / L * amount; camKick.z += dz / L * amount; }
const impacts = [];
function impactLines(x, y, z, yaw, color, len = 1.6) { if (impacts.length < 60) impacts.push({ x, y, z, yaw, c: color, len, t: 0 }); }
function drawImpacts(dt) {
  for (const m of impacts) {
    m.t += dt / 0.12; if (m.t >= 1) continue;
    const k = 1 - m.t, L = m.len * (0.6 + 0.8 * Math.min(1, m.t * 3));
    for (const [a, w, l] of [[0, 0.32, 1], [HP_ * 0.9, 0.18, 0.55]]) { const yw = m.yaw + a; streak(m.x + Math.sin(yw) * L * l / 2, m.y, m.z + Math.cos(yw) * L * l / 2, yw, L * l, w * k, m.c, 1.6 * k); }
  }
  for (let i = impacts.length - 1; i >= 0; i--) if (impacts[i].t >= 1) impacts.splice(i, 1);
}
// 沿受击方向喷一小束火花，打在哪边就往哪边飞
function spray(x, y, z, dx, dz, color, n, spd = 7) {
  const L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
  for (let k = 0; k < n; k++) {
    emit(GLOW, x, y, z, color, 1, 1, 0.34, 0.28, 6);
    const i = (GLOW.head + GLOW.N - 1) % GLOW.N, s = spd * rnd(0.5, 1), side = rnd(-0.55, 0.55);
    GLOW.vel[i * 3] = (ux - uz * side) * s; GLOW.vel[i * 3 + 1] = rnd(0.5, 2.5); GLOW.vel[i * 3 + 2] = (uz + ux * side) * s;
  }
}

function healFeedback(target, amount) {
  if (target === player) sfx('heal');
  dmgNum(target.x, target.z, '+' + amount, 'heal', 2.7);
  spark(target.x, 0.9, target.z, 0x55db91, 8, 1.6, 0.25, 0.45, -2);
}

function restoreHealth(target, amount) {
  if (amount <= 0 || target.hp <= 0 || target.ghost) return;
  const hp = Math.min(target.maxHp, target.hp + amount);
  if (hp <= target.hp) return;
  if (!target.healPending) target.healFeedbackAt = match.realTime + 0.5;
  target.healPending = (target.healPending || 0) + hp - target.hp;
  target.hp = hp;
}

function flushHealFeedback(target) {
  if (target.hp <= 0 || !target.healPending || match.realTime < target.healFeedbackAt) return;
  const amount = Math.max(0.01, Math.round(target.healPending * 100) / 100);
  target.healPending = 0;
  healFeedback(target, amount);
  if (target === player && !skillDemoMode) {
    bump($('pcard'), 'healing');
    target.lastHeal = [(target.lastHeal?.[0] || 0) + 1, amount];
  }
}

export {
  stinkTex, v3, ripple, dmgNum, feedback, healFeedback, EC, spray, impactLines, hitStop,
  restoreHealth, kickCam, ecRand, ELT, ELC, elOf, pools, NUMS, sripStart, impacts, camKick,
  flushHealFeedback, POOL_MAX, elT, drawWet, drawImpacts, poolMeshes, WHITE_C, heroScreen,
};
