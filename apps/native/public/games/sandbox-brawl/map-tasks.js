import * as THREE from './vendor/three.module.js';
import { uTime, scene, camera, inWall, spark, burst, ringFx, pushOutWalls, dust } from './game-scene.js';
import { HP_, TAU, PI, clamp, rnd } from './game-math.js';
import { outlineMat } from './actor-rigs.js';
import { stinkTex, v3, ripple, dmgNum } from './hit-feedback.js';
import { world, HX, HZ, match, netGuest, SPAWN_TABLE, isProjectileEnemy, queuedEnemySpawns } from './match-state.js';
import { $, ico, bump, fmt } from './game-ui.js';
import { player } from './player-stats.js';
import { taskSites, encounterSites, portalSites } from './campus.js?v=calm-paint';
import { banner } from './game-banners.js';
import { sfx, rosterMatchMode, pickupPreview } from './game-mode.js';
import { buildInkPortal } from './campus-models.js?v=painted-court';

/* ================= 地图任务 ================= */
const TASKS = {
  mop:   { name: '把地板擦干净', desc: '走过脏地板就能擦掉', c: 0x3fc98a, ic: 'sparkle' },
  kill:  { name: '清场',         desc: '把怪引到圈里打倒', c: 0xff5a5a, ic: 'target' },
  hold:  { name: '守住讲台',     desc: '在圈里站够时间，多人时都站进来才快', c: 0x4aa8ff, ic: 'flag' },
  traps: { name: '机关地砖',     desc: '按正确顺序踩，踩错重来', c: 0xffab2e, ic: 'grid' },
  shroom: { name: '采蘑菇',      desc: '蘑菇散在地图各处，走过去就能采', c: 0xe2453a, ic: 'sparkle' },
};
const PLATE_C = [0xf0564a, 0x3f97e8, 0xffc93c, 0x4fbf6a, 0xa46bff, 0xff8a3d, 0x2fc7b8, 0xff6fa8, 0x7a8fb0];
// 机关地砖的摆法：单人 2×2，两人 3×2，三四人 3×3
const plateGrid = (n, x, z) => { const cols = n > 4 ? 3 : 2, rows = Math.ceil(n / cols); return Array.from({ length: n }, (_, i) => ({ x: x + ((i % cols) - (cols - 1) / 2) * 2.2, z: z + (((i / cols) | 0) - (rows - 1) / 2) * 2.2, i, lit: false, inside: false, flash: 0, bad: 0 })); };
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

// 任务圈：转动的虚线边 + 往外扩的波纹 + 扇形进度
const zoneMat = new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color() }, uProg: { value: 0 }, uTime }, transparent: true, depthWrite: false, toneMapped: false,
  vertexShader: `varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform vec3 uColor; uniform float uProg; uniform float uTime; varying vec2 vP;
    void main(){ float r=length(vP); if(r>1.0) discard; float a=atan(vP.x,vP.y)/6.28318+0.5;
      float dash=step(0.45,fract(a*20.0+uTime*0.22)); float ring=smoothstep(0.9,0.915,r)*dash; float inner=smoothstep(0.87,0.85,r);
      float pie=step(a,uProg)*inner; float glow=smoothstep(0.2,0.86,r)*inner*0.2;
      float pulse=smoothstep(0.035,0.0,abs(r-fract(uTime*0.45)*0.86))*inner*0.35;
      float al=ring+pie*0.4+glow+pulse+inner*0.07; vec3 col=mix(uColor,vec3(1.0),ring*0.25+pulse*0.8+pie*0.15);
      gl_FragColor=vec4(col,al); }`,
});
const zone = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), zoneMat); zone.rotation.x = -HP_; zone.position.y = 0.06; zone.visible = false; zone.renderOrder = 2; scene.add(zone);
const beamMat = new THREE.ShaderMaterial({
  uniforms: { uColor: zoneMat.uniforms.uColor, uTime }, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec2 vUv; void main(){ float s=0.75+0.25*sin(vUv.x*50.0+uTime*2.0); float f=pow(max(0.0,1.0-vUv.y),2.2); gl_FragColor=vec4(uColor*f*s*0.16,1.0); }`,
});
const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 1, true), beamMat); beam.visible = false; scene.add(beam);
// 脏污：一团带墨线的泥点
const dirtCv = document.createElement('canvas'); dirtCv.width = dirtCv.height = 128;
{ const c = dirtCv.getContext('2d'); const bl = [[64, 66, 34], [36, 50, 20], [92, 48, 22], [44, 90, 18], [88, 88, 20], [64, 30, 16], [22, 74, 10], [106, 70, 9]];
  c.fillStyle = '#3a2228'; for (const [x, y, r] of bl) { c.beginPath(); c.arc(x, y, r + 5, 0, TAU); c.fill(); }
  c.fillStyle = '#8a6238'; for (const [x, y, r] of bl) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
  c.fillStyle = '#a57a48'; c.beginPath(); c.ellipse(54, 54, 16, 9, -0.6, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.globalAlpha = 0.7; c.beginPath(); c.ellipse(50, 50, 6, 3.5, -0.6, 0, TAU); c.fill(); }
const dirtTex = new THREE.CanvasTexture(dirtCv); dirtTex.colorSpace = THREE.SRGBColorSpace;
const dirtMat = new THREE.MeshBasicMaterial({ map: dirtTex, transparent: true, depthWrite: false });
const dirtMeshes = Array.from({ length: 64 }, (_, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dirtMat); m.rotation.set(-HP_, 0, i * 1.7); m.position.y = 0.05; m.visible = false; m.renderOrder = 3; scene.add(m); return m; });
// 机关地砖：四种颜色 + 四种符号
function symTex(k) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d');
  c.strokeStyle = '#fff'; c.lineWidth = 13; c.lineJoin = c.lineCap = 'round'; c.beginPath();
  if (k === 0) c.arc(64, 64, 34, 0, TAU);
  else if (k === 1) { c.moveTo(64, 26); c.lineTo(102, 96); c.lineTo(26, 96); c.closePath(); }
  else if (k === 2) c.rect(30, 30, 68, 68);
  else if (k === 3) { for (let i = 0; i < 10; i++) { const a = -HP_ + i * PI / 5, r = i % 2 ? 18 : 42; c[i ? 'lineTo' : 'moveTo'](64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } c.closePath(); }
  else if (k === 4) { c.moveTo(64, 26); c.lineTo(64, 102); c.moveTo(26, 64); c.lineTo(102, 64); }
  else if (k === 5) { c.moveTo(64, 22); c.lineTo(102, 64); c.lineTo(64, 106); c.lineTo(26, 64); c.closePath(); }
  else if (k === 6) { for (let i = 0; i < 6; i++) { const a = i * PI / 3; c[i ? 'lineTo' : 'moveTo'](64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40); } c.closePath(); }
  else if (k === 7) { c.moveTo(32, 32); c.lineTo(96, 96); c.moveTo(96, 32); c.lineTo(32, 96); }
  else { c.moveTo(28, 46); c.lineTo(100, 46); c.moveTo(28, 82); c.lineTo(100, 82); }
  c.stroke(); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const plateMeshes = PLATE_C.map((c, k) => {
  const g = new THREE.Group(); const top = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.2, 1.35), new THREE.MeshToonMaterial({ color: c })); g.add(top);
  const o = new THREE.Mesh(top.geometry, outlineMat); o.scale.set(1.07, 1.3, 1.07); g.add(o);
  const s = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: symTex(k), transparent: true, depthWrite: false, toneMapped: false })); s.rotation.x = -HP_; s.position.y = 0.105; g.add(s);
  g.visible = false; g.userData = { top, s }; scene.add(g); return g;
});
const sockRing = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ map: stinkTex, transparent: true, opacity: 0.7, depthWrite: false }));
sockRing.rotation.x = -HP_; sockRing.position.y = 0.035; sockRing.visible = false; scene.add(sockRing);
const outerSockMaterial = new THREE.MeshBasicMaterial({ map: stinkTex, color: 0xc1f05c, transparent: true, depthWrite: false });
const sockAuraMeshes = Array.from({ length: 4 }, () => {
  const mesh = new THREE.Mesh(sockRing.geometry, outerSockMaterial);
  mesh.rotation.x = -HP_;
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
});
const shroomMeshes = Array.from({ length: 26 }, () => {
  const g = new THREE.Group();
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 32), new THREE.MeshBasicMaterial({ color: 0xffe07a, transparent: true, opacity: 0.7, depthWrite: false })); halo.rotation.x = -HP_; halo.position.y = 0.05; g.add(halo);
  g.userData.halo = halo; g.visible = false; scene.add(g); return g;
});
const SYM = ['○', '△', '□', '☆'];
function taskHud() {
  const D = TASKS[world.task.type], el = $('task'), c = hex(D.c);
  el.className = 'task frame'; el.style.setProperty('--c', c); el.hidden = false; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  el.innerHTML = `${ico(c, D.ic)}<div class="tn">${D.name}<small>${D.desc} · 奖励宝箱</small></div><span class="tt" id="tkT"></span>
    <div class="tp">${world.task.type === 'traps' ? `<div class="dots" id="tkD">${world.task.plates.map(() => '<i></i>').join('')}</div>` : '<div class="bar"><i id="tkB" style="width:0"></i></div>'}<span id="tkN"></span></div>`;
  $('tmark').innerHTML = `<div class="pin frame" style="--c:${c}">${ico(c, D.ic)}<span id="tkM"></span></div><i class="arr" hidden></i>`;
  world.task.shown = -1;
}
// 屏幕外的目标贴边显示：方向按「从自己到目标」在屏幕上的方向算，目标跑到镜头后面也不会指反
function edgeMark(wx, wy, wz, pad = [70, 70, 178, 136]) {
  camera.updateMatrixWorld();
  const W = innerWidth, H = innerHeight, cx = W / 2, cy = H / 2, ax = camera.projectionMatrix.elements;
  const proj = (x, y, z) => { v3.set(x, y, z).applyMatrix4(camera.matrixWorldInverse); const d = camera.isOrthographicCamera ? 1 : Math.max(Math.abs(v3.z), 0.001); return [cx + cx * ax[0] * v3.x / d, cy - cy * ax[5] * v3.y / d, v3.z < 0]; };
  const [tx, ty, front] = proj(wx, wy, wz), [px, py] = proj(player.x, 1, player.z);
  const left = pad[0], right = W - pad[1], top = pad[2], bottom = H - pad[3];
  if (front && tx >= left && tx <= right && ty >= top && ty <= bottom) return { x: tx, y: ty, off: false, ang: 0 };
  let dx = tx - px, dy = ty - py; if (!front || Math.hypot(dx, dy) < 1) { const [gx, gy] = proj(player.x + (wx - player.x) * 0.02, 1, player.z + (wz - player.z) * 0.02); dx = gx - px; dy = gy - py; }
  const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
  const ox = clamp(px, left, right), oy = clamp(py, top, bottom);
  const k = Math.min(dx > 0 ? (right - ox) / dx : dx < 0 ? (left - ox) / dx : Infinity, dy > 0 ? (bottom - oy) / dy : dy < 0 ? (top - oy) / dy : Infinity);
  return { x: ox + dx * k, y: oy + dy * k, off: true, ang: Math.atan2(dy, dx) };
}
function placeMark(mk, wx, wy, wz) {
  const m = edgeMark(wx, wy, wz), arr = mk.lastElementChild; if (!arr) { mk.hidden = true; return m; }
  mk.hidden = false; arr.hidden = !m.off;
  if (m.off) arr.style.transform = `rotate(${m.ang + HP_}rad) translateY(-${Math.abs(Math.cos(m.ang)) * 26 + 24}px)`;
  mk.style.transform = `translate(${m.x}px, ${m.y}px) translate(-50%, -50%)`;
  return m;
}
// 任务只出现在固定的 7 个空地上：四个教室各一个、正中间一个、再加两个走廊口，离墙和桌椅都够远
let lastSpot = -1;
function scatterPoints(n, gap = 5) {
  const out = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 60; k++) {
    const qx = i % 2 ? 1 : -1, qz = (i >> 1) % 2 ? 1 : -1, x = qx * rnd(3, HX - 3), z = qz * rnd(3, HZ - 3);
    if (inWall(x, z, 1.3) || out.some((o) => Math.hypot(x - o.x, z - o.z) < (k < 40 ? gap : 2))) continue;
    out.push({ x, z, s: rnd(0.9, 1.15), on: true }); break;
  }
  return out;
}
function startTask(force) {
  const types = Object.keys(TASKS), type = TASKS[force] ? force : types[(Math.random() * types.length) | 0];

  const spots = type === 'traps' || type === 'mop' ? taskSites : encounterSites, far = (q) => Math.hypot(q.x - player.x, q.z - player.z);
  let pool = spots.filter((q, i) => i !== lastSpot && far(q) > 7 && far(q) < 36); if (!pool.length) pool = spots.filter((q, i) => i !== lastSpot); if (!pool.length) pool = spots;
  const spot = pool[(Math.random() * pool.length) | 0]; lastSpot = spots.indexOf(spot);
  const x = spot.x, z = spot.z, crew = match.network && match.network.on ? match.network.n : 1;
  world.task = { id: ++world.sequence, type, x, z, ...(() => {
    const k = crew - 1;   // 多出来的人数
    if (type === 'mop') return { t: 50 + 10 * k, need: 26 + 12 * k, rad: 4.6 };
    if (type === 'kill') return { t: 50 + 15 * k, need: 30 + 22 * k, rad: 5.4 };
    if (type === 'hold') return { t: 50 + 10 * k, need: 12 + 5 * k, rad: 3.4 };
    if (type === 'shroom') return { t: 90, need: 8 + 4 * k, rad: 3 };
    const plates = crew <= 1 ? 4 : crew === 2 ? 6 : 9; return { t: 60 + (plates - 4) * 12, need: plates, rad: plates > 6 ? 4.4 : plates > 4 ? 3.8 : 2.6 };
  })(), prog: 0, age: 0 }; world.task.max = world.task.t;
  if (type === 'mop') world.task.dirt = Array.from({ length: world.task.need }, () => { const a = rnd(0, TAU), r = Math.sqrt(Math.random()) * 4.1; return { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, s: rnd(0.4, 0.62), on: true }; });
  if (type === 'shroom') { world.task.dirt = scatterPoints(world.task.need + 3); world.task.need = Math.min(world.task.need, world.task.dirt.length); world.task.x = player.x; world.task.z = player.z; }
  if (type === 'traps') { world.task.plates = plateGrid(world.task.need, x, z); world.task.order = shuffle(world.task.plates.map((p) => p.i)); world.task.step = 0; }
  banner('新任务', type === 'shroom' ? `采蘑菇：全图找 ${world.task.need} 个` : TASKS[type].name); if (type !== 'shroom') ripple(x, z, 1); taskHud(); world.taskHudTime = 0;
}
function cleanDirt(d) { d.on = false; world.task.prog++; spark(d.x, 0.3, d.z, 0xffffff, 10, 3.5, 0.32, 0.45); burst(d.x, 0.2, d.z, 0x8fe6ff, 4, 2, 0.3, 0.5, 2); }
function endTask(ok) {
  sfx(ok ? 'taskDone' : 'taskFail');
  const el = $('task'); el.classList.add(ok ? 'done' : 'fail'); el.insertAdjacentHTML('beforeend', `<span class="stamp">${ok ? '完成' : '超时'}</span>`); world.taskHudTime = 1.6; $('tmark').hidden = true;
  if (match.network && match.network.on && match.network.host) match.network.TE = [world.task.id, ok ? 1 : 0];
  if (ok) { match.run.tasks++; if (!netGuest()) world.chests.push({ x: world.task.x, z: world.task.z, sp: 1 }); for (let k = 0; k < 6; k++) { const gid = match.network && match.network.on ? `t${world.task.id}.${k}` : undefined; if (!gid || !match.network.gotG.has(gid)) world.gems.push({ x: world.task.x + rnd(-1, 1), z: world.task.z + rnd(-1, 1), v: 3 + Math.floor(match.elapsed / 90), sz: 1, pull: false, s: 0, ph: Math.random() * 6, gid }); } banner('任务完成', '走过去开宝箱，选一个技能的特殊升级'); spark(world.task.x, 1, world.task.z, 0xffd23f, 70, 8, 0.4, 0.9); ringFx(world.task.x, world.task.z, world.task.rad * 1.5, 0xffe07a, 0.5); ripple(world.task.x, world.task.z, 1.4); world.nextTask = match.elapsed + 70; }
  else { world.nextTask = match.elapsed + 55; }
  world.task = null;
}
// 能推进任务的人：自己（没倒下时），联机时再加上还站着的队友（只在房主这边算）
function taskBodies() {
  const out = player.ghost ? [] : [player];
  if (match.network && match.network.on) for (const id in match.network.peers) { const p = match.network.peers[id]; if (!p.dead && p.x != null) out.push(p); }
  return out;
}
function updateTask(dt) {
  if (!world.task) return;
  world.task.t -= dt; world.task.age += dt; const bodies = taskBodies();
  if (world.task.type === 'mop') { for (const q of world.task.dirt) if (q.on && bodies.some((b) => Math.hypot(q.x - b.x, q.z - b.z) < 0.9)) cleanDirt(q); }
  else if (world.task.type === 'shroom') { for (const q of world.task.dirt) if (q.on && world.task.prog < world.task.need && bodies.some((b) => Math.hypot(q.x - b.x, q.z - b.z) < 1.2)) { cleanDirt(q); world.task.x = q.x; world.task.z = q.z; dmgNum(q.x, q.z, `${world.task.prog}/${world.task.need}`, 'tag', 1.8); } }
  else if (world.task.type === 'hold') { const inside = bodies.filter((o) => Math.hypot(o.x - world.task.x, o.z - world.task.z) < world.task.rad), b = inside[0]; if (b) { world.task.prog += dt * inside.length / Math.max(1, bodies.length); if (Math.random() < dt * 8) spark(b.x + rnd(-0.5, 0.5), 0.2, b.z + rnd(-0.5, 0.5), 0x8fd0ff, 1, 1, 0.3, 0.7, -3); } }
  else if (world.task.type === 'traps') {
    for (const p of world.task.plates) {
      p.flash = Math.max(0, p.flash - dt * 3); p.bad = Math.max(0, p.bad - dt * 2.5);
      const inside = bodies.some((b) => Math.abs(b.x - p.x) < 0.7 && Math.abs(b.z - p.z) < 0.7);
      if (inside && !p.inside && !p.lit) {
        if (world.task.order[world.task.step] === p.i) { p.lit = true; p.flash = 1; world.task.step++; world.task.prog = world.task.step; spark(p.x, 0.5, p.z, PLATE_C[p.i], 24, 5, 0.38, 0.55); ringFx(p.x, p.z, 1.4, PLATE_C[p.i], 0.3); dmgNum(p.x, p.z, '对！', 'tag', 1.6); }
        else { dmgNum(p.x, p.z, '不对，重来', 'tag', 1.6); for (const q of world.task.plates) { q.lit = false; q.bad = 1; } world.task.step = 0; world.task.prog = 0; }
      }
      p.inside = inside;
    }
  }
  if (world.task.prog >= world.task.need) endTask(true); else if (world.task.t <= 0) endTask(false);
}
function drawTask(dt) {
  dirtMeshes.forEach((m) => (m.visible = false)); plateMeshes.forEach((m) => (m.visible = false)); shroomMeshes.forEach((m) => (m.visible = false));
  const tEl = $('task'), mk = $('tmark');
  if (world.taskHudTime > 0) { world.taskHudTime -= dt; if (world.taskHudTime <= 0 && !world.task) tEl.hidden = true; }
  zone.visible = !!world.task && match.phase !== "title" && world.task.type !== 'shroom'; beam.visible = zone.visible && world.task.type !== "traps";
  if (!world.task || match.phase === 'title') { mk.hidden = true; if (match.phase === 'title') tEl.hidden = true; return; }
  const col = TASKS[world.task.type].c, grow = 1 - Math.pow(1 - Math.min(1, world.task.age * 2.2), 3), frac = Math.min(1, world.task.prog / world.task.need);
  zoneMat.uniforms.uColor.value.set(col); zoneMat.uniforms.uProg.value = world.task.type === 'traps' ? 0 : frac;
  zone.position.set(world.task.x, 0.06, world.task.z); zone.scale.setScalar(world.task.rad * 1.12 * grow);
  beam.position.set(world.task.x, 3.5, world.task.z); beam.scale.set(world.task.rad * 0.96 * grow, 7, world.task.rad * 0.96 * grow);
  if (world.task.type === 'shroom') world.task.dirt.forEach((q, i) => { const m = shroomMeshes[i]; if (!m) return; m.visible = q.on; const pop = Math.min(1, world.task.age * 2.5 - i * 0.06); m.position.set(q.x, Math.abs(Math.sin(match.realTime * 2.4 + i)) * 0.12, q.z); m.rotation.y = Math.sin(match.realTime * 1.3 + i) * 0.4; m.scale.setScalar(Math.max(0.001, pop) * q.s * 0.85); m.userData.halo.scale.setScalar(1 + 0.25 * Math.sin(match.realTime * 4 + i)); });
  if (world.task.type === 'mop') world.task.dirt.forEach((q, i) => { const m = dirtMeshes[i]; if (!m) return; m.visible = q.on; m.position.set(q.x, 0.05, q.z); m.scale.setScalar(q.s * grow * (1 + 0.05 * Math.sin(match.realTime * 3 + i))); });
  if (world.task.type === 'traps') world.task.plates.forEach((p, i) => {
    const m = plateMeshes[i], u = m.userData; m.visible = true;
    m.position.set(p.x + (p.bad > 0 ? Math.sin(match.realTime * 60) * 0.06 * p.bad : 0), (p.lit ? 0.05 : 0.13 + Math.sin(match.realTime * 3 + i * 1.6) * 0.03) * grow, p.z); m.scale.setScalar(grow * (1 + p.flash * 0.15));
    u.top.material.emissive.set(p.bad > 0 ? 0xff2a2a : p.lit ? PLATE_C[i] : 0xffffff).multiplyScalar(p.bad > 0 ? p.bad * 0.7 : p.lit ? 0.55 : p.flash * 0.6); u.s.material.opacity = p.lit ? 1 : 0.85;
  });
  // 任务卡片上的数字和进度
  const left = Math.ceil(world.task.t), unit = world.task.type === 'hold' ? `${world.task.prog.toFixed(1)} / ${world.task.need} 秒` : `${world.task.prog} / ${world.task.need}`, sig = unit + left;
  if (world.task.shown !== sig) {
    if (world.task.shownP !== undefined && world.task.shownP !== Math.floor(world.task.prog)) bump(tEl, 'bump'); world.task.shownP = Math.floor(world.task.prog); world.task.shown = sig;
    const tt = $('tkT'); tt.textContent = fmt(left); tt.classList.toggle('hot', left <= 10); $('tkN').textContent = unit; $('tkM').textContent = world.task.type === 'hold' ? `${Math.floor(world.task.prog)}/${world.task.need}` : unit.replace(/ /g, '');
    if (world.task.type === 'traps') [...$('tkD').children].forEach((d, k) => { const on = k < world.task.step; d.classList.toggle('on', on); d.style.setProperty('--c', on ? hex(PLATE_C[world.task.order[k]]) : ''); d.textContent = ''; }); else $('tkB').style.width = frac * 100 + '%';
  }
  // 浮在任务点上方的标记；出了屏幕就贴边并带箭头
  let tx = world.task.x, tz = world.task.z;
  if (world.task.type === 'shroom') { let bd = Infinity; for (const q of world.task.dirt) if (q.on) { const d = Math.hypot(q.x - player.x, q.z - player.z); if (d < bd) { bd = d; tx = q.x; tz = q.z; } } }
  placeMark(mk, tx, world.task.type === 'shroom' ? 2.2 : 3.4, tz);
}

/* ================= 地图遗物 ================= */
const rBeam = new THREE.Mesh(beam.geometry, new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color(0xffc93c) }, uTime }, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: beamMat.vertexShader, fragmentShader: beamMat.fragmentShader }));
rBeam.visible = false; scene.add(rBeam);
// 所有传送门共用一个计时器，每波由一扇门放出一队。
const PORTALS = rosterMatchMode || pickupPreview ? [] : portalSites.map(([x,z]) => ({x, z, flash: 0}));
for (const portal of PORTALS) {
  Object.assign(portal, buildInkPortal(true));
  portal.mesh.position.set(portal.x, 0, portal.z);
  portal.rim.position.copy(portal.mesh.position);
  scene.add(portal.mesh, portal.rim);
}
let portalI = 0;
function spawnPortalWave(spawn) {
  const p = PORTALS[portalI++ % PORTALS.length];
  const pool = SPAWN_TABLE.filter((t) => match.elapsed >= t[1] && !isProjectileEnemy(t[0]) && !['bomber', 'mole', 'snail'].includes(t[0])), n = Math.min(12, 4 + Math.floor(match.elapsed / 50));
  for (let k = 0; k < n; k++) {
    const a = rnd(0, TAU), r = rnd(0.2, 1.9), type = pool[(Math.random() * pool.length) | 0][0];
    queuedEnemySpawns.push(() => {
      const enemy = spawn(type, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r);
      if (enemy) pushOutWalls(enemy, enemy.r);
      return enemy;
    });
  }
  p.flash = 1; ringFx(p.x, p.z, 3.4, 0xc89aff, 0.6); spark(p.x, 0.6, p.z, 0xc89aff, 30, 7, 0.4, 0.7); dust(p.x, p.z, 16, 5);
}
function drawPortals(dt) {
  for (const p of PORTALS) {
    p.mesh.visible = p.rim.visible = match.phase !== 'title';
    p.flash = Math.max(0, p.flash - dt * 1.2);
    const spin = dt * (0.7 + p.flash * 5);
    if (p.mesh.userData.inkPhase) p.mesh.userData.inkPhase.value += spin;
    else p.mesh.rotation.y += spin;
    p.mesh.scale.setScalar(1 + Math.sin(match.realTime * 2.2 + p.x) * 0.035 + p.flash * 0.10);
    p.mesh.material.color.setScalar(1 + p.flash);
  }
}
function spawnAltar() {
  let x = 0,
    z = 0;
  for (let k = 0; k < 40; k++) {
    const a = rnd(0, TAU),
      r = rnd(14, 22);
    x = clamp(player.x + Math.cos(a) * r, -HX + 4, HX - 4);
    z = clamp(player.z + Math.sin(a) * r, -HZ + 4, HZ - 4);
    if (Math.hypot(x - player.x, z - player.z) > 11 && !inWall(x, z, 2.8)) break;
  }
  if (Math.hypot(x - player.x, z - player.z) <= 11 || inWall(x, z, 2.8)) {
    const safe = encounterSites.filter((p) => Math.hypot(p.x - player.x, p.z - player.z) > 11);
    ({ x, z } = safe[Math.floor(Math.random() * safe.length)]);
  }
  world.altars.push({ id: ++world.sequence, x, z, age: 0 });
  altarPin();
}
function altarPin() {
  banner('遗物出现', '跟着金色标记去找，三选一');
  $('rmark').innerHTML = `<div class="pin frame">${ico('#ffab2e', 'charm')}<span>遗物</span></div><i class="arr" hidden></i>`;
}
function drawAltarMark() {
  const mk = $('rmark'), a = world.altars[0]; rBeam.visible = !!a && match.phase !== 'title';
  if (!rBeam.visible) { mk.hidden = true; return; }
  rBeam.position.set(a.x, 4.5, a.z); rBeam.scale.set(1.2, 9, 1.2);
  v3.set(a.x, 3.6, a.z).project(camera);
  const m = placeMark(mk, a.x, 3.6, a.z), txt = m.off ? `遗物 · ${Math.round(Math.hypot(a.x - player.x, a.z - player.z))}米` : '遗物', sp = mk.querySelector('.pin > span:last-child');
  if (sp && sp.textContent !== txt) sp.textContent = txt;
}

export {
  taskBodies, altarPin, endTask, TASKS, plateGrid, taskHud, PLATE_C, cleanDirt, shuffle,
  spawnPortalWave, startTask, spawnAltar, updateTask, sockRing, outerSockMaterial,
  sockAuraMeshes, drawTask, drawAltarMark, drawPortals, PORTALS,
};
