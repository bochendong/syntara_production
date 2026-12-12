import { createPearl } from './pearl';

const turn = Math.PI * 2;

function createDust(count: number) {
  let seed = 72631;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: count }, () => ({
    phase: random() * turn,
    band: 1.77 + (random() - 0.5) * (0.08 + 0.65 * random() ** 3),
    height: (random() - 0.5) * random() ** 3 * 0.22,
    light: random() ** 4,
    tint: random(),
  }));
}

function flare(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, size);
  g.addColorStop(0, 'white');
  g.addColorStop(0.09, color);
  g.addColorStop(0.28, color + '56');
  g.addColorStop(1, color + '00');
  ctx.fillStyle = g;
  ctx.fillRect(x - size, y - size, size * 2, size * 2);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const l = i % 2 ? size * 0.046 : size * 0.84;
    ctx.lineTo(x + Math.cos((turn * i) / 8) * l, y + Math.sin((turn * i) / 8) * l);
  }
  ctx.closePath();
  ctx.fill();
}

function moon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hue: number) {
  const g = ctx.createRadialGradient(x - r * 0.48, y - r * 0.62, r * 0.02, x, y, r);
  [
    '#fff',
    `hsl(${hue} 95% 82%)`,
    `hsl(${hue} 80% 55%)`,
    `hsl(${hue} 76% 16%)`,
    `hsl(${hue} 90% 77%)`,
  ].forEach((color, i) => g.addColorStop([0, 0.18, 0.46, 0.86, 1][i], color));
  ctx.fillStyle = g;
  ctx.shadowColor = `hsla(${hue},95%,65%,.65)`;
  ctx.shadowBlur = r;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, turn);
  ctx.fill();
  ctx.shadowBlur = 0;
}

export function animateSky(stage: HTMLElement, planet: HTMLCanvasElement, ring: HTMLCanvasElement) {
  const c = ring.getContext('2d');
  if (!c) return;
  const ctx = c;
  let pearl = createPearl(planet);
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const dust = createDust(matchMedia('(max-width: 700px)').matches ? 1500 : 3300);
  let radius = 0,
    visible = false,
    frame = 0,
    last = 0,
    seconds = 0,
    px = 0,
    py = 0,
    x = 0,
    y = 0,
    zoom = 0;
  function paint() {
    const r = radius;
    if (!r) return;
    const tilt = -0.38 + x * 0.085 + Math.sin(seconds * 0.23) * 0.025;
    const depth = 0.26 + y * 0.075 + 0.035 * Math.sin(seconds * 0.35);
    pearl?.draw(seconds, x, y);
    ctx.clearRect(-3 * r, -3 * r, 6 * r, 6 * r);
    ctx.save();
    ctx.rotate(tilt);
    // Render the near half over the glass and occlude the far half.
    ctx.save();
    ctx.beginPath();
    ctx.rect(-3 * r, -3 * r, 6 * r, 6 * r);
    ctx.arc(0, 0, r * 0.995, 0, turn);
    ctx.clip('evenodd');
    for (const k of [1.44, 1.7, 1.78, 1.93, 2.38]) {
      ctx.strokeStyle = k === 1.78 ? '#adcbff77' : '#9bb8ff33';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, k * r, k * r * depth, 0, Math.PI, turn);
      ctx.stroke();
    }
    ctx.save();
    ctx.scale(1, depth);
    const belt = ctx.createRadialGradient(0, 0, 1.54 * r, 0, 0, 2.01 * r);
    ['#669dff00', '#7cafff26', '#a4c6ff83', '#86baff33', '#909dff00'].forEach((color, i) =>
      belt.addColorStop(i * 0.25, color),
    );
    ctx.fillStyle = belt;
    ctx.fillRect(-2.1 * r, -2.1 * r, 4.2 * r, 4.2 * r);
    ctx.restore();
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    for (const k of [1.44, 1.7, 1.78, 1.93, 2.38]) {
      ctx.strokeStyle = k === 1.78 ? '#c6e9ffac' : '#abcfff4d';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, k * r, k * r * depth, 0, 0, Math.PI);
      ctx.stroke();
    }
    // Continue the near side of the ring across the planet.
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI);
    ctx.clip();
    ctx.scale(1, depth);
    ctx.fillStyle = belt;
    ctx.fillRect(-r, 0, 2 * r, 2.1 * r);
    ctx.restore();
    for (const d of dust) {
      const a = d.phase + (seconds * 0.16) / d.band ** 1.5;
      const u = d.band * Math.cos(a),
        v = d.band * Math.sin(a) * depth + d.height;
      if (v < 0 && u * u + v * v < 1) continue;
      const size = (0.35 + d.light * 1.35) * Math.max(0.7, r / 205);
      ctx.fillStyle = d.tint > 0.78 ? '#ffc2db' : d.tint > 0.49 ? '#fbfaff' : '#8bbcff';
      ctx.globalAlpha = (v < 0 ? 0.42 : 0.88) * (0.22 + d.light * 0.78);
      ctx.fillRect(u * r, v * r, size, size);
    }
    ctx.globalAlpha = 1;
    for (const offset of [0.36, 2.31, 3.65, 5.95]) {
      const a = offset + seconds * 0.1;
      if (Math.sin(a) > 0 || Math.abs(Math.cos(a)) > 0.55)
        flare(ctx, 1.78 * r * Math.cos(a), 1.78 * r * Math.sin(a) * depth, r * 0.095, '#b2dfff');
    }
    ctx.restore();
    const drift = seconds * 0.27;
    moon(
      ctx,
      r * (-1.09 + 0.09 * Math.sin(drift)),
      r * (-0.78 + 0.1 * Math.cos(drift)),
      r * 0.087,
      259,
    );
    moon(
      ctx,
      r * (1.18 + 0.06 * Math.cos(drift)),
      r * (0.67 + 0.09 * Math.sin(drift)),
      r * 0.135,
      211,
    );
    moon(
      ctx,
      r * (0.78 + 0.13 * Math.sin(drift)),
      r * (-1.15 + 0.07 * Math.cos(drift)),
      r * 0.044,
      26,
    );
    flare(ctx, -0.62 * r, -0.785 * r, r * 0.22, '#bfeaff');
    stage.style.transform = `translate3d(${x * 11}px,${y * 9 - zoom * 44}px,0) scale(${1 + zoom * 0.36})`;
  }
  function tick(now: number) {
    frame = 0;
    if (!visible || document.hidden) return;
    if (now - last >= 1000 / 36 || !last || media.matches) {
      if (last) seconds += Math.min(0.06, (now - last) / 1000);
      last = now;
      x += (px - x) * 0.12;
      y += (py - y) * 0.12;
      zoom = media.matches ? 0 : Math.min(1, Math.max(0, window.scrollY / window.innerHeight));
      paint();
    }
    if (!media.matches) frame = requestAnimationFrame(tick);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    last = 0;
    if (media.matches) {
      px = py = x = y = 0;
    }
    frame = requestAnimationFrame(tick);
  }
  function resize() {
    radius = stage.clientWidth / 2;
    const ratio = Math.min(devicePixelRatio, 1.65, 420 / Math.max(radius, 1));
    planet.width = planet.height = Math.round(radius * 2 * ratio);
    ring.width = ring.height = Math.round(radius * 6 * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, ring.width / 2, ring.height / 2);
    refresh();
  }
  function move(event: PointerEvent) {
    if (event.pointerType === 'touch' || !visible || media.matches) return;
    px = (event.clientX / window.innerWidth) * 2 - 1;
    py = (event.clientY / window.innerHeight) * 2 - 1;
  }
  function lost(e: Event) {
    e.preventDefault();
    pearl = undefined;
  }
  function restore() {
    pearl = createPearl(planet);
    refresh();
  }
  const observer = new IntersectionObserver(([item]) => {
    visible = item.isIntersecting;
    refresh();
  });
  observer.observe(stage);
  const size = new ResizeObserver(resize);
  size.observe(stage);
  window.addEventListener('pointermove', move);
  media.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  planet.addEventListener('webglcontextlost', lost);
  planet.addEventListener('webglcontextrestored', restore);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    size.disconnect();
    pearl?.dispose();
    window.removeEventListener('pointermove', move);
    document.removeEventListener('visibilitychange', refresh);
    media.removeEventListener('change', refresh);
    planet.removeEventListener('webglcontextlost', lost);
    planet.removeEventListener('webglcontextrestored', restore);
  };
}
