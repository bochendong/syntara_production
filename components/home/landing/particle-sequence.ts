import { TREE_X, TREE_Y } from './tree-hover';
import { createRenderer } from './particle-renderer';
import { sculptures, VARIANTS } from './sculptures';

// Keep the same illustrations when WebGL is unavailable, without running a
// second animation loop or relying on downloadable image assets.
function still(
  slot: HTMLElement,
  points: Float32Array,
  tree?: { traits: Float32Array; edges: Uint16Array },
) {
  const canvas = document.createElement('canvas');
  const word = Number(slot.dataset.scale) > 1;
  canvas.width = word ? 1440 : 960;
  canvas.height = word ? 440 : 960;
  const scale = word ? 630 : Math.min(0.73, Number(slot.dataset.scale)) * 480;
  canvas.style.cssText = 'width:100%;height:100%;object-fit:contain';
  const ctx = canvas.getContext('2d')!;
  ctx.globalCompositeOperation = 'lighter';
  if (tree) {
    ctx.translate(TREE_X * scale, -TREE_Y * scale);
    const glow = ctx.createRadialGradient(480, 480, 0, 480, 480, 105);
    glow.addColorStop(0, '#fffbe3');
    glow.addColorStop(0.15, '#ffcf7066');
    glow.addColorStop(1, '#ffb13400');
    ctx.fillStyle = glow;
    ctx.fillRect(375, 375, 210, 210);
    for (let k = 0; k < tree.edges.length; k += 2) {
      const from = tree.edges[k] * 6,
        to = tree.edges[k + 1] * 6;
      ctx.strokeStyle = points[to + 3] > points[to + 5] ? '#ffce8099' : '#80deff88';
      ctx.beginPath();
      ctx.moveTo(480 + points[from] * scale, 480 - points[from + 1] * scale);
      ctx.lineTo(480 + points[to] * scale, 480 - points[to + 1] * scale);
      ctx.stroke();
    }
  }
  for (let i = 0; i < points.length; i += 6) {
    const [x, y, z, r, g, b] = points.subarray(i, i + 6);

    if (tree) {
      const size = tree.traits[i / 3 + 1];
      ctx.globalAlpha = size ? 0.92 : 0.21;
      const d = size ? 3.7 * size : 2;
      ctx.fillStyle = 'rgb(' + r * 255 + ',' + g * 255 + ',' + b * 255 + ')';
      ctx.fillRect(480 + x * scale - d / 2, 480 - y * scale - d / 2, d, d);
      continue;
    }
    ctx.fillStyle = `rgba(${r * 255},${g * 255},${b * 255},${0.52 + 0.31 * z})`;
    ctx.fillRect(canvas.width / 2 + x * scale, canvas.height / 2 - y * scale, 2.2, 2.2);
  }
  slot.append(canvas);
  return canvas;
}

export function mountSequence(
  canvas: HTMLCanvasElement,
  onPlaying: (playing: boolean) => void,
  onReady: (ready: boolean) => void,
) {
  const root = canvas.parentElement!;
  const slots = Array.from(root.querySelectorAll<HTMLElement>('[data-scale]'));
  const sections = slots.map((slot) => slot.closest('section')!);
  const copies = sections.map((section) => section.querySelector<HTMLElement>('[data-copy]')!);
  const nextLinks = sections.map((section) => section.querySelector<HTMLElement>('[data-next]')!);
  const { shapes, traits, edges } = sculptures();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'low-power' });
  let renderer = gl && createRenderer(gl, shapes, traits, edges);
  let fallback: HTMLCanvasElement[] = [];
  let running = !reduced.matches,
    dirty = true,
    raf = 0,
    last = performance.now();
  let page = 0,
    box = [0, 0, 1],
    shade: number[] = [];
  let elapsed = 0,
    opening = running ? 0 : 5,
    yaw = 0,
    pitch = 0,
    zoom = 1;
  let drag: { x: number; y: number; id: number } | null = null;
  // In model space so the reflection follows the artwork on any screen.
  const light = [0, 0, 0];
  const targetLight = [0, 0, 0];
  const selection = () => ({ from: [1, 0, 0], weights: [1, 0, 0], target: 0, age: 1 });
  const topics = { study: selection(), review: selection() };
  let response = 0,
    responseAge = 1;
  function updateTopics(dt: number) {
    for (const current of [topics.study, topics.review]) {
      if (current.age === 1) continue;
      current.age = Math.min(1, current.age + dt);
      const f = current.age ** 2 * (3 - 2 * current.age);
      current.weights = current.from.map((v, i) => v + (Number(current.target === i) - v) * f);
    }
  }
  function staticPose(slot: number) {
    if (slot !== 1 && slot !== 3) return slot;
    const group = slot === 1 ? 'study' : 'review';
    const choice = topics[group].target;
    return choice ? VARIANTS[group][choice - 1] : slot;
  }

  function layout() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    const bounds = sections.map((section) => section.getBoundingClientRect());
    // Measure each boundary independently so wrapping text or expanding a row
    // can lengthen a chapter without advancing its transition.
    const clamp = (n: number) => Math.max(0, Math.min(1, n));
    page = bounds.slice(1).reduce((p, r) => p + clamp((0.92 - r.top / h) / 0.84), 0);
    if (reduced.matches) page = Math.round(page);
    const n = Math.min(slots.length - 2, Math.floor(page));
    const f = page - n;
    const blend = f * f * (3 - 2 * f);
    function position(i: number) {
      const rect = slots[i].getBoundingClientRect();
      const area = bounds[i];
      const offset =
        slots[0].offsetWidth > w * 0.8 || reduced.matches
          ? 0
          : Math.max(0, area.top) + Math.min(0, area.bottom - h);
      return [
        (rect.left + rect.right - w) / h,
        1 - (rect.top + rect.bottom - 2 * offset) / h,
        (Math.min(rect.width, rect.height) * Number(slots[i].dataset.scale)) / h,
      ];
    }
    const end = position(n + 1);
    box = position(n).map((v, k) => v + (end[k] - v) * blend);
    if (slots[0].offsetWidth > w * 0.8 && !reduced.matches)
      box[1] -= 0.65 * Math.sin(Math.PI * f) ** 2;
    shade = [copies[n], copies[n + 1], nextLinks[n]].flatMap((copy) => {
      const r = copy.getBoundingClientRect();
      return [(r.left + r.right - w) / h, 1 - (r.top + r.bottom) / h, r.width / h, r.height / h];
    });
    canvas.style.setProperty('--x', 50 + (50 * box[0] * h) / w + '%');
    canvas.style.setProperty('--y', 50 - 50 * box[1] + '%');
    dirty = false;
  }
  function schedule() {
    if (!raf && renderer && !document.hidden) raf = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    raf = 0;
    if (!renderer || !canvas.clientHeight || !canvas.clientWidth) return;
    if (dirty) layout();
    if (running) {
      const dt = Math.min(0.075, (now - last) / 1000);
      last = now;
      elapsed += dt;
      responseAge = Math.min(1, responseAge + dt * 1.16);
      updateTopics(dt * 1.14);
      if (!drag) opening += dt;
      const follow = 1 - Math.exp(-dt * (targetLight[2] ? 8 : 5));
      for (let i = 0; i < 3; i++) {
        light[i] += (targetLight[i] - light[i]) * follow;
      }
      if (!targetLight[2] && light[2] < 0.001) light[2] = 0;
      schedule();
    }

    renderer.draw(
      page,
      elapsed,
      box,
      [pitch, yaw, zoom],
      opening,
      light,
      page < 0.04 && targetLight[2] && opening >= 1.8 ? targetLight : null,
      shade,
      (page < 2 ? topics.study : topics.review).weights,
      response *
        Math.sin(responseAge * Math.PI) *
        (response > 0 ? 1 : Math.sin(responseAge * 16) ** 2),
    );
  }
  function measure() {
    leave();
    dirty = true;
    schedule();
  }
  function resize() {
    if (canvas.clientWidth && canvas.clientHeight)
      renderer?.resize(canvas.clientWidth, canvas.clientHeight);
    measure();
  }
  function play(value: boolean) {
    running = value;
    if (!running) {
      light[2] = targetLight[2] = 0;
      updateTopics(1);
      responseAge = 1;
    }
    last = performance.now();
    onPlaying(running);
    schedule();
  }
  function preference() {
    opening = 5;
    play(!reduced.matches);
    measure();
  }
  function pointer(event: PointerEvent) {
    if (
      !running ||
      reduced.matches ||
      drag ||
      event.buttons ||
      event.pointerType !== 'mouse' ||
      !event.isPrimary ||
      dirty ||
      Math.abs(page - Math.round(page)) > 0.04 ||
      (event.target instanceof Element && event.target.closest('a,button,[data-copy]'))
    ) {
      leave();
      return;
    }
    const h = canvas.clientHeight;
    const scale = box[2] * (page < 0.5 ? zoom : 1);
    const x = ((2 * event.clientX - canvas.clientWidth) / h - box[0]) / scale;
    const y = (1 - (2 * event.clientY) / h - box[1]) / scale;
    const distance = page < 0.04 ? 0 : Math.hypot(x, y * (page > 3.5 ? 3 : 1));
    if (distance >= 1.35) {
      leave();
      return;
    }
    targetLight[0] = x;
    targetLight[1] = y;
    targetLight[2] = Math.min(1, (1.35 - distance) / 0.3);
  }
  function leave() {
    targetLight[2] = 0;
  }
  function rotate(dx: number, dy: number) {
    leave();
    yaw += dx;
    pitch += dy;
    schedule();
  }
  function magnify(delta: number) {
    leave();
    zoom = Math.min(1.9, Math.max(0.65, zoom + delta));
    schedule();
  }
  function reset(replay: boolean) {
    leave();
    pitch = yaw = 0;
    zoom = 1;
    opening = replay ? 0 : 5;
    if (replay) {
      elapsed = 0;
      play(true);
    }
    schedule();
  }
  function setup() {
    onReady(!!renderer);
    fallback.forEach((c) => c.remove());
    fallback = renderer
      ? []
      : slots.map((slot, i) =>
          still(slot, shapes[staticPose(i)], i === 0 ? { traits, edges } : undefined),
        );
    resize();
  }
  function lost(event: Event) {
    event.preventDefault();
    renderer = null;
    setup();
  }
  function restore() {
    renderer = gl && createRenderer(gl, shapes, traits, edges);
    setup();
  }
  const observer = new ResizeObserver(measure);
  [...slots, ...sections, ...copies].forEach((item) => observer.observe(item));
  const size = new ResizeObserver(resize);
  size.observe(canvas);
  window.addEventListener('scroll', measure, { passive: true });
  window.addEventListener('pointermove', pointer);
  window.addEventListener('pointerup', leave);
  document.addEventListener('pointerleave', leave);
  window.addEventListener('blur', leave);
  document.addEventListener('visibilitychange', measure);
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restore);
  reduced.addEventListener('change', preference);
  setup();
  play(running);
  return {
    select(group: keyof typeof topics, index: number) {
      const item = topics[group];
      if (item.target === index) return;
      item.from = item.weights;
      item.target = index;
      item.age = 0;
      if (!running || reduced.matches || !renderer) updateTopics(1);
      if (!renderer) {
        const slot = group === 'study' ? 1 : 3;
        fallback[slot].remove();
        fallback[slot] = still(slots[slot], shapes[staticPose(slot)]);
      }
      schedule();
    },
    answer(correct: boolean) {
      if (!running || reduced.matches) return;
      response = correct ? 1 : -1;
      responseAge = 0;
    },
    magnify,
    reset,
    rotate,
    toggle: () => play(!running),
    start(e: PointerEvent) {
      if (!renderer || !e.isPrimary || e.button !== 0) return;
      leave();
      slots[0].setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    },
    move(e: PointerEvent) {
      if (drag?.id !== e.pointerId) return;
      rotate((drag.x - e.clientX) * 0.009, (e.clientY - drag.y) * 0.009);
      drag.x = e.clientX;
      drag.y = e.clientY;
    },
    end() {
      drag = null;
    },
    dispose() {
      observer.disconnect();
      size.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', measure);
      window.removeEventListener('pointermove', pointer);
      window.removeEventListener('pointerup', leave);
      document.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', leave);
      document.removeEventListener('visibilitychange', measure);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restore);
      reduced.removeEventListener('change', preference);
      renderer?.dispose();
      fallback.forEach((c) => c.remove());
    },
  };
}
