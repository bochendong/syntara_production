import { useRef, useEffect } from 'react';
import s from './orbit.module.css';

// Draw the curved limb and distant lights once. The atmosphere rises separately in CSS.
function paint(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width,
    h = canvas.height;
  const edge = (x: number) => h * (0.41 + 0.36 * ((x - w * 0.5) / (w * 0.5)) ** 2);
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, edge(0));
  ctx.quadraticCurveTo(w / 2, h * 0.05, w, edge(w));
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  const depth = ctx.createLinearGradient(0, h * 0.41, 0, h);
  ['#4e74dd', '#1c387e', '#0a1741', '#060b22', '#050716'].forEach((c, i) =>
    depth.addColorStop([0, 0.09, 0.26, 0.5, 1][i], c),
  );
  ctx.fillStyle = depth;
  ctx.shadowColor = '#708cff';
  ctx.shadowBlur = 86;
  ctx.fill();
  ctx.shadowBlur = 21;
  ctx.shadowColor = '#a5dfff';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#b0d9ff';
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(0, edge(0));
  ctx.quadraticCurveTo(w / 2, h * 0.05, w, edge(w));
  ctx.stroke();
  ctx.shadowBlur = 0;
  let seed = 19;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 280; i++) {
    const start = random() * w;
    const depth = random() ** 2 * h * 0.26;
    const spread = random() * 80 + 15;
    for (let j = 0; j < 85; j++) {
      const x = start + (random() + random() - 1) * spread;
      const y = edge(x) + depth + random() ** 2 * spread * 0.2 + Math.sin(x * 0.043) * 5;
      const light = random() ** 4;
      ctx.globalAlpha = light * 0.76 * Math.exp(-depth / 95);
      ctx.fillStyle = i % 4 === 0 ? '#ffc192' : '#9ccaff';
      ctx.fillRect(x, y, 1 + light * 3, 1 + light * 1.4);
    }
  }
  ctx.restore();
}

export function Dawn() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) paint(ref.current);
  }, []);
  return (
    <div aria-hidden className={s.dawn}>
      <canvas width={2200} height={800} ref={ref} />
      <span />
    </div>
  );
}
