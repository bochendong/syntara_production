import * as THREE from './vendor/three.module.js';

// Returned matrices share scratch storage. Consume the result before composing the next transform.
const wP = new THREE.Vector3(), wQ = new THREE.Quaternion(), wS = new THREE.Vector3(), wE = new THREE.Euler(0, 0, 0, 'YXZ');
const WM = new THREE.Matrix4();

function worldM(x, y, z, yaw, sx, sy = sx, sz = sx, pitch = 0, roll = 0) { wE.set(pitch, yaw, roll, 'YXZ'); wQ.setFromEuler(wE); return WM.compose(wP.set(x, y, z), wQ, wS.set(sx, sy, sz)); }

function orientedM(x, y, z, rotation, sx, sy, sz) {
  return WM.compose(wP.set(x, y, z), rotation, wS.set(sx, sy, sz));
}

export { worldM, orientedM };
