import * as THREE from './vendor/three.module.js';
import { staticMatchPreview, rosterMatchMode } from './game-mode.js';
import { $ } from './game-ui.js';
import { createMonsterArt } from './monster-art.js?v=painted-motion';
import { EffectComposer } from './vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from './vendor/addons/postprocessing/ShaderPass.js';
import { OutputPass } from './vendor/addons/postprocessing/OutputPass.js';
import { TAU, rnd, clamp, HP_ } from './game-math.js';
import {
  campusStudentScale, createCampus, insideCampusObstacle, resolveCampusObstacles,
  campusStudentDrawScale,
} from './campus.js?v=calm-paint';
import { makeRosterGround } from './roster-match-art.js';
import { createActorRigs, toonOf, smoothOf, outlineRigMat } from './actor-rigs.js';
import { createCampusItems, ITEM } from './campus-items.js?v=active-batches';
import { HX, HZ, TX, TZ } from './match-state.js';
import { hallNorth, hallSouth } from './campus-map-plan.js?v=match-camera';
import { buildTitleRoom, buildTitlePodium } from './title-room.js';
import { orientedM, worldM } from './render-transform.js';
import { createCombatEffects } from './combat-effects.js';
import { finishInstances } from './render-batches.js';

/* ================= 渲染器、灯光、后期 ================= */
// The scene is multisampled in the composer. The canvas only receives its full-screen output.
const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', preserveDrawingBuffer: staticMatchPreview });
// 高清屏按 1.5 倍渲染：像素比 2 倍少 44%，界面文字是 HTML，不受影响。
const MAX_PIXEL_RATIO = 1.5;
renderer.setPixelRatio(rosterMatchMode ? 1 : Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
$('stage').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const monsterArt = createMonsterArt(scene);
scene.background = new THREE.Color(0xeadcc2);
scene.fog = new THREE.Fog(0xeadcc2, 50, 110);
const titleCamera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
const fieldCamera = new THREE.OrthographicCamera(-16, 16, 10, -10, 0.1, 180);
let camera = titleCamera;
scene.add(new THREE.HemisphereLight(0xfff6ea, 0xcfc2ea, 1.4));
const moon = new THREE.DirectionalLight(0xfff0d8, 1.7); moon.position.set(-12, 16, -4); scene.add(moon);
const torch = new THREE.PointLight(0xffd8a0, 8, 10, 1.6); scene.add(torch);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: rosterMatchMode ? 0 : 4 }));
const scenePass = new RenderPass(scene, camera);
composer.addPass(scenePass);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.4, 0.95);
composer.addPass(bloom);
const uTime = { value: 0 };
const roomTint = new THREE.Vector3(1, 1, 1), ROOM_TINT = [[1, 1, 1], [1.02, 1.0, 0.97], [0.96, 1.0, 1.045], [1.03, 0.985, 1.02], [1.0, 1.015, 0.96]].map((v) => new THREE.Vector3(...v));
const SCREEN_RIPS = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -1, 0));
const finalPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uRip: { value: SCREEN_RIPS }, uChroma: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uHurt: { value: 0 }, uTime, uTint: { value: roomTint } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `
  uniform sampler2D tDiffuse; uniform vec3 uTint; uniform vec4 uRip[6]; uniform float uChroma; uniform vec2 uRes; uniform float uHurt; uniform float uTime; varying vec2 vUv;
  void main(){
    vec2 uv=vUv; float asp=uRes.x/uRes.y;
    for(int i=0;i<6;i++){ vec4 r=uRip[i]; if(r.z<0.0||r.z>0.6) continue;
      vec2 d=uv-r.xy; d.x*=asp; float L=length(d); float front=r.z*0.6;
      float w=exp(-((L-front)*20.0)*((L-front)*20.0))*(1.0-r.z/0.6)*r.w; vec2 dir=normalize(d+1e-5); dir.x/=asp; uv-=dir*w*0.03; }
    vec2 c=uv-0.5; float ch=uChroma*0.005;
    vec3 col; col.r=texture2D(tDiffuse,uv+c*ch).r; col.g=texture2D(tDiffuse,uv).g; col.b=texture2D(tDiffuse,uv-c*ch).b;

    // 调色：暗部偏青绿，亮部偏暖金，整体压饱和
    float L=dot(col,vec3(0.3,0.59,0.11));
    col=mix(vec3(L),col,1.16);
    col=mix(col*vec3(0.92,0.9,1.04),col*vec3(1.04,1.0,0.94),smoothstep(0.15,0.7,L));
    col*=uTint;
    float vig=smoothstep(1.1,0.28,length(c*vec2(asp*0.7,1.0)));
    col*=mix(0.9,1.0,vig);
    col=mix(col,vec3(0.7,0.05,0.05),uHurt*(1.0-vig)*0.7);
    gl_FragColor=vec4(col,1.0);
  }`,
});
composer.addPass(finalPass);
composer.addPass(new OutputPass());
// 场景和泛光都画在 renderTarget2；renderTarget1 只接全屏后期，不需要抗锯齿缓存。
composer.renderTarget1.samples = 0;

/* ================= 放学后的教室 ================= */
const MK = document.createElement('canvas'); MK.width = MK.height = 1024; const mctx = MK.getContext('2d');
const markTex = new THREE.CanvasTexture(MK);
let marksDirty = false, marksClock = 0, fadeClock = 0;
const MS = 1024 / 96; const mk = (x, z) => [(x + 48) * MS, (z + 48) * MS];
function blot(x, z, r, color, n = 1, spread = 0) { const [cx, cz] = mk(x, z); mctx.fillStyle = color; for (let i = 0; i < n; i++) { const a = Math.random() * TAU, d = Math.random() * spread * MS; mctx.beginPath(); mctx.ellipse(cx + Math.cos(a) * d, cz + Math.sin(a) * d, r * MS * rnd(0.6, 1.1), r * MS * rnd(0.6, 1.1), rnd(0, 3), 0, TAU); mctx.fill(); } marksDirty = true; }
function ringMark(x, z, r, color, w = 4) { const [cx, cz] = mk(x, z); mctx.strokeStyle = color; mctx.lineWidth = w; mctx.beginPath(); mctx.arc(cx, cz, r * MS, 0, TAU); mctx.stroke(); marksDirty = true; }
function footprint(x, z, yaw, side) { const ox = Math.cos(yaw) * 0.16 * campusStudentScale * side, oz = -Math.sin(yaw) * 0.16 * campusStudentScale * side; const [cx, cz] = mk(x + ox, z + oz); mctx.save(); mctx.translate(cx, cz); mctx.rotate(-yaw); mctx.fillStyle = 'rgba(70,44,24,.14)'; mctx.beginPath(); mctx.ellipse(0, 0, 2.6, 4.2, 0, 0, TAU); mctx.fill(); mctx.restore(); marksDirty = true; }
const RIPS = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -100, 0));
const campus = rosterMatchMode ? makeRosterGround(markTex) : createCampus(markTex, uTime, RIPS, renderer);
const { RIGS, heroRig, heroOutline, drawHeroOutline, beginFrame: beginRigFrame } =
  createActorRigs(scene, campus, rosterMatchMode);
scene.add(campus.group);
const itemArt = createCampusItems(scene);
const GEM_CELLS = [ITEM.green, ITEM.blue, ITEM.gold];
const WALLS = campus.walls;
const inWall = (x, z, clearance = 0) => insideCampusObstacle(WALLS, x, z, clearance);
const pushOutWalls = (body, radius) => resolveCampusObstacles(WALLS, body, radius);

function solid(geo, color, pos, scale, rot = [0, 0, 0], outline = true) {
  const g = new THREE.Group(); g.add(new THREE.Mesh(geo, toonOf(color)));
  if (outline) g.add(new THREE.Mesh(smoothOf(geo), outlineRigMat));
  g.position.set(...pos); g.scale.set(...scale); g.rotation.set(rot[0], rot[1], rot[2], 'YXZ'); scene.add(g); return g;
}
// 寻路：按追击目标缓存距离图，隔墙时顺着格子走门
const FW = 2 * HX, FH = 2 * HZ, fBlock = new Uint8Array(FW * FH), fQ = new Int32Array(FW * FH), FD = [0, 0];
const flowFields = new WeakMap();
for (let j = 0; j < FH; j++) {
  for (let i = 0; i < FW; i++) {
    fBlock[j * FW + i] = Number(inWall(i - HX + 0.5, j - HZ + 0.5, 0.4));
  }
}
function lineBlocked(x0, z0, x1, z1) {
  const steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) * 2);
  for (let k = 1; k < steps; k++) {
    const i = Math.floor(x0 + ((x1 - x0) * k) / steps + HX);
    const j = Math.floor(z0 + ((z1 - z0) * k) / steps + HZ);
    if (i >= 0 && i < FW && j >= 0 && j < FH && fBlock[j * FW + i]) return true;
  }
  return false;
}
function buildFlow(fDist, ci, cj) {
  fDist.fill(-1); let h = 0, t = 0; fQ[t++] = cj * FW + ci; fDist[cj * FW + ci] = 0;
  while (h < t) { const c = fQ[h++], i = c % FW, j = (c / FW) | 0, d = fDist[c] + 1;
    if (i > 0 && fDist[c - 1] < 0 && !fBlock[c - 1]) { fDist[c - 1] = d; fQ[t++] = c - 1; } if (i < FW - 1 && fDist[c + 1] < 0 && !fBlock[c + 1]) { fDist[c + 1] = d; fQ[t++] = c + 1; }
    if (j > 0 && fDist[c - FW] < 0 && !fBlock[c - FW]) { fDist[c - FW] = d; fQ[t++] = c - FW; } if (j < FH - 1 && fDist[c + FW] < 0 && !fBlock[c + FW]) { fDist[c + FW] = d; fQ[t++] = c + FW; } }
}
const regionOf = (x, z) => (z > hallNorth && z < hallSouth ? 0 : (z < 0 ? 1 : 3) + (x < 0 ? 0 : 1));
function flowDir(e, target) {
  const ci = clamp(Math.floor(target.x + HX), 0, FW - 1), cj = clamp(Math.floor(target.z + HZ), 0, FH - 1);
  let field = flowFields.get(target);
  if (!field) {
    field = { ci: -1, cj: -1, dist: new Int16Array(FW * FH) };
    flowFields.set(target, field);
  }
  if (field.ci !== ci || field.cj !== cj) {
    buildFlow(field.dist, ci, cj);
    field.ci = ci;
    field.cj = cj;
  }
  const fDist = field.dist;
  const i = clamp(Math.floor(e.x + HX), 0, FW - 1), j = clamp(Math.floor(e.z + HZ), 0, FH - 1); let best = fDist[j * FW + i], bi = 0, bj = 0; if (best < 0) best = 30000;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= FW || b >= FH) continue; const d = fDist[b * FW + a]; if (d < 0 || d >= best) continue; if (di && dj && (fBlock[j * FW + a] || fBlock[b * FW + i])) continue; best = d; bi = di; bj = dj; }
  if (!bi && !bj) return false;
  const dx = i + bi - HX + 0.5 - e.x, dz = j + bj - HZ + 0.5 - e.z, L = Math.hypot(dx, dz) || 1; FD[0] = dx / L; FD[1] = dz / L; return true;
}
const titleRoom = rosterMatchMode ? new THREE.Group() : buildTitleRoom();
titleRoom.position.set(TX,0,TZ);
scene.add(titleRoom);
const shCanvas = document.createElement('canvas'); shCanvas.width = shCanvas.height = 64;
{ const c = shCanvas.getContext('2d'); const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.6, 'rgba(0,0,0,.65)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
const shadowMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCanvas), color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }), 1400);
shadowMesh.frustumCulled = false; shadowMesh.count = 0; scene.add(shadowMesh);
const podium = buildTitlePodium(); podium.position.set(TX, 0, TZ - 1); podium.visible = false; scene.add(podium);
let shN = 0; const SH_ROT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-HP_, 0, 0));
function shadow(x, z, r) { if (shN >= 1400) return; shadowMesh.setMatrixAt(shN++, orientedM(x, 0.02, z, SH_ROT, r * 2.2, r * 2.2, 1)); }

const effects = createCombatEffects(scene);
const {
  PART, GLOW, emit, burst, spark, dust, zap, slashes, slashFx, rings, ringFx, tele, fuseDiscs,
  hitFx, statusFx, crackle, streak, hitStar, drawFx, stepEffects,
} = effects;

function drawCampusStudent(rig, pose, x, y, z, yaw) {
  const scale = campusStudentDrawScale(x, z);
  rig.push(pose, worldM(x, y, z, yaw, scale));
  shadow(x, z, 0.3 * scale);
}

function beginSceneFrame(title) {
  camera = scenePass.camera = title ? titleCamera : fieldCamera;
  shN = 0;
}

function finishShadows() {
  finishInstances(shadowMesh, shN);
}

function clearMarks() {
  mctx.clearRect(0, 0, 1024, 1024);
  marksDirty = true;
}

function updateMarks(dt) {
  fadeClock += dt; if (fadeClock > 0.4) { fadeClock = 0; mctx.globalCompositeOperation = 'destination-out'; mctx.fillStyle = 'rgba(0,0,0,.025)'; mctx.fillRect(0, 0, 1024, 1024); mctx.globalCompositeOperation = 'source-over'; marksDirty = true; }
  marksClock += dt; if (marksDirty && marksClock > 0.1) { markTex.needsUpdate = true; marksDirty = false; marksClock = 0; }
}

export {
  scene, RIPS, camera, SCREEN_RIPS, streak, emit, GLOW, spark, uTime, inWall, burst, ringFx,
  pushOutWalls, dust, zap, blot, tele, drawCampusStudent, heroRig, hitStar, crackle,
  ringMark, slashFx, renderer, effects, clearMarks, composer, titleCamera, finalPass, PART,
  slashes, rings, hitFx, lineBlocked, footprint, regionOf, flowDir, FD, monsterArt, itemArt,
  campus, titleRoom, beginSceneFrame, beginRigFrame, shadow, RIGS, podium, fuseDiscs,
  statusFx, GEM_CELLS, heroOutline, drawHeroOutline, drawFx, finishShadows, roomTint,
  ROOM_TINT, stepEffects, updateMarks, torch, WALLS,
};
