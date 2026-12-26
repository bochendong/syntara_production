import * as THREE from './vendor/three.module.js';
import { softCutout } from './soft-cutout.js';

// The classroom behind the title and the character select. It is dressed with the same
// hand-painted props as the match, so entering a run no longer changes the art style.
const INK = '#3a2228';
const loader = new THREE.TextureLoader();
const props = new Map();
function paint(path) {
  if (!props.has(path)) {
    const map = loader.load(new URL('./campus-props/' + path + '.webp', import.meta.url).href);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    props.set(path, map);
  }
  return props.get(path);
}
function canvasMap(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
// Repeatable jitter, so the brushwork is the same every time.
function brush(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function wallArt(g, w, h) {
  const rand = brush(7);
  const wall = g.createLinearGradient(0, 0, 0, h);
  wall.addColorStop(0, '#e2bf94');
  wall.addColorStop(0.75, '#f0d6ae');
  g.fillStyle = wall;
  g.fillRect(0, 0, w, h);
  g.globalAlpha = 0.07;
  for (let i = 0; i < 260; i++) {
    g.fillStyle = rand() < 0.5 ? '#fff6dc' : '#b98a5c';
    g.beginPath();
    g.ellipse(
      rand() * w,
      rand() * h * 0.8,
      40 + rand() * 130,
      14 + rand() * 40,
      rand() * 3,
      0,
      Math.PI * 2,
    );
    g.fill();
  }
  g.globalAlpha = 1;
  // Green wainscot with a wooden rail and skirting board.
  const top = h * 0.815;
  g.fillStyle = '#86a98a';
  g.fillRect(0, top, w, h);
  for (let x = 0; x < w; x += 74) {
    g.fillStyle = `rgba(${rand() < 0.5 ? '255,255,230' : '40,80,60'},${0.05 + rand() * 0.07})`;
    g.fillRect(x, top, 74, h);
    g.fillStyle = 'rgba(48,74,60,.5)';
    g.fillRect(x, top, 3, h);
  }
  for (const [y, height] of [
    [top - 17, 28],
    [h - 32, 32],
  ]) {
    g.fillStyle = INK;
    g.fillRect(0, y - 4, w, height + 8);
    g.fillStyle = '#b9763f';
    g.fillRect(0, y, w, height);
    g.fillStyle = '#d99a5c';
    g.fillRect(0, y + 2, w, height * 0.3);
  }
}

function boardArt(g, w, h) {
  const rand = brush(23);
  const box = (x, y, width, height, r, fill) => {
    g.beginPath();
    g.roundRect(x, y, width, height, r);
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = INK;
    g.stroke();
  };
  box(8, 8, w - 16, h - 44, 26, '#b9763f');
  g.fillStyle = '#dca064';
  g.beginPath();
  g.roundRect(22, 18, w - 44, 14, 7);
  g.fill();
  box(44, 44, w - 88, h - 124, 12, '#3b6a56');
  g.save();
  g.beginPath();
  g.rect(50, 50, w - 100, h - 136);
  g.clip();
  g.globalAlpha = 0.06;
  g.fillStyle = '#eaf6e8';
  for (let i = 0; i < 46; i++) {
    g.beginPath();
    g.ellipse(rand() * w, rand() * h, 90 + rand() * 190, 12 + rand() * 38, -0.25, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  // Chalk doodles on both sides; the logo sits over the middle.
  g.strokeStyle = 'rgba(245,247,232,.82)';
  g.lineWidth = 6;
  g.lineCap = g.lineJoin = 'round';
  const line = (...points) => {
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };
  line([100, h - 330], [100, h - 150], [330, h - 150], [100, h - 330]);
  line([100, h - 176], [126, h - 176], [126, h - 150]);
  line([w - 390, h - 150], [w - 110, h - 150]);
  line([w - 370, h - 130], [w - 370, h - 340]);
  g.strokeStyle = 'rgba(255,214,120,.85)';
  g.beginPath();
  for (let i = 0; i <= 60; i++) {
    const x = w - 370 + i * 4,
      y = h - 235 - Math.sin(i / 7) * 62;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
  // Chalk tray
  box(30, h - 62, w - 60, 38, 12, '#c98a4d');
  for (const [x, c] of [
    [w * 0.7, '#fff8ea'],
    [w * 0.735, '#ff9d92'],
    [w * 0.765, '#ffe08a'],
  ]) {
    g.beginPath();
    g.roundRect(x, h - 76, 56, 18, 8);
    g.fillStyle = c;
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = INK;
    g.stroke();
  }
}

function shadowArt(g, w, h) {
  const fade = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  fade.addColorStop(0, 'rgba(74,44,40,.55)');
  fade.addColorStop(1, 'rgba(74,44,40,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, w, h);
}

export function buildTitleRoom() {
  const group = new THREE.Group();
  const flat = (map, extra) => new THREE.MeshBasicMaterial({ map, toneMapped: false, ...extra });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(36, 9), flat(canvasMap(4096, 1024, wallArt)));
  wall.position.set(0, 4.5, -7);
  group.add(wall);

  const planks = paint('floor-maple').clone();
  planks.wrapS = planks.wrapT = THREE.RepeatWrapping;
  planks.repeat.set(17, 13);
  planks.anisotropy = 8;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 46), flat(planks, { color: 0xf0dcc4 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.01, 16);
  group.add(floor);

  const shade = new THREE.MeshBasicMaterial({
    map: canvasMap(128, 128, shadowArt),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  function dark(x, z, width, depth) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), shade);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.006, z);
    group.add(mesh);
  }
  const aspects = {};
  function put(path, aspect, x, y, z, height, mirror = false) {
    aspects[path] = aspect;
    const material = softCutout(flat(paint(path), { alphaTest: 0.5, side: THREE.DoubleSide }));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(height * aspect, height), material);
    mesh.position.set(x, y + height / 2, z);
    if (mirror) mesh.rotation.y = Math.PI;
    group.add(mesh);
    return mesh;
  }

  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(9.6, 4.05),
    softCutout(flat(canvasMap(2048, 864, boardArt), { alphaTest: 0.5 })),
  );
  board.position.set(0, 3.75, -6.9);
  group.add(board);

  // Wall
  for (const side of [-1, 1]) put('window', 384 / 374, side * 7.25, 2.35, -6.85, 2.75);
  put('details/classroom/clock', 191 / 224, -5.35, 4.35, -6.8, 1.05);
  put('details/classroom/speaker', 213 / 162, 5.35, 4.75, -6.8, 0.62);
  put('pennant', 337 / 368, 5.4, 3.05, -6.8, 1.1);
  put('details/classroom/portrait', 224 / 211, -5.4, 2.75, -6.8, 1.15);
  // Along the wall
  for (const [path, aspect, x, height, mirror] of [
    ['details/classroom/bookcase', 224 / 194, -7.5, 1.9, false],
    ['details/classroom/cubbies', 224 / 191, 7.5, 1.9, false],
  ]) {
    put(path, aspect, x, 0, -6.1, height, mirror);
    dark(x, -5.95, height * aspect * 1.25, 0.8);
  }
  put('plant', 384 / 332, -7.95, 1.82, -6.05, 0.95);
  put('details/classroom/globe', 177 / 224, -6.85, 1.82, -6.05, 0.85);
  put('details/gym/trophy', 187 / 210, 7.95, 1.8, -6.05, 0.95);
  put('details/classroom/lunchbox', 224 / 148, 6.9, 1.82, -6.05, 0.5);
  for (const [path, aspect, x, z, height] of [
    ['details/classroom/umbrella-stand', 95 / 224, -5.5, -5.6, 1.25],
    ['details/classroom/bin', 192 / 205, 5.6, -5.5, 0.8],
    ['details/classroom/backpack', 216 / 224, -9.1, -4.4, 0.95],
    ['details/classroom/satchel', 219 / 208, 9.0, -4.5, 0.9],
  ]) {
    put(path, aspect, x, 0, z, height);
    dark(x, z + 0.08, height * aspect * 1.5, 0.5);
  }

  // Sunlight from the two windows, lying across the floor.
  const sun = canvasMap(256, 256, (g) => {
    const fall = g.createLinearGradient(0, 0, 0, 256);
    fall.addColorStop(0, 'rgba(255,240,190,.5)');
    fall.addColorStop(1, 'rgba(255,240,190,0)');
    g.fillStyle = fall;
    for (const [x, y] of [
      [10, 10],
      [134, 10],
      [10, 134],
      [134, 134],
    ])
      g.fillRect(x, y, 112, 112);
  });
  for (const side of [-1, 1]) {
    const light = new THREE.BufferGeometry();
    const x = side * 6.6,
      slide = -side * 2.4;
    light.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          x - 1.3,
          0.012,
          -5.4,
          x + 1.3,
          0.012,
          -5.4,
          x - 1.8 + slide,
          0.012,
          1.2,
          x + 1.8 + slide,
          0.012,
          1.2,
        ],
        3,
      ),
    );
    light.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
    light.setIndex([0, 2, 1, 1, 2, 3]);
    group.add(
      new THREE.Mesh(
        light,
        new THREE.MeshBasicMaterial({
          map: sun,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        }),
      ),
    );
  }
  return group;
}

// A round wooden stage for the chosen classmate, painted like the furniture.
export function buildTitlePodium() {
  const group = new THREE.Group();
  const top = canvasMap(768, 768, (g, w) => {
    const c = w / 2,
      disc = (r, fill, line = 0) => {
        g.beginPath();
        g.arc(c, c, r, 0, Math.PI * 2);
        g.fillStyle = fill;
        g.fill();
        if (line) {
          g.lineWidth = line;
          g.strokeStyle = INK;
          g.stroke();
        }
      };
    disc(c - 4, '#c98a4d', 12);
    disc(c - 34, '#f6dfae', 8);
    disc(c - 66, '#ffeecb');
    g.setLineDash([26, 20]);
    g.lineWidth = 7;
    g.strokeStyle = '#e8a24a';
    g.beginPath();
    g.arc(c, c, c - 86, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 68 : 150,
        a = -Math.PI / 2 + (i * Math.PI) / 5;
      g[i ? 'lineTo' : 'moveTo'](c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    g.closePath();
    g.lineJoin = 'round';
    g.fillStyle = '#ffd05a';
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = '#d98d2c';
    g.stroke();
  });
  const side = canvasMap(1024, 64, (g, w, h) => {
    const rand = brush(41);
    g.fillStyle = '#a9683a';
    g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 48) {
      g.fillStyle = rand() < 0.5 ? '#b97545' : '#9c5d33';
      g.fillRect(x, 0, 48, h);
      g.fillStyle = INK;
      g.fillRect(x, 0, 3, h);
    }
    g.fillStyle = '#d99a5c';
    g.fillRect(0, 0, w, 14);
    g.fillStyle = INK;
    g.fillRect(0, h - 7, w, 7);
  });
  const material = (map) => new THREE.MeshBasicMaterial({ map, toneMapped: false });
  const stage = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.56, 0.2, 64, 1), [
    material(side),
    material(top),
    material(side),
  ]);
  stage.position.y = 0.1;
  const outline = new THREE.Mesh(
    new THREE.CylinderGeometry(1.535, 1.6, 0.235, 64),
    new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide, toneMapped: false }),
  );
  outline.position.y = 0.1;
  group.add(stage, outline);
  return group;
}
