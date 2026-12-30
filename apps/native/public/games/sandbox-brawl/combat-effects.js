import * as THREE from './vendor/three.module.js';
import { TAU, rnd, HP_, clamp, PI } from './game-math.js';
import { uploadAttributeRange, finishInstances } from './render-batches.js';
import { worldM, orientedM } from './render-transform.js';
import { makeCombatElementArt } from './combat-element-art.js';
import { burning } from './game-rules.js';
import { WHITE } from './actor-rigs.js';

function createCombatEffects(scene) {
  const tC2 = new THREE.Color();
  /* ================= 粒子（普通 + 发光） ================= */
  // 特效统一用预乘混合：既能盖住亮色地板，又保留发光感（纯叠加在亮地板上几乎看不见）
  const FX_BLEND = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  function makeParticles(N, additive) {
    const geo = new THREE.BufferGeometry();
    const P = { N, head: 0, first: N, end: 0, pos: new Float32Array(N * 3), col: new Float32Array(N * 3), size: new Float32Array(N), a: new Float32Array(N), vel: new Float32Array(N * 3), life: new Float32Array(N), max: new Float32Array(N), grav: new Float32Array(N), geo };
    geo.setAttribute('position', new THREE.BufferAttribute(P.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(P.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(P.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(P.a, 1).setUsage(THREE.DynamicDrawUsage));
    P.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 300 } },
      vertexShader: `attribute float aSize; attribute vec3 aColor; attribute float aAlpha; uniform float uScale; varying vec3 vC; varying float vA; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=aSize*uScale/-mv.z; gl_Position=projectionMatrix*mv; vC=aColor; vA=aAlpha; }`,
      fragmentShader: additive
        ? `varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.0,d); float al=a*a*min(1.0,vA*1.6); vec3 c=mix(vC,vec3(1.0),smoothstep(0.45,0.95,a)*0.7); gl_FragColor=vec4(c*al*1.9,al*0.92); }`
        : `varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(vC,smoothstep(0.5,0.38,d)*vA); }`,
      transparent: true, depthWrite: false, ...(additive ? FX_BLEND : { blending: THREE.NormalBlending }),
    });
    const pts = new THREE.Points(geo, P.mat); pts.frustumCulled = false; scene.add(pts); P.pts = pts;
    return P;
  }
  const PART = makeParticles(2400, false), GLOW = makeParticles(2600, true);
  function emit(S, x, y, z, color, n, spd, size, life, grav, mul = 1, up = 1) {
    tC2.set(color).multiplyScalar(mul);
    for (let k = 0; k < n; k++) {
      const i = S.head; S.head = (S.head + 1) % S.N;
      S.first = Math.min(S.first, i);
      S.end = Math.max(S.end, i + 1);
      const a = Math.random() * TAU, s = spd * rnd(0.3, 1);
      S.pos[i * 3] = x; S.pos[i * 3 + 1] = y; S.pos[i * 3 + 2] = z;
      S.vel[i * 3] = Math.cos(a) * s; S.vel[i * 3 + 1] = (rnd(0.2, 1) * s * 0.9 + 1.5) * up; S.vel[i * 3 + 2] = Math.sin(a) * s;
      S.col[i * 3] = tC2.r; S.col[i * 3 + 1] = tC2.g; S.col[i * 3 + 2] = tC2.b; S.size[i] = size * rnd(0.5, 1.3); S.life[i] = S.max[i] = life * rnd(0.6, 1.2); S.grav[i] = grav;
    }
  }
  const burst = (x, y, z, c, n, spd = 5, size = 0.3, life = 0.6, grav = 9) => emit(PART, x, y, z, c, n, spd, size, life, grav);
  const spark = (x, y, z, c, n, spd = 5, size = 0.35, life = 0.5, grav = 4, up = 1) => emit(GLOW, x, y, z, c, n, spd, size, life, grav, 1, up);
  const dust = (x, z, n = 10, s = 3) => burst(x, 0.2, z, 0x8a6a48, n, s, 0.45, 0.6, 3);
  function stepParticles(S, dt) {
    let first = S.N, end = 0;
    for (let i = S.first; i < S.end; i++) {
      if (S.life[i] <= 0) { S.a[i] = 0; continue; }
      S.life[i] -= dt; const k = i * 3; S.vel[k + 1] -= S.grav[i] * dt;
      S.pos[k] += S.vel[k] * dt; S.pos[k + 1] += S.vel[k + 1] * dt; S.pos[k + 2] += S.vel[k + 2] * dt;
      if (S.pos[k + 1] < 0.05) { S.pos[k + 1] = 0.05; S.vel[k + 1] *= -0.35; S.vel[k] *= 0.6; S.vel[k + 2] *= 0.6; }
      S.a[i] = Math.max(0, S.life[i] / S.max[i]);
      if (S.life[i] > 0) {
        first = Math.min(first, i);
        end = i + 1;
      }
    }
    S.first = first;
    S.end = end;
    S.pts.visible = end > first;
    if (!S.pts.visible) return;
    const count = end - first;
    S.geo.setDrawRange(first, count);
    for (const attribute of Object.values(S.geo.attributes)) uploadAttributeRange(attribute, first, count);
  }

  /* 闪电/光束 */
  const LMAX = 9000;
  const lGeo = new THREE.BufferGeometry(); const lPos = new Float32Array(LMAX * 3), lCol = new Float32Array(LMAX * 3);
  lGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3).setUsage(THREE.DynamicDrawUsage)); lGeo.setAttribute('color', new THREE.BufferAttribute(lCol, 3).setUsage(THREE.DynamicDrawUsage));
  const lines = new THREE.LineSegments(lGeo, new THREE.LineBasicMaterial({ vertexColors: true, toneMapped: false })); lines.frustumCulled = false; scene.add(lines);
  let bolts = [];
  function zap(path, color, life = 0.2, jit = 0.35, w = 1) { bolts.push({ path, life, max: life, color: new THREE.Color(color).multiplyScalar(3), jit, w });
    if (w > 1) for (let k = 0; k < path.length - 1; k++) { const a = path[k], b = path[k + 1]; for (let q = 0; q < 4; q++) { const t = Math.random(); spark(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, color, 1, 2.5, 0.3, 0.3); } } }

  /* 360 度挥砍：一圈扫过去的刀光 */
  const slashMat = () => new THREE.ShaderMaterial({
    uniforms: { uProg: { value: 0 }, uFade: { value: 0 }, uStart: { value: 0 }, uArc: { value: 1 }, uColor: { value: new THREE.Color(1.6, 1.25, 0.7) } },
    vertexShader: `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uProg; uniform float uFade; uniform float uStart; uniform float uArc; uniform vec3 uColor; varying vec3 vP;
    void main(){ float a=fract(atan(vP.y,vP.x)/6.28318+0.5-uStart)/uArc; if(a>1.0) discard; float r=length(vP.xy); float d=uProg-a; if(d<0.0){ if(uArc<0.999) discard; d+=1.0; }
      float trail=smoothstep(0.6,0.0,d); float band=smoothstep(0.35,0.8,r)*smoothstep(1.0,0.93,r); float edge=smoothstep(0.9,0.97,r)*smoothstep(1.0,0.97,r);
      float tick=step(0.55,fract(a*40.0))*smoothstep(0.8,0.84,r)*smoothstep(0.95,0.9,r); float lead=smoothstep(0.07,0.0,d)*smoothstep(0.25,0.5,r)*smoothstep(1.0,0.96,r);
      float al=(band*0.5+edge*1.3+tick*0.55)*trail*uFade+lead*uFade*1.4; al=min(al,1.0); gl_FragColor=vec4(mix(uColor,vec3(2.2,2.1,1.8),max(lead,edge*0.6))*(1.0+edge*1.2)*al,al*0.9); }`,
    transparent: true, depthWrite: false, ...FX_BLEND, side: THREE.DoubleSide, toneMapped: false,
  });
  const slashes = [];
  for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(new THREE.RingGeometry(0.2, 1, 96, 1), slashMat()); m.rotation.x = -HP_; m.visible = false; scene.add(m); slashes.push({ m, t: 1, dur: 0.22 }); }
  function slashFx(x, z, rad, color, dur = 0.2, start = Math.random(), arc = 1) {
    const s = slashes.find((q) => q.t >= 1.6) || slashes[0];
    s.t = 0; s.dur = dur; s.m.position.set(x, 0.55, z); s.m.scale.setScalar(rad); s.m.rotation.z = 0; s.m.material.uniforms.uStart.value = start; s.m.material.uniforms.uArc.value = arc; s.m.material.uniforms.uColor.value.set(color).multiplyScalar(1.6); s.m.visible = true;
  }
  /* 圆环冲击 */
  const rings = [];
  for (let k = 0; k < 12; k++) { const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); m.rotation.x = -HP_; m.visible = false; scene.add(m); rings.push({ m, t: 1, dur: 0.3, rad: 1, op: 1 }); }
  function ringFx(x, z, rad, color, dur = 0.4, op = 0.9) { const r = rings.find((q) => q.t >= 1) || rings[0]; Object.assign(r, { t: 0, dur, rad, op }); r.m.position.set(x, 0.1, z); { const c = r.m.material.color.set(color), mx = Math.max(c.r, c.g, c.b, 0.01); c.multiplyScalar(Math.max(1.4, 0.95 / mx)); } r.m.visible = true; }
  const tele = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
  tele.rotation.x = -HP_; tele.position.y = 0.05; tele.visible = false; scene.add(tele);
  const fuseDiscs = Array.from({ length: 8 }, (_, k) => { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: k % 2 ? 0.3 : 0.13, depthWrite: false })); m.rotation.x = -HP_; m.visible = false; m.renderOrder = 2; scene.add(m); return m; });
  /* 弹道拖尾 + 命中星：所有技能共用，让「我放了什么、打中了谁」一眼能看见 */
  const fxCanvasTex = (draw) => { const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const fxMat = (map, rgb = 0) => new THREE.ShaderMaterial({ uniforms: { map: { value: map }, uRGB: { value: rgb } },
    vertexShader: `varying vec2 vUv; varying vec3 vC; void main(){ vUv=uv; vC=vec3(1.0);
    #ifdef USE_INSTANCING_COLOR
    vC=instanceColor;
    #endif
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float uRGB; varying vec2 vUv; varying vec3 vC;
    void main(){ vec4 t=texture2D(map,vUv); float k=min(1.0,max(vC.r,max(vC.g,vC.b)));
      if(uRGB>0.5){ gl_FragColor=vec4(t.rgb*vC*t.a,t.a*k); }
      else { float a=t.r; gl_FragColor=vec4(vC*a+vec3(1.0)*pow(a,3.0)*0.7*k,a*k*0.92); } }`,
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, ...FX_BLEND });
  const streakMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-HP_).translate(0, 0, -0.5), fxMat(fxCanvasTex((g) => {
    const img = g.createImageData(128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const along = y / 127, side = Math.abs(x - 63.5) / 63.5, w = 0.25 + 0.75 * along, a = Math.max(0, 1 - side / w) ** 1.6 * along ** 1.4; const i = (y * 128 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255 * a; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
  })), 600);
  streakMesh.frustumCulled = false; streakMesh.count = 0; streakMesh.renderOrder = 4; scene.add(streakMesh);
  const starMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-HP_), fxMat(fxCanvasTex((g) => {
    const img = g.createImageData(128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const dx = Math.abs(x - 63.5) / 63.5, dy = Math.abs(y - 63.5) / 63.5, r = Math.hypot(dx, dy), ray = Math.max(0, 1 - (dx * dy) * 26 - r) , core = Math.max(0, 1 - r * 2.6), a = Math.min(1, ray ** 1.5 + core * core * 1.4); const i = (y * 128 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255 * a; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
  })), 160);
  starMesh.frustumCulled = false; starMesh.count = 0; starMesh.renderOrder = 5; scene.add(starMesh);
  let streakN = 0; const fxC = new THREE.Color(), hitFx = [];
  // 光束（闪电用）：一段一片，外圈带颜色、中间发白
  const beamMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-HP_), fxMat(fxCanvasTex((g) => {
    const img = g.createImageData(128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const side = Math.abs(x - 63.5) / 63.5, end = Math.min(1, Math.min(y, 127 - y) / 10), a = Math.max(0, 1 - side) ** 2.2 * (0.6 + 0.4 * end); const i = (y * 128 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255 * a; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
  })), 1600);
  beamMesh.frustumCulled = false; beamMesh.count = 0; beamMesh.renderOrder = 6; scene.add(beamMesh);
  let beamN = 0;
  function boltSeg(x0, y0, z0, x1, y1, z1, width, color, k = 1) { if (beamN >= 1600) return; const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz); if (L < 0.01) return; beamMesh.setMatrixAt(beamN, worldM((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.atan2(dx, dz), width, 1, L * 1.08)); beamMesh.setColorAt(beamN++, fxC.copy(color).multiplyScalar(k)); }
  // 元素贴片：火苗 / 冰晶 / 酸泡 / 电弧，永远正对镜头；霜花贴在地上
  const elTex = (draw) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.lineJoin = g.lineCap = 'round'; draw(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const EL_SPR = makeCombatElementArt(elTex);
  const SPR = {}; for (const k in EL_SPR) { const flat = k === 'frost' || k === 'ooze', m = new THREE.InstancedMesh(flat ? new THREE.PlaneGeometry(1, 1).rotateX(-HP_) : new THREE.PlaneGeometry(1, 1), fxMat(EL_SPR[k], 1), k === 'fire' ? 260 : 140); m.frustumCulled = false; m.count = 0; m.renderOrder = flat ? 2 : 7; scene.add(m); SPR[k] = { m, n: 0, cap: k === 'fire' ? 260 : 140 }; }
  const sprQ = new THREE.Quaternion(), sprQ2 = new THREE.Quaternion(), sprE = new THREE.Euler(), sprC = new THREE.Color();
  function spr(camera, kind, x, y, z, sx, sy = sx, roll = 0, k = 1) { const S = SPR[kind]; if (S.n >= S.cap) return;
    if (kind === 'frost' || kind === 'ooze') S.m.setMatrixAt(S.n, worldM(x, y, z, roll, sx, 1, sy)); else { sprQ.copy(camera.quaternion); if (roll) sprQ.multiply(sprQ2.setFromEuler(sprE.set(0, 0, roll))); S.m.setMatrixAt(S.n, orientedM(x, y, z, sprQ, sx, sy, 1)); }
    S.m.setColorAt(S.n++, sprC.setScalar(k)); }
  // 怪身上的元素状态：一眼分清是在烧、被冻、被腐蚀还是被电
  function statusFx(e, y0, camera, realTime) {
    const h = e.r * 2, big = clamp(e.r * 1.5, 0.75, 2.6), sd = e.seed * 9;
    if (burning(e)) { const n = e.r > 1 ? 4 : 3; for (let k = 0; k < n; k++) { const a = sd + k * TAU / n + realTime * 1.3, fl = 0.75 + 0.25 * Math.sin(realTime * 15 + k * 2.3 + sd), top = k === 0; spr(camera, 'fire', e.x + (top ? 0 : Math.cos(a) * e.r * 0.6), y0 + (top ? h * 0.95 : h * 0.55) + 0.2 * big * fl, e.z + (top ? 0 : Math.sin(a) * e.r * 0.6), big * (top ? 0.8 : 0.55) * (1.1 - fl * 0.2), big * (top ? 1.05 : 0.7) * fl, Math.sin(realTime * 9 + k) * 0.15); } }
    if (e.frz > 0) { for (let k = 0; k < 3; k++) { const a = sd + k * 2.1, s = big * (k ? 0.95 : 1.3); spr(camera, 'ice', e.x + Math.cos(a) * e.r * (k ? 0.75 : 0.1), y0 + s * 0.42, e.z + Math.sin(a) * e.r * (k ? 0.75 : 0.1) + 0.05, s * 0.62, s, (k - 1) * 0.32, 0.92); } spr(camera, 'frost', e.x, 0.05, e.z, e.r * 3.6, e.r * 3.6, sd); }
    else if (e.chill > 0 || e.fb > 0) { spr(camera, 'frost', e.x, 0.05, e.z, e.r * 3.4, e.r * 3.4, sd, Math.min(1, Math.max(e.chill || 0, e.fb || 0) * 2)); for (let k = 0; k < (e.fb > 0 ? 3 : 2); k++) { const a = sd + k * 2.3; spr(camera, 'ice', e.x + Math.cos(a) * e.r * 0.8, y0 + big * 0.26, e.z + Math.sin(a) * e.r * 0.6 + 0.05, big * 0.34, big * 0.56, (k - 1) * 0.4); } }
    if (e.acid > 0) spr(camera, 'ooze', e.x, 0.045, e.z, e.r * 3.1 * (1 + 0.06 * Math.sin(realTime * 4 + sd)), e.r * 3.1, sd, Math.min(1, e.acid * 2));
    if (e.acid > 0) for (let k = 0; k < 4; k++) { const t = (realTime * 0.85 + k / 4 + e.seed) % 1, a = sd + k * 2.4; spr(camera, 'acid', e.x + Math.cos(a) * e.r * 0.7 + Math.sin(realTime * 5 + k) * 0.08, y0 + h * 0.25 + t * h * 0.95, e.z + Math.sin(a) * e.r * 0.5, big * (0.3 + 0.36 * t), big * (0.3 + 0.36 * t), 0, t > 0.85 ? (1 - t) / 0.15 : 1); }
    if (e.shock > 0) for (let k = 0; k < 3; k++) { const a = Math.random() * TAU; spr(camera, 'elec', e.x + Math.cos(a) * e.r * 0.5, y0 + h * rnd(0.3, 0.9), e.z + Math.sin(a) * e.r * 0.5, big * rnd(0.8, 1.3), big * rnd(0.8, 1.3), Math.random() * TAU, Math.min(1, e.shock * 5)); }
  }
  function crackle(x, y, z, r, color = 0x4aa8ff) { for (let k = 0; k < 2; k++) { const a = Math.random() * TAU, b = a + rnd(1.6, 3.4); zap([{ x: x + Math.cos(a) * r, y: y + rnd(-0.3, 0.4), z: z + Math.sin(a) * r }, { x: x + rnd(-0.2, 0.2), y: y + rnd(-0.2, 0.5), z: z + rnd(-0.2, 0.2) }, { x: x + Math.cos(b) * r, y: y + rnd(-0.3, 0.4), z: z + Math.sin(b) * r }], color, 0.14, 0.12, 1); } }
  function streak(x, y, z, yaw, len, width, color, k = 1) { if (streakN >= 600) return; streakMesh.setMatrixAt(streakN, worldM(x, y, z, yaw, width, 1, len)); streakMesh.setColorAt(streakN++, fxC.set(color).multiplyScalar(k)); }
  function hitStar(x, z, color, size = 1, y = 0.9) { if (hitFx.length < 160) hitFx.push({ x, y, z, c: color, s: size, t: 0, a: Math.random() * PI }); }
  function drawFx(dt) {
    let n = 0;
    for (const h of hitFx) { h.t += dt / 0.2; if (h.t >= 1) continue; const k = 1 - (1 - h.t) ** 3; starMesh.setMatrixAt(n, worldM(h.x, h.y, h.z, h.a + h.t * 0.6, h.s * (0.7 + 1.9 * k))); starMesh.setColorAt(n++, fxC.set(h.c).multiplyScalar(Math.min(1.5, (1 - h.t) * 2.6))); }
    for (let i = hitFx.length - 1; i >= 0; i--) if (hitFx[i].t >= 1) hitFx.splice(i, 1);
    finishInstances(starMesh, n);
    finishInstances(streakMesh, streakN);
    finishInstances(beamMesh, beamN);
    streakN = beamN = 0;
    for (const k in SPR) {
      const sprite = SPR[k];
      finishInstances(sprite.m, sprite.n);
      sprite.n = 0;
    }
  }

  function stepEffects(dt, player) {
    stepParticles(PART, dt); stepParticles(GLOW, dt);
    let li = 0;
    for (const b of bolts) {
      b.life -= dt; const a = Math.max(0, b.life / b.max);
      for (let w = 0; w < (b.w || 1); w++) for (let s = 0; s < b.path.length - 1; s++) {
        const p0 = b.path[s], p1 = b.path[s + 1], seg = b.jit ? 6 : 1, oy = w * 0.03; let px = p0.x, py = p0.y + oy, pz = p0.z;
        for (let q = 1; q <= seg && li < LMAX - 2; q++) { const t = q / seg, j = q === seg ? 0 : b.jit; const nx = p0.x + (p1.x - p0.x) * t + rnd(-j, j), ny = p0.y + oy + (p1.y - p0.y) * t + rnd(-j, j) * 0.5, nz = p0.z + (p1.z - p0.z) * t + rnd(-j, j); lPos.set([px, py, pz, nx, ny, nz], li * 3); const r = b.color.r * a, g = b.color.g * a, bb = b.color.b * a; lCol.set([r, g, bb, r, g, bb], li * 3); li += 2; if (w < 2) { const wd = (b.w > 1 ? 1 : 0.55) * (0.5 + 0.5 * a); if (w === 0) boltSeg(px, py, pz, nx, ny, nz, 0.62 * wd, b.color, 0.42 * Math.min(1, a * 2)); else boltSeg(px, py + 0.02, pz, nx, ny + 0.02, nz, 0.2 * wd, WHITE, 1.6 * Math.min(1, a * 2)); } px = nx; py = ny; pz = nz; }
      }
    }
    bolts = bolts.filter((b) => b.life > 0);
    lines.visible = li > 0;
    lGeo.setDrawRange(0, li);
    uploadAttributeRange(lGeo.attributes.position, 0, li);
    uploadAttributeRange(lGeo.attributes.color, 0, li);
    for (const r of rings) { if (r.t >= 1) { r.m.visible = false; continue; } r.t += dt / r.dur; const e = 1 - Math.pow(1 - Math.min(r.t, 1), 3); r.m.scale.setScalar(0.2 + e * r.rad); r.m.material.opacity = (1 - r.t) * r.op; }
    for (const s of slashes) { if (s.t >= 1.6) { s.m.visible = false; continue; } s.t += dt / s.dur; const u = s.m.material.uniforms; u.uProg.value = Math.min(1, s.t); u.uFade.value = s.t < 1 ? 1 : Math.max(0, 1 - (s.t - 1) / 0.6); s.m.position.set(player.x, 0.55, player.z); }
  }

  return {
    PART, GLOW, emit, burst, spark, dust, zap, slashes, slashFx, rings, ringFx, tele, fuseDiscs,
    hitFx, statusFx, crackle, streak, hitStar, drawFx, stepEffects,
    get bolts() { return bolts; },
    clearBolts() { bolts = []; },
  };
}

export { createCombatEffects };
