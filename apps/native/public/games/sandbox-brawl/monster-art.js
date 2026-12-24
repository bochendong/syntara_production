import { finishInstances, uploadAttributeRange } from './render-batches.js';
import * as THREE from './vendor/three.module.js';
import { softCutout } from './soft-cutout.js';
import { MONSTER_PARTS, partWeights } from './monster-motion.js';

// Crop bounds and ground anchors measured against the original combat camera.
const MONSTERS = {
  sleepy: { crop: [112,32,307,261], height: 1.274, base: -0.124 },
  bat: { crop: [399,25,690,230], height: 0.86, base: 0.653 },
  bomber: { crop: [796,28,994,260], height: 2.562, base: -0.127 },
  chalk: { crop: [1113,34,1301,260], height: 1.472, base: -0.083 },
  cross: { crop: [104,307,323,505], height: 1.051, base: -0.063 },
  mole: { crop: [406,304,679,499], height: 1.192, base: -0.105 },
  clock: { crop: [786,293,979,496], height: 1.192, base: -0.067 },
  ink: { crop: [1120,301,1333,502], height: 1.136, base: -0.184 },
  ghost: { crop: [90,540,317,726], height: 1.31, base: 0.078 },
  phone: { crop: [443,535,622,744], height: 1.805, base: -0.094 },
  snail: { crop: [759,543,1009,738], height: 1.81, base: -0.37 },
  hourglass: { crop: [1112,531,1340,744], height: 2.253, base: -0.11 },
  boss: { crop: [41,768,363,1028], height: 5.534, base: -0.262 },
  dean: { crop: [429,776,637,1028], height: 5.353, base: -0.358 },
  coach: { crop: [739,778,1001,1028], height: 5.821, base: -0.383 },
  kraken: { crop: [1032,766,1409,1032], height: 6.881, base: -1.378 },
};

const atlasUrl = new URL('./monster-art.png', import.meta.url).href;
const atlasWidth = 1448;
const atlasHeight = 1086;
const capacity = 512;

export function monsterIllustration(id) {
  if (!Object.hasOwn(MONSTERS, id)) return null;
  const [left, top, right, bottom] = MONSTERS[id].crop;
  const width = right - left;
  const height = bottom - top;
  return `<svg class="item-illustration monster-illustration" viewBox="${left} ${top} ${width} ${height}" width="48" height="48" aria-hidden="true"><image href="${atlasUrl}" width="${atlasWidth}" height="${atlasHeight}"></image></svg>`;
}

// Bends the painting: legs step, arms turn about the shoulder, wings beat, hats and
// cloth trail. The weights say how much of each a vertex takes part in.
const POSE_HEAD = `
attribute vec3 partA; // leg, arm, arm2
attribute vec3 partB; // flap, top, wave
attribute vec4 poseA; // phase, gait, bend, squash
attribute vec4 poseB; // arm, arm2, top, time
uniform vec4 posePivot; // arm xy, arm2 xy
uniform vec4 poseShape; // stride, lift, height, base
vec2 turnAbout(vec2 p, vec2 pivot, float angle) {
  float c = cos(angle), s = sin(angle);
  vec2 d = p - pivot;
  return pivot + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
}
`;
const POSE_BODY = `
#include <begin_vertex>
{
  vec2 p = transformed.xy;
  float tall = clamp((p.y - poseShape.w) / poseShape.z, 0.0, 1.0);
  p = turnAbout(p, posePivot.xy, poseB.x * partA.y);
  p = turnAbout(p, posePivot.zw, poseB.y * partA.z);
  float stride = poseA.x + (partA.x > 0.0 ? 3.14159265 : 0.0), foot = abs(partA.x) * poseA.y;
  p += vec2(cos(stride) * poseShape.x, max(0.0, sin(stride)) * poseShape.y) * foot;
  p.y += partB.x * sin(poseB.w * 15.0) * 0.34 * poseShape.z;
  p.x += partB.y * poseB.z * poseShape.z;
  p.x += partB.z * sin(poseB.w * 3.4 + p.x * 2.0) * 0.045 * poseShape.z;
  p.y += partB.z * sin(poseB.w * 2.7 + p.x * 3.0) * 0.03 * poseShape.z;
  p.x += poseA.z * tall * tall * poseShape.z;
  p.y = poseShape.w + (p.y - poseShape.w) * (1.0 + poseA.w);
  p.x *= 1.0 - poseA.w * 0.6;
  transformed.xy = p;
}
vMonsterFlash = monsterFlash;`;

function createBatch(scene, map, id, { crop: [left, top, right, bottom], height, base }) {
  const unit = height / (bottom - top);
  const width = unit * (right - left);
  const divisions = height > 5 ? 30 : 16;
  const geometry = new THREE.PlaneGeometry(width, height, divisions, divisions).translate(0, base + height / 2, 0);
  const uv = geometry.attributes.uv;
  const partA = new Float32Array(uv.count * 3), partB = new Float32Array(uv.count * 3);
  for (let i = 0; i < uv.count; i++) {
    const x = left + uv.getX(i) * (right - left), y = bottom - uv.getY(i) * (bottom - top);
    uv.setXY(i, x / atlasWidth, 1 - y / atlasHeight);
    const w = partWeights(id, x, y);
    partA.set([w.leg, w.arm, w.arm2], i * 3);
    partB.set([w.flap, w.top, w.wave], i * 3);
  }
  geometry.setAttribute('partA', new THREE.BufferAttribute(partA, 3));
  geometry.setAttribute('partB', new THREE.BufferAttribute(partB, 3));
  const poseA = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const poseB = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  for (const [name, attribute] of [['poseA', poseA], ['poseB', poseB]]) {
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
  }
  const { pivot = [0, 0], pivot2 = [0, 0], stride = 0, lift = 0 } = MONSTER_PARTS[id];
  const local = ([x, y]) => [(x - (left + right) / 2) * unit, base + (bottom - y) * unit];
  const posePivot = { value: new THREE.Vector4(...local(pivot), ...local(pivot2)) };
  const poseShape = { value: new THREE.Vector4(stride * unit, lift * unit, height, base) };
  const flash = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  flash.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('monsterFlash', flash);
  const material = new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { posePivot, poseShape });
    shader.vertexShader = 'attribute float monsterFlash;\nvarying float vMonsterFlash;\n' + POSE_HEAD +
      shader.vertexShader.replace('#include <begin_vertex>', POSE_BODY);
    shader.fragmentShader = 'varying float vMonsterFlash;\n' +
      shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), vMonsterFlash);');
  };
  softCutout(material);
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  return { mesh, flash, poseA, poseB, width };
}

export function createMonsterArt(scene) {
  let atlas;
  const ready = new THREE.TextureLoader().loadAsync(atlasUrl).then((texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    atlas = texture;
  }).catch(() => {
    // The original mesh is also used when the illustration has not loaded.
  });

  const batches = new Map();
  const transform = new THREE.Object3D();
  const tilt = new THREE.Quaternion();
  const rotation = new THREE.Euler();
  const normal = new THREE.Vector3();
  const axis = new THREE.Vector3();

  return {
    ready,
    begin(camera) {
      for (const { mesh } of batches.values()) mesh.count = 0;
      normal.set(0, 0, 1).applyQuaternion(camera.quaternion);
    },
    draw(id, camera, x, y, z, yaw, sx, sy, color, pitch, roll, whiteFlash, pose) {
      if (!atlas || !Object.hasOwn(MONSTERS, id)) return false;
      const data = MONSTERS[id];
      let batch = batches.get(id);
      if (!batch) {
        batch = createBatch(scene, atlas, id, data);
        batches.set(id, batch);
      }
      const { mesh, flash, poseA, poseB, width } = batch;
      if (mesh.count === capacity) return false;
      const i = mesh.count++;
      transform.quaternion.copy(camera.quaternion);
      if (pitch || roll) {
        transform.quaternion.multiply(tilt.setFromEuler(rotation.set(pitch, 0, roll)));
      }
      // The paintings face left, so mirror them when walking right.
      // The red alarm clock shows digits, which must stay readable.
      const face = Math.sin(yaw) > 0.1 && id !== 'bomber' ? -1 : 1;
      // InstancedMesh does not support reflected matrices. Rotate the double-sided
      // billboard to mirror it without changing its projected size.
      if (face < 0) transform.rotateY(Math.PI);
      transform.scale.set(sx, sy, 1);
      const bottom = axis.set(0, 1, 0).applyQuaternion(transform.quaternion).y * sy;
      const edge = Math.abs(axis.set(1, 0, 0).applyQuaternion(transform.quaternion).y * sx) * width / 2;
      const low = Math.min(data.base * bottom, (data.base + data.height) * bottom) - edge;
      const clearance = Math.max(0, 0.04 - Math.max(y, 0) - low) / Math.max(0.1, normal.y);
      transform.position.set(x, y, z).addScaledVector(normal, clearance);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      mesh.setColorAt(i, color);
      flash.setX(i, Number(whiteFlash));
      if (pose) {
        poseA.setXYZW(i, pose.phase, pose.gait, pose.bend, pose.squash);
        poseB.setXYZW(i, pose.arm, pose.arm2, pose.top, pose.time);
      } else {
        poseA.setXYZW(i, 0, 0, 0, 0);
        poseB.setXYZW(i, 0, 0, 0, 0);
      }
      return true;
    },
    end() {
      for (const { mesh, flash, poseA, poseB } of batches.values()) {
        finishInstances(mesh, mesh.count);
        uploadAttributeRange(flash, 0, mesh.count);
        uploadAttributeRange(poseA, 0, mesh.count);
        uploadAttributeRange(poseB, 0, mesh.count);
      }
    },
  };
}
