import { useEffect, useRef } from 'react';
import './chat-aurora.css';

const TAU = Math.PI * 2;

// Each strand has the same travelling wave but a slightly different phase.
// Their intersections form folds that open and close as the wave travels.
function drawRibbon(
  ctx: CanvasRenderingContext2D,
  width: number,
  depth: number,
  time: number,
  drift: number,
) {
  const phase = time * 0.26;
  const crest = 0.32 + 0.095 * Math.sin(phase) + drift;
  const segments = Math.max(90, Math.ceil(width / 10));
  const color = ctx.createLinearGradient(0, 0, width, 0);
  color.addColorStop(0, '#44bfe7');
  color.addColorStop(0.32, '#588cfb');
  color.addColorStop(0.68, '#a17afa');
  color.addColorStop(1, '#729fff');

  // The strands fan out towards the edges and stay clear of the composer.
  const heightAt = (x: number, strand: number) => {
    const wave = (x - crest) * TAU;
    return (
      depth *
      (0.43 +
        0.25 * Math.cos(wave + strand * 0.74) +
        0.15 * strand * Math.sin(wave * 0.6 + phase * 1.4) +
        0.08 * Math.sin(wave * 1.7 + phase + strand * 0.5))
    );
  };

  ctx.strokeStyle = color;
  ctx.lineWidth = 0.85;
  for (let i = -14; i <= 14; i++) {
    const strand = i / 14;
    ctx.globalAlpha = 0.05 + 0.19 * (1 - strand ** 2);
    ctx.beginPath();
    for (let j = 0; j <= segments; j++) {
      const x = j / segments;
      ctx.lineTo(x * width, heightAt(x, strand));
    }
    ctx.stroke();
  }

  // A travelling highlight on one thread gives the folds a sense of depth.
  const head = (time * 0.064 + 0.52) % 1.2;
  const trail = ctx.createLinearGradient((head - 0.2) * width, 0, head * width, 0);
  trail.addColorStop(0, 'transparent');
  trail.addColorStop(0.94, '#739cff');
  trail.addColorStop(1, 'white');
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = trail;
  ctx.beginPath();
  for (let i = 0; i <= 36; i++) {
    const x = head - 0.2 * (1 - i / 36);
    ctx.lineTo(x * width, heightAt(x, 0.28));
  }
  ctx.stroke();

  // Fade out the drifting stars before wrapping at the edges.
  for (let i = 0; i < 14; i++) {
    const x = (i * 0.618 + time * (0.019 + (i % 4) * 0.005) + 0.08) % 1;
    const y = heightAt(x, Math.sin(i * 9)) + ((i % 3) - 1) * 0.13 * depth;
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.35 + i * 3.7);
    ctx.globalAlpha = Math.min(1, x * 12, (1 - x) * 12) * (0.38 + pulse * 0.5);
    ctx.fillStyle = color;
    ctx.beginPath();
    const px = x * width;
    if (i % 5 === 0) {
      const radius = 4 + 3.5 * pulse;
      ctx.moveTo(px, y - radius);
      ctx.quadraticCurveTo(px, y, px + radius, y);
      ctx.quadraticCurveTo(px, y, px, y + radius);
      ctx.quadraticCurveTo(px, y, px - radius, y);
      ctx.quadraticCurveTo(px, y, px, y - radius);
    } else {
      ctx.arc(px, y, 0.8 + pulse, 0, TAU);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function animate(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const host = canvas.parentElement!;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0;
  let height = 0;
  let visible = false;
  let frame = 0;
  let last = 0;
  let time = 0;
  let drift = 0;
  let target = 0;

  function draw() {
    // Reserve the middle for the greeting, composer and suggestions on short screens.
    const depth = Math.min(height * 0.29, 300, Math.max(40, (height - 360) / 2));
    ctx.clearRect(0, 0, width, height);
    drawRibbon(ctx, width, depth, time, drift);
    ctx.save();
    ctx.translate(width, height);
    ctx.rotate(Math.PI);
    drawRibbon(ctx, width, depth, time + 9, -drift);
    ctx.restore();
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    if (now - last < 1000 / 30 - 0.5) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    time += dt;
    drift += (target - drift) * (1 - Math.exp(-3 * dt));
    draw();
  }

  function sync() {
    cancelAnimationFrame(frame);
    if (!width || !height || document.hidden || !visible) return;
    if (motion.matches) drift = 0;
    draw();
    if (!motion.matches) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function move(event: PointerEvent) {
    if (motion.matches || event.pointerType === 'touch' || !width) return;
    target = ((event.clientX - canvas.getBoundingClientRect().left) / width - 0.5) * 0.1;
  }
  function leave() {
    target = 0;
  }

  const resize = new ResizeObserver(([entry]) => {
    ({ width, height } = entry.contentRect);
    const scale = Math.min(window.devicePixelRatio, 1.5);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    sync();
  });
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  resize.observe(canvas);
  visibility.observe(canvas);
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerleave', leave);
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    visibility.disconnect();
    motion.removeEventListener('change', sync);
    document.removeEventListener('visibilitychange', sync);
    host.removeEventListener('pointermove', move);
    host.removeEventListener('pointerleave', leave);
  };
}

export function ChatAurora() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) return animate(canvas, ctx);
  }, []);
  return <canvas className="chat-aurora" aria-hidden="true" ref={ref} />;
}
