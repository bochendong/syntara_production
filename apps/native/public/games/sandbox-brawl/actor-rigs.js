import * as THREE from './vendor/three.module.js';
import { clamp, HP_, PI, TAU } from './game-math.js';
import { studentCardGeometry, studentTexture, useStudentCells, poseChibi } from './student-chibi.js?v=ghost-grey';
import { CLASSES } from './classmates.js';
import { softCutout, createHeroOutline } from './soft-cutout.js';
import { burning, ET } from './game-rules.js';
import { castShadowMatrix } from './campus-mesh.js';
import { finishInstances, uploadAttributeRange } from './render-batches.js';
import { skinOf, SKINS } from './game-progress.js';

/* ================= 卡通墨线材质 + 拟人骨架 ================= */
function inkToon(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 facet=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
      float lightSide=dot(facet,normalize(mat3(viewMatrix)*vec3(-.55,.84,.36)));
      outgoingLight=diffuseColor.rgb;
      if(lightSide<.02) outgoingLight=mix(outgoingLight*vec3(.57,.39,.52),vec3(.0395,.0086,.0252),.06);
      else if(lightSide<.47) outgoingLight*=vec3(.83,.70,.73);
      else if(lightSide>.83) outgoingLight=mix(outgoingLight,vec3(1.,.88,.72),.07);
      #include <opaque_fragment>`);
  };
  return mat;
}

const toonMat = inkToon(new THREE.MeshToonMaterial({ color: 0xffffff }));
const outlineMat = new THREE.MeshBasicMaterial({ color: 0x38172c, side: THREE.BackSide });
const OUTLINE_W = { value: 0.064 };
const outlineRigMat = new THREE.MeshBasicMaterial({ color: 0x38172c, side: THREE.BackSide });
outlineRigMat.onBeforeCompile = (sh) => {
  sh.uniforms.uOutW = OUTLINE_W;
  sh.vertexShader = 'uniform float uOutW;\n' + sh.vertexShader.replace('#include <project_vertex>', `
    vec4 lp = vec4(transformed, 1.0); vec3 on = normal; float ow = 1.0;
    #ifdef USE_INSTANCING
      lp = instanceMatrix * lp; mat3 im = mat3(instanceMatrix);
      vec3 id2 = vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]));
      // 缩到 0 的部件（刚出现、被藏起来）不能除以 0，否则顶点飞到无穷远，画面上就是一大块黑
      ow = clamp(sqrt(min(id2.x, min(id2.y, id2.z))) * 4.0, 0.0, 1.0);
      on = im * (on / max(id2, vec3(1e-8)));
    #endif
    mat3 mm = mat3(modelMatrix); on = mm * (on / max(vec3(dot(mm[0], mm[0]), dot(mm[1], mm[1]), dot(mm[2], mm[2])), vec3(1e-8)));
    float onL = length(on);
    vec4 wp = modelMatrix * lp; if (onL > 1e-6 && onL < 1e12) wp.xyz += on / onL * uOutW * ow;
    vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;`);
};
const toonOf = (c) => inkToon(new THREE.MeshToonMaterial({ color: c }));
const GEO = {
  sph: new THREE.SphereGeometry(0.5, 14, 10), box: roundedBox(0.09), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
  cone: new THREE.ConeGeometry(0.5, 1, 12), tor: new THREE.TorusGeometry(0.5, 0.14, 12, 36), cap: new THREE.CapsuleGeometry(0.5, 0.6, 4, 14),
  tet: new THREE.TetrahedronGeometry(0.6, 0), bowl: new THREE.CylinderGeometry(0.7, 0.4, 0.5, 28),
  arc: new THREE.TorusGeometry(0.5, 0.07, 10, 20, Math.PI), ring: new THREE.TorusGeometry(0.5, 0.05, 10, 36), dod: new THREE.DodecahedronGeometry(0.5, 0),
};
// 方块的棱和角磨圆一点，法线连续，看起来不再像纸盒
function roundedBox(r) {
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3(), h = 0.5 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.set(clamp(v.x, -h, h), clamp(v.y, -h, h), clamp(v.z, -h, h)); v.sub(c);
    if (v.lengthSq() > 1e-8) { v.normalize(); n.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r); }
  }
  return g;
}
// 描边用的几何体：同一位置的法线取平均，沿法线外扩时不会在棱上裂开
function smoothNormals(src) {
  const g = src.clone(), p = g.attributes.position, n = g.attributes.normal, acc = new Map(), key = (i) => `${Math.round(p.getX(i) * 1e3)},${Math.round(p.getY(i) * 1e3)},${Math.round(p.getZ(i) * 1e3)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), a = acc.get(k) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); acc.set(k, a); }
  for (let i = 0; i < p.count; i++) { const a = acc.get(key(i)), L = Math.hypot(a[0], a[1], a[2]) || 1; n.setXYZ(i, a[0] / L, a[1] / L, a[2] / L); }
  return g;
}
const OGEO = {}; for (const k in GEO) OGEO[k] = smoothNormals(GEO[k]);
// The cutout pivots at the soles (row 232 in its 256-pixel cell).
GEO.studentCard = studentCardGeometry();
const SMOOTH_CACHE = new Map(Object.keys(OGEO).map((k) => [GEO[k], OGEO[k]]));
const smoothOf = (geo) => { if (!SMOOTH_CACHE.has(geo)) SMOOTH_CACHE.set(geo, smoothNormals(geo)); return SMOOTH_CACHE.get(geo); };

const eyes = (y, z, sp = 0.16, s = 0.2, pu = 0.11, k = 'eye', pc = 0x1a1020) => [
  ['sph', 0xffffff, [-sp, y, z], [s, s * 1.15, s * 0.6], 0, k, 0], ['sph', 0xffffff, [sp, y, z], [s, s * 1.15, s * 0.6], 0, k, 0],
  ['sph', pc, [-sp, y - 0.01, z + s * 0.26], [pu, pu * 1.25, pu * 0.6], 0, k, 0], ['sph', pc, [sp, y - 0.01, z + s * 0.26], [pu, pu * 1.25, pu * 0.6], 0, k, 0],
  ['sph', 0xffffff, [-sp + pu * 0.3, y + pu * 0.34, z + s * 0.26 + pu * 0.27], [pu * 0.46, pu * 0.46, pu * 0.24], 0, k, 0], ['sph', 0xffffff, [sp + pu * 0.3, y + pu * 0.34, z + s * 0.26 + pu * 0.27], [pu * 0.46, pu * 0.46, pu * 0.24], 0, k, 0],
];
const brows = (y, z, sp, w = 0.18, ang = 0.45, k = '') => [['box', 0x1a1020, [-sp, y, z], [w, 0.05, 0.04], [0, 0, -ang], k, 0], ['box', 0x1a1020, [sp, y, z], [w, 0.05, 0.04], [0, 0, ang], k, 0]];
const legs = (c, sp = 0.14, h = 0.26, w = 0.15) => [['cap', c, [-sp, h * 0.55, 0], [w, h, w], 0, 'legL', 1], ['cap', c, [sp, h * 0.55, 0], [w, h, w], 0, 'legR', 1]];
function heroParts(look) {
  return [['studentCard', 0xffffff, [0, 0, 0], [1, 1, 1], 0, '', 0, studentTexture(look)]];
}
const RIGS_DEF = {
  sleepy: [['sph', 0xe8dcff, [0, 0.42, 0], [1, 0.85, 0.95], 0, '', 1], ['cone', 0x7c6cff, [0.1, 0.95, -0.05], [0.45, 0.55, 0.45], [0, 0, -0.45], '', 1], ['sph', 0xffffff, [0.33, 1.13, -0.05], [0.17, 0.17, 0.17], 0, '', 1],
    ['box', 0x2a1a22, [-0.17, 0.5, 0.45], [0.17, 0.035, 0.03], [0, 0, 0.12], '', 0], ['box', 0x2a1a22, [0.17, 0.5, 0.45], [0.17, 0.035, 0.03], [0, 0, -0.12], '', 0],
    ['sph', 0xff7a8a, [0, 0.31, 0.46], [0.12, 0.13, 0.05], 0, 'yawn', 0], ['sph', 0xffb3c6, [-0.3, 0.38, 0.38], [0.12, 0.06, 0.04], 0, '', 0], ['sph', 0xffb3c6, [0.3, 0.38, 0.38], [0.12, 0.06, 0.04], 0, '', 0],
    ['sph', 0xd8c8f0, [-0.22, 0.06, 0.1], [0.28, 0.14, 0.32], 0, 'legL', 1], ['sph', 0xd8c8f0, [0.22, 0.06, 0.1], [0.28, 0.14, 0.32], 0, 'legR', 1]],
  cross: [['box', 0xff4d5e, [0, 0.66, 0], [0.24, 0.95, 0.24], [0, 0, 0.75], '', 1], ['box', 0xff4d5e, [0, 0.66, 0], [0.24, 0.95, 0.24], [0, 0, -0.75], '', 1],
    ...eyes(0.72, 0.13, 0.12, 0.18, 0.1), ...brows(0.88, 0.16, 0.13, 0.17, -0.45),
    ['cyl', 0x2a1a22, [-0.12, 0.13, 0], [0.06, 0.28, 0.06], 0, 'legL', 0], ['cyl', 0x2a1a22, [0.12, 0.13, 0], [0.06, 0.28, 0.06], 0, 'legR', 0],
    ['sph', 0x2a1a22, [-0.12, 0.02, 0.05], [0.15, 0.08, 0.22], 0, 'legL', 0], ['sph', 0x2a1a22, [0.12, 0.02, 0.05], [0.15, 0.08, 0.22], 0, 'legR', 0]],
  bat: [['sph', 0x6a4cff, [0, 1.2, 0], [0.55, 0.55, 0.5], 0, 'hover', 1], ['cone', 0x4a32c9, [-0.42, 1.25, 0], [0.32, 0.55, 0.1], [0, 0, HP_], 'hover flap', 1], ['cone', 0x4a32c9, [0.42, 1.25, 0], [0.32, 0.55, 0.1], [0, 0, -HP_], 'hover flap', 1],
    ['tor', 0xffd84d, [0, 1.66, -0.02], [0.24, 0.24, 0.3], 0, 'hover glow', 1], ['sph', 0xffd84d, [0, 1.47, 0], [0.08, 0.08, 0.08], 0, 'hover glow', 0],
    ...eyes(1.26, 0.2, 0.1, 0.14, 0.08, 'hover eye'), ['cone', 0xffffff, [-0.06, 1.06, 0.22], [0.05, 0.09, 0.05], [PI, 0, 0], 'hover', 0], ['cone', 0xffffff, [0.06, 1.06, 0.22], [0.05, 0.09, 0.05], [PI, 0, 0], 'hover', 0]],
  clock: [['cyl', 0xffc83d, [0, 0.62, 0], [0.9, 0.32, 0.9], [HP_, 0, 0], '', 1], ['cyl', 0xfffaf0, [0, 0.62, 0.17], [0.74, 0.03, 0.74], [HP_, 0, 0], '', 0], ['box', 0x2a1a22, [0.07, 0.62, 0.19], [0.03, 0.2, 0.02], [0, 0, -0.9], 'spin', 0],
    ['sph', 0xffc83d, [-0.27, 1.06, 0], [0.3, 0.24, 0.3], 0, 'ring', 1], ['sph', 0xffc83d, [0.27, 1.06, 0], [0.3, 0.24, 0.3], 0, 'ring', 1], ['box', 0x8a5a2b, [0, 1.08, 0], [0.45, 0.05, 0.05], 0, 'ring', 0],
    ...eyes(0.7, 0.2, 0.15, 0.17, 0.1), ['box', 0x2a1a22, [0, 0.46, 0.2], [0.18, 0.035, 0.02], 0, '', 0],
    ['cyl', 0x2a1a22, [-0.18, 0.12, 0], [0.06, 0.28, 0.06], 0, 'legL', 0], ['cyl', 0x2a1a22, [0.18, 0.12, 0], [0.06, 0.28, 0.06], 0, 'legR', 0], ['sph', 0x2a1a22, [-0.18, 0.02, 0.05], [0.15, 0.08, 0.22], 0, 'legL', 0], ['sph', 0x2a1a22, [0.18, 0.02, 0.05], [0.15, 0.08, 0.22], 0, 'legR', 0]],
  ink: [['sph', 0x5b6cf0, [0, 0.36, 0], [1.15, 0.75, 1.1], 0, 'squish', 1], ['cone', 0x5b6cf0, [0, 0.84, 0], [0.3, 0.36, 0.3], 0, 'squish', 1], ['sph', 0x5b6cf0, [0.38, 0.1, 0.35], [0.28, 0.2, 0.28], 0, 'legR', 0], ['sph', 0x5b6cf0, [-0.4, 0.1, -0.2], [0.24, 0.18, 0.24], 0, 'legL', 0],
    ['sph', 0xe6eaff, [-0.26, 0.56, 0.36], [0.16, 0.1, 0.06], 0, 'squish glow', 0], ...eyes(0.46, 0.44, 0.2, 0.25, 0.14, 'eye squish'), ['tor', 0x2a2f7a, [0, 0.24, 0.52], [0.16, 0.12, 0.2], 0, 'squish', 0]],
  ghost: [['sph', 0xf7f4ea, [0, 0.95, 0], [0.95, 1.0, 0.9], 0, 'hover', 1], ['cone', 0xf7f4ea, [0, 0.38, -0.08], [0.62, 0.55, 0.62], [PI, 0, 0], 'hover', 1], ['box', 0xe3dcc6, [0.22, 1.18, 0.22], [0.3, 0.26, 0.28], [0.5, 0.6, 0.2], 'hover', 0], ['box', 0xe3dcc6, [-0.26, 0.82, 0.18], [0.28, 0.24, 0.26], [0.3, -0.5, 0.4], 'hover', 0],
    ['box', 0x8aa0c8, [0.05, 0.72, 0.44], [0.36, 0.03, 0.02], 0, 'hover', 0], ['box', 0x8aa0c8, [0.0, 0.66, 0.43], [0.28, 0.03, 0.02], 0, 'hover', 0], ...eyes(0.98, 0.42, 0.16, 0.2, 0.12, 'hover eye'),
    ['sph', 0xf7f4ea, [-0.5, 0.82, 0.05], [0.22, 0.15, 0.15], 0, 'hover armL', 1], ['sph', 0xf7f4ea, [0.5, 0.82, 0.05], [0.22, 0.15, 0.15], 0, 'hover armR', 1]],
  phone: [['box', 0x26283a, [0, 0.88, 0], [0.82, 1.42, 0.18], 0, '', 1], ['box', 0x5fd3ff, [0, 0.9, 0.095], [0.7, 1.16, 0.02], 0, 'glow', 0], ['sph', 0x0b1630, [-0.15, 1.05, 0.11], [0.14, 0.2, 0.04], 0, 'eye', 0], ['sph', 0x0b1630, [0.15, 1.05, 0.11], [0.14, 0.2, 0.04], 0, 'eye', 0],
    ['tor', 0x0b1630, [0, 0.78, 0.11], [0.2, 0.1, 0.1], 0, '', 0], ['sph', 0xff3b4f, [0.4, 1.58, 0.06], [0.26, 0.26, 0.26], 0, 'pulse glow', 1], ['cap', 0x26283a, [-0.5, 0.86, 0], [0.12, 0.22, 0.12], 0, 'armL', 1], ['cap', 0x26283a, [0.5, 0.86, 0], [0.12, 0.22, 0.12], 0, 'armR', 1], ...legs(0x26283a, 0.18, 0.2, 0.14)],
  snail: [['cap', 0x9fd38a, [0, 0.2, 0.1], [0.55, 0.75, 0.5], [HP_, 0, 0], 'squish', 1], ['sph', 0xc98a4b, [0, 0.66, -0.2], [0.98, 0.98, 0.82], 0, '', 1], ['tor', 0x8a5a2b, [0.42, 0.66, -0.2], [0.55, 0.55, 0.55], [0, HP_, 0], '', 0], ['tor', 0x8a5a2b, [0.43, 0.66, -0.2], [0.25, 0.25, 0.3], [0, HP_, 0], '', 0],
    ['sph', 0x9fd38a, [0, 0.48, 0.55], [0.44, 0.44, 0.44], 0, '', 1], ['cyl', 0x9fd38a, [-0.1, 0.78, 0.6], [0.05, 0.36, 0.05], [0.15, 0, 0.15], '', 0], ['cyl', 0x9fd38a, [0.1, 0.78, 0.6], [0.05, 0.36, 0.05], [0.15, 0, -0.15], '', 0],
    ['sph', 0xffffff, [-0.13, 0.98, 0.63], [0.17, 0.17, 0.17], 0, 'eye', 1], ['sph', 0xffffff, [0.13, 0.98, 0.63], [0.17, 0.17, 0.17], 0, 'eye', 1], ['sph', 0x1a1020, [-0.13, 0.96, 0.71], [0.08, 0.06, 0.04], 0, 'eye', 0], ['sph', 0x1a1020, [0.13, 0.96, 0.71], [0.08, 0.06, 0.04], 0, 'eye', 0], ['box', 0x3a6a2a, [0, 0.42, 0.77], [0.14, 0.03, 0.02], 0, '', 0]],
  hourglass: [['cone', 0xd6f0ff, [0, 1.55, 0], [1.0, 0.9, 1.0], [PI, 0, 0], '', 1], ['cone', 0xd6f0ff, [0, 0.75, 0], [1.0, 0.9, 1.0], 0, '', 1], ['cone', 0xf2c46d, [0, 1.47, 0], [0.72, 0.5, 0.72], [PI, 0, 0], 'sandtop glow', 0], ['cyl', 0xf2c46d, [0, 0.46, 0], [0.86, 0.26, 0.86], 0, 'glow', 0],
    ['cyl', 0x8a5a2b, [0, 2.05, 0], [1.0, 0.14, 1.0], 0, '', 1], ['cyl', 0x8a5a2b, [0, 0.27, 0], [1.0, 0.14, 1.0], 0, '', 1], ...eyes(1.6, 0.36, 0.2, 0.22, 0.12), ...brows(1.78, 0.4, 0.2, 0.22, -0.5), ['box', 0xe2453a, [0, 1.72, 0.0], [0.5, 0.18, 0.02], 0, '', 0],
    ['cap', 0x8a5a2b, [-0.78, 1.2, 0], [0.18, 0.4, 0.18], [0, 0, 0.3], 'armL', 1], ['cap', 0x8a5a2b, [0.78, 1.2, 0], [0.18, 0.4, 0.18], [0, 0, -0.3], 'armR', 1], ...legs(0x8a5a2b, 0.32, 0.22, 0.2)],
  boss: [['box', 0x8b1e3f, [0, 1.2, 0], [1.7, 2.0, 0.52], 0, '', 1], ['box', 0xfffaf0, [0, 1.2, 0.04], [1.58, 1.88, 0.46], 0, '', 0], ['box', 0x8b1e3f, [0, 2.2, 0.08], [1.7, 0.14, 0.9], [-0.25, 0, 0], 'jaw', 1],
    ['cone', 0xffffff, [-0.5, 2.0, 0.34], [0.14, 0.22, 0.14], [PI, 0, 0], 'jaw', 0], ['cone', 0xffffff, [-0.17, 2.0, 0.34], [0.14, 0.22, 0.14], [PI, 0, 0], 'jaw', 0], ['cone', 0xffffff, [0.17, 2.0, 0.34], [0.14, 0.22, 0.14], [PI, 0, 0], 'jaw', 0], ['cone', 0xffffff, [0.5, 2.0, 0.34], [0.14, 0.22, 0.14], [PI, 0, 0], 'jaw', 0],
    ...eyes(1.45, 0.27, 0.36, 0.4, 0.2, 'eye glow', 0xff2a4a), ...brows(1.76, 0.3, 0.36, 0.42, -0.4), ['box', 0xe2453a, [0, 0.9, 0.28], [0.9, 0.06, 0.02], 0, '', 0], ['box', 0x8aa0c8, [0, 0.75, 0.28], [1.1, 0.04, 0.02], 0, '', 0], ['box', 0x8aa0c8, [0, 0.62, 0.28], [1.0, 0.04, 0.02], 0, '', 0],
    ['cone', 0xffd84d, [0, 2.55, 0], [0.55, 0.4, 0.55], 0, 'jaw glow', 1], ['cap', 0x8b1e3f, [-1.05, 1.1, 0], [0.32, 0.5, 0.32], [0, 0, 0.25], 'armL', 1], ['cap', 0x8b1e3f, [1.05, 1.1, 0], [0.32, 0.5, 0.32], [0, 0, -0.25], 'armR', 1], ...legs(0x8b1e3f, 0.48, 0.3, 0.34)],
  minion: [['box', 0xffe14d, [0, 0.5, 0], [0.62, 0.62, 0.1], 0, 'tint', 1], ['box', 0xffd000, [0, 0.77, 0.02], [0.62, 0.08, 0.11], 0, 'tint', 0], ...eyes(0.55, 0.06, 0.11, 0.13, 0.08), ...brows(0.66, 0.08, 0.11, 0.11, -0.4),
    ['cyl', 0x2a1a22, [-0.12, 0.12, 0], [0.04, 0.24, 0.04], 0, 'legL', 0], ['cyl', 0x2a1a22, [0.12, 0.12, 0], [0.04, 0.24, 0.04], 0, 'legR', 0], ['cyl', 0xffc83d, [0.36, 0.5, 0.1], [0.05, 0.42, 0.05], [1.0, 0, 0], 'armR swing', 1]],
  lamp: [['cyl', 0x3a3f4a, [0, 0.06, 0], [0.8, 0.12, 0.8], 0, '', 1], ['cyl', 0x3a3f4a, [0, 0.5, 0], [0.08, 0.8, 0.08], [0, 0, 0.2], '', 0], ['cone', 0x3faa6a, [0.12, 0.98, 0.15], [0.55, 0.42, 0.55], [-0.6, 0, 0], '', 1], ['sph', 0xfff1a8, [0.12, 0.86, 0.3], [0.24, 0.24, 0.24], 0, 'glow', 0], ...eyes(1.02, 0.36, 0.1, 0.11, 0.07)],
  pencilP: [['cyl', 0xffc83d, [0, 0, 0], [0.12, 0.7, 0.12], [HP_, 0, 0], '', 1], ['cone', 0xf5d7a1, [0, 0, 0.45], [0.12, 0.2, 0.12], [HP_, 0, 0], '', 0], ['cone', 0x2a1a22, [0, 0, 0.53], [0.05, 0.06, 0.05], [HP_, 0, 0], '', 0], ['cyl', 0xff9aa8, [0, 0, -0.39], [0.12, 0.1, 0.12], [HP_, 0, 0], '', 0]],
  planeP: [['tet', 0xffffff, [0, 0, 0], [0.5, 0.2, 1.0], [0, PI / 4, 0], '', 1]],
  staple: [['box', 0xdfe6ef, [0, 0, 0], [0.22, 0.06, 0.06], 0, 'glow', 0], ['box', 0xdfe6ef, [-0.1, 0, -0.07], [0.04, 0.06, 0.16], 0, 'glow', 0], ['box', 0xdfe6ef, [0.1, 0, -0.07], [0.04, 0.06, 0.16], 0, 'glow', 0]],
  eraser: [['box', 0xff8fb1, [0, 0, 0], [0.3, 0.16, 0.2], 0, 'tint', 1]],
  ruler: [['box', 0xffd84d, [0, 0, 0], [1.6, 0.06, 0.32], 0, '', 1], ['box', 0xfff3b8, [0, 0.035, -0.08], [1.52, 0.01, 0.1], 0, '', 0], ...Array.from({ length: 11 }, (_, k) => ['box', 0x3a2416, [-0.7 + k * 0.14, 0.036, 0.1], [0.018, 0.01, k % 5 === 0 ? 0.12 : 0.07], 0, '', 0]), ['cyl', 0x3a2416, [0.7, 0.036, -0.08], [0.07, 0.01, 0.07], 0, '', 0]],
  paper: [['sph', 0xf7f4ea, [0, 0, 0], [0.42, 0.38, 0.4], 0, '', 1], ['box', 0xe3dcc6, [0.08, 0.08, 0], [0.2, 0.2, 0.2], [0.5, 0.5, 0], '', 0]],
  bomber: [['cone', 0xffe4d8, [0, 0.98, 0], [0.82, 0.6, 0.82], [PI, 0, 0], '', 1], ['cone', 0xffe4d8, [0, 0.44, 0], [0.82, 0.6, 0.82], 0, '', 1], ['cone', 0xff5a2a, [0, 0.92, 0], [0.56, 0.34, 0.56], [PI, 0, 0], 'glow', 0], ['cyl', 0xff5a2a, [0, 0.26, 0], [0.68, 0.18, 0.68], 0, 'glow', 0],
    ['cyl', 0x8a5a3a, [0, 1.32, 0], [0.75, 0.1, 0.75], 0, '', 1], ['cyl', 0x8a5a3a, [0, 0.12, 0], [0.75, 0.1, 0.75], 0, '', 1], ['cyl', 0x2a1a1a, [0.08, 1.52, 0], [0.06, 0.38, 0.06], [0, 0, -0.35], '', 0], ['sph', 0xffd84d, [0.16, 1.72, 0], [0.18, 0.18, 0.18], 0, 'glow pulse', 0],
    ...eyes(1.0, 0.33, 0.14, 0.17, 0.1), ...brows(1.16, 0.36, 0.15, 0.17, -0.6), ['box', 0x2a1a22, [0, 0.8, 0.3], [0.16, 0.035, 0.02], 0, '', 0], ...legs(0x3a2a2a, 0.22, 0.14, 0.14)],
  slipperP: [['box', 0xff7a5a, [0, 0, 0], [0.46, 0.09, 0.95], 0, '', 1], ['box', 0xffffff, [0, 0.07, 0.08], [0.4, 0.05, 0.14], 0, '', 0], ['box', 0x3a6ad8, [0, 0.07, 0.2], [0.42, 0.06, 0.08], 0, '', 0]],
  duck: [['sph', 0xffd23f, [0, 0.36, 0], [0.78, 0.62, 0.9], 0, '', 1], ['sph', 0xffd23f, [0, 0.84, 0.2], [0.52, 0.5, 0.5], 0, '', 1], ['cone', 0xff8a2a, [0, 0.8, 0.52], [0.2, 0.26, 0.12], [HP_, 0, 0], '', 1],
    ['sph', 0x2a1a22, [-0.13, 0.92, 0.4], [0.09, 0.12, 0.06], 0, 'eye', 0], ['sph', 0x2a1a22, [0.13, 0.92, 0.4], [0.09, 0.12, 0.06], 0, 'eye', 0], ['sph', 0xff9ab0, [-0.2, 0.8, 0.38], [0.1, 0.05, 0.04], 0, '', 0], ['sph', 0xff9ab0, [0.2, 0.8, 0.38], [0.1, 0.05, 0.04], 0, '', 0],
    ['sph', 0xffe98a, [0.34, 0.42, -0.05], [0.2, 0.3, 0.46], [0, 0, -0.4], 'flap', 0], ['sph', 0xffe98a, [-0.34, 0.42, -0.05], [0.2, 0.3, 0.46], [0, 0, 0.4], 'flap', 0], ['cone', 0xffd23f, [0, 0.5, -0.44], [0.26, 0.3, 0.2], [-1.1, 0, 0], '', 0]],
  bookP: [['box', 0xc84a4a, [0, 0, 0], [0.95, 0.24, 1.25], 0, '', 1], ['box', 0xfaf6ea, [0.06, 0, 0], [0.86, 0.18, 1.16], 0, '', 0], ['box', 0xffd84d, [-0.2, 0.125, 0], [0.08, 0.01, 1.05], 0, '', 0]],
};
Object.assign(RIGS_DEF, {
  chalk: [['cyl', 0xfafafa, [0, 0.78, 0], [0.52, 1.1, 0.52], 0, '', 1], ['cyl', 0xffa8c0, [0, 1.36, 0], [0.53, 0.14, 0.53], 0, '', 0], ...eyes(0.95, 0.22, 0.12, 0.17, 0.1), ...brows(1.1, 0.25, 0.12, 0.15, -0.4), ['box', 0x2a1a22, [0, 0.74, 0.26], [0.12, 0.03, 0.02], 0, '', 0],
    ['cap', 0xfafafa, [-0.34, 0.7, 0], [0.11, 0.2, 0.11], 0, 'armL', 1], ['cap', 0xfafafa, [0.34, 0.7, 0.1], [0.11, 0.2, 0.11], [0.9, 0, 0], 'armR', 1],
    ['cyl', 0x8a5a2b, [0.36, 0.8, 0.32], [0.05, 0.3, 0.05], 0, 'armR', 0], ['cyl', 0x8a5a2b, [0.29, 0.98, 0.32], [0.04, 0.2, 0.04], [0, 0, 0.6], 'armR', 0], ['cyl', 0x8a5a2b, [0.43, 0.98, 0.32], [0.04, 0.2, 0.04], [0, 0, -0.6], 'armR', 0], ...legs(0x2a1a22, 0.13, 0.22, 0.12)],
  chalkP: [['cyl', 0xfafafa, [0, 0, 0], [0.16, 0.62, 0.16], [HP_, 0, 0], '', 1], ['cyl', 0xffa8c0, [0, 0, 0.3], [0.165, 0.1, 0.165], [HP_, 0, 0], 'glow', 0]],
  mole: [['sph', 0x9a8272, [0, 0.46, 0], [1.0, 0.88, 1.0], 0, '', 1], ['sph', 0xe8d8c4, [0, 0.36, 0.2], [0.7, 0.6, 0.7], 0, '', 0], ['sph', 0xff8fa3, [0, 0.5, 0.52], [0.18, 0.14, 0.14], 0, '', 0], ['box', 0xffffff, [0, 0.36, 0.5], [0.14, 0.12, 0.04], 0, '', 0],
    ...eyes(0.62, 0.42, 0.17, 0.13, 0.09), ['sph', 0xffc93c, [0, 0.82, -0.02], [0.82, 0.5, 0.82], 0, '', 1], ['box', 0xffc93c, [0, 0.78, 0.36], [0.5, 0.06, 0.24], 0, '', 0], ['sph', 0xfff1a8, [0, 0.95, 0.34], [0.16, 0.16, 0.12], 0, 'glow', 0],
    ['cone', 0xf2e6d8, [-0.5, 0.36, 0.2], [0.22, 0.34, 0.14], [1.3, 0, 0.5], 'armL', 1], ['cone', 0xf2e6d8, [0.5, 0.36, 0.2], [0.22, 0.34, 0.14], [1.3, 0, -0.5], 'armR', 1], ['sph', 0x7a6456, [-0.22, 0.06, 0.1], [0.26, 0.13, 0.3], 0, 'legL', 0], ['sph', 0x7a6456, [0.22, 0.06, 0.1], [0.26, 0.13, 0.3], 0, 'legR', 0]],
  mound: [['sph', 0xa87848, [0, 0.02, 0], [1.2, 0.6, 1.2], 0, '', 1], ['sph', 0x8a5a34, [0.3, 0.2, 0.2], [0.3, 0.24, 0.3], 0, '', 0], ['sph', 0x8a5a34, [-0.32, 0.16, -0.1], [0.26, 0.2, 0.26], 0, '', 0], ['sph', 0xc8a070, [-0.05, 0.27, 0.1], [0.3, 0.14, 0.24], 0, '', 0]],
});
// 自爆闹钟：大号红色闹钟，头顶一颗会闪的灯，凶眉毛
RIGS_DEF.bomber = RIGS_DEF.clock.map((p) => { const q = p.slice(); if (q[1] === 0xffc83d) q[1] = 0xe2453a; return q; }).concat([
  ['sph', 0xffe14d, [0, 1.3, 0], [0.2, 0.2, 0.2], 0, 'glow pulse', 1], ['cyl', 0x2a1a22, [0, 1.18, 0], [0.06, 0.16, 0.06], 0, '', 0],
  ...brows(0.88, 0.21, 0.15, 0.17, 0.55), ['cyl', 0x2a1a22, [0, 0.62, -0.02], [0.96, 0.1, 0.96], [HP_, 0, 0], '', 0],
  ['box', 0xffe14d, [0, 0.34, 0.2], [0.3, 0.1, 0.02], 0, 'glow', 0], ['cap', 0x8a2a2a, [-0.26, 0.14, 0], [0.16, 0.2, 0.16], 0, 'legL', 1], ['cap', 0x8a2a2a, [0.26, 0.14, 0], [0.16, 0.2, 0.16], 0, 'legR', 1],
]);
RIGS_DEF.bossMissile = [
  ['cyl', 0xb52d48, [0, 0, 0], [0.32, 0.92, 0.32], [HP_, 0, 0], '', 1],
  ['cone', 0xff634e, [0, 0, 0.62], [0.32, 0.4, 0.32], [HP_, 0, 0], 'glow', 1],
  ['box', 0x6c2044, [0, 0, -0.4], [0.9, 0.1, 0.34], 0, '', 1],
  ['sph', 0xffbc45, [0, 0, -0.72], [0.32, 0.3, 0.68], 0, 'glow pulse', 0],
];
const penAt = (c, rot, d) => { const v = new THREE.Vector3(0, d, 0).applyEuler(new THREE.Euler(rot[0], rot[1], rot[2])); return [c[0] + v.x, c[1] + v.y, c[2] + v.z]; };
// 四个 Boss：考卷魔王、教导主任、闹钟暴君、墨水巨怪
RIGS_DEF.boss = (() => {
  const C = 0x8b1e3f, P = 0xfff6e2, R = 0xe2453a, pr = [0.35, 0, -0.5], pc = [1.46, 1.5, 0.32];
  return [
    ['box', C, [0, 1.3, -0.08], [1.9, 2.15, 0.5], 0, '', 1], ['box', P, [0.04, 1.3, 0.1], [1.68, 1.95, 0.3], 0, '', 0], ['box', 0xe9dcc0, [0.93, 1.3, -0.04], [0.06, 2.0, 0.4], 0, '', 0],
    ...[0, 1, 2, 3, 4, 5].map((i) => ['ring', 0xd9d4e0, [-0.95, 0.5 + i * 0.32, -0.04], [0.34, 0.9, 1.2], [HP_, 0, 0], '', 0]),
    ['box', 0x3a0d1c, [0, 0.82, 0.26], [1.2, 0.5, 0.04], 0, '', 0], ['sph', 0xff6a8a, [0, 0.68, 0.27], [0.6, 0.22, 0.06], 0, '', 0],
    ...[-0.45, -0.15, 0.15, 0.45].map((x) => ['cone', 0xffffff, [x, 0.98, 0.3], [0.2, 0.2, 0.1], [PI, 0, 0], '', 0]),
    ...[-0.3, 0, 0.3].map((x) => ['cone', 0xffffff, [x, 0.64, 0.3], [0.2, 0.18, 0.1], 0, 'jaw', 0]),
    ...eyes(1.6, 0.27, 0.38, 0.46, 0.22, 'eye glow', 0xff2a4a), ...brows(1.96, 0.3, 0.38, 0.52, 0.5),
    ['tor', R, [0.6, 2.12, 0.27], [0.24, 0.32, 0.1], [0, 0, 0.2], '', 0], ['box', R, [0.56, 1.88, 0.27], [0.5, 0.05, 0.02], [0, 0, 0.12], '', 0], ['box', R, [0.56, 1.81, 0.27], [0.5, 0.05, 0.02], [0, 0, 0.12], '', 0],
    ['box', 0x8aa0c8, [-0.3, 0.44, 0.26], [0.9, 0.04, 0.02], 0, '', 0], ['box', 0x8aa0c8, [-0.4, 0.34, 0.26], [0.7, 0.04, 0.02], 0, '', 0],
    ['cyl', 0xffd84d, [0, 2.46, -0.06], [0.9, 0.16, 0.5], 0, 'glow', 1], ...[-0.32, 0, 0.32].map((x, i) => ['cone', 0xffd84d, [x, 2.68 + (i === 1 ? 0.06 : 0), -0.06], [0.24, 0.36, 0.24], 0, 'glow', 1]), ['sph', R, [0, 2.48, 0.2], [0.14, 0.14, 0.1], 0, 'glow', 0],
    ['box', P, [-0.5, 1.2, -0.42], [0.8, 1.5, 0.04], [0.15, 0, 0.12], 'flagw', 1], ['box', 0xf3e6c8, [0.5, 1.15, -0.44], [0.8, 1.5, 0.04], [0.15, 0, -0.12], 'flagw', 1],
    ['cap', C, [-1.18, 1.25, 0.1], [0.34, 0.46, 0.34], [0, 0, 0.5], 'armL', 1], ['sph', C, [-1.42, 0.95, 0.2], [0.4, 0.4, 0.4], 0, 'armL', 1],
    ['cap', C, [1.18, 1.25, 0.1], [0.34, 0.46, 0.34], [0, 0, -0.5], 'armR', 1], ['sph', C, [1.42, 0.98, 0.25], [0.4, 0.4, 0.4], 0, 'armR', 1],
    ['cyl', R, pc, [0.2, 1.7, 0.2], pr, 'armR', 1], ['cyl', 0xffffff, penAt(pc, pr, 0.6), [0.21, 0.12, 0.21], pr, 'armR', 0],
    ['cone', 0xffe9c9, penAt(pc, pr, 1.0), [0.2, 0.3, 0.2], pr, 'armR', 1], ['cone', R, penAt(pc, pr, 1.12), [0.08, 0.12, 0.08], pr, 'armR glow', 0],
    ['cyl', 0x7a4a2a, [-1.45, 0.78, 0.25], [0.2, 0.4, 0.2], 0, 'armL', 1], ['cyl', R, [-1.45, 0.52, 0.25], [0.5, 0.14, 0.5], 0, 'armL', 1],
    ...legs(C, 0.5, 0.34, 0.38),
  ];
})();
RIGS_DEF.dean = (() => {
  const S = 0x2c3a5e, SD = 0x1e2944, SK = 0xf2c9a4, G = 0x8d8f9c, R = 0xd93a3a, INK = 0x2a1a22, mc = [1.3, 1.22, 0.6];
  return [
    ['cap', S, [0, 0.82, 0], [1.25, 0.62, 1.0], 0, '', 1], ['box', 0xffffff, [0, 1.0, 0.44], [0.3, 0.5, 0.1], 0, '', 0],
    ['box', R, [0, 0.9, 0.5], [0.12, 0.5, 0.05], 0, '', 0], ['tet', R, [0, 1.2, 0.5], [0.16, 0.14, 0.08], 0, '', 0],
    ['box', SD, [-0.2, 1.05, 0.47], [0.16, 0.5, 0.06], [0, 0, -0.35], '', 0], ['box', SD, [0.2, 1.05, 0.47], [0.16, 0.5, 0.06], [0, 0, 0.35], '', 0], ['sph', 0xffd84d, [0.4, 0.86, 0.44], [0.1, 0.1, 0.06], 0, 'glow', 0],
    ['sph', SK, [0, 1.95, 0.02], [1.55, 1.4, 1.4], 0, '', 1], ['sph', SK, [-0.78, 1.9, 0], [0.26, 0.34, 0.2], 0, '', 1], ['sph', SK, [0.78, 1.9, 0], [0.26, 0.34, 0.2], 0, '', 1],
    ['sph', G, [-0.62, 2.12, -0.14], [0.5, 0.7, 1.0], 0, '', 1], ['sph', G, [0.62, 2.12, -0.14], [0.5, 0.7, 1.0], 0, '', 1], ['sph', G, [0, 2.0, -0.5], [1.3, 1.0, 0.6], 0, '', 1],
    ['box', G, [0.05, 2.64, 0.1], [0.9, 0.04, 0.05], [0, 0.3, 0.1], '', 0], ['box', G, [0, 2.65, -0.05], [0.9, 0.04, 0.05], [0, 0.25, 0.08], '', 0], ['sph', 0xffffff, [-0.25, 2.52, 0.33], [0.3, 0.1, 0.2], [0, 0, 0.4], '', 0],
    ['box', INK, [-0.36, 2.0, 0.66], [0.56, 0.4, 0.06], 0, '', 0], ['box', INK, [0.36, 2.0, 0.66], [0.56, 0.4, 0.06], 0, '', 0], ['box', INK, [0, 2.02, 0.66], [0.2, 0.06, 0.05], 0, '', 0],
    ['box', 0xdff4ff, [-0.36, 2.0, 0.69], [0.46, 0.3, 0.04], 0, 'glow', 0], ['box', 0xdff4ff, [0.36, 2.0, 0.69], [0.46, 0.3, 0.04], 0, 'glow', 0],
    ['sph', INK, [-0.32, 1.98, 0.72], [0.12, 0.14, 0.04], 0, 'eye', 0], ['sph', INK, [0.32, 1.98, 0.72], [0.12, 0.14, 0.04], 0, 'eye', 0], ...brows(2.3, 0.66, 0.36, 0.5, 0.45),
    ['sph', 0xe8a585, [0, 1.82, 0.72], [0.26, 0.22, 0.2], 0, '', 0], ['box', 0x5a5560, [-0.2, 1.66, 0.68], [0.36, 0.1, 0.08], [0, 0, 0.2], '', 0], ['box', 0x5a5560, [0.2, 1.66, 0.68], [0.36, 0.1, 0.08], [0, 0, -0.2], '', 0],
    ['sph', 0x5a1420, [0, 1.5, 0.64], [0.4, 0.26, 0.12], 0, 'yawn', 0],
    ['cap', S, [-1.0, 0.95, 0.05], [0.34, 0.4, 0.34], [0, 0, 0.5], 'armL', 1], ['sph', SK, [-1.2, 0.68, 0.12], [0.34, 0.34, 0.34], 0, 'armL', 1], ['cyl', R, [-0.98, 1.0, 0.05], [0.4, 0.2, 0.4], [0, 0, 0.5], 'armL', 0],
    ['cap', S, [1.0, 1.02, 0.2], [0.34, 0.4, 0.34], [-0.5, 0, -0.5], 'armR', 1], ['sph', SK, [1.24, 1.0, 0.4], [0.34, 0.34, 0.34], 0, 'armR', 1],
    ['cone', 0xff8a2e, mc, [0.85, 0.9, 0.85], [-HP_, 0, 0], 'armR', 1], ['tor', 0xffffff, [mc[0], mc[1], mc[2] + 0.42], [0.86, 0.86, 0.5], 0, 'armR', 1],
    ['cyl', 0x3a3340, [mc[0], mc[1], mc[2] - 0.42], [0.22, 0.2, 0.22], [HP_, 0, 0], 'armR', 1], ['sph', 0x5a1420, [mc[0], mc[1], mc[2] + 0.4], [0.66, 0.66, 0.08], 0, 'armR', 0],
    ['cyl', 0xc98a4a, [-1.32, 1.1, 0.32], [0.07, 1.5, 0.07], [0.4, 0, 0.3], 'armL', 1],
    ...legs(SD, 0.32, 0.3, 0.34), ['sph', INK, [-0.32, 0.08, 0.12], [0.42, 0.2, 0.6], 0, 'legL', 1], ['sph', INK, [0.32, 0.08, 0.12], [0.42, 0.2, 0.6], 0, 'legR', 1],
  ];
})();
RIGS_DEF.coach = (() => {
  const J = 0xd93a3a, SK = 0xe8b088, H = 0x3a2a22, W = 0xffffff, INK = 0x2a1a22, BL = 0x2c3a5e, bp = [1.72, 2.0, 0.6];
  return [
    ['cap', J, [0, 0.98, 0], [1.6, 0.66, 1.1], 0, '', 1], ['box', W, [0, 1.0, 0.52], [0.1, 0.8, 0.08], 0, '', 0], ['cyl', W, [0, 1.44, 0], [0.9, 0.14, 0.8], 0, '', 0],
    ['box', W, [-0.5, 0.64, 0.5], [0.44, 0.08, 0.06], 0, '', 0], ['box', W, [0.5, 0.64, 0.5], [0.44, 0.08, 0.06], 0, '', 0],
    ['sph', SK, [0, 2.0, 0.02], [1.4, 1.3, 1.3], 0, '', 1], ['sph', SK, [-0.7, 1.95, 0], [0.26, 0.34, 0.2], 0, '', 1], ['sph', SK, [0.7, 1.95, 0], [0.26, 0.34, 0.2], 0, '', 1],
    ['sph', H, [0, 2.2, -0.16], [1.38, 0.9, 1.2], 0, '', 1],
    ['sph', BL, [0, 2.52, -0.06], [1.44, 0.7, 1.34], 0, '', 1], ['box', BL, [0, 2.5, 0.74], [1.0, 0.08, 0.56], [-0.2, 0, 0], '', 1], ['sph', W, [0, 2.68, 0.5], [0.34, 0.24, 0.12], 0, '', 0],
    ...eyes(1.96, 0.6, 0.32, 0.36, 0.17, 'eye glow', 0xff2a4a), ['box', INK, [-0.32, 2.22, 0.68], [0.5, 0.14, 0.08], [0, 0, -0.5], '', 0], ['box', INK, [0.32, 2.22, 0.68], [0.5, 0.14, 0.08], [0, 0, 0.5], '', 0],
    ['sph', 0xf2a08a, [-0.5, 1.78, 0.58], [0.24, 0.14, 0.08], 0, '', 0], ['sph', 0xf2a08a, [0.5, 1.78, 0.58], [0.24, 0.14, 0.08], 0, '', 0],
    ['box', 0xdfe6ee, [0, 1.66, 0.7], [0.18, 0.14, 0.3], 0, '', 1], ['sph', 0xdfe6ee, [0, 1.62, 0.9], [0.34, 0.3, 0.3], 0, 'pulse', 1],
    ['ring', 0xffd23d, [0, 1.46, 0.08], [1.3, 1.3, 1.5], [HP_ + 0.3, 0, 0], '', 0],
    ['cap', J, [-1.25, 1.05, 0.1], [0.5, 0.46, 0.5], [0, 0, 0.5], 'armL', 1], ['sph', SK, [-1.52, 0.72, 0.2], [0.46, 0.46, 0.46], 0, 'armL', 1], ['cyl', W, [-1.22, 1.1, 0.1], [0.54, 0.1, 0.54], [0, 0, 0.5], 'armL', 0],
    ['cap', J, [1.25, 1.25, 0.2], [0.5, 0.46, 0.5], [-0.6, 0, -0.7], 'armR', 1], ['sph', SK, [1.55, 1.42, 0.5], [0.46, 0.46, 0.46], 0, 'armR', 1],
    ['sph', 0xff7a2e, bp, [0.95, 0.95, 0.95], 0, 'armR', 1], ['ring', INK, bp, [0.97, 0.97, 0.7], [HP_, 0, 0], 'armR', 0], ['ring', INK, bp, [0.97, 0.97, 0.7], [0, HP_, 0], 'armR', 0],
    ['cyl', 0xffd23d, [-1.56, 0.5, 0.34], [0.42, 0.1, 0.42], [HP_, 0, 0], 'armL', 1], ['cyl', W, [-1.56, 0.5, 0.4], [0.32, 0.04, 0.32], [HP_, 0, 0], 'armL', 0], ['box', INK, [-1.56, 0.56, 0.43], [0.04, 0.14, 0.02], 0, 'armL spin', 0],
    ['cyl', BL, [0, 0.5, 0], [1.3, 0.3, 0.95], 0, '', 1],
    ...legs(SK, 0.36, 0.3, 0.34), ['sph', W, [-0.36, 0.08, 0.12], [0.46, 0.22, 0.64], 0, 'legL', 1], ['sph', W, [0.36, 0.08, 0.12], [0.46, 0.22, 0.64], 0, 'legR', 1],
  ];
})();
RIGS_DEF.kraken = (() => {
  const B = 0x2b2f7a, BL = 0x5b6cf0;
  const o = [
    ['sph', B, [0, 1.2, 0], [2.3, 2.0, 2.1], 0, 'squish', 1], ['sph', BL, [-0.52, 1.82, 0.56], [0.5, 0.3, 0.3], [0, 0, 0.5], '', 0], ['sph', 0xffffff, [-0.64, 1.92, 0.62], [0.16, 0.1, 0.1], 0, '', 0],
    ...eyes(1.42, 0.9, 0.42, 0.56, 0.28, 'eye glow', 0xffd23d), ...brows(1.86, 0.94, 0.42, 0.56, 0.5),
    ['sph', 0x0e0c24, [0, 0.84, 0.9], [1.0, 0.4, 0.3], 0, '', 0], ...[-0.3, -0.1, 0.1, 0.3].map((x) => ['cone', 0xffffff, [x, 0.93, 1.03], [0.17, 0.2, 0.1], [PI, 0, 0], '', 0]),
    ['cyl', 0x9fd8ff, [0.2, 2.38, 0], [0.8, 0.56, 0.8], [0, 0, -0.2], '', 1], ['box', 0xfff6e2, [0.2, 2.36, 0.38], [0.46, 0.3, 0.06], [0, 0, -0.2], '', 0], ['box', B, [0.2, 2.36, 0.42], [0.26, 0.06, 0.02], [0, 0, -0.2], '', 0],
    ['cyl', 0x9fd8ff, [0.27, 2.72, 0], [0.4, 0.2, 0.4], [0, 0, -0.2], '', 1], ['cyl', 0xc98a4a, [0.3, 2.88, 0], [0.34, 0.2, 0.34], [0, 0, -0.2], '', 1],
    ['sph', B, [-0.5, 2.2, 0.2], [0.24, 0.34, 0.24], 0, 'hover', 0], ['sph', B, [0.95, 2.0, -0.2], [0.2, 0.3, 0.2], 0, 'hover', 0],
  ];
  for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU, sx = Math.sin(a), cz = Math.cos(a);
    for (let j = 0; j < 3; j++) { const d = 1.05 + j * 0.42; o.push(['sph', j === 2 ? BL : B, [sx * d, 0.42 - j * 0.12 + (j === 2 ? 0.16 : 0), cz * d], [0.64 - j * 0.14, 0.5 - j * 0.1, 0.64 - j * 0.14], 0, 'tent', 1]); } }
  return o;
})();
RIGS_DEF.sockP = [['cap', 0xf2f2e6, [0, 0.16, 0], [0.2, 0.42, 0.2], 0, '', 1], ['sph', 0x9ac84a, [0, -0.08, 0.14], [0.22, 0.18, 0.4], 0, '', 1], ['box', 0xe2453a, [0, 0.32, 0], [0.21, 0.06, 0.21], 0, '', 0], ['sph', 0x9ac84a, [0, 0.7, 0], [0.1, 0.16, 0.1], 0, 'hover glow', 0]];

function heroSkinParts(hero, skin) {
  const parts = heroParts({ ...CLASSES[hero].look, ...skin.over });
  if (skin.aura) parts.push(
    ['tor', skin.aura, [0, 2.02, 0], [0.64, 0.64, 0.42], [HP_, 0, 0], 'glow hover', 0],
    ['tor', skin.aura, [0, 0.05, 0], [1.8, 1.8, 0.2], [HP_, 0, 0], 'glow pulse', 0],
    ['sph', 0xffffff, [0, 2.02, 0.32], [0.1, 0.1, 0.1], 0, 'glow hover', 0],
  );
  return parts;
}

const RIG_OF = (type) => type === 'inkmini' ? 'ink' : type;

const REDC = new THREE.Color(1.5, 0.15, 0.1), ICEC = new THREE.Color(0.45, 0.85, 1.5), ACIDC = new THREE.Color(0.3, 1.0, 0.12), SHOCKC = new THREE.Color(0.9, 1.4, 2.2);
const HITC = new THREE.Color(1.7, 1.7, 1.7), WHITE = new THREE.Color(1, 1, 1), ORANGE = new THREE.Color(1.6, 0.6, 0.15), tC = new THREE.Color();

function createActorRigs(scene, campus, rosterMatchMode) {
  if (!rosterMatchMode) for (const id in CLASSES) RIGS_DEF['hero_' + id] = heroParts(CLASSES[id].look);
  const RIG_CAP = { sockP: 6, sleepy: 260, cross: 300, bat: 220, clock: 120, ink: 260, ghost: 100, phone: 90, snail: 60, hourglass: 6, boss: 1, bossMissile: 12, minion: 24, lamp: 6, pencilP: 400, planeP: 120, staple: 500, eraser: 260, ruler: 48, paper: 100, bomber: 160, slipperP: 40, duck: 12, bookP: 12, chalk: 90, chalkP: 80, mole: 60, mound: 60, };
  const tP = new THREE.Vector3(), tQ = new THREE.Quaternion(), tS = new THREE.Vector3(), tE = new THREE.Euler();
  const PM = new THREE.Matrix4(), CM = new THREE.Matrix4(), OM = new THREE.Matrix4();
  const OUT_S = new THREE.Matrix4().makeScale(1.15, 1.15, 1.15);
  let camera, realTime;

  function partMatrix(pt, e) {
    const p = pt[2], s = pt[3], r = pt[4] || [0, 0, 0], k = pt[5] || '';
    let px = p[0], py = p[1], pz = p[2], sx = s[0], sy = s[1], sz = s[2], rx = r[0], ry = r[1], rz = r[2];
    const ph = e.ph || 0, t = realTime + (e.seed || 0) * 7, st = Math.sin(ph), mv = e.moving ?? 1;
    if (k.includes('legL') || k.includes('legR')) { const g = k.includes('legL') ? 1 : -1; pz += st * 0.17 * g * mv; py += Math.max(0, Math.cos(ph) * g) * 0.08 * mv; rx -= st * 0.45 * g * mv; }
    else py += Math.abs(st) * 0.06 * mv;
    if (k.includes('armL') || k.includes('armR')) { const g = k.includes('armL') ? -1 : 1; pz += st * 0.13 * g * mv; py += Math.abs(st) * 0.03 * mv; }
    if (k.includes('swing') && e.swing > 0) { rx -= Math.sin(e.swing * PI) * 2.0; ry += Math.sin(e.swing * PI) * 1.2; }
    if (k.includes('eye') && t % 3.3 < 0.12) sy *= 0.15;
    if (k.includes('hover')) py += Math.sin(t * 3) * 0.12;
    if (k.includes('flap')) rz += Math.sin(t * 16) * 0.7 * (px < 0 ? -1 : 1);
    if (k.includes('jaw')) { const a = Math.abs(Math.sin(t * 3.5)) * 0.18; py += a; rx -= a * 1.6; }
    if (k.includes('pulse')) { const q = 1 + Math.max(0, Math.sin(t * 6)) * 0.3; sx *= q; sy *= q; sz *= q; }
    if (k.includes('ring') && e.ringing) rz += Math.sin(t * 70) * 0.35;
    if (k.includes('spin')) rz -= t * 2;
    if (k.includes('tick')) rz -= t * 0.35;
    if (k.includes('shake')) rz += Math.sin(t * 50) * (e.ringing ? 0.3 : 0.05);
    if (k.includes('tent')) { const w = Math.sin(t * 3 + px * 2.3 + pz * 1.7); py += w * 0.09; px *= 1 + w * 0.05; pz *= 1 + w * 0.05; }
    if (k.includes('yawn')) sy *= 0.5 + 0.7 * Math.max(0, Math.sin(t * 1.3));
    if (k.includes('squish')) { const q = Math.sin(t * 5) * 0.06; sx *= 1 + q; sy *= 1 - q; }
    if (k.includes('flagw')) rz += Math.sin(t * 8) * 0.25;
    if (k.includes('sway')) { rz += Math.sin(t * 3 + px * 2) * 0.08 + Math.sin(ph) * 0.05 * mv; rx += Math.cos(t * 2.6) * 0.04; }
    if (k.includes('sandtop')) { const f = 0.6 + 0.4 * Math.cos(t * 0.2); sx *= f; sz *= f; }
    if (k.includes('lid')) { rx -= Math.abs(Math.sin(t * 2.5)) * 0.25; pz -= Math.abs(Math.sin(t * 2.5)) * 0.08; }
    tQ.setFromEuler(tE.set(rx, ry, rz));
    return PM.compose(tP.set(px, py, pz), tQ, tS.set(sx, sy, sz));
  }
  class Rig {
    constructor(parts, cap, lean) {
      this.n = 0; this.cap = cap;
      this.student = parts[0]?.[0] === 'studentCard';
      this.lean = !!lean && !this.student;
      this.parts = parts.map((pt) => {
        let geometry = GEO[pt[0]], material = toonMat, cells;
        const map = pt[7];
        if (map) {
          geometry = geometry.clone();
          cells = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
          geometry.setAttribute('studentCell', cells);
          material = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.35 });
          useStudentCells(material);
          softCutout(material);
        }
        const m = new THREE.InstancedMesh(geometry, material, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.setColorAt(0, WHITE); scene.add(m);
        let ol = null; if (pt[6]) { ol = new THREE.InstancedMesh(OGEO[pt[0]], outlineRigMat, cap); ol.instanceMatrix.setUsage(THREE.DynamicDrawUsage); ol.frustumCulled = false; ol.count = 0; scene.add(ol); }
        const k = pt[5] || '';
        if (cells) {
          const shadowMaterial = campus.castShadowMaterial(map);
          useStudentCells(shadowMaterial);
          const sm = new THREE.InstancedMesh(geometry, shadowMaterial, cap);
          sm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          sm.frustumCulled = false;
          sm.count = 0;
          sm.renderOrder = -1;
          scene.add(sm);
          m.userData.shadow = sm;
        }
        return { pt, m, ol, cells, color: new THREE.Color(pt[1]), glow: k.includes('glow'), tint: k.includes('tint') };
      });
    }
    push(e, world) {
      if (this.n >= this.cap) return; const i = this.n++;
      if (this.lean && leanAngle) { const el = LW.copy(world).elements, x = el[12], y = el[13], z = el[14]; el[12] = el[13] = el[14] = 0; LW.premultiply(LEAN_ROT); el[12] = x; el[13] = y; el[14] = z; world = LW; }
      for (const P of this.parts) {
        if (P.cells) poseChibi(CM, P.cells, i, world, camera, e, realTime);
        else CM.multiplyMatrices(world, partMatrix(P.pt, e));
        P.m.setMatrixAt(i, CM);
        tC.copy(P.tint && e.tint ? e.tint : P.color); if (e.etint) tC.lerp(e.etint, 0.72).multiplyScalar(1.3);
        if (P.glow) tC.multiplyScalar(Math.min(e.glowMul || 1.2, 1.2));
        if (burning(e)) tC.lerp(ORANGE, 0.6 + 0.25 * Math.sin(realTime * 20 + i));
        if (e.hit) tC.lerp(HITC, e.hit > 0.7 ? 1 : e.hit * 1.2);
        if (e.dark) tC.multiplyScalar(0.035);
        if (e.ghostly) tC.lerp(GHOSTC, 0.72);
        if (e.warn) tC.lerp(REDC, e.warn); if (e.frz > 0) tC.lerp(ICEC, 0.92); else { if (e.chill > 0) tC.lerp(ICEC, 0.72); if (e.acid > 0) tC.lerp(ACIDC, 0.74 + 0.1 * Math.sin(realTime * 9)); } if (e.shock > 0 && Math.sin(realTime * 70 + i) > 0) tC.lerp(SHOCKC, 0.8);
        P.m.setColorAt(i, tC);
        if (P.ol) P.ol.setMatrixAt(i, CM);
        if (P.m.userData.shadow) P.m.userData.shadow.setMatrixAt(i, SHM.multiplyMatrices(castShadowMatrix, CM));
      }
    }
    end() {
      for (const P of this.parts) {
        finishInstances(P.m, this.n);
        if (P.ol) finishInstances(P.ol, this.n);
        if (P.cells) {
          uploadAttributeRange(P.cells, 0, this.n);
          finishInstances(P.m.userData.shadow, this.n);
        }
      }
      this.n = 0;
    }
  }
  const GHOSTC = new THREE.Color(0xa9a9a9);   // 灵魂：灰色
  const SHM = new THREE.Matrix4();
  // 镜头是俯视的：角色整体往后仰一点，脸和身体才看得见，不会只看到头顶
  const LW = new THREE.Matrix4(), LEAN_ROT = new THREE.Matrix4(), LEAN_AX = new THREE.Vector3(); let leanAngle = 0;
  const LEAN_RIGS = new Set([...Object.keys(ET), 'dean', 'coach', 'kraken', 'minion']);
  const RIGS = {};

  const heroOutline = createHeroOutline(scene, studentCardGeometry(), useStudentCells);
  let heroCrowd = 0;
  // 怪围上来时，自己的描边变亮；被挡住的身体也会透出来
  function drawHeroOutline(rig, dt, enemies, player, isolatedDemo) {
    const art = rig.parts[0];
    if (!rig.student || isolatedDemo || player.ghost || !rig.n) { heroOutline.hide(); return; }
    let near = 0;
    for (const e of enemies) if (!e.dead && !e.inv && Math.hypot(e.x - player.x, e.z - player.z) < 3.4 + e.r) near += e.giant || e.r > 1 ? 3 : 1;
    heroCrowd += (clamp(near / 7, 0, 1) - heroCrowd) * Math.min(1, dt * 6);
    heroOutline.cells.setXYZ(0, art.cells.getX(0), art.cells.getY(0), art.cells.getZ(0));
    art.m.getMatrixAt(0, CM);
    heroOutline.show(art.pt[7], CM, heroCrowd);
  }

  for (const id in RIGS_DEF) RIGS[id] = new Rig(RIGS_DEF[id], RIG_CAP[id] ?? (id.startsWith('hero_') ? 4 : 1), id.startsWith('hero_') || LEAN_RIGS.has(id));

  function heroRig(h, sk = skinOf(h)) {
    const S = sk && SKINS[sk];
    if (!S) return RIGS['hero_' + h] ??= new Rig(heroParts(CLASSES[h].look), 4, true);
    const key = 'hero_' + h + '_' + sk;
    if (!RIGS[key]) RIGS[key] = new Rig(heroSkinParts(h, S), 4, true);
    return RIGS[key];
  }

  function beginFrame(activeCamera, time, lean) {
    camera = activeCamera;
    realTime = time;
    leanAngle = lean;
    if (leanAngle) LEAN_ROT.makeRotationAxis(LEAN_AX.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize(), -leanAngle);
  }

  return { RIGS, heroRig, heroOutline, drawHeroOutline, beginFrame };
}

export {
  RIGS_DEF, heroSkinParts, toonOf, GEO, outlineMat, WHITE, createActorRigs, smoothOf,
  outlineRigMat, HITC, REDC, ORANGE, ICEC, ACIDC, SHOCKC, RIG_OF,
};
